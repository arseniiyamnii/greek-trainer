import * as G from './greek.js';
import { LETTERS, DIGRAPHS, WORDS } from './data.js';
import { VERSION } from './version.js';
import { logAnswer, touch as touchActivity, activity, dayTotals, pastDays, actDay, seedFromAnki } from './activity.js';
seedFromAnki();
import { FW_MODES } from './fw.js';
import { noteAnswer, groups as confuseGroups, backlog as confuseBacklog, confuseModes, CLEAR_RUN } from './confuse.js';
import { cheerRules, ding, paceDing, celebrateCard, pickCelebrate, bigFanfare, fanfare, soft, msgStats, allLists, readMs, seenInfo, rarityOf, RARITY, msgKey, rememberSeen, seenTexts, packReady, topicOn, pack as cheerPack } from './cheer/cheer.js';
import { canNotify, canRecognize, recognize, onListen, stopRecognize, canWidget, widgetUpdate, isApp, canPortrait, setPortrait, appVersion, checkUpdate, canSelfInstall, installUpdate } from './native.js';
import { LIB_DEFAULT, libUrls, libInfo, touchLibs, refreshLibs } from './cheer/lib.js';
import { reschedule, notifyPrefs, notifyPermission, testNotify, notifyPack, hookTaps } from './notify/notify.js';

const $ = (s, el = document) => el.querySelector(s);
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const shuffle = arr => arr.map(v => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const digits = s => s.replace(/\D/g, '');
const fmtInt = n => n.toLocaleString('ru-RU').replace(/ /g, ' ');
const pad2 = n => String(n).padStart(2, '0');
const lower = L => pick(L.lo.split(' / '));
const oneCase = L => (Math.random() < 0.5 ? L.up : lower(L));
const digraphCase = g => {
  const d = pick(g.split(' / '));
  const r = Math.random();
  if (r < 0.6) return d;
  if (r < 0.85) return d[0].toUpperCase() + d.slice(1);
  return d.toUpperCase();
};
const sayAttr = x => `data-say="${esc(JSON.stringify(x))}"`;
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const MONTHS_RU_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];

function load(key, def) {
  try { const v = JSON.parse(localStorage.getItem(key)); return v ?? def; } catch { return def; }
}
function save(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
}

const settings = Object.assign({ rate: 0.9, voice: '', autoplay: true, sayEx: true, tapNext: true, swipe: false, autoNext: true, autoNextDelay: 0, seqPause: 0.6, waitSpeech: true, varyRepeat: false, cheer: true, cheerSound: true, ding: true, toastMul: 1, toastFreq: 1, cheerEvery: 5, cheerGap: 60, ringShrink: 5, ringGrow: 3, portrait: false }, load('gt.settings', {}));
if (settings.portrait) setPortrait(true);
const stats = load('gt.stats', {});
const items = load('gt.items', {});
const modeOpts = load('gt.opts', {});
const modeSettings = load('gt.modeSettings', {});
let activeMode = null;
const cfg = () => ({ ...settings, ...(activeMode ? modeSettings[activeMode] || {} : {}) });
const EX_MODES = ['fwMean', 'fwGreek', 'fwListen', 'spWords'];
const voiced = (q, v) => (q?.exVoice && !cfg().sayEx && Array.isArray(v) ? v[0] : v);

let voices = [];
function refreshVoices() {
  voices = (window.speechSynthesis?.getVoices() || []).filter(v => /^el/i.test(v.lang));
}
if ('speechSynthesis' in window) {
  refreshVoices();
  speechSynthesis.onvoiceschanged = () => { refreshVoices(); const r = route(); if (r.name === 'settings') renderSettings(r.id); };
}

let speakToken = 0;
let finishSpeech = () => {};
let speechDone = Promise.resolve();

function speakOne(text, mul, onend) {
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'el-GR';
  const v = voices.find(v => v.voiceURI === settings.voice) || voices[0];
  if (v) u.voice = v;
  u.rate = Math.max(0.3, cfg().rate * mul);
  let started = false;
  u.onstart = () => { started = true; };
  u.onend = e => onend(started, e);
  u.onerror = e => { lastSpeechError = e.error || 'error'; onend(started, e); };
  if (speechSynthesis.paused) speechSynthesis.resume();
  speechSynthesis.speak(u);
}

let lastSpeechError = '';
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && window.speechSynthesis) { speechSynthesis.cancel(); speechSynthesis.resume(); }
});
window.addEventListener('pageshow', () => { if (window.speechSynthesis) { speechSynthesis.cancel(); speechSynthesis.resume(); } });

function stopSpeech() {
  speakToken++;
  finishSpeech();
  if (window.speechSynthesis) speechSynthesis.cancel();
}

function speak(text, mul = 1) {
  if (!('speechSynthesis' in window) || !text) return Promise.resolve();
  const busy = speechSynthesis.speaking || speechSynthesis.pending;
  stopSpeech();
  const token = speakToken;
  const parts = Array.isArray(text) ? text : [text];
  let resolve;
  speechDone = new Promise(r => { resolve = r; });
  const watchdog = setTimeout(() => resolve(), 15000);
  finishSpeech = () => { clearTimeout(watchdog); resolve(); };
  const end = finishSpeech;
  const step = (i, retry = 0) => {
    if (token !== speakToken) return end();
    if (i >= parts.length) return end();
    let fired = false;
    speakOne(parts[i], mul, started => {
      if (fired) return;
      fired = true;
      if (token !== speakToken) return end();
      if (!started && retry < 2) return setTimeout(() => step(i, retry + 1), 150);
      if (i + 1 < parts.length) setTimeout(() => step(i + 1), cfg().seqPause * 1000);
      else end();
    });
  };
  if (busy) setTimeout(() => step(0), 150);
  else step(0);
  return speechDone;
}

function choicesFrom(correct, pool, keyFn, n = 4) {
  const key = keyFn(correct);
  const others = shuffle(pool.filter(x => keyFn(x) !== key));
  const uniq = [];
  for (const o of others) {
    if (!uniq.some(u => keyFn(u) === keyFn(o))) uniq.push(o);
    if (uniq.length === n - 1) break;
  }
  return shuffle([correct, ...uniq]);
}

function parsePrice(s) {
  let t = s.replace(/[\s€]/g, '');
  t = t.replace(/[.,](?=\d{3}(\D|$))/g, '');
  const m = t.match(/^(\d*)(?:[.,](\d{1,2}))?$/);
  if (!m || (!m[1] && !m[2])) return null;
  return { e: +(m[1] || 0), c: m[2] ? +(m[2].length === 1 ? m[2] + '0' : m[2]) : 0 };
}

function parseTime(s) {
  const t = s.trim();
  const mm = t.match(/^(\d{1,2})\D+(\d{1,2})$/) || t.match(/^(\d{1,2})(\d{2})$/) || t.match(/^(\d{1,2})$/);
  if (!mm) return null;
  return { h: +mm[1], m: mm[2] === undefined ? 0 : +mm[2] };
}

function parseDate(s) {
  const mm = s.trim().match(/^(\d{1,2})\D+(\d{1,2})/);
  return mm ? { d: +mm[1], m: +mm[2] } : null;
}

const checkPrice = (s, e, c) => { const p = parsePrice(s); return !!p && p.e === e && p.c === c; };
const checkTime = (s, h, m, twelve) => {
  const p = parseTime(s);
  if (!p || p.m !== m) return false;
  return twelve ? p.h % 12 === h % 12 : p.h === h;
};
const checkDate = (s, d, m) => { const p = parseDate(s); return !!p && p.d === d && p.m === m; };

const wordUnits = (n, pre) => (n <= 20 || n % 10 === 0 ? [`${pre}${n}`] : [`${pre}${n - n % 10}`, `${pre}${n % 10}`]);
const SPOKEN_UNITS = [...Array.from({ length: 12 }, (_, i) => `h${i + 1}`), ...Array.from({ length: 12 }, (_, i) => `m${i * 5}`)];
const DIGITAL_UNITS = [...Array.from({ length: 19 }, (_, i) => `h${i + 5}`), ...Array.from({ length: 21 }, (_, i) => `m${i}`), 'm30', 'm40', 'm50'];
function timeParts(h, m, style) {
  if (style === 'digital') {
    const mins = m === 0 ? ['m0'] : wordUnits(m, 'm');
    return { hour: [`h${h}`], min: mins };
  }
  const word = m > 30 ? (h === 12 ? 1 : h + 1) : h;
  return { hour: [`h${word}`], min: [`m${m}`] };
}
const dayUnits = d => (d === 1 ? ['d1'] : d === 21 || d === 31 ? [`d${d - 1}`, 'dμία'] : wordUnits(d, 'd'));
const DATE_UNITS = [...Array.from({ length: 20 }, (_, i) => `d${i + 1}`), 'd30', 'dμία', ...Array.from({ length: 12 }, (_, i) => `M${i + 1}`)];
function partsRecord(sc, q, given, ok) {
  const hit = ok ? () => true : given === null ? () => false : q.partHit(given);
  for (const [group, keys] of Object.entries(q.parts)) {
    const g = hit(group);
    for (const k of keys) sc[k] = g ? (sc[k] || 0) + 1 : 0;
  }
}
const partsScore = (q, sc) => Object.values(q.parts).flat().reduce((a, k) => a + Math.min(sc[k] || 0, 2) - 2, 0) / 2;

function letterTable() {
  return `<table class="ref">${LETTERS.map(l => `<tr ${sayAttr(l.name)}><td class="greek lg">${l.up} ${l.lo.replace(' / ', ' ')}</td><td class="greek">${l.name}<br><small>${l.ru}</small></td><td>${l.sound}${l.note ? `<br><small>${l.note}</small>` : ''}</td></tr>`).join('')}</table>`;
}

function digraphTable() {
  return `<table class="ref">${DIGRAPHS.map(d => `<tr><td class="greek lg" ${sayAttr(d.syl)}>${d.g}</td><td>${d.sound}${d.note ? `<br><small>${d.note}</small>` : ''}</td><td>${d.words.map(([w, ru]) => `<button class="chip" ${sayAttr([d.syl, w])}><span class="greek">${w}</span><small>${ru}</small></button>`).join('')}</td></tr>`).join('')}</table>`;
}

const tnorm = s => s.toLocaleLowerCase('el').normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').replace(/ς/g, 'σ').replace(/[^α-ω0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const plainLow = s => s.toLocaleLowerCase('el').replace(/[^\p{L}\p{M}0-9 ]+/gu, ' ').replace(/\s+/g, ' ').trim();
const colloq = s => s.replace(/επτ/g, 'εφτ').replace(/οκτ/g, 'οχτ').replace(/εννέα/g, 'εννιά').replace(/εννεα/g, 'εννια');
const numNorm = s => colloq(tnorm(s));
const numExact = s => colloq(plainLow(s));
function typedMatch(v, variants, norm = tnorm, exactNorm = plainLow) {
  const nv = norm(v);
  const ok = variants.some(x => norm(x) === nv);
  const exact = variants.some(x => exactNorm(x) === exactNorm(v));
  return { ok, acc: ok && exact };
}
const greekInput = ph => `<form class="inp typf"><input id="inp" lang="el" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="${ph} · пусто = не знаю"><button>Проверить</button></form><p class="err" id="kbd" hidden>Включи греческую раскладку клавиатуры (Ελληνικά)</p>`;
function bindGreekInput(onAnswer) {
  const f = $('#answer form'), inp = $('#inp');
  f.addEventListener('submit', e => {
    e.preventDefault();
    const v = inp.value.trim();
    if (v && /[a-zа-яё]/i.test(v) && !/[α-ωά-ώ]/i.test(v)) { $('#kbd').hidden = false; return; }
    if (!v) grade(false, null);
    else onAnswer(v);
  });
  inp.focus();
}
const DIR = { key: 'dir', label: 'Режим', values: [['listen', 'Слушать'], ['read', 'Читать'], ['speak', 'Говорить']] };

const RANGES = { 9: [0, 9], '10-20': [10, 20], 100: [0, 100], 1000: [100, 999], '1e4': [1000, 9999], '1e6': [1000, 999999], '1e7': [0, 9999999] };
const numBounds = o => (o.range === 'custom' ? [o.from, o.to] : RANGES[o.range] || [0, 9]);
function digitUnits(lo, hi) {
  const out = [];
  for (let p = 0, P = 1; P <= Math.max(hi, 1); p++, P *= 10) {
    const M = P * 10;
    const lo2 = Math.max(lo, p ? P : 0);
    if (lo2 > hi) continue;
    for (let d = 0; d < 10; d++) {
      let base = Math.floor(lo2 / M) * M + d * P;
      if (base + P - 1 < lo2) base += M;
      const n = Math.max(base, lo2);
      if (n <= hi && Math.floor(n / P) % 10 === d && (p === 0 || n >= P)) out.push(`p${p}d${d}`);
    }
  }
  return out;
}
const unitCache = {};
function numUnits(o) {
  const [lo, hi] = numBounds(o), step = o.step || 1;
  if (step === 1) return digitUnits(lo, hi);
  const id = `${lo}-${hi}-${step}`;
  if (unitCache[id]) return unitCache[id];
  const k0 = Math.ceil(lo / step), k1 = Math.floor(hi / step), cnt = k1 - k0 + 1;
  const set = new Set();
  if (cnt > 0) {
    const stride = Math.max(1, Math.floor(cnt / 50000));
    for (let k = k0; k <= k1; k += stride) for (const u of numUnitKeys(k * step)) set.add(u);
    for (const u of numUnitKeys(k1 * step)) set.add(u);
  }
  return (unitCache[id] = [...set]);
}
function snapStep(n, o) {
  const [lo, hi] = numBounds(o), step = o.step;
  const k0 = Math.ceil(lo / step), k1 = Math.floor(hi / step);
  if (k1 < k0) return k0 * step;
  return Math.min(k1, Math.max(k0, Math.round(n / step))) * step;
}
const numUnitKeys = n => [...String(n)].reverse().map((d, p) => `p${p}d${d}`);

