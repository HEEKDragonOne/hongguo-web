// Web UI extensions: catalog, playback proxy, danmaku and comments.
// These handlers reuse the original native modules so the web edition keeps the same data sources.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const axios = require('axios');
const hongguo = require('../src/native/hongguo');
const catalog = require('../src/native/catalog');
const danmaku = require('../src/native/danmaku');
const { fetchEpisodeComments } = require('../src/native/episode-comments');
const media = require('./media.cjs');
const { fail, numericId } = require('./storage.cjs');

const MAX_MEDIA_BYTES = 240 * 1024 * 1024;
const TICKET_TTL = 2 * 60 * 60 * 1000;
const CACHE_LIMIT = 160;

const CATEGORIES = [
  { slug: 'real-drama', label: '真人剧', group: 'category' },
  { slug: 'comic-drama', label: '漫剧', group: 'category' },
  { slug: 'ai-drama', label: 'AI 剧', group: 'category' },
  { slug: 'comic', label: '漫画', group: 'category' },
  { slug: 'hot-drama', label: '综合热播榜', group: 'rank' },
  { slug: 'hot-real-drama', label: '真人热播榜', group: 'rank' },
  { slug: 'hot-comic-drama', label: '漫剧热播榜', group: 'rank' },
  { slug: 'hot-ai-drama', label: 'AI 热播榜', group: 'rank' },
];

