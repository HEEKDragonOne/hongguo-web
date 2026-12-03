import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { getSeries } from '@api/catalog';
import { getComments, getDanmaku, getPlayInfo } from '@api/playback';
import { submitDownload } from '@api/download';
import { navigate, writeRoute } from '@composables/useNavigation';
import { fmtTime } from '@utils/format';
import { saveJSON } from '@utils/storage';
import { useAppStore } from './app';
import { useLibraryStore } from './library';
import { useUiStore } from './ui';

export const usePlayerStore = defineStore('player', () => {
  const ui = useUiStore();
  const app = useAppStore();
  const library = useLibraryStore();

  const seriesId = ref('');
  const vid = ref('');
  const detail = ref(null);
  const meta = ref(null);
  const danmaku = ref([]);
  const shown = ref([]);
  const playing = ref(false);
  const loading = ref(false);
  const loadingText = ref('正在准备片源…');
  const source = ref('在线播放');
  const title = ref('选择一集开始观看');
  const episodeLabel = ref('');
  const comments = ref([]);
  const commentStatus = ref('播放后显示本集评论。');
  const danmakuStatus = ref('开始播放后自动加载官方弹幕。');
  const danmakuCount = ref('');

  const videoRef = ref(null);
  const playerFrame = ref(null);
  const seekValue = ref(0);
  const playTime = ref('00:00');
  const playDuration = ref('00:00');
  let danmakuSeen = new Set();
  let danmakuSeq = 0;
  let historySaveTimer = 0;

  const playerBgGlyph = computed(() => detail.value?.series_title?.slice(0, 1) || '剧');
  const playerBgStyle = computed(() => ({ '--g1': 'rgba(255,77,109,.32)', '--g2': 'rgba(255,165,61,.2)' }));

  async function openPlayer(idValue, episodeVid) {
    navigate('player');
    const id = String(idValue);
    let value = seriesId.value === id ? detail.value : null;
    if (!value) {
      loading.value = true;
      loadingText.value = '正在加载剧集目录…';
      try {
        value = (await getSeries(id)).series;
      } catch (error) {
        loading.value = false;
        ui.toast(error.message, true);
        return;
      }
    }
    seriesId.value = id;
    detail.value = value;
    library.addLibrary(value);
    const episodes = value.episodes || [];
    const episode = episodes.find(item => String(item.vid) === String(episodeVid)) || episodes[0];
    if (!episode) {
      ui.toast('本剧暂无可播放分集', true);
      return;
    }
    vid.value = String(episode.vid);
    writeRoute('player', { series: id, vid: vid.value });
    title.value = value.series_title;
    episodeLabel.value = `第 ${episode.vid_index} 集 · ${episode.title || ''}`;
    source.value = '在线播放';
    comments.value = [];
    commentStatus.value = '播放后显示本集评论。';
    library.saveHistory(value, episode);
    await loadPlayback();
    loadDanmaku();
    loadComments();
  }

  async function loadPlayback() {
    const video = videoRef.value;
    if (!video) return;
    video.pause();
    video.removeAttribute('src');
    video.load();
    playing.value = false;
    loading.value = true;
    loadingText.value = '正在准备片源（首次需要解密缓存）…';
    try {
      const result = await getPlayInfo({ seriesId: seriesId.value, vid: vid.value, quality: app.settings.quality });
      meta.value = result.meta;
      source.value = `在线播放 · ${result.meta.provider || result.meta.source || '官方源'} · ${result.meta.quality || ''}`;
      video.src = result.src;
      video.load();
      if (app.settings.autoplay) video.play().catch(() => {});
      ui.toast('片源已就绪');
    } catch (error) {
      loadingText.value = `片源准备失败：${error.message}`;
      ui.toast(error.message, true);
    }
  }

  function loadDanmaku() {
    danmaku.value = [];
    shown.value = [];
    danmakuCount.value = '';
    danmakuStatus.value = '正在加载官方弹幕…';
    danmakuSeen = new Set();
    getDanmaku({ seriesId: seriesId.value, vid: vid.value })
      .then(data => {
        danmaku.value = (data.items || []).slice().sort((a, b) => a.time - b.time);
        danmakuCount.value = `${danmaku.value.length} 条`;
        danmakuStatus.value =
          data.error || data.notice || (data.items?.length ? '弹幕已就绪，播放时将按时间轴出现。' : '本集暂无弹幕。');
      })
      .catch(error => {
        danmakuStatus.value = `弹幕暂不可用：${error.message}`;
      });
  }

  function loadComments() {
    comments.value = [];
    commentStatus.value = '正在加载评论…';
    getComments({ seriesId: seriesId.value, episodeId: vid.value })
      .then(data => {
        const items = (data.items || []).filter(item => item && item.content);
        comments.value = items;
        if (!items.length) commentStatus.value = '本集暂无公开评论';
      })
      .catch(() => {
        commentStatus.value = '评论暂时无法加载，请稍后再试';
      });
  }

  function spawnDanmaku(current) {
    if (!app.settings.danmaku || !danmaku.value.length) return;
    for (const item of danmaku.value) {
      if (Math.abs(item.time - current) > 0.45 || danmakuSeen.has(item)) continue;
      danmakuSeen.add(item);
      shown.value.push({
        id: ++danmakuSeq,
        text: item.text || '',
        top: `${4 + Math.random() * 72}%`,
        color: item.color || '#fff',
        duration: `${8 + Math.random() * 4}s`,
      });
      if (shown.value.length > 40) shown.value.shift();
    }
  }

  function removeDanmaku(id) {
    const index = shown.value.findIndex(item => item.id === id);
    if (index >= 0) shown.value.splice(index, 1);
  }

  function togglePlay() {
    const video = videoRef.value;
    if (!video?.src) {
      ui.toast('请先打开一集', true);
      return;
    }
    if (video.paused) video.play().catch(error => ui.toast(error.message, true));
    else video.pause();
  }

  function nextEpisode(step) {
    const episodes = detail.value?.episodes || [];
    const index = episodes.findIndex(item => String(item.vid) === vid.value);
    const target = episodes[index + step];
    if (target) openPlayer(seriesId.value, target.vid);
    else ui.toast(step > 0 ? '已经是最后一集' : '已经是第一集');
  }

  function onPlay() {
    playing.value = true;
  }

  function onPause() {
    playing.value = false;
  }

  function onLoadedMetadata() {
    const video = videoRef.value;
    loading.value = false;
    playDuration.value = fmtTime(video.duration);
    const record = library.history.find(item => item.key === `${seriesId.value}:${vid.value}`);
    if (record?.position && record.position < video.duration - 5) video.currentTime = record.position;
  }

  function onCanPlay() {
    loading.value = false;
  }

  function onVideoError() {
    const video = videoRef.value;
    if (!video?.currentSrc && !video?.src) return;
    loading.value = false;
    ui.toast('视频解码失败，本片源可能不被当前浏览器支持', true);
  }

  function onTimeUpdate() {
    const video = videoRef.value;
    if (!video) return;
    playTime.value = fmtTime(video.currentTime);
    if (video.duration) seekValue.value = Math.round((video.currentTime / video.duration) * 100);
    spawnDanmaku(video.currentTime);
    clearTimeout(historySaveTimer);
    historySaveTimer = setTimeout(() => {
      const record = library.history.find(item => item.key === `${seriesId.value}:${vid.value}`);
      if (record) {
        record.position = video.currentTime;
        record.duration = video.duration || 0;
        record.updatedAt = Date.now();
        saveJSON('hg_history', library.history);
      }
    }, 3000);
  }

  function onEnded() {
    if (!app.settings.autoplay) return;
    const episodes = detail.value?.episodes || [];
    const index = episodes.findIndex(item => String(item.vid) === vid.value);
    if (index >= 0 && index + 1 < episodes.length) {
      ui.toast(`即将播放第 ${episodes[index + 1].vid_index} 集…`);
      nextEpisode(1);
    } else ui.toast('已是最后一集');
  }

  function onSeek(event) {
    const video = videoRef.value;
    if (video?.duration) video.currentTime = (Number(event.target.value) / 100) * video.duration;
  }

  function onSpeed(event) {
    if (videoRef.value) videoRef.value.playbackRate = Number(event.target.value);
  }

  function toggleAutoplay() {
    app.settings.autoplay = !app.settings.autoplay;
    app.saveSettings();
    ui.toast(app.settings.autoplay ? '已开启自动连播' : '已关闭自动连播');
  }

  function toggleDanmaku() {
    app.settings.danmaku = !app.settings.danmaku;
    app.saveSettings();
    if (!app.settings.danmaku) {
      shown.value = [];
      danmakuSeen = new Set();
    }
    ui.toast(app.settings.danmaku ? '弹幕已开启' : '弹幕已关闭');
  }

  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else playerFrame.value?.requestFullscreen?.();
  }

  async function downloadCurrentEpisode() {
    const episode = detail.value?.episodes?.find(item => String(item.vid) === vid.value);
    if (!episode) return;
    try {
      await submitDownload({ seriesId: seriesId.value, episodeIds: [String(episode.vid)], quality: app.settings.quality });
      ui.toast('已提交下载任务');
      navigate('tasks');
    } catch (error) {
      ui.toast(error.message, true);
    }
  }

  function dispose() {
    clearTimeout(historySaveTimer);
  }

  return {
    seriesId,
    vid,
    detail,
    meta,
    danmaku,
    shown,
    playing,
    loading,
    loadingText,
    source,
    title,
    episodeLabel,
    comments,
    commentStatus,
    danmakuStatus,
    danmakuCount,
    videoRef,
    playerFrame,
    seekValue,
    playTime,
    playDuration,
    playerBgGlyph,
    playerBgStyle,
    openPlayer,
    loadPlayback,
    loadDanmaku,
    loadComments,
    spawnDanmaku,
    removeDanmaku,
    togglePlay,
    nextEpisode,
    onPlay,
    onPause,
    onLoadedMetadata,
    onCanPlay,
    onVideoError,
    onTimeUpdate,
    onEnded,
    onSeek,
    onSpeed,
    toggleAutoplay,
    toggleDanmaku,
    toggleFullscreen,
    downloadCurrentEpisode,
    dispose,
  };
});