const MODES = [
  {
    id: 'letters', group: 'Алфавит', title: 'Буквы', sub: 'буква → звук', kind: 'choice',
    size: () => LETTERS.length,
    gen() {
      const L = pick(LETTERS);
      const traps = (L.trap || []).filter(() => Math.random() < 0.8);
      const others = choicesFrom(L, LETTERS, x => x.sound).filter(o => o !== L).map(o => o.sound);
      const labels = [L.sound, ...traps, ...others].filter((v, i, a) => a.indexOf(v) === i).slice(0, 4);
      return {
        key: L.up,
        prompt: `<span class="big greek">${oneCase(L)}</span>`,
        choices: shuffle(labels).map(l => ({ label: l, ok: l === L.sound, whom: LETTERS.some(x => x.sound === l) ? `«${l}» — это ${LETTERS.filter(x => x.sound === l).map(x => `${x.up} ${x.lo}`).join(', ')}` : `«${l}» — ни одна греческая буква отдельно так не читается, это ловушка по виду` })),
        answer: `${L.up} ${L.lo} — ${L.sound}`,
        greek: `${L.name} (${L.ru})${L.note ? ` · ${L.note}` : ''}`,
        sayAfter: L.name,
      };
    },
    ref: () => ({ html: letterTable() }),
    cheat: () => `<p>Многие буквы похожи на русские и читаются так же (α, κ, μ, ο, π, τ, ς), но есть обманки: Η — и, ν — н, Υ — и, Δ — ð, Β — в, ρ — р, ω — о.</p>
      <p>Звук «и» дают сразу пять написаний: η, ι, υ, ει, οι. Звук «о» — ο и ω. Ударение ставится всегда (знак ´), кроме односложных слов.</p>`,
  },
  {
    id: 'letterNames', group: 'Алфавит', title: 'Названия букв', sub: 'слушай → выбери букву', kind: 'choice', listen: true,
    size: () => LETTERS.length,
    gen() {
      const L = pick(LETTERS);
      const opts = choicesFrom(L, LETTERS, x => x.up);
      return {
        key: L.up,
        say: L.name,
        choices: opts.map(o => ({ label: oneCase(o), ok: o === L, greek: true, key: o.up, whom: `${o.up} ${o.lo} — это ${o.name} (${o.ru})` })),
        answer: `${L.up} ${L.lo}`,
        greek: `${L.name} (${L.ru})`,
      };
    },
    ref: () => ({ html: letterTable() }),
  },
  {
    id: 'digraphs', group: 'Алфавит', title: 'Сочетания', sub: 'ου, μπ, ντ, αυ…', kind: 'choice',
    size: () => DIGRAPHS.length,
    gen() {
      const D = pick(DIGRAPHS);
      const [w, ru] = pick(D.words);
      const opts = choicesFrom(D, DIGRAPHS, x => x.sound);
      return {
        key: D.g,
        prompt: `<span class="big greek">${digraphCase(D.g)}</span>`,
        choices: opts.map(o => ({ label: o.sound, ok: o === D, whom: `«${o.sound}» — это ${o.g}` })),
        answer: `${D.g} — ${D.sound}`,
        greek: `${D.note ? `${D.note} · ` : ''}пример: ${w} — ${ru}`,
        sayAfter: [D.syl, w],
      };
    },
    ref: () => ({ html: digraphTable() }),
    cheat: () => `<p>αυ/ευ читаются «ав/эв» перед гласными и звонкими (αυγό, ευρώ), «аф/эф» — перед глухими (αυτοκίνητο, ευχαριστώ).</p>`,
  },
  {
    id: 'digraphSounds', group: 'Алфавит', title: 'Сочетания на слух', sub: 'слушай звук и слово → выбери', kind: 'choice', listen: true,
    size: () => DIGRAPHS.length,
    gen() {
      const D = pick(DIGRAPHS);
      const [w, ru] = pick(D.words);
      const plain = w.normalize('NFD').replace(/́/g, '').normalize('NFC').toLowerCase();
      const inWord = g => g.split(' / ').some(x => plain.includes(x));
      const pool = shuffle(DIGRAPHS.filter(o => o.hear !== D.hear && !inWord(o.g)));
      const others = [];
      for (const o of pool) if (others.length < 3 && !others.some(x => x.hear === o.hear)) others.push(o);
      return {
        key: D.g,
        say: [D.syl, w],
        sayAfter: [D.syl, w],
        choices: shuffle([D, ...others]).map(o => ({ label: digraphCase(o.g), ok: o === D, greek: true, key: o.g, whom: `${o.g} — звук «${o.sound}», как в ${o.ex}` })),
        answer: `${D.g} — ${D.sound}`,
        greek: `${w} — ${ru}`,
      };
    },
    ref: () => ({ html: digraphTable() }),
    cheat: () => `<p>ει и οι звучат одинаково («и»), как и γκ с γγ в середине слова («нг») — поэтому вместе в вариантах они не встречаются.</p>`,
  },
  {
    id: 'reading', group: 'Алфавит', title: 'Чтение', sub: 'вывески, меню, города', kind: 'card',
    size: () => WORDS.length,
    gen() {
      const [w, tr, ru] = pick(WORDS);
      const caps = Math.random() < 0.4;
      const shown = caps ? w.normalize('NFD').replace(/́/g, '').normalize('NFC').toUpperCase() : w;
      return {
        key: w,
        prompt: `<span class="mid greek">${shown}</span>`,
        hint: caps ? 'Как на вывеске: заглавными и без ударений' : 'Прочитай вслух, потом проверь',
        answer: tr, greek: caps ? `${w} — ${ru}` : ru, sayAfter: w,
      };
    },
    ref: () => ({ html: `<table class="ref">${WORDS.map(([w, tr, ru]) => `<tr ${sayAttr(w)}><td class="greek">${w}</td><td>${tr}</td><td>${ru}</td></tr>`).join('')}</table>` }),
    cheat: () => `<p>ð — как th в англ. <i>this</i>, θ — как th в <i>think</i>. Ударная гласная отмечена знаком ´.</p><p>Заглавными буквами ударение не пишут: ΦΑΡΜΑΚΕΙΟ = φαρμακείο. Ударение приходится угадывать или знать.</p>`,
  },
  {
    id: 'numbers', group: 'Числа', title: 'Числа', sub: 'от нуля до 10 миллионов', kind: 'input', inputmode: 'numeric', placeholder: 'число',
    options: [{ ...DIR, values: [...DIR.values, ['write', 'Писать ✍️']] }, { key: 'range', label: 'Диапазон', values: [['9', '0–9'], ['10-20', '10–20'], ['100', '0–100'], ['1000', '100–999'], ['1e4', '1 000–9 999'], ['1e6', 'до 1 млн'], ['1e7', 'до 10 млн'], ['custom', 'свой']] }],
    defaults: { from: 0, to: 50, step: 1 },
    scopeOpts: ['dir'],
    need: 3,
    goals: [{ dir: 'listen', range: '1e7', step: 1 }, { dir: 'read', range: '1e7', step: 1 }],
    units: o => numUnits(o),
    size: o => numUnits(o).length,
    record(sc, q, given, ok, cheated) {
      const got = ok ? String(q.key) : q.norm ? q.norm(given || '') : digits(given || '');
      const want = String(q.key);
      numUnitKeys(q.key).forEach((k, p) => {
        const hit = !cheated && given !== null && got[got.length - 1 - p] === want[want.length - 1 - p];
        sc[k] = hit ? (sc[k] || 0) + 1 : 0;
      });
    },
    freshScore: (q, sc) => numUnitKeys(q.key).reduce((a, k) => a + Math.min(sc[k] || 0, 3) - 3, 0) / 3,
    progressHint: 'цифра в разряде — 3 раза подряд',
    extra: o => `<form class="range" id="rangeForm">
        ${o.range === 'custom' ? `<label>от <input id="rFrom" inputmode="numeric" autocomplete="off" value="${o.from}"></label>
        <label>до <input id="rTo" inputmode="numeric" autocomplete="off" value="${o.to}"></label>` : ''}
        <label>кратно <input id="rStep" class="step" inputmode="numeric" autocomplete="off" value="${o.step}"></label>
        <button>OK</button>${numUnits(o).length ? '' : '<span class="err">в диапазоне нет таких чисел</span>'}</form>`,
    readExtra(o) {
      const st = $('#rStep');
      let changed = false;
      if (st) {
        const step = Math.max(1, Math.min(+digits(st.value || '1') || 1, 100000000));
        st.value = step;
        if (step !== o.step) { o.step = step; changed = true; }
      }
      const a = $('#rFrom'), b = $('#rTo');
      if (!a || !b) return changed;
      let from = Math.min(+digits(a.value || '0'), 999999999), to = Math.min(+digits(b.value || '0'), 999999999);
      if (from > to) [from, to] = [to, from];
      a.value = from;
      b.value = to;
      if (from === o.from && to === o.to) return changed;
      o.from = from;
      o.to = to;
      return true;
    },
    keyed: true,
    gen(o, key) {
      let n;
      if (key !== undefined) n = key;
      else if (o.range === 'custom') n = rnd(o.from, o.to);
      else if (o.range === '9') n = rnd(0, 9);
      else if (o.range === '10-20') n = rnd(10, 20);
      else if (o.range === '100') n = rnd(0, 100);
      else if (o.range === '1000') n = rnd(100, 999);
      else if (o.range === '1e4') n = rnd(1000, 9999);
      else if (o.range === '1e7') n = Math.random() < 0.15 ? rnd(0, 99999) : rnd(0, 9999999);
      else n = Math.random() < 0.5 ? rnd(10, 999) * 1000 : rnd(1000, 999999);
      if (key === undefined && o.step > 1) n = snapStep(n, o);
      const step = o.step > 1 ? o.step : 1;
      const norm = s => { const d = digits(s); return d && step > 1 && d.length < String(n).length ? String(+d * step) : d; };
      return { key: n, step, norm, words: [G.num(n), G.num(n, 'f'), G.num(n, 'm')], say: G.num(n), display: fmtInt(n), answer: step > 1 && n ? `${fmtInt(n)} (или ${fmtInt(n / step)} × ${fmtInt(step)})` : fmtInt(n), check: s => !!digits(s) && (digits(s) === String(n) || norm(s) === String(n)) };
    },
    ref: () => ({
      placeholder: '147', inputmode: 'numeric',
      convert(s) {
        const d = digits(s);
        if (!d) return null;
        const n = +d;
        if (n >= 1e9) return { error: 'Максимум 999 999 999' };
        const nt = G.num(n), ft = G.num(n, 'f'), mt = G.num(n, 'm');
        const rows = [{ label: `${fmtInt(n)} — средний род (счёт, цены, το)`, text: nt }];
        if (ft === mt && ft !== nt) rows.push({ label: 'мужской и женский род (ο, η, ώρα, χιλιάδες)', text: ft });
        else {
          if (mt !== nt) rows.push({ label: 'мужской род (ο)', text: mt });
          if (ft !== nt) rows.push({ label: 'женский род (η, ώρα, χιλιάδες)', text: ft });
        }
        return { rows };
      },
    }),
    cheat: () => numbersCheat(),
  },
  {
    id: 'prices', group: 'Числа', title: 'Цены', sub: 'евро и центы', kind: 'input', inputmode: 'decimal', placeholder: '14,70',
    options: [DIR, { key: 'tier', label: 'Цены', values: [['small', 'мелочь'], ['shop', 'магазин'], ['rent', 'аренда'], ['mix', 'всё']] }],
    size: o => (o.tier === 'rent' ? 55 : null),
    gen(o) {
      const tier = o.tier === 'mix' ? pick(['small', 'shop', 'rent']) : o.tier;
      let e, c;
      if (tier === 'small') { e = rnd(0, 9); c = Math.random() < 0.8 ? rnd(0, 19) * 5 : rnd(1, 99); if (!e && !c) c = 50; }
      else if (tier === 'shop') { e = rnd(1, 99); c = pick([0, 0, 50, 99, 49, 95, rnd(1, 19) * 5]); }
      else { e = rnd(6, 60) * 50; c = 0; }
      const style = tier !== 'rent' && e && c && Math.random() < 0.4 ? 'short' : 'full';
      const shown = c ? `${fmtInt(e)},${pad2(c)} €` : `${fmtInt(e)} €`;
      return { key: `${e},${c}`, say: G.price(e, c, style), display: shown, answer: shown, check: s => checkPrice(s, e, c) };
    },
    ref: () => ({
      placeholder: '14,70', inputmode: 'decimal',
      convert(s) {
        const p = parsePrice(s);
        if (!p) return s.trim() ? { error: 'Формат: 14,70 или 1200' } : null;
        if (p.e >= 1e9) return { error: 'Слишком большая сумма' };
        const rows = [{ label: 'полностью', text: G.price(p.e, p.c) }];
        if (p.e && p.c) rows.push({ label: 'коротко, как в магазине', text: G.price(p.e, p.c, 'short') });
        return { rows };
      },
    }),
    cheat: () => `<p><b class="greek">δεκατέσσερα ευρώ και εβδομήντα λεπτά</b> — 14,70 €. В магазине часто коротко: <b class="greek">δεκατέσσερα και εβδομήντα</b>.</p>
      <p>ευρώ не склоняется. Цент — <span class="greek">το λεπτό / τα λεπτά</span>. Оба слова среднего рода, поэтому числа в форме среднего рода: <span class="greek">τρία, τέσσερα, διακόσια, χίλια</span>.</p>
      <p><span class="greek">Πόσο κάνει;</span> — сколько стоит? <span class="greek">Πόσο κάνουν;</span> — сколько стоят?</p>`,
  },
  {
    id: 'phone', group: 'Числа', title: 'Телефоны', sub: 'парами: 99 12 34 56', kind: 'input', inputmode: 'numeric', placeholder: '99 12 34 56',
    options: [DIR],
    size: () => null,
    gen() {
      const p = pick(['99', '99', '97', '96', '95', '22', '25', '24', '26']) + Array.from({ length: 6 }, () => rnd(0, 9)).join('');
      const shown = p.match(/\d{2}/g).join(' ');
      return { key: p, say: G.phone(p), display: shown, answer: shown, check: s => digits(s) === p };
    },
    ref: () => ({
      placeholder: '99 12 34 56', inputmode: 'numeric',
      convert(s) {
        const d = digits(s);
        if (!d) return null;
        if (d.length % 2) return { error: 'Нужно чётное количество цифр — номер читается парами' };
        return { rows: [{ label: d.match(/\d{2}/g).join(' '), text: G.phone(d) }] };
      },
    }),
    cheat: () => `<p>Номера диктуют парами: 99 05 23 00 → <span class="greek">ενενήντα εννιά, μηδέν πέντε, είκοσι τρία, μηδέν μηδέν</span>.</p>
      <p>Мобильные на Кипре начинаются с 9 (99, 97, 96, 95), городские — с 2 (22 — Никосия, 25 — Лимасол, 24 — Ларнака, 26 — Пафос).</p>`,
  },
  {
    id: 'time', group: 'Время', title: 'Время', sub: 'и τέταρτο, παρά, μισή', kind: 'input', inputmode: 'numeric', placeholder: '3:45',
    options: [DIR, { key: 'style', label: 'Стиль', values: [['spoken', 'разговорное'], ['digital', 'табло 24ч']] }],
    units: o => (o.style === 'digital' ? DIGITAL_UNITS : SPOKEN_UNITS),
    size: o => (o.style === 'digital' ? DIGITAL_UNITS : SPOKEN_UNITS).length,
    record: partsRecord,
    freshScore: partsScore,
    gen(o) {
      const digital = o.style === 'digital';
      const h = digital ? rnd(5, 23) : rnd(1, 12), m = digital ? rnd(0, 59) : rnd(0, 11) * 5;
      const shown = `${h}:${pad2(m)}`;
      const partHit = s => g => {
        const p = parseTime(s);
        if (!p) return false;
        return g === 'min' ? p.m === m : digital ? p.h === h : (p.h % 12 || 12) === h;
      };
      return { key: shown, say: digital ? G.timeDigital(h, m) : G.timeSpoken(h, m), display: shown, answer: shown, html: timeGloss(h, m, !digital), check: s => checkTime(s, h, m, !digital), parts: timeParts(h, m, o.style), partHit };
    },
    ref: () => ({
      placeholder: '3:45', inputmode: 'numeric',
      convert(s) {
        const p = parseTime(s);
        if (!p) return s.trim() ? { error: 'Формат: 3:45 или 15:45' } : null;
        if (p.h > 24 || p.m > 59) return { error: 'Часы 0–24, минуты 0–59' };
        const rows = [];
        const h12 = p.h % 12 || 12;
        rows.push({ label: `${h12}:${pad2(p.m)} — разговорное`, text: G.timeSpoken(h12, p.m) });
        if (p.h > 0 && p.h < 24) rows.push({ label: `${p.h}:${pad2(p.m)} — табло, объявления`, text: G.timeDigital(p.h, p.m) });
        return { rows };
      },
    }),
    cheat: () => `<table>
      <tr><td>3:00</td><td class="greek">τρεις η ώρα</td></tr>
      <tr><td>3:10</td><td class="greek">τρεις και δέκα</td></tr>
      <tr><td>3:15</td><td class="greek">τρεις και τέταρτο</td></tr>
      <tr><td>3:30</td><td class="greek">τρεισήμισι</td></tr>
      <tr><td>3:40</td><td class="greek">τέσσερις παρά είκοσι</td></tr>
      <tr><td>3:45</td><td class="greek">τέσσερις παρά τέταρτο</td></tr>
      <tr><td>14:37</td><td class="greek">δεκατέσσερις και τριάντα εφτά</td></tr></table>
      <p>Часы — женский род (η ώρα): <span class="greek">μία, τρεις, τέσσερις</span>. «и» = <span class="greek">και</span>, «без» = <span class="greek">παρά</span>.</p>
      <p>Половины пишутся одним словом: <span class="greek">μιάμιση, δυόμισι, τρεισήμισι, τεσσερισήμισι, πεντέμισι, εξίμισι, εφτάμισι, οχτώμισι, εννιάμισι, δεκάμισι, εντεκάμισι, δωδεκάμισι</span>.</p>
      <p><span class="greek">Τι ώρα είναι;</span> — который час? <span class="greek">στις πέντε</span> — в пять.</p>`,
  },
  {
    id: 'dates', group: 'Время', title: 'Даты', sub: 'πέντε Μαρτίου → 5.3', kind: 'input', inputmode: 'decimal', placeholder: '5.3',
    options: [DIR],
    units: () => DATE_UNITS,
    size: () => DATE_UNITS.length,
    record: partsRecord,
    freshScore: partsScore,
    gen() {
      const m = rnd(1, 12);
      const d = rnd(1, DAYS_IN_MONTH[m - 1]);
      const shown = `${d}.${pad2(m)}`;
      const partHit = s => g => { const p = parseDate(s); return !!p && (g === 'day' ? p.d === d : p.m === m); };
      return { key: shown, say: G.date(d, m), display: `${d} ${MONTHS_RU_GEN[m - 1]}`, answer: shown, check: s => checkDate(s, d, m), parts: { day: dayUnits(d), month: [`M${m}`] }, partHit };
    },
    ref: () => ({
      placeholder: '5.3', inputmode: 'decimal',
      convert(s) {
        const p = parseDate(s);
        if (!p) return s.trim() ? { error: 'Формат: день.месяц, например 5.3' } : null;
        if (p.m < 1 || p.m > 12 || p.d < 1 || p.d > (p.m === 2 ? 29 : DAYS_IN_MONTH[p.m - 1])) return { error: 'Такой даты нет' };
        return { rows: [{ label: `${p.d} ${MONTHS_RU_GEN[p.m - 1]}`, text: G.date(p.d, p.m) }] };
      },
    }),
    cheat: () => `<p>Число месяца — женский род (η ημέρα), месяц — в родительном падеже: <span class="greek">πέντε Μαρτίου, είκοσι μία Μαΐου</span>. Первое число — порядковое: <span class="greek">πρώτη Ιανουαρίου</span>.</p>
      <table>${G.MONTHS.map((mo, i) => `<tr><td>${G.MONTHS_RU[i]}</td><td class="greek">${mo}</td><td class="greek">${G.MONTHS_GEN[i]}</td></tr>`).join('')}</table>`,
  },
  {
    id: 'calendar', group: 'Время', title: 'Дни и месяцы', sub: 'слушай → выбери', kind: 'choice', listen: true,
    options: [{ key: 'what', label: 'Что', values: [['days', 'дни недели'], ['months', 'месяцы']] }],
    size: o => (o.what === 'months' ? 12 : 7),
    gen(o) {
      const isDays = o.what !== 'months';
      const gr = isDays ? G.DAYS : G.MONTHS, ru = isDays ? G.DAYS_RU : G.MONTHS_RU;
      const i = rnd(0, gr.length - 1);
      return {
        key: i,
        say: gr[i],
        choices: ru.map((r, j) => ({ label: r, ok: j === i, key: j, whom: `${r} — это ${gr[j]}` })),
        grid: isDays ? 'g7' : 'g12',
        answer: ru[i], greek: gr[i],
      };
    },
    ref: () => ({
      html: `<h3>Дни недели</h3><table class="ref">${G.DAYS.map((d, i) => `<tr ${sayAttr(d)}><td class="greek">${d}</td><td>${G.DAYS_RU[i]}</td></tr>`).join('')}</table>
        <h3>Месяцы</h3><table class="ref">${G.MONTHS.map((m, i) => `<tr ${sayAttr(m)}><td class="greek">${m}<br><small>${G.MONTHS_GEN[i]}</small></td><td>${G.MONTHS_RU[i]}</td></tr>`).join('')}</table>`,
    }),
    cheat: () => `<p>Δευτέρα — «второй», Τρίτη — «третий», Τετάρτη — «четвёртый», Πέμπτη — «пятый» день от воскресенья. <span class="greek">σήμερα</span> — сегодня, <span class="greek">αύριο</span> — завтра, <span class="greek">χθες</span> — вчера.</p>`,
  },
];

