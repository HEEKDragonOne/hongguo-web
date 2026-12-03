import { defineStore } from 'pinia';
import { computed, reactive, ref, watch } from 'vue';
import { loadJSON, saveJSON } from '@utils/storage';
import { useUiStore } from './ui';

export const useLibraryStore = defineStore('library', () => {
  const library = ref(loadJSON('hg_library', []));
  const favorites = ref(loadJSON('hg_favorites', []));
  const history = ref(loadJSON('hg_history', []));
  const libraryTab = ref('library');
  const selected = reactive(new Set());

  const libraryItems = computed(() => {
    let items = [];
    if (libraryTab.value === 'library') {
      items = library.value.map(item => ({
        ...item,
        series_title: item.series_title || item.title,
        itemKey: `lib:${item.series_id}`,
      }));
    } else if (libraryTab.value === 'favorites') {
      items = favorites.value.map(id => {
        const found = library.value.find(item => String(item.series_id) === id) || { series_id: id, series_title: `剧集 ${id}` };
        return { ...found, itemKey: `fav:${id}` };
      });
    } else {
      items = history.value
        .slice()
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .map(item => ({ ...item, itemKey: `his:${item.key}` }));
    }
    return items.map(item => ({
      ...item,
      progress:
        libraryTab.value === 'history' && item.duration ? Math.min(100, Math.round((item.position / item.duration) * 100)) : 0,
    }));
  });

  const selectAllLabel = computed(() =>
    libraryItems.value.length && libraryItems.value.every(item => selected.has(item.itemKey)) ? '取消全选' : '全选',
  );
  const deleteSelectedLabel = computed(() => (selected.size ? `删除所选（${selected.size}）` : '删除所选'));

  watch(libraryTab, () => selected.clear());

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

  function onItemCheck(key, checked) {
    if (checked) selected.add(key);
    else selected.delete(key);
  }

  function toggleSelectAll() {
    const items = libraryItems.value;
    if (!items.length) {
      useUiStore().toast('当前没有内容可选择', true);
      return;
    }
    const allSelected = items.every(item => selected.has(item.itemKey));
    if (allSelected) items.forEach(item => selected.delete(item.itemKey));
    else items.forEach(item => selected.add(item.itemKey));
  }

  function deleteSelected() {
    if (!selected.size) return;
    const keys = new Set(selected);
    const count = keys.size;
    if (libraryTab.value === 'library') {
      library.value = library.value.filter(item => !keys.has(`lib:${item.series_id}`));
      favorites.value = favorites.value.filter(id => !keys.has(`lib:${id}`));
      history.value = history.value.filter(item => !keys.has(`lib:${item.seriesId}`));
      saveJSON('hg_library', library.value);
      saveJSON('hg_favorites', favorites.value);
      saveJSON('hg_history', history.value);
    } else if (libraryTab.value === 'favorites') {
      favorites.value = favorites.value.filter(id => !keys.has(`fav:${id}`));
      saveJSON('hg_favorites', favorites.value);
    } else {
      history.value = history.value.filter(item => !keys.has(`his:${item.key}`));
      saveJSON('hg_history', history.value);
    }
    selected.clear();
    useUiStore().toast(`已删除 ${count} 条记录`);
  }

  function clearLocal() {
    ['hg_library', 'hg_favorites', 'hg_history'].forEach(key => localStorage.removeItem(key));
    library.value = [];
    favorites.value = [];
    history.value = [];
    selected.clear();
  }

  return {
    library,
    favorites,
    history,
    libraryTab,
    libraryItems,
    selected,
    selectAllLabel,
    deleteSelectedLabel,
    isFavorite,
    toggleFavorite,
    addLibrary,
    saveHistory,
    onItemCheck,
    toggleSelectAll,
    deleteSelected,
    clearLocal,
  };
});
