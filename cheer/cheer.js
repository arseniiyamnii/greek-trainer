import { withLibs, refreshLibs, onLibs, CHEER_SLOTS } from './lib.js';

const PACK_URL = new URL('./pack.json', import.meta.url).href;
const PACK_KEY = 'gt.cheer.pack';
const PACK_CHECK = 'gt.cheer.packChecked';
const REFRESH_MS = 30 * 60e3;

const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = (a) => a[Math.floor(Math.random() * a.length)];

let own = load(PACK_KEY, null);
let current = withLibs(own, CHEER_SLOTS);
const listeners = new Set();
const rebuild = () => {
  current = withLibs(own, CHEER_SLOTS);
  listeners.forEach((fn) => { try { fn(current); } catch {} });
};
onLibs(rebuild);

export const pack = () => current;
export const onPack = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

export async function refreshPack(force = false) {
  if (!force && Date.now() - (load(PACK_CHECK, 0) || 0) < REFRESH_MS && current) return current;
  const libs = refreshLibs();
  try {
    const r = await fetch(PACK_URL, { cache: 'no-cache' });
    if (r.ok) {
      const p = await r.json();
      save(PACK_CHECK, Date.now());
      if (JSON.stringify(p) !== JSON.stringify(own)) {
        own = p;
        save(PACK_KEY, p);
        rebuild();
      }
    }
  } catch {}
  await libs;
  return current;
}
export const packReady = refreshPack(true);
setInterval(() => { if (document.visibilityState === 'visible') refreshPack(); }, REFRESH_MS);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshPack(); });

export function settings() {
  return Object.assign({ cheer: true, cheerSound: true, ding: true, toastMul: 1, toastFreq: 1, cheerEvery: 5, cheerGap: 60 }, load('gt.settings', {}));
}

export const RARITY = {
  c: { w: 10, cd: 0, name: 'обычная' },
  r: { w: 2, cd: 72, name: 'редкая', badge: '✨ редкая фраза' },
  e: { w: 0.6, cd: 24 * 14, name: 'легендарная', badge: '💎 легендарная фраза' },
};
const rarities = () => {
  const o = {};
  for (const [k, v] of Object.entries(RARITY)) o[k] = { ...v, ...(current?.rarity?.[k] || {}) };
  return o;
};
export const rarityOf = (m) => (m && typeof m === 'object' && RARITY[m.r] ? m.r : 'c');
export const msgKey = (m) => {
  if (m?._k) return m._k;
  if (m?.k) return m.k;
  const t = typeof m === 'string' ? m : [m?.title, m?.body, m?.gr, m?.ru].filter(Boolean).join('|');
  let h = 5381;
  for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
};

