<template>
  <div ref="containerRef" class="episode-grid episode-grid-virtual" :class="{ compact }" @scroll.passive="onScroll">
    <div class="episode-grid-spacer" :style="{ height: `${totalHeight}px` }">
      <div class="episode-grid-window" :style="{ transform: `translateY(${offsetY}px)`, gridTemplateColumns: `repeat(${columns}, minmax(0,1fr))` }">
        <button v-for="item in visibleItems" :key="item.vid" type="button" class="episode" :class="itemClass(item)" :title="itemTitle(item)" :data-vid="item.vid" @click="onItemClick(item)" @dblclick="onItemDblClick(item)">{{ item.vid_index }}</button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';

const props = defineProps({
  episodes: { type: Array, default: () => [] },
  selected: { type: Object, default: null },
  currentVid: { type: [String, Number], default: '' },
  downloaded: { type: Object, default: null },
  compact: { type: Boolean, default: false },
  mode: { type: String, default: 'select' }, // 'select' | 'current'
});
const emit = defineEmits(['select', 'play']);

const ITEM_HEIGHT = 38;
const GAP = 8;
const BUFFER_ROWS = 3;
const MIN_COL_WIDTH = 88;

const containerRef = ref(null);
const width = ref(0);
const viewportHeight = ref(300);
const scrollTop = ref(0);
let resizeObserver = null;

const rowHeight = ITEM_HEIGHT + GAP;
const columns = computed(() => Math.max(1, Math.floor((width.value + GAP) / (MIN_COL_WIDTH + GAP))));
const totalRows = computed(() => Math.ceil(props.episodes.length / columns.value));
const totalHeight = computed(() => Math.max(0, totalRows.value * rowHeight - GAP));

const startRow = computed(() => Math.max(0, Math.floor(scrollTop.value / rowHeight) - BUFFER_ROWS));
const endRow = computed(() =>
  Math.min(totalRows.value, Math.ceil((scrollTop.value + viewportHeight.value) / rowHeight) + BUFFER_ROWS),
);
const visibleItems = computed(() => props.episodes.slice(startRow.value * columns.value, endRow.value * columns.value));
const offsetY = computed(() => startRow.value * rowHeight);

function onScroll(event) {
  scrollTop.value = event.target.scrollTop;
}

function measure() {
  const el = containerRef.value;
  if (!el) return;
  width.value = el.clientWidth;
  viewportHeight.value = el.clientHeight || (props.compact ? 260 : 300);
}

function itemClass(item) {
  const id = String(item.vid);
  if (props.mode === 'current') return { 'is-current': id === String(props.currentVid), 'is-downloaded': !!props.downloaded?.has(id) };
  return { 'is-selected': !!props.selected?.has(id), 'is-downloaded': !!props.downloaded?.has(id) };
}

function itemTitle(item) {
  if (props.mode === 'current') return item.title || `第 ${item.vid_index} 集`;
  const hints = ['单击选中，双击播放'];
  if (props.downloaded?.has(String(item.vid))) hints.push('已下载');
  return hints.join(' · ');
}

function onItemClick(item) {
  emit(props.mode === 'current' ? 'play' : 'select', item.vid);
}

function onItemDblClick(item) {
  emit('play', item.vid);
}

watch(
  () => props.episodes,
  () => {
    if (containerRef.value) containerRef.value.scrollTop = 0;
    scrollTop.value = 0;
    measure();
  },
);

onMounted(() => {
  measure();
  if (typeof ResizeObserver !== 'undefined' && containerRef.value) {
    resizeObserver = new ResizeObserver(measure);
    resizeObserver.observe(containerRef.value);
  }
});

onUnmounted(() => resizeObserver?.disconnect());
</script>
