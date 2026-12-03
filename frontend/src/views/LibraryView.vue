<template>
  <section id="view-library" class="view" :hidden="ui.view !== 'library'" aria-labelledby="library-title">
    <div class="page-head"><div><p class="eyebrow">MY COLLECTION</p><h1 class="page-title" id="library-title">我的追剧</h1><p>剧库、收藏与观看记录保存在当前浏览器。</p></div></div>
    <el-tabs id="library-tabs" v-model="library.libraryTab" class="library-tabs">
      <el-tab-pane label="我的剧库" name="library" />
      <el-tab-pane label="我的收藏" name="favorites" />
      <el-tab-pane label="观看记录" name="history" />
    </el-tabs>
    <div id="library-content" class="drama-grid library-grid">
      <button v-for="item in library.libraryItems" :key="item.key || item.series_id" type="button" class="drama-card" @click="playLibraryItem(item, library.libraryTab)">
        <Poster :item="item" />
        <span class="drama-card-title">{{ item.series_title || item.title }}</span>
        <span class="drama-card-sub">{{ library.libraryTab === 'history' ? `看到第 ${item.index} 集 · ${item.progress}%` : `${item.total || 0} 集` }}</span>
        <el-progress v-if="item.progress" :percentage="item.progress" :show-text="false" :stroke-width="5" />
      </button>
    </div>
    <div v-if="!library.libraryItems.length" id="library-empty" class="empty-state">还没有内容，去发现页添加吧。</div>
  </section>
</template>

<script setup>
import Poster from '@components/Poster.vue';
import { navigate } from '@composables/useNavigation';
import { useAppStore } from '@stores/app';
import { useLibraryStore } from '@stores/library';
import { usePlayerStore } from '@stores/player';
import { useUiStore } from '@stores/ui';

const app = useAppStore();
const library = useLibraryStore();
const player = usePlayerStore();
const ui = useUiStore();

function playLibraryItem(item, type) {
  if (type === 'history' && item.vid) player.openPlayer(item.series_id, item.vid);
  else {
    navigate('search');
    app.selectSeries(item.series_id);
  }
}
</script>
