<template>
  <section id="view-search" class="view" :hidden="ui.view !== 'search'" aria-labelledby="search-title">
    <div class="page-head"><div><p class="eyebrow">SEARCH & DOWNLOAD</p><h1 class="page-title" id="search-title">搜索与下载</h1><p>输入剧名或关键词，找到后选集下载。</p></div></div>
    <form id="search-form" class="big-search" @submit.prevent="submitSearch">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="M20 20l-3.6-3.6"></path></svg>
      <el-input v-model="app.searchQueryInput" type="search" maxlength="100" placeholder="输入剧名或关键词" aria-label="搜索剧名" />
      <el-button type="primary" native-type="submit">搜索</el-button>
    </form>
    <div class="search-layout">
      <section class="panel results-panel" aria-labelledby="results-title">
        <div class="panel-head"><h2 id="results-title">搜索结果</h2><span id="result-count" class="muted">第 {{ app.searchPage }} 页</span></div>
        <div v-if="!app.searchResults.length" id="search-status" class="empty-state">{{ app.searchStatus }}</div>
        <div id="search-results" class="result-list">
          <button v-for="item in app.searchResults" :key="item.series_id" type="button" class="result-item" :class="{ 'is-active': app.detail && String(item.series_id) === String(app.detail.series_id) }" @click="app.selectSeries(item.series_id)">
            <span class="result-thumb" :class="toneClass(item.series_id)">
              <span class="poster-art" :data-glyph="item.series_title?.slice(0, 1)" aria-hidden="true"></span>
              <img v-if="item.cover" :src="item.cover" alt="" @error="event => event.target.style.display = 'none'">
            </span>
            <span><strong>{{ item.series_title }}</strong><small>{{ searchMeta(item) }}</small></span>
          </button>
        </div>
        <div class="pager">
          <el-button id="prev-page" text :hidden="app.searchPage <= 1" @click="app.runSearch(app.searchQuery, Math.max(1, app.searchPage - 1))">上一页</el-button>
          <span id="page-label" class="muted">第 {{ app.searchPage }} 页</span>
          <el-button id="next-page" text :hidden="!app.searchHasMore" @click="app.runSearch(app.searchQuery, app.searchPage + 1)">下一页</el-button>
        </div>
      </section>
      <section class="panel detail-panel" aria-labelledby="detail-title">
        <div v-if="!app.detail && !app.detailLoading" id="detail-empty" class="empty-state"><h2>选择一部短剧</h2><p>查看分集、在线播放或批量下载。</p></div>
        <div v-if="app.detail || app.detailLoading" id="detail-content">
          <div class="detail-head">
            <div v-if="app.detail" id="detail-poster" class="poster" :class="toneClass(app.detail.series_id)">
              <span class="poster-art" :data-glyph="app.detail.series_title?.slice(0, 1)" aria-hidden="true"></span>
              <img v-if="app.detail.cover" :src="app.detail.cover" :alt="app.detail.series_title" @error="event => event.target.style.display = 'none'">
            </div>
            <div v-else class="poster tone-1"><span class="poster-art" data-glyph="剧" aria-hidden="true"></span></div>
            <div class="detail-meta">
              <p class="eyebrow">红果短剧</p>
              <h2 id="detail-title">{{ app.detailLoading && !app.detail ? '正在加载…' : app.detail?.series_title }}</h2>
              <p id="detail-info" class="muted">{{ app.detailInfo }}</p>
              <p id="detail-intro" class="detail-intro">{{ app.detail?.intro || '' }}</p>
              <div class="detail-actions">
                <el-button id="detail-play" type="primary" @click="app.detail && player.openPlayer(app.detail.series_id)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l12 7-12 7z"></path></svg>播放本剧</el-button>
                <el-button id="detail-favorite" @click="app.detail && library.toggleFavorite(app.detail.series_id)">{{ app.detailFavoriteLabel }}</el-button>
              </div>
            </div>
          </div>
          <div class="episode-toolbar"><h3>选择分集<span v-if="tasks.downloadedCount(app.detail?.series_id)" class="downloaded-badge">已下载 {{ tasks.downloadedCount(app.detail?.series_id) }} 集</span></h3><div><el-button id="select-all" text @click="(app.detail?.episodes || []).forEach(ep => app.selected.add(String(ep.vid)))">全选</el-button><el-button id="clear-selection" text @click="app.selected.clear()">清空</el-button><span id="selection-count" class="muted">已选 {{ app.selected.size }} 集</span></div></div>
          <EpisodeGrid id="episodes" :episodes="app.detail?.episodes || []" :selected="app.selected" :downloaded="tasks.downloadedVids(app.detail?.series_id)" mode="select" @select="app.toggleEpisode" @play="vid => app.detail && player.openPlayer(app.detail.series_id, vid)" />
          <div class="download-bar">
            <label for="download-quality">下载画质</label>
            <el-select id="download-quality" v-model="app.settings.quality" @change="app.saveSettings">
              <el-option label="自动" value="auto" />
              <el-option label="720P" value="720p" />
              <el-option label="1080P" value="1080p" />
            </el-select>
            <el-button id="download-selected" type="primary" :disabled="!app.selected.size" @click="app.downloadSelected">下载选中分集</el-button>
          </div>
          <div class="detail-comments">
            <div class="panel-head"><h3>公开评论</h3><span class="muted">{{ comments.sourceLabel }}</span></div>
            <div class="comment-list">
              <p v-if="!comments.items.length" class="empty-state">{{ comments.status }}</p>
              <div v-for="(item, index) in comments.items" :key="item.id || index" class="comment">
                <p>{{ item.content }}</p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  </section>
</template>

<script setup>
import { watch } from 'vue';
import EpisodeGrid from '@components/EpisodeGrid.vue';
import { useAppStore } from '@stores/app';
import { useCommentsStore } from '@stores/comments';
import { useLibraryStore } from '@stores/library';
import { usePlayerStore } from '@stores/player';
import { useTasksStore } from '@stores/tasks';
import { useUiStore } from '@stores/ui';
import { searchMeta, toneClass } from '@utils/format';

const app = useAppStore();
const comments = useCommentsStore();
const library = useLibraryStore();
const player = usePlayerStore();
const tasks = useTasksStore();
const ui = useUiStore();

watch(() => app.detail?.series_id, value => comments.load(value || ''), { immediate: true });

function submitSearch() {
  const query = app.searchQueryInput.trim();
  if (query) app.runSearch(query, 1);
}
</script>
