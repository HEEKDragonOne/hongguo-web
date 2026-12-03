/**
 * 兼容早期 "#discover?q=x" 形式的地址，统一转换为路由使用的 "#/discover?q=x"。
 * 需要在路由实例接管页面地址之前调用。
 */
export function normalizeLegacyHash() {
  const hash = location.hash || '';
  if (!hash || hash === '#' || hash.startsWith('#/')) return;
  const target = `#/${hash.slice(1)}`;
  history.replaceState(null, '', `${location.pathname}${location.search}${target}`);
}

export function hasHash() {
  return Boolean(location.hash && location.hash !== '#');
}
