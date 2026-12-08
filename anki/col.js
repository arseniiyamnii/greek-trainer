import { pb, pbStr, pbInt, pbFloat, pbFloats, pbPatchInts } from './proto.js';
import { answerFsrs, answerSm2 } from './sched.js';

const td = new TextDecoder(), te = new TextEncoder();
const CHUNK = 250;

export class NeedFullSync extends Error {}

export function strip(html) {
  return String(html ?? '').replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').trim();
}

export async function sortAndCsum(values, sortIdx) {
  const sfld = strip(values[sortIdx] ?? '');
  const h = new Uint8Array(await crypto.subtle.digest('SHA-1', te.encode(strip(values[0] ?? ''))));
  return { sfld, csum: ((h[0] << 24) >>> 0) + (h[1] << 16) + (h[2] << 8) + h[3] };
}

export function guid() {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!#$%&()*+,-./:;<=>?@[]^_`{|}~';
  let s = '';
  for (let i = 0; i < 10; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

const CLOZE = /\{\{c(\d+)::([\s\S]*?)(?:::([\s\S]*?))?\}\}/g;

function clozeText(text, n, answer) {
  return text.replace(CLOZE, (_, num, body, hint) => {
    if (+num !== n) return body;
    if (answer) return `<span class="cloze">${body}</span>`;
    return `<span class="cloze">[${hint ? hint : '…'}]</span>`;
  });
}

export function clozeNumbers(fields) {
  const s = new Set();
  for (const f of fields) for (const m of String(f).matchAll(CLOZE)) s.add(+m[1]);
  return [...s].sort((a, b) => a - b);
}

function furigana(text, mode) {
  return text.replace(/ ?([^ >]+?)\[(.+?)\]/g, (_, base, read) => {
    if (mode === 'kana') return read;
    if (mode === 'kanji') return base;
    return `<ruby><rb>${base}</rb><rt>${read}</rt></ruby>`;
  });
}

export function renderTemplate(fmt, ctx, side) {
  let s = fmt;
  for (let i = 0; i < 8; i++) {
    const before = s;
    s = s.replace(/\{\{([#^])([^}]+)\}\}([\s\S]*?)\{\{\/\2\}\}/g, (_, kind, name, inner) => {
      const has = !!strip(ctx.fields[name.trim()] ?? '') || (name.trim().startsWith('cloze:') && clozeNumbers([ctx.fields[name.trim().slice(6)] ?? '']).includes(ctx.cloze));
      return (kind === '#') === has ? inner : '';
    });
    if (s === before) break;
  }
  return s.replace(/\{\{([^}]+)\}\}/g, (_, spec) => {
    const parts = spec.split(':').map((x) => x.trim());
    const name = parts.pop();
    const filters = parts;
    let v;
    if (name === 'FrontSide') v = side === 'a' ? ctx.front || '' : '';
    else if (name === 'Tags') v = ctx.tags;
    else if (name === 'Deck') v = ctx.deck;
    else if (name === 'Subdeck') v = ctx.deck.split('::').pop();
    else if (name === 'Card') v = ctx.card;
    else if (name === 'Type') v = ctx.notetype;
    else if (name === 'CardFlag') v = ctx.flag ? `flag${ctx.flag}` : '';
    else v = ctx.fields[name] ?? '';
    for (const f of filters.reverse()) {
      if (f === 'text') v = strip(v);
      else if (f === 'cloze') v = clozeText(v, ctx.cloze, side === 'a');
      else if (f === 'type') v = '';
      else if (f === 'furigana' || f === 'kana' || f === 'kanji') v = furigana(v, f);
      else if (f === 'hint') v = v ? `<details class="hint"><summary>Подсказка</summary>${v}</details>` : '';
      else if (f.startsWith('tts')) v = '';
    }
    return v;
  });
}

export class Col {
  constructor(db) { this.db = db; this.onChange = () => {}; this._decks = null; }

  all(sql, p = []) { return this.db.all(sql, p); }
  one(sql, p = []) { return this.all(sql, p)[0]; }
  val(sql, p = []) { const r = this.one(sql, p); return r ? Object.values(r)[0] : undefined; }
  run(sql, p = []) { this.db.run(sql, p); }

  get meta() { return this.one('select crt, mod, scm, usn, ls from col'); }
  touch() { this.run('update col set mod=?', [Date.now()]); this._decks = null; this.onChange(); }

  config(key, def) {
    const v = this.val('select val from config where KEY=?', [key]);
    if (v === undefined) return def;
    try { return JSON.parse(typeof v === 'string' ? v : td.decode(v)); } catch { return def; }
  }
  setConfig(key, value) {
    this.run('insert or replace into config (KEY, usn, mtime_secs, val) values (?, -1, ?, ?)', [key, Math.floor(Date.now() / 1000), te.encode(JSON.stringify(value))]);
  }

  timing() {
    const roll = this.config('rollover', 4);
    const dayNum = (ms) => { const d = new Date(ms - roll * 3600e3); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); };
    const now = Date.now();
    const d = new Date(now - roll * 3600e3);
    return { today: dayNum(now) - dayNum(this.meta.crt * 1000), dayStart: new Date(d.getFullYear(), d.getMonth(), d.getDate(), roll).getTime(), nowMs: now };
  }

  decks() {
    if (this._decks) return this._decks;
    const list = this.all('select id, name, kind from decks').map((d) => {
      const k = pb(d.kind);
      const normal = k[1] ? pb(k[1][0]) : null;
      return { id: d.id, name: d.name.split('\x1f').join('::'), confId: normal ? pbInt(normal, 1, 1) : 0, filtered: !normal };
    }).sort((a, b) => a.name.localeCompare(b.name));
    const visible = list.filter((d) => !(d.id === 1 && list.length > 1 && !this.val('select 1 from cards where did=1 or odid=1 limit 1')));
    return (this._decks = visible);
  }
  deck(id) { return this.decks().find((d) => d.id === id); }

  deckConf(confId) {
    const row = this.one('select config from deck_config where id=?', [confId]) || this.one('select config from deck_config order by id limit 1');
    const f = pb(row?.config);
    return {
      learnSteps: f[1] ? pbFloats(f, 1) : [1, 10], relearnSteps: f[2] ? pbFloats(f, 2) : [10],
      w5: pbFloats(f, 5), w6: pbFloats(f, 6),
      newPerDay: pbInt(f, 9, 20), revPerDay: pbInt(f, 10, 200),
      initialEase: pbFloat(f, 11, 2.5), easyMult: pbFloat(f, 12, 1.3), hardMult: pbFloat(f, 13, 1.2),
      lapseMult: pbFloat(f, 14, 0), ivlMult: pbFloat(f, 15, 1), maxIvl: pbInt(f, 16, 36500),
      minLapseIvl: pbInt(f, 17, 1), gradGood: pbInt(f, 18, 1), gradEasy: pbInt(f, 19, 4),
      desiredRetention: pbFloat(f, 37, 0.9),
    };
  }

  notetype(id) {
    this._nt ||= new Map();
    if (this._nt.has(id)) return this._nt.get(id);
    const nt = this.one('select id, name, config from notetypes where id=?', [id]);
    if (!nt) return null;
    const c = pb(nt.config);
    const fields = this.all('select name from fields where ntid=? order by ord', [id]).map((r) => r.name);
    const templates = this.all('select ord, name, config from templates where ntid=? order by ord', [id]).map((t) => {
      const tc = pb(t.config);
      return { ord: t.ord, name: t.name, qfmt: pbStr(tc, 1), afmt: pbStr(tc, 2) };
    });
    const out = { id, name: nt.name, kind: pbInt(c, 1), sortIdx: pbInt(c, 2), css: pbStr(c, 3), fields, templates };
    this._nt.set(id, out);
    return out;
  }
  notetypes() { return this.all('select id from notetypes').map((r) => this.notetype(r.id)).sort((a, b) => a.name.localeCompare(b.name)); }

  deckIds(did) {
    const me = this.decks().find((d) => d.id === did);
    if (!me) return [did];
    return this.all('select id, name from decks').filter((d) => { const n = d.name.split('\x1f').join('::'); return n === me.name || n.startsWith(me.name + '::'); }).map((d) => d.id);
  }

  counts(did) {
    const { today, dayStart, nowMs } = this.timing();
    const ids = this.deckIds(did).join(',');
    const conf = this.deckConf(this.deck(did)?.confId || 1);
    const cutoff = Math.floor(nowMs / 1000) + this.config('collapseTime', 1200);
    const learn = this.val(`select count() from cards where did in (${ids}) and ((queue=1 and due<=?) or (queue=3 and due<=?))`, [cutoff, today]);
    const revDue = this.val(`select count() from cards where did in (${ids}) and queue=2 and due<=?`, [today]);
    const newAvail = this.val(`select count() from cards where did in (${ids}) and queue=0`);
    const introduced = this.val(`select count(distinct r.cid) from revlog r join cards c on c.id=r.cid where c.did in (${ids}) and r.id>=? and r.type=0 and r.lastIvl=0`, [dayStart]);
    const reviewed = this.val(`select count() from revlog r join cards c on c.id=r.cid where c.did in (${ids}) and r.id>=? and r.type=1`, [dayStart]);
    const total = this.val(`select count() from cards where did in (${ids})`);
    let fresh = Math.min(newAvail, Math.max(0, conf.newPerDay - introduced));
    if (this.newCap != null) fresh = Math.min(fresh, Math.max(0, this.newCap - this.introducedToday()));
    return { learn, review: Math.min(revDue, Math.max(0, conf.revPerDay - reviewed)), new: fresh, total };
  }
  introducedToday() {
    return this.val('select count(distinct cid) from revlog where id>=? and type=0 and lastIvl=0', [this.timing().dayStart]);
  }

  nextCard(did, skip = 0) {
    const { today, nowMs } = this.timing();
    const ids = this.deckIds(did).join(',');
    const nowS = Math.floor(nowMs / 1000);
    const c = this.counts(did);
    const q = (sql, p = []) => this.one(`select * from cards where did in (${ids}) and id<>? and ${sql}`, [skip, ...p]);
    return q('queue=1 and due<=? order by due limit 1', [nowS])
      || (c.review > 0 && q('queue=2 and due<=? order by due, random() limit 1', [today]))
      || q('queue=3 and due<=? order by due limit 1', [today])
      || (c.new > 0 && q('queue=0 order by due, ord limit 1'))
      || q('queue=1 and due<=? order by due limit 1', [nowS + this.config('collapseTime', 1200)])
      || null;
  }

  ctxFor(card) {
    const t = this.timing();
    const deck = this.deck(card.odid || card.did) || { confId: 1 };
    const last = this.val('select max(id) from revlog where cid=?', [card.id]);
    return { ...t, conf: this.deckConf(deck.confId), lastReviewSecs: last ? Math.floor(last / 1000) : 0 };
  }
  get useFsrs() { return !!this.config('fsrs', false); }

  answer(card, rating, takenMs) {
    const ctx = this.ctxFor(card);
    const { card: c, revlog } = (this.useFsrs ? answerFsrs : answerSm2)(card, rating, ctx);
    const nowS = Math.floor(ctx.nowMs / 1000);
    const lastIvl = card.type === 2 ? card.ivl : card.type === 0 ? 0 : -Math.max(0, nowS - ctx.lastReviewSecs);
    let id = ctx.nowMs;
    while (this.val('select 1 from revlog where id=?', [id])) id++;
    this.run('update cards set type=?, queue=?, due=?, ivl=?, factor=?, reps=?, lapses=?, left=?, data=?, mod=?, usn=-1 where id=?',
      [c.type, c.queue, c.due, c.ivl, c.factor, c.reps, c.lapses, c.left, c.data, nowS, card.id]);
    this.run('insert into revlog (id, cid, usn, ease, ivl, lastIvl, factor, time, type) values (?, ?, -1, ?, ?, ?, ?, ?, ?)',
      [id, card.id, rating, revlog.ivl, lastIvl, revlog.factor, Math.min(takenMs, 60000), revlog.type]);
    this.touch();
    return { card: c, undo: { card, revlogId: id } };
  }

  undo(u) {
    const c = u.card;
    this.run('update cards set type=?, queue=?, due=?, ivl=?, factor=?, reps=?, lapses=?, left=?, data=?, mod=?, usn=-1 where id=?',
      [c.type, c.queue, c.due, c.ivl, c.factor, c.reps, c.lapses, c.left, c.data, Math.floor(Date.now() / 1000), c.id]);
    this.run('delete from revlog where id=? and usn=-1', [u.revlogId]);
    this.touch();
  }

  render(card) {
    const note = this.one('select * from notes where id=?', [card.nid]);
    const nt = this.notetype(note.mid);
    const vals = note.flds.split('\x1f');
    const fields = Object.fromEntries(nt.fields.map((n, i) => [n, vals[i] ?? '']));
    const tpl = nt.kind === 1 ? nt.templates[0] : nt.templates.find((t) => t.ord === card.ord) || nt.templates[0];
    const ctx = { fields, cloze: card.ord + 1, tags: note.tags.trim(), deck: this.deck(card.did)?.name || '', card: tpl.name, notetype: nt.name, flag: card.flags & 7 };
    const q = renderTemplate(tpl.qfmt, ctx, 'q');
    ctx.front = q.replace(/\[sound:[^\]]+\]/g, '');
    return { q, a: renderTemplate(tpl.afmt, ctx, 'a'), css: nt.css };
  }

  async addNote(ntid, did, values, tags = '') {
    const nt = this.notetype(ntid);
    const now = Date.now();
    let nid = now;
    while (this.val('select 1 from notes where id=?', [nid])) nid++;
    const { sfld, csum } = await sortAndCsum(values, nt.sortIdx);
    this.run(`insert into notes (id, guid, mid, mod, usn, tags, flds, sfld, csum, flags, data) values (?, ?, ?, ?, -1, ?, ?, ?, ?, 0, '')`,
      [nid, guid(), ntid, Math.floor(now / 1000), tags ? ` ${tags.trim()} ` : '', values.join('\x1f'), sfld, csum]);
    const pos = this.config('nextPos', 1);
    let cid = nid;
    const fields = Object.fromEntries(nt.fields.map((n, i) => [n, values[i] ?? '']));
    const ords = nt.kind === 1 ? clozeNumbers(values).map((n) => n - 1) : nt.templates.filter((t) => strip(renderTemplate(t.qfmt, { fields, cloze: 1, tags: '', deck: '', card: '', notetype: '' }, 'q').replace(/\{\{[^}]*\}\}/g, ''))).map((t) => t.ord);
    for (const ord of ords) {
      while (this.val('select 1 from cards where id=?', [cid])) cid++;
      this.run(`insert into cards (id, nid, did, ord, mod, usn, type, queue, due, ivl, factor, reps, lapses, left, odue, odid, flags, data) values (?, ?, ?, ?, ?, -1, 0, 0, ?, 0, 0, 0, 0, 0, 0, 0, 0, '{}')`,
        [cid, nid, did, ord, Math.floor(now / 1000), pos]);
      cid++;
    }
    this.setConfig('nextPos', pos + 1);
    this.touch();
    return { nid, cards: ords.length };
  }

  pendingCount() {
    return ['cards', 'notes', 'revlog', 'graves'].reduce((s, t) => s + this.val(`select count() from ${t} where usn=-1`), 0);
  }

  async normalSync(client, log = () => {}) {
    const local = this.meta;
    const remote = await client.meta();
    if (!remote.cont) throw new Error(remote.msg || 'Сервер отказал в синхронизации');
    if (remote.mod === local.mod) { log('без изменений'); return { kind: 'none', msg: remote.msg }; }
    if (remote.scm !== local.scm) throw new NeedFullSync(remote.empty ? 'на сервере пусто' : 'коллекция на сервере заменена целиком');
    const lnewer = local.mod > remote.mod;
    const susn = remote.usn;
    this.run('begin');
    try {
      const rg = await client.start(local.usn, lnewer);
      const lg = { cards: [], notes: [], decks: [] };
      for (const g of this.all('select oid, type from graves where usn=-1')) [lg.cards, lg.notes, lg.decks][g.type].push(g.oid);
      this.run('update graves set usn=? where usn=-1', [susn]);
      if (lg.cards.length + lg.notes.length + lg.decks.length) await client.applyGraves(lg);
      if (rg.decks.length) throw new NeedFullSync('на сервере удалены колоды');
      for (const id of rg.notes) { this.run('delete from notes where id=?', [+id]); this.run('insert or ignore into graves values (?, 1, ?)', [+id, susn]); }
      for (const id of rg.cards) { this.run('delete from cards where id=?', [+id]); this.run('insert or ignore into graves values (?, 0, ?)', [+id, susn]); }
      log(`удалений: ↑${lg.cards.length + lg.notes.length} ↓${rg.cards.length + rg.notes.length}`);

      if (this.val('select (select count() from decks where usn=-1)+(select count() from notetypes where usn=-1)+(select count() from deck_config where usn=-1)')) throw new NeedFullSync('локально изменены колоды или типы записей');
      const tags = this.all('select tag from tags where usn=-1').map((r) => r.tag);
      const rc = await client.applyChanges({ models: [], decks: [[], []], tags });
      if (rc.models.length || rc.decks[1].length) throw new NeedFullSync('на сервере изменены типы записей или настройки колод');
      for (const d of rc.decks[0]) this.mergeDeck(d);
      for (const t of rc.tags) this.run('insert or replace into tags (tag, usn, collapsed, config) values (?, ?, 0, null)', [t, susn]);
      this.run('update tags set usn=? where usn=-1', [susn]);

      let got = 0;
      for (;;) {
        const ch = await client.chunk();
        for (const r of ch.revlog || []) this.run('insert or ignore into revlog values (?, ?, ?, ?, ?, ?, ?, ?, ?)', r);
        for (const c of ch.cards || []) {
          const ex = this.one('select usn, mod from cards where id=?', [c[0]]);
          if (!ex || ex.usn !== -1 || ex.mod < c[4]) this.run('insert or replace into cards values (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', c);
        }
        for (const n of ch.notes || []) {
          const ex = this.one('select usn, mod from notes where id=?', [n[0]]);
          if (!ex || ex.usn !== -1 || ex.mod < n[3]) {
            const nt = this.notetype(n[2]);
            if (!nt) throw new NeedFullSync('пришла запись незнакомого типа');
            const { sfld, csum } = await sortAndCsum(n[6].split('\x1f'), nt.sortIdx);
            this.run('insert or replace into notes values (?,?,?,?,?,?,?,?,?,?,?)', [n[0], n[1], n[2], n[3], n[4], n[5], n[6], sfld, csum, n[9], n[10]]);
          }
        }
        got += (ch.revlog || []).length + (ch.cards || []).length + (ch.notes || []).length;
        if (ch.done) break;
      }

      const ids = {
        revlog: this.all('select id from revlog where usn=-1').map((r) => r.id),
        cards: this.all('select id from cards where usn=-1').map((r) => r.id),
        notes: this.all('select id from notes where usn=-1').map((r) => r.id),
      };
      let sent = 0;
      for (;;) {
        const take = { revlog: [], cards: [], notes: [] };
        let left = CHUNK;
        while (left > 0) {
          const before = left;
          for (const k of ['revlog', 'notes', 'cards']) if (ids[k].length && left > 0) { take[k].push(ids[k].pop()); left--; }
          if (left === before) break;
        }
        const done = left > 0;
        const chunk = { done };
        const q = (t, cols, list) => list.map((id) => this.db.rows(`select ${cols} from ${t} where id=?`, [id])[0]);
        if (take.revlog.length) chunk.revlog = q('revlog', `id,cid,${susn},ease,ivl,lastIvl,factor,time,type`, take.revlog);
        if (take.cards.length) chunk.cards = q('cards', `id,nid,did,ord,mod,${susn},type,queue,due,ivl,factor,reps,lapses,left,odue,odid,flags,data`, take.cards);
        if (take.notes.length) chunk.notes = q('notes', `id,guid,mid,mod,${susn},tags,flds,'','',flags,data`, take.notes);
        for (const k of ['revlog', 'cards', 'notes']) if (take[k].length) this.run(`update ${k} set usn=? where id in (${take[k].join(',')})`, [susn]);
        await client.applyChunk(chunk);
        sent += take.revlog.length + take.cards.length + take.notes.length;
        if (done) break;
      }
      log(`получено ${got}, отправлено ${sent}`);

      const cnt = (t) => this.val(`select count() from ${t}`);
      const sc = await client.sanityCheck([[0, 0, 0], cnt('cards'), cnt('notes'), cnt('revlog'), cnt('graves'), cnt('notetypes'), cnt('decks'), cnt('deck_config')]);
      if (sc.status !== 'ok') throw new NeedFullSync('проверка целостности не сошлась с сервером');
      const mod = await client.finish();
      this.run('update col set ls=?, usn=?, mod=?', [mod, susn + 1, mod]);
      this.run('commit');
      this._decks = null; this._nt = null;
      this.onChange();
      return { kind: 'normal', got, sent, msg: remote.msg };
    } catch (e) {
      try { this.run('rollback'); } catch {}
      this._decks = null; this._nt = null;
      await client.abort();
      throw e;
    }
  }

  mergeDeck(d) {
    const ex = this.one('select name, mtime_secs, common, kind from decks where id=?', [d.id]);
    if (!ex || d.dyn) throw new NeedFullSync('на сервере новая или фильтрованная колода');
    if (ex.mtime_secs > d.mod) return;
    const kind = pb(ex.kind);
    const confId = kind[1] ? pbInt(pb(kind[1][0]), 1, 1) : 0;
    if (confId !== d.conf) throw new NeedFullSync('у колоды сменились настройки');
    const common = pbPatchInts(ex.common, {
      1: d.collapsed ? 1 : 0, 2: d.browserCollapsed ? 1 : 0,
      3: d.newToday[0], 4: d.newToday[1], 5: d.revToday[1], 6: d.lrnToday[1], 7: d.timeToday[1],
    });
    this.run('update decks set name=?, mtime_secs=?, usn=?, common=? where id=?', [d.name.split('::').join('\x1f'), d.mod, d.usn, common, d.id]);
  }

  prepareUpload() {
    this.run('delete from graves');
    for (const t of ['notes', 'cards', 'revlog', 'decks', 'deck_config', 'notetypes', 'tags']) this.run(`update ${t} set usn=0 where usn=-1`);
    const now = Date.now();
    this.run('update col set usn=usn+1, scm=?, mod=?, ls=?', [now, now, now]);
  }
}
