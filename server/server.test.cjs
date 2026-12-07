const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { createApp, makeTask } = require('./index.cjs');
const { Storage } = require('./storage.cjs');
const { mediaGuard } = require('./media.cjs');
const TOKEN = 'test-only-'.repeat(6);
const CLIENT_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_CLIENT_ID = '22222222-2222-4222-8222-222222222222';
const detail = { series_id: '123', series_title: '安全/剧名', total: 2, episodes: [{ vid: '456', vid_index: 1, title: '第一集' }, { vid: '789', vid_index: 2, title: '第二集' }] };
async function setup(t, { clientId = CLIENT_ID, ...options } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hongguo-server-test-'));
  const app = createApp({ token: TOKEN, dataRoot: path.join(root, 'data'), downloadRoot: path.join(root, 'downloads'), autoStart: false, media: { series: async () => detail }, ...options });
  app.server.listen(0, '127.0.0.1'); await once(app.server, 'listening');
  const base = `http://127.0.0.1:${app.server.address().port}`;
  const api = async (route, payload, headers = {}) => {
    const response = await fetch(base + route, { method: payload === undefined ? 'GET' : 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'X-Client-Id': clientId, ...(payload !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers }, ...(payload === undefined ? {} : { body: JSON.stringify(payload) }) });
    return { status: response.status, body: await response.json() };
  };
  t.after(async () => { await app.close(); fs.rmSync(root, { recursive: true, force: true }); });
  return { app, root, api, base, clientId };
}
test('requires a strong token and rejects unauthorized/cross-origin writes', async t => {
  assert.throws(() => createApp({ token: 'short' }), /HONGGUO_TOKEN/);
  const { api } = await setup(t);
  assert.equal((await api('/api/tasks', undefined, { Authorization: '' })).status, 401);
  assert.equal((await api('/api/downloads', {}, { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await api('/health', undefined, { Authorization: '' })).status, 200);
});
test('accepts only catalogue episode IDs and does not accept URLs or paths', async t => {
  const { api } = await setup(t);
  for (const payload of [{ seriesId: '../123', episodeIds: ['456'] }, { seriesId: '123', episodeIds: ['999'] }, { seriesId: '123', episodeIds: ['456'], url: 'http://127.0.0.1' }, { seriesId: '123', episodeIds: ['456'], directory: '/tmp' }, { seriesId: '123', episodeIds: ['456', '456'] }]) assert.equal((await api('/api/downloads', payload)).status, 400);
  const first = await api('/api/downloads', { seriesId: '123', episodeIds: ['456'] });
  const second = await api('/api/downloads', { seriesId: '123', episodeIds: ['456'] });
  assert.equal(first.status, 202); assert.equal(first.body.tasks[0].id, second.body.tasks[0].id);
});
test('persistent queue survives restart; running tasks require explicit retry', async t => {
  const { app, api, root } = await setup(t);
  const { body } = await api('/api/downloads', { seriesId: '123', episodeIds: ['456', '789'] });
  app.store.update(app.store.get(body.tasks[0].id), { status: 'running' });
  const loaded = new Storage(path.join(root, 'data'), path.join(root, 'downloads'));
  assert.equal(loaded.tasks[0].status, 'interrupted'); assert.equal(loaded.tasks[1].status, 'queued');
});
test('downloads wait one second after completion and shutdown cancels queued wakeups', async t => {
  let calls = 0;
  const { app, api } = await setup(t, { media: { series: async () => detail, download: async () => { calls++; } } });
  await api('/api/downloads', { seriesId: '123', episodeIds: ['456', '789'] });
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 10000 });
  const turn = () => new Promise(resolve => setImmediate(resolve));
  try {
    app.drain(); await turn(); await turn();
    assert.equal(calls, 1, 'the next download must not start immediately');
    t.mock.timers.tick(999); await turn(); assert.equal(calls, 1);
    t.mock.timers.tick(1); await turn(); await turn(); assert.equal(calls, 2);
    app.store.add([makeTask({ type: 'download', owner: CLIENT_ID, seriesId: '123', vid: '999', episodeIndex: 3, quality: 'auto' })]);
    app.drain(); await app.close();
    t.mock.timers.tick(1000); await turn(); assert.equal(calls, 2, 'shutdown must not start another download');
  } finally { t.mock.timers.reset(); }
});
test('rejects destination symlinks and never overwrites a conflicting file', async t => {
  const { app, api, root } = await setup(t);
  const added = await api('/api/downloads', { seriesId: '123', episodeIds: ['456'] });
  const task = app.store.get(added.body.tasks[0].id), file = app.store.output(task), outside = path.join(root, 'outside');
  fs.writeFileSync(outside, 'keep'); fs.symlinkSync(outside, file);
  assert.throws(() => app.store.output(task), /普通文件/); assert.equal(fs.readFileSync(outside, 'utf8'), 'keep');
  fs.unlinkSync(file); fs.rmdirSync(path.dirname(file)); fs.symlinkSync(root, path.dirname(file));
  assert.throws(() => app.store.output(task), /符号链接/);
});
test('CDN guard blocks arbitrary destinations and redirect escapes', () => {
  for (const url of ['http://v.qznovelvod.com/a.mp4', 'https://127.0.0.1/a', 'https://example.org/a', 'https://qznovelvod.com.evil.org/a', 'https://v.bdcgslb.com.evil.org/a', 'https://v.vegslb.com.evil.org/a', 'http://v.bdcgslb.com/a', 'https://user:pass@v.qznovelvod.com/a']) assert.throws(() => mediaGuard(url));
  const guard = mediaGuard('https://v.qznovelvod.com/a');
  assert.equal(guard.proxy, false);
  assert.doesNotThrow(() => guard.beforeRedirect({}, { headers: { location: 'https://v.bdcgslb.com/video.mp4' } }, { url: 'https://v.qznovelvod.com/a' }));
  assert.doesNotThrow(() => guard.beforeRedirect({}, { headers: { location: 'https://v.vegslb.com/video.mp4' } }, { url: 'https://v.qznovelvod.com/a' }));
  const redirected = mediaGuard('https://v.bdcgslb.com/video.mp4');
  assert.throws(() => redirected.beforeRedirect({}, { headers: { location: 'https://127.0.0.1/' } }, { url: 'https://v.bdcgslb.com/video.mp4' }));
  assert.throws(() => guard.beforeRedirect({}, { headers: { location: 'https://127.0.0.1/' } }, { url: 'https://v.qznovelvod.com/a' }));
});
test('cancel state is persisted before abort and late completion cannot revive it', async t => {
  let abortedStatus, release;
  const { app, api } = await setup(t, { media: { series: async () => detail, download: async (task, store, signal) => new Promise(resolve => { release = resolve; signal.addEventListener('abort', () => { abortedStatus = JSON.parse(fs.readFileSync(store.stateFile)).tasks[0].status; resolve(); }); }) } });
  const added = await api('/api/downloads', { seriesId: '123', episodeIds: ['456'] });
  app.drain();
  const cancelled = await api(`/api/tasks/${added.body.tasks[0].id}/cancel`, {});
  assert.equal(cancelled.status, 200); assert.equal(abortedStatus, 'cancelled'); release();
  await new Promise(resolve => setImmediate(resolve)); assert.equal(app.store.tasks[0].status, 'cancelled');
});
test('merge rejects unrelated, duplicate or missing files and sorts by episode', async t => {
  const { app, api } = await setup(t);
  const added = await api('/api/downloads', { seriesId: '123', episodeIds: ['456', '789'] });
  const ids = added.body.tasks.map(task => task.id);
  assert.equal((await api('/api/merge', { taskIds: ids })).status, 400);
  for (const task of app.store.tasks) { fs.writeFileSync(app.store.output(task), 'metadata-only fixture, never a playback video'); app.store.update(task, { status: 'completed' }); }
  assert.equal((await api('/api/merge', { taskIds: [ids[0], ids[0]] })).status, 400);
  const merged = await api('/api/merge', { taskIds: [...ids].reverse() });
  assert.equal(merged.status, 202); assert.deepEqual(app.store.get(merged.body.task.id).taskIds, ids);
});
test('clearing tasks removes the queue and every file those tasks produced', async t => {
  const { app, api, root } = await setup(t);
  const added = await api('/api/downloads', { seriesId: '123', episodeIds: ['456'] });
  const task = app.store.get(added.body.tasks[0].id), file = app.store.output(task), dir = path.dirname(file);
  fs.writeFileSync(file, 'metadata-only fixture, never a playback video');
  fs.mkdirSync(path.join(dir, '.download-ABC123'));
  fs.writeFileSync(path.join(dir, '.download-ABC123', 'partial.mp4'), 'partial');
  app.store.update(task, { status: 'completed' });
  assert.equal((await api('/api/tasks')).body.tasks.length, 1);
  const cleared = await api('/api/tasks/clear', {});
  assert.equal(cleared.status, 200); assert.equal(cleared.body.cleared, 1); assert.equal(cleared.body.removedFiles, 1);
  assert.deepEqual((await api('/api/tasks')).body.tasks, []);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'data', 'tasks.json'), 'utf8')).tasks, []);
  assert.equal(fs.existsSync(file), false, 'clearing records must delete downloaded files');
  assert.equal(fs.existsSync(path.join(dir, '.download-ABC123')), false);
  assert.equal(fs.existsSync(dir), false, 'empty series directory should be removed');
});
test('clearing tasks never deletes files outside the download root', async t => {
  const { app, api, root } = await setup(t);
  const added = await api('/api/downloads', { seriesId: '123', episodeIds: ['456'] });
  const task = app.store.get(added.body.tasks[0].id), file = app.store.output(task);
  fs.writeFileSync(file, 'metadata-only fixture');
  const outside = path.join(root, 'outside.mp4');
  fs.writeFileSync(outside, 'keep me');
  assert.equal((await api('/api/tasks/clear', {})).status, 200);
  assert.equal(fs.readFileSync(outside, 'utf8'), 'keep me');
});
test('tasks are isolated by client id and stored in separate directories', async t => {
  const { app, api, base } = await setup(t);
  const mine = await api('/api/downloads', { seriesId: '123', episodeIds: ['456'] });
  const otherResponse = await fetch(base + '/api/downloads', { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'X-Client-Id': OTHER_CLIENT_ID, 'Content-Type': 'application/json' }, body: JSON.stringify({ seriesId: '123', episodeIds: ['789'] }) });
  const other = await otherResponse.json();
  assert.equal(mine.status, 202); assert.equal(otherResponse.status, 202);
  const mineList = await api('/api/tasks');
  const otherList = await fetch(base + '/api/tasks', { headers: { Authorization: `Bearer ${TOKEN}`, 'X-Client-Id': OTHER_CLIENT_ID } }).then(response => response.json());
  assert.deepEqual(mineList.body.tasks.map(task => task.id), [mine.body.tasks[0].id]);
  assert.deepEqual(otherList.tasks.map(task => task.id), [other.tasks[0].id]);
  const mineTask = app.store.get(mine.body.tasks[0].id), otherTask = app.store.get(other.tasks[0].id);
  assert.equal(mineTask.owner, CLIENT_ID); assert.equal(otherTask.owner, OTHER_CLIENT_ID);
  assert.notEqual(path.dirname(app.store.output(mineTask)), path.dirname(app.store.output(otherTask)));
});
test('clearing only removes the requesting client records and files', async t => {
  const { app, api, base } = await setup(t);
  const mine = await api('/api/downloads', { seriesId: '123', episodeIds: ['456'] });
  const otherResponse = await fetch(base + '/api/downloads', { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'X-Client-Id': OTHER_CLIENT_ID, 'Content-Type': 'application/json' }, body: JSON.stringify({ seriesId: '123', episodeIds: ['789'] }) });
  const other = await otherResponse.json();
  const mineTask = app.store.get(mine.body.tasks[0].id), otherTask = app.store.get(other.tasks[0].id);
  fs.writeFileSync(app.store.output(mineTask), 'mine'); fs.writeFileSync(app.store.output(otherTask), 'other');
  app.store.update(mineTask, { status: 'completed' }); app.store.update(otherTask, { status: 'completed' });
  const cleared = await api('/api/tasks/clear', {});
  assert.equal(cleared.body.cleared, 1); assert.equal(cleared.body.removedFiles, 1);
  assert.equal(fs.existsSync(app.store.output(mineTask)), false);
  assert.equal(fs.existsSync(app.store.output(otherTask)), true);
  assert.deepEqual((await api('/api/tasks')).body.tasks, []);
  const otherList = await fetch(base + '/api/tasks', { headers: { Authorization: `Bearer ${TOKEN}`, 'X-Client-Id': OTHER_CLIENT_ID } }).then(response => response.json());
  assert.equal(otherList.tasks.length, 1);
});
test("another client cannot access, cancel or merge someone else's task", async t => {
  const { app, api, base } = await setup(t);
  const added = await api('/api/downloads', { seriesId: '123', episodeIds: ['456', '789'] });
  const id = added.body.tasks[0].id;
  const file = await fetch(`${base}/api/files/${id}?clientId=${OTHER_CLIENT_ID}`, { headers: { Authorization: `Bearer ${TOKEN}` } });
  assert.equal(file.status, 404);
  const cancel = await fetch(`${base}/api/tasks/${id}/cancel`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'X-Client-Id': OTHER_CLIENT_ID, 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(cancel.status, 404);
  const merge = await fetch(base + '/api/merge', { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'X-Client-Id': OTHER_CLIENT_ID, 'Content-Type': 'application/json' }, body: JSON.stringify({ taskIds: added.body.tasks.map(task => task.id) }) });
  assert.equal(merge.status, 404);
});
test('task endpoints reject a missing or malformed client id', async t => {
  const { api, base } = await setup(t);
  assert.equal((await api('/api/tasks', undefined, { 'X-Client-Id': '' })).status, 400);
  const response = await fetch(base + '/api/downloads', { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ seriesId: '123', episodeIds: ['456'] }) });
  assert.equal(response.status, 400);
});
test('clear accepts client id from request body for unload beacons', async t => {
  const { app, api, base } = await setup(t);
  await api('/api/downloads', { seriesId: '123', episodeIds: ['456'] });
  const response = await fetch(base + '/api/tasks/clear', { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ clientId: CLIENT_ID }) });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).cleared, 1);
  assert.equal(app.store.tasks.length, 0);
});
test('failed persistence rolls status back before cancellation occurs', async t => {
  const { app, api } = await setup(t);
  const added = await api('/api/downloads', { seriesId: '123', episodeIds: ['456'] });
  const oldSave = app.store.save; app.store.save = () => { throw new Error('write failed'); };
  assert.equal((await api(`/api/tasks/${added.body.tasks[0].id}/cancel`, {})).status, 500);
  assert.equal(app.store.tasks[0].status, 'queued'); app.store.save = oldSave;
});
test('progress persistence failure aborts work safely and stops queue', async t => {
  let updateProgress, aborted = false;
  const { app, api } = await setup(t, { media: { series: async () => detail, download: async (task, store, signal, update) => new Promise(resolve => { updateProgress = update; signal.addEventListener('abort', () => { aborted = true; resolve(); }); }) } });
  await api('/api/downloads', { seriesId: '123', episodeIds: ['456', '789'] });
  app.drain(); const save = app.store.save; app.store.save = () => { throw new Error('disk full'); };
  assert.doesNotThrow(() => updateProgress(10));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(aborted, true); assert.equal(app.store.tasks[1].status, 'queued'); assert.equal((await api('/health')).status, 503);
  await app.close(); app.store.save = save;
});
test('explicit source rejection pauses pending episodes without another request', async t => {
  let calls = 0;
  const { app, api } = await setup(t, { media: { series: async () => detail, download: async () => { calls++; throw Object.assign(new Error('没有完整片源'), { code: 'SOURCE_UNAVAILABLE', sources: [{ source: 'app', code: 'HTTP_403' }] }); } } });
  await api('/api/downloads', { seriesId: '123', episodeIds: ['456', '789'] }); app.drain();
  await new Promise(resolve => setImmediate(resolve)); await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 1); assert.equal(app.store.tasks[0].status, 'failed'); assert.equal(app.store.tasks[1].status, 'interrupted');
});
for (const status of [403, 429]) {
  test(`CDN HTTP ${status} pauses pending downloads without another request`, async t => {
    let calls = 0;
    const { app, api } = await setup(t, { media: { series: async () => detail, download: async () => { calls++; throw Object.assign(new Error(`Request failed with status code ${status}`), { response: { status } }); } } });
    await api('/api/downloads', { seriesId: '123', episodeIds: ['456', '789'] }); app.drain();
    await new Promise(resolve => setImmediate(resolve)); await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls, 1); assert.equal(app.store.tasks[0].status, 'failed'); assert.equal(app.store.tasks[1].status, 'interrupted');
  });
}
test('replaced task mount stops persistence without creating a new state file', async t => {
  const { app } = await setup(t);
  const dir = app.store.dataRoot; fs.renameSync(dir, dir + '-old'); fs.mkdirSync(dir);
  assert.throws(() => app.store.save(), /挂载已变化/); assert.equal(fs.existsSync(path.join(dir, 'tasks.json')), false);
});
test('retry cannot duplicate another active task for the same episode and quality', async t => {
  const { api } = await setup(t);
  const first = await api('/api/downloads', { seriesId: '123', episodeIds: ['456'] });
  await api(`/api/tasks/${first.body.tasks[0].id}/cancel`, {});
  const second = await api('/api/downloads', { seriesId: '123', episodeIds: ['456'] });
  assert.notEqual(first.body.tasks[0].id, second.body.tasks[0].id);
  assert.equal((await api(`/api/tasks/${first.body.tasks[0].id}/retry`, {})).status, 409);
});
test('completed task with a deleted artifact is requeued instead of reused', async t => {
  const { app, api } = await setup(t);
  const added = await api('/api/downloads', { seriesId: '123', episodeIds: ['456'] });
  const id = added.body.tasks[0].id, task = app.store.get(id), file = app.store.output(task);
  fs.writeFileSync(file, 'stub completed artifact'); app.store.update(task, { status: 'completed', progress: 100 });
  const reuse = await api('/api/downloads', { seriesId: '123', episodeIds: ['456'] });
  assert.equal(reuse.status, 202); assert.equal(reuse.body.tasks[0].id, id); assert.equal(app.store.get(id).status, 'completed');
  fs.rmSync(file);
  const redownload = await api('/api/downloads', { seriesId: '123', episodeIds: ['456'] });
  assert.equal(redownload.status, 202); assert.equal(redownload.body.tasks[0].id, id);
  assert.equal(app.store.tasks.filter(item => item.type === 'download' && item.vid === '456').length, 1);
  assert.equal(app.store.get(id).status, 'queued');
});
test('missing download mount returns safe 409 and interrupts queued downloads', async t => {
  const { app, api, root } = await setup(t);
  await api('/api/downloads', { seriesId: '123', episodeIds: ['456', '789'] });
  fs.rmSync(path.join(root, 'downloads'), { recursive: true, force: true });
  const result = await api('/api/downloads', { seriesId: '123', episodeIds: ['456'] });
  assert.equal(result.status, 409); assert.equal(result.body.code, 'MOUNT_CHANGED');
  assert.equal(result.body.error.includes(root), false);
  assert.deepEqual(app.store.tasks.map(task => task.status), ['interrupted', 'interrupted']);
});
test('changed completed artifact is requeued by repeated submission', async t => {
  const { app, api } = await setup(t);
  const added = await api('/api/downloads', { seriesId: '123', episodeIds: ['456'] });
  const id = added.body.tasks[0].id, task = app.store.get(id), file = app.store.output(task);
  fs.writeFileSync(file, 'verified fixture'); app.store.complete(task);
  fs.appendFileSync(file, ' changed');
  const repeated = await api('/api/downloads', { seriesId: '123', episodeIds: ['456'] });
  assert.equal(repeated.status, 202); assert.equal(repeated.body.tasks[0].id, id);
  assert.equal(app.store.get(id).status, 'queued');
  assert.equal(fs.existsSync(file), false);
  assert.equal(fs.readdirSync(path.dirname(file)).some(name => name.startsWith(`.invalid-${id}-`)), true);
});
test('missing, zero-size and non-regular completed artifacts become interrupted', async t => {
  const { app, api } = await setup(t);
  const tasks = [1, 2, 3].map(index => makeTask({ type: 'download', owner: CLIENT_ID, seriesId: '123', seriesTitle: '测试', vid: String(100 + index), episodeIndex: index, quality: 'auto' }));
  app.store.add(tasks);
  for (const task of tasks) { fs.writeFileSync(app.store.output(task), 'verified fixture'); app.store.complete(task); }
  fs.rmSync(app.store.output(tasks[0]));
  fs.truncateSync(app.store.output(tasks[1]), 0);
  fs.rmSync(app.store.output(tasks[2])); fs.mkdirSync(app.store.output(tasks[2]));
  const listed = await api('/api/tasks');
  assert.equal(listed.status, 200);
  for (const task of tasks) {
    assert.equal(app.store.get(task.id).status, 'interrupted');
    assert.equal(listed.body.tasks.find(item => item.id === task.id).file, undefined);
  }
});
test('startup removes stale download staging directories only', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hongguo-server-cleanup-'));
  const data = path.join(root, 'data'), downloads = path.join(root, 'downloads'), series = path.join(downloads, '测试_123');
  fs.mkdirSync(data); fs.mkdirSync(series, { recursive: true });
  const stale = path.join(series, '.download-A1B2C3'); fs.mkdirSync(stale); fs.writeFileSync(path.join(stale, 'input.mp4'), 'partial');
  const userDir = path.join(series, '.download-notes'); fs.mkdirSync(userDir);
  const keep = path.join(series, '.download-note'); fs.writeFileSync(keep, 'keep');
  new Storage(data, downloads);
  assert.equal(fs.existsSync(stale), false); assert.equal(fs.readFileSync(keep, 'utf8'), 'keep');
  assert.equal(fs.existsSync(userDir), true);
  fs.rmSync(root, { recursive: true, force: true });
});
test('manual delete removes only the selected records and their files', async t => {
  const { app, api } = await setup(t);
  const added = await api('/api/downloads', { seriesId: '123', episodeIds: ['456', '789'] });
  const [first, second] = added.body.tasks.map(task => app.store.get(task.id));
  const firstFile = app.store.output(first), secondFile = app.store.output(second);
  fs.writeFileSync(firstFile, 'first'); fs.writeFileSync(secondFile, 'second');
  app.store.update(first, { status: 'completed' }); app.store.update(second, { status: 'completed' });
  const result = await api('/api/tasks/delete', { taskIds: [first.id] });
  assert.equal(result.status, 200);
  assert.equal(result.body.removed, 1);
  assert.equal(result.body.removedFiles, 1);
  assert.equal(fs.existsSync(firstFile), false, 'deleted task file must be removed');
  assert.equal(fs.existsSync(secondFile), true, 'other task file must be kept');
  assert.deepEqual((await api('/api/tasks')).body.tasks.map(task => task.id), [second.id]);
});
test("another client cannot delete someone else's task", async t => {
  const { app, api, base } = await setup(t);
  const added = await api('/api/downloads', { seriesId: '123', episodeIds: ['456'] });
  const response = await fetch(base + '/api/tasks/delete', {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'X-Client-Id': OTHER_CLIENT_ID, 'Content-Type': 'application/json' },
    body: JSON.stringify({ taskIds: [added.body.tasks[0].id] }),
  });
  assert.equal(response.status, 404);
  assert.equal(app.store.tasks.length, 1);
});
test('delete rejects malformed task ids', async t => {
  const { api } = await setup(t);
  assert.equal((await api('/api/tasks/delete', { taskIds: [] })).status, 400);
  assert.equal((await api('/api/tasks/delete', { taskIds: ['../escape'] })).status, 400);
  assert.equal((await api('/api/tasks/delete', { taskIds: ['11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111'] })).status, 400);
});
test('rejects invalid concurrency and download interval', () => {
  assert.throws(() => createApp({ token: TOKEN, concurrency: 0 }), /并发数/);
  assert.throws(() => createApp({ token: TOKEN, concurrency: 51 }), /并发数/);
  assert.throws(() => createApp({ token: TOKEN, downloadInterval: -1 }), /间隔/);
});
test('concurrency pool limits workers to the configured size', async t => {
  let started = 0, peak = 0, inFlight = 0;
  const releases = [];
  const media = {
    series: async () => detail,
    download: async () => new Promise(resolve => {
      started++; inFlight++; peak = Math.max(peak, inFlight);
      releases.push(() => { inFlight--; resolve(); });
    }),
  };
  const { app, api } = await setup(t, { media, concurrency: 2, downloadInterval: 0 });
  await api('/api/downloads', { seriesId: '123', episodeIds: ['456', '789'] });
  app.store.add([3, 4].map(index => makeTask({ type: 'download', owner: CLIENT_ID, seriesId: '123', seriesTitle: '测试', vid: String(900 + index), episodeIndex: index, quality: 'auto' })));
  const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
  app.drain();
  await delay(20);
  assert.equal(started, 2);
  assert.equal(peak, 2, 'the pool must never exceed two workers');
  assert.equal(app.store.tasks.filter(task => task.status === 'queued').length, 2);
  releases.shift()();
  await delay(20);
  assert.equal(started, 3, 'a finished worker frees exactly one slot');
  assert.equal(peak, 2);
  releases.shift()();
  await delay(20);
  assert.equal(started, 4);
  while (releases.length) releases.shift()();
  await delay(20);
});
test('status exposes queue settings and pause/resume gates new workers', async t => {
  let started = 0;
  const media = { series: async () => detail, download: async () => { started++; } };
  const { app, api } = await setup(t, { media, concurrency: 2, downloadInterval: 0 });
  const status = await api('/api/status');
  assert.equal(status.body.concurrency, 2);
  assert.equal(status.body.paused, false);
  assert.equal(status.body.queued, 0);
  await api('/api/downloads', { seriesId: '123', episodeIds: ['456'] });
  assert.equal((await api('/api/status')).body.queued, 1);
  assert.equal((await api('/api/queue/pause', {})).status, 200);
  app.drain();
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(started, 0);
  assert.equal(app.store.tasks[0].status, 'queued');
  assert.equal((await api('/api/status')).body.paused, true);
  assert.equal((await api('/api/queue/resume', {})).status, 200);
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(started, 1);
});
test('queue settings change at runtime and survive a restart', async t => {
  const { app, api, root } = await setup(t, { concurrency: 1, downloadInterval: 1000 });
  assert.equal((await api('/api/status')).body.concurrency, 1);
  const updated = await api('/api/queue/settings', { concurrency: 4 });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.concurrency, 4);
  const status = await api('/api/status');
  assert.equal(status.body.concurrency, 4);
  assert.equal(status.body.downloadInterval, 1000);
  assert.equal((await api('/api/queue/settings', { concurrency: 0 })).status, 400);
  assert.equal((await api('/api/queue/settings', { downloadInterval: 70000 })).status, 400);
  assert.equal((await api('/api/status')).body.concurrency, 4, 'invalid values must not change runtime settings');
  const file = path.join(root, 'data', 'queue-settings.json');
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { version: 1, concurrency: 4, downloadInterval: 1000 });
  const reloaded = createApp({ token: TOKEN, dataRoot: path.join(root, 'data'), downloadRoot: path.join(root, 'downloads'), autoStart: false, media: { series: async () => detail } });
  assert.deepEqual(reloaded.queueSettings, { concurrency: 4, downloadInterval: 1000 });
  await reloaded.close();
});

test('publicTask exposes vid so the client can mark downloaded episodes', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hongguo-publictask-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const store = new Storage(path.join(root, 'data'), path.join(root, 'downloads'));
  const task = makeTask({ type: 'download', owner: CLIENT_ID, seriesId: '123', seriesTitle: '测试', vid: '456', episodeIndex: 1, quality: 'auto' });
  fs.mkdirSync(store.directory(task), { recursive: true });
  fs.writeFileSync(store.output(task), 'fake video');
  store.update(task, { status: 'completed' });
  const view = store.publicTask(task);
  assert.equal(view.vid, '456');
  assert.equal(view.seriesId, '123');
  assert.equal(view.status, 'completed');
});
