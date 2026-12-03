const { createHash } = require('node:crypto');
const { fetchPublicDetails } = require('./public-details');

const NOTICE = '官网仅提供本集部分评论，暂未提供可用的公开翻页接口；更多评论请到红果短剧 App 查看。';
const SERIES_NOTICE = '官网本集评论页面暂不可用，以下显示本剧公开评论；更多评论请到红果短剧 App 查看。';
const SERIES_ONLY_NOTICE = '官网公开评论为本剧剧评，不与具体分集绑定；更多评论请到红果短剧 App 查看。';

async function fetchEpisodeComments(options) {
  if (!options || typeof options !== 'object' || Array.isArray(options)) return { success: false, error: '评论请求无效' };
  const { seriesId, episodeId = '', cursor = null, limit = 30 } = options;
  const hasEpisode = typeof episodeId === 'string' && /^\d{6,30}$/.test(episodeId);
  if (typeof seriesId !== 'string' || !/^\d{6,30}$/.test(seriesId) ||
      (episodeId && !hasEpisode) ||
      !Number.isInteger(limit) || limit < 1 || limit > 30) return { success: false, error: '评论请求编号或条数无效' };
  if (cursor !== null) return { success: false, source_limited: true, error: hasEpisode ? NOTICE : SERIES_NOTICE };
  let details = hasEpisode ? await fetchPublicDetails(seriesId, episodeId) : null;
  let scope = hasEpisode ? 'episode' : 'series';
  if (!details || !details.success) {
    const fallback = await fetchPublicDetails(seriesId);
    if (!fallback.success) return details || fallback;
    details = { ...fallback, episode_reviews: fallback.reviews };
    scope = 'series';
  }
  const seen = new Set();
  const items = [];
  for (const review of details.episode_reviews?.items || []) {
    // The public preview has no comment IDs; hash stable fields, excluding changing like counts.
    const id = createHash('sha256').update(JSON.stringify([seriesId, hasEpisode ? episodeId : '', review.author, review.created_at, review.content])).digest('hex');
    if (seen.has(id)) continue;
    seen.add(id);
    items.push({ id, content: review.content });
    if (items.length >= limit) break;
  }
  // shortcut: anonymous SSR exposes a preview only; use real cursors when a public paging API exists.
  return { success: true, series_id: seriesId, episode_id: hasEpisode ? episodeId : null, items, next_cursor: null,
    has_more: false, total: details.episode_reviews?.total ?? null, scope, source_limited: true,
    notice: hasEpisode ? (scope === 'series' ? SERIES_NOTICE : NOTICE) : SERIES_ONLY_NOTICE };
}

module.exports = { fetchEpisodeComments };
