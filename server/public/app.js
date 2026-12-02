'use strict';

/* 红果短剧 Web Cinema — pure DOM front end for the existing server API. */
const $ = id => document.getElementById(id);

function loadJSON(key, fallback) {
  try { const value = JSON.parse(localStorage.getItem(key)); return value ?? fallback; } catch { return fallback; }
}
function saveJSON(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* private mode */ }
}
const CLIENT_ID_KEY = 'hg_client_id';
function makeClientId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  const hex = [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
// 每个浏览器配置文件生成一次匿名标识；服务端后续用它隔离下载任务。
function ensureClientId() {
  let id = loadJSON(CLIENT_ID_KEY, '');
  if (typeof id !== 'string' || !/^[a-f0-9-]{8,36}$/i.test(id)) {
    id = makeClientId();
    saveJSON(CLIENT_ID_KEY, id);
  }
  return id;
}
// 迁移旧设置，确保自动连播默认开启。
function loadSettings() {
  const saved = loadJSON('hg_settings', {});
  const merged = { quality: 'auto', danmaku: true, autoplay: true, ...saved };
  if (merged._v !== 2) {
    merged.autoplay = true;
    merged._v = 2;
    saveJSON('hg_settings', merged);
  }
  return merged;
}

const state = {
  view: 'discover',
  clientId: ensureClientId(),
  serverInfo: null,
  categories: [],
  rankCategory: 'hot-drama',
  discoverPage: 1,
  heroItems: [], heroIndex: 0, heroTimer: null, heroCurrent: null,
  searchQuery: '', searchPage: 1, searchResults: [], searchHasMore: false,
  detail: null, selected: new Set(),
  player: { seriesId: '', vid: '', detail: null, meta: null, danmaku: [], shown: new Set(), playing: false },
  library: loadJSON('hg_library', []),
  favorites: loadJSON('hg_favorites', []),
  history: loadJSON('hg_history', []),
  settings: loadSettings(),
  tasks: [], taskFilter: 'all', mergeSelected: new Set(), taskTimer: null,
};

const CATEGORY_FALLBACK = [
  { slug: 'real-drama', label: '真人剧', group: 'category' },
  { slug: 'comic-drama', label: '漫剧', group: 'category' },
  { slug: 'ai-drama', label: 'AI 剧', group: 'category' },
  { slug: 'comic', label: '漫画', group: 'category' },
  { slug: 'hot-drama', label: '综合热播榜', group: 'rank' },
  { slug: 'hot-real-drama', label: '真人热播榜', group: 'rank' },
  { slug: 'hot-comic-drama', label: '漫剧热播榜', group: 'rank' },
  { slug: 'hot-ai-drama', label: 'AI 热播榜', group: 'rank' },
];
const STATUS = { queued: '等待中', running: '进行中', completed: '已完成', failed: '失败', cancelled: '已取消', interrupted: '已中断' };

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
}
function tone(value) {
  let hash = 0;
  for (const char of String(value || '')) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return `tone-${hash % 12 + 1}`;
}
function fmtCount(value) {
  const number = Number(value) || 0;
  if (number >= 1e8) return `${(number / 1e8).toFixed(1).replace(/\.0$/, '')}亿`;
  if (number >= 1e4) return `${(number / 1e4).toFixed(1).replace(/\.0$/, '')}万`;
  return String(number);
}
function fmtRating(value) {
  const number = Number(value) || 0;
  return number ? `${number.toFixed(1).replace(/\.0$/, '')}分` : '';
}
function cardMeta(item, showEpisodes = true) {
  return [showEpisodes ? (item.episode_label || (item.episode_count ? `${item.episode_count} 集` : '')) : '', fmtRating(item.rating),
    item.like_label || (item.like_count ? `${fmtCount(item.like_count)}赞` : ''),
    item.favorite_label || (item.favorite_count ? `${fmtCount(item.favorite_count)}藏` : '')]
    .filter(Boolean).join(' · ');
}
function searchMeta(item) {
  return [item.total ? `${item.total} 集` : '', item.play_count ? `${fmtCount(item.play_count)}次播放` : '', fmtRating(item.rating)]
    .filter(Boolean).join(' · ') || '点击查看详情';
}
function fmtTime(seconds) {
  const value = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(value / 3600), m = Math.floor(value % 3600 / 60), s = value % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
function api(path, options = {}) {
  const { method = 'GET', body } = options;
  const headers = { 'X-Client-Id': state.clientId };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  return fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
    .then(async response => {
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.success === false) {
        const error = new Error(data.error || `请求失败（HTTP ${response.status}）`);
        error.status = response.status;
        throw error;
      }
      return data;
    });
}
function toast(message, isError = false) {
  const node = $('toast');
  node.textContent = message;
  node.classList.toggle('error', isError);
  node.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => node.classList.remove('show'), 2800);
}
function wireImages(root = document) {
  root.querySelectorAll('img[data-cover]').forEach(img => {
    if (img.dataset.wired) return;
    img.dataset.wired = '1';
    img.addEventListener('error', () => img.remove());
  });
}
function posterHTML(item, extra = {}) {
  const id = item.series_id || item.id || item.vid || '';
  const title = item.series_title || item.title || item.name || '未命名短剧';
  const cover = item.cover || item.series_cover || '';
  const count = item.episode_count || item.total || item.episode_cnt || 0;
  return `<div class="poster ${tone(id)}">
    <span class="poster-art" data-glyph="${esc(title.slice(0, 1))}" aria-hidden="true"></span>
    ${cover ? `<img data-cover src="${esc(cover)}" alt="${esc(title)}" loading="lazy">` : ''}
    ${extra.badge ? `<span class="badge badge-hot">${esc(extra.badge)}</span>` : ''}
    ${count ? `<span class="badge badge-count">${esc(count)} 集</span>` : ''}
    <span class="poster-play"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l12 7-12 7z"></path></svg></span>
  </div>`;
}
function setHtml(id, html) { $(id).innerHTML = html; wireImages($(id)); }

/* ---------- boot & navigation ---------- */
const VIEWS = new Set(['discover', 'search', 'player', 'library', 'tasks', 'settings']);

