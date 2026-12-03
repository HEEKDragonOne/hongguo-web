<script setup>
import { useTasksStore } from '@stores/tasks';
import { useUiStore } from '@stores/ui';
import { STATUS } from '@utils/constants';

const tasks = useTasksStore();
const ui = useUiStore();
</script>

<template>
  <section id="view-tasks" class="view" :hidden="ui.view !== 'tasks'" aria-labelledby="tasks-title">
    <div class="page-head"><div><p class="eyebrow">DOWNLOAD CENTER</p><h1 class="page-title" id="tasks-title">下载管理</h1><p>任务记录与已下载的视频会保留，可在列表中按需删除对应记录和文件。</p></div></div>
    <div class="task-toolbar">
      <div id="task-tabs" class="tabs" role="tablist">
        <button type="button" :class="{ 'is-active': tasks.taskFilter === 'all' }" @click="tasks.taskFilter = 'all'">全部</button>
        <button type="button" :class="{ 'is-active': tasks.taskFilter === 'active' }" @click="tasks.taskFilter = 'active'">进行中</button>
        <button type="button" :class="{ 'is-active': tasks.taskFilter === 'completed' }" @click="tasks.taskFilter = 'completed'">已完成</button>
        <button type="button" :class="{ 'is-active': tasks.taskFilter === 'failed' }" @click="tasks.taskFilter = 'failed'">需要处理</button>
      </div>
      <div class="task-toolbar-actions">
        <button id="select-all-tasks" type="button" class="btn btn-ghost" @click="tasks.toggleSelectAllTasks">{{ tasks.selectAllLabel }}</button>
        <button id="merge-selected" type="button" class="btn btn-primary" :disabled="!tasks.mergeableTasks.length" @click="tasks.mergeAndExport">{{ tasks.mergeLabel }}</button>
        <button id="delete-selected-tasks" type="button" class="btn btn-quiet btn-delete" :disabled="!tasks.mergeSelected.size" @click="tasks.deleteSelectedTasks">{{ tasks.deleteSelectedLabel }}</button>
      </div>
    </div>
    <div id="tasks-list" class="task-list">
      <div v-for="task in tasks.filteredTasks" :key="task.id" class="task-item">
        <div>
          <strong>{{ task.seriesTitle || '短剧' }} · {{ task.episodeTitle || (task.type === 'merge' ? '合并合集' : `第 ${task.episodeIndex || '-'} 集`) }}</strong>
          <small><span class="status" :class="`status-${task.status}`">{{ STATUS[task.status] || task.status }}</span> · {{ task.quality || '' }} · {{ task.error || '' }}</small>
          <div class="task-progress"><i :style="{ width: `${Math.round(task.progress || 0)}%` }"></i></div>
        </div>
        <div class="task-actions">
          <label class="hint task-check"><input type="checkbox" :checked="tasks.mergeSelected.has(task.id)" @change="tasks.onTaskCheck(task.id, $event)"> 选择</label>
          <button v-if="task.status === 'completed'" type="button" class="btn btn-quiet" @click="tasks.exportTaskFile(task.id)">{{ task.type === 'merge' ? '导出合集' : '保存' }}</button>
          <button v-if="['failed', 'cancelled', 'interrupted'].includes(task.status)" type="button" class="btn btn-quiet" @click="tasks.retryTask(task.id)">重试</button>
          <button v-if="['queued', 'running'].includes(task.status)" type="button" class="btn btn-quiet" @click="tasks.cancelTask(task.id)">取消</button>
          <button type="button" class="btn btn-quiet btn-delete" @click="tasks.deleteTask(task.id)">删除</button>
        </div>
      </div>
    </div>
    <div v-if="!tasks.filteredTasks.length" id="tasks-empty" class="empty-state">暂无下载任务。</div>
  </section>
</template>
