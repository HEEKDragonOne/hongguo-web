import { defineStore } from 'pinia';
import { computed, reactive, ref } from 'vue';
import { cancelTask as requestCancel, deleteTasks, fileUrl, getTasks, mergeTasks, pauseQueue, resumeQueue, retryTask as requestRetry } from '@api/download';
import { useAppStore } from './app';
import { useUiStore } from './ui';

export const useTasksStore = defineStore('tasks', () => {
  const ui = useUiStore();
  const app = useAppStore();
  const tasks = ref([]);
  const taskFilter = ref('all');
  const mergeSelected = reactive(new Set());
  const queuePaused = ref(false);
  let mergeTimer = null;

  const activeTaskCount = computed(() => tasks.value.filter(task => ['queued', 'running'].includes(task.status)).length);
  // 按剧集聚合已完成的下载 vid，供详情页/播放页/剧库标记「已下载」。
  const downloadedBySeries = computed(() => {
    const map = new Map();
    for (const task of tasks.value) {
      if (task.type !== 'download' || task.status !== 'completed' || !task.seriesId || !task.vid) continue;
      if (!map.has(String(task.seriesId))) map.set(String(task.seriesId), new Set());
      map.get(String(task.seriesId)).add(String(task.vid));
    }
    return map;
  });
  function downloadedVids(seriesId) {
    return downloadedBySeries.value.get(String(seriesId)) || null;
  }
  function downloadedCount(seriesId) {
    return downloadedBySeries.value.get(String(seriesId))?.size || 0;
  }
  const statusCounts = computed(() => {
    const counts = { queued: 0, running: 0, completed: 0, failed: 0 };
    for (const task of tasks.value) {
      if (task.status === 'queued') counts.queued++;
      else if (task.status === 'running') counts.running++;
      else if (task.status === 'completed') counts.completed++;
      else counts.failed++;
    }
    return counts;
  });
  const concurrency = computed(() => app.serverInfo?.concurrency || 1);
  const filteredTasks = computed(() =>
    tasks.value.filter(
      task =>
        taskFilter.value === 'all' ||
        (taskFilter.value === 'active' && ['queued', 'running'].includes(task.status)) ||
        (taskFilter.value === 'completed' && task.status === 'completed') ||
        (taskFilter.value === 'failed' && ['failed', 'cancelled', 'interrupted'].includes(task.status)),
    ),
  );
  const mergeableTasks = computed(() =>
    tasks.value.filter(task => task.type === 'download' && task.status === 'completed' && mergeSelected.has(task.id)),
  );
  const mergeLabel = computed(() =>
    mergeableTasks.value.length > 1 ? `合并导出（${mergeableTasks.value.length}）` : `导出（${mergeableTasks.value.length}）`,
  );
  const selectAllLabel = computed(() =>
    filteredTasks.value.length && filteredTasks.value.every(task => mergeSelected.has(task.id)) ? '取消全选' : '全选',
  );
  const deleteSelectedLabel = computed(() => (mergeSelected.size ? `删除所选（${mergeSelected.size}）` : '删除所选'));

  async function refreshTasks() {
    try {
      const data = await getTasks();
      tasks.value = data.tasks || [];
      if (app.serverInfo) queuePaused.value = !!app.serverInfo.paused;
      const valid = new Set(tasks.value.map(task => task.id));
      for (const id of mergeSelected) if (!valid.has(id)) mergeSelected.delete(id);
    } catch {
      // 轮询失败保持静默
    }
  }

  function onTaskCheck(id, event) {
    if (event.target.checked) mergeSelected.add(id);
    else mergeSelected.delete(id);
  }

  function toggleSelectAllTasks() {
    const visible = filteredTasks.value;
    if (!visible.length) {
      ui.toast('当前没有任务可选择', true);
      return;
    }
    const allSelected = visible.every(task => mergeSelected.has(task.id));
    if (allSelected) visible.forEach(task => mergeSelected.delete(task.id));
    else visible.forEach(task => mergeSelected.add(task.id));
  }

  function exportTaskFile(taskId) {
    const anchor = document.createElement('a');
    anchor.href = fileUrl(taskId);
    anchor.download = '';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    ui.toast('已开始导出到本地');
  }

  async function mergeAndExport() {
    const ids = mergeableTasks.value.map(task => task.id);
    if (!ids.length) return;
    if (ids.length === 1) {
      exportTaskFile(ids[0]);
      return;
    }
    try {
      const { task } = await mergeTasks(ids);
      mergeSelected.clear();
      ui.toast(`正在合并 ${ids.length} 集，完成后自动导出`);
      clearInterval(mergeTimer);
      const deadline = Date.now() + 10 * 60 * 1000;
      mergeTimer = setInterval(async () => {
        if (ui.view !== 'tasks') {
          clearInterval(mergeTimer);
          return;
        }
        try {
          const data = await getTasks();
          tasks.value = data.tasks || [];
          const merged = tasks.value.find(item => item.id === task.id);
          if (merged?.status === 'completed') {
            clearInterval(mergeTimer);
            exportTaskFile(task.id);
            ui.toast('合并完成，已开始导出');
          } else if (merged && ['failed', 'cancelled', 'interrupted'].includes(merged.status)) {
            clearInterval(mergeTimer);
            ui.toast(`合并失败：${merged.error || '请重试'}`, true);
          } else if (Date.now() > deadline) {
            clearInterval(mergeTimer);
            ui.toast('合并超时，请在下载管理中手动导出', true);
          }
        } catch {
          // 轮询期间网络波动忽略
        }
      }, 1500);
    } catch (error) {
      ui.toast(error.message, true);
    }
  }

  async function deleteTask(taskId) {
    const task = tasks.value.find(item => item.id === taskId);
    if (!task) return;
    const label = `${task.seriesTitle || '短剧'}${task.episodeTitle || (task.type === 'merge' ? '合并合集' : ` 第 ${task.episodeIndex || '-'} 集`)}`;
    const hint = task.status === 'completed' ? '对应的视频文件也会一并删除，且不可恢复。' : '任务记录会被删除。';
    if (!confirm(`确定删除「${label}」吗？${hint}`)) return;
    try {
      const result = await deleteTasks([taskId]);
      mergeSelected.delete(taskId);
      await refreshTasks();
      ui.toast(result.removedFiles ? `已删除记录，并移除 ${result.removedFiles} 个文件` : '已删除记录');
    } catch (error) {
      ui.toast(error.message, true);
    }
  }

  async function deleteSelectedTasks() {
    const ids = [...mergeSelected];
    if (!ids.length) return;
    const selected = tasks.value.filter(task => ids.includes(task.id));
    const hasFiles = selected.some(task => task.status === 'completed');
    const hint = hasFiles ? '已下载的视频文件也会一并删除，且不可恢复。' : '任务记录会被删除。';
    if (!confirm(`确定删除选中的 ${ids.length} 条任务吗？${hint}`)) return;
    try {
      let removedFiles = 0;
      for (let i = 0; i < ids.length; i += 500) {
        const result = await deleteTasks(ids.slice(i, i + 500));
        removedFiles += result.removedFiles || 0;
      }
      for (const id of ids) mergeSelected.delete(id);
      await refreshTasks();
      ui.toast(removedFiles ? `已删除 ${ids.length} 条记录，并移除 ${removedFiles} 个文件` : `已删除 ${ids.length} 条记录`);
    } catch (error) {
      ui.toast(error.message, true);
    }
  }

  function retryTask(id) {
    requestRetry(id)
      .then(() => refreshTasks())
      .catch(error => ui.toast(error.message, true));
  }

  function cancelTask(id) {
    requestCancel(id)
      .then(() => refreshTasks())
      .catch(error => ui.toast(error.message, true));
  }

  async function toggleQueuePause() {
    try {
      const result = queuePaused.value ? await resumeQueue() : await pauseQueue();
      queuePaused.value = !!result.paused;
      ui.toast(queuePaused.value ? '队列已暂停，运行中的任务会继续完成' : '队列已继续');
    } catch (error) {
      ui.toast(error.message, true);
    }
  }

  async function retryFailedTasks() {
    const ids = tasks.value
      .filter(task => ['failed', 'cancelled', 'interrupted'].includes(task.status))
      .map(task => task.id);
    if (!ids.length) {
      ui.toast('没有需要重试的任务');
      return;
    }
    const results = await Promise.allSettled(ids.map(id => requestRetry(id)));
    const ok = results.filter(result => result.status === 'fulfilled').length;
    if (ok) mergeSelected.clear();
    await refreshTasks();
    ui.toast(ok === ids.length ? `已重新排队 ${ok} 个任务` : `已重新排队 ${ok} 个，${ids.length - ok} 个无法重试（可能已存在相同任务）`, ok !== ids.length);
  }

  async function clearCompletedTasks() {
    const ids = tasks.value.filter(task => task.status === 'completed').map(task => task.id);
    if (!ids.length) return;
    if (!confirm(`确定清空 ${ids.length} 条已完成记录吗？对应的视频文件也会一并删除，且不可恢复。`)) return;
    try {
      let removedFiles = 0;
      for (let i = 0; i < ids.length; i += 500) {
        const result = await deleteTasks(ids.slice(i, i + 500));
        removedFiles += result.removedFiles || 0;
      }
      for (const id of ids) mergeSelected.delete(id);
      await refreshTasks();
      ui.toast(`已清空 ${ids.length} 条记录，移除 ${removedFiles} 个文件`);
    } catch (error) {
      ui.toast(error.message, true);
    }
  }

  function dispose() {
    clearInterval(mergeTimer);
  }

  return {
    tasks,
    taskFilter,
    mergeSelected,
    queuePaused,
    activeTaskCount,
    downloadedBySeries,
    downloadedVids,
    downloadedCount,
    statusCounts,
    concurrency,
    filteredTasks,
    mergeableTasks,
    mergeLabel,
    selectAllLabel,
    deleteSelectedLabel,
    refreshTasks,
    onTaskCheck,
    toggleSelectAllTasks,
    exportTaskFile,
    mergeAndExport,
    deleteTask,
    deleteSelectedTasks,
    retryTask,
    cancelTask,
    toggleQueuePause,
    retryFailedTasks,
    clearCompletedTasks,
    dispose,
  };
});
