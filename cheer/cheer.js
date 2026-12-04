const PACK_URL = new URL('./pack.json', import.meta.url).href;
const PACK_KEY = 'gt.cheer.pack';
const PACK_CHECK = 'gt.cheer.packChecked';
const REFRESH_MS = 30 * 60e3;

const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = (a) => a[Math.floor(Math.random() * a.length)];

let current = load(PACK_KEY, null);
const listeners = new Set();

export const pack = () => current;
export const onPack = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

export async function refreshPack(force = false) {
  if (!force && Date.now() - (load(PACK_CHECK, 0) || 0) < REFRESH_MS && current) return current;
  try {
    const r = await fetch(PACK_URL, { cache: 'no-cache' });
    if (!r.ok) return current;
    const p = await r.json();
    save(PACK_CHECK, Date.now());
    if (JSON.stringify(p) !== JSON.stringify(current)) {
      current = p;
      save(PACK_KEY, p);
      listeners.forEach((fn) => { try { fn(p); } catch {} });
    }
  } catch {}
  return current;
}
export const packReady = refreshPack(true);
setInterval(() => { if (document.visibilityState === 'visible') refreshPack(); }, REFRESH_MS);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshPack(); });

export function settings() {
  return Object.assign({ cheer: true, cheerSound: true, toastSec: 5, cheerEvery: 5, cheerGap: 60 }, load('gt.settings', {}));
}

const usedMsg = load('gt.usedMsg', {});
export function pickMsg(id, list) {
  if (!list?.length) return null;
  const used = new Set(usedMsg[id] || []);
  let free = list.map((_, i) => i).filter((i) => !used.has(i));
  if (!free.length) { used.clear(); free = list.map((_, i) => i); }
  const i = pick(free);
  used.add(i);
  usedMsg[id] = [...used];
  save('gt.usedMsg', usedMsg);
  return list[i];
}

export function streakMsg(run) {
  const p = current || {};
  const own = p.streakN?.[run];
  if (own?.length && Math.random() < 0.75) return { ru: pickMsg(`n${run}`, own) };
  if (p.streakAny?.length && Math.random() < 0.5) return { ru: pickMsg('nany', p.streakAny).replaceAll('{n}', run) };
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
export const soft = () => tones([[392, 0, 0.22], [523, 0.18, 0.4]], 'sine', 0.14);

const plural = (n, a, b, c) => (n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? b : c);

export function toast(ok, run, big, cfg = settings()) {
  const p = current || {};
  const c = big ? streakMsg(run) : ok ? pickMsg('praise', p.praise) : pickMsg('comfort', p.comfort);
  if (!c) return false;
  const sub = big ? `${run} ${plural(run, 'правильный', 'правильных', 'правильных')} подряд!` : c.gr ? c.ru || '' : '';
  document.querySelector('.toast')?.remove();
  const t = document.createElement('div');
  t.className = `toast ${ok ? 'good' : 'soft'}`;
  t.innerHTML = `<div class="temoji">${big ? '🏆' : ok ? pick(['🎉', '⭐', '👏', '💪', '🌟']) : pick(['🤗', '🌱', '💙', '🙌'])}</div><div>${c.gr
    ? `<b class="greek">${esc(c.gr)}</b><em>«${esc(c.tr)}»</em>`
    : `<b class="joke">${esc(c.ru)}</b>`}${sub ? `<span>${esc(sub)}</span>` : ''}</div>`;
  t.addEventListener('click', () => t.remove());
  document.body.appendChild(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 400); }, cfg.toastSec * 1000);
  if (cfg.cheerSound) (big ? bigFanfare : ok ? fanfare : soft)();
  return true;
}

export function celebrateCard(c, { num, numLabel, small, cfg = settings(), sound = cfg.cheerSound } = {}) {
  if (!c) return;
  document.querySelector('.celebrate')?.remove();
  const el = document.createElement('div');
  el.className = `celebrate ${c.cls || 'gold'}`;
  const bits = Array.from({ length: 40 }, () => `<i style="left:${rnd(0, 100)}%;animation-delay:${(Math.random() * 0.8).toFixed(2)}s;animation-duration:${(1.8 + Math.random() * 1.6).toFixed(2)}s;background:hsl(${rnd(0, 360)} 85% 60%);transform:rotate(${rnd(0, 360)}deg)"></i>`).join('');
  el.innerHTML = `<div class="confetti">${bits}</div>
    <div class="ccard"><div class="cicon">${c.icon || '🎉'}</div>
      ${num != null ? `<div class="cnum">${esc(num)}</div><div class="cdays">${esc(numLabel || '')}</div>` : ''}
      <h3>${esc(c.title)}</h3>${c.gr ? `<p class="greek">${esc(c.gr)}</p><p class="ctr">«${esc(c.tr)}»</p>` : ''}
      <small>${small ? esc(small) + ' · ' : ''}нажми, чтобы закрыть</small></div>`;
  el.addEventListener('click', () => el.remove());
  document.body.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 500); }, cfg.toastSec * 2000);
  if (sound) bigFanfare();
}
export const pickCelebrate = (kind = 'celebrate') => { const l = current?.[kind]; return l?.length ? pick(l) : null; };

export const cheerNext = (cfg = settings()) => { const n = cfg.cheerEvery; return Math.max(1, rnd(n - 1, n + 1)); };

export function cheerRules(state, { ok, unknown = false, reached = false, cfg = settings(), onReached }) {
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
  } else if (!unknown && state.since >= state.next && Date.now() - (state.at || 0) >= cfg.cheerGap * 1000) {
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
