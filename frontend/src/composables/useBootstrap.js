import { onUnmounted, watch } from 'vue';
import { useRoute } from 'vue-router';
import router from '@router/index';
import { getStatus } from '@api/catalog';
import { useAppStore } from '@stores/app';
import { usePlayerStore } from '@stores/player';
import { useTasksStore } from '@stores/tasks';
import { useUiStore } from '@stores/ui';

/** 应用启动：接口状态、首屏数据、地址栏恢复与任务轮询。 */
export function useBootstrap() {
  const route = useRoute();
  const ui = useUiStore();
  const app = useAppStore();
  const tasks = useTasksStore();
  const player = usePlayerStore();

  watch(
    () => route.name,
    name => {
      if (name) ui.view = name;
    },
    { immediate: true },
  );

  function syncFromRoute() {
    const name = route.name;
    const query = route.query;
    if (name === 'player' && query.series && query.series !== player.seriesId) {
      player.openPlayer(query.series, query.vid || undefined);
    } else if (
      name === 'search' &&
      ((query.q || '') !== app.searchQuery || (query.series || '') !== String(app.detail?.series_id || ''))
    ) {
      if (query.q) app.runSearch(query.q, Number(query.page) || 1);
      if (query.series) app.selectSeries(query.series);
    }
  }

  watch(() => route.fullPath, syncFromRoute);

  async function boot() {
    try {
      app.serverInfo = await getStatus();
      await Promise.all([app.loadDiscover(), tasks.refreshTasks()]);
      syncFromRoute();
    } catch (error) {
      ui.toast(`连接失败：${error.message}`, true);
    }
  }

  function start() {
    router.isReady().then(boot);
    const timer = setInterval(() => {
      if (ui.view === 'tasks') tasks.refreshTasks();
    }, 5000);
    onUnmounted(() => {
      clearInterval(timer);
      ui.dispose();
      app.dispose();
      player.dispose();
      tasks.dispose();
    });
  }

  return { start, boot };
}
