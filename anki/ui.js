import { Db } from './db.js';
import { Col, NeedFullSync } from './col.js';
import { SyncClient, SyncError, ANKIWEB, nativeHttp } from './sync.js';
import { previewIntervals } from './sched.js';
import { accounts, account, saveAccounts, updateAccount, getCol, putCol, deleteAccountData } from './store.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cols = new Map();
const saveTimers = new Map();
let ui = null;
let busy = false;

function dark() { return matchMedia('(prefers-color-scheme: dark)').matches; }

async function openCol(acc) {
  if (cols.has(acc.id)) return cols.get(acc.id);
  const bytes = await getCol(acc.id);
  if (!bytes) return null;
  return attach(acc.id, new Col(await Db.open(bytes)));
}
function attach(id, col) {
  const old = cols.get(id);
  if (old && old !== col) try { old.db.close(); } catch {}
  col.onChange = () => schedulePersist(id);
  cols.set(id, col);
  return col;
}
function schedulePersist(id, ms = 1500) {
  clearTimeout(saveTimers.get(id));
  saveTimers.set(id, setTimeout(() => persist(id), ms));
}
async function persist(id) {
  clearTimeout(saveTimers.get(id));
  saveTimers.delete(id);
  const col = cols.get(id);
  if (col) await putCol(id, col.db.export());
  cacheCounts(id);
}
function cacheCounts(id) {
  const col = cols.get(id);
  if (!col) return;
  try {
    const roots = col.decks().filter((d) => !d.filtered && !d.name.includes('::'));
    const t = { new: 0, learn: 0, review: 0 };
    for (const d of roots) { const c = col.counts(d.id); t.new += c.new; t.learn += c.learn; t.review += c.review; }
    updateAccount(id, { counts: t, pending: col.pendingCount() });
  } catch {}
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') for (const id of saveTimers.keys()) persist(id);
});
window.__beforeNativeReload = () => Promise.all([...saveTimers.keys()].map((id) => persist(id)));

function client(acc) {
  const c = new SyncClient(acc.server || ANKIWEB, acc.hkey || '');
  c.onEndpoint = (base) => updateAccount(acc.id, { server: base });
  return c;
}

const transportOk = (acc) => !!nativeHttp() || (acc.server && !/ankiweb\.net/.test(acc.server));

export function render(parts, ctx) {
  ui = ctx;
  const [id, viewName, arg] = parts;
  if (!id || id === 'new') return renderNew();
  const acc = account(id);
  if (!acc) { ctx.view.innerHTML = '<p>Такого Anki-блока нет.</p><a class="btnlink" href="#/hub">К выбору</a>'; ctx.title('Anki'); return; }
  ctx.title(acc.name);
  ctx.settings(`#/anki/${acc.id}/settings`);
  if (viewName === 'study') return renderStudy(acc, +arg);
  if (viewName === 'add') return renderAdd(acc);
  if (viewName === 'settings') return renderSettings(acc);
  if (viewName === 'login') return renderLogin(acc);
  return renderDecks(acc);
}

function formRow(label, html) { return `<label>${label}${html}</label>`; }

function renderNew() {
  ui.title('Подключить Anki');
  ui.settings(null);
  const noNative = !nativeHttp();
  ui.view.innerHTML = `<div class="settings anki-form">
    ${noNative ? '<p class="warn">Синхронизация с AnkiWeb работает только в приложении «Учёба» на телефоне: обычный браузер её блокирует (CORS). Здесь можно подключиться только к своему серверу синхронизации.</p>' : ''}
    ${formRow('Название блока', '<input id="aName" placeholder="Анки греческий" autocomplete="off">')}
    ${formRow('Логин AnkiWeb (email)', '<input id="aUser" type="email" autocomplete="username" autocapitalize="off">')}
    ${formRow('Пароль', '<input id="aPass" type="password" autocomplete="current-password">')}
    <details><summary>Сервер синхронизации</summary>${formRow('Адрес', `<input id="aServer" value="${ANKIWEB}" autocapitalize="off">`)}<p class="hint">Оставь AnkiWeb, если не держишь свой сервер.</p></details>
    <p class="hint">Пароль не сохраняется: приложение хранит только ключ входа, как AnkiDroid.</p>
    <button class="wide" id="aGo">Подключить и скачать колоды</button>
    <p class="hint" id="aMsg"></p>
  </div>`;
  const msg = (t) => { ui.view.querySelector('#aMsg').textContent = t; };
  ui.view.querySelector('#aGo').onclick = async () => {
    const name = ui.view.querySelector('#aName').value.trim() || 'Anki';
    const user = ui.view.querySelector('#aUser').value.trim();
    const pass = ui.view.querySelector('#aPass').value;
    const server = ui.view.querySelector('#aServer').value.trim() || ANKIWEB;
    if (!user || !pass) return msg('Нужны логин и пароль');
    const btn = ui.view.querySelector('#aGo');
    btn.disabled = true;
    try {
      msg('Вхожу…');
      const c = new SyncClient(server);
      await c.login(user, pass);
      const acc = { id: 'a' + Date.now().toString(36), name, user, hkey: c.hkey, server: c.base, created: Date.now() };
      msg('Скачиваю коллекцию…');
      const bytes = await c.download();
      const col = attach(acc.id, new Col(await Db.open(bytes)));
      col.run('update col set ls=mod');
      saveAccounts([...accounts(), { ...acc, lastSync: Date.now() }]);
      await persist(acc.id);
      location.replace(`#/anki/${acc.id}`);
    } catch (e) {
      msg('Ошибка: ' + e.message);
      btn.disabled = false;
    }
  };
}