MODES.push(...FW_MODES);

const sayNorm = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ς/g, 'σ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
function editDist(a, b) {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = d[0];
    d[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const t = d[j];
      d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = t;
    }
  }
  return d[b.length];
}
function spokenMatch(heard, alts, fuzzy) {
  const want = alts.flat().filter(Boolean).map(sayNorm);
  for (const h of heard.map(sayNorm)) {
    if (want.includes(h)) return true;
    if (want.some(w => /^\d+$/.test(w.replace(/ /g, '')) && w.replace(/ /g, '') === h.replace(/ /g, ''))) return true;
    if (fuzzy && want.some(w => w.length >= 5 && editDist(h, w) <= Math.floor(w.length / 6))) return true;
    if (fuzzy && want.some(w => h.split(' ').includes(w))) return true;
  }
  return false;
}
const baseMode = id => MODES.find(m => m.id === id);
const fromBase = (id, extra = {}) => (o, key) => { const b = baseMode(id); return b.gen({ ...optsFor(b), ...extra, ...o }, key); };
const SPEAK_MODES = [
  {
    id: 'spNumbers', title: 'Скажи число', sub: 'видишь цифры → говоришь',
    options: [{ key: 'range', label: 'Диапазон', values: [['100', '0–100'], ['1000', '100–999'], ['1e4', '1 000–9 999'], ['1e6', 'до 1 млн']] }],
    keyed: true,
    gen(o, key) { const q = fromBase('numbers', { step: 1 })(o, key); return { ...q, alts: [q.say, String(q.key)] }; },
  },
  {
    id: 'spTime', title: 'Скажи время', sub: 'и τέταρτο, παρά, μισή',
    gen(o) { const q = fromBase('time', { style: 'spoken' })(o); return { ...q, alts: [q.say, digits(q.key)] }; },
  },
  {
    id: 'spDates', title: 'Скажи дату', sub: '5 марта → πέντε Μαρτίου',
    gen(o) { const q = fromBase('dates')(o); const [d, m] = q.key.split('.').map(Number); return { ...q, alts: [q.say, `${d} ${G.MONTHS_GEN[m - 1]}`] }; },
  },
  {
    id: 'spWords', title: 'Скажи слово', sub: 'смысл → греческое слово вслух', fuzzy: true,
    options: () => (baseMode('fwGreek').options || []).filter(op => op.key === 'lvl' || op.key === 'cat'),
    gen(o, key) { const q = fromBase('fwGreek', { ans: 'pick' })(o, key); return { ...q, alts: q.accept || [], say: q.sayAfter?.[0], display: null }; },
  },
];
if (canRecognize()) {
  for (const m of SPEAK_MODES) {
    if (typeof m.options === 'function') m.options = m.options();
    MODES.push({
      group: 'Говорение 🎤', kind: 'speak', options: [],
      cheat: () => '<p>Нажми 🎤 и скажи ответ по-гречески. Распознаёт сервис Google — нужен интернет. Если не понял — можно повторить, ошибкой это не считается.</p>',
      ...m,
    });
  }
}

const GOALS = {
  prices: [], phone: [],
  time: [{ dir: 'listen', style: 'spoken' }, { dir: 'read', style: 'spoken' }],
  dates: [{ dir: 'listen' }, { dir: 'read' }],
  calendar: [{ what: 'days' }, { what: 'months' }],
};
for (const m of MODES) if (!m.goals) m.goals = GOALS[m.id] || [{}];

for (const [sid, sc] of Object.entries(items)) {
  const time = sid.startsWith('time|'), date = sid.startsWith('dates|');
  if (!time && !date) continue;
  let moved = false;
  for (const [k, v] of Object.entries(sc)) {
    const t = time && k.match(/^(\d+):(\d\d)$/), d = date && k.match(/^(\d+)\.(\d\d)$/);
    if (!t && !d) continue;
    const parts = t ? Object.values(timeParts(+t[1], +t[2], sid.includes('|digital') ? 'digital' : 'spoken')).flat() : [...dayUnits(+d[1]), `M${+d[2]}`];
    for (const u of parts) sc[u] = Math.max(sc[u] || 0, v);
    delete sc[k];
    moved = true;
  }
  if (moved) save('gt.items', items);
}
const ONLY = { key: 'only', label: 'Очередь', values: [['all', 'все карточки'], ['new', 'только невыученные']] };
for (const m of MODES) {
  if (!examable(m)) continue;
  m.options = [...(m.options || []), ONLY];
  m.scopeOpts ||= [];
}

const WEIGHTS = {
  letters: 2, letterNames: 1, digraphs: 1, digraphSounds: 1, reading: 3,
  numbers: 20, time: 5, dates: 4, calendar: 1,
  fwMean: 15, fwGreek: 12, fwListen: 8, fwGap: 12, fwTraps: 3, tblFill: 4, tblPick: 4, tblWhat: 4, tblType: 6,
};

for (const m of MODES) {
  if (!m.scopeOpts || m.scopeOpts.length) continue;
  for (const k of Object.keys(items)) {
    if (!k.startsWith(`${m.id}|`)) continue;
    const dst = (items[m.id] ||= {});
    for (const [key, v] of Object.entries(items[k])) dst[key] = Math.max(dst[key] || 0, v);
    delete items[k];
  }
}
save('gt.items', items);

