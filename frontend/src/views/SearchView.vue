<script setup>
import { useAppStore } from '@stores/app';
import { useLibraryStore } from '@stores/library';
import { usePlayerStore } from '@stores/player';
import { useUiStore } from '@stores/ui';
import { searchMeta, toneClass } from '@utils/format';

const app = useAppStore();
const library = useLibraryStore();
const player = usePlayerStore();
const ui = useUiStore();

function submitSearch() {
  const query = app.searchQueryInput.trim();
  if (query) app.runSearch(query, 1);
}
</script>

<template>
  <section id="view-search" class="view" :hidden="ui.view !== 'search'" aria-labelledby="search-title">
    <div class="page-head"><div><p class="eyebrow">SEARCH & DOWNLOAD</p><h1 class="page-title" id="search-title">搜索与下载</h1><p>输入剧名或关键词，找到后选集下载。</p></div></div>
    <form id="search-form" class="big-search" @submit.prevent="submitSearch">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="M20 20l-3.6-3.6"></path></svg>
      <input id="search-query" v-model="app.searchQueryInput" type="search" maxlength="100" placeholder="输入剧名或关键词" aria-label="搜索剧名" required>
      <button type="submit" class="btn btn-primary">搜索</button>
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
          <button id="prev-page" type="button" class="btn btn-quiet" :hidden="app.searchPage <= 1" @click="app.runSearch(app.searchQuery, Math.max(1, app.searchPage - 1))">上一页</button>
          <span id="page-label" class="muted">第 {{ app.searchPage }} 页</span>
          <button id="next-page" type="button" class="btn btn-quiet" :hidden="!app.searchHasMore" @click="app.runSearch(app.searchQuery, app.searchPage + 1)">下一页</button>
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
                <button id="detail-play" type="button" class="btn btn-primary" @click="app.detail && player.openPlayer(app.detail.series_id)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l12 7-12 7z"></path></svg>播放本剧</button>
                <button id="detail-favorite" type="button" class="btn btn-ghost" @click="app.detail && library.toggleFavorite(app.detail.series_id)">{{ app.detailFavoriteLabel }}</button>
              </div>
            </div>
          </div>
          <div class="episode-toolbar"><h3>选择分集</h3><div><button id="select-all" type="button" class="btn btn-quiet" @click="(app.detail?.episodes || []).forEach(ep => app.selected.add(String(ep.vid)))">全选</button><button id="clear-selection" type="button" class="btn btn-quiet" @click="app.selected.clear()">清空</button><span id="selection-count" class="muted">已选 {{ app.selected.size }} 集</span></div></div>
          <div id="episodes" class="episode-grid" role="group" aria-label="分集列表">
            <button v-for="ep in app.detail?.episodes || []" :key="ep.vid" type="button" class="episode" :class="{ 'is-selected': app.selected.has(String(ep.vid)) }" :title="`单击选中，双击播放`" :data-vid="ep.vid" @click="app.toggleEpisode(ep.vid)" @dblclick="app.detail && player.openPlayer(app.detail.series_id, ep.vid)">{{ ep.vid_index }}</button>
          </div>
          <div class="download-bar">
            <label for="download-quality">下载画质</label>
            <select id="download-quality" v-model="app.settings.quality" class="select" @change="app.saveSettings"><option value="auto">自动</option><option value="720p">720P</option><option value="1080p">1080P</option></select>
            <button id="download-selected" type="button" class="btn btn-primary" :disabled="!app.selected.size" @click="app.downloadSelected">下载选中分集</button>
          </div>
        </div>
      </section>
    </div>
  </section>
</template>