function writeHash(view, params) {
  let hash = `#${view}`;
  if (params) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) if (value) query.set(key, String(value));
    const qs = query.toString();
    if (qs) hash += `?${qs}`;
  }
  if (location.hash !== hash) history.replaceState(null, '', hash);
}
function readHash() {
  const raw = (location.hash || '').replace(/^#/, '');
  const [view, qs = ''] = raw.split('?');
  const params = Object.fromEntries(new URLSearchParams(qs));
  return { view: VIEWS.has(view) ? view : 'discover', params };
}

async function boot() {
  try {
    const status = await api('/api/status', { auth: false });
    state.serverInfo = status;
    $('server-version').textContent = status.version || '—';
    $('server-root').textContent = status.downloadRoot || '—';
    const { view, params } = readHash();
    await Promise.all([loadDiscover(), refreshTasks()]);
    if (view === 'player' && params.series) {
      await openPlayer(params.series, params.vid || undefined);
      return;
    }
    if (view === 'search' && (params.q || params.series)) {
      navigate('search');
      if (params.q) await runSearch(params.q, Number(params.page) || 1);
      if (params.series) await selectSeries(params.series);
      return;
    }
    navigate(view);
  } catch (error) { toast(`连接失败：${error.message}`, true); }
}
function navigate(view, updateHash = true) {
  state.view = view;
  document.querySelectorAll('.view').forEach(section => { section.hidden = section.id !== `view-${view}`; });
  document.querySelectorAll('.main-nav [data-nav]').forEach(button => button.classList.toggle('is-active', button.dataset.nav === view));
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (view === 'discover' && !state.heroItems.length) loadDiscover();
  if (view === 'tasks') refreshTasks();
  if (view === 'library') renderLibrary();
  if (updateHash) writeHash(view);
}
/* ---------- discover ---------- */
async function loadDiscover() {
  try {
    const [hot, fresh, categories] = await Promise.all([
      api('/api/catalog?category=hot-drama&page=1'),
      api('/api/catalog?category=real-drama&page=1'),
      state.categories.length ? Promise.resolve({ categories: state.categories }) : api('/api/categories'),
    ]);
    state.categories = categories.categories || CATEGORY_FALLBACK;
    state.heroItems = (hot.results || []).slice(0, 5);
    renderHero();
    setHtml('hot-rail', (hot.results || []).slice(0, 14).map(item => railCard(item)).join('') || '<p class="empty-state">暂无热播数据</p>');
    updateRailNav();
    setHtml('new-grid', (fresh.results || []).slice(0, 18).map(item => dramaCard(item)).join('') || '<p class="empty-state">暂无上新数据</p>');
    renderRankTabs();
    if (state.rankCategory === 'hot-drama') renderRank(hot);
    else loadRank(state.rankCategory);
  } catch (error) { toast(`发现页加载失败：${error.message}`, true); }
}
function updateRailNav() {
  const rail = $('hot-rail');
  if (!rail) return;
  const max = rail.scrollWidth - rail.clientWidth;
  $('hot-prev').hidden = rail.scrollLeft <= 2;
  $('hot-next').hidden = rail.scrollLeft >= max - 2;
}
function bindRail() {
  const rail = $('hot-rail');
  if (!rail) return;
  const step = () => (rail.querySelector('.rail-card')?.getBoundingClientRect().width || 184) + 16;
  $('hot-prev').addEventListener('click', () => rail.scrollBy({ left: -step() * 2, behavior: 'smooth' }));
  $('hot-next').addEventListener('click', () => rail.scrollBy({ left: step() * 2, behavior: 'smooth' }));
  rail.addEventListener('scroll', updateRailNav, { passive: true });
  window.addEventListener('resize', updateRailNav);
  // 鼠标滚轮：纵向滚动转换为横向滑动，滑到尽头再交还给页面
  rail.addEventListener('wheel', event => {
    if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    const max = rail.scrollWidth - rail.clientWidth;
    const atStart = rail.scrollLeft <= 0 && event.deltaY < 0;
    const atEnd = rail.scrollLeft >= max - 1 && event.deltaY > 0;
    if (atStart || atEnd) return;
    event.preventDefault();
    rail.scrollLeft += event.deltaY;
  }, { passive: false });
  // 按住拖拽滑动
  let dragging = false, startX = 0, startScroll = 0, moved = false;
  rail.addEventListener('pointerdown', event => {
    if (event.target.closest('button')) return;
    dragging = true; moved = false; startX = event.clientX; startScroll = rail.scrollLeft;
  });
  rail.addEventListener('pointermove', event => {
    if (!dragging) return;
    const delta = event.clientX - startX;
    if (Math.abs(delta) > 4) { moved = true; rail.scrollLeft = startScroll - delta; }
  });
  const endDrag = () => { dragging = false; };
  rail.addEventListener('pointerup', endDrag);
  rail.addEventListener('pointerleave', endDrag);
  // 拖动后不要误触发卡片点击
  rail.addEventListener('click', event => { if (moved) { event.preventDefault(); event.stopPropagation(); moved = false; } }, true);
}
async function loadFreshPage(page) {
  setHtml('new-grid', '<p class="empty-state">正在换一批…</p>');
  try {
    const data = await api(`/api/catalog?category=real-drama&page=${page}`);
    setHtml('new-grid', (data.results || []).map(item => dramaCard(item)).join('') || '<p class="empty-state">暂无上新数据</p>');
  } catch (error) {
    toast(`换一批失败：${error.message}`, true);
  }
}
function railCard(item) {
  return `<button type="button" class="rail-card" data-series="${esc(item.series_id)}" title="${esc(item.series_title)}">
    ${posterHTML(item, { badge: item.heat || '' })}
    <span class="rail-card-title">${esc(item.series_title)}</span>
    <span class="rail-card-sub">${esc(cardMeta(item, false))}</span>
  </button>`;
}
function dramaCard(item) {
  return `<button type="button" class="drama-card" data-series="${esc(item.series_id)}" title="${esc(item.series_title)}">
    ${posterHTML(item, { badge: item.heat || '' })}
    <span class="drama-card-title">${esc(item.series_title)}</span>
    <span class="drama-card-sub">${esc(cardMeta(item, false))}</span>
  </button>`;
}
function renderHero() {
  if (!state.heroItems.length) return;
  setHtml('hero-track', state.heroItems.map((item, index) => `<div class="hero-slide ${index === 0 ? 'is-active' : ''}" style="--g1:${index % 2 ? 'rgba(255,165,61,.30)' : 'rgba(255,77,109,.34)'};--g2:rgba(120,80,255,.22)">${item.cover ? `<img data-cover src="${esc(item.cover)}" alt="${esc(item.series_title)}">` : ''}</div>`).join(''));
  setHtml('hero-dots', state.heroItems.map((_, index) => `<button type="button" class="hero-dot ${index === 0 ? 'is-active' : ''}" data-hero="${index}" aria-label="第 ${index + 1} 张"></button>`).join(''));
  showHero(0);
  clearInterval(state.heroTimer);
  state.heroTimer = setInterval(() => showHero((state.heroIndex + 1) % state.heroItems.length), 5200);
}
function showHero(index) {
  if (!state.heroItems.length) return;
  state.heroIndex = index;
  state.heroCurrent = state.heroItems[index];
  document.querySelectorAll('.hero-slide').forEach((slide, i) => slide.classList.toggle('is-active', i === index));
  document.querySelectorAll('.hero-dot').forEach((dot, i) => dot.classList.toggle('is-active', i === index));
  $('hero-title').textContent = state.heroCurrent.series_title;
  const meta = [state.heroCurrent.episode_count ? `${state.heroCurrent.episode_count} 集` : '', state.heroCurrent.heat || '', fmtRating(state.heroCurrent.rating)].filter(Boolean).join(' · ');
  $('hero-desc').textContent = meta || (state.heroCurrent.tags || []).slice(0, 3).join(' · ') || '点击进入播放';
}
function renderRankTabs() {
  const ranks = state.categories.filter(cat => cat.group === 'rank');
  setHtml('rank-tabs', ranks.map(cat => `<button type="button" data-rank="${esc(cat.slug)}" class="${cat.slug === state.rankCategory ? 'is-active' : ''}">${esc(cat.label)}</button>`).join(''));
}
async function loadRank(slug) {
  state.rankCategory = slug;
  document.querySelectorAll('[data-rank]').forEach(button => button.classList.toggle('is-active', button.dataset.rank === slug));
  try { renderRank(await api(`/api/catalog?category=${encodeURIComponent(slug)}&page=1`)); }
  catch (error) { toast(`榜单加载失败：${error.message}`, true); }
}
function renderRank(data) {
  const items = data.results || [];
  setHtml('rank-board', items.slice(0, 12).map(item => `<button type="button" class="rank-item" data-series="${esc(item.series_id)}">
    <span class="rank-num">${esc(item.rank || '')}</span>
    <span class="rank-thumb ${tone(item.series_id)}"><span class="poster-art" data-glyph="${esc(item.series_title.slice(0, 1))}"></span>${item.cover ? `<img data-cover src="${esc(item.cover)}" alt="">` : ''}</span>
    <span class="rank-info"><strong>${esc(item.series_title)}</strong><small>${esc(cardMeta(item))}${(item.tags || []).length ? ` · ${esc(item.tags.slice(0, 2).join(' / '))}` : ''}</small></span>
    <span class="rank-heat">${esc(item.heat || '')}</span>
  </button>`).join('') || '<p class="empty-state">榜单暂不可用</p>');
}
async function loadCategory(slug) {
  navigate('discover');
  $('new-title').textContent = state.categories.find(item => item.slug === slug)?.label || '分类结果';
  $('refresh-new').textContent = '返回全部 ↻';
  $('refresh-new').dataset.reset = '1';
  try {
    const data = await api(`/api/catalog?category=${encodeURIComponent(slug)}&page=1`);
    setHtml('new-grid', (data.results || []).map(item => dramaCard(item)).join('') || `<p class="empty-state">${esc(data.emptyMessage || '暂无内容')}</p>`);
    if (data.genres?.length) toast(`可筛选题材：${data.genres.slice(0, 6).map(g => g.label).join('、')}`);
  } catch (error) { toast(`分类加载失败：${error.message}`, true); }
}

/* ---------- search & detail ---------- */
async function runSearch(query, page = 1) {
  state.searchQuery = query;
  state.searchPage = page;
  writeHash('search', { q: query, page: page > 1 ? page : '', series: state.detail?.series_id || '' });
  $('search-query').value = query;
  $('header-query').value = query;
  $('search-status').textContent = '正在搜索…';
  try {
    const data = await api(`/api/search?q=${encodeURIComponent(query)}&page=${page}`);
    state.searchResults = data.results || [];
    state.searchHasMore = !!data.hasMore;
    $('result-count').textContent = `第 ${page} 页`;
    $('page-label').textContent = `第 ${page} 页`;
    $('prev-page').hidden = page <= 1;
    $('next-page').hidden = !state.searchHasMore;
    if (!state.searchResults.length) {
      $('search-status').textContent = '没有找到相关短剧，换个关键词试试。';
      setHtml('search-results', '');
    } else {
      $('search-status').hidden = true;
      setHtml('search-results', state.searchResults.map(item => `<button type="button" class="result-item" data-series="${esc(item.series_id)}">
        <span class="result-thumb ${tone(item.series_id)}"><span class="poster-art" data-glyph="${esc(item.series_title.slice(0, 1))}"></span>${item.cover ? `<img data-cover src="${esc(item.cover)}" alt="">` : ''}</span>
        <span><strong>${esc(item.series_title)}</strong><small>${esc(searchMeta(item))}</small></span>
      </button>`).join(''));
      await selectSeries(state.searchResults[0].series_id);
    }
  } catch (error) {
    $('search-status').textContent = `搜索失败：${error.message}`;
    toast(error.message, true);
  }
}
async function selectSeries(seriesId) {
  $('detail-empty').hidden = true;
  $('detail-content').hidden = false;
  $('detail-title').textContent = '正在加载…';
  try {
    const detail = await api(`/api/series/${encodeURIComponent(seriesId)}`);
    state.detail = detail.series;
    state.selected.clear();
    document.querySelectorAll('.result-item').forEach(item => item.classList.toggle('is-active', item.dataset.series === String(seriesId)));
    addLibrary(state.detail);
    writeHash('search', { q: state.searchQuery, page: state.searchPage > 1 ? state.searchPage : '', series: seriesId });
    renderDetail();
  } catch (error) {
    $('detail-title').textContent = '加载失败';
    toast(error.message, true);
  }
}
function renderDetail() {
  const detail = state.detail;
  if (!detail) return;
  $('detail-title').textContent = detail.series_title;
  $('detail-info').textContent = [`共 ${detail.total || detail.episodes?.length || 0} 集`, detail.heat || '',
    fmtRating(detail.rating), detail.like_count ? `${fmtCount(detail.like_count)}赞` : '',
    detail.favorite_count ? `${fmtCount(detail.favorite_count)}藏` : ''].filter(Boolean).join(' · ');
  $('detail-intro').textContent = detail.intro || '';
  const poster = $('detail-poster');
  poster.className = `poster ${tone(detail.series_id)}`;
  poster.querySelector('.poster-art').dataset.glyph = detail.series_title.slice(0, 1);
  poster.querySelector('img')?.remove();
  if (detail.cover) {
    const img = document.createElement('img');
    img.dataset.cover = '1'; img.src = detail.cover; img.alt = detail.series_title;
    poster.appendChild(img); wireImages(poster);
  }
  $('detail-favorite').textContent = state.favorites.includes(String(detail.series_id)) ? '✓ 已追剧' : '＋ 追剧';
  setHtml('episodes', (detail.episodes || []).map(ep => `<button type="button" class="episode" data-vid="${esc(ep.vid)}" data-episode="${esc(ep.vid_index)}" title="单击选中，双击播放">${esc(ep.vid_index)}</button>`).join(''));
  updateSelection();
}
function updateSelection() {
  $('selection-count').textContent = `已选 ${state.selected.size} 集`;
  $('download-selected').disabled = state.selected.size === 0;
  document.querySelectorAll('#episodes .episode').forEach(button => button.classList.toggle('is-selected', state.selected.has(button.dataset.vid)));
}
async function downloadSelected() {
  if (!state.detail || !state.selected.size) return;
  try {
    await api('/api/downloads', { method: 'POST', body: { seriesId: String(state.detail.series_id), episodeIds: [...state.selected], quality: $('download-quality').value } });
    toast(`已提交 ${state.selected.size} 集下载任务`);
    state.selected.clear(); updateSelection();
    navigate('tasks');
  } catch (error) { toast(error.message, true); }
}
function toggleFavorite(seriesId) {
  const id = String(seriesId);
  const index = state.favorites.indexOf(id);
  if (index >= 0) state.favorites.splice(index, 1); else state.favorites.unshift(id);
  saveJSON('hg_favorites', state.favorites);
  const label = index >= 0 ? '＋ 追剧' : '✓ 已追剧';
  $('detail-favorite').textContent = label;
  $('player-favorite').textContent = label;
  toast(index >= 0 ? '已取消追剧' : '已加入追剧');
  if (state.view === 'library') renderLibrary();
}
function addLibrary(series) {
  if (!series?.series_id) return;
  if (!state.library.some(item => String(item.series_id) === String(series.series_id))) {
    state.library.unshift({ series_id: String(series.series_id), series_title: series.series_title, cover: series.cover, total: series.total || series.episodes?.length || 0, addedAt: Date.now() });
    saveJSON('hg_library', state.library);
  }
}

/* ---------- player ---------- */
async function openPlayer(seriesId, vid) {
  navigate('player');
  const id = String(seriesId);
  let detail = state.player.seriesId === id ? state.player.detail : null;
  if (!detail) {
    $('player-loading').hidden = false;
    $('player-loading-text').textContent = '正在加载剧集目录…';
    try { detail = (await api(`/api/series/${encodeURIComponent(id)}`)).series; }
    catch (error) { $('player-loading').hidden = true; toast(error.message, true); return; }
  }
  state.player.seriesId = id;
  state.player.detail = detail;
  addLibrary(detail);
  const episodes = detail.episodes || [];
  const episode = episodes.find(item => String(item.vid) === String(vid)) || episodes[0];
  if (!episode) { toast('本剧暂无可播放分集', true); return; }
  state.player.vid = String(episode.vid);
  writeHash('player', { series: id, vid: state.player.vid });
  $('player-title-text').textContent = detail.series_title;
  $('player-episode').textContent = `第 ${episode.vid_index} 集 · ${episode.title || ''}`;
  $('player-source').textContent = '在线播放';
  const bg = $('player-bg');
  bg.dataset.glyph = detail.series_title.slice(0, 1);
  bg.style.setProperty('--g1', 'rgba(255,77,109,.32)');
  bg.style.setProperty('--g2', 'rgba(255,165,61,.2)');
  $('player-favorite').textContent = state.favorites.includes(id) ? '✓ 已追剧' : '＋ 追剧';
  setHtml('player-episodes', episodes.map(item => `<button type="button" class="episode ${String(item.vid) === state.player.vid ? 'is-current' : ''}" data-play-vid="${esc(item.vid)}" title="${esc(item.title || '')}">${esc(item.vid_index)}</button>`).join(''));
  saveHistory(detail, episode);
  await loadPlayback();
  loadDanmaku();
  loadComments();
}
async function loadPlayback() {
  const video = $('video');
  video.pause();
  video.removeAttribute('src');
  video.load();
  state.player.playing = false;
  $('player-frame').classList.remove('is-playing');
  $('player-loading').hidden = false;
  $('player-loading-text').textContent = '正在准备片源（首次需要解密缓存）…';
  try {
    const result = await api('/api/play-info', { method: 'POST', body: { seriesId: state.player.seriesId, vid: state.player.vid, quality: state.settings.quality } });
    state.player.meta = result.meta;
    $('player-source').textContent = `在线播放 · ${result.meta.provider || result.meta.source || '官方源'} · ${result.meta.quality || ''}`;
    video.src = result.src;
    video.load();
    if (state.settings.autoplay) video.play().catch(() => {});
    toast('片源已就绪');
  } catch (error) {
    $('player-loading-text').textContent = `片源准备失败：${error.message}`;
    toast(error.message, true);
  }
}
function saveHistory(detail, episode) {
  const key = `${detail.series_id}:${episode.vid}`;
  const record = {
    key, seriesId: String(detail.series_id), seriesTitle: detail.series_title, cover: detail.cover,
    vid: String(episode.vid), index: episode.vid_index, title: episode.title || '',
    position: 0, duration: 0, updatedAt: Date.now(),
  };
  const old = state.history.find(item => item.key === key);
  if (old) Object.assign(old, record, { position: old.position, duration: old.duration });
  else state.history.unshift(record);
  state.history = state.history.slice(0, 200);
  saveJSON('hg_history', state.history);
}
function loadDanmaku() {
  state.player.danmaku = [];
  state.player.shown.clear();
  $('danmaku-layer').innerHTML = '';
  $('danmaku-status').textContent = '正在加载官方弹幕…';
  $('danmaku-count').textContent = '';
  api('/api/danmaku', { method: 'POST', body: { seriesId: state.player.seriesId, vid: state.player.vid } })
    .then(data => {
      state.player.danmaku = (data.items || []).slice().sort((a, b) => a.time - b.time);
      $('danmaku-count').textContent = `${state.player.danmaku.length} 条`;
      $('danmaku-status').textContent = data.error || data.notice || (data.items?.length ? '弹幕已就绪，播放时将按时间轴出现。' : '本集暂无弹幕。');
    })
    .catch(error => { $('danmaku-status').textContent = `弹幕暂不可用：${error.message}`; });
}
function loadComments() {
  setHtml('comment-list', '<p class="empty-state">正在加载评论…</p>');
  api('/api/comments', { method: 'POST', body: { seriesId: state.player.seriesId, episodeId: state.player.vid } })
    .then(data => {
      const items = (data.items || []).filter(item => item && item.content);
      setHtml('comment-list', items.length
        ? items.map(item => `<div class="comment"><strong>红果用户</strong><p>${esc(item.content)}</p></div>`).join('')
        : '<p class="empty-state">本集暂无公开评论</p>');
    })
    // 官网公开评论时常返回 404，对用户只给出友好提示，不暴露 HTTP/接口细节。
    .catch(() => setHtml('comment-list', '<p class="empty-state">评论暂时无法加载，请稍后再试</p>'));
}
function spawnDanmaku(current) {
  if (!state.settings.danmaku || !state.player.danmaku.length) return;
  const layer = $('danmaku-layer');
  for (const item of state.player.danmaku) {
    if (Math.abs(item.time - current) > .45 || state.player.shown.has(item)) continue;
    state.player.shown.add(item);
    const node = document.createElement('span');
    node.className = 'danmaku-item';
    node.textContent = item.text || '';
    node.style.top = `${4 + Math.random() * 72}%`;
    node.style.color = item.color || '#fff';
    node.style.animationDuration = `${8 + Math.random() * 4}s`;
    node.addEventListener('animationend', () => node.remove());
    layer.appendChild(node);
    if (layer.children.length > 40) layer.firstElementChild.remove();
  }
}
function togglePlay() {
  const video = $('video');
  if (!video.src) { toast('请先打开一集', true); return; }
  if (video.paused) video.play().catch(error => toast(error.message, true));
  else video.pause();
}
function nextEpisode(step) {
  const episodes = state.player.detail?.episodes || [];
  const index = episodes.findIndex(item => String(item.vid) === state.player.vid);
  const target = episodes[index + step];
  if (target) openPlayer(state.player.seriesId, target.vid);
  else toast(step > 0 ? '已经是最后一集' : '已经是第一集');
}
function syncAutoplayToggle() {
  const button = $('autoplay-toggle');
  if (!button) return;
  const on = !!state.settings.autoplay;
  button.classList.toggle('is-active', on);
  button.setAttribute('aria-pressed', String(on));
  button.title = on ? '自动连播：开（点击关闭）' : '自动连播：关（点击开启）';
}
function setupPlayerEvents() {
  const video = $('video');
  video.addEventListener('play', () => { state.player.playing = true; $('player-frame').classList.add('is-playing'); });
  video.addEventListener('pause', () => { state.player.playing = false; $('player-frame').classList.remove('is-playing'); });
  video.addEventListener('loadedmetadata', () => {
    $('player-loading').hidden = true;
    $('play-duration').textContent = fmtTime(video.duration);
    const record = state.history.find(item => item.key === `${state.player.seriesId}:${state.player.vid}`);
    if (record?.position && record.position < video.duration - 5) video.currentTime = record.position;
  });
  video.addEventListener('canplay', () => { $('player-loading').hidden = true; });
  video.addEventListener('error', () => {
    if (!video.currentSrc && !video.src) return;
    $('player-loading').hidden = true;
    toast('视频解码失败，本片源可能不被当前浏览器支持', true);
  });
  video.addEventListener('timeupdate', () => {
    $('play-time').textContent = fmtTime(video.currentTime);
    if (video.duration) $('seek').value = Math.round(video.currentTime / video.duration * 100);
    spawnDanmaku(video.currentTime);
  });
  video.addEventListener('ended', () => {
    if (!state.settings.autoplay) return;
    const episodes = state.player.detail?.episodes || [];
    const index = episodes.findIndex(item => String(item.vid) === state.player.vid);
    if (index >= 0 && index + 1 < episodes.length) {
      toast(`即将播放第 ${episodes[index + 1].vid_index} 集…`);
      nextEpisode(1);
    } else {
      toast('已是最后一集');
    }
  });
  $('autoplay-toggle').addEventListener('click', () => {
    state.settings.autoplay = !state.settings.autoplay;
    saveJSON('hg_settings', state.settings);
    $('setting-autoplay').checked = state.settings.autoplay;
    syncAutoplayToggle();
    toast(state.settings.autoplay ? '已开启自动连播' : '已关闭自动连播');
  });
  let saveTimer = 0;
  video.addEventListener('timeupdate', () => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const record = state.history.find(item => item.key === `${state.player.seriesId}:${state.player.vid}`);
      if (record) { record.position = video.currentTime; record.duration = video.duration || 0; record.updatedAt = Date.now(); saveJSON('hg_history', state.history); }
    }, 3000);
  });
  $('seek').addEventListener('input', event => {
    if (video.duration) video.currentTime = Number(event.target.value) / 100 * video.duration;
  });
  $('speed').addEventListener('change', event => { video.playbackRate = Number(event.target.value); });
  $('danmaku-toggle').addEventListener('click', () => {
    state.settings.danmaku = !state.settings.danmaku;
    saveJSON('hg_settings', state.settings);
    $('setting-danmaku').checked = state.settings.danmaku;
    if (!state.settings.danmaku) $('danmaku-layer').innerHTML = '';
    toast(state.settings.danmaku ? '弹幕已开启' : '弹幕已关闭');
  });
  $('fullscreen').addEventListener('click', () => {
    const frame = $('player-frame');
    if (document.fullscreenElement) document.exitFullscreen();
    else frame.requestFullscreen?.();
  });
  $('center-play').addEventListener('click', togglePlay);
  $('play-toggle').addEventListener('click', togglePlay);
  video.addEventListener('click', togglePlay);
}