function renderLogin(acc) {
  ui.view.innerHTML = `<div class="settings anki-form">
    <p>Вход для «${esc(acc.name)}» устарел или отклонён. Войди заново — колоды и прогресс на устройстве сохранятся.</p>
    ${formRow('Логин', `<input id="aUser" value="${esc(acc.user || '')}" autocapitalize="off">`)}
    ${formRow('Пароль', '<input id="aPass" type="password" autocomplete="current-password">')}
    <button class="wide" id="aGo">Войти</button><p class="hint" id="aMsg"></p></div>`;
  ui.view.querySelector('#aGo').onclick = async () => {
    try {
      const c = client(acc);
      await c.login(ui.view.querySelector('#aUser').value.trim(), ui.view.querySelector('#aPass').value);
      updateAccount(acc.id, { hkey: c.hkey, user: ui.view.querySelector('#aUser').value.trim() });
      location.replace(`#/anki/${acc.id}`);
    } catch (e) { ui.view.querySelector('#aMsg').textContent = 'Ошибка: ' + e.message; }
  };
}

function when(ts) {
  if (!ts) return 'никогда';
  const d = new Date(ts);
  const today = new Date().toDateString() === d.toDateString();
  return today ? d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleString('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

async function renderDecks(acc) {
  ui.view.innerHTML = '<p class="hint center">Открываю коллекцию…</p>';
  const col = await openCol(acc);
  if (!col) {
    ui.view.innerHTML = `<p>Коллекции на устройстве нет.</p><button class="wide" id="dl">Скачать с сервера</button><p class="hint" id="syncMsg"></p>`;
    ui.view.querySelector('#dl').onclick = () => fullSync(acc, null, 'download');
    return;
  }
  const decks = col.decks().filter((d) => !d.filtered);
  const rows = decks.map((d) => {
    const c = col.counts(d.id);
    const depth = d.name.split('::').length - 1;
    return `<a class="deck" href="#/anki/${acc.id}/study/${d.id}" style="padding-left:${12 + depth * 18}px"><span>${esc(d.name.split('::').pop())}</span><b class="n new">${c.new}</b><b class="n lrn">${c.learn}</b><b class="n rev">${c.review}</b></a>`;
  }).join('');
  const pending = col.pendingCount();
  ui.view.innerHTML = `<div class="syncbar"><span id="syncState">${syncStateText(acc, pending)}</span><button id="syncBtn" ${transportOk(acc) ? '' : 'disabled'}>🔄 Синхр.</button></div>
    <p class="hint" id="syncMsg"></p>
    <div class="decks"><div class="deck head"><span>Колода</span><b class="n new">Нов</b><b class="n lrn">Изуч</b><b class="n rev">Повт</b></div>${rows || '<p class="hint">Колод нет</p>'}</div>
    <a class="wide btnlink2" href="#/anki/${acc.id}/add">➕ Добавить карточку</a>
    <p class="hint">${col.useFsrs ? 'Планировщик: FSRS' : 'Планировщик: SM-2'} · карточек: ${col.val('select count() from cards')}${transportOk(acc) ? '' : ' · синхронизация доступна только в приложении «Учёба»'}</p>`;
  ui.view.querySelector('#syncBtn').onclick = () => doSync(acc);
  cacheCounts(acc.id);
  if (transportOk(acc) && !busy && Date.now() - (acc.lastSyncTry || 0) > 10 * 60e3) doSync(acc, true);
}

function syncStateText(acc, pending) {
  return `Синхронизация: ${when(acc.lastSync)}${pending ? ` · не отправлено: ${pending}` : ''}`;
}

async function doSync(acc, auto = false) {
  if (busy) return;
  busy = true;
  const here = location.hash;
  const msg = (t) => { const el = document.querySelector('#syncMsg'); if (el && location.hash === here) el.textContent = t; };
  const btn = document.querySelector('#syncBtn');
  if (btn) btn.disabled = true;
  updateAccount(acc.id, { lastSyncTry: Date.now() });
  try {
    const col = await openCol(acc);
    msg('Синхронизация…');
    const r = await col.normalSync(client(acc), (t) => msg(t));
    updateAccount(acc.id, { lastSync: Date.now() });
    await persist(acc.id);
    busy = false;
    if (location.hash === here) await renderDecks(account(acc.id));
    msg(r.kind === 'none' ? '✓ Всё уже синхронизировано' : `✓ Готово: получено ${r.got}, отправлено ${r.sent}`);
    if (r.msg) msg(r.msg);
  } catch (e) {
    busy = false;
    if (e instanceof SyncError && e.status === 403) { location.hash = `#/anki/${acc.id}/login`; return; }
    if (e instanceof NeedFullSync) return askFull(acc, e.message, auto);
    msg((auto ? 'Автосинхронизация не удалась: ' : 'Ошибка: ') + e.message);
    if (btn) btn.disabled = false;
  }
}

async function askFull(acc, reason, auto) {
  const col = cols.get(acc.id);
  const m = col?.meta;
  const localClean = !m || m.mod === m.ls || !col.pendingCount();
  if (localClean) return fullSync(acc, reason, 'download');
  const box = document.querySelector('#syncMsg');
  if (!box) return;
  box.innerHTML = `<span class="warn">Нужна полная синхронизация (${esc(reason)}). На устройстве есть неотправленные изменения. Что оставить?</span>
    <button class="wide" id="fsDown">⬇️ Взять с сервера (изменения на телефоне пропадут)</button>
    <button class="wide ghost2" id="fsUp">⬆️ Отправить с телефона (заменит коллекцию на сервере)</button>`;
  box.querySelector('#fsDown').onclick = () => fullSync(acc, reason, 'download');
  box.querySelector('#fsUp').onclick = () => { if (confirm('Коллекция на сервере будет заменена. Другие устройства потом скачают её заново. Продолжить?')) fullSync(acc, reason, 'upload'); };
}

async function fullSync(acc, reason, dir) {
  if (busy) return;
  busy = true;
  const msg = (t) => { const el = document.querySelector('#syncMsg'); if (el) el.textContent = t; };
  try {
    const c = client(acc);
    if (dir === 'download') {
      msg('Скачиваю коллекцию целиком…');
      const bytes = await c.download();
      const col = attach(acc.id, new Col(await Db.open(bytes)));
      col.run('update col set ls=mod');
    } else {
      msg('Отправляю коллекцию целиком…');
      const col = await openCol(acc);
      col.prepareUpload();
      await c.upload(col.db.export());
    }
    updateAccount(acc.id, { lastSync: Date.now(), lastSyncTry: Date.now() });
    await persist(acc.id);
    busy = false;
    await renderDecks(account(acc.id));
    msg(dir === 'download' ? '✓ Коллекция скачана с сервера' : '✓ Коллекция отправлена на сервер');
  } catch (e) {
    busy = false;
    if (e instanceof SyncError && e.status === 403) { location.hash = `#/anki/${acc.id}/login`; return; }
    msg('Ошибка: ' + e.message);
  }
}

const CARD_BASE = `html,body{margin:0;padding:0;background:transparent}body{padding:18px 14px;font:20px/1.45 system-ui,-apple-system,Roboto,sans-serif;text-align:center;overflow-wrap:anywhere}img{max-width:100%;height:auto}.cloze{font-weight:700;color:#1f5fa8}hr#answer,hr{border:0;border-top:1px solid #8884;margin:14px 0}details.hint summary{cursor:pointer;color:#888}`;
const CARD_DARK = `html,body,.card{background:transparent!important;color:#e8ebef!important}.cloze{color:#6ea8ec!important}a{color:#6ea8ec}`;

function sounds(html) {
  const list = [];
  const out = html.replace(/\[sound:([^\]]+)\]/g, (_, f) => { list.push(f); return ''; });
  return { html: out, sounds: list };
}

function cardFrame(html, css) {
  const f = document.createElement('iframe');
  f.className = 'anki-frame';
  f.setAttribute('sandbox', 'allow-same-origin');
  const isDark = dark();
  f.srcdoc = `<!doctype html><html><head><meta charset="utf-8"><style>${CARD_BASE}${css || ''}${isDark ? CARD_DARK : ''}</style></head><body class="card${isDark ? ' nightMode night_mode' : ''}">${html}</body></html>`;
  const fit = () => { try { const d = f.contentDocument; if (d?.body) f.style.height = Math.max(110, Math.ceil(d.body.getBoundingClientRect().height)) + "px"; } catch {} };
  f.onload = () => { fit(); setTimeout(fit, 300); try { f.contentDocument.querySelectorAll('img').forEach((i) => i.addEventListener('load', fit)); } catch {} };
  return f;
}

async function renderStudy(acc, did) {
  const col = await openCol(acc);
  if (!col) return renderDecks(acc);
  const deck = col.deck(did);
  ui.title(deck ? deck.name.split('::').pop() : acc.name);
  let undo = null;
  let last = 0;
  const show = (skip = 0) => {
    const c = col.counts(did);
    const card = col.nextCard(did, skip);
    if (!card) {
      ui.view.innerHTML = `<div class="card"><div class="mid">🎉</div><p>На сегодня в этой колоде всё.</p></div>
        ${undo ? '<button class="wide ghost2" id="undo">↶ Отменить последний ответ</button>' : ''}
        <a class="wide btnlink2" href="#/anki/${acc.id}">К колодам</a>`;
      ui.view.querySelector('#undo')?.addEventListener('click', () => { col.undo(undo); undo = null; show(); });
      return;
    }
    const r = col.render(card);
    const qs = sounds(r.q), as = sounds(r.a);
    const started = Date.now();
    ui.view.innerHTML = `<div class="score"><span class="new">${c.new}</span> · <span class="lrn">${c.learn}</span> · <span class="rev">${c.review}</span>${undo ? '<button class="reflink" id="undo" style="margin-left:auto">↶ Отменить</button>' : ''}</div>
      <div class="anki-card" id="face"></div>
      <div id="snd" class="play"></div>
      <div id="act"><button class="wide" id="showA">Показать ответ</button></div>`;
    const face = ui.view.querySelector('#face');
    face.append(cardFrame(qs.html, r.css));
    soundButtons(qs.sounds);
    ui.view.querySelector('#undo')?.addEventListener('click', () => { col.undo(undo); undo = null; show(); });
    const reveal = () => {
      face.replaceChildren(cardFrame(as.html, r.css));
      soundButtons(as.sounds);
      const iv = previewIntervals(card, col.ctxFor(card), col.useFsrs);
      ui.view.querySelector('#act').innerHTML = `<div class="anki-ans">${['Снова', 'Трудно', 'Хорошо', 'Легко'].map((l, i) => `<button data-r="${i + 1}" class="a${i + 1}"><small>${iv[i]}</small>${l}</button>`).join('')}</div>`;
      ui.view.querySelectorAll(".anki-ans button").forEach((b) => b.onclick = () => answer(+b.dataset.r));
      keys = (e) => { if (/^[1-4]$/.test(e.key)) answer(+e.key); };
    };
    const answer = (rating) => {
      if (Date.now() - last < 300) return;
      last = Date.now();
      undo = col.answer(card, rating, Date.now() - started).undo;
      show(card.id);
    };
    let keys = (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); reveal(); } };
    ui.view.querySelector('#showA').onclick = reveal;
    document.onkeydown = (e) => { if (location.hash.includes('/study/') && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) keys(e); };
  };
  const soundButtons = (list) => {
    const box = ui.view.querySelector('#snd');
    box.innerHTML = list.length ? list.map(() => '<button disabled title="Звук появится в следующей версии">🔊</button>').join('') : '';
  };
  show();
}

