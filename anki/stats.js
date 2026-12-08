const TIME_KEY = 'gt.anki.time';
const FAST_KEY = 'gt.anki.fast';
const AGAIN_KEY = 'gt.anki.again';

const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const dayKey = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

export function logTime(accId, ms) {
  const all = load(TIME_KEY, {});
  let e = all[accId];
  if (!e || e.day !== dayKey()) e = { day: dayKey(), ms: [] };
  e.ms.push(Math.max(0, Math.round(ms)));
  all[accId] = e;
  save(TIME_KEY, all);
}

export function trimTimes(list) {
  const n = list.length;
  if (!n) return { n: 0, total: 0, per: 0, cut: 0 };
  const s = [...list].sort((a, b) => a - b);
  const med = s[Math.floor((n - 1) / 2)];
  const lim = n >= 20 ? s[Math.ceil(n * 0.95) - 1] : med * 3;
  let cut = 0;
  const total = list.reduce((a, v) => (v > lim ? (cut++, a + med) : a + v), 0);
  return { n, total, per: total / n, cut };
}

export function todayTime(accId) {
  const e = load(TIME_KEY, {})[accId];
  return trimTimes(e && e.day === dayKey() ? e.ms : []);
}

const fmtDur = (ms) => {
  const m = Math.round(ms / 60000);
  if (m < 1) return `${Math.max(1, Math.round(ms / 1000))} с`;
  if (m < 60) return `${m} мин`;
  return `${Math.floor(m / 60)} ч ${m % 60} мин`;
};
const fmtSec = (ms) => (ms < 10000 ? (ms / 1000).toFixed(1).replace('.', ',') : Math.round(ms / 1000)) + ' с';
const plural = (n, a, b, c) => (n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? b : c);

export function timeLine(accId) {
  const t = todayTime(accId);
  if (!t.n) return '⏱ Сегодня в Anki ещё не занимался';
  return `⏱ Сегодня: <b>${fmtDur(t.total)}</b> · ${t.n} ${plural(t.n, 'карточка', 'карточки', 'карточек')} · ~${fmtSec(t.per)} на карточку${t.cut ? ` <span class="muted">(${t.cut} ${plural(t.cut, 'зависшая заменена', 'зависшие заменены', 'зависших заменены')} средним)</span>` : ''}`;
}

export function forecastLine(left, introduced, days = 7, approx = false) {
  const a = approx ? '≈' : '';
  if (!left) return '📈 Новых карточек не осталось — все уже в повторениях';
  const pace = introduced / days;
  if (!pace) return `📈 Новых: ${a}${left} · за ${days} дней новых не брал — прогноз появится, когда начнёшь`;
  const d = Math.ceil(left / pace);
  const end = new Date(Date.now() + d * 864e5).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', ...(d > 300 ? { year: 'numeric' } : {}) });
  const p = pace >= 10 ? Math.round(pace) : pace.toFixed(1).replace('.', ',');
  return `📈 Новых: ${a}${left} · темп ${p} в день → всё уйдёт в повторения через <b>~${d} ${plural(d, 'день', 'дня', 'дней')}</b> (к ${end})`;
}

export function fastCfg() {
  const c = { on: true, sec: 2, read: 1, ...load(FAST_KEY, {}) };
  c.sec = Math.max(1, Math.min(10, +c.sec || 2));
  c.read = Math.max(0, Math.min(4, Number.isFinite(+c.read) ? +c.read : 1));
  return c;
}
export function setFast(k, v) { save(FAST_KEY, { ...load(FAST_KEY, {}), [k]: v }); }

export function fastTimer(eligible) {
  const c = fastCfg();
  let at = null, extra = 0;
  return {
    on: !!eligible && c.on,
    start() { if (at == null) at = performance.now(); },
    read(html, answer = false) { extra += readTime(html, answer, c.read); },
    left() { const all = c.sec * 1000 + extra; return at == null ? all : Math.max(0, all - (performance.now() - at)); },
  };
}

export function markAgain(key) {
  const e = load(AGAIN_KEY, {});
  const keys = e.day === dayKey() ? e.keys : [];
  if (!keys.includes(key)) keys.push(key);
  save(AGAIN_KEY, { day: dayKey(), keys });
}
export function againToday(key) {
  const e = load(AGAIN_KEY, {});
  return e.day === dayKey() && e.keys.includes(key);
}

const GREEK = /[\u0370-\u03FF\u1F00-\u1FFF]/;
function plainText(html, answer) {
  const doc = new DOMParser().parseFromString(String(html || ''), 'text/html');
  doc.querySelectorAll('style,script').forEach((e) => e.remove());
  const hr = answer ? doc.querySelector('hr#answer') : null;
  if (hr) { let n = hr; const out = []; while ((n = n.nextSibling)) out.push(n.textContent); return out.join(' '); }
  return doc.body?.textContent || '';
}
export function readTime(html, answer = false, mul = fastCfg().read) {
  if (!mul) return 0;
  let ms = 0;
  for (const w of plainText(html, answer).split(/\s+/)) {
    const letters = [...w].filter((ch) => /[\p{L}\p{N}]/u.test(ch));
    if (!letters.length) continue;
    const slow = letters.some((ch) => GREEK.test(ch)) ? 1.5 : 1;
    ms += (letters.length * 40 + 150) * slow;
  }
  return Math.min(15000, Math.round(ms * mul));
}
const readLabel = (m) => (+m ? `×${(+m).toFixed(2).replace(/0$/, '').replace('.', ',')} · фраза из 6 слов ≈ ${(readTime('Καλημέρα σας, πώς είστε σήμερα φίλε', false, +m) / 1000).toFixed(1).replace('.', ',')} с` : 'не добавлять');

export function fastPrefsHtml() {
  const c = fastCfg();
  return `<h3>Кнопка «Отлично» на время</h3>
    <label class="row"><input type="checkbox" id="fastOn" ${c.on ? 'checked' : ''}> Показывать на повторениях</label>
    <label>Таймер: <b id="fastV">${c.sec.toFixed(1).replace('.', ',')} с</b>
      <input type="range" id="fastSec" min="1" max="10" step="0.2" value="${c.sec}">
    </label>
    <label>Время на чтение, когда нет звука: <b id="fastReadV">${readLabel(c.read)}</b>
      <input type="range" id="fastRead" min="0" max="4" step="0.25" value="${c.read}">
    </label>
    <p class="hint">Только для повторений, которые сегодня показаны впервые (не для новых и не для тех, что сегодня уже были «Снова»). Таймер стартует, когда на лицевой стороне доиграл звук, или когда перевернул карточку — что раньше. Если сторона карточки без звука, к таймеру добавляется время на чтение — тем больше, чем длиннее текст (греческий считается медленнее). Двигай ползунок под свою скорость чтения. Пока таймер идёт, свайп вправо — «Отлично», а «Хорошо» можно нажать кнопкой. Настройка общая для всех блоков Anki.</p>`;
}
export function bindFastPrefs(root) {
  root.querySelector('#fastOn').onchange = (e) => setFast('on', e.target.checked);
  root.querySelector('#fastRead').oninput = (e) => { setFast('read', +e.target.value); root.querySelector('#fastReadV').textContent = readLabel(e.target.value); };
  root.querySelector('#fastSec').oninput = (e) => { setFast('sec', +e.target.value); root.querySelector('#fastV').textContent = `${(+e.target.value).toFixed(1).replace('.', ',')} с`; };
}
