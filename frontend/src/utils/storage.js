export function loadJSON(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

export function saveJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // 隐私模式下忽略写入失败
  }
}

function makeClientId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(bytes);
  else for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  const hex = [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

let cachedClientId = '';

export function getClientId() {
  if (cachedClientId) return cachedClientId;
  const key = 'hg_client_id';
  let id = loadJSON(key, '');
  if (typeof id !== 'string' || !/^[a-f0-9-]{8,36}$/i.test(id)) {
    id = makeClientId();
    saveJSON(key, id);
  }
  cachedClientId = id;
  return id;
}

export function loadSettings() {
  const saved = loadJSON('hg_settings', {});
  const merged = { quality: 'auto', danmaku: true, autoplay: true, ...saved };
  if (merged._v !== 2) {
    merged.autoplay = true;
    merged._v = 2;
    saveJSON('hg_settings', merged);
  }
  return merged;
}
