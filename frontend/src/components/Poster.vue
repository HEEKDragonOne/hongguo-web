<template>
  <div class="poster" :class="posterClass">
    <span class="poster-art" :data-glyph="glyph" aria-hidden="true"></span>
    <img v-if="cover" data-cover :src="cover" :alt="title" loading="lazy" @error="onCoverError">
    <span v-if="badge" class="badge badge-hot">{{ badge }}</span>
    <span v-if="showCount && count" class="badge badge-count">{{ count }} 集</span>
    <span class="poster-play"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l12 7-12 7z"></path></svg></span>
  </div>
</template>

<script setup>
import { computed } from 'vue';

const props = defineProps({
  item: { type: Object, default: () => ({}) },
  badge: { type: String, default: '' },
  showCount: { type: Boolean, default: true },
});

function tone(value) {
  let hash = 0;
  for (const char of String(value || '')) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return `tone-${hash % 12 + 1}`;
}

const id = computed(() => props.item.series_id || props.item.id || props.item.vid || '');
const title = computed(() => props.item.series_title || props.item.title || props.item.name || '未命名短剧');
const cover = computed(() => props.item.cover || props.item.series_cover || '');
const count = computed(() => {
  const value = props.item.episode_count || props.item.total || props.item.episode_cnt || 0;
  return Number(value) || 0;
});
const glyph = computed(() => title.value.slice(0, 1));
const posterClass = computed(() => tone(id.value));

function onCoverError(event) {
  event.target.style.display = 'none';
}
</script>
