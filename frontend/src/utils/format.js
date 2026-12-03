export function fmtCount(value) {
  const number = Number(value) || 0;
  if (number >= 1e8) return `${(number / 1e8).toFixed(1).replace(/\.0$/, '')}亿`;
  if (number >= 1e4) return `${(number / 1e4).toFixed(1).replace(/\.0$/, '')}万`;
  return String(number);
}

export function fmtRating(value) {
  const number = Number(value) || 0;
  return number ? `${number.toFixed(1).replace(/\.0$/, '')}分` : '';
}

export function cardMeta(item, showEpisodes = true) {
  return [
    showEpisodes ? item.episode_label || (item.episode_count ? `${item.episode_count} 集` : '') : '',
    fmtRating(item.rating),
    item.like_label || (item.like_count ? `${fmtCount(item.like_count)}赞` : ''),
    item.favorite_label || (item.favorite_count ? `${fmtCount(item.favorite_count)}藏` : ''),
  ]
    .filter(Boolean)
    .join(' · ');
}

export function searchMeta(item) {
  return (
    [item.total ? `${item.total} 集` : '', item.play_count ? `${fmtCount(item.play_count)}次播放` : '', fmtRating(item.rating)]
      .filter(Boolean)
      .join(' · ') || '点击查看详情'
  );
}

export function fmtTime(seconds) {
  const value = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(value / 3600);
  const m = Math.floor((value % 3600) / 60);
  const s = value % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function toneClass(value) {
  let hash = 0;
  for (const char of String(value || '')) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return `tone-${(hash % 12) + 1}`;
}
