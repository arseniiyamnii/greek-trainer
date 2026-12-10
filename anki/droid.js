const PKG = 'com.ichi2.anki';
const BASE = `content://${PKG}.flashcards`;

export const plugin = () => globalThis.Capacitor?.Plugins?.Content || null;

export class DroidError extends Error {}

const LOG = 'gt.anki.cardlog';
const LOG_MAX = 1000;
const readLog = () => { try { return JSON.parse(localStorage.getItem(LOG) || '[]'); } catch { return []; } };
const writeLog = (a) => { try { localStorage.setItem(LOG, JSON.stringify(a.slice(-LOG_MAX))); } catch {} };
export const cardLog = readLog;
export function logShow(rec) {
  const a = readLog();
  const id = Date.now();
  a.push({ id, ...rec });
  writeLog(a);
  return id;
}
export function logPatch(id, o) {
  if (!id) return;
  const a = readLog();
  const r = a.findLast((x) => x.id === id);
  if (!r) return;
  Object.assign(r, o);
  writeLog(a);
}
try { localStorage.removeItem('gt.anki.trace'); } catch {}
const key = (c) => `${c.nid}:${c.ord}`;

function wrap(e) {
  const m = String(e?.message || e);
  if (/SecurityException|permission/i.test(m)) return new DroidError('AnkiDroid не дал доступ. Разреши приложению «Учёба» доступ к базе AnkiDroid (кнопка ниже или Настройки Android → Приложения → Учёба → Разрешения).');
  if (/storage is not configured|NullPointer|Unknown URI|Failed to find provider|IllegalArgument.*Unknown/i.test(m)) return new DroidError('AnkiDroid не отвечает. Открой AnkiDroid один раз, чтобы он загрузил коллекцию, и вернись.');
  return new DroidError('AnkiDroid: ' + m);
}

async function q(path, opts = {}) {
  try { return (await plugin().query({ uri: `${BASE}/${path}`, ...opts })).rows; } catch (e) { throw wrap(e); }
}

export async function status() {
  const p = plugin();
  if (!p) return { native: false };
  const r = await p.appInfo({ package: PKG });
  return { native: true, installed: r.installed, version: r.version, permission: r.permission };
}

export async function requestAccess() {
  return (await plugin().requestAnkiPermission()).permission;
}

let deckIds = [];
export async function decks() {
  const rows = await q('decks');
  deckIds = rows.map((r) => String(r.deck_id));
  return rows.map((r) => {
    let c = [0, 0, 0];
    try { c = JSON.parse(r.deck_count); } catch {}
    return { id: String(r.deck_id), name: r.deck_name, dyn: r.deck_dyn === '1' || r.deck_dyn === 'true', learn: +c[0] || 0, review: +c[1] || 0, new: +c[2] || 0 };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

export async function queue(did, limit = 1) {
  const rows = await q('schedule', { selection: 'limit=?,deckID=?', selectionArgs: [String(limit), String(did)] });
  return rows.map((r) => {
    let times = [];
    try { times = JSON.parse(r.next_review_times); } catch {}
    return { nid: String(r.note_id), ord: String(r.ord), buttons: +r.button_count || 4, times };
  });
}
export async function next(did) { return (await queue(did, 1))[0] || null; }

export async function card(nid, ord) {
  const rows = await q(`notes/${nid}/cards/${ord}`, { projection: ['question', 'answer', 'deck_id', 'card_name'] });
  return rows[0] || null;
}

async function upd(values) {
  try { return (await plugin().update({ uri: `${BASE}/schedule`, values })).count; } catch (e) { throw wrap(e); }
}
export async function cardState(c) {
  const s = `nid:${c.nid} card:${+c.ord + 1}`;
  const has = async (x) => (await countNotes(`${s} ${x}`)) > 0;
  const cat = await has('is:new') ? 'new' : await has('is:learn') ? 'learn' : await has('is:review') ? 'review' : await has('is:suspended') ? 'suspended' : await has('is:buried') ? 'buried' : '?';
  return { cat, due: await has('is:due'), today: await has('rated:1') };
}
async function selectDeck(id) {
  try { return (await plugin().update({ uri: `${BASE}/selected_deck`, values: { deck_id: String(id) } })).count; } catch (e) { throw wrap(e); }
}
async function resetQueue() {
  const cur = String((await q('selected_deck'))[0]?.deck_id ?? '');
  if (!deckIds.length) await decks();
  const alt = deckIds.find((x) => x !== cur);
  if (!cur || !alt) return false;
  await selectDeck(alt);
  await selectDeck(cur);
  return true;
}
export async function answer(c, ease, ms, rid) {
  let reset = null;
  try { reset = await resetQueue(); } catch (e) { reset = String(e.message || e).slice(0, 80); }
  logPatch(rid, { sentAt: Date.now(), reset });
  const n = await upd({ note_id: c.nid, ord: c.ord, answer_ease: String(ease), time_taken: String(Math.max(0, Math.round(ms))) });
  let after = null;
  try { after = await cardState(c); } catch {}
  logPatch(rid, { applied: n, after });
  return n;
}
export const bury = (c, rid) => { logPatch(rid, { buried: Date.now() }); return upd({ note_id: c.nid, ord: c.ord, buried: '1' }); };

export const openApp = () => plugin().launch({ package: PKG });
export const sync = () => plugin().launch({ package: PKG, action: `${PKG}.DO_SYNC` });

export async function noteInfo(nid) {
  const rows = await q(`notes/${nid}`, { projection: ['mid', 'flds'] });
  return rows[0] ? { mid: String(rows[0].mid), fields: rows[0].flds.split('\x1f') } : { mid: null, fields: [] };
}

const cssCache = new Map();
export async function modelCss(mid) {
  if (!mid) return '';
  if (!cssCache.has(mid)) {
    const rows = await q(`models/${mid}`, { projection: ['css'] });
    cssCache.set(mid, rows[0]?.css || '');
  }
  return cssCache.get(mid);
}

export async function countNotes(search) {
  return (await q('notes', { projection: ['_id'], selection: search })).length;
}
export const deckSearch = (names) => {
  const one = (n) => `deck:"${n.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\*/g, '\\*').replace(/_/g, '\\_')}"`;
  return names.length ? `(${names.map(one).join(' OR ')})` : '';
};
export async function isFreshReview(c) {
  return (await countNotes(`nid:${c.nid} card:${+c.ord + 1} is:review -rated:1:1`)) > 0;
}
