import { defineStore } from 'pinia';
import { computed, reactive, ref } from 'vue';
import { getCategories, getCatalog, getSeries } from '@api/catalog';
import { searchDrama } from '@api/search';
import { submitDownload, updateQueueSettings } from '@api/download';
import { navigate, writeRoute } from '@composables/useNavigation';
import { CATEGORY_FALLBACK } from '@utils/constants';
import { cardMeta, fmtCount, fmtRating } from '@utils/format';
import { getClientId, loadSettings, saveJSON } from '@utils/storage';
import { useLibraryStore } from './library';
import { useUiStore } from './ui';

export const useAppStore = defineStore('app', () => {
  const ui = useUiStore();
  const library = useLibraryStore();

  const clientId = getClientId();
  const serverInfo = ref(null);
  const categories = ref([]);
  const rankCategory = ref('hot-drama');
  const discoverPage = ref(1);
  const freshTitle = ref('新剧上线');
  const freshMode = ref('');
  const genres = ref([]);
  const activeGenre = ref('');
  const heroItems = ref([]);
  const heroIndex = ref(0);
  const hotItems = ref([]);
  const freshItems = ref([]);
  const rankItems = ref([]);
  const searchQuery = ref('');
  const searchPage = ref(1);
  const searchResults = ref([]);
  const searchHasMore = ref(false);
  const searchStatus = ref('输入剧名开始搜索。');
  const detail = ref(null);
  const selected = reactive(new Set());
  const settings = reactive(loadSettings());
  const headerQuery = ref('');
  const searchQueryInput = ref('');
  const detailLoading = ref(false);
  const freshLoading = ref(false);
  let heroTimer = null;

  const heroCurrent = computed(() => heroItems.value[heroIndex.value] || null);
  const heroMeta = computed(() => {
    const item = heroCurrent.value;
    if (!item) return '';
    const meta = [item.episode_count ? `${item.episode_count} 集` : '', item.heat || '', fmtRating(item.rating)]
      .filter(Boolean)
      .join(' · ');
    return meta || (item.tags || []).slice(0, 3).join(' · ') || '点击进入播放';
  });
  const heroTitle = computed(() => heroCurrent.value?.series_title || '好戏正在发生');
  const heroDesc = computed(() =>
    heroCurrent.value ? heroMeta.value : '搜索、播放、下载、追剧，一站式看完每一部心动短剧。',
  );
  const rankCategories = computed(() => categories.value.filter(cat => cat.group === 'rank'));
  const detailInfo = computed(() => {
    const value = detail.value;
    if (!value) return '';
    return [
      `共 ${value.total || value.episodes?.length || 0} 集`,
      value.heat || '',
      fmtRating(value.rating),
      value.like_count ? `${fmtCount(value.like_count)}赞` : '',
      value.favorite_count ? `${fmtCount(value.favorite_count)}藏` : '',
    ]
      .filter(Boolean)
      .join(' · ');
  });
  const detailFavoriteLabel = computed(() => (library.isFavorite(detail.value?.series_id) ? '✓ 已追剧' : '＋ 追剧'));

  function showHero(index) {
    if (!heroItems.value.length) return;
    heroIndex.value = index;
  }

  async function loadDiscover() {
    try {
      const [hot, fresh, cats] = await Promise.all([
        getCatalog('hot-drama', 1),
        getCatalog('real-drama', 1),
        categories.value.length ? Promise.resolve({ categories: categories.value }) : getCategories(),
      ]);
      categories.value = cats.categories || CATEGORY_FALLBACK;
      heroItems.value = (hot.results || []).slice(0, 5);
      hotItems.value = (hot.results || []).slice(0, 14);
      freshItems.value = (fresh.results || []).slice(0, 18);
      genres.value = fresh.genres || [];
      freshTitle.value = '新剧上线';
      freshMode.value = '';
      activeGenre.value = '';
      showHero(0);
      clearInterval(heroTimer);
      if (heroItems.value.length) {
        heroTimer = setInterval(() => showHero((heroIndex.value + 1) % heroItems.value.length), 5200);
      }
      rankItems.value = rankCategory.value === 'hot-drama' ? (hot.results || []).slice(0, 12) : [];
      if (rankCategory.value !== 'hot-drama') loadRank(rankCategory.value);
    } catch (error) {
      ui.toast(`发现页加载失败：${error.message}`, true);
    }
  }

  async function loadFreshPage(page) {
    freshLoading.value = true;
    try {
      const data = await getCatalog(freshMode.value || 'real-drama', page, activeGenre.value);
      freshItems.value = data.results || [];
      if (data.genres?.length) genres.value = data.genres;
      const genreLabel = genres.value.find(item => item.slug === activeGenre.value)?.label;
      freshTitle.value = genreLabel
        ? `${genreLabel}短剧`
        : categories.value.find(item => item.slug === (freshMode.value || 'real-drama'))?.label || '新剧上线';
    } catch (error) {
      ui.toast(`换一批失败：${error.message}`, true);
    } finally {
      freshLoading.value = false;
    }
  }

  async function setGenre(slug) {
    activeGenre.value = slug || '';
    discoverPage.value = 1;
    await loadFreshPage(1);
  }

  function refreshNew() {
    if (freshMode.value) {
      freshMode.value = '';
      freshTitle.value = '新剧上线';
      discoverPage.value = 1;
      loadDiscover();
    } else {
      discoverPage.value = (discoverPage.value % 5) + 1;
      loadFreshPage(discoverPage.value);
    }
  }

  async function loadRank(slug) {
    rankCategory.value = slug;
    try {
      const data = await getCatalog(slug, 1);
      rankItems.value = data.results || [];
    } catch (error) {
      ui.toast(`榜单加载失败：${error.message}`, true);
    }
  }

  async function loadCategory(slug) {
    navigate('discover');
    freshTitle.value = categories.value.find(item => item.slug === slug)?.label || '分类结果';
    freshMode.value = slug;
    activeGenre.value = '';
    try {
      const data = await getCatalog(slug, 1);
      freshItems.value = data.results || [];
      if (data.genres?.length) genres.value = data.genres;
    } catch (error) {
      ui.toast(`分类加载失败：${error.message}`, true);
    }
  }

  async function runSearch(query, page = 1) {
    searchQuery.value = query;
    searchPage.value = page;
    headerQuery.value = query;
    searchQueryInput.value = query;
    writeRoute('search', { q: query, page: page > 1 ? page : '', series: detail.value?.series_id || '' });
    searchStatus.value = '正在搜索…';
    searchResults.value = [];
    try {
      const data = await searchDrama(query, page);
      searchResults.value = data.results || [];
      searchHasMore.value = !!data.hasMore;
      if (!searchResults.value.length) {
        searchStatus.value = '没有找到相关短剧，换个关键词试试。';
      } else {
        await selectSeries(searchResults.value[0].series_id);
      }
    } catch (error) {
      searchStatus.value = `搜索失败：${error.message}`;
      ui.toast(error.message, true);
    }
  }

  async function selectSeries(seriesId) {
    detailLoading.value = true;
    try {
      const data = await getSeries(seriesId);
      detail.value = data.series;
      selected.clear();
      library.addLibrary(detail.value);
      writeRoute('search', { q: searchQuery.value, page: searchPage.value > 1 ? searchPage.value : '', series: seriesId });
    } catch (error) {
      ui.toast(error.message, true);
      if (!detail.value) detail.value = null;
    } finally {
      detailLoading.value = false;
    }
  }

  function toggleEpisode(vid) {
    const id = String(vid);
    if (selected.has(id)) selected.delete(id);
    else selected.add(id);
  }

  async function downloadSelected() {
    if (!detail.value || !selected.size) return;
    try {
      await submitDownload({
        seriesId: String(detail.value.series_id),
        episodeIds: [...selected],
        quality: settings.quality,
      });
      ui.toast(`已提交 ${selected.size} 集下载任务`);
      selected.clear();
      navigate('tasks');
    } catch (error) {
      ui.toast(error.message, true);
    }
  }

  function saveSettings() {
    saveJSON('hg_settings', settings);
  }

  async function setConcurrency(value) {
    try {
      const result = await updateQueueSettings({ concurrency: Number(value) });
      if (serverInfo.value) serverInfo.value = { ...serverInfo.value, concurrency: result.concurrency, downloadInterval: result.downloadInterval };
      const message = result.concurrency > 3
        ? `下载并发数已设为 ${result.concurrency}，偏高可能触发来源限流，建议 1–3`
        : `下载并发数已设为 ${result.concurrency}，重启后仍保留`;
      ui.toast(message);
    } catch (error) {
      ui.toast(error.message, true);
    }
  }

  function clearLocal() {
    library.clearLocal();
    ui.toast('本地记录已清除');
  }

  function dispose() {
    clearInterval(heroTimer);
  }

  return {
    clientId,
    serverInfo,
    categories,
    rankCategory,
    discoverPage,
    freshTitle,
    freshMode,
    genres,
    activeGenre,
    heroItems,
    heroIndex,
    hotItems,
    freshItems,
    rankItems,
    searchQuery,
    searchPage,
    searchResults,
    searchHasMore,
    searchStatus,
    detail,
    selected,
    settings,
    headerQuery,
    searchQueryInput,
    detailLoading,
    freshLoading,
    heroCurrent,
    heroMeta,
    heroTitle,
    heroDesc,
    rankCategories,
    detailInfo,
    detailFavoriteLabel,
    cardMeta,
    showHero,
    loadDiscover,
    loadFreshPage,
    refreshNew,
    loadRank,
    loadCategory,
    setGenre,
    runSearch,
    selectSeries,
    toggleEpisode,
    downloadSelected,
    saveSettings,
    setConcurrency,
    clearLocal,
    dispose,
  };
});
