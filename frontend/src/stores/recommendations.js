import { defineStore } from 'pinia';
import { ref } from 'vue';
import { getCatalog } from '@api/catalog';
import { searchDrama } from '@api/search';

const MAX_ITEMS = 8;
const cache = new Map();

function seriesSeed(title = '') {
  return String(title)
    .replace(/第[0-9一二三四五六七八九十百千万两]+[季部篇卷集]/g, '')
    .replace(/[（(].*?[)）]/g, '')
    .trim()
    .slice(0, 20);
}

function normalize(item) {
  return {
    series_id: String(item.series_id || ''),
    series_title: String(item.series_title || ''),
    cover: String(item.cover || ''),
    episode_count: Number(item.episode_count || item.total || 0) || 0,
    total: Number(item.total || item.episode_count || 0) || 0,
    rating: Number(item.rating || 0) || 0,
    play_count: Number(item.play_count || 0) || 0,
    heat: String(item.heat || ''),
  };
}

export const useRecommendationsStore = defineStore('recommendations', () => {
  const items = ref([]);
  const status = ref('');
  const loading = ref(false);
  let requestId = 0;

  async function loadFor(seriesId, title) {
    const id = String(seriesId || '');
    if (!id) return;
    const cached = cache.get(id);
    if (cached) {
      items.value = cached.items;
      status.value = cached.status;
      return;
    }
    const current = ++requestId;
    items.value = [];
    status.value = '正在加载相关推荐…';
    loading.value = true;
    const result = [];
    const seen = new Set([id]);
    const seed = seriesSeed(title);

    try {
      // 服务端同时只允许一个上游查询，搜索与热播必须串行。
      if (seed.length >= 2) {
        try {
          const data = await searchDrama(seed, 1);
          if (current !== requestId) return;
          for (const raw of data.results || []) {
            const item = normalize(raw);
            if (!item.series_id || seen.has(item.series_id)) continue;
            seen.add(item.series_id);
            result.push(item);
            if (result.length >= MAX_ITEMS) break;
          }
        } catch { /* 同系列搜索失败时回退到热播 */ }
      }
      if (result.length < MAX_ITEMS) {
        try {
          const data = await getCatalog('hot-drama', 1);
          if (current !== requestId) return;
          for (const raw of data.results || []) {
            const item = normalize(raw);
            if (!item.series_id || seen.has(item.series_id)) continue;
            seen.add(item.series_id);
            result.push(item);
            if (result.length >= MAX_ITEMS) break;
          }
        } catch { /* 热播补位失败时保留已有结果 */ }
      }
      if (current !== requestId) return;
      items.value = result;
      status.value = result.length ? '' : '相关推荐暂不可用';
      cache.set(id, { items: result, status: status.value });
      if (cache.size > 24) cache.delete(cache.keys().next().value);
    } finally {
      if (current === requestId) loading.value = false;
    }
  }

  return { items, status, loading, loadFor };
});