const days = load('gt.days', {});
const cheerState = Object.assign({ run: 0, since: 0, next: 0 }, load('gt.cheer', {}));
const MIN_GOAL = 10;
const dayKey = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const TIERS = [
  { key: 'fire', frac: 0.75, name: 'огонь', cls: '' },
  { key: 'blue', frac: 0.99, name: 'синий огонь', cls: 'blue' },
  { key: 'black', frac: 1, name: 'чёрный огонь', cls: 'black' },
];
const tier = key => TIERS.find(t => t.key === key) || TIERS[0];
const fireIcon = key => `<span class="fire ${tier(key).cls}">🔥</span>`;
function dayGoal(d = new Date(), key = 'fire') {
  const x = new Date(d);
  let sum = 0;
  for (let i = 0; i < 7; i++) { x.setDate(x.getDate() - 1); sum += days[dayKey(x)] || 0; }
  return Math.max(MIN_GOAL, Math.ceil((tier(key).frac * sum) / 7));
}
function bumpDay() {
  const k = dayKey();
  const goals = TIERS.map(t => [t.key, dayGoal(new Date(), t.key)]);
  days[k] = (days[k] || 0) + 1;
  save('gt.days', days);
  const hit = goals.filter(([, g]) => days[k] === g).map(([t]) => t);
  if (hit.length) setTimeout(progressChanged, 0);
  else { clearTimeout(bumpDay.t); bumpDay.t = setTimeout(pushWidget, 3000); }
  return hit.length ? hit[hit.length - 1] : false;
}
function streak(key = 'fire') {
  const d = new Date();
  if ((days[dayKey(d)] || 0) < dayGoal(d, key)) d.setDate(d.getDate() - 1);
  let n = 0;
  while ((days[dayKey(d)] || 0) >= dayGoal(d, key)) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
function ankiDone() {
  const today = dayKey();
  return ankiAccounts().filter(a => a.studiedAt && Date.now() - a.studiedAt < 7 * 864e5)
    .every(a => a.countsAt && dayKey(new Date(a.countsAt)) === today && a.counts && a.counts.new + a.counts.learn + a.counts.review === 0);
}
function publishStatus() {
  try {
    const all = JSON.parse(localStorage.getItem('study.status') || '{}');
    const anki = ankiAccounts().filter(a => a.counts).reduce((n, a) => n + a.counts.new + a.counts.learn + a.counts.review, 0);
    all[new URL('./', location.href).href] = { name: 'Ελληνικά', done: days[dayKey()] || 0, goal: dayGoal(), streak: streak(), anki: ankiAccounts().some(a => a.counts) ? anki : null, at: Date.now() };
    localStorage.setItem('study.status', JSON.stringify(all));
  } catch {}
}
function pushWidget() {
  publishStatus();
  if (!canWidget()) return;
  const k = dayKey(), done = days[k] || 0;
  const next = new Date(); next.setDate(next.getDate() + 1);
  widgetUpdate({
    day: k,
    pwa: (() => { const t = TIERS.find(t => done < dayGoal(new Date(), t.key)) || TIERS[TIERS.length - 1]; return { done, goal: dayGoal(new Date(), t.key), tier: t.key, base: dayGoal(), goalNext: dayGoal(next) }; })(),
    anki: ankiAccounts().map(a => ({ id: a.id, name: a.name, kind: a.kind, decks: a.decks || [], counts: a.counts || null, countsAt: a.countsAt || 0 })),
  });
}
function progressChanged() {
  pushWidget();
  if (!canNotify()) return;
  hookTaps();
  reschedule({ done: (days[dayKey()] || 0) >= dayGoal() && ankiDone() });
}
addEventListener('gt:progress', () => progressChanged());
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') progressChanged(); });
const plural = (n, a, b, c) => (n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? b : c);

function modeDone(m) {
  const parts = m.goals.map(g => {
    const o = { ...optsFor(m), ...g };
    const total = m.size ? m.size(o) : 0;
    return total ? Math.min(1, learnedCount(m, o) / total) : null;
  }).filter(v => v !== null);
  return parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : null;
}

const progHist = load('gt.progHist', {});
function forecastText(total) {
  const today = dayKey();
  progHist[today] = Math.max(progHist[today] || 0, total);
  for (const k of Object.keys(progHist)) if ((Date.now() - new Date(k)) / 864e5 > 40) delete progHist[k];
  save('gt.progHist', progHist);
  if (total >= 0.999) return '🎓 Всё пройдено!';
  const past = Object.keys(progHist).filter(k => k < today).sort();
  const d = new Date(); d.setDate(d.getDate() - 7);
  const base = past.find(k => k >= dayKey(d)) || past[past.length - 1];
  if (!base) return '🔮 Прогноз появится завтра — нужна история хотя бы за день';
  const days = Math.max(1, Math.round((new Date(today) - new Date(base)) / 864e5));
  const rate = (total - progHist[base]) / days;
  if (rate <= 0.00001) return '🔮 За последние дни прогресс не вырос — прогноз пока не посчитать';
  const left = Math.ceil((1 - total) / rate);
  const end = new Date(); end.setDate(end.getDate() + left);
  const span = left < 60 ? `${left} ${plural(left, 'день', 'дня', 'дней')}` : left < 730 ? `${Math.round(left / 30)} мес.` : `${(left / 365).toFixed(1)} г.`;
  return `🔮 При темпе ${days === 1 ? 'за последний день' : `за последние ${days} ${plural(days, 'день', 'дня', 'дней')}`} (+${(rate * 100).toFixed(1)}% в день) язык будет пройден примерно через ${span} — к ${end.toLocaleDateString('ru-RU')}`;
}

function overallPct() {
  let sum = 0, wsum = 0;
  for (const m of MODES) {
    const w = WEIGHTS[m.id] || 0, v = w ? modeDone(m) : null;
    if (v === null) continue;
    sum += w * v;
    wsum += w;
  }
  const total = wsum ? sum / wsum : 0;
  return `Пройдено ${total > 0 && total < 0.01 ? '<1' : Math.floor(total * 100)}% · ${TIERS.map(t => `${fireIcon(t.key)} ${streak(t.key)}`).join(' ')}`;
}

function overallHtml() {
  let sum = 0, wsum = 0;
  for (const m of MODES) {
    const w = WEIGHTS[m.id] || 0, v = w ? modeDone(m) : null;
    if (v === null) continue;
    sum += w * v;
    wsum += w;
  }
  const total = wsum ? sum / wsum : 0;
  const forecast = forecastText(total);
  const st = streak(), today = days[dayKey()] || 0;
  const fires = TIERS.map(t => { const n = streak(t.key), g = dayGoal(new Date(), t.key); return `<span class="tier" title="${t.name}: ${Math.round(t.frac * 100)}% от среднего">${fireIcon(t.key)} <b>${n}</b> <small>${today >= g ? '✓' : `${today}/${g}`}</small></span>`; }).join('');
  const pctS = `${total > 0 && total < 0.01 ? '<1' : Math.floor(total * 100)}%`;
  return `<a class="overall" href="#/stats">
    <div class="ovtop"><b>Язык пройден на ${pctS}</b><span>${st} ${plural(st, 'день', 'дня', 'дней')} подряд</span></div>
    <div class="tiers">${fires}</div>
    <div class="bar"><i style="width:${(total * 100).toFixed(1)}%"></i></div>
    <div class="ovday">Сегодня: ${today} из ${dayGoal()} правильных${today >= dayGoal() ? ' ✓ стрик продлён' : ''}</div>
    <div class="ovday">${forecast}</div>
    <div class="ovmore">📊 Вся статистика ›</div>
  </a>`;
}

function timeGloss(h, m, spoken) {
  const next = h === 12 ? 1 : h + 1;
  const hh = n => `<b>${n}</b>`;
  let parts, rule;
  if (!spoken) {
    parts = m === 0 ? [[G.num(h, 'f'), hh(h)], ['ακριβώς', 'ровно']] : [[G.num(h, 'f'), hh(h)], ['και', 'и'], [G.num(m), `${hh(m)} мин`]];
    rule = 'Табло и объявления: часы (0–23) + «και» + минуты. Просто читай как написано.';
  } else if (m === 0) {
    parts = [[G.num(h, 'f'), hh(h)], ['η ώρα', 'час (ровно)']];
    rule = `«${G.num(h, 'f')} η ώρα» — ровно ${h}:00.`;
  } else if (m === 30) {
    parts = [[G.timeSpoken(h, m), `${hh(h)} с половиной`]];
    rule = `Половина — одним словом: число + «-μισι» («μισή» — половина). ${h} с половиной = ${h}:30.`;
  } else if (m < 30) {
    parts = [[G.num(h, 'f'), hh(h)], ['και', 'и'], m === 15 ? ['τέταρτο', 'четверть'] : [G.num(m), `${hh(m)} мин`]];
    rule = `До получаса минуты ПРИБАВЛЯЮТ к текущему часу: ${h} и ${m === 15 ? 'четверть' : m} = ${h}:${pad2(m)}.`;
  } else {
    parts = [[G.num(next, 'f'), hh(next)], ['παρά', 'без'], m === 45 ? ['τέταρτο', 'четверти'] : [G.num(60 - m), `${hh(60 - m)} мин`]];
    rule = `После получаса называют СЛЕДУЮЩИЙ час и сколько до него осталось («παρά» = «без»): ${next} без ${m === 45 ? 'четверти' : 60 - m} = ${h}:${pad2(m)}. Как по-русски «без пяти пять».`;
  }
  return `<div class="tgloss"><div class="tparts">${parts.map(([g, r]) => `<span><b class="greek">${esc(g)}</b><small>${r}</small></span>`).join('')}</div><p class="fwnote">${rule}</p></div>`;
}

function numbersCheat() {
  const row = ns => ns.map(n => `<tr><td>${fmtInt(n)}</td><td class="greek">${G.num(n)}</td></tr>`).join('');
  return `<table>${row([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 30, 40, 50, 60, 70, 80, 90, 100, 101, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 2000, 1000000])}</table>
    <p>1, 3, 4 и сотни меняются по родам: <span class="greek">ένας άντρας, μία γυναίκα, ένα παιδί; τρεις/τέσσερις</span> для м. и ж. рода, <span class="greek">τρία/τέσσερα</span> для среднего. <span class="greek">χιλιάδες</span> — женский род: <span class="greek">τρεις χιλιάδες, διακόσιες χιλιάδες</span>.</p>
    <p>7, 8, 9 имеют книжные варианты: <span class="greek">επτά, οκτώ, εννέα</span>. Разговорные (<span class="greek">εφτά, οχτώ, εννιά</span>) услышишь чаще.</p>`;
}

function optsFor(mode) {
  const o = { ...(modeOpts[mode.id] || {}) };
  for (const op of mode.options || []) {
    if (op.multi) {
      const valid = new Set(op.values.map(v => v[0]).filter(v => v !== 'all'));
      if (valid.has(o[op.key])) { o[`${op.key}Sel`] = [o[op.key]]; o[op.key] = 'sel'; }
      o[`${op.key}Sel`] = (Array.isArray(o[`${op.key}Sel`]) ? o[`${op.key}Sel`] : []).filter(v => valid.has(v));
      if (o[op.key] !== 'sel' || !o[`${op.key}Sel`].length) o[op.key] = 'all';
    } else if (!op.values.some(v => v[0] === o[op.key])) o[op.key] = op.values[0][0];
  }
  for (const [k, v] of Object.entries(mode.defaults || {})) if (o[k] === undefined) o[k] = v;
  return o;
}

const scopeId = (mode, o) => [mode.id, ...(mode.options || []).filter(op => !mode.scopeOpts || mode.scopeOpts.includes(op.key)).map(op => o[op.key]), mode.scopeExtra ? mode.scopeExtra(o) : ''].filter(Boolean).join('|');

function learnedCount(mode, o) {
  const sc = items[scopeId(mode, o)] || {};
  const need = mode.need || 2;
  if (mode.units) return mode.units(o).filter(k => (sc[k] || 0) >= need).length;
  return Object.values(sc).filter(v => v >= need).length;
}

function progressText(mode, o) {
  const n = learnedCount(mode, o);
  const total = mode.size ? mode.size(o) : null;
  return total ? `выучено ${n} из ${total}` : `выучено ${n}`;
}

function recordItem(mode, o, q, ok, given, cheated) {
  if (q.key === undefined) return;
  const sc = (items[scopeId(mode, o)] ||= {});
  if (mode.record) mode.record(sc, q, given, ok, cheated);
  else sc[q.key] = ok ? (sc[q.key] || 0) + 1 : 0;
  save('gt.items', items);
}

function route() {
  const h = location.hash.replace(/^#\/?/, '').split('/');
  if ((h[0] === 'mode' || h[0] === 'ref') && MODES.some(m => m.id === h[1])) return { name: h[0], id: h[1] };
  if (h[0] === 'settings') return { name: 'settings', id: MODES.some(m => m.id === h[1]) ? h[1] : null };
  if (h[0] === 'hall') return { name: 'hall' };
  if (h[0] === 'cards') return { name: 'cards' };
  if (h[0] === 'stats') return { name: 'stats' };
  if (h[0] === 'anki') return { name: 'anki', parts: h.slice(1) };
  return { name: 'home' };
}

const view = $('#view');
const title = $('#title');
const backBtn = $('#back');

function render() {
  const r = route();
  stopSpeech();
  backBtn.hidden = r.name === 'home';
  activeMode = r.id || null;
  $('#ver').textContent = r.name === 'home' ? `v${VERSION.n} · ${VERSION.date}` : `v${VERSION.n}`;
  $('#settingsBtn').href = r.id ? `#/settings/${r.id}` : '#/settings';
  $('#settingsBtn').hidden = r.name === 'settings';
  title.classList.toggle('switch', r.name === 'home');
  document.onkeydown = null;
  if (r.name === 'mode') renderMode(MODES.find(m => m.id === r.id));
  else if (r.name === 'anki') renderAnkiRoute(r.parts);
  else if (r.name === 'ref') renderRef(MODES.find(m => m.id === r.id));
  else if (r.name === 'settings') renderSettings(r.id);
  else if (r.name === 'hall') renderHall();
  else if (r.name === 'cards') renderCards();
  else if (r.name === 'stats') renderStats();
  else renderHome();
  window.scrollTo(0, 0);
}

function pct(id) {
  const s = stats[id];
  if (!s || !s.total) return '';
  return ` · ${Math.round((100 * s.ok) / s.total)}%`;
}

function ankiAccounts() {
  try { return JSON.parse(localStorage.getItem('gt.anki.accounts')) || []; } catch { return []; }
}
function ensureBuiltin() {
  if (localStorage.getItem('gt.anki.builtinOff') || ankiAccounts().length) return;
  localStorage.setItem('gt.anki.accounts', JSON.stringify([{ id: 'builtin', kind: 'local', builtin: true, name: 'Греческий разговорник', created: Date.now() }]));
}
const u8b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
const b64u8 = b => Uint8Array.from(atob(b), c => c.charCodeAt(0));
async function builtinSnapshot() {
  const acc = ankiAccounts().find(a => a.id === 'builtin');
  if (!acc) return null;
  await window.__beforeNativeReload?.();
  const st = await import('./anki/store.js');
  const bytes = await st.getCol('builtin');
  return bytes ? { name: acc.name, savedAt: acc.savedAt || 0, col: u8b64(new Uint8Array(bytes)) } : null;
}
async function builtinRestore(inc) {
  if (!inc?.col) return '';
  const st = await import('./anki/store.js');
  const cur = st.account('builtin');
  const has = cur && (await st.getCol('builtin'));
  if (has && (cur.savedAt || 0) >= (inc.savedAt || 0)) return 'встроенная колода здесь новее — оставлена как есть';
  await st.putCol('builtin', b64u8(inc.col));
  const media = await st.listMedia('builtin');
  const list = st.accounts().filter(a => a.id !== 'builtin');
  st.saveAccounts([{ ...(cur || { id: 'builtin', kind: 'local', builtin: true, name: inc.name || 'Греческий разговорник', created: Date.now() }), savedAt: inc.savedAt || Date.now(), counts: null, mediaMissing: !media.length, moved: `из экспорта настроек ${new Date().toLocaleDateString('ru-RU')}` }, ...list]);
  localStorage.removeItem('gt.anki.builtinOff');
  return 'встроенная колода загружена с прогрессом';
}

const ankiCnt = a => a.counts ? `<i><span class="new">${a.counts.new}</span> · <span class="lrn">${a.counts.learn}</span> · <span class="rev">${a.counts.review}</span></i>` : '<i>&nbsp;</i>';
const ankiKind = a => (a.kind === 'ankidroid' ? 'AnkiDroid' : a.builtin ? 'Встроенная колода' : a.kind === 'local' ? 'Из файла' : a.user || '');
function homeAnkiHtml() {
  const accs = ankiAccounts();
  return `<section id="homeAnki"><h2>Anki <a class="h2add" href="#/anki/new" aria-label="Подключить колоду">＋</a></h2><div class="tiles">
    ${accs.map(a => `<a class="tile" href="#/anki/${a.id}"><b>🗂 ${esc(a.name)}</b><span>${esc(ankiKind(a))}</span>${ankiCnt(a)}</a>`).join('')}
    ${accs.length ? '' : `<a class="tile add" href="#/anki/new"><b>＋ Подключить</b><span>Встроенная колода «Греческий разговорник» или колода из AnkiDroid</span><i>&nbsp;</i></a>`}
  </div></section>`;
}

let ankiMod = null;
async function renderAnkiRoute(parts) {
  const here = location.hash;
  view.innerHTML = '<p class="hint center">Загрузка…</p>';
  try {
    ankiMod ||= await import('./anki/ui.js');
  } catch (e) {
    view.innerHTML = `<p class="warn">Не удалось загрузить модуль Anki: ${esc(e.message)}</p>`;
    return;
  }
  if (location.hash !== here) return;
  ankiMod.render(parts, {
    view,
    title: t => { title.textContent = t; },
    settings: href => { const b = $('#settingsBtn'); b.hidden = !href; if (href) b.href = href; },
  });
}

const hubUrl = () => `${localStorage.getItem('study.hub') || new URL('../study-app/', location.href).href}?home`;
title.addEventListener('click', () => { if (title.classList.contains('switch')) { publishStatus(); location.href = hubUrl(); } });

const FEEDBACK = 'https://github.com/arseniiyamnii/greek-trainer/issues/new';
function feedbackUrl(kind, appVer) {
  const body = `\n\n---\nСайт v${VERSION.n}${appVer ? ` · приложение ${appVer}` : ''} · ${navigator.userAgent}`;
  return `${FEEDBACK}?labels=${kind === 'bug' ? 'bug' : 'enhancement'}&title=${encodeURIComponent(kind === 'bug' ? 'Ошибка: ' : 'Идея: ')}&body=${encodeURIComponent(body)}`;
}
function appSectionHtml() {
  return `<h2>Приложение</h2>
      ${canPortrait() ? `<label class="row"><input type="checkbox" id="portrait" ${settings.portrait ? 'checked' : ''}> Только вертикальный экран</label>
      <p class="hint">Экран не поворачивается, даже если на телефоне включён автоповорот.</p>` : ''}
      ${isApp() ? `<p class="hint" id="appVer">Версия приложения: …</p>
      <button class="wide ghost2" id="updCheck">🔄 Проверить обновление приложения</button>
      <p class="hint" id="updMsg">Приложение само проверяет GitHub раз в несколько часов и показывает кнопку «Обновить» на главном экране. Сайт внутри приложения обновляется сам, без установки.</p>` : ''}
      <a class="wide btnlink2" href="help.html">📖 Как всё устроено (справка)</a>
      <button class="wide ghost2" id="tourAgain">👋 Показать знакомство заново</button>
      <h2>Обратная связь</h2>
      <a class="wide btnlink2" id="fbBug" href="${feedbackUrl('bug')}" target="_blank" rel="noopener">🐞 Сообщить об ошибке</a>
      <a class="wide btnlink2" id="fbIdea" href="${feedbackUrl('idea')}" target="_blank" rel="noopener">💡 Предложить идею</a>
      <p class="hint">Откроется страница GitHub с готовой формой: нужен бесплатный аккаунт GitHub. Версия и устройство подставятся сами — опиши, что случилось или чего хочется.</p>`;
}
function bindAppSection($) {
  $('#portrait')?.addEventListener('change', e => { settings.portrait = e.target.checked; save('gt.settings', settings); setPortrait(e.target.checked); });
  $('#tourAgain').onclick = () => { localStorage.removeItem('gt.tour'); location.hash = '#/'; setTimeout(() => showTour(true), 50); };
  appVersion().then(v => {
    if (!v) return;
    const el = $('#appVer'); if (el) el.textContent = `Версия приложения: ${v}`;
    for (const [id, k] of [['#fbBug', 'bug'], ['#fbIdea', 'idea']]) { const a = $(id); if (a) a.href = feedbackUrl(k, v); }
  });
  $('#updCheck')?.addEventListener('click', async () => {
    const m = $('#updMsg');
    m.textContent = 'Проверяю…';
    try {
      const u = await checkUpdate(true);
      if (!u) { m.textContent = 'Установлена последняя версия.'; return; }
      m.innerHTML = '';
      m.append(updateBox(u));
    } catch (e) { m.textContent = 'Не удалось проверить: ' + e.message; }
  });
}
function updateBox(u) {
  const box = document.createElement('div');
  box.className = 'card upd';
  box.innerHTML = `<b>Доступна новая версия приложения: ${esc(u.tag.replace(/^v/, ''))}</b> <small class="hint">сейчас ${esc(u.cur)}</small>
    ${u.notes ? `<p class="hint">${esc(u.notes).replace(/\n/g, '<br>')}</p>` : ''}
    ${canSelfInstall() ? '<button class="wide" data-upd>⬇️ Скачать и установить</button>' : `<a class="wide btnlink" href="${esc(u.page)}" target="_blank" rel="noopener">Открыть страницу загрузки</a>`}
    <p class="hint" data-updmsg></p>`;
  const btn = box.querySelector('[data-upd]'), msg = box.querySelector('[data-updmsg]');
  if (btn) btn.onclick = async () => {
    btn.disabled = true;
    msg.textContent = 'Скачиваю…';
    try {
      const r = await installUpdate(u.url, p => { msg.textContent = p >= 0 ? `Скачиваю… ${p}%` : 'Скачиваю…'; });
      if (r?.needPermission) { msg.textContent = 'Разреши «Учёбе» устанавливать приложения (переключатель на открывшемся экране), вернись и нажми ещё раз.'; btn.disabled = false; return; }
      msg.textContent = 'Скачано. Подтверди установку в окне Android — прогресс сохранится.';
    } catch (e) { msg.textContent = 'Ошибка: ' + e.message; }
    btn.disabled = false;
  };
  return box;
}
function updateBanner() {
  if (!isApp()) return;
  checkUpdate().then(u => {
    const el = view.querySelector('#updBanner');
    if (!u || !el || route().name !== 'home') return;
    el.replaceChildren(updateBox(u));
  }).catch(() => {});
}

const TOUR = [
  ['👋', 'Καλώς ήρθες!', 'Это тренажёр греческого для начинающих: короткие упражнения, по нескольку минут в день. Покажу главное за полминуты.'],
  ['🧩', 'Упражнения', 'Плитки на главном экране — по разделам: служебные слова, алфавит, числа, время. Не читаешь по-гречески — начни с «Алфавит → Буквы», читаешь — с «Служебные слова → Что значит».'],
  ['🔁', 'Круг и «выучено»', 'Слова крутятся небольшим кругом. Два правильных ответа подряд — слово выучено, приходит новое. «Не знаю» показывает ответ, но слово вернётся чаще. 📝 Экзамен проверяет всю группу разом.'],
  ['🔥', 'Стрик', 'Каждый день есть норма правильных ответов — от твоего среднего за неделю. Выполнил — огонёк горит. Есть ещё синий и чёрный огоньки для тех, кто держит темп полностью.'],
  ['🗂', 'Карточки Anki', 'Блок Anki — фразы с интервальным повторением: карточка возвращается, когда начинаешь её забывать. Встроенный «Греческий разговорник» уже готов; можно подключить и свой AnkiDroid.'],
  ['⚙', 'Настройки и справка', 'Голос, скорость, звуки, напоминания, экспорт прогресса — в ⚙. Там же подробная справка, это знакомство и кнопки «Сообщить об ошибке» и «Предложить идею».'],
];
function showTour(force) {
  if (document.querySelector('.tour')) return;
  if (!force && localStorage.getItem('gt.tour')) return;
  let i = 0;
  const box = document.createElement('div');
  box.className = 'tour';
  const done = () => { localStorage.setItem('gt.tour', String(Date.now())); box.remove(); };
  const draw = () => {
    const [icon, head, text] = TOUR[i];
    const last = i === TOUR.length - 1;
    box.innerHTML = `<div class="tourcard"><div class="touricon">${icon}</div><h3>${head}</h3><p>${text}</p>
      <div class="tourdots">${TOUR.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>
      <div class="tourbtns">${i ? '<button class="wide ghost2" data-t="prev">Назад</button>' : '<button class="wide ghost2" data-t="skip">Пропустить</button>'}<button class="wide" data-t="${last ? 'end' : 'next'}">${last ? 'Начать' : 'Дальше'}</button></div>
      ${last ? '<a href="help.html" data-t="help">📖 Открыть подробную справку</a>' : ''}</div>`;
  };
  box.addEventListener('click', e => {
    const t = e.target.closest('[data-t]')?.dataset.t;
    if (t === 'next') { i++; draw(); }
    else if (t === 'prev') { i--; draw(); }
    else if (t === 'skip' || t === 'end' || t === 'help') done();
  });
  draw();
  document.body.append(box);
}

function renderHome() {
  title.textContent = 'Ελληνικά';
  const groups = [...new Set(MODES.map(m => m.group))];
  const warn = voices.length || !('speechSynthesis' in window) ? '' : `<a class="warn" href="#/settings">Греческий голос пока не найден — открой настройки</a>`;
  if (ankiAccounts().some(a => a.kind === 'ankidroid')) {
    import('./anki/ui.js').then(m => m.refreshDroidCounts()).then(ch => {
      const sec = view.querySelector('#homeAnki');
      if (ch && sec && route().name === 'home') { sec.outerHTML = homeAnkiHtml(); pushWidget(); }
    }).catch(() => {});
  }
  updateBanner();
  view.innerHTML = warn + '<div id="updBanner"></div>' + overallHtml() + homeAnkiHtml() + groups.map(g => `
    <section><h2>${g}</h2><div class="tiles">
      ${MODES.filter(m => m.group === g).map(m => `
        <a class="tile" href="#/mode/${m.id}"><b>${m.title}</b><span>${m.sub}</span><i>${progressText(m, optsFor(m))}${pct(m.id)}</i></a>`).join('')}
    </div></section>`).join('') + `<p class="hint center">«Выучено» — ответил правильно два раза подряд. В «Числах» — каждая цифра в каждом разряде три раза подряд.<br>«Язык пройден» — взвешенно: служебные слова ≈ 60%, числа 20%, время и даты 10%, алфавит 8%. Всё на полном уровне: числа до 10 млн на слух и при чтении, служебные слова уровня «всё». Стрик 🔥 продлевается, если за день дал не меньше 75% от среднего числа правильных ответов за прошлые 7 дней (минимум ${MIN_GOAL}). Синий огонь — от 99% среднего, чёрный — от 100%: их норма почти не снижается.</p>`;
}

let session = null;
let parked = null;

function renderMode(mode) {
  title.textContent = mode.title;
  touchActivity();
  const restored = parked && parked.mode === mode && parked.q && !parked.done ? parked : null;
  parked = null;
  session = restored || { mode, opts: optsFor(mode), ok: 0, total: 0, count: 0, ring: newRing(), ringSize: RING_SIZE, wrongRun: 0, rightRun: 0, slot: 0, seen: {}, q: null, done: false, answered: false };
  const foldable = (mode.options || []).length || mode.extra;
  const folded = !!load('gt.optsFold', {})[mode.id];
  view.innerHTML = `
    ${foldable ? `<button class="optsToggle ${folded ? 'folded' : ''}" id="optsToggle" aria-expanded="${!folded}"><span>⚙️ Темы и настройки</span><small id="optsSum"></small><b>${folded ? '▸' : '▾'}</b></button>` : ''}
    <div class="opts" ${folded ? 'hidden' : ''}>${(mode.options || []).map(op => `
      <div class="seg" data-key="${op.key}" ${op.multi ? 'data-multi="1"' : ''}>${op.values.map(([v, l]) => `<button data-v="${v}">${l}</button>`).join('')}</div>`).join('')}
      <div id="extra"></div>
    </div>
    <div class="score"><span id="rep"></span><span id="progress"></span><a class="reflink" href="#/ref/${mode.id}">📖 Словарь</a></div>
    ${examable(mode) ? `<div class="exambar"><button class="exbtn" data-act="exam">📝 Экзамен по группе</button></div>` : ''}
    <div class="card" id="card"></div>
    <div id="answer"></div>
    <div id="feedback"></div>
    ${mode.cheat ? `<details class="cheat" id="cheat"><summary>Шпаргалка <small>· с ней ответ не засчитывается</small></summary><div>${mode.cheat(session.opts)}</div></details>` : ''}`;
  view.querySelectorAll('.seg').forEach(seg => {
    seg.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      const k = seg.dataset.key, o = session.opts, v = b.dataset.v;
      if (seg.dataset.multi) {
        const sel = new Set(o[`${k}Sel`] || []);
        if (v === 'all') o[k] = o[k] === 'all' && sel.size ? 'sel' : 'all';
        else {
          if (o[k] === 'all') sel.clear();
          sel.has(v) ? sel.delete(v) : sel.add(v);
          if (sel.size) { o[`${k}Sel`] = [...sel]; o[k] = 'sel'; }
          else o[k] = 'all';
        }
      } else o[k] = v;
      modeOpts[mode.id] = session.opts;
      save('gt.opts', modeOpts);
      session.ring = newRing();
      session.seen = {};
      stopExam();
      syncSegs();
      renderExtra();
      const cd = $('#cheat > div');
      if (cd) cd.innerHTML = mode.cheat(session.opts);
      nextQuestion();
    });
  });
  $('#optsToggle')?.addEventListener('click', () => {
    const f = load('gt.optsFold', {});
    const now = !f[mode.id];
    if (now) f[mode.id] = true; else delete f[mode.id];
    save('gt.optsFold', f);
    const t = $('#optsToggle');
    t.classList.toggle('folded', now);
    t.setAttribute('aria-expanded', String(!now));
    $('b', t).textContent = now ? '▸' : '▾';
    $('.opts', view).hidden = now;
  });
  renderExtra();
  $('#cheat')?.addEventListener('toggle', e => { if (e.target.open && !session.done) { session.cheated = true; updateScore(); } });
  syncSegs();
  if (restored) renderQuestion();
  else nextQuestion();
}

