<template>
  <section id="view-tasks" class="view" :hidden="ui.view !== 'tasks'" aria-labelledby="tasks-title">
    <div class="page-head"><div><p class="eyebrow">DOWNLOAD CENTER</p><h1 class="page-title" id="tasks-title">下载中心</h1><p>任务记录与已下载的视频会保留，可在列表中按需删除对应记录和文件。</p></div></div>
    <div class="task-summary">
      <div class="task-stat"><span>等待中</span><strong>{{ tasks.statusCounts.queued }}</strong></div>
      <div class="task-stat"><span>进行中</span><strong>{{ tasks.statusCounts.running }}</strong></div>
      <div class="task-stat"><span>已完成</span><strong>{{ tasks.statusCounts.completed }}</strong></div>
      <div class="task-stat"><span>需要处理</span><strong>{{ tasks.statusCounts.failed }}</strong></div>
      <div class="queue-meta">并发 {{ tasks.concurrency }} · 运行 {{ tasks.statusCounts.running }}<span v-if="tasks.queuePaused" class="queue-paused">已暂停</span></div>
    </div>
    <div class="task-toolbar">
      <el-tabs id="task-tabs" v-model="tasks.taskFilter">
        <el-tab-pane label="全部" name="all" />
        <el-tab-pane label="进行中" name="active" />
        <el-tab-pane label="已完成" name="completed" />
        <el-tab-pane label="需要处理" name="failed" />
      </el-tabs>
      <div class="task-toolbar-actions">
        <el-button id="toggle-queue" @click="tasks.toggleQueuePause">{{ tasks.queuePaused ? '继续队列' : '暂停队列' }}</el-button>
        <el-button id="retry-failed" :disabled="!tasks.statusCounts.failed" @click="tasks.retryFailedTasks">重试失败</el-button>
        <el-button id="clear-completed" :disabled="!tasks.statusCounts.completed" @click="tasks.clearCompletedTasks">清空已完成</el-button>
        <el-button id="select-all-tasks" @click="tasks.toggleSelectAllTasks">{{ tasks.selectAllLabel }}</el-button>
        <el-button id="merge-selected" type="primary" :disabled="!tasks.mergeableTasks.length" @click="tasks.mergeAndExport">{{ tasks.mergeLabel }}</el-button>
        <el-button id="delete-selected-tasks" text class="btn-delete" :disabled="!tasks.mergeSelected.size" @click="tasks.deleteSelectedTasks">{{ tasks.deleteSelectedLabel }}</el-button>
      </div>
    </div>
    <div id="tasks-list" class="task-list">
      <div v-for="task in tasks.filteredTasks" :key="task.id" class="task-item">
        <div>
          <strong>{{ task.seriesTitle || '短剧' }} · {{ task.episodeTitle || (task.type === 'merge' ? '合并合集' : `第 ${task.episodeIndex || '-'} 集`) }}</strong>
          <small><span class="status" :class="`status-${task.status}`">{{ STATUS[task.status] || task.status }}</span> · {{ task.quality || '' }} · {{ task.error || '' }}</small>
          <div class="task-progress-wrap">
            <el-progress :percentage="Math.round(task.progress || 0)" :show-text="false" :stroke-width="5" />
            <span class="task-percent">{{ Math.round(task.progress || 0) }}%</span>
          </div>
        </div>
        <div class="task-actions">
          <el-checkbox class="hint task-check" :model-value="tasks.mergeSelected.has(task.id)" @change="checked => onTaskCheck(task.id, checked)">选择</el-checkbox>
          <el-button v-if="task.status === 'completed'" text @click="tasks.exportTaskFile(task.id)">{{ task.type === 'merge' ? '导出合集' : '保存' }}</el-button>
          <el-button v-if="['failed', 'cancelled', 'interrupted'].includes(task.status)" text @click="tasks.retryTask(task.id)">重试</el-button>
          <el-button v-if="['queued', 'running'].includes(task.status)" text @click="tasks.cancelTask(task.id)">取消</el-button>
          <el-button text class="btn-delete" @click="tasks.deleteTask(task.id)">删除</el-button>
        </div>
      </div>
    </div>
    <div v-if="!tasks.filteredTasks.length" id="tasks-empty" class="empty-state">暂无下载任务。</div>
  </section>
</template>

<script setup>
import { useTasksStore } from '@stores/tasks';
import { useUiStore } from '@stores/ui';
import { STATUS } from '@utils/constants';

const tasks = useTasksStore();
const ui = useUiStore();

function onTaskCheck(id, checked) {
  tasks.onTaskCheck(id, { target: { checked } });
}
</script>