const topicsOff = () => load('gt.settings', {}).topicsOff || [];
export const topicOn = (path, off = topicsOff()) => !off.some((o) => path === o || path.startsWith(`${o}/`));
export const msgOn = (m, off = topicsOff()) => !Array.isArray(m?.t) || m.t.every((t) => topicOn(t, off));
const seen = load('gt.msgSeen', {});
const recent = load('gt.msgRecent', {});
const texts = load('gt.msgText', {});
const textOf = (m) => { const o = typeof m === 'string' ? { ru: m } : { ...m }; delete o._k; return o; };
export const seenTexts = () => texts;
export function applyWas(lists) {
  let changed = false;
  for (const l of lists) for (const m of l || []) {
    if (!m?.k || !Array.isArray(m.was)) continue;
    for (const w of m.was) {
      if (w === m.k) continue;
      if (seen[w]) {
        const a = seen[m.k], b = seen[w];
        seen[m.k] = a ? [Math.max(a[0], b[0]), a[1] + b[1]] : b;
        delete seen[w];
        changed = true;
      }
      if (texts[w]) { delete texts[w]; changed = true; }
    }
  }
  if (changed) { save('gt.msgSeen', seen); save('gt.msgText', texts); }
}
export function rememberSeen(lists) {
  applyWas(lists);
  let changed = false;
  for (const l of lists) for (const m of l || []) {
    const k = msgKey(m);
    if (seen[k] && !texts[k]) { texts[k] = textOf(m); changed = true; }
  }
  if (changed) save('gt.msgText', texts);
}
export function pickMsg(id, list, { at = Date.now(), commit = true } = {}) {
  if (!list?.length) return null;
  const off = topicsOff();
  list = list.filter((m) => msgOn(m, off));
  if (!list.length) return null;
  const rar = rarities();
  const items = list.map((m) => ({ m, k: msgKey(m), t: rarityOf(m) }));
  const rec = new Set(recent[id] || []);
  const cool = (x) => {
    const s = seen[x.k];
    const hours = x.m?.every ?? rar[x.t].cd;
    return s && hours > 0 && Math.abs(at - s[0]) < hours * 3600e3;
  };
  let cand = items.filter((x) => !cool(x) && !(x.t === 'c' && rec.has(x.k)));
  if (!cand.length) cand = items.filter((x) => !cool(x));
  if (!cand.length) cand = items.filter((x) => x.t === 'c');
  if (!cand.length) cand = items;
  const w = cand.map((x) => (x.m?.w ?? rar[x.t].w) * (seen[x.k] ? 1 : 2));
  let r = Math.random() * w.reduce((a, b) => a + b, 0);
  let i = 0;
  while (i < cand.length - 1 && (r -= w[i]) >= 0) i++;
  const x = cand[i];
  if (commit) {
    seen[x.k] = [at, (seen[x.k]?.[1] || 0) + 1];
    if (!texts[x.k]) { texts[x.k] = textOf(x.m); save('gt.msgText', texts); }
    if (x.t === 'c') {
      const keep = Math.floor(items.filter((y) => y.t === 'c').length * 0.6);
      recent[id] = [...(recent[id] || []).filter((k) => k !== x.k), x.k].slice(-keep);
    }
    save('gt.msgSeen', seen);
    save('gt.msgRecent', recent);
  }
  return x.m;
}
export const seenCount = (m) => seen[msgKey(m)]?.[1] || 0;
export const seenInfo = (m) => seen[msgKey(m)] || null;
const RAR_MUL = { c: 1, r: 1.3, e: 1.6 };
export function freqMul(m, strength = 1) {
  const n = seenCount(m);
  const fam = n <= 1 ? 1.25 : Math.max(0.65, 1.25 - 0.1 * (n - 1));
  const raw = RAR_MUL[rarityOf(m)] * fam;
  return Math.max(0.3, 1 + (+strength || 0) * (raw - 1));
}
export function msgStats(lists) {
  const all = new Map();
  for (const l of lists) for (const m of l || []) all.set(msgKey(m), rarityOf(m));
  const out = {};
  for (const [k, t] of all) {
    out[t] ||= { total: 0, seen: 0 };
    out[t].total++;
    if (seen[k]) out[t].seen++;
  }
  return out;
}
export const allLists = (p = current) => {
  if (!p) return [];
  const l = [];
  for (const v of Object.values(p)) {
    if (Array.isArray(v)) l.push(v);
    else if (v && typeof v === 'object') for (const x of Object.values(v)) if (Array.isArray(x)) l.push(x);
  }
  return l;
};
const badge = (m) => rarities()[rarityOf(m)].badge || '';

export function streakMsg(run) {
  const p = current || {};
  const own = p.streakN?.[run];
  const wrap = (m) => (typeof m === 'string' ? { ru: m } : m);
  const a = own?.length && Math.random() < 0.75 && pickMsg(`n${run}`, own);
  if (a) return wrap(a);
  const b = p.streakAny?.length && Math.random() < 0.5 && pickMsg('nany', p.streakAny);
  if (b) { const m = wrap(b); return { ...m, ru: m.ru.replaceAll('{n}', run), _k: msgKey(m) }; }
  return pickMsg('streak', p.streak) || { ru: `${run} подряд! 🏆` };
}

