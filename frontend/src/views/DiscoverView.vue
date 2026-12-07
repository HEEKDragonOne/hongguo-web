<template>
  <section id="view-discover" class="view" :hidden="ui.view !== 'discover'" aria-labelledby="discover-title">
    <h1 id="discover-title" class="sr-only">发现短剧</h1>
    <div id="hero" class="hero">
      <div id="hero-track" class="hero-track">
        <div v-for="(item, index) in app.heroItems" :key="item.series_id || index" class="hero-slide"
          :class="{ 'is-active': index === app.heroIndex }"
          :style="{ '--g1': index % 2 ? 'rgba(255,165,61,.30)' : 'rgba(255,77,109,.34)', '--g2': 'rgba(120,80,255,.22)' }">
          <img v-if="item.cover" :src="item.cover" :alt="item.series_title" @error="event => event.target.style.display = 'none'">
        </div>
      </div>
      <div class="hero-shade" aria-hidden="true"></div>
      <div class="hero-content">
        <p class="eyebrow">今日精选 · 红果短剧</p>
        <h2 id="hero-title">{{ app.heroTitle }}</h2>
        <p id="hero-desc">{{ app.heroDesc }}</p>
        <div class="hero-actions">
          <el-button id="hero-play" type="primary" @click="app.heroCurrent && player.openPlayer(app.heroCurrent.series_id)"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l12 7-12 7z"></path></svg>立即播放</el-button>
          <el-button id="hero-detail" @click="app.heroCurrent && openSeriesFromCard(app.heroCurrent.series_id)">查看详情</el-button>
        </div>
      </div>
      <div id="hero-dots" class="hero-dots" role="tablist" aria-label="精选轮播">
        <button v-for="(item, index) in app.heroItems" :key="item.series_id || index" type="button" class="hero-dot" :class="{ 'is-active': index === app.heroIndex }" :aria-label="`第 ${index + 1} 张`" @click="app.showHero(index)"></button>
      </div>
    </div>

    <section class="section" aria-labelledby="hot-title">
      <div class="section-head"><div><h2 class="section-title" id="hot-title">正在热播</h2><p>大家都在追的高热度短剧</p></div><el-button text class="section-link" @click="jumpToRank('hot-drama')">查看榜单 <span>→</span></el-button></div>
      <div class="rail-wrap">
        <button id="hot-prev" type="button" class="rail-nav rail-prev" aria-label="向左滑动" :hidden="prevHidden" @click="scrollRail(-1)">‹</button>
        <div id="hot-rail" ref="railRef" class="rail" @scroll.passive="updateRailNav" @pointerdown="onRailPointerDown" @pointermove="onRailPointerMove" @pointerup="onRailPointerUp" @pointerleave="onRailPointerUp" @click.capture="onRailClickCapture">
          <button v-for="item in app.hotItems" :key="item.series_id" type="button" class="rail-card" :title="item.series_title" @click="openSeriesFromCard(item.series_id)">
            <Poster :item="item" :badge="item.heat || ''" :show-count="false" />
            <span class="rail-card-title">{{ item.series_title }}</span>
            <span class="rail-card-sub">{{ app.cardMeta(item, false) }}</span>
          </button>
          <p v-if="!app.hotItems.length" class="empty-state">暂无热播数据</p>
        </div>
        <button id="hot-next" type="button" class="rail-nav rail-next" aria-label="向右滑动" :hidden="nextHidden" @click="scrollRail(1)">›</button>
      </div>
    </section>

    <section class="section" aria-labelledby="rank-title">
      <div class="section-head"><div><h2 class="section-title" id="rank-title">热播榜单</h2><p>实时热度，追剧不迷路</p></div>
        <el-tabs v-model="app.rankCategory" class="rank-tabs" @tab-change="slug => app.loadRank(slug)">
          <el-tab-pane v-for="cat in app.rankCategories" :key="cat.slug" :label="cat.label" :name="cat.slug" />
        </el-tabs>
      </div>
      <div id="rank-board" ref="rankBoard" class="rank-board" :class="{ 'is-flash': rankFlash }">
        <button v-for="(item, index) in app.rankItems.slice(0, 12)" :key="item.series_id || index" type="button" class="rank-item" @click="openSeriesFromCard(item.series_id)">
          <span class="rank-num">{{ item.rank || '' }}</span>
          <span class="rank-thumb" :class="toneClass(item.series_id)">
            <span class="poster-art" :data-glyph="item.series_title?.slice(0, 1)" aria-hidden="true"></span>
            <img v-if="item.cover" :src="item.cover" alt="" @error="event => event.target.style.display = 'none'">
          </span>
          <span class="rank-info"><strong>{{ item.series_title }}</strong><small>{{ app.cardMeta(item) }}{{ (item.tags || []).length ? ` · ${item.tags.slice(0, 2).join(' / ')}` : '' }}</small></span>
          <span class="rank-heat">{{ item.heat || '' }}</span>
        </button>
        <p v-if="!app.rankItems.length" class="empty-state">榜单暂不可用</p>
      </div>
    </section>

    <section class="section" aria-labelledby="new-title">
      <div class="section-head">
        <div><h2 class="section-title" id="new-title">{{ app.freshTitle }}</h2><p>最新上架，抢先看</p></div>
        <div class="section-actions">
          <el-select id="genre-filter" class="genre-filter" :model-value="app.activeGenre" placeholder="全部题材" clearable @change="app.setGenre">
            <el-option v-for="genre in app.genres" :key="genre.slug" :label="genre.label" :value="genre.slug" />
          </el-select>
          <el-button id="refresh-new" text class="section-link" @click="app.refreshNew">换一批 <span>↻</span></el-button>
        </div>
      </div>
      <div id="new-grid" class="drama-grid">
        <p v-if="app.freshLoading" class="empty-state">正在换一批…</p>
        <template v-else>
          <button v-for="item in app.freshItems" :key="item.series_id" type="button" class="drama-card" :title="item.series_title" @click="openSeriesFromCard(item.series_id)">
            <Poster :item="item" :badge="item.heat || ''" :show-count="false" />
            <span class="drama-card-title">{{ item.series_title }}</span>
            <span class="drama-card-sub">{{ app.cardMeta(item, false) }}</span>
          </button>
          <p v-if="!app.freshItems.length" class="empty-state">暂无上新数据</p>
        </template>
      </div>
    </section>
  </section>
</template>

<script setup>
import { nextTick, ref, watch } from 'vue';
import Poster from '@components/Poster.vue';
import { navigate } from '@composables/useNavigation';
import { useRail } from '@composables/useRail';
import { useAppStore } from '@stores/app';
import { usePlayerStore } from '@stores/player';
import { useUiStore } from '@stores/ui';
import { toneClass } from '@utils/format';

const app = useAppStore();
const player = usePlayerStore();
const ui = useUiStore();
const {
  railRef,
  prevHidden,
  nextHidden,
  updateRailNav,
  scrollRail,
  onRailPointerDown,
  onRailPointerMove,
  onRailPointerUp,
  onRailClickCapture,
} = useRail();
const rankBoard = ref(null);
const rankFlash = ref(false);

function openSeriesFromCard(seriesId) {
  navigate('search');
  app.selectSeries(seriesId);
}

async function jumpToRank(slug) {
  await app.loadRank(slug);
  requestAnimationFrame(() => {
    rankBoard.value?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    rankFlash.value = true;
    setTimeout(() => {
      rankFlash.value = false;
    }, 1800);
  });
}

watch(
  () => app.hotItems.length,
  () => nextTick(updateRailNav),
);
</script>
