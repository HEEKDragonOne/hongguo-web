import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { loadJSON, saveJSON } from '@utils/storage';
import { useUiStore } from './ui';

export const useLibraryStore = defineStore('library', () => {
  const library = ref(loadJSON('hg_library', []));
  const favorites = ref(loadJSON('hg_favorites', []));
  const history = ref(loadJSON('hg_history', []));
  const libraryTab = ref('library');

  const libraryItems = computed(() => {
    let items = [];
    if (libraryTab.value === 'library') {
      items = library.value.map(item => ({ ...item, series_title: item.series_title || item.title }));
    } else if (libraryTab.value === 'favorites') {
      items = favorites.value.map(
        id => library.value.find(item => String(item.series_id) === id) || { series_id: id, series_title: `剧集 ${id}` },
      );
    } else {
      items = history.value.slice().sort((a, b) => b.updatedAt - a.updatedAt);
    }
    return items.map(item => ({
      ...item,
      progress:
        libraryTab.value === 'history' && item.duration ? Math.min(100, Math.round((item.position / item.duration) * 100)) : 0,
    }));
  });

  function isFavorite(seriesId) {
    return favorites.value.includes(String(seriesId));
  }

  function toggleFavorite(seriesId) {
    const id = String(seriesId);
    const index = favorites.value.indexOf(id);
    if (index >= 0) favorites.value.splice(index, 1);
    else favorites.value.unshift(id);
    saveJSON('hg_favorites', favorites.value);
    useUiStore().toast(index >= 0 ? '已取消追剧' : '已加入追剧');
  }

  function addLibrary(series) {
    if (!series?.series_id) return;
    if (!library.value.some(item => String(item.series_id) === String(series.series_id))) {
      library.value.unshift({
        series_id: String(series.series_id),
        series_title: series.series_title,
        cover: series.cover,
        total: series.total || series.episodes?.length || 0,
        addedAt: Date.now(),
      });
      saveJSON('hg_library', library.value);
    }
  }

  function saveHistory(detail, episode) {
    const key = `${detail.series_id}:${episode.vid}`;
    const record = {
      key,
      seriesId: String(detail.series_id),
      seriesTitle: detail.series_title,
      cover: detail.cover,
      vid: String(episode.vid),
      index: episode.vid_index,
      title: episode.title || '',
      position: 0,
      duration: 0,
      updatedAt: Date.now(),
    };
    const old = history.value.find(item => item.key === key);
    if (old) Object.assign(old, record, { position: old.position, duration: old.duration });
    else history.value.unshift(record);
    history.value = history.value.slice(0, 200);
    saveJSON('hg_history', history.value);
  }

  function clearLocal() {
    ['hg_library', 'hg_favorites', 'hg_history'].forEach(key => localStorage.removeItem(key));
    library.value = [];
    favorites.value = [];
    history.value = [];
  }

  return { library, favorites, history, libraryTab, libraryItems, isFavorite, toggleFavorite, addLibrary, saveHistory, clearLocal };
});