/* ---------- library ---------- */
function renderLibrary() {
  const type = document.querySelector('[data-library].is-active')?.dataset.library || 'library';
  let items = [];
  if (type === 'library') items = state.library.map(item => ({ ...item, series_title: item.series_title || item.title }));
  else if (type === 'favorites') items = state.favorites.map(id => state.library.find(item => String(item.series_id) === id) || { series_id: id, series_title: `剧集 ${id}` });
  else items = state.history.slice().sort((a, b) => b.updatedAt - a.updatedAt);
  const grid = $('library-content');
  grid.hidden = !items.length;
  $('library-empty').hidden = !!items.length;
  setHtml('library-content', items.map(item => {
    const progress = type === 'history' && item.duration ? Math.min(100, Math.round(item.position / item.duration * 100)) : 0;
    return `<button type="button" class="drama-card" data-series="${esc(item.series_id)}" data-play-vid="${type === 'history' ? esc(item.vid) : ''}">
      ${posterHTML(item)}
      <span class="drama-card-title">${esc(item.series_title || item.title)}</span>
      <span class="drama-card-sub">${type === 'history' ? `看到第 ${esc(item.index)} 集 · ${progress}%` : `${item.total || 0} 集`}</span>
      ${progress ? `<span class="task-progress"><i style="width:${progress}%"></i></span>` : ''}
    </button>`;
  }).join(''));
}

