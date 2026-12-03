<script setup>
import { computed } from 'vue';
import { storeToRefs } from 'pinia';
import { useAppStore } from '@stores/app';
import { useLibraryStore } from '@stores/library';
import { usePlayerStore } from '@stores/player';
import { useUiStore } from '@stores/ui';

const app = useAppStore();
const library = useLibraryStore();
const player = usePlayerStore();
const ui = useUiStore();
const { videoRef, playerFrame } = storeToRefs(player);

const playerFavoriteLabel = computed(() => (library.isFavorite(player.seriesId) ? '✓ 已追剧' : '＋ 追剧'));
</script>

<template>
  <section id="view-player" class="view" :hidden="ui.view !== 'player'" aria-labelledby="player-title">
    <h1 id="player-title" class="sr-only">在线播放</h1>
    <div class="watch-layout">
      <div class="watch-main">
        <div id="player-shell" class="player-shell">
          <div id="player-bg" class="player-bg" :data-glyph="player.playerBgGlyph" :style="player.playerBgStyle" aria-hidden="true"></div>
          <div id="player-frame" ref="playerFrame" class="player-frame" :class="{ 'is-playing': player.playing }">
            <video id="video" ref="videoRef" playsinline preload="metadata" @play="player.onPlay" @pause="player.onPause" @loadedmetadata="player.onLoadedMetadata" @canplay="player.onCanPlay" @error="player.onVideoError" @timeupdate="player.onTimeUpdate" @ended="player.onEnded" @click="player.togglePlay"></video>
            <div id="danmaku-layer" class="danmaku-layer" aria-hidden="true">
              <span v-for="item in player.shown" :key="item.id" class="danmaku-item" :style="{ top: item.top, color: item.color, animationDuration: item.duration }" @animationend="player.removeDanmaku(item.id)">{{ item.text }}</span>
            </div>
            <div v-if="player.loading" id="player-loading" class="player-loading"><div class="spinner"></div><span id="player-loading-text">{{ player.loadingText }}</span></div>
            <button id="center-play" type="button" class="center-play" aria-label="播放" @click="player.togglePlay"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l12 7-12 7z"></path></svg></button>
            <div id="player-controls" class="player-controls">
              <button id="play-toggle" type="button" aria-label="播放或暂停" @click="player.togglePlay"><svg class="ico-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l12 7-12 7z"></path></svg><svg class="ico-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM14 5h4v14h-4z"></path></svg></button>
              <span id="play-time" class="time">{{ player.playTime }}</span>
              <input id="seek" type="range" min="0" max="100" :value="player.seekValue" aria-label="播放进度" @input="player.onSeek">
              <span id="play-duration" class="time">{{ player.playDuration }}</span>
              <button id="danmaku-toggle" type="button" aria-label="切换弹幕" title="弹幕" @click="player.toggleDanmaku">弹</button>
              <button type="button" id="autoplay-toggle" :class="{ 'is-active': app.settings.autoplay }" :aria-pressed="String(app.settings.autoplay)" :title="app.settings.autoplay ? '自动连播：开（点击关闭）' : '自动连播：关（点击开启）'" aria-label="切换自动连播" @click="player.toggleAutoplay">连播</button>
              <select id="speed" class="select select-small" aria-label="播放速度" @change="player.onSpeed"><option value="0.75">0.75x</option><option value="1" selected>1.0x</option><option value="1.25">1.25x</option><option value="1.5">1.5x</option><option value="2">2.0x</option></select>
              <button id="fullscreen" type="button" aria-label="全屏" @click="player.toggleFullscreen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"></path></svg></button>
            </div>
          </div>
        </div>
        <div class="panel player-info">
          <div><p id="player-source" class="eyebrow">{{ player.source }}</p><h2 id="player-title-text">{{ player.title }}</h2><p id="player-episode" class="muted">{{ player.episodeLabel }}</p></div>
          <div class="detail-actions"><button id="player-favorite" type="button" class="btn btn-ghost" @click="player.seriesId && library.toggleFavorite(player.seriesId)">{{ playerFavoriteLabel }}</button><button id="player-download" type="button" class="btn btn-ghost" @click="player.downloadCurrentEpisode">下载本集</button></div>
        </div>
        <section class="panel" aria-labelledby="episode-list-title"><div class="panel-head"><h2 id="episode-list-title">完整合集</h2><span id="episode-list-total" class="muted">{{ player.detail?.episodes?.length || 0 }} 集</span></div>
          <div id="player-episodes" class="episode-grid compact">
            <button v-for="item in player.detail?.episodes || []" :key="item.vid" type="button" class="episode" :class="{ 'is-current': String(item.vid) === player.vid }" :title="item.title || ''" @click="player.openPlayer(player.seriesId, item.vid)">{{ item.vid_index }}</button>
          </div>
        </section>
      </div>
      <aside class="watch-side">
        <section class="panel" aria-labelledby="comments-title"><div class="panel-head"><h2 id="comments-title">本集评论</h2><span class="muted">官网公开部分</span></div>
          <div id="comment-list" class="comment-list">
            <p v-if="!player.comments.length" class="empty-state">{{ player.commentStatus }}</p>
            <div v-for="(item, index) in player.comments" :key="index" class="comment"><strong>红果用户</strong><p>{{ item.content }}</p></div>
          </div>
        </section>
        <section class="panel" aria-labelledby="danmaku-title"><div class="panel-head"><h2 id="danmaku-title">弹幕</h2><span id="danmaku-count" class="muted">{{ player.danmakuCount }}</span></div><div id="danmaku-status" class="hint">{{ player.danmakuStatus }}</div></section>
      </aside>
    </div>
  </section>
</template>