function renderExtra() {
  const box = $('#extra');
  const { mode, opts } = session;
  if (!box || !mode.extra) return;
  box.innerHTML = mode.extra(opts);
  const apply = force => {
    if (force !== true && !mode.readExtra(opts)) return;
    modeOpts[mode.id] = opts;
    save('gt.opts', modeOpts);
    session.ring = newRing();
    session.seen = {};
    renderExtra();
    nextQuestion();
  };
  if (mode.bindExtra) mode.bindExtra(box, opts, () => apply(true));
  const f = $('#rangeForm');
  if (!f) return;
  f.addEventListener('submit', e => { e.preventDefault(); apply(); document.activeElement?.blur(); });
  f.querySelectorAll('input').forEach(i => i.addEventListener('change', apply));
}

function syncSegs() {
  view.querySelectorAll('.seg').forEach(seg => {
    const k = seg.dataset.key, o = session.opts;
    seg.querySelectorAll('button').forEach(b => b.classList.toggle('on', seg.dataset.multi
      ? (o[k] === 'all' ? b.dataset.v === 'all' : b.dataset.v !== 'all' && (o[`${k}Sel`] || []).includes(b.dataset.v))
      : o[k] === b.dataset.v));
  });
  const sum = $('#optsSum');
  if (sum) sum.textContent = [...view.querySelectorAll('.seg')].map(seg => [...seg.querySelectorAll('button.on')].map(b => b.textContent.trim()).join(', ')).filter(Boolean).join(' · ');
}

function markAlsoWrong(key, label) {
  const s = session;
  if (s.mode.units && !s.mode.units(s.opts).includes(key)) return;
  if (s.exam) {
    const at = s.exam.queue.indexOf(key, s.exam.i);
    if (at >= 0) {
      s.exam.queue.splice(at, 1);
      s.exam.bad++;
      s.exam.wrong.push(label || String(key));
      const st = (stats[s.mode.id] ||= { ok: 0, total: 0 });
      st.total++;
      save('gt.stats', stats);
    }
  }
  const sc = (items[scopeId(s.mode, s.opts)] ||= {});
  sc[key] = 0;
  save('gt.items', items);
  if (!s.exam && s.mode.keyed && !s.ring.some(x => x && x.key === key)) {
    const free = s.ring.findIndex((x, i) => !x && i !== s.slot && i < ringSize(s));
    if (free >= 0) {
      try { s.ring[free] = { key, q: s.mode.gen(s.opts, key), hits: 0 }; } catch {}
    }
  }
  updateScore();
}

function examable(mode) {
  return !!(mode.keyed && mode.units && !mode.record);
}

function examOrder(units, group) {
  const a = [...units];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  const out = [];
  while (a.length) {
    const prev = out.length ? group(out[out.length - 1]) : undefined;
    let i = a.findIndex(k => group(k) !== prev);
    if (i < 0) i = 0;
    out.push(a.splice(i, 1)[0]);
  }
  return out;
}

function startExam() {
  const s = session;
  const units = s.mode.units(s.opts);
  if (!units.length) return;
  if (!confirm(`Экзамен: ${units.length} ${plural(units.length, 'карточка', 'карточки', 'карточек')} подряд в случайном порядке, без повторов и подсказок.\nВерные ответы станут «выученными», ошибки — «невыученными». Начать?`)) return;
  s.exam = { queue: examOrder(units, s.mode.unitGroup || (k => String(k).split(/[:.]/)[0])), i: 0, ok: 0, bad: 0, wrong: [] };
  s.ring = newRing();
  nextQuestion();
}

function stopExam() {
  const s = session;
  s.exam = null;
}

function renderAllLearned() {
  const s = session;
  s.done = true;
  $('#rep').innerHTML = '';
  $('#answer').innerHTML = '';
  $('#feedback').innerHTML = '';
  $('#card').innerHTML = `<div class="exres">
    <div class="cicon">🎓</div>
    <h3>Все карточки группы выучены!</h3>
    <p>Невыученных не осталось. Переключи очередь на «все карточки» или проверь себя экзаменом.</p>
    <button class="wide" data-act="exam">📝 Экзамен</button>
    <button class="wide ghost2" data-act="onlyAll">Очередь: все карточки</button>
  </div>`;
  if (cfg().cheerSound) bigFanfare();
}

function setOnly(v) {
  const s = session;
  s.opts.only = v;
  modeOpts[s.mode.id] = s.opts;
  save('gt.opts', modeOpts);
  s.ring = newRing();
  s.seen = {};
  syncSegs();
  nextQuestion();
}

function renderExamResult() {
  const s = session, e = s.exam;
  const total = e.ok + e.bad, pc = total ? Math.round((100 * e.ok) / total) : 0;
  stopExam();
  $('#rep').innerHTML = '';
  $('#answer').innerHTML = '';
  $('#feedback').innerHTML = '';
  $('#card').innerHTML = `<div class="exres">
    <div class="cicon">${pc >= 90 ? '🏆' : pc >= 70 ? '🎉' : pc >= 50 ? '💪' : '🌱'}</div>
    <h3>Экзамен завершён</h3>
    <div class="exscore">${pc}%</div>
    <p>✓ ${e.ok} правильно · ✗ ${e.bad} ${plural(e.bad, 'ошибка', 'ошибки', 'ошибок')}</p>
    ${e.wrong.length ? `<details class="exwrong"><summary>Ошибки (${e.wrong.length})</summary>${e.wrong.map(w => `<div>${esc(w)}</div>`).join('')}</details>` : '<p>Без единой ошибки!</p>'}
    ${e.bad ? '<button class="wide" data-act="learnWrong">📚 Учить невыученные</button>' : ''}
    <button class="wide ${e.bad ? 'ghost2' : ''}" data-act="examAgain">📝 Ещё раз</button>
    <button class="wide ghost2" data-act="next">Продолжить обычный режим</button>
  </div>`;
  updateScore();
  if (cfg().cheerSound) (pc >= 70 ? bigFanfare : soft)();
  if (e.reached) setTimeout(() => celebrate(false, e.reached), 1500);
}

function updateScore() {
  const s = session;
  const bar = $('.exambar');
  if (bar && bar.dataset.on !== String(!!s.exam)) {
    bar.dataset.on = String(!!s.exam);
    bar.innerHTML = s.exam ? `<button class="exbtn stop" data-act="examStop">✕ Прервать экзамен</button>` : `<button class="exbtn" data-act="exam">📝 Экзамен по группе</button>`;
  }
  if (s.exam) {
    $('#rep').innerHTML = `<span class="exstat">📝 ${Math.min(s.exam.i, s.exam.queue.length)}/${s.exam.queue.length} · ✓ ${s.exam.ok} ✗ ${s.exam.bad}</span>`;
    $('#progress').textContent = progressText(s.mode, s.opts);
    return;
  }
  $('#rep').innerHTML = [s.q?.repeat ? '↻ повтор' : '', ringSize(s) < RING_SIZE ? `<span class="ringsz" title="Круг повторения сужен: ошибки возвращаются чаще">⭕ ${ringSize(s)}</span>` : '', s.cheated && !s.done ? '<span class="peek">👀 подсмотрено</span>' : ''].filter(Boolean).join(' ');
  $('#progress').textContent = `${progressText(s.mode, s.opts)}${s.total ? ` · ✓ ${s.ok}/${s.total}` : ''}`;
}

function isListen() {
  const { mode, opts } = session;
  if (mode.kind === 'input') return opts.dir === 'listen';
  return !!mode.listen;
}

let autoTimer = null;
let autoToken = 0;
function scheduleAutoNext() {
  clearTimeout(autoTimer);
  const s = session;
  const token = ++autoToken;
  const started = Date.now();
  const minMs = cfg().autoNextDelay * 1000;
  const go = () => { if (token === autoToken && session === s && s.done) nextQuestion(); };
  if (cfg().waitSpeech) {
    speechDone.then(() => {
      if (token !== autoToken) return;
      autoTimer = setTimeout(go, Math.max(0, minMs - (Date.now() - started)));
    });
  } else {
    autoTimer = setTimeout(go, minMs);
  }
}

function celebrate(force, key = 'fire') {
  if (!cfg().cheer && !force) return;
  const st = streak(key), t = tier(key);
  const c = pickCelebrate('celebrate');
  celebrateCard(c && key !== 'fire' ? { ...c, cls: t.cls, icon: key === 'blue' ? '💙' : '🖤', title: `${t.name[0].toUpperCase()}${t.name.slice(1)}! ${c.title}` } : c, { num: st, numLabel: `${plural(st, 'день', 'дня', 'дней')} подряд${key === 'fire' ? '' : ` · ${t.name}`}`, small: `Сегодня ${days[dayKey()] || 0} правильных`, cfg: cfg(), sound: cfg().cheerSound || force });
}

const RING_SIZE = 5;
const RING_MIN = 3;
const RING_HITS = 3;
const newRing = () => Array(RING_SIZE).fill(null);
const ringSize = s => Math.max(RING_MIN, Math.min(RING_SIZE, s.ringSize || RING_SIZE));

const ringText = (n, one, many) => (n ? `после ${n} ${n % 10 === 1 && n % 100 !== 11 ? one : many} подряд` : 'никогда');

function resizeRing(s, size) {
  const kept = s.ring.map((r, i) => [r, i]).filter(([r]) => r).sort((a, b) => a[0].hits - b[0].hits || a[1] - b[1]).slice(0, size);
  const ring = newRing();
  const nextSlot = s.count % size;
  kept.forEach(([r], i) => { ring[(nextSlot + 1 + i) % size] = r; });
  s.ring = ring;
  s.ringSize = size;
}

function balanceRing(s, ok) {
  if (s.exam) return;
  const c = cfg();
  if (ok) {
    s.wrongRun = 0;
    s.rightRun = (s.rightRun || 0) + 1;
    if (c.ringGrow > 0 && s.rightRun >= c.ringGrow && ringSize(s) < RING_SIZE) { s.rightRun = 0; resizeRing(s, ringSize(s) + 1); }
  } else {
    s.rightRun = 0;
    s.wrongRun = (s.wrongRun || 0) + 1;
    if (c.ringShrink > 0 && s.wrongRun >= c.ringShrink && ringSize(s) > RING_MIN) { s.wrongRun = 0; resizeRing(s, ringSize(s) - 1); }
  }
}

function pickFresh(s) {
  const busy = new Set(s.ring.filter(Boolean).map(r => r.key));
  const streaks = items[scopeId(s.mode, s.opts)] || {};
  const prev = s.q?.key;
  let best = null, bestScore = Infinity;
  for (let i = 0; i < 40; i++) {
    const q = s.mode.gen(s.opts);
    const base = s.mode.freshScore ? s.mode.freshScore(q, streaks) : Math.min(streaks[q.key] || 0, 5);
    const score = (q.key === prev ? 1000 : 0) + (busy.has(q.key) ? 500 : 0) + (s.seen[q.key] || 0) * 10 + base + Math.random();
    if (score < bestScore) { best = q; bestScore = score; }
  }
  return best;
}

function nextQuestion() {
  clearTimeout(autoTimer);
  autoToken++;
  const s = session;
  s.count++;
  s.done = false;
  s.answered = false;
  s.cheated = false;
  const ch = $('#cheat');
  if (ch) ch.open = false;
  s.slot = (s.count - 1) % ringSize(s);
  const r = s.exam ? null : s.ring[s.slot];
  if (s.exam) {
    if (s.exam.i >= s.exam.queue.length) return renderExamResult();
    s.q = s.mode.gen(s.opts, s.exam.queue[s.exam.i++]);
    s.q.repeat = null;
  } else if (r) {
    let nq = null;
    if (cfg().varyRepeat && s.mode.keyed) {
      for (let i = 0; i < 6 && (!nq || nq.prompt === r.q.prompt); i++) nq = s.mode.gen(s.opts, r.key);
    }
    if (nq) r.q = nq;
    else if (r.q.choices) r.q.choices = shuffle(r.q.choices);
    s.q = r.q;
    s.q.repeat = r;
  } else if (s.opts.only === 'new') {
    const sc = items[scopeId(s.mode, s.opts)] || {}, need = s.mode.need || 2;
    const busy = new Set(s.ring.filter(Boolean).map(x => x.key));
    const cand = s.mode.units(s.opts).filter(k => (sc[k] || 0) < need && !busy.has(k) && k !== s.q?.key);
    if (cand.length) {
      const k = cand.map(k => [(s.seen[k] || 0) + Math.random(), k]).sort((a, b) => a[0] - b[0])[0][1];
      s.q = s.mode.gen(s.opts, k);
      s.q.repeat = null;
    } else {
      const ri = s.ring.findIndex(Boolean);
      const lastLeft = s.q && (sc[s.q.key] || 0) < need && !busy.has(s.q.key);
      if (ri >= 0) { s.slot = ri; s.q = s.ring[ri].q; s.q.repeat = s.ring[ri]; }
      else if (lastLeft) { s.q = s.mode.gen(s.opts, s.q.key); s.q.repeat = null; }
      else return renderAllLearned();
    }
  } else {
    s.q = pickFresh(s);
    s.q.repeat = null;
  }
  s.q.accentWarn = false;
  s.picked = null;
  s.seen[s.q.key] = (s.seen[s.q.key] || 0) + 1;
  renderQuestion();
}

function playButtons() {
  return `<div class="play"><button data-act="play">🔊 Ещё раз</button><button data-act="slow">🐢 Медленно</button></div>`;
}

function renderQuestion() {
  const { mode, q } = session;
  const listen = isListen();
  const card = $('#card'), ans = $('#answer');
  $('#feedback').innerHTML = '';
  const cd = $('#cheat > div');
  if (cd && mode.cheat) cd.innerHTML = mode.cheat(session.opts, q);
  updateScore();

  if (mode.kind === 'speak') {
    card.innerHTML = `${q.display ? `<span class="mid">${esc(q.display)}</span>` : q.prompt}<p class="hint">Скажи по-гречески</p>`;
    ans.innerHTML = `<button class="wide mic" data-act="mic">🎤 Сказать</button><p class="hint center" id="micState"></p><button class="wide ghost2 idk" data-act="idk">🤷 Не знаю</button>`;
    if (cfg().autoplay) setTimeout(() => { if (session?.q === q && !session.answered) listenAnswer(); }, 200);
    return;
  }
  if (mode.kind === 'type') {
    card.innerHTML = q.prompt;
    ans.innerHTML = `<form class="inp typf"><input id="inp" lang="el" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="формы по порядку через пробел · пусто = не знаю"><button>Проверить</button></form><p class="err" id="kbd" hidden>Включи греческую раскладку клавиатуры (Ελληνικά)</p>`;
    const f = $('form', ans), inp = $('#inp');
    f.addEventListener('submit', e => {
      e.preventDefault();
      const v = inp.value.trim();
      if (v && /[a-zа-яё]/i.test(v) && !/[α-ωά-ώ]/i.test(v)) { $('#kbd').hidden = false; return; }
      if (!v) grade(false, null);
      else { const ok = q.grade(v); grade(ok, ok ? '' : v); }
    });
    inp.focus();
    return;
  }
  if (mode.kind === 'input' && session.opts.dir === 'write' && q.words) {
    card.innerHTML = `<span class="mid">${esc(q.display)}</span><p class="hint">Напиши по-гречески словами</p>`;
    ans.innerHTML = greekInput('словами, например είκοσι τρία');
    bindGreekInput(v => { const m = typedMatch(v, q.words, numNorm, numExact); q.accentWarn = m.ok && !m.acc; grade(m.ok, m.ok ? '' : v); });
    return;
  }
  if (mode.kind === 'choice' && session.opts.ans === 'type' && q.accept) {
    card.innerHTML = listen ? `<div class="listen">🎧</div>${playButtons()}` : q.prompt + (q.say ? playButtons() : '');
    ans.innerHTML = greekInput(listen ? 'напиши услышанное слово' : 'напиши по-гречески');
    bindGreekInput(v => { const m = typedMatch(v, q.accept); q.accentWarn = m.ok && !m.acc; grade(m.ok, m.ok ? '' : v); });
    if (cfg().autoplay && q.say) setTimeout(() => { if (session?.q === q && !session.answered) speak(voiced(q, q.say)); }, 250);
    return;
  }
  const read = mode.kind === 'input' && session.opts.dir === 'read';
  if (mode.kind === 'input' && (listen || read)) {
    card.innerHTML = listen
      ? `<div class="listen">🎧</div><p class="hint">Послушай и запиши цифрами</p>${playButtons()}`
      : `<div class="mid greek readq">${esc(q.say)}</div><p class="hint">Прочитай и запиши цифрами</p>`;
    ans.innerHTML = `<form class="inp"><input id="inp" inputmode="${mode.inputmode}" autocomplete="off" placeholder="${mode.placeholder} · пусто = не знаю"><button>Проверить</button></form>`;
    const f = $('form', ans), inp = $('#inp');
    f.addEventListener('submit', e => { e.preventDefault(); const v = inp.value.trim(); grade(!!v && q.check(v), v || null); });
    inp.focus();
  } else if (mode.kind === 'input' || mode.kind === 'card') {
    const shown = mode.kind === 'input' ? `<span class="mid">${esc(q.display)}</span>` : q.prompt;
    card.innerHTML = `${shown}<p class="hint">${q.hint || 'Скажи вслух по-гречески'}</p>`;
    ans.innerHTML = `<button class="wide" data-act="reveal">Показать ответ</button>`;
  } else {
    card.innerHTML = listen ? `<div class="listen">🎧</div>${playButtons()}` : q.prompt + (q.say ? playButtons() : '');
    ans.innerHTML = `<div class="choices ${q.grid || ''} ${q.multi ? 'multi' : ''}">${q.choices.map((c, i) => `<button data-choice="${i}" class="${c.greek ? 'greek' : ''}">${esc(c.label)}</button>`).join('')}</div>${q.multi ? '<button class="wide" data-act="checkMulti">Проверить</button>' : ''}<button class="wide ghost2 idk" data-act="idk">🤷 Не знаю</button>`;
  }
  if ((listen || (mode.kind === 'choice' && q.say)) && cfg().autoplay) setTimeout(() => { if (session?.q === q && !session.answered) speak(voiced(q, q.say)); }, 250);
}

