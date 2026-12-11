import { canNotify, notifier } from '../native.js';
import { pickMsg, rarityOf, msgOn } from '../cheer/cheer.js';
import { withLibs, refreshLibs, onLibs, NOTIFY_SLOTS } from '../cheer/lib.js';

const PACK_URL = new URL('./pack.json', import.meta.url).href;
const PACK_KEY = 'gt.notify.pack';
const BASE_ID = 7000;
const DAYS_AHEAD = 3;

const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

let own = load(PACK_KEY, null);
let pack = withLibs(own, NOTIFY_SLOTS);
onLibs(() => { pack = withLibs(own, NOTIFY_SLOTS); });
async function refreshPack() {
  const libs = refreshLibs();
  try {
    const r = await fetch(PACK_URL, { cache: 'no-cache' });
    if (r.ok) { own = await r.json(); save(PACK_KEY, own); pack = withLibs(own, NOTIFY_SLOTS); }
  } catch {}
  await libs;
  return pack;
}

export const notifyPack = () => pack;

export function notifyPrefs() {
  const s = load('gt.settings', {});
  return { on: s.notify !== false, times: parseTimes(s.notifyTimes ?? '19:00, 21:30'), raw: s.notifyTimes ?? '19:00, 21:30', offer: s.notifyOffer !== false };
}
export function parseTimes(str) {
  return [...String(str).matchAll(/(\d{1,2})[:.](\d{2})/g)]
    .map(([, h, m]) => [+h, +m])
    .filter(([h, m]) => h < 24 && m < 60)
    .sort((a, b) => a[0] * 60 + a[1] - (b[0] * 60 + b[1]))
    .slice(0, 6);
}

export async function notifyPermission(ask = false) {
  if (!canNotify()) return 'unavailable';
  const n = notifier();
  try {
    let p = (await n.checkPermissions()).display;
    if (p !== 'granted' && ask) p = (await n.requestPermissions()).display;
    return p;
  } catch { return 'denied'; }
}

const SLOTS_KEY = 'gt.notify.slots';
const NOTIFY_DEFAULT = { todo: { title: 'Напоминалка 🔔', body: 'Норма дня ещё не сделана.' }, done: { title: 'Норма сделана ✅', body: 'Можно отдыхать или сделать ещё круг.' } };
function slotMsg(slots, key, kind, list, at) {
  const old = slots[key];
  const cur = old && list?.find((m) => m.title === old.title && m.body === old.body);
  if (cur && msgOn(cur)) return cur;
  const m = pickMsg(kind === 'done' ? 'notifyDone' : 'notifyTodo', list, { at }) || (list?.length ? NOTIFY_DEFAULT[kind] : null);
  if (m) slots[key] = m;
  return m;
}
const decorate = (m) => ({ title: rarityOf(m) === 'e' ? `💎 ${m.title}` : rarityOf(m) === 'r' ? `✨ ${m.title}` : m.title, body: m.body });

let busy = Promise.resolve();
export function reschedule(status) {
  busy = busy.then(() => run(status)).catch(() => {});
  return busy;
}

async function run({ done }) {
  if (!canNotify()) return;
  const n = notifier();
  const pending = (await n.getPending().catch(() => ({ notifications: [] }))).notifications || [];
  const ours = pending.filter((x) => x.id >= BASE_ID && x.id < BASE_ID + 100).map((x) => ({ id: x.id }));
  if (ours.length) await n.cancel({ notifications: ours }).catch(() => {});
  const prefs = notifyPrefs();
  if (!prefs.on || !prefs.times.length) return;
  if ((await notifyPermission(false)) !== 'granted') return;
  const p = pack || (await refreshPack()) || {};
  const now = Date.now();
  const list = [];
  const ver = `v${p.version || 0}`;
  const slots = Object.fromEntries(Object.entries(load(SLOTS_KEY, {})).filter(([k]) => +k.split('|')[0] > now - 864e5 && k.split('|')[2] === ver));
  for (let d = 0; d < DAYS_AHEAD; d++) {
    prefs.times.forEach(([h, m], i) => {
      const at = new Date();
      at.setDate(at.getDate() + d);
      at.setHours(h, m, 0, 0);
      if (at.getTime() <= now + 30e3) return;
      const finished = d === 0 && done;
      if (finished && !prefs.offer) return;
      const kind = finished ? 'done' : 'todo';
      const c = slotMsg(slots, `${at.getTime()}|${kind}|${ver}`, kind, p[kind], at.getTime());
      if (!c) return;
      list.push({ id: BASE_ID + d * 10 + i, ...decorate(c), autoCancel: true, schedule: { at, allowWhileIdle: true } });
    });
  }
  save(SLOTS_KEY, slots);
  if (list.length) await n.schedule({ notifications: list });
}

export async function testNotify() {
  if ((await notifyPermission(true)) !== 'granted') return false;
  const p = pack || (await refreshPack()) || {};
  const m = pickMsg('notifyTodo', p.todo);
  const c = m ? decorate(m) : { title: 'Проверка', body: 'Уведомления работают' };
  await notifier().schedule({ notifications: [{ id: BASE_ID + 99, title: c.title, body: c.body, autoCancel: true, schedule: { at: new Date(Date.now() + 5000), allowWhileIdle: true } }] });
  return true;
}

refreshPack();

export async function clearDelivered() {
  if (!canNotify()) return;
  const n = notifier();
  const got = (await n.getDeliveredNotifications().catch(() => ({ notifications: [] }))).notifications || [];
  const ours = got.filter((x) => x.id >= BASE_ID && x.id < BASE_ID + 100);
  if (ours.length) await n.removeDeliveredNotifications({ notifications: ours }).catch(() => {});
}

let hooked = false;
export function hookTaps() {
  if (hooked || !canNotify()) return;
  hooked = true;
  notifier().addListener('localNotificationActionPerformed', () => clearDelivered()).catch?.(() => {});
  clearDelivered();
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') clearDelivered(); });
}