let audioCtx = null;
function tones(notes, type, vol) {
  try {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const t0 = audioCtx.currentTime + 0.02;
    for (const [f, at, dur] of notes) {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = type;
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + at);
      g.gain.exponentialRampToValueAtTime(vol, t0 + at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
      o.connect(g).connect(audioCtx.destination);
      o.start(t0 + at);
      o.stop(t0 + at + dur + 0.05);
    }
  } catch {}
}
export const bigFanfare = () => tones([[523, 0, 0.12], [523, 0.12, 0.12], [523, 0.24, 0.12], [698, 0.36, 0.5], [880, 0.36, 0.5], [784, 0.7, 0.14], [1047, 0.84, 0.6], [659, 0.84, 0.6]], 'triangle', 0.2);
export const fanfare = () => tones([[523, 0, 0.14], [659, 0.12, 0.14], [784, 0.24, 0.14], [1047, 0.36, 0.45], [784, 0.36, 0.45]], 'triangle', 0.18);
export function ding(dur = 0.5) {
  const d = Math.max(0.12, Math.min(1.6, dur));
  tones([[1568, 0, d], [3136, 0, d * 0.55], [2349, 0.005, d * 0.8]], 'sine', 0.16);
}
export function paceDing(key = 'gt.dingLog') {
  const now = Date.now();
  const log = load(key, []).filter((t) => now - t < 864e5);
  const last = log[log.length - 1];
  const gaps = [];
  for (let i = 1; i < log.length; i++) { const g = log[i] - log[i - 1]; if (g < 30 * 60e3) gaps.push(g); }
  gaps.sort((x, y) => x - y);
  const typical = gaps.length >= 5 ? gaps[gaps.length >> 1] : 10e3;
  const r = last && now - last < 30 * 60e3 ? Math.min(16, Math.max(0.5, (now - last) / typical)) : 16;
  log.push(now);
  save(key, log.slice(-600));
  ding(0.15 + 0.22 * Math.log2(r / 0.5));
}
export const soft = () => tones([[392, 0, 0.22], [523, 0.18, 0.4]], 'sine', 0.14);

const plural = (n, a, b, c) => (n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? b : c);

const GREEK = /[\u0370-\u03FF\u1F00-\u1FFF]/;
const RATE = { ru: { ch: 67, w: 300 }, gr: { ch: 140, w: 600 } };
export function readMs(texts, mul = 1, { base = 1500, min = 3000, max = 20000 } = {}) {
  let t = 0;
  for (const text of texts.filter(Boolean)) {
    for (const w of String(text).split(/\s+/)) {
      const letters = [...w].filter((ch) => /[\p{L}\p{N}]/u.test(ch));
      if (!letters.length) continue;
      const r = letters.some((ch) => GREEK.test(ch)) ? RATE.gr : RATE.ru;
      t += (letters.length * r.ch + r.w) / 2;
    }
  }
  return Math.round(Math.min(max, Math.max(min, base + t)) * (+mul || 1));
}

export function toast(ok, run, big, cfg = settings()) {
  const p = current || {};
  const c = big ? streakMsg(run) : ok ? pickMsg('praise', p.praise) : pickMsg('comfort', p.comfort);
  if (!c) return false;
  const sub = big ? `${run} ${plural(run, 'правильный', 'правильных', 'правильных')} подряд!` : c.gr ? c.ru || '' : '';
  const b = badge(c);
  document.querySelector('.toast')?.remove();
  const t = document.createElement('div');
  t.className = `toast ${ok ? 'good' : 'soft'} rar-${rarityOf(c)}`;
  t.innerHTML = `<div class="temoji">${big ? '🏆' : ok ? pick(['🎉', '⭐', '👏', '💪', '🌟']) : pick(['🤗', '🌱', '💙', '🙌'])}</div><div>${c.gr
    ? `<b class="greek">${esc(c.gr)}</b><em>«${esc(c.tr)}»</em>`
    : `<b class="joke">${esc(c.ru)}</b>`}${sub ? `<span>${esc(sub)}</span>` : ''}${b ? `<i class="rbadge">${b}</i>` : ''}</div>`;
  const ms = readMs(c.gr ? [c.gr, c.tr, sub, b] : [c.ru, sub, b], cfg.toastMul * freqMul(c, cfg.toastFreq ?? 1));
  if (cfg.hold) {
    t.classList.add('held', 'show');
    cfg.hold(t, ms);
    if (cfg.cheerSound) (big ? bigFanfare : ok ? fanfare : soft)();
    return true;
  }
  const hidet = () => { t.style.transition = 'opacity .12s'; t.style.opacity = '0'; setTimeout(() => t.remove(), 450); };
  t.addEventListener('pointerdown', hidet, { passive: true });
  t.addEventListener('touchstart', hidet, { passive: true });
  t.addEventListener('click', e => { e.stopPropagation(); t.remove(); });
  document.body.appendChild(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 400); }, ms);
  if (cfg.cheerSound) (big ? bigFanfare : ok ? fanfare : soft)();
  return true;
}

