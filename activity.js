const KEY = 'gt.activity';
const KEEP_DAYS = 120;
const IDLE_MS = 60000;
const pad2 = (n) => String(n).padStart(2, '0');
export const actDay = (d = new Date()) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const save = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} };

function bucket(all, kind, id) {
  const k = actDay();
  const day = (all[k] ||= {});
  const g = (day[kind] ||= {});
  return (g[id] ||= { n: 0, ok: 0, ms: 0 });
}
function prune(all) {
  const lim = new Date(); lim.setDate(lim.getDate() - KEEP_DAYS);
  const cut = actDay(lim);
  for (const k of Object.keys(all)) if (k < cut) delete all[k];
}

let last = 0;
export function touch() { last = Date.now(); }
export function logAnswer(modeId, ok) {
  const now = Date.now();
  const gap = last ? now - last : 0;
  last = now;
  const all = load();
  const b = bucket(all, 'm', modeId);
  b.n++;
  if (ok) b.ok++;
  b.ms += gap > 0 && gap <= IDLE_MS ? gap : Math.min(gap, 8000);
  prune(all);
  save(all);
}
export function logCard(accId, ms, ok) {
  const all = load();
  const b = bucket(all, 'a', accId);
  b.n++;
  if (ok) b.ok++;
  b.ms += Math.max(0, Math.min(ms, IDLE_MS));
  save(all);
}

export function activity() { return load(); }
export function dayTotals(day) {
  const t = { ms: 0, n: 0, ok: 0, pwaMs: 0, ankiMs: 0, pwaN: 0, ankiN: 0 };
  for (const [kind, g] of Object.entries(day || {})) {
    if (kind !== 'm' && kind !== 'a') continue;
    for (const b of Object.values(g || {})) {
      t.ms += b.ms || 0; t.n += b.n || 0; t.ok += b.ok || 0;
      if (kind === 'm') { t.pwaMs += b.ms || 0; t.pwaN += b.n || 0; } else { t.ankiMs += b.ms || 0; t.ankiN += b.n || 0; }
    }
  }
  return t;
}
export function pastDays(n, from = new Date()) {
  const out = [];
  const d = new Date(from);
  for (let i = 0; i < n; i++) { d.setDate(d.getDate() - 1); out.push(actDay(d)); }
  return out;
}
export function seedFromAnki() {
  const all = load();
  const day = actDay();
  if (all[day]?.seeded) return;
  let times = {}, again = {}, accs = [];
  try { times = JSON.parse(localStorage.getItem('gt.anki.time')) || {}; again = JSON.parse(localStorage.getItem('gt.anki.again')) || {}; accs = JSON.parse(localStorage.getItem('gt.anki.accounts')) || []; } catch {}
  const d = new Date(), ak = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  const dd = (all[day] ||= {});
  dd.seeded = 1;
  for (const [id, e] of Object.entries(times)) {
    if (!e || e.day !== ak || !e.ms?.length || dd.a?.[id] || !accs.some((x) => x.id === id)) continue;
    const bad = again.day === ak ? (again.keys || []).filter((k) => k.startsWith(id + ':')).length : 0;
    (dd.a ||= {})[id] = { n: e.ms.length, ok: Math.max(0, e.ms.length - bad), ms: e.ms.reduce((s, v) => s + Math.min(v, IDLE_MS), 0) };
  }
  save(all);
}
