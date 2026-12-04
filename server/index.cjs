const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Storage, fail, safeError, assertFields, numericId, validOwner, safeOwner } = require('./storage.cjs');
const defaultMedia = require('./media.cjs');
const { search: searchHongguo } = require('./search.cjs');
const { createWebExtra } = require('./web-extra.cjs');
const PUBLIC = path.join(__dirname, 'public');

function makeTask(fields) {
  const now = new Date().toISOString();
  return { id: crypto.randomUUID(), ...fields, status: 'queued', progress: 0, createdAt: now, updatedAt: now };
}
function pausesDownloads(error) {
  if ([403, 429].includes(Number(error?.response?.status))) return true;
  return ['BUSINESS_REJECTED', 'DEVICE_REGISTRATION_FAILED'].includes(error?.code)
    || error?.code === 'SOURCE_UNAVAILABLE' && error.sources?.some(item => item.source === 'app' && /^(?:BUSINESS_REJECTED|DEVICE_REGISTRATION_FAILED|HTTP_(?:403|429))$/.test(item.code));
}
async function body(request) {
  if (!/^application\/json(?:;|$)/i.test(request.headers['content-type'] || '')) throw fail('请求必须使用 application/json', 415);
  let bytes = 0, chunks = [];
  for await (const chunk of request) { bytes += chunk.length; if (bytes > 65536) throw fail('请求过大', 413); chunks.push(chunk); }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { throw fail('JSON 格式无效'); }
}
// 客户端标识：优先请求头，其次 sendBeacon 的 body，最后下载链接的 query。
function clientIdOf(request, url, payload) {
  const raw = request.headers['x-client-id'] || url.searchParams.get('clientId') || payload?.clientId;
  if (!validOwner(raw)) throw fail('客户端标识无效', 400);
  return safeOwner(raw);
}
function createApp({ token, dataRoot, downloadRoot, media = defaultMedia, search = searchHongguo, web = null, autoStart = true, concurrency = 1, downloadInterval = 1000 }) {
  if (typeof token !== 'string' || token.length < 32 || token.length > 256 || /\s/.test(token)) throw fail('必须配置 32 至 256 字符的 HONGGUO_TOKEN，不得含空白');
  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 50) throw fail('下载并发数须为 1 至 50 的整数');
  if (!Number.isInteger(downloadInterval) || downloadInterval < 0 || downloadInterval > 60000) throw fail('下载启动间隔须为 0 至 60000 毫秒的整数');
  const digest = crypto.createHash('sha256').update(`Bearer ${token}`).digest();
  const webApi = web || createWebExtra({ token, dataRoot });
  const store = new Storage(dataRoot, downloadRoot);
  let stopped = false, clearing = false, paused = false, reading = 0, shuttingDown, nextDownloadAt = 0, downloadTimer;
  let currentConcurrency = concurrency, currentInterval = downloadInterval;
  const activeWorkers = new Map();
  const controllerById = new Map();
  // 队列设置独立存放，重启后仍保留；配置文件优先于启动时的环境变量。
  const queueSettingsFile = path.join(store.dataRoot, 'queue-settings.json');
  function saveQueueSettings(settings) {
    try {
      const temporary = `${queueSettingsFile}.${crypto.randomUUID()}.tmp`;
      const fd = fs.openSync(temporary, 'wx', 0o600);
      try { fs.writeFileSync(fd, JSON.stringify({ version: 1, ...settings })); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
      fs.renameSync(temporary, queueSettingsFile);
    } catch {
      throw fail('队列设置保存失败，请检查存储目录权限', 500);
    }
  }
  try {
    if (fs.existsSync(queueSettingsFile)) {
      const saved = JSON.parse(fs.readFileSync(queueSettingsFile, 'utf8'));
      if (Number.isInteger(saved.concurrency) && saved.concurrency >= 1 && saved.concurrency <= 50) currentConcurrency = saved.concurrency;
      if (Number.isInteger(saved.downloadInterval) && saved.downloadInterval >= 0 && saved.downloadInterval <= 60000) currentInterval = saved.downloadInterval;
    }
  } catch {
    // 设置文件损坏时沿用启动参数，不阻断服务。
  }
  // Web 本地启动模式无需令牌：由启动脚本设置该标记，前端直接进入首页。
  const noAuth = process.env.HONGGUO_WEB_NO_AUTH === '1';
  const authorized = request => noAuth || crypto.timingSafeEqual(digest, crypto.createHash('sha256').update(String(request.headers.authorization || '')).digest());
  const ownedTask = (id, owner) => {
    const task = store.get(id);
    if (task.owner !== owner) throw fail('任务不存在', 404);
    return task;
  };
  function drain() {
    if (stopped || clearing || paused) return;
    try { store.checkRoot(); } catch (error) {
      if (error.code !== 'MOUNT_CHANGED') return;
      try { store.interruptQueued('下载挂载已变化，已暂停剩余任务；请恢复原挂载后手动重试'); } catch { stopped = true; }
      return;
    }
    while (activeWorkers.size < currentConcurrency) {
      const task = store.tasks.find(item => item.status === 'queued');
      if (!task) return;
      if (task.type === 'download' && nextDownloadAt > Date.now()) {
        clearTimeout(downloadTimer);
        downloadTimer = setTimeout(drain, nextDownloadAt - Date.now());
        return;
      }
      const controller = new AbortController();
      controllerById.set(task.id, controller);
      try { store.update(task, { status: 'running', error: '', progress: 0 }); } catch {
        stopped = true; controllerById.delete(task.id); return;
      }
      if (task.type === 'download') nextDownloadAt = Date.now() + currentInterval;
      let lastUpdate = 0, storageFailed = false;
      const update = progress => {
        if (task.status !== 'running' || Date.now() - lastUpdate < 1000 || storageFailed) return;
        lastUpdate = Date.now();
        try { store.update(task, { progress }); } catch { storageFailed = true; stopped = true; controller.abort(); }
      };
      const worker = (async () => {
        try {
          await media[task.type](task, store, controller.signal, update);
          if (task.status === 'running' && !storageFailed) store.complete(task);
        } catch (error) {
          if (task.status === 'running' && !storageFailed) store.update(task, { status: 'failed', error: safeError(error) });
          if (!storageFailed && error.code === 'MOUNT_CHANGED') store.interruptQueued('下载挂载已变化，已暂停剩余任务；请恢复原挂载后手动重试');
          else if (!storageFailed && pausesDownloads(error)) store.interruptQueued('来源拒绝请求，已暂停队列；请稍后手动重试');
        } finally {
          activeWorkers.delete(task.id);
          controllerById.delete(task.id);
          if (!stopped) setImmediate(drain);
        }
      })().catch(() => { stopped = true; });
      activeWorkers.set(task.id, worker);
    }
  }
  const server = http.createServer(async (request, response) => {
    const send = (status, value) => { if (!response.headersSent) { response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' }); response.end(JSON.stringify(value)); } };
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; media-src 'self' blob:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    try {
      const url = new URL(request.url, 'http://localhost');
      if (url.pathname === '/health' && request.method === 'GET') return send(stopped ? 503 : 200, { status: stopped ? 'stopping' : 'ok' });
      if (!url.pathname.startsWith('/api/')) {
        if (!['GET', 'HEAD'].includes(request.method)) throw fail('方法不允许', 405);
        const name = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname.slice(1));
        if (!/^[a-zA-Z0-9._/-]+$/.test(name) || name.includes('..')) throw fail('页面路径无效', 400);
        const file = path.join(PUBLIC, name);
        if (!file.startsWith(PUBLIC + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) throw fail('页面不存在', 404);
        const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json; charset=utf-8', '.ico': 'image/x-icon' };
        response.setHeader('Content-Type', types[path.extname(file).toLowerCase()] || 'application/octet-stream');
        if (request.method === 'HEAD') return response.end();
        return response.end(fs.readFileSync(file));
      }
      if (url.pathname === '/api/media') {
        if (!['GET', 'HEAD'].includes(request.method)) throw fail('方法不允许', 405);
        return webApi.streamMedia(request, response, url.searchParams);
      }
      if (!authorized(request)) throw fail('访问令牌无效', 401);
      if (stopped) throw fail('服务正在停止或持久化失败，请检查存储后重启', 503);
      if (request.headers.origin) {
        let origin; try { origin = new URL(request.headers.origin); } catch { throw fail('来源无效', 403); }
        if (origin.host !== request.headers.host || !['http:', 'https:'].includes(origin.protocol)) throw fail('只允许同源请求', 403);
      }
      const route = url.pathname;
      if (request.method === 'GET' && route === '/api/status') return send(200, {
        success: true, version: require('../package.json').version, downloadRoot: store.root,
        concurrency: currentConcurrency, downloadInterval: currentInterval, paused, running: activeWorkers.size,
        queued: store.tasks.filter(task => task.status === 'queued').length,
      });
      if (request.method === 'GET' && route === '/api/categories') return send(200, { success: true, categories: webApi.CATEGORIES });
      if (request.method === 'GET' && route === '/api/catalog') {
        if (reading >= 2) throw fail('上游查询繁忙，请稍后重试', 429);
        reading++;
        try { return send(200, await webApi.browse(Object.fromEntries(url.searchParams))); } finally { reading--; }
      }
      if (request.method === 'GET' && route === '/api/tasks') {
        const owner = clientIdOf(request, url);
        store.checkRoot(); store.reconcileCompleted();
        return send(200, { success: true, tasks: store.tasks.filter(task => task.owner === owner).map(task => store.publicTask(task)).reverse() });
      }
      if (request.method === 'GET' && (route === '/api/search' || /^\/api\/series\/[^/]+$/.test(route))) {
        if (reading >= 2) throw fail('上游查询繁忙，请稍后重试', 429);
        reading++;
        try {
          if (route === '/api/search') {
            const q = (url.searchParams.get('q') || '').trim(), page = Number(url.searchParams.get('page') || 1);
            if (!q || q.length > 200 || !Number.isInteger(page) || page < 1 || page > 50) throw fail('搜索词或页码无效');
            const result = await search(q, { page, retries: 1, deadline: Date.now() + 20000 });
            const results = (result.results || []).filter(item => /^\d{1,30}$/.test(String(item.series_id))).map(item => ({ series_id: String(item.series_id), series_title: String(item.series_title || ''), cover: String(item.cover || ''), total: Number(item.total || item.episode_count || 0), play_count: Number(item.play_count || item.play_cnt || 0), rating: Number(item.rating || item.score || 0) }));
            return send(200, { success: true, results, page, hasMore: result.hasMore === true || result.has_more === true });
          }
          return send(200, { success: true, series: await media.series(numericId(route.split('/').pop())) });
        } finally { reading--; }
      }
      const fileRoute = /^\/api\/files\/([a-f0-9-]{36})$/.exec(route);
      if (fileRoute && request.method === 'GET') {
        const task = ownedTask(fileRoute[1], clientIdOf(request, url)); if (task.status !== 'completed') throw fail('文件尚未完成', 409);
        const file = store.artifact(task).file, fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW), stat = fs.fstatSync(fd);
        if (!stat.isFile() || stat.size < 1) { fs.closeSync(fd); throw fail('文件不可用', 409, 'ARTIFACT_INVALID'); }
        const inline = url.searchParams.get('inline') === '1';
        const fallback = task.type === 'merge'
          ? `${task.seriesTitle || '红果短剧'}_合并全集.mp4`
          : `${task.seriesTitle || '红果短剧'}_第${task.episodeIndex || 1}集.mp4`;
        const downloadName = `${fallback.replace(/[\\/:*?"<>|\r\n]/g, '_').slice(0, 80)}`;
        response.setHeader('Content-Type', 'video/mp4'); response.setHeader('Content-Length', stat.size);
        response.setHeader('Accept-Ranges', 'bytes');
        response.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="download.mp4"; filename*=UTF-8''${encodeURIComponent(downloadName)}`);
        const stream = fs.createReadStream(file, { fd, autoClose: true });
        response.once('close', () => stream.destroy()); stream.on('error', () => response.destroy()); return stream.pipe(response);
      }
      if (request.method !== 'POST') throw fail('接口不存在', 404);
      const payload = await body(request);
      // 运行时调整并发参数，写入 dataRoot 便于重启后保留。
      if (route === '/api/queue/settings') {
        assertFields(payload, ['concurrency', 'downloadInterval']);
        const nextConcurrency = payload.concurrency === undefined ? currentConcurrency : payload.concurrency;
        const nextInterval = payload.downloadInterval === undefined ? currentInterval : payload.downloadInterval;
        if (!Number.isInteger(nextConcurrency) || nextConcurrency < 1 || nextConcurrency > 50) throw fail('下载并发数须为 1 至 50 的整数');
        if (!Number.isInteger(nextInterval) || nextInterval < 0 || nextInterval > 60000) throw fail('下载启动间隔须为 0 至 60000 毫秒的整数');
        saveQueueSettings({ concurrency: nextConcurrency, downloadInterval: nextInterval });
        currentConcurrency = nextConcurrency;
        currentInterval = nextInterval;
        send(200, { success: true, concurrency: currentConcurrency, downloadInterval: currentInterval });
        drain();
        return;
      }
      // 队列暂停：不中止正在运行的任务，只阻止启动新的排队任务。
      if (route === '/api/queue/pause' || route === '/api/queue/resume') {
        assertFields(payload, []);
        paused = route === '/api/queue/pause';
        if (!paused) { clearTimeout(downloadTimer); drain(); }
        send(200, { success: true, paused });
        return;
      }
      // 手动清空当前用户任务记录并删除对应文件。
      if (route === '/api/tasks/clear') {
        assertFields(payload, ['clientId']);
        const owner = clientIdOf(request, url, payload);
        clearing = true;
        const targets = store.tasks.filter(task => task.owner === owner);
        for (const task of targets) controllerById.get(task.id)?.abort();
        try {
          const workers = targets.map(task => activeWorkers.get(task.id)).filter(Boolean);
          const running = workers.length ? Promise.allSettled(workers) : Promise.resolve();
          let timer;
          await Promise.race([
            running,
            new Promise(resolve => { timer = setTimeout(resolve, 15000); }),
          ]);
          clearTimeout(timer);
          const snapshot = store.tasks.filter(task => task.owner === owner);
          const cleared = store.clear(owner);
          let removedFiles = 0;
          try { removedFiles = store.removeArtifacts(snapshot); } catch (error) {
            if (error.code === 'MOUNT_CHANGED') throw error;
          }
          send(200, { success: true, cleared, removedFiles });
        } finally { clearing = false; }
        return;
      }
      // 手动删除指定任务：校验归属后中止任务、删除记录与对应文件。
      if (route === '/api/tasks/delete') {
        assertFields(payload, ['taskIds', 'clientId']);
        const owner = clientIdOf(request, url, payload);
        const ids = payload.taskIds;
        if (!Array.isArray(ids) || !ids.length || ids.length > 1000 || new Set(ids).size !== ids.length
          || ids.some(id => typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id))) throw fail('请选择有效的任务');
        const targets = store.tasks.filter(task => task.owner === owner && ids.includes(task.id));
        if (targets.length !== ids.length) throw fail('任务不存在', 404);
        clearing = true;
        try {
          for (const task of targets) controllerById.get(task.id)?.abort();
          const workers = targets.map(task => activeWorkers.get(task.id)).filter(Boolean);
          const running = workers.length ? Promise.allSettled(workers) : Promise.resolve();
          let timer;
          await Promise.race([
            running,
            new Promise(resolve => { timer = setTimeout(resolve, 15000); }),
          ]);
          clearTimeout(timer);
          const snapshot = store.tasks.filter(task => task.owner === owner && ids.includes(task.id));
          const removed = store.deleteTasks(owner, ids);
          let removedFiles = 0;
          try { removedFiles = store.removeArtifacts(snapshot); } catch (error) {
            if (error.code === 'MOUNT_CHANGED') throw error;
          }
          send(200, { success: true, removed, removedFiles });
        } finally { clearing = false; }
        return;
      }
      if (route === '/api/play-info') {
        if (reading >= 2) throw fail('上游查询繁忙，请稍后重试', 429);
        reading++;
        try { return send(200, await webApi.playInfo(payload)); } finally { reading--; }
      }
      if (route === '/api/danmaku') return send(200, await webApi.danmakuList(payload));
      if (route === '/api/comments') return send(200, await webApi.comments(payload));
      if (route === '/api/downloads') {
        assertFields(payload, ['seriesId', 'episodeIds', 'quality', 'clientId']);
        const owner = clientIdOf(request, url, payload); numericId(payload.seriesId);
        store.checkRoot();
        if (!Array.isArray(payload.episodeIds) || !payload.episodeIds.length || payload.episodeIds.length > 1000 || payload.episodeIds.some(id => typeof id !== 'string' || !/^\d{1,30}$/.test(id)) || new Set(payload.episodeIds).size !== payload.episodeIds.length) throw fail('请选择有效且不重复的分集');
        const quality = payload.quality || 'auto'; if (!['auto', '720p', '1080p'].includes(quality)) throw fail('画质无效');
        if (reading >= 2) throw fail('上游查询繁忙，请稍后重试', 429);
        let detail; reading++; try { detail = await media.series(payload.seriesId); } finally { reading--; }
        const selected = detail.episodes.filter(item => payload.episodeIds.includes(item.vid));
        if (selected.length !== payload.episodeIds.length) throw fail('选择包含不属于本剧的分集');
        // Resolve duplicates after the awaited catalogue so concurrent submissions remain idempotent.
        const tasks = [], added = [];
        for (const episode of selected) {
          let existing = store.tasks.find(item => item.owner === owner && item.type === 'download' && item.seriesId === payload.seriesId && item.vid === episode.vid && item.quality === quality && ['queued', 'running', 'completed'].includes(item.status));
          if (existing?.status === 'completed') {
            try { store.artifact(existing); } catch (error) {
              if (error.code !== 'ARTIFACT_INVALID') throw error;
              store.quarantineArtifact(existing);
              store.update(existing, { status: 'queued', progress: 0, error: '', artifact: null });
            }
          }
          const task = existing || makeTask({ type: 'download', owner, seriesId: detail.series_id, seriesTitle: detail.series_title, vid: episode.vid, episodeIndex: episode.vid_index, episodeTitle: episode.title, quality });
          tasks.push(task); if (!existing) added.push(task);
        }
        if (added.length) store.add(added);
        send(202, { success: true, tasks: tasks.map(task => store.publicTask(task)) }); if (autoStart) drain(); return;
      }
      if (route === '/api/merge') {
        assertFields(payload, ['taskIds', 'clientId']);
        const owner = clientIdOf(request, url, payload);
        if (!Array.isArray(payload.taskIds) || payload.taskIds.length < 2 || payload.taskIds.length > 1000 || new Set(payload.taskIds).size !== payload.taskIds.length) throw fail('请至少选择两个不同的已完成分集');
        const inputs = payload.taskIds.map(id => ownedTask(id, owner)).sort((a, b) => a.episodeIndex - b.episodeIndex), first = inputs[0];
        if (inputs.some(input => input.type !== 'download' || input.status !== 'completed' || input.seriesId !== first.seriesId) || new Set(inputs.map(input => input.episodeIndex)).size !== inputs.length) throw fail('只允许同剧且集号不重复的已完成分集合并');
        for (const input of inputs) {
          try { store.artifact(input); } catch (error) {
            if (error.code === 'MOUNT_CHANGED') throw error;
            if (error.code === 'ARTIFACT_INVALID') throw fail('分集文件不可用，请重新下载', 409, 'ARTIFACT_INVALID');
            throw error;
          }
        }
        const task = makeTask({ type: 'merge', owner, seriesId: first.seriesId, seriesTitle: first.seriesTitle, taskIds: inputs.map(input => input.id) });
        store.add([task]); send(202, { success: true, task: store.publicTask(task) }); if (autoStart) drain(); return;
      }
      const action = /^\/api\/tasks\/([a-f0-9-]{36})\/(retry|cancel)$/.exec(route);
      if (action) {
        assertFields(payload, ['clientId']); const owner = clientIdOf(request, url, payload); const task = ownedTask(action[1], owner);
        if (action[2] === 'retry') {
          if (!['failed', 'cancelled', 'interrupted'].includes(task.status) || controllerById.has(task.id)) throw fail('当前任务不能重试，请等待停止完成', 409);
          if (task.type === 'download' && store.tasks.some(other => other.owner === owner && other.id !== task.id && other.type === 'download' && other.seriesId === task.seriesId && other.vid === task.vid && other.quality === task.quality && ['queued', 'running', 'completed'].includes(other.status))) throw fail('同集同画质已有有效任务，请使用现有任务', 409);
          store.update(task, { status: 'queued', progress: 0, error: '' });
        } else {
          if (!['queued', 'running'].includes(task.status)) throw fail('当前任务不能取消', 409);
          store.update(task, { status: 'cancelled', error: '已取消；已完成文件保留' }); controllerById.get(task.id)?.abort();
        }
        send(200, { success: true, task: store.publicTask(task) }); if (autoStart) drain(); return;
      }
      throw fail('接口不存在', 404);
    } catch (error) {
      if (error.code === 'MOUNT_CHANGED') {
        try { store.interruptQueued('下载挂载已变化，已暂停剩余任务；请恢复原挂载后手动重试'); } catch { stopped = true; }
        return send(409, { success: false, code: 'MOUNT_CHANGED', error: safeError(error) });
      }
      send(error.status || 500, { success: false, error: safeError(error) });
    }
  });
  server.requestTimeout = 180000; server.headersTimeout = 15000; server.maxConnections = 64;
  if (autoStart) setImmediate(drain);
  async function close() {
    if (shuttingDown) return shuttingDown;
    stopped = true;
    clearTimeout(downloadTimer);
    shuttingDown = (async () => {
      try {
        for (const task of store.tasks.filter(item => item.status === 'running')) store.update(task, { status: 'interrupted', error: '服务已停止，请手动重试' });
      } catch {} finally { for (const controller of controllerById.values()) controller.abort(); }
      const closed = new Promise(resolve => server.listening ? server.close(resolve) : resolve());
      server.closeIdleConnections();
      await Promise.allSettled([...activeWorkers.values()]); await closed;
    })();
    return shuttingDown;
  }
  return { server, store, close, drain, get queueSettings() { return { concurrency: currentConcurrency, downloadInterval: currentInterval }; } };
}
if (require.main === module) {
  try {
    const configured = Number(process.env.HONGGUO_DOWNLOAD_CONCURRENCY || 1);
    const concurrency = Number.isInteger(configured) && configured >= 1 && configured <= 50 ? configured : 1;
    if (configured !== concurrency) console.warn(`HONGGUO_DOWNLOAD_CONCURRENCY 无效，已回退为 ${concurrency}`);
    const configuredInterval = Number(process.env.HONGGUO_DOWNLOAD_INTERVAL_MS || 1000);
    const downloadInterval = Number.isInteger(configuredInterval) && configuredInterval >= 0 && configuredInterval <= 60000 ? configuredInterval : 1000;
    if (configuredInterval !== downloadInterval) console.warn(`HONGGUO_DOWNLOAD_INTERVAL_MS 无效，已回退为 ${downloadInterval}`);
    const app = createApp({ token: process.env.HONGGUO_TOKEN, dataRoot: process.env.DATA_DIR || '/data', downloadRoot: process.env.DOWNLOAD_DIR || '/downloads', concurrency, downloadInterval });
    const port = Number(process.env.PORT || 3000);
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw fail('端口无效');
    app.server.listen(port, process.env.HOST || '0.0.0.0', () => console.log(`Hongguo Web listening on port ${port}`));
    app.server.on('error', error => { console.error(`服务启动失败：${error.code || '未知'}`); process.exit(1); });
    for (const event of ['SIGTERM', 'SIGINT']) process.once(event, () => { app.close().then(() => process.exit(0), () => process.exit(1)); });
  } catch (error) { console.error(safeError(error)); process.exitCode = 1; }
}
module.exports = { createApp, makeTask };
