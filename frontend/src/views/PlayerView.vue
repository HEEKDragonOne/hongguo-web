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
            <el-button id="center-play" class="center-play" aria-label="播放" @click="player.togglePlay"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l12 7-12 7z"></path></svg></el-button>
            <div id="player-controls" class="player-controls">
              <el-button id="play-toggle" text aria-label="播放或暂停" @click="player.togglePlay"><svg class="ico-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l12 7-12 7z"></path></svg><svg class="ico-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM14 5h4v14h-4z"></path></svg></el-button>
              <span id="play-time" class="time">{{ player.playTime }}</span>
              <input id="seek" type="range" min="0" max="100" :value="player.seekValue" aria-label="播放进度" @input="player.onSeek">
              <span id="play-duration" class="time">{{ player.playDuration }}</span>
              <el-button id="mute-toggle" text aria-label="静音" title="静音（M）" @click="player.toggleMute">🔊</el-button>
              <input id="volume" type="range" min="0" max="100" value="100" aria-label="音量" @input="player.onVolume">
              <el-button id="pip-toggle" text aria-label="画中画" title="画中画" @click="player.togglePictureInPicture">画中画</el-button>
              <el-button id="danmaku-toggle" text aria-label="切换弹幕" title="弹幕" @click="player.toggleDanmaku">弹</el-button>
              <el-button id="autoplay-toggle" text :class="{ 'is-active': app.settings.autoplay }" :aria-pressed="String(app.settings.autoplay)" :title="app.settings.autoplay ? '自动连播：开（点击关闭）' : '自动连播：关（点击开启）'" aria-label="切换自动连播" @click="player.toggleAutoplay">连播</el-button>
              <el-select v-model="speed" aria-label="播放速度" @change="value => player.onSpeed({ target: { value } })">
                <el-option label="0.75x" value="0.75" />
                <el-option label="1.0x" value="1" />
                <el-option label="1.25x" value="1.25" />
                <el-option label="1.5x" value="1.5" />
                <el-option label="2.0x" value="2" />
              </el-select>
              <el-button id="fullscreen" text aria-label="全屏" @click="player.toggleFullscreen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"></path></svg></el-button>
            </div>
          </div>
        </div>
        <div class="panel player-info">
          <div><p id="player-source" class="eyebrow">{{ player.source }}</p><h2 id="player-title-text">{{ player.title }}</h2><p id="player-episode" class="muted">{{ player.episodeLabel }}</p></div>
          <div class="detail-actions"><el-button id="player-favorite" @click="player.seriesId && library.toggleFavorite(player.seriesId)">{{ playerFavoriteLabel }}</el-button><el-button id="player-download" @click="player.downloadCurrentEpisode">下载本集</el-button></div>
        </div>
        <section class="panel" aria-labelledby="episode-list-title"><div class="panel-head"><h2 id="episode-list-title">完整合集</h2><span id="episode-list-total" class="muted">{{ player.detail?.episodes?.length || 0 }} 集</span></div>
          <EpisodeGrid id="player-episodes" :episodes="player.detail?.episodes || []" :current-vid="player.vid" :downloaded="tasks.downloadedVids(player.seriesId)" compact mode="current" @play="vid => player.openPlayer(player.seriesId, vid)" />
        </section>
      </div>
      <aside class="watch-side">
        <section class="panel" aria-labelledby="danmaku-title"><div class="panel-head"><h2 id="danmaku-title">弹幕</h2><span id="danmaku-count" class="muted">{{ player.danmakuCount }}</span></div><div id="danmaku-status" class="hint">{{ player.danmakuStatus }}</div></section>
        <section class="panel" aria-labelledby="recommend-title"><div class="panel-head"><h2 id="recommend-title">相关推荐</h2><span class="muted">{{ recommendations.items.length ? '同系列优先' : '' }}</span></div>
          <div class="recommend-list">
            <button v-for="item in recommendations.items" :key="item.series_id" type="button" class="recommend-item" :title="item.series_title" @click="player.openPlayer(item.series_id)">
              <Poster :item="item" :badge="item.heat || ''" :show-count="false" />
              <span class="recommend-meta"><strong>{{ item.series_title }}</strong><small>{{ app.cardMeta(item) }}</small></span>
            </button>
            <p v-if="!recommendations.items.length && !recommendations.loading" class="empty-state">{{ recommendations.status || '暂无相关推荐' }}</p>
            <p v-if="recommendations.loading" class="empty-state">正在加载相关推荐…</p>
          </div>
        </section>
      </aside>
    </div>
  </section>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { storeToRefs } from 'pinia';
import EpisodeGrid from '@components/EpisodeGrid.vue';
import Poster from '@components/Poster.vue';
import { useAppStore } from '@stores/app';
import { useLibraryStore } from '@stores/library';
import { usePlayerStore } from '@stores/player';
import { useRecommendationsStore } from '@stores/recommendations';
import { useTasksStore } from '@stores/tasks';
import { useUiStore } from '@stores/ui';

const app = useAppStore();
const library = useLibraryStore();
const player = usePlayerStore();
const recommendations = useRecommendationsStore();
const tasks = useTasksStore();
const ui = useUiStore();
const { videoRef, playerFrame } = storeToRefs(player);
const speed = ref('1');

const playerFavoriteLabel = computed(() => (library.isFavorite(player.seriesId) ? '✓ 已追剧' : '＋ 追剧'));

watch(
  () => player.seriesId,
  id => {
    if (id) recommendations.loadFor(id, player.detail?.series_title || player.title);
  },
  { immediate: true },
);

onMounted(() => document.addEventListener('keydown', player.onKeyDown));
onUnmounted(() => document.removeEventListener('keydown', player.onKeyDown));
</script>
