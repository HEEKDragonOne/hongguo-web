export const VIEWS = new Set(['discover', 'search', 'player', 'library', 'tasks', 'settings']);

export const STATUS = {
  queued: '等待中',
  running: '进行中',
  completed: '已完成',
  failed: '失败',
  cancelled: '已取消',
  interrupted: '已中断',
};

export const CATEGORY_FALLBACK = [
  { slug: 'real-drama', label: '真人剧', group: 'category' },
  { slug: 'comic-drama', label: '漫剧', group: 'category' },
  { slug: 'ai-drama', label: 'AI 剧', group: 'category' },
  { slug: 'comic', label: '漫画', group: 'category' },
  { slug: 'hot-drama', label: '综合热播榜', group: 'rank' },
  { slug: 'hot-real-drama', label: '真人热播榜', group: 'rank' },
  { slug: 'hot-comic-drama', label: '漫剧热播榜', group: 'rank' },
  { slug: 'hot-ai-drama', label: 'AI 热播榜', group: 'rank' },
];

export const GITHUB_URL = 'https://github.com/HEEKDragonOne/hongguo-web';
