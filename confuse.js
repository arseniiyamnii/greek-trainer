const KEY = 'gt.confuse';
export const CLEAR_RUN = 10;
export const PAIR_MIN = 2;

const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const save = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} };
export const choiceId = (c) => (c.key !== undefined && c.key !== null ? 'k:' + c.key : 'l:' + c.label);
const pairKey = (a, b) => (a < b ? `${a}\u0001${b}` : `${b}\u0001${a}`);

function item(m, id, c) {
  const it = (m.items[id] ||= { label: c.label, whom: c.whom || c.label, greek: !!c.greek, bad: 0, run: 0 });
  if (c.whom) it.whom = c.whom;
  return it;
}
function drop(m, id) {
  delete m.items[id];
  for (const k of Object.keys(m.pairs)) if (k.split('\u0001').includes(id)) delete m.pairs[k];
}

export function noteAnswer(modeId, asked, ok, picked) {
  if (!asked) return null;
  const all = load();
  const m = (all[modeId] ||= { items: {}, pairs: {} });
  const a = choiceId(asked);
  const now = Date.now();
  let hot = false;
  if (ok) {
    const it = m.items[a];
    if (it && ++it.run >= CLEAR_RUN) drop(m, a);
  } else {
    const ia = item(m, a, asked);
    ia.bad++; ia.run = 0; ia.last = now;
    for (const p of picked || []) {
      const b = choiceId(p);
      if (b === a) continue;
      const ib = item(m, b, p);
      ib.bad++; ib.run = 0; ib.last = now;
      const pr = (m.pairs[pairKey(a, b)] ||= { n: 0 });
      pr.n++; pr.last = now;
      if (pr.n >= PAIR_MIN) hot = true;
    }
  }
  if (!Object.keys(m.items).length) delete all[modeId];
  save(all);
  return hot ? groupOf(m, a) : null;
}

function groupOf(m, start) {
  const seen = new Set([start]);
  const todo = [start];
  while (todo.length) {
    const x = todo.pop();
    for (const [k, p] of Object.entries(m.pairs)) {
      if (p.n < PAIR_MIN) continue;
      const [u, v] = k.split('\u0001');
      const y = u === x ? v : v === x ? u : null;
      if (y && !seen.has(y) && m.items[y]) { seen.add(y); todo.push(y); }
    }
  }
  if (seen.size < 2) return null;
  return [...seen].map((id) => ({ id, ...m.items[id] })).filter((x) => x.whom).sort((x, y) => y.bad - x.bad);
}

export function groups(modeId) {
  const m = load()[modeId];
  if (!m) return [];
  const done = new Set();
  const out = [];
  for (const id of Object.keys(m.items)) {
    if (done.has(id)) continue;
    const g = groupOf(m, id);
    if (!g) continue;
    g.forEach((x) => done.add(x.id));
    out.push(g);
  }
  return out;
}
export function backlog(modeId) {
  const m = load()[modeId];
  return m ? Object.entries(m.items).map(([id, x]) => ({ id, ...x })).sort((a, b) => b.bad - a.bad) : [];
}
export const confuseModes = () => Object.keys(load());