export function celebrateCard(c, { num, numLabel, small, cfg = settings(), sound = cfg.cheerSound } = {}) {
  if (!c) return;
  document.querySelector('.celebrate')?.remove();
  const el = document.createElement('div');
  el.className = `celebrate ${c.cls || 'gold'} rar-${rarityOf(c)}`;
  const bits = Array.from({ length: 40 }, () => `<i style="left:${rnd(0, 100)}%;animation-delay:${(Math.random() * 0.8).toFixed(2)}s;animation-duration:${(1.8 + Math.random() * 1.6).toFixed(2)}s;background:hsl(${rnd(0, 360)} 85% 60%);transform:rotate(${rnd(0, 360)}deg)"></i>`).join('');
  el.innerHTML = `<div class="confetti">${bits}</div>
    <div class="ccard"><div class="cicon">${c.icon || '🎉'}</div>
      ${num != null ? `<div class="cnum">${esc(num)}</div><div class="cdays">${esc(numLabel || '')}</div>` : ''}
      <h3>${esc(c.title)}</h3>${c.gr ? `<p class="greek">${esc(c.gr)}</p><p class="ctr">«${esc(c.tr)}»</p>` : ''}
      ${badge(c) ? `<i class="rbadge">${badge(c)}</i>` : ''}<small>${small ? esc(small) + ' · ' : ''}нажми, чтобы закрыть</small></div>`;
  const hideel = () => { el.style.transition = 'opacity .12s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 450); };
  el.addEventListener('pointerdown', hideel, { passive: true });
  el.addEventListener('touchstart', hideel, { passive: true });
  el.addEventListener('click', e => { e.stopPropagation(); el.remove(); });
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 500); }, readMs([c.title, c.gr, c.tr, numLabel, small], cfg.toastMul * freqMul(c, cfg.toastFreq ?? 1), { base: 3000, min: 5000, max: 30000 }));
  if (sound) bigFanfare();
}
const CELEBRATE_DEFAULT = { celebrate: { icon: '🔥', title: 'Цель дня выполнена!' }, deckDone: { icon: '🏆', title: 'Колода на сегодня пройдена!' } };
export const pickCelebrate = (kind = 'celebrate') => pickMsg(kind, current?.[kind]) || (current ? CELEBRATE_DEFAULT[kind] : null);

export const cheerNext = (cfg = settings()) => { const n = cfg.cheerEvery; return Math.max(1, rnd(n - 1, n + 1)); };

export function cheerRules(state, { ok, unknown = false, reached = false, cfg = settings(), onReached, quiet = false }) {
  state.run = ok ? (state.run || 0) + 1 : 0;
  if (!unknown) state.since = (state.since || 0) + 1;
  state.next ||= cheerNext(cfg);
  if (!cfg.cheer) return state.run;
  if (reached) {
    state.since = 0;
    state.next = cheerNext(cfg);
    onReached?.();
  } else if (ok && (cfg.streakAt ? cfg.streakAt(state.run) : state.run % 5 === 0)) {
    state.since = 0;
    state.next = cheerNext(cfg);
    state.at = Date.now();
    toast(true, state.run, true, cfg);
  } else if (!quiet && !unknown && state.since >= state.next && Date.now() - (state.at || 0) >= cfg.cheerGap * 1000) {
    state.since = 0;
    state.next = cheerNext(cfg);
    state.at = Date.now();
    toast(ok, state.run, false, cfg);
  }
  return state.run;
}

export function cheerer(key) {
  const state = Object.assign({ run: 0, since: 0, next: 0 }, load(key, {}));
  return {
    state,
    answer(ok, opts = {}) { const r = cheerRules(state, { ok, ...opts }); save(key, state); return r; },
  };
}