async function renderAdd(acc) {
  const col = await openCol(acc);
  if (!col) return renderDecks(acc);
  const nts = col.notetypes();
  const decks = col.decks().filter((d) => !d.filtered);
  const lastNt = acc.lastNt && nts.some((n) => n.id === acc.lastNt) ? acc.lastNt : nts[0]?.id;
  const lastDeck = acc.lastDeck && decks.some((d) => d.id === acc.lastDeck) ? acc.lastDeck : decks[0]?.id;
  ui.title('Новая карточка');
  ui.view.innerHTML = `<div class="settings anki-form">
    ${formRow('Тип записи', `<select id="nt">${nts.map((n) => `<option value="${n.id}" ${n.id === lastNt ? 'selected' : ''}>${esc(n.name)}</option>`).join('')}</select>`)}
    ${formRow('Колода', `<select id="deck">${decks.map((d) => `<option value="${d.id}" ${d.id === lastDeck ? 'selected' : ''}>${esc(d.name)}</option>`).join('')}</select>`)}
    <div id="fields"></div>
    ${formRow('Метки', '<input id="tags" autocapitalize="off">')}
    <button class="wide" id="addBtn">Добавить</button><p class="hint" id="addMsg"></p></div>`;
  const $ = (s) => ui.view.querySelector(s);
  const draw = () => {
    const nt = nts.find((n) => n.id === +$('#nt').value);
    $('#fields').innerHTML = nt.fields.map((f, i) => formRow(esc(f), `<textarea data-i="${i}" rows="2"></textarea>`)).join('') + (nt.kind === 1 ? '<p class="hint">Пропуски: {{c1::текст}}, {{c2::текст::подсказка}}</p>' : '');
  };
  $('#nt').onchange = draw;
  draw();
  $('#addBtn').onclick = async () => {
    const nt = +$('#nt').value, deck = +$('#deck').value;
    const vals = [...ui.view.querySelectorAll('#fields textarea')].map((t) => t.value.trim().replace(/\n/g, '<br>'));
    if (!vals[0]) { $('#addMsg').textContent = 'Первое поле пустое'; return; }
    const r = await col.addNote(nt, deck, vals, $('#tags').value);
    if (!r.cards) { $('#addMsg').textContent = 'Запись добавлена, но ни одной карточки не получилось — проверь поля'; return; }
    updateAccount(acc.id, { lastNt: nt, lastDeck: deck });
    $('#addMsg').textContent = `✓ Добавлено: ${vals[0].replace(/<[^>]+>/g, '')} (карточек: ${r.cards})`;
    ui.view.querySelectorAll('#fields textarea').forEach((t) => (t.value = ''));
    ui.view.querySelector('#fields textarea')?.focus();
  };
}