/* ---------- tasks ---------- */
async function refreshTasks() {
  try {
    const data = await api('/api/tasks');
    state.tasks = data.tasks || [];
    const valid = new Set(state.tasks.map(task => task.id));
    for (const id of state.mergeSelected) if (!valid.has(id)) state.mergeSelected.delete(id);
    renderTasks();
    $('nav-task-count').textContent = state.tasks.filter(task => ['queued', 'running'].includes(task.status)).length;
  } catch { /* 轮询失败保持静默，下个周期会自动重试 */ }
}
function filteredTasks() {
  return state.tasks.filter(task => state.taskFilter === 'all'
    || (state.taskFilter === 'active' && ['queued', 'running'].includes(task.status))
    || (state.taskFilter === 'completed' && task.status === 'completed')
    || (state.taskFilter === 'failed' && ['failed', 'cancelled', 'interrupted'].includes(task.status)));
}
function renderTasks() {
  const tasks = filteredTasks();
  $('tasks-empty').hidden = !!tasks.length;
  setHtml('tasks-list', tasks.map(task => `<div class="task-item">
    <div><strong>${esc(task.seriesTitle || '短剧')} · ${esc(task.episodeTitle || (task.type === 'merge' ? '合并合集' : `第 ${task.episodeIndex || '-'} 集`))}</strong>
      <small><span class="status status-${esc(task.status)}">${esc(STATUS[task.status] || task.status)}</span> · ${esc(task.quality || '')} · ${esc(task.error || '')}</small>
      <div class="task-progress"><i style="width:${Math.round(task.progress || 0)}%"></i></div>
    </div>
    <div class="task-actions">
      <label class="hint task-check"><input type="checkbox" data-task-check="${esc(task.id)}" ${state.mergeSelected.has(task.id) ? 'checked' : ''}> 选择</label>
      ${task.status === 'completed' ? `<button type="button" class="btn btn-quiet" data-save-task="${esc(task.id)}">${task.type === 'merge' ? '导出合集' : '保存'}</button>` : ''}
      ${['failed', 'cancelled', 'interrupted'].includes(task.status) ? `<button type="button" class="btn btn-quiet" data-retry-task="${esc(task.id)}">重试</button>` : ''}
      ${['queued', 'running'].includes(task.status) ? `<button type="button" class="btn btn-quiet" data-cancel-task="${esc(task.id)}">取消</button>` : ''}
      <button type="button" class="btn btn-quiet btn-delete" data-delete-task="${esc(task.id)}">删除</button>
    </div>
  </div>`).join(''));
  updateMergeButton();
}
function completedDownloadTasks() {
  return state.tasks.filter(task => task.type === 'download' && task.status === 'completed');
}
function updateMergeButton() {
  const button = $('merge-selected');
  // 合并只对勾选中的已完成下载任务有效。
  const mergeable = completedDownloadTasks().filter(task => state.mergeSelected.has(task.id));
  button.disabled = mergeable.length === 0;
  button.textContent = mergeable.length > 1 ? `合并导出（${mergeable.length}）` : `导出（${mergeable.length}）`;
  const visible = filteredTasks();
  $('select-all-tasks').textContent = visible.length && visible.every(task => state.mergeSelected.has(task.id)) ? '取消全选' : '全选';
  const deleteSelected = $('delete-selected-tasks');
  deleteSelected.disabled = state.mergeSelected.size === 0;
  deleteSelected.textContent = state.mergeSelected.size ? `删除所选（${state.mergeSelected.size}）` : '删除所选';
}
// 选中当前列表的全部任务；再次点击取消全选。
function toggleSelectAllTasks() {
  const visible = filteredTasks();
  if (!visible.length) { toast('当前没有任务可选择', true); return; }
  const allSelected = visible.every(task => state.mergeSelected.has(task.id));
  if (allSelected) visible.forEach(task => state.mergeSelected.delete(task.id));
  else visible.forEach(task => state.mergeSelected.add(task.id));
  renderTasks();
}
// 直接触发浏览器下载，避免把大文件整体读入内存。
function exportTaskFile(taskId) {
  const anchor = document.createElement('a');
  anchor.href = `/api/files/${taskId}?clientId=${encodeURIComponent(state.clientId)}`;
  anchor.download = '';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  toast('已开始导出到本地');
}
// 合并所选分集并在完成后自动导出；单选时直接下载，无需合并。
async function mergeAndExport() {
  const ids = completedDownloadTasks().filter(task => state.mergeSelected.has(task.id)).map(task => task.id);
  if (!ids.length) return;
  if (ids.length === 1) { exportTaskFile(ids[0]); return; }
  try {
    const { task } = await api('/api/merge', { method: 'POST', body: { taskIds: ids } });
    state.mergeSelected.clear();
    renderTasks();
    toast(`正在合并 ${ids.length} 集，完成后自动导出`);
    const deadline = Date.now() + 10 * 60 * 1000;
    const timer = setInterval(async () => {
      if (state.view !== 'tasks') { clearInterval(timer); return; }
      try {
        const data = await api('/api/tasks');
        state.tasks = data.tasks || [];
        const merged = state.tasks.find(item => item.id === task.id);
        if (merged?.status === 'completed') {
          clearInterval(timer);
          renderTasks();
          exportTaskFile(task.id);
          toast('合并完成，已开始导出');
        } else if (merged && ['failed', 'cancelled', 'interrupted'].includes(merged.status)) {
          clearInterval(timer);
          renderTasks();
          toast(`合并失败：${merged.error || '请重试'}`, true);
        } else if (Date.now() > deadline) {
          clearInterval(timer);
          toast('合并超时，请在下载管理中手动导出', true);
        }
      } catch { /* 轮询期间网络波动忽略 */ }
    }, 1500);
  } catch (error) { toast(error.message, true); }
}
function saveTaskFile(taskId) { exportTaskFile(taskId); }
// 用户主动删除：确认后移除任务记录，并删除该任务对应的视频文件。
async function deleteTask(taskId) {
  const task = state.tasks.find(item => item.id === taskId);
  if (!task) return;
  const label = `${task.seriesTitle || '短剧'}${task.episodeTitle || (task.type === 'merge' ? '合并合集' : ` 第 ${task.episodeIndex || '-'} 集`)}`;
  const hint = task.status === 'completed' ? '对应的视频文件也会一并删除，且不可恢复。' : '任务记录会被删除。';
  if (!confirm(`确定删除「${label}」吗？${hint}`)) return;
  try {
    const result = await api('/api/tasks/delete', { method: 'POST', body: { taskIds: [taskId] } });
    state.mergeSelected.delete(taskId);
    await refreshTasks();
    toast(result.removedFiles ? `已删除记录，并移除 ${result.removedFiles} 个文件` : '已删除记录');
  } catch (error) { toast(error.message, true); }
}
// 批量删除勾选的任务：确认后一次性移除记录及对应文件。
async function deleteSelectedTasks() {
  const ids = [...state.mergeSelected];
  if (!ids.length) return;
  const selected = state.tasks.filter(task => ids.includes(task.id));
  const hasFiles = selected.some(task => task.status === 'completed');
  const hint = hasFiles ? '已下载的视频文件也会一并删除，且不可恢复。' : '任务记录会被删除。';
  if (!confirm(`确定删除选中的 ${ids.length} 条任务吗？${hint}`)) return;
  try {
    let removedFiles = 0;
    for (let i = 0; i < ids.length; i += 500) {
      const result = await api('/api/tasks/delete', { method: 'POST', body: { taskIds: ids.slice(i, i + 500) } });
      removedFiles += result.removedFiles || 0;
    }
    const gone = new Set(ids);
    for (const id of gone) state.mergeSelected.delete(id);
    await refreshTasks();
    toast(removedFiles ? `已删除 ${ids.length} 条记录，并移除 ${removedFiles} 个文件` : `已删除 ${ids.length} 条记录`);
  } catch (error) { toast(error.message, true); }
}