function createWebExtra({ token, dataRoot }) {
  const secret = crypto.createHash('sha256').update(`web-media:${token}`).digest();
  const cacheRoot = path.join(dataRoot, 'web-media-cache');
  fs.mkdirSync(cacheRoot, { recursive: true });
  const pending = new Map();

  function sign(id) {
    return crypto.createHmac('sha256', secret).update(id).digest('hex').slice(0, 32);
  }
  function issueTicket(file) {
    // The signed id is the cache entry name, so tickets survive within a server run
    // without keeping an extra in-memory map, while still being tamper-proof.
    const id = path.basename(file, '.mp4');
    return `${id}.${sign(id)}`;
  }
  function verifyTicket(ticket) {
    const match = /^([a-f0-9]{32})\.([a-f0-9]{32})$/.exec(String(ticket || ''));
    if (!match || sign(match[1]) !== match[2]) throw fail('播放地址无效或已过期', 403);
    const file = path.join(cacheRoot, `${match[1]}.mp4`);
    if (!fs.existsSync(file)) throw fail('播放缓存不存在，请重新打开本集', 410);
    return file;
  }
  function pruneCache() {
    const files = fs.readdirSync(cacheRoot).filter(name => /^[a-f0-9]{32}\.mp4$/.test(name))
      .map(name => ({ name, stat: fs.statSync(path.join(cacheRoot, name)) }))
      .sort((a, b) => a.stat.mtimeMs - b.stat.mtimeMs);
    while (files.length > CACHE_LIMIT) {
      try { fs.unlinkSync(path.join(cacheRoot, files.shift().name)); } catch { /* ignore */ }
    }
  }

  async function prepareMedia(seriesId, vid, quality, onProgress) {
    const id = numericId(String(vid));
    const sid = numericId(String(seriesId));
    const info = await hongguo.fetchPlayUrlSingle(id, sid, { quality: quality || 'auto' });
    if (!info?.url || info.locked) throw fail(info?.error || '本集暂不可用', 502, info?.code || 'NO_PLAYABLE_SOURCE');
    const key = info.contentKey || (info.spadeA ? hongguo.deriveKey(info.spadeA)?.toString('hex') : null);
    if (key && !/^[a-f\d]{32}$/i.test(key)) throw fail('片源密钥无效', 502);
    if (/bytevc/.test(String(info.codec).toLowerCase())) throw fail('本集为 bytevc2 编码，Web 端暂不能直接解码，请使用下载功能', 501);
    const cacheId = crypto.createHash('sha256').update(`${info.url}|${key || ''}`).digest('hex').slice(0, 32);
    const file = path.join(cacheRoot, `${cacheId}.mp4`);
    if (fs.existsSync(file) && fs.statSync(file).size > 0) return { file, info };
    if (pending.has(cacheId)) return pending.get(cacheId);
    const task = (async () => {
      onProgress?.(8);
      let response;
      try {
        response = await axios.get(info.url, {
          ...media.mediaGuard(info.url), responseType: 'arraybuffer', timeout: 90000, maxContentLength: MAX_MEDIA_BYTES,
          headers: {
            'User-Agent': info.userAgent || hongguo.UA, 'Accept-Encoding': 'identity',
            ...(info.referer ? { Referer: info.referer } : {}),
          },
        });
      } catch (error) {
        if (error?.response?.data?.destroy) error.response.data.destroy();
        throw error;
      }
      const body = Buffer.from(response.data);
      if (!body.length || body.length > MAX_MEDIA_BYTES) throw fail('片源响应无效', 502);
      onProgress?.(62);
      const output = key ? hongguo.decryptMp4Buffer(body, Buffer.from(key, 'hex')) : body;
      onProgress?.(92);
      const temp = `${file}.${crypto.randomBytes(6).toString('hex')}.tmp`;
      try {
        fs.writeFileSync(temp, output, { mode: 0o600 });
        fs.renameSync(temp, file);
      } finally {
        try { fs.unlinkSync(temp); } catch { /* ignore */ }
      }
      pruneCache();
      return { file, info };
    })();
    pending.set(cacheId, task);
    try { return await task; } finally { pending.delete(cacheId); }
  }

  async function playInfo(payload) {
    if (!payload || typeof payload !== 'object') throw fail('请求无效');
    const seriesId = numericId(String(payload.seriesId || ''));
    const vid = numericId(String(payload.vid || ''));
    const quality = ['auto', '720p', '1080p'].includes(payload.quality) ? payload.quality : 'auto';
    const { file, info } = await prepareMedia(seriesId, vid, quality);
    return {
      success: true,
      src: `/api/media?ticket=${encodeURIComponent(issueTicket(file))}`,
      meta: {
        seriesId, vid, source: info.source || '', provider: info.sourceProvider || info.source || '',
        codec: info.codec || '', quality: info.quality || quality, width: info.width || 0,
        height: info.height || 0, duration: info.duration || 0,
      },
    };
  }

  function streamMedia(request, response, search) {
    const file = verifyTicket(search.get('ticket'));
    const stat = fs.statSync(file);
    const range = request.headers.range;
    let start = 0, end = stat.size - 1, status = 200;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!match) throw fail('Range 格式无效', 416);
      if (match[1]) start = Number(match[1]);
      if (match[2]) end = Number(match[2]);
      if (match[1] && match[2] && start > end) throw fail('Range 范围无效', 416);
      if (!match[1] && match[2]) start = Math.max(0, stat.size - Number(match[2]));
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= stat.size || end >= stat.size) throw fail('Range 超出范围', 416);
      status = 206;
    }
    const length = end - start + 1;
    response.writeHead(status, {
      'Content-Type': 'video/mp4', 'Content-Length': length,
      'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=3600',
      ...(status === 206 ? { 'Content-Range': `bytes ${start}-${end}/${stat.size}` } : {}),
    });
    if (request.method === 'HEAD') return response.end();
    const stream = fs.createReadStream(file, { start, end });
    response.once('close', () => stream.destroy());
    stream.on('error', () => response.destroy());
    return stream.pipe(response);
  }

  async function browse(payload = {}) {
    const category = String(payload.category || 'real-drama');
    if (!CATEGORIES.some(item => item.slug === category)) throw fail('分类无效');
    const page = Number(payload.page || 1);
    if (!Number.isInteger(page) || page < 1 || page > 200) throw fail('页码无效');
    const genre = payload.genre ? String(payload.genre) : '';
    if (genre && !/^[a-z0-9-]{1,40}$/.test(genre)) throw fail('题材无效');
    const result = await catalog.browseList({ category, genre, page, forceRefresh: payload.forceRefresh === true, allowTrustedDns: true });
    if (!result?.success) throw fail(result?.error || '目录加载失败', 502);
    return { success: true, categories: CATEGORIES, ...result };
  }

  async function danmakuList(payload = {}) {
    const vid = String(payload.vid || '').trim();
    const seriesId = String(payload.seriesId || '').trim();
    if (!/^\d{6,30}$/.test(vid) || !/^\d{6,30}$/.test(seriesId)) throw fail('剧集编号无效');
    const result = await danmaku.fetchDanmaku({ vid, seriesId, limit: 1200 });
    return result && typeof result === 'object' ? result : { success: false, items: [], error: '暂未取得弹幕' };
  }

  async function comments(payload = {}) {
    const seriesId = String(payload.seriesId || ''), episodeId = String(payload.episodeId || '');
    const result = await fetchEpisodeComments({ seriesId, episodeId, limit: 30 });
    return result;
  }

  return { playInfo, streamMedia, browse, danmakuList, comments, CATEGORIES };
}

module.exports = { createWebExtra, CATEGORIES };
