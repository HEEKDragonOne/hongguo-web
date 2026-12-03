import { defineStore } from 'pinia';
import { ref } from 'vue';
import { getComments } from '@api/playback';

export const useCommentsStore = defineStore('comments', () => {
  const items = ref([]);
  const status = ref('选择短剧后显示公开评论。');
  const sourceLabel = ref('公开评论');
  let requestId = 0;

  async function load(seriesId) {
    const id = String(seriesId || '');
    const current = ++requestId;
    items.value = [];
    if (!/^\d{6,30}$/.test(id)) {
      status.value = '选择短剧后显示公开评论。';
      sourceLabel.value = '公开评论';
      return;
    }
    status.value = '正在加载公开评论…';
    sourceLabel.value = '公开评论';
    try {
      const data = await getComments({ seriesId: id });
      if (current !== requestId) return;
      if (data.success === false) {
        status.value = data.error || '评论暂时无法加载，请稍后再试';
        return;
      }
      items.value = (data.items || []).filter(item => item && item.content);
      sourceLabel.value = data.scope === 'series' ? '本剧公开评论' : '本集公开评论';
      if (!items.value.length) status.value = data.notice || data.error || '暂无公开评论';
    } catch {
      if (current !== requestId) return;
      status.value = '评论暂时无法加载，请稍后再试';
    }
  }

  return { items, status, sourceLabel, load };
});