/* ---------- settings & events ---------- */
function bindSettings() {
  const quality = $('setting-quality');
  quality.value = state.settings.quality;
  $('setting-autoplay').checked = !!state.settings.autoplay;
  $('setting-danmaku').checked = state.settings.danmaku !== false;
  $('download-quality').value = state.settings.quality;
  quality.addEventListener('change', () => {
    state.settings.quality = quality.value;
    $('download-quality').value = quality.value;
    saveJSON('hg_settings', state.settings);
  });
  $('download-quality').addEventListener('change', () => {
    state.settings.quality = $('download-quality').value;
    quality.value = state.settings.quality;
    saveJSON('hg_settings', state.settings);
  });
  $('setting-autoplay').addEventListener('change', event => {
    state.settings.autoplay = event.target.checked;
    saveJSON('hg_settings', state.settings);
    syncAutoplayToggle();
  });
  syncAutoplayToggle();
  $('setting-danmaku').addEventListener('change', event => {
    state.settings.danmaku = event.target.checked;
    $('danmaku-toggle').textContent = state.settings.danmaku ? '弹' : '弹';
    if (!state.settings.danmaku) $('danmaku-layer').innerHTML = '';
    saveJSON('hg_settings', state.settings);
  });
  $('clear-local').addEventListener('click', () => {
    if (!confirm('确定清除本地剧库、收藏与观看记录？服务端下载任务不受影响。')) return;
    ['hg_library', 'hg_favorites', 'hg_history'].forEach(key => localStorage.removeItem(key));
    state.library = []; state.favorites = []; state.history = [];
    renderLibrary(); toast('本地记录已清除');
  });
}
function bindEvents() {
  document.querySelectorAll('[data-nav]').forEach(button => button.addEventListener('click', () => navigate(button.dataset.nav)));
  $('settings-btn').addEventListener('click', () => navigate('settings'));
  $('header-search').addEventListener('submit', event => {
    event.preventDefault();
    const query = $('header-query').value.trim();
    if (!query) return;
    navigate('search'); runSearch(query, 1);
  });
  $('search-form').addEventListener('submit', event => {
    event.preventDefault();
    const query = $('search-query').value.trim();
    if (query) runSearch(query, 1);
  });
  $('prev-page').addEventListener('click', () => runSearch(state.searchQuery, Math.max(1, state.searchPage - 1)));
  $('next-page').addEventListener('click', () => runSearch(state.searchQuery, state.searchPage + 1));
  $('hero-play').addEventListener('click', () => state.heroCurrent && openPlayer(state.heroCurrent.series_id));
  $('hero-detail').addEventListener('click', () => state.heroCurrent && (navigate('search'), selectSeries(state.heroCurrent.series_id)));
  $('refresh-new').addEventListener('click', () => {
    if ($('refresh-new').dataset.reset) {
      delete $('refresh-new').dataset.reset;
      $('refresh-new').textContent = '换一批 ↻';
      $('new-title').textContent = '新剧上线';
      state.discoverPage = 1;
      loadDiscover();
    } else {
      state.discoverPage = (state.discoverPage % 5) + 1;
      loadFreshPage(state.discoverPage);
    }
  });
  $('detail-play').addEventListener('click', () => state.detail && openPlayer(state.detail.series_id));
  $('detail-favorite').addEventListener('click', () => state.detail && toggleFavorite(state.detail.series_id));
  $('player-favorite').addEventListener('click', () => state.player.seriesId && toggleFavorite(state.player.seriesId));
  $('player-download').addEventListener('click', () => {
    const episode = state.player.detail?.episodes?.find(item => String(item.vid) === state.player.vid);
    if (!episode) return;
    api('/api/downloads', { method: 'POST', body: { seriesId: state.player.seriesId, episodeIds: [String(episode.vid)], quality: state.settings.quality } })
      .then(() => { toast('已提交下载任务'); navigate('tasks'); })
      .catch(error => toast(error.message, true));
  });
  $('select-all').addEventListener('click', () => {
    (state.detail?.episodes || []).forEach(episode => state.selected.add(String(episode.vid)));
    updateSelection();
  });
  $('clear-selection').addEventListener('click', () => { state.selected.clear(); updateSelection(); });
  $('download-selected').addEventListener('click', downloadSelected);
  document.querySelectorAll('[data-library]').forEach(button => button.addEventListener('click', () => {
    document.querySelectorAll('[data-library]').forEach(item => item.classList.toggle('is-active', item === button));
    renderLibrary();
  }));
  document.querySelectorAll('[data-task-filter]').forEach(button => button.addEventListener('click', () => {
    document.querySelectorAll('[data-task-filter]').forEach(item => item.classList.toggle('is-active', item === button));
    state.taskFilter = button.dataset.taskFilter;
    renderTasks();
  }));
  $('select-all-tasks').addEventListener('click', toggleSelectAllTasks);
  $('merge-selected').addEventListener('click', mergeAndExport);
  $('delete-selected-tasks').addEventListener('click', deleteSelectedTasks);
  document.addEventListener('click', event => {
    const target = event.target;
    const nav = target.closest('[data-nav]'); if (nav) return;
    const series = target.closest('[data-series]');
    if (series) {
      const vid = series.dataset.playVid;
      if (vid) openPlayer(series.dataset.series, vid);
      else if (state.view === 'player') openPlayer(series.dataset.series);
      else { navigate('search'); selectSeries(series.dataset.series); }
      return;
    }
    const hero = target.closest('[data-hero]');
    if (hero) { showHero(Number(hero.dataset.hero)); return; }
    const rank = target.closest('[data-rank]');
    if (rank) { loadRank(rank.dataset.rank); return; }
    const rankJump = target.closest('[data-rank-jump]');
    if (rankJump) {
      loadRank(rankJump.dataset.rankJump);
      const board = $('rank-board');
      board?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      board?.classList.add('is-flash');
      setTimeout(() => board?.classList.remove('is-flash'), 1800);
      return;
    }
    const category = target.closest('[data-category]');
    if (category) { loadCategory(category.dataset.category); return; }
    const episode = target.closest('[data-vid]');
    if (episode) {
      if (state.selected.has(episode.dataset.vid)) state.selected.delete(episode.dataset.vid);
      else state.selected.add(episode.dataset.vid);
      updateSelection(); return;
    }
    const playEpisode = target.closest('[data-play-vid]');
    if (playEpisode) { openPlayer(playEpisode.dataset.series || state.player.seriesId || state.detail?.series_id, playEpisode.dataset.playVid); return; }
    const retry = target.closest('[data-retry-task]');
    if (retry) { api(`/api/tasks/${retry.dataset.retryTask}/retry`, { method: 'POST', body: {} }).then(() => refreshTasks()).catch(error => toast(error.message, true)); return; }
    const cancel = target.closest('[data-cancel-task]');
    if (cancel) { api(`/api/tasks/${cancel.dataset.cancelTask}/cancel`, { method: 'POST', body: {} }).then(() => refreshTasks()).catch(error => toast(error.message, true)); return; }
    const save = target.closest('[data-save-task]');
    if (save) { saveTaskFile(save.dataset.saveTask); return; }
    const remove = target.closest('[data-delete-task]');
    if (remove) { deleteTask(remove.dataset.deleteTask); return; }
  });
  document.addEventListener('dblclick', event => {
    const episode = event.target.closest('#episodes [data-vid]');
    if (episode && state.detail) openPlayer(state.detail.series_id, episode.dataset.vid);
  });
  document.addEventListener('change', event => {
    const checkbox = event.target.closest('[data-task-check]');
    if (!checkbox) return;
    if (checkbox.checked) state.mergeSelected.add(checkbox.dataset.taskCheck);
    else state.mergeSelected.delete(checkbox.dataset.taskCheck);
    updateMergeButton();
  });
  window.addEventListener('scroll', () => $('site-header').classList.toggle('is-scrolled', window.scrollY > 8), { passive: true });
}
function videoPause() {
  $('video').pause();
  $('video').removeAttribute('src');
  $('video').load();
}

async function init() {
  bindEvents();
  bindSettings();
  setupPlayerEvents();
  bindRail();
  window.addEventListener('hashchange', () => {
    const { view, params } = readHash();
    const rawView = (location.hash || '').replace(/^#/, '').split('?')[0];
    if (!VIEWS.has(rawView)) { navigate('discover', false); writeHash('discover'); return; }
    if (view === 'player' && params.series && params.series !== state.player.seriesId) openPlayer(params.series, params.vid || undefined);
    else if (view === 'search' && ((params.q || '') !== state.searchQuery || (params.series || '') !== String(state.detail?.series_id || ''))) {
      navigate('search', false);
      if (params.q) runSearch(params.q, Number(params.page) || 1);
      if (params.series) selectSeries(params.series);
    } else if (view !== state.view) navigate(view, false);
  });
  await boot();
  state.taskTimer = setInterval(() => { if (state.view === 'tasks') refreshTasks(); }, 5000);
}
init();
