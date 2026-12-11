const CACHE_KEY = 'gt.lib.cache';
export const LIB_DEFAULT = new URL('/study-notifications/', location.origin).href;
export const CHEER_SLOTS = ['praise', 'comfort', 'streak', 'streakAny', 'streakN', 'celebrate', 'deckDone'];
export const NOTIFY_SLOTS = ['todo', 'done'];

const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

let cache = load(CACHE_KEY, {});
let inflight = null;
const libListeners = new Set();
export const onLibs = (fn) => { libListeners.add(fn); return () => libListeners.delete(fn); };

export const touchLibs = () => libListeners.forEach((fn) => { try { fn(); } catch {} });
export const libUrls = () => load('gt.settings', {}).phraseLibs ?? [LIB_DEFAULT];
export const libInfo = (url) => cache[url]?.index || null;
const packsOf = () => libUrls().flatMap((u) => Object.values(cache[u]?.packs || {}));
const topicsOf = () => Object.assign({}, ...libUrls().map((u) => cache[u]?.index?.topics || {}));

async function fetchLib(url) {
  const get = async (u) => { const r = await fetch(u, { cache: 'no-cache' }); if (!r.ok) throw new Error(r.status); return r.json(); };
  const index = await get(new URL('index.json', url).href);
  const packs = {};
  for (const f of index.packs || []) packs[f] = await get(new URL(f, url).href);
  return { index, packs, at: Date.now() };
}

export function refreshLibs() {
  inflight ||= (async () => {
    let changed = false;
    for (const u of libUrls()) {
      try {
        const v = await fetchLib(u);
        if (JSON.stringify(v.index) !== JSON.stringify(cache[u]?.index) || JSON.stringify(v.packs) !== JSON.stringify(cache[u]?.packs)) changed = true;
        cache[u] = v;
      } catch {}
    }
    if (changed) { save(CACHE_KEY, cache); libListeners.forEach((fn) => { try { fn(); } catch {} }); }
    inflight = null;
    return changed;
  })();
  return inflight;
}

export function withLibs(own, slots) {
  if (!own) return own;
  const out = { ...own, topics: { ...topicsOf(), ...(own.topics || {}) } };
  for (const p of packsOf()) {
    for (const s of slots) {
      if (!p[s]) continue;
      if (s === 'streakN') {
        out.streakN = { ...(out.streakN || {}) };
        for (const [n, l] of Object.entries(p.streakN)) out.streakN[n] = [...(out.streakN[n] || []), ...l];
      } else out[s] = [...(out[s] || []), ...p[s]];
    }
  }
  return out;
}