let listening = false;
async function listenAnswer() {
  const s = session, q = s?.q;
  if (!q || s.done || listening) return;
  const st = $('#micState'), btn = $('[data-act=mic]');
  const say = t => { if (st) st.textContent = t; };
  listening = true;
  btn?.classList.add('on');
  say('Слушаю…');
  const off = onListen(e => { if (e.state === 'speech') say('Слышу…'); else if (e.state === 'end') say('Распознаю…'); });
  try {
    stopSpeech();
    const heard = await recognize('el-GR');
    if (session !== s || s.q !== q || s.done) return;
    if (!heard.length) { say('Не расслышал — нажми 🎤 и скажи ещё раз'); return; }
    const ok = spokenMatch(heard, q.alts || [], s.mode.fuzzy);
    say('');
    grade(ok, ok ? '' : heard[0]);
  } catch (e) {
    if (String(e?.message) !== 'cancelled') say(e?.message || 'Ошибка распознавания');
  } finally {
    listening = false;
    off();
    btn?.classList.remove('on');
  }
}

function grade(ok, given, feedback = true) {
  const s = session;
  if (s.done) return;
  s.done = true;
  const cheated = !!s.cheated;
  const raw = ok;
  ok = ok && !cheated;
  s.total++;
  if (ok) s.ok++;
  const q = s.q;
  const r = s.exam ? null : s.ring[s.slot];
  if (s.exam) {
    if (ok) s.exam.ok++;
    else { s.exam.bad++; s.exam.wrong.push(q.answer); }
  } else if (r && q.repeat === r) {
    if (!ok) r.hits = 0;
    else if (++r.hits >= RING_HITS) s.ring[s.slot] = null;
  } else if (!ok) {
    s.ring[s.slot] = { key: q.key, q, hits: 0 };
  }
  balanceRing(s, ok);
  const st = (stats[s.mode.id] ||= { ok: 0, total: 0 });
  st.total++;
  if (ok) st.ok++;
  save('gt.stats', stats);
  logAnswer(s.mode.id, ok);
  if (s.exam) {
    const sc = (items[scopeId(s.mode, s.opts)] ||= {});
    sc[q.key] = ok ? Math.max(sc[q.key] || 0, s.mode.need || 2) : 0;
    save('gt.items', items);
  } else recordItem(s.mode, s.opts, q, ok, given, cheated);
  s.confused = q.choices && !q.multi ? noteAnswer(s.mode.id, q.choices.find(c => c.ok), ok, !ok && s.picked && !s.picked.ok ? [s.picked] : []) : null;
  const reached = ok ? bumpDay() : false;
  const unknown = given === null && !ok;
  if (ok && cfg().ding) paceDing();
  if (s.exam && reached) s.exam.reached = reached;
  s.run = cheerRules(cheerState, { ok, unknown, reached: !s.exam && !!reached, quiet: !!s.exam, cfg: cfg(), onReached: () => celebrate(false, reached) });
  save('gt.cheer', cheerState);
  updateScore();
  if (s.exam && ok === false) { setTimeout(nextQuestion, 0); return; }
  if (feedback) showFeedback(raw, given, cheated);
}

function confuseHtml(list) {
  return `<div class="confuse"><b>🔀 Ты путаешь ${list.length === 2 ? 'эти два' : `эти ${list.length}`}:</b>${list.map(x => `<div><span class="${x.greek ? 'greek' : ''}">${esc(x.whom)}</span> <small>✗${x.bad}</small></div>`).join('')}</div>`;
}

function showFeedback(ok, given, cheated = false) {
  const { mode, q } = session;
  session.answered = true;
  const greekText = q.say && (mode.kind === 'input' || (mode.kind === 'speak' && !q.accept)) ? q.say : q.greek;
  const head = ok === null ? '' : ok && cheated ? `<div class="res cheat">Верно, но с подсказкой — не засчитано</div>` : ok ? `<div class="res ok">Верно</div>` : given === null ? `<div class="res bad">Не знаю</div>` : `<div class="res bad">Неверно${given ? `: <s>${esc(given)}</s>` : ''}</div>`;
  $('#feedback').innerHTML = `
    <div class="fb ${ok === false ? 'bad' : ok && cheated ? 'cheat' : ok ? 'ok' : ''}">
      ${head}
      <div class="ans">${esc(q.answer)}</div>
      ${greekText ? `<div class="gr greek">${esc(greekText)}</div>` : ''}
      ${q.accentWarn ? '<p class="fwnote">Засчитано, но проверь ударение.</p>' : ''}
      ${ok === false && session.picked && !session.picked.ok && session.picked.whom ? `<p class="whom">Ты выбрал: <b class="greek">${esc(session.picked.whom)}</b></p>` : ''}
      ${ok === false && session.confused ? confuseHtml(session.confused) : ''}
      ${typeof q.html === 'function' ? q.html() : q.html || ''}
      ${q.say || q.sayAfter ? playButtons() : ''}
      ${ok === null
        ? `<div class="self"><button data-act="know">✓ Знал</button><button data-act="dontknow">✗ Не знал</button></div>`
        : `<button class="wide" data-act="next" id="nextBtn">Дальше</button>`}
    </div>`;
  const ans = $('#answer');
  if ($('#inp') && ok !== null) $('#inp').disabled = true;
  if (mode.kind === 'choice') {
    const idk = $('.idk', ans);
    if (idk) idk.hidden = true;
    const cm = $('[data-act=checkMulti]', ans);
    if (cm) cm.hidden = true;
    ans.querySelectorAll('[data-choice]').forEach(b => {
      const c = q.choices[+b.dataset.choice];
      b.classList.add('locked');
      b.setAttribute('aria-disabled', 'true');
      if (c.ok) b.classList.add('right');
    });
  } else if (ok !== null) {
    const inp = $('#inp');
    if (inp) inp.disabled = true;
  } else {
    ans.innerHTML = '';
  }
  $('#nextBtn')?.focus({ preventScroll: true });
  $('#feedback').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  if (q.sayAfter || mode.kind === 'card' || mode.kind === 'speak' || (mode.kind === 'input' && !isListen())) speak(voiced(q, q.sayAfter || q.say));
  if (ok === true && !cheated && cfg().autoNext) scheduleAutoNext();
}

function renderRef(mode) {
  title.textContent = `Словарь: ${mode.title}`;
  const full = !!load('gt.refFull', false);
  const ref = mode.ref(optsFor(mode), full);
  if (ref.html) {
    const tog = ref.partial ? `<label class="row reftog"><input type="checkbox" id="refFull" ${full ? 'checked' : ''}> Полный словарь <small>${full ? `· все ${ref.total}` : `· сейчас только выбранные: ${ref.count} из ${ref.total}`}</small></label>` : '';
    view.innerHTML = `${tog}<p class="hint">Нажми на строку или слово, чтобы послушать.</p>${ref.html}
      <a class="wide btnlink" href="#/mode/${mode.id}">К упражнению</a>`;
    $('#refFull')?.addEventListener('change', e => { save('gt.refFull', e.target.checked); renderRef(mode); });
    return;
  }
  view.innerHTML = `
    <p class="hint">Введи значение — покажу, как это пишется и звучит.</p>
    <form class="inp" id="convForm"><input id="convIn" inputmode="${ref.inputmode}" autocomplete="off" placeholder="${ref.placeholder}"><button>🔊</button></form>
    <div id="convOut"></div>
    <a class="wide btnlink" href="#/mode/${mode.id}">К упражнению</a>`;
  const inp = $('#convIn'), out = $('#convOut');
  let last = null;
  const update = () => {
    const r = ref.convert(inp.value);
    last = r;
    if (!r) { out.innerHTML = ''; return; }
    if (r.error) { out.innerHTML = `<p class="err">${esc(r.error)}</p>`; return; }
    out.innerHTML = r.rows.map(row => `
      <div class="conv" ${sayAttr(row.text)}>
        <small>${esc(row.label)}</small>
        <div class="greek">${esc(row.text)}</div>
      </div>`).join('');
  };
  inp.addEventListener('input', update);
  $('#convForm').addEventListener('submit', e => { e.preventDefault(); update(); if (last?.rows) speak(last.rows[0].text); });
  inp.focus();
}

view.addEventListener('click', e => {
  const sayEl = e.target.closest('[data-say]');
  if (sayEl) {
    try { speak(JSON.parse(sayEl.dataset.say)); } catch {}
    return;
  }
  const b = e.target.closest('button');
  if (!b || !session) return;
  const q = session.q;
  const act = b.dataset.act;
  const what = voiced(q, session.answered ? q.sayAfter || q.say : q.say || q.sayAfter);
  if (act === 'play') speak(what);
  else if (act === 'slow') speak(what, 0.6);
  else if (act === 'next') nextQuestion();
  else if (act === 'exam') startExam();
  else if (act === 'learnWrong') setOnly('new');
  else if (act === 'onlyAll') setOnly('all');
  else if (act === 'examAgain') { session.exam = null; startExam(); }
  else if (act === 'examStop') { if (confirm('Прервать экзамен? Уже данные ответы сохранятся.')) { stopExam(); nextQuestion(); } }
  else if (act === 'idk' && !session.done) { stopRecognize(); grade(false, null); }
  else if (act === 'mic' && !session.done) listenAnswer();
  else if (act === 'reveal') { session.done = false; showFeedback(null); }
  else if (act === 'know' || act === 'dontknow') {
    session.done = false;
    grade(act === 'know', act === 'know' ? '' : null, false);
    nextQuestion();
  } else if (act === 'checkMulti' && !session.done) {
    const btns = [...view.querySelectorAll('[data-choice]')];
    const sel = btns.map(x => x.classList.contains('sel'));
    const ok = q.choices.every((c, i) => c.ok === sel[i]);
    const wrongPicked = q.choices.map((c, i) => (sel[i] && !c.ok ? c : null)).filter(Boolean);
    btns.forEach((x, i) => { if (sel[i] && !q.choices[i].ok) x.classList.add('wrong'); if (!sel[i] && q.choices[i].ok) x.classList.add('missed'); });
    session.picked = wrongPicked[0] || null;
    b.hidden = true;
    grade(ok, ok ? '' : q.choices.filter((c, i) => sel[i]).map(c => c.label).join(', ') || '—');
    for (const c of wrongPicked) if (c.key !== undefined && c.key !== q.key) markAlsoWrong(c.key, c.whom || c.label);
  } else if (b.dataset.choice !== undefined && b.classList.contains('locked')) {
    if (session.done && cfg().tapNext && $('#nextBtn')) nextQuestion();
  } else if (b.dataset.choice !== undefined && !session.done && q.multi) {
    b.classList.toggle('sel');
  } else if (b.dataset.choice !== undefined && !session.done) {
    const c = q.choices[+b.dataset.choice];
    session.picked = c;
    if (!c.ok) b.classList.add('wrong');
    grade(c.ok, c.ok ? '' : c.label);
    if (!c.ok && c.key !== undefined && c.key !== q.key) markAlsoWrong(c.key, c.whom || c.label);
  }
});

let swipeStart = null;
document.addEventListener('touchstart', e => {
  swipeStart = null;
  if (e.touches.length !== 1 || !session || route().name !== 'mode' || !cfg().swipe) return;
  const t = e.touches[0];
  if (t.clientX < 30 || t.clientX > innerWidth - 30) return;
  if (e.target.closest('.opts, input, textarea, select, .seg, details, .optsToggle')) return;
  swipeStart = { x: t.clientX, y: t.clientY, at: Date.now() };
}, { passive: true });
document.addEventListener('touchend', e => {
  const s0 = swipeStart;
  swipeStart = null;
  if (!s0 || !session || route().name !== 'mode') return;
  const t = e.changedTouches[0];
  const dx = t.clientX - s0.x, dy = t.clientY - s0.y;
  if (Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * 0.6 || Date.now() - s0.at > 900) return;
  if (session.done) { if ($('#nextBtn')) nextQuestion(); return; }
  const btn = view.querySelector('#answer [data-act=idk]:not([hidden]), #answer [data-act=reveal]:not([hidden])');
  if (btn) btn.click();
}, { passive: true });

document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && session?.done && route().name === 'mode' && document.activeElement?.id !== 'inp') {
    e.preventDefault();
    nextQuestion();
  }
});

async function offlineStatus() {
  const el = $('#offline');
  if (!el) return;
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
    const keys = 'caches' in window ? await caches.keys() : [];
    const c = keys.length ? await caches.open(keys[keys.length - 1]) : null;
    const n = c ? (await c.keys()).length : 0;
    const local = voices.filter(v => v.localService).length;
    el.innerHTML = `${reg?.active && n >= 10 ? `✅ Приложение сохранено на устройстве (${n} файлов, ${esc(keys[keys.length - 1])}) — откроется без интернета.` : '⏳ Офлайн-копия ещё не готова — открой приложение один раз с интернетом.'}<br>${local ? `✅ Греческий голос установлен на устройстве — озвучка работает без интернета.` : voices.length ? '⚠️ Греческий голос только онлайн — без интернета озвучки не будет. Скачай голос: Настройки Android → Синтез речи → Google → Установить голосовые данные → Ελληνικά.' : ''}`;
  } catch { el.textContent = ''; }
}

const fmtGap = s => (s === 0 ? 'без ограничения' : `раз в ${s < 60 ? `${s} с` : `${Math.floor(s / 60)} мин${s % 60 ? ` ${s % 60} с` : ''}`}`);

