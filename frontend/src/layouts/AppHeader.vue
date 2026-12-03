<template>
  <header id="site-header" class="site-header" :class="{ 'is-scrolled': headerScrolled }">
    <div class="header-inner">
      <a class="brand" href="#discover" aria-label="红果短剧首页" @click.prevent="navigate('discover')">
        <img class="brand-mark" src="/logo.svg" alt="" aria-hidden="true">
        <span class="brand-name">红果短剧<small>WEB CINEMA</small></span>
      </a>
      <nav class="main-nav" aria-label="主导航">
        <el-button text :class="{ 'is-active': ui.view === 'discover' }" @click="navigate('discover')">发现</el-button>
        <el-button text :class="{ 'is-active': ui.view === 'search' }" @click="navigate('search')">搜索下载</el-button>
        <el-button text :class="{ 'is-active': ui.view === 'player' }" @click="navigate('player')">在线播放</el-button>
        <el-button text :class="{ 'is-active': ui.view === 'library' }" @click="navigate('library')">我的追剧</el-button>
        <el-button text :class="{ 'is-active': ui.view === 'tasks' }" @click="navigate('tasks')">下载管理 <span id="nav-task-count" class="nav-count">{{ tasks.activeTaskCount }}</span></el-button>
      </nav>
      <form id="header-search" class="header-search" role="search" @submit.prevent="submitHeaderSearch">
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="M20 20l-3.6-3.6"></path></svg>
        <el-input v-model="app.headerQuery" class="header-query-input" type="search" maxlength="100" placeholder="搜索短剧、演员、关键词" aria-label="搜索短剧" />
        <el-button class="header-submit" native-type="submit">搜索</el-button>
      </form>
      <div class="header-actions">
        <el-button id="settings-btn" class="icon-btn" text title="设置" aria-label="设置" @click="navigate('settings')">
          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2.8 2.8-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.6V21h-4v-.1a1.7 1.7 0 0 0-1-1.6 1.7 1.7 0 0 0-1.9.3l-.1.1L4.2 17l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.6-1H3v-4h.1a1.7 1.7 0 0 0 1.6-1 1.7 1.7 0 0 0-.3-1.9L4.2 7 7 4.2l.1.1a1.7 1.7 0 0 0 1.9.3 1.7 1.7 0 0 0 1-1.6V3h4v.1a1.7 1.7 0 0 0 1 1.6 1.7 1.7 0 0 0 1.9-.3l.1-.1L19.8 7l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.6 1H21v4h-.1a1.7 1.7 0 0 0-1.5 1Z"></path></svg>
        </el-button>
        <button id="connection-pill" type="button" class="connection-pill" title="连接状态"><i></i><span>已连接</span></button>
        <a class="github-link" :href="GITHUB_URL" target="_blank" rel="noopener noreferrer" title="在 GitHub 查看源码" aria-label="在 GitHub 查看源码">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 .5C5.37.5 0 5.87 0 12.5c0 5.3 3.44 9.8 8.2 11.39.6.11.82-.26.82-.58v-2.23c-3.34.73-4.04-1.61-4.04-1.61-.55-1.39-1.34-1.76-1.34-1.76-1.09-.75.08-.73.08-.73 1.21.08 1.84 1.24 1.84 1.24 1.07 1.84 2.81 1.31 3.5 1 .11-.78.42-1.31.76-1.61-2.67-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.13-.3-.54-1.53.12-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.29-1.55 3.3-1.23 3.3-1.23.66 1.65.25 2.88.12 3.18.77.84 1.24 1.91 1.24 3.22 0 4.61-2.81 5.63-5.49 5.93.43.37.81 1.1.81 2.22v3.29c0 .32.22.7.83.58A12 12 0 0 0 24 12.5C24 5.87 18.63.5 12 .5Z"></path></svg>
          <span>GitHub</span>
        </a>
      </div>
    </div>
  </header>
</template>

<script setup>
import { onMounted, onUnmounted, ref } from 'vue';
import { navigate } from '@composables/useNavigation';
import { useAppStore } from '@stores/app';
import { useTasksStore } from '@stores/tasks';
import { useUiStore } from '@stores/ui';
import { GITHUB_URL } from '@utils/constants';

const app = useAppStore();
const tasks = useTasksStore();
const ui = useUiStore();
const headerScrolled = ref(false);

function onScroll() {
  headerScrolled.value = window.scrollY > 8;
}

function submitHeaderSearch() {
  const query = app.headerQuery.trim();
  if (!query) return;
  navigate('search');
  app.runSearch(query, 1);
}

onMounted(() => window.addEventListener('scroll', onScroll, { passive: true }));
onUnmounted(() => window.removeEventListener('scroll', onScroll));
</script>
