import router from '@router/index';
import { useAppStore } from '@stores/app';
import { useTasksStore } from '@stores/tasks';

/** 写入地址栏，保留原有 "#view?key=value" 的查询参数语义（空值不写入）。 */
export function writeRoute(name, params = {}) {
  const query = {};
  for (const [key, value] of Object.entries(params)) {
    if (value) query[key] = String(value);
  }
  router.replace({ name, query });
}

/** 切换页面：滚动到顶部，并按原有逻辑预加载发现页数据或刷新任务。 */
export function navigate(name) {
  window.scrollTo({ top: 0, behavior: 'smooth' });
  const app = useAppStore();
  const tasks = useTasksStore();
  if (name === 'discover' && !app.heroItems.length) app.loadDiscover();
  if (name === 'tasks') tasks.refreshTasks();
  writeRoute(name);
}