const IO_KEYS = ['gt.settings', 'gt.modeSettings', 'gt.opts', 'gt.stats', 'gt.items', 'gt.days', 'gt.cheer', 'gt.usedMsg', 'gt.progHist', 'gt.msgSeen', 'gt.optsFold', 'gt.refFull', 'gt.activity', 'gt.confuse', 'gt.msgText'];
function snapshot() {
  const data = {};
  for (const k of IO_KEYS) { const v = load(k, null); if (v !== null) data[k] = v; }
  return data;
}
async function exportData() {
  const payload = { app: 'greek-trainer', version: VERSION.n, exported: new Date().toISOString(), data: snapshot() };
  const bi = await builtinSnapshot().catch(() => null);
  if (bi) payload.ankiBuiltin = bi;
  const json = JSON.stringify(payload);
  const name = `greek-trainer-${dayKey()}.json`;
  const native = globalThis.Capacitor?.isNativePlatform?.() && globalThis.Capacitor.Plugins?.Content?.saveFile;
  if (native) {
    const bytes = new TextEncoder().encode(json);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    const r = await globalThis.Capacitor.Plugins.Content.saveFile({ name, mime: 'application/json', data: btoa(bin) });
    return r?.saved ? 'app' : 'cancel';
  }
  const blob = new Blob([json], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  return 'web';
}
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const maxMerge = (a, b) => {
  const out = { ...(isObj(a) ? a : {}) };
  for (const [k, v] of Object.entries(isObj(b) ? b : {})) {
    if (typeof v === 'number') out[k] = Math.max(typeof out[k] === 'number' ? out[k] : 0, v);
    else if (isObj(v)) out[k] = maxMerge(out[k], v);
    else if (!(k in out)) out[k] = v;
  }
  return out;
};
const fillMerge = (cur, inc, override) => {
  const out = { ...(isObj(cur) ? cur : {}) };
  for (const [k, v] of Object.entries(isObj(inc) ? inc : {})) {
    if (isObj(v) && isObj(out[k])) out[k] = fillMerge(out[k], v, override);
    else if (override || !(k in out)) out[k] = v;
  }
  return out;
};
async function importData(text, overrideSettings) {
  const p = JSON.parse(text);
  if (!p || p.app !== 'greek-trainer' || !isObj(p.data)) throw new Error('Это не файл экспорта тренажёра');
  const cur = snapshot(), inc = p.data;
  localStorage.setItem('gt.backup', JSON.stringify(cur));
  const next = { ...cur };
  for (const k of ['gt.items', 'gt.stats', 'gt.days', 'gt.progHist', 'gt.activity']) if (inc[k]) next[k] = maxMerge(cur[k], inc[k]);
  for (const k of ['gt.settings', 'gt.modeSettings', 'gt.opts']) if (inc[k]) next[k] = fillMerge(cur[k], inc[k], overrideSettings);
  if (inc['gt.cheer']) next['gt.cheer'] = { ...inc['gt.cheer'], ...(cur['gt.cheer'] || {}), run: Math.max(cur['gt.cheer']?.run || 0, inc['gt.cheer'].run || 0) };
  if (isObj(inc['gt.msgSeen'])) {
    const m = { ...(cur['gt.msgSeen'] || {}) };
    for (const [k, v] of Object.entries(inc['gt.msgSeen'])) { const o = m[k]; m[k] = o ? [Math.max(o[0], v[0]), Math.max(o[1], v[1])] : v; }
    next['gt.msgSeen'] = m;
  }
  if (isObj(inc['gt.msgText'])) {
    next['gt.msgText'] = { ...inc['gt.msgText'], ...(cur['gt.msgText'] || {}) };
  }
  if (inc['gt.optsFold']) next['gt.optsFold'] = { ...inc['gt.optsFold'], ...(cur['gt.optsFold'] || {}) };
  if (inc['gt.usedMsg'] && !cur['gt.usedMsg']) next['gt.usedMsg'] = inc['gt.usedMsg'];
  for (const [k, v] of Object.entries(next)) save(k, v);
  return p.ankiBuiltin ? builtinRestore(p.ankiBuiltin) : '';
}

function collectionHtml() {
  const st = msgStats([...allLists(), ...allLists(notifyPack())]);
  const row = (k, label) => (st[k] ? `${label}: <b>${st[k].seen} из ${st[k].total}</b>` : '');
  return `<p class="hint collection">Коллекция фраз: ${[row('c', 'обычные'), row('r', '✨ редкие'), row('e', '💎 легендарные')].filter(Boolean).join(' · ')}<br>Обычные крутятся постоянно, редкие выпадают раз в пару дней, легендарные — раз в одну-две недели.</p><a class="wide btnlink" href="#/hall">🏛 Зал фраз</a><a class="wide btnlink" href="#/cards">🃏 Выбор карточек</a>`;
}

function renderCards() {
  title.textContent = 'Выбор карточек';
  const off = () => settings.topicsOff || [];
  const n = k => `${k} ${plural(k, 'карточка', 'карточки', 'карточек')}`;
  let roots, kids, names, count;
  const scan = () => {
    const cp = cheerPack() || {}, np = notifyPack() || {};
    names = { ...(np.topics || {}), ...(cp.topics || {}) };
    count = {};
    for (const m of [...allLists(cp), ...allLists(np)].flat()) for (const t of m?.t || []) count[t] = (count[t] || 0) + 1;
    const paths = Object.keys(names).filter(p => count[p] || Object.keys(names).some(q => q.startsWith(`${p}/`) && count[q]));
    roots = paths.filter(p => !p.includes('/'));
    kids = r => paths.filter(p => p.startsWith(`${r}/`));
  };
  const libOn = () => libUrls().includes(LIB_DEFAULT);
  const draw = () => {
    scan();
    const o = off();
    const lib = libInfo(LIB_DEFAULT);
    view.innerHTML = `<section class="cards"><h2>Библиотеки</h2><label class="row"><input type="checkbox" data-lib ${libOn() ? 'checked' : ''}> <b>${esc(lib?.name || 'Общая библиотека табличек')}</b></label><p class="hint">Аниме, факты и общие фразы. Лежит отдельно: <a href="https://github.com/arseniiyamnii/study-notifications" target="_blank" rel="noopener">study-notifications</a>.</p></section>
      <h2>Темы</h2><p class="hint">Какие таблички и напоминания показывать. Выключенные не выпадают, но уже открытые остаются в зале фраз. Карточка с двумя темами, например аниме и греческий, выпадает, только если включены обе.</p>
      ${roots.map(r => {
        const ks = kids(r);
        if (!ks.length) return `<section class="cards"><label class="row"><input type="checkbox" data-t="${esc(r)}" ${topicOn(r, o) ? 'checked' : ''}> <b>${esc(names[r])}</b> <small>${n(count[r] || 0)}</small></label></section>`;
        const on = ks.filter(k => topicOn(k, o)).length;
        return `<section class="cards"><label class="row"><input type="checkbox" data-g="${esc(r)}" ${on === ks.length ? 'checked' : ''} ${on && on < ks.length ? 'data-mixed' : ''}> <b>${esc(names[r])}</b></label>
          ${ks.map(k => `<label class="row sub"><input type="checkbox" data-t="${esc(k)}" ${topicOn(k, o) ? 'checked' : ''}> ${esc(names[k])} <small>${n(count[k] || 0)}</small></label>`).join('')}</section>`;
      }).join('')}`;
    view.querySelectorAll('[data-mixed]').forEach(x => { x.indeterminate = true; });
  };
  const set = (list, on) => {
    const cur = new Set(off());
    for (const t of list) { if (on) cur.delete(t); else cur.add(t); }
    settings.topicsOff = [...cur];
    save('gt.settings', settings);
    draw();
    progressChanged();
  };
  view.onchange = e => {
    const x = e.target;
    if ('lib' in x.dataset) {
      settings.phraseLibs = x.checked ? [LIB_DEFAULT] : [];
      save('gt.settings', settings);
      touchLibs();
      refreshLibs().then(() => { draw(); progressChanged(); });
      draw();
      return;
    }
    if (x.dataset.g) set(kids(x.dataset.g), x.checked);
    else if (x.dataset.t) set([x.dataset.t], x.checked);
  };
  draw();
}

function renderHall() {
  title.textContent = 'Зал фраз';
  view.innerHTML = hallHtml();
}
function hallHtml() {
  const cp = cheerPack() || {}, np = notifyPack() || {};
  const groups = [
    ['🎉 Похвала за ответ', cp.praise],
    ['🤗 Поддержка после ошибки', cp.comfort],
    ['🏆 Серии подряд', [...(cp.streak || []), ...(cp.streakAny || []), ...Object.values(cp.streakN || {}).flat()]],
    ['🔥 Стрик дня', cp.celebrate],
    ['🗂 Колода Anki пройдена', cp.deckDone],
    ['🔔 Напоминания: норма не сделана', np.todo],
    ['🔔 Напоминания: всё сделано', np.done],
  ].filter(([, l]) => l?.length);
  rememberSeen(groups.map(([, l]) => l));
  const known = new Set(groups.flatMap(([, l]) => l.map(msgKey)));
  const gone = Object.entries(seenTexts()).filter(([k]) => !known.has(k) && seenInfo({ k })).map(([k, m]) => ({ ...m, k }));
  if (gone.length && cp.praise && np.todo) groups.push(['📦 Из отключённых тем', gone]);
  const ORDER = { e: 0, r: 1, c: 2 };
  const text = m => {
    if (typeof m === 'string') return `<b>${esc(m.replaceAll('{n}', 'N'))}</b>`;
    const head = m.title ? `<b>${esc(m.icon ? `${m.icon} ${m.title}` : m.title)}</b>` : '';
    const gr = m.gr ? `<b class="greek">${esc(m.gr)}</b>${m.tr ? ` <em>«${esc(m.tr)}»</em>` : ''}` : '';
    const ru = m.ru ? `<span>${esc(m.ru.replaceAll('{n}', 'N'))}</span>` : '';
    const body = m.body ? `<span>${esc(m.body)}</span>` : '';
    return [head, gr, m.gr ? ru : ru && !head ? `<b>${esc(m.ru.replaceAll('{n}', 'N'))}</b>` : ru, body].filter(Boolean).join('<br>');
  };
  const total = { c: [0, 0], r: [0, 0], e: [0, 0] };
  const html = groups.map(([name, list]) => {
    const items = list.map(m => ({ m, t: rarityOf(m), s: seenInfo(m) }));
    const got = items.filter(x => x.s).sort((a, b) => ORDER[a.t] - ORDER[b.t] || b.s[1] - a.s[1]);
    const left = { c: 0, r: 0, e: 0 };
    for (const x of items) { total[x.t][1]++; if (x.s) total[x.t][0]++; else left[x.t]++; }
    const locked = [['c', 'обычных'], ['r', '✨ редких'], ['e', '💎 легендарных']].filter(([k]) => left[k]).map(([k, l]) => `${left[k]} ${l}`).join(' · ');
    return `<section class="hall"><h2>${name} <small>${got.length} из ${items.length}</small></h2>
      ${got.map(x => `<div class="hitem rar-${x.t}">${x.t !== 'c' ? `<i class="rbadge">${RARITY[x.t].badge}</i>` : ''}${text(x.m)}<small>×${x.s[1]} · последний раз ${new Date(x.s[0]).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}</small></div>`).join('') || '<p class="hint">Пока ни одной.</p>'}
      ${locked ? `<div class="hitem locked">🔒 Ещё не выпадали: ${locked}</div>` : ''}
    </section>`;
  }).join('');
  const sum = [['c', 'обычные'], ['r', '✨ редкие'], ['e', '💎 легендарные']].map(([k, l]) => `${l} ${total[k][0]}/${total[k][1]}`).join(' · ');
  return `<p class="hint">Здесь только те фразы, что уже выпадали. Остальные скрыты, пока не встретишь их сам. ${sum}</p>${html}`;
}

const fmtMin = ms => {
  const m = Math.round(ms / 60000);
  if (ms > 0 && m < 1) return '<1 мин';
  if (m < 60) return `${m} мин`;
  return `${Math.floor(m / 60)} ч ${m % 60 ? `${m % 60} мин` : ''}`.trim();
};
const fmtNum = v => (v >= 10 || Number.isInteger(v) ? String(Math.round(v)) : v.toFixed(1).replace('.', ','));
function avgOver(keys, fn, since) {
  const ks = keys.filter(k => !since || k >= since);
  if (!ks.length) return null;
  return ks.reduce((a, k) => a + fn(k), 0) / ks.length;
}
function statRow(label, today, fn, since, fmt) {
  const cells = [['Сегодня', today], ['Вчера', avgOver(pastDays(1), fn, since)], ['Ср. 3 дня', avgOver(pastDays(3), fn, since)], ['Ср. 7 дней', avgOver(pastDays(7), fn, since)]];
  return `<h3>${label}</h3><div class="stgrid">${cells.map(([l, v], i) => `<div class="stcell${i ? '' : ' now'}"><b>${v == null ? '—' : fmt(v)}</b><small>${l}</small></div>`).join('')}</div>`;
}
function confuseStatsHtml() {
  const blocks = confuseModes().map(id => {
    const m = MODES.find(x => x.id === id);
    const gs = confuseGroups(id), bl = confuseBacklog(id);
    if (!bl.length) return '';
    const inG = new Set(gs.flat().map(x => x.id));
    const rest = bl.filter(x => !inG.has(x.id));
    return `<div class="stanki"><b>${esc(m ? m.title : id)}</b>${gs.map(g => `<div class="confuse">${g.map(x => `<div><span class="${x.greek ? 'greek' : ''}">${esc(x.whom)}</span> <small>✗${x.bad} · ✓${x.run}/${CLEAR_RUN}</small></div>`).join('')}</div>`).join('')}
      ${rest.length ? `<details><summary>Ещё ошибки: ${rest.length}</summary>${rest.map(x => `<div><span class="${x.greek ? 'greek' : ''}">${esc(x.whom)}</span> <small>✗${x.bad} · ✓${x.run}/${CLEAR_RUN}</small></div>`).join('')}</details>` : ''}</div>`;
  }).filter(Boolean);
  return blocks.length ? `<h3>🔀 Что я путаю</h3><p class="hint">Ошибки в заданиях с выбором ответа. Если путаешь одно и то же дважды, варианты собираются в группу. Ответ уходит из списка после ${CLEAR_RUN} верных подряд.</p>${blocks.join('')}` : '';
}

function renderStats() {
  title.textContent = 'Статистика';
  const act = activity();
  const today = actDay();
  const tt = k => dayTotals(act[k]);
  const firstAct = Object.keys(act).sort()[0] || today;
  const firstDay = Object.keys(days).sort()[0] || today;
  const accs = ankiAccounts();
  const accName = id => accs.find(a => a.id === id)?.name || 'Anki';
  const td = act[today] || {};
  const modeRows = Object.entries(td.m || {}).sort((a, b) => b[1].ms - a[1].ms).map(([id, b]) => {
    const m = MODES.find(x => x.id === id);
    return `<tr><td>${esc(m ? `${m.title}` : id)}<small>${m ? esc(m.group) : ''}</small></td><td>${b.n}</td><td>${b.n ? Math.round(100 * b.ok / b.n) + '%' : ''}</td><td>${fmtMin(b.ms)}</td></tr>`;
  });
  const ankiRows = Object.entries(td.a || {}).sort((a, b) => b[1].ms - a[1].ms).map(([id, b]) =>
    `<tr><td>🗂 ${esc(accName(id))}<small>Anki</small></td><td>${b.n}</td><td>${b.n ? Math.round(100 * b.ok / b.n) + '%' : ''}</td><td>${fmtMin(b.ms)}</td></tr>`);
  const rows = [...modeRows, ...ankiRows];
  const chartDays = [today, ...pastDays(13)].reverse();
  const maxMs = Math.max(60000, ...chartDays.map(k => tt(k).ms));
  const chart = chartDays.map(k => {
    const t = tt(k), d = new Date(k + 'T12:00');
    const h = v => (100 * v / maxMs).toFixed(1);
    return `<div class="stbar${k === today ? ' now' : ''}" title="${k}: ${fmtMin(t.ms)}"><span>${t.ms ? Math.round(t.ms / 60000) : ''}</span><div class="stcol"><i class="anki" style="height:${h(t.ankiMs)}%"></i><i class="pwa" style="height:${h(t.pwaMs)}%"></i></div><small>${d.getDate()}</small></div>`;
  }).join('');
  const ankiCards = accs.map(a => {
    const b = td.a?.[a.id];
    const left = a.counts ? a.counts.new + a.counts.learn + a.counts.review : null;
    const wk = pastDays(7).reduce((s, k) => s + (act[k]?.a?.[a.id]?.n || 0), 0);
    return `<div class="stanki"><b>🗂 ${esc(a.name)}</b>
      <span>Осталось на сегодня: ${a.counts ? `<span class="new">${a.counts.new}</span> · <span class="lrn">${a.counts.learn}</span> · <span class="rev">${a.counts.review}</span>${left === 0 ? ' ✓' : ''}` : '—'}</span>
      <span>Сегодня: ${b ? `${b.n} ${plural(b.n, 'карточка', 'карточки', 'карточек')} · ${fmtMin(b.ms)} · ~${(b.ms / b.n / 1000).toFixed(1).replace('.', ',')} с на карточку` : 'ещё не занимался'}</span>
      <span>За прошлые 7 дней: ${wk} ${plural(wk, 'карточка', 'карточки', 'карточек')}</span></div>`;
  }).join('');
  const allTime = MODES.filter(m => stats[m.id]?.total).map(m => {
    const s = stats[m.id];
    return `<tr><td>${esc(m.title)}<small>${esc(m.group)}</small></td><td>${s.total}</td><td>${Math.round(100 * s.ok / s.total)}%</td><td>${progressText(m, optsFor(m))}</td></tr>`;
  }).join('');
  const t0 = tt(today);
  view.innerHTML = overallHtml().replace('<a class="overall" href="#/stats">', '<div class="overall">').replace(/<div class="ovmore">.*?<\/div>\s*<\/a>/s, '</div>')
    + `<section class="stats">
      ${statRow('⏱ Время занятий', t0.ms, k => tt(k).ms, firstAct, fmtMin)}
      ${statRow('✅ Правильных ответов в тренажёре', days[dayKey()] || 0, k => days[k] || 0, firstDay, fmtNum)}
      ${statRow('🗂 Карточек Anki', t0.ankiN, k => tt(k).ankiN, firstAct, fmtNum)}
      <p class="hint">Средние считаются по прошлым дням без сегодняшнего, включая дни без занятий. Время — пока идут ответы: паузы дольше минуты не считаются. Время собирается с версии 95, раньше его не было.</p>
      <h3>📅 Последние 14 дней, минут</h3>
      <div class="stchart">${chart}</div>
      <p class="hint center"><span class="lg pwa"></span> тренажёр · <span class="lg anki"></span> Anki</p>
      <h3>📝 Сегодня</h3>
      ${rows.length ? `<table class="sttab"><tr><th></th><th>ответов</th><th>верно</th><th>время</th></tr>${rows.join('')}</table>` : '<p class="hint">Сегодня ещё не занимался.</p>'}
      ${accs.length ? `<h3>🗂 Anki</h3>${ankiCards}` : ''}
      ${confuseStatsHtml()}
      ${allTime ? `<h3>📚 Тренажёр за всё время</h3><table class="sttab"><tr><th></th><th>ответов</th><th>верно</th><th>выучено</th></tr>${allTime}</table>` : ''}
    </section>
    <section><h2>🏛 Зал фраз</h2>${hallHtml()}</section>`;
}

const freqLabel = v => (+v ? `×${(+v).toFixed(1).replace('.', ',')}` : 'выключен');
function toastMulLabel(m) {
  const ex = readMs(['Μπράβο! Συνέχισε έτσι', '«Браво! Продолжай в том же духе»'], m) / 1000;
  return `×${(+m).toFixed(1).replace('.', ',')} · пример ~${ex.toFixed(1).replace('.', ',')} с`;
}
function renderSettings(modeId) {
  const mode = MODES.find(m => m.id === modeId);
  title.textContent = mode ? `Настройки: ${mode.title}` : 'Общие настройки';
  const tts = 'speechSynthesis' in window;
  const c = cfg();
  const own = mode ? modeSettings[mode.id] || {} : null;
  const mark = k => (own && k in own ? ' <span class="own">своё</span>' : '');
  view.innerHTML = `
    <section class="settings">
      ${!tts ? `<p class="warn">Браузер не поддерживает синтез речи. Открой в Chrome.</p>` : ''}
      ${tts && !voices.length ? `<div class="warn">Греческий голос не найден. На Android: Настройки → Система → Язык и ввод → Синтез речи → Google → ⚙ → Установить голосовые данные → Ελληνικά. Потом перезапусти Chrome.</div>` : ''}
      <p class="hint">${mode
        ? `Действуют только в упражнении «${esc(mode.title)}». Что не меняешь здесь, берётся из <a href="#/settings">общих настроек</a>.`
        : 'Общие настройки для всех упражнений. В каждом упражнении можно задать свои: ⚙ внутри упражнения.'}</p>
      ${mode ? '' : `<label>Голос
        <select id="voice">${voices.map(v => `<option value="${esc(v.voiceURI)}" ${v.voiceURI === settings.voice ? 'selected' : ''}>${esc(v.name)}${v.localService ? '' : ' (онлайн)'}</option>`).join('') || '<option>—</option>'}</select>
      </label>`}
      <label>Скорость речи: <b id="rateV">${c.rate.toFixed(2)}</b>${mark('rate')}
        <input type="range" id="rate" min="0.5" max="1.3" step="0.05" value="${c.rate}">
      </label>
      <label class="row"><input type="checkbox" id="autoplay" ${c.autoplay ? 'checked' : ''}> Проигрывать задание сразу${mark('autoplay')}</label>
      ${!mode || EX_MODES.includes(mode.id) ? `<label class="row"><input type="checkbox" id="sayEx" ${c.sayEx ? 'checked' : ''}> В заданиях со словами озвучивать и пример${mark('sayEx')}</label>
      <p class="hint">Выключи — будет звучать только само слово. Пример всё равно можно прослушать, нажав на него.</p>` : ''}
      <label>Пауза между сочетанием и словом: <b id="seqV">${c.seqPause.toFixed(1)} с</b>${mark('seqPause')}
        <input type="range" id="seq" min="0" max="3" step="0.1" value="${c.seqPause}">
      </label>
      <label class="row"><input type="checkbox" id="autoNext" ${c.autoNext ? 'checked' : ''}> Сразу дальше после правильного ответа${mark('autoNext')}</label>
      <label class="row"><input type="checkbox" id="tapNext" ${c.tapNext ? 'checked' : ''}> Повторный тап по любому варианту ответа = «Дальше»${mark('tapNext')}</label>
      <label class="row"><input type="checkbox" id="swipe" ${c.swipe ? 'checked' : ''}> Свайп влево/вправо: до ответа — «Не знаю», после — «Дальше»${mark('swipe')}</label>
      <p class="hint">Для управления одним пальцем. Свайп от самого края экрана не считается — там системный жест «назад».</p>
      <label class="row"><input type="checkbox" id="waitSpeech" ${c.waitSpeech ? 'checked' : ''}> Не переключать, пока идёт озвучка${mark('waitSpeech')}</label>
      <label class="row"><input type="checkbox" id="varyRepeat" ${c.varyRepeat ? 'checked' : ''}> Новый пример при повторе ошибки${mark('varyRepeat')}</label>
      <p class="hint">Ошибка встаёт в круг из ${RING_SIZE} заданий и повторяется каждые ${RING_SIZE} вопросов, пока не ответишь правильно ${RING_HITS} раза подряд. Если галочка снята — повторяется та же фраза; если стоит — то же слово в другом примере (где примеры есть).</p>
      <label>Сужать круг: <b id="ringShrinkV">${ringText(c.ringShrink, 'ошибки', 'ошибок')}</b>${mark('ringShrink')}
        <input type="range" id="ringShrink" min="0" max="20" step="1" value="${c.ringShrink}">
      </label>
      <label>Расширять круг: <b id="ringGrowV">${ringText(c.ringGrow, 'правильного', 'правильных')}</b>${mark('ringGrow')}
        <input type="range" id="ringGrow" min="0" max="10" step="1" value="${c.ringGrow}">
      </label>
      <p class="hint">Если долго не получается, круг сужается на одно задание — с ${RING_SIZE} до ${RING_MIN}: трудные слова возвращаются чаще, а лишние уходят. Серия правильных снова расширяет его до ${RING_SIZE}. «Не знаю» и подсмотренный ответ считаются ошибкой. 0 — не менять размер.</p>
      <label class="row"><input type="checkbox" id="cheer" ${c.cheer ? 'checked' : ''}> Подбадривать${mark('cheer')}</label>
      <label>Табличка примерно каждые <b id="cheerEveryV">${c.cheerEvery}</b> ответов${mark('cheerEvery')}
        <input type="range" id="cheerEvery" min="2" max="30" step="1" value="${c.cheerEvery}">
      </label>
      <label>Не чаще чем: <b id="cheerGapV">${fmtGap(c.cheerGap)}</b>${mark('cheerGap')}
        <input type="range" id="cheerGap" min="0" max="600" step="15" value="${c.cheerGap}">
      </label>
      <p class="hint">Таблички за серию правильных подряд (5, 10, 15…) показываются всегда.</p>
      <label class="row"><input type="checkbox" id="cheerSound" ${c.cheerSound ? 'checked' : ''}> Звуки и фанфары${mark('cheerSound')}</label>
      <label class="row"><input type="checkbox" id="dingOn" ${c.ding ? 'checked' : ''}> «Дзынь» на правильный ответ${mark('ding')}</label>
      <p class="hint">Длина звука зависит от темпа: когда правильные ответы идут часто, дзынь короткий; если правильного давно не было — длиннее. Темп считается по ответам за последние сутки.</p>
      <label>Сколько держатся таблички: <b id="toastV">${toastMulLabel(c.toastMul)}</b>${mark('toastMul')}
        <input type="range" id="toastMul" min="0.5" max="3" step="0.1" value="${c.toastMul}">
      </label>
      <p class="hint">Время зависит от длины текста: считаются буквы и слова, греческие — вдвое медленнее русских (как читает изучающий язык). Ползунок только ускоряет или замедляет: ×1 — обычный темп, ×2 — вдвое дольше.</p>
      <label>Учёт редкости: <b id="toastFreqV">${freqLabel(c.toastFreq)}</b>${mark('toastFreq')}
        <input type="range" id="toastFreq" min="0" max="2" step="0.1" value="${c.toastFreq}">
      </label>
      <p class="hint">Привычные фразы, которые видел уже много раз, пролетают быстрее (до −35%), новые и редкие держатся дольше: впервые +25%, ✨ редкая ×1,3, 💎 легендарная ×1,6. 0 — не учитывать. Нажатие на табличку всегда закрывает её сразу.</p>
      ${mode ? '' : `<button class="wide ghost2" id="testCeleb">🎉 Показать праздник стрика</button>${collectionHtml()}`}
      <label>Задержка перед следующим (считается от ответа): <b id="delayV">${c.autoNextDelay.toFixed(1)} с</b>${mark('autoNextDelay')}
        <input type="range" id="delay" min="0" max="5" step="0.1" value="${c.autoNextDelay}">
      </label>
      <button class="wide" id="test">🔊 Проверить голос</button>
      <p class="hint" id="diag"></p>
      ${mode ? '' : appSectionHtml()}
      ${mode ? '' : `${canNotify() ? `<h2>Напоминания</h2>
      <label class="row"><input type="checkbox" id="notify" ${notifyPrefs().on ? 'checked' : ''}> Напоминать позаниматься</label>
      <label>Во сколько (через запятую)
        <input id="notifyTimes" value="${esc(notifyPrefs().raw)}" placeholder="19:00, 21:30" inputmode="text">
      </label>
      <label class="row"><input type="checkbox" id="notifyOffer" ${notifyPrefs().offer ? 'checked' : ''}> Если всё сделано — всё равно предлагать ещё</label>
      <p class="hint">Не сделал норму дня (задания или карточки Anki) — напоминание с шуточными угрозами. Сделал — дружеский торг «ещё чуть-чуть». Тексты обновляются сами.</p>
      <button class="wide ghost2" id="notifyTest">🔔 Прислать пробное через 5 секунд</button>
      <p class="hint" id="notifyMsg"></p>` : ''}${canWidget() ? `<h2>Виджет</h2>
      <p class="hint">Долгий тап на рабочем столе → Виджеты → «Учёба». В размере 1×1 это цветная иконка с числом — сколько ещё сделать сегодня (правильные ответы + карточки Anki). Цвет сам перетекает от зелёного к красному: ночью и утром зелёный, а к 23:50 всё должно быть сделано. Если растянуть вширь — покажет разбивку по греческому и каждому блоку Anki. AnkiDroid виджет проверяет сам раз в полчаса.</p>` : ''}`}
      ${mode ? `<button class="wide ghost2" id="resetMode">Вернуть общие настройки</button>
        <a class="wide btnlink" href="#/mode/${mode.id}">К упражнению</a>` : `<h2>Перенос между браузерами</h2>
      <p class="hint">Экспорт сохраняет файл со всем прогрессом и настройками. Импорт ничего не стирает: прогресс объединяется с текущим (по каждой карточке берётся лучший результат), дни стрика — тоже.</p>
      <button class="wide" id="exportBtn">⬇️ Экспорт в файл</button>
      <button class="wide ghost2" id="importBtn">⬆️ Импорт из файла</button>
      <input type="file" id="importFile" accept="application/json,.json" hidden>
      ${localStorage.getItem('gt.backup') ? '<button class="wide ghost2" id="undoImport">↩️ Отменить последний импорт</button>' : ''}
      <p class="hint" id="ioMsg"></p>
      <button class="wide ghost" id="reset">Сбросить статистику</button>
      <p class="hint">Установить как приложение: меню Chrome ⋮ → «Установить приложение» / «Добавить на главный экран». После первой загрузки работает без интернета.</p>
      <p class="hint" id="offline">Проверяю офлайн-режим…</p>`}
    </section>`;
  const set = (k, v) => {
    if (mode) {
      (modeSettings[mode.id] ||= {})[k] = v;
      save('gt.modeSettings', modeSettings);
    } else {
      settings[k] = v;
      save('gt.settings', settings);
    }
  };
  if (!mode) $('#voice').onchange = e => { settings.voice = e.target.value; save('gt.settings', settings); };
  $('#rate').oninput = e => { set('rate', +e.target.value); $('#rateV').textContent = (+e.target.value).toFixed(2); };
  $('#autoplay').onchange = e => set('autoplay', e.target.checked);
  $('#sayEx')?.addEventListener('change', e => set('sayEx', e.target.checked));
  $('#seq').oninput = e => { set('seqPause', +e.target.value); $('#seqV').textContent = `${(+e.target.value).toFixed(1)} с`; };
  $('#delay').oninput = e => { set('autoNextDelay', +e.target.value); $('#delayV').textContent = `${(+e.target.value).toFixed(1)} с`; };
  $('#autoNext').onchange = e => set('autoNext', e.target.checked);
  $('#tapNext').onchange = e => set('tapNext', e.target.checked);
  $('#swipe').onchange = e => set('swipe', e.target.checked);
  $('#waitSpeech').onchange = e => set('waitSpeech', e.target.checked);
  $('#varyRepeat').onchange = e => set('varyRepeat', e.target.checked);
  $('#cheer').onchange = e => set('cheer', e.target.checked);
  $('#ringShrink').oninput = e => { set('ringShrink', +e.target.value); $('#ringShrinkV').textContent = ringText(+e.target.value, 'ошибки', 'ошибок'); };
  $('#ringGrow').oninput = e => { set('ringGrow', +e.target.value); $('#ringGrowV').textContent = ringText(+e.target.value, 'правильного', 'правильных'); };
  $('#cheerEvery').oninput = e => { set('cheerEvery', +e.target.value); $('#cheerEveryV').textContent = e.target.value; cheerState.next = 0; };
  $('#cheerGap').oninput = e => { set('cheerGap', +e.target.value); $('#cheerGapV').textContent = fmtGap(+e.target.value); };
  $('#toastFreq').oninput = e => { set('toastFreq', +e.target.value); $('#toastFreqV').textContent = freqLabel(+e.target.value); };
  $('#toastMul').oninput = e => { set('toastMul', +e.target.value); $('#toastV').textContent = toastMulLabel(+e.target.value); };
  if (!mode) $('#testCeleb').onclick = () => celebrate(true);
  if (!mode) {
    const nmsg = t => { const m = $('#notifyMsg'); if (m) m.textContent = t; };
    const resched = async ask => { const p = await notifyPermission(ask); if (p !== 'granted' && notifyPrefs().on) nmsg('Нет разрешения на уведомления — разреши в настройках Android.'); else nmsg(''); progressChanged(); };
    $('#notify')?.addEventListener('change', e => { settings.notify = e.target.checked; save('gt.settings', settings); resched(e.target.checked); });
    $('#notifyTimes')?.addEventListener('change', e => { settings.notifyTimes = e.target.value; save('gt.settings', settings); resched(false); });
    $('#notifyOffer')?.addEventListener('change', e => { settings.notifyOffer = e.target.checked; save('gt.settings', settings); resched(false); });
    $('#notifyTest')?.addEventListener('click', async () => { nmsg((await testNotify()) ? 'Отправлено — придёт через 5 секунд.' : 'Нет разрешения на уведомления.'); resched(false); });
  }
  $('#cheerSound').onchange = e => { set('cheerSound', e.target.checked); if (e.target.checked) fanfare(); };
  $('#dingOn').onchange = e => { set('ding', e.target.checked); if (e.target.checked) ding(0.5); };
  if (!mode) bindAppSection($);
  if (!mode) offlineStatus();
  $('#test').onclick = () => {
    const d = $('#diag');
    const all = window.speechSynthesis ? speechSynthesis.getVoices() : [];
    refreshVoices();
    const v = voices.find(x => x.voiceURI === settings.voice) || voices[0];
    const info = `Голосов всего: ${all.length}, греческих: ${voices.length}. Голос: ${v ? `${v.name}${v.localService ? '' : ' (онлайн)'}` : 'нет'}.`;
    d.textContent = `${info} Говорю…`;
    lastSpeechError = '';
    const t0 = Date.now();
    let started = false;
    const u = new SpeechSynthesisUtterance('Καλημέρα!');
    u.lang = 'el-GR';
    if (v) u.voice = v;
    u.rate = cfg().rate;
    u.onstart = () => { started = true; d.textContent = `${info} Речь началась.`; };
    u.onend = () => { d.textContent = `${info} ✓ Речь прошла (${((Date.now() - t0) / 1000).toFixed(1)} с).`; };
    u.onerror = e => { d.textContent = `${info} ✗ Ошибка синтеза: ${e.error}.`; };
    speechSynthesis.cancel();
    speechSynthesis.resume();
    speechSynthesis.speak(u);
    setTimeout(() => { if (!started && d.textContent.endsWith('Говорю…')) d.textContent = `${info} ✗ Речь не началась за 5 с (speaking=${speechSynthesis.speaking}, pending=${speechSynthesis.pending}, paused=${speechSynthesis.paused}).`; }, 5000);
  };
  if (mode) {
    $('#resetMode').onclick = () => { delete modeSettings[mode.id]; save('gt.modeSettings', modeSettings); renderSettings(mode.id); };
  } else {
    const msg = $('#ioMsg');
    $('#exportBtn').onclick = async () => {
      try {
        const r = await exportData();
        msg.textContent = r === 'cancel' ? 'Сохранение отменено.' : r === 'app' ? '✅ Файл сохранён туда, куда ты выбрал. Перенеси его на другое устройство и нажми там «Импорт».' : '✅ Файл сохранён в «Загрузки». Перенеси его на другое устройство и нажми там «Импорт».';
      } catch (err) { msg.textContent = `✗ Не получилось сохранить: ${err.message}`; }
    };
    $('#importBtn').onclick = () => $('#importFile').click();
    $('#importFile').onchange = async e => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const text = await f.text();
        const override = confirm('Прогресс будет объединён с текущим — ничего не сотрётся.\n\nНастройки: OK — взять из файла, Отмена — оставить текущие (из файла добавятся только недостающие).');
        const extra = await importData(text, override);
        msg.textContent = `✅ Импорт выполнен${extra ? ` (${extra})` : ''}. Перезагружаю…`;
        setTimeout(() => location.reload(), extra ? 2000 : 800);
      } catch (err) {
        msg.textContent = `✗ Не получилось: ${err.message}`;
      }
      e.target.value = '';
    };
    const undo = $('#undoImport');
    if (undo) undo.onclick = () => {
      if (!confirm('Вернуть всё как было до последнего импорта?')) return;
      try {
        const b = JSON.parse(localStorage.getItem('gt.backup'));
        for (const k of IO_KEYS) localStorage.removeItem(k);
        for (const [k, v] of Object.entries(b)) save(k, v);
        localStorage.removeItem('gt.backup');
        location.reload();
      } catch { msg.textContent = '✗ Резервная копия повреждена'; }
    };
    $('#reset').onclick = () => {
      if (!confirm('Сбросить статистику и прогресс?')) return;
      for (const k in stats) delete stats[k];
      for (const k in items) delete items[k];
      save('gt.stats', stats);
      save('gt.items', items);
      localStorage.removeItem('gt.anki.builtinOff');
      ensureBuiltin();
    };
  }
}

backBtn.addEventListener('click', () => { if (history.length > 1) history.back(); else location.hash = ''; });
window.addEventListener('hashchange', () => {
  clearTimeout(autoTimer);
  autoToken++;
  const r = route();
  if (session && r.id === session.mode.id && (r.name === 'ref' || r.name === 'settings')) {
    parked = session;
    if (r.name === 'ref' && !session.done) parked.cheated = true;
  } else if (!parked || r.id !== parked.mode.id) {
    parked = null;
  }
  session = null;
  render();
});
ensureBuiltin();
packReady.then(() => rememberSeen([...allLists(cheerPack()), ...allLists(notifyPack())]));
render();
if (!localStorage.getItem('gt.tour') && !Object.keys(days).length && !Object.keys(stats).length) setTimeout(() => showTour(), 400);
if (canNotify() && notifyPrefs().on && !localStorage.getItem('gt.notifyAsked')) {
  localStorage.setItem('gt.notifyAsked', '1');
  notifyPermission(true).then(progressChanged);
} else progressChanged();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