async function renderSettings(acc) {
  const col = await openCol(acc);
  ui.title('Настройки · ' + acc.name);
  ui.settings(null);
  ui.view.innerHTML = `<div class="settings anki-form">
    ${formRow('Название блока', `<input id="sName" value="${esc(acc.name)}">`)}
    <p class="hint">Аккаунт: ${esc(acc.user || '—')} · сервер: ${esc(acc.server || ANKIWEB)}</p>
    ${col ? `<label class="row"><input type="checkbox" id="sFsrs" ${col.useFsrs ? 'checked' : ''}> Планировщик FSRS (иначе SM-2)</label><p class="hint">Переключатель действует на этом устройстве. Если FSRS включён в Anki на компьютере, он включится и здесь после полной синхронизации.</p>` : ''}
    <button class="wide ghost2" id="sDown">⬇️ Скачать всё с сервера заново</button>
    <button class="wide ghost2" id="sUp">⬆️ Отправить всё на сервер</button>
    <button class="wide ghost2" id="sRelogin">🔑 Войти заново</button>
    <button class="wide ghost" id="sDel">Удалить блок с устройства</button>
    <p class="hint" id="syncMsg"></p></div>`;
  const $ = (s) => ui.view.querySelector(s);
  $('#sName').onchange = (e) => { updateAccount(acc.id, { name: e.target.value.trim() || acc.name }); ui.title('Настройки · ' + (e.target.value.trim() || acc.name)); };
  $('#sFsrs')?.addEventListener('change', (e) => { col.setConfig('fsrs', e.target.checked); col.touch(); });
  $('#sDown').onclick = () => { if (!col?.pendingCount() || confirm('Неотправленные изменения на устройстве пропадут. Продолжить?')) fullSync(acc, null, 'download'); };
  $('#sUp').onclick = () => { if (confirm('Коллекция на сервере будет заменена той, что на устройстве. Продолжить?')) fullSync(acc, null, 'upload'); };
  $('#sRelogin').onclick = () => { location.hash = `#/anki/${acc.id}/login`; };
  $('#sDel').onclick = async () => {
    const pend = col?.pendingCount() || 0;
    if (!confirm(`Удалить «${acc.name}» с этого устройства?${pend ? ` Не отправлено на сервер: ${pend}.` : ''} На сервере ничего не удалится.`)) return;
    cols.get(acc.id)?.db.close();
    cols.delete(acc.id);
    await deleteAccountData(acc.id);
    saveAccounts(accounts().filter((a) => a.id !== acc.id));
    location.replace('#/hub');
  };
}
