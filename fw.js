import { FW_WORDS, FW_TABLES, FW_TRAPS } from './func.js';
import { FW_MEM } from './fwmem.js';
import { DISC_MODE, DISC_IDS, discMap } from './disc.js';

const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const shuffle = arr => arr.map(v => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map(x => x[1]);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const sayAttr = x => `data-say="${esc(JSON.stringify(x))}"`;
const plain = s => s.replace(/[[\]]/g, '');
const hl = s => esc(s).replace(/\[([^\]]+)\]/g, '<b class="hl">$1</b>');
const gap = s => esc(s).replace(/\[[^\]]+\]/g, '<span class="gap">？</span>');
const lc = s => s.toLocaleLowerCase('el');
const noAcc = s => lc(s).normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC');
const phon = s => noAcc(s).replace(/ς/g, 'σ').replace(/ει|οι|υι|η|υ/g, 'ι').replace(/αι/g, 'ε').replace(/ω/g, 'ο').replace(/(.)\1/g, '$1').replace(/[^α-ω ]/g, '').trim();
const $q = (s, el = document) => el.querySelector(s);
const capLike = (form, sample) => (sample && sample[0] !== lc(sample[0]) ? form[0].toLocaleUpperCase('el') + form.slice(1) : form);

export const CATS = [
  ['part', 'частицы'], ['prep', 'предлоги'], ['conj', 'союзы'], ['q', 'вопросы'], ['pron', 'местоимения'],
  ['time', 'время'], ['place', 'место'], ['adv', 'наречия'], ['phr', 'связки'],
];
const CAT_NAME = Object.fromEntries(CATS);

const BY_ID = Object.fromEntries(FW_WORDS.map(w => [w.id, w]));
const SYN = {};
for (const w of FW_WORDS) for (const s of w.syn || []) {
  if (!BY_ID[s]) continue;
  (SYN[w.id] ||= new Set()).add(s);
  (SYN[s] ||= new Set()).add(w.id);
}
const clash = (a, b) => a.id === b.id || a.el === b.el || SYN[a.id]?.has(b.id);

export const ANS = { key: 'ans', label: 'Ответ', values: [['pick', 'выбор'], ['type', 'ввод ✍️']] };
const typeScope = o => (o.ans === 'type' ? 'type' : '');
const synEls = w => [w.el, ...[...(SYN[w.id] || [])].map(id => BY_ID[id]?.el).filter(Boolean)];
const MULTI = { key: 'multi', label: 'Значения', values: [['one', 'одно'], ['all', 'все значения']] };
const senses = ru => ru.split(';').map(x => x.trim()).filter(Boolean);
const LVL = { key: 'lvl', label: 'Уровень', values: [['1', 'база'], ['2', 'база+'], ['3', 'всё']] };
const OKW = new Set(DISC_IDS);
const CAT = { key: 'cat', label: 'Тема', multi: true, values: [['all', 'все'], ...CATS.filter(([c]) => FW_WORDS.some(w => w.cat === c)), ['ok', '«ладно, конечно, точно»']] };
const TBL = { key: 'tbl', label: 'Таблица', values: [['all', 'все'], ...FW_TABLES.map(t => [t.id, t.short || t.title])] };

function wordPool(o) {
  const sel = o.cat === 'sel' ? o.catSel || [] : null;
  const inCat = FW_WORDS.filter(w => !sel || sel.includes(w.cat) || (sel.includes('ok') && OKW.has(w.id)));
  const byLvl = inCat.filter(w => w.lvl <= +o.lvl);
  return byLvl.length ? byLvl : inCat;
}

function others(w, n, keyFn, extra = () => true, pool = FW_WORDS) {
  const inPool = new Set(pool);
  const same = shuffle(pool.filter(x => x.cat === w.cat));
  const rest = shuffle(pool.filter(x => x.cat !== w.cat));
  const outside = shuffle(FW_WORDS.filter(x => !inPool.has(x)));
  const out = [];
  const keys = new Set([keyFn(w)]);
  for (const x of [...same, ...rest, ...outside]) {
    if (out.length >= n) break;
    const k = keyFn(x);
    if (keys.has(k) || clash(w, x) || !extra(x)) continue;
    keys.add(k);
    out.push(x);
  }
  return out;
}

const ruHid = ru => `<details class="ruhid"><summary>Перевод</summary><p class="hint">${esc(ru)}</p></details>`;
const trBox = tr => `<div class="tro">${esc(tr)}</div>`;
const exHtml = (e, withRu = true) => `<div class="exl" ${sayAttr(plain(e[0]))}><span class="greek">${hl(e[0])}</span> 🔊<br><small>${esc(e[1])}</small>${withRu ? `<br><span>${esc(e[2])}</span>` : ''}</div>`;
const noteHtml = w => (w.note ? `<p class="fwnote">${esc(w.note)}</p>` : '');
const memHtml = (w, short) => {
  const m = FW_MEM[w.id];
  if (!m) return '';
  return `${!short && m.more ? `<p class="fwmore"><b>Подробнее.</b> ${esc(m.more)}</p>` : ''}${m.mem ? `<p class="fwmem">💡 ${esc(m.mem)}</p>` : ''}`;
};
const wordFb = (w, e) => `<div class="fwfb">${exHtml(e)}${w.ex.filter(x => x !== e).slice(0, 1).map(x => exHtml(x)).join('')}${noteHtml(w)}${memHtml(w, true)}</div>`;

function wordRows(list) {
  return `<table class="ref fwref">${list.map(w => `
    <tr><td class="greek" ${sayAttr(w.el)}><b>${esc(w.el)}</b><br><small>${esc(w.tr)}</small></td>
    <td>${esc(w.ru)}${w.note ? `<br><small>${esc(w.note)}</small>` : ''}${memHtml(w)}
      ${w.ex.map(e => `<div class="exs" ${sayAttr(plain(e[0]))}><span class="greek">${hl(e[0])}</span><br><small>${esc(e[2])}</small></div>`).join('')}</td></tr>`).join('')}</table>`;
}

function wordsRef(o, full) {
  const pool = new Set(o && !full ? wordPool(o) : FW_WORDS);
  const one = pool.size < FW_WORDS.length && pool.size <= 40;
  const okSel = o && o.cat === 'sel' && (o.catSel || []).includes('ok');
  const okSec = (full || okSel) ? `<details class="refsec" ${okSel ? 'open' : ''}><summary>«ладно, конечно, точно» <small>· ${FW_WORDS.filter(w => OKW.has(w.id) && pool.has(w)).length}</small></summary>${discMap()}${wordRows(FW_WORDS.filter(w => OKW.has(w.id) && pool.has(w)))}</details>` : '';
  const secs = CATS.map(([c, name]) => {
    const list = FW_WORDS.filter(w => w.cat === c && pool.has(w) && !(okSel && !full && OKW.has(w.id))).sort((a, b) => a.lvl - b.lvl);
    if (!list.length) return '';
    return `<details class="refsec" ${one || (o && o.cat === 'sel' && (o.catSel || []).includes(c)) ? 'open' : ''}><summary>${name} <small>· ${list.length}</small></summary>${wordRows(list)}</details>`;
  }).join('');
  return okSec + secs;
}

function wordCheat(q) {
  const w = q && BY_ID[q.key];
  if (!w) return '';
  const mini = x => `<div class="rel" ${sayAttr(x.el)}><b class="greek">${esc(x.el)}</b> <small>${esc(x.tr)}</small> — ${esc(x.ru)}${x.note ? `<br><small>${esc(x.note)}</small>` : ''}<div class="exs"><span class="greek">${hl(x.ex[0][0])}</span><br><small>${esc(x.ex[0][2])}</small></div></div>`;
  const homo = FW_WORDS.filter(x => x.id !== w.id && lc(x.el) === lc(w.el));
  const syn = [...(SYN[w.id] || [])].map(id => BY_ID[id]).filter(x => x && !homo.includes(x));
  const traps = FW_TRAPS.filter(tp => [tp.a.el, tp.b.el].some(e => lc(e) === lc(w.el)));
  return `<div class="wcheat">
    <div class="whead" ${sayAttr(w.el)}><span class="mid greek">${esc(w.el)}</span> 🔊<br><small>${esc(w.tr)}</small></div>
    <p><b>${esc(w.ru)}</b> <small class="muted">· ${esc(CAT_NAME[w.cat] || '')}</small></p>
    ${w.note ? `<p class="fwnote">${esc(w.note)}</p>` : ''}
    ${memHtml(w)}
    <h3>Примеры</h3>${w.ex.map(e => exHtml(e)).join('')}
    ${homo.length ? `<h3>Пишется так же, но значит другое</h3>${homo.map(mini).join('')}` : ''}
    ${traps.length ? `<h3>Не путать</h3>${traps.map(tp => `<p class="fwnote"><b class="greek">${esc(tp.a.el)}</b> — ${esc(tp.a.ru)}; <b class="greek">${esc(tp.b.el)}</b> — ${esc(tp.b.ru)}.<br>${esc(tp.rule)}</p>`).join('')}` : ''}
    ${syn.length ? `<h3>Похожие по смыслу</h3>${syn.map(mini).join('')}` : ''}
  </div>`;
}

const wordModeBase = {
  keyed: true,
  group: 'Служебные слова', kind: 'choice',
  options: [LVL, CAT],
  scopeOpts: [],
  goals: [{ lvl: '3', cat: 'all' }],
  units: o => wordPool(o).map(w => w.id),
  unitGroup: k => BY_ID[k]?.cat,
  size: o => wordPool(o).length,
  ref: (o, full) => ({ html: wordsRef(o, full), partial: !!o && wordPool(o).length < FW_WORDS.length, count: o ? wordPool(o).length : FW_WORDS.length, total: FW_WORDS.length }),
  cheat: (o, q) => wordCheat(q),
};

const cellForms = f => (f.includes('(') ? [f.replace(/\(.*?\)/g, ''), f.replace(/[()]/g, '')] : [f]);
const cellLabel = (t, r, c) => `${t.rows[r]} · ${t.cols[c]}`;
const markText = e => (e[0].match(/\[([^\]]+)\]/) || [])[1] || '';

function cellByKey(key) {
  const [tid, rc] = key.split(':'), [r, c] = rc.split('.').map(Number);
  const t = FW_TABLES.find(x => x.id === tid);
  return { t, r, c, f: t.cells[r][c] };
}

function tablePool(o) {
  const ts = o.tbl === 'all' ? FW_TABLES.filter(t => t.lvl <= +o.lvl) : FW_TABLES.filter(t => t.id === o.tbl);
  const cells = [];
  for (const t of ts.length ? ts : FW_TABLES) t.cells.forEach((row, r) => row.forEach((f, c) => { if (f && t.ex[`${r}.${c}`]) cells.push({ t, r, c, f }); }));
  return cells;
}

function tableHtml(t, blank) {
  return `<table class="ref para"><tr><td></td>${t.cols.map(c => `<td class="ph">${esc(c)}</td>`).join('')}</tr>${t.rows.map((rw, r) => `
    <tr><td class="ph">${esc(rw)}</td>${t.cols.map((_, c) => {
      const f = t.cells[r][c];
      if (blank && blank.r === r && blank.c === c) return `<td class="blank">?</td>`;
      return f ? `<td class="greek" ${blank ? '' : sayAttr(cellForms(f)[0])}>${esc(f)}${!blank && t.tr ? `<br><small>${esc(t.tr[r][c])}</small>` : ''}</td>` : '<td>—</td>';
    }).join('')}</tr>`).join('')}</table>`;
}

function tableRef(t, open) {
  const ex = Object.entries(t.ex).sort(([a], [b]) => (a < b ? -1 : 1));
  return `<details class="refsec" ${open ? 'open' : ''}><summary>${esc(t.title)}</summary>
    ${tableHtml(t)}${t.note ? `<p class="fwnote">${esc(t.note)}</p>` : ''}<div class="more">${MORE[t.id] || ''}</div>
    <div class="exlist">${ex.map(([k, e]) => { const [r, c] = k.split('.').map(Number); return `<div class="exs" ${sayAttr(plain(e[0]))}><small>${esc(cellLabel(t, r, c))}</small><br><span class="greek">${hl(e[0])}</span><br><small>${esc(e[2])}</small></div>`; }).join('')}</div></details>`;
}


const MORE = {
  art: `<p><b>Когда какой падеж.</b> Именительный — подлежащее: <span class="greek">Ο καφές είναι κρύος.</span> Винительный — прямое дополнение и после всех предлогов: <span class="greek">Θέλω τον καφέ · στο σπίτι · με τον φίλο μου.</span> Родительный — «чей, кого-чего»: <span class="greek">το σπίτι του Νίκου.</span></p>
    <p><b>Артикль нужен чаще, чем кажется:</b> перед именами (<span class="greek">ο Νίκος, η Μαρία</span>), странами и городами (<span class="greek">η Κύπρος, στη Λεμεσό</span>), в общих утверждениях (<span class="greek">Μου αρέσει ο καφές</span> — я люблю кофе).</p>
    <p><b>Как не путать:</b> <span class="greek">οι</span> — им. мн. и мужского, и женского рода; <span class="greek">των</span> — род. мн. для всех родов; <span class="greek">τις</span> — только жен. вин. мн.; <span class="greek">τους</span> — муж. вин. мн.; <span class="greek">τα</span> — весь средний мн.</p>`,
  indef: `<p>ένας / μια / ένα — это и неопределённый артикль, и числительное «один». Род берётся от существительного: <span class="greek">ένας καφές, μια μπύρα, ένα νερό.</span></p>
    <p>Родительный (<span class="greek">ενός, μιας</span>) в разговоре встречается редко. Чаще всего нужны им. и вин.: <span class="greek">Θέλω έναν καφέ.</span></p>`,
  pron_strong: `<p>У <span class="greek">αυτός / αυτή / αυτό</span> («он, она, оно») формы те же, что у «этот» — разница только в том, есть ли после них существительное с артиклем.</p>
    <p>После предлога <span class="greek">εμένα, εσένα</span> обычно теряют начальное ε: <span class="greek">για μένα, με σένα, από σένα.</span> У <span class="greek">εμάς, εσάς</span> ударение на последнем слоге.</p>
    <p>Сильная форма в вин. часто стоит вместе со слабой для выделения: <span class="greek">Εμένα με λένε Άννα.</span></p>`,
  pron_weak: `<p><b>τον / την / το совпадают с артиклем.</b> Различай по месту: перед глаголом — местоимение (<span class="greek">Τον ξέρω</span> — я его знаю), перед существительным — артикль (<span class="greek">τον φίλο</span>).</p>
    <p><b>Порядок:</b> родительный перед винительным — <span class="greek">Μου το έδωσε</span> (он мне это дал). Частицы стоят перед местоимением: <span class="greek">Δεν το ξέρω · Θα σου πω · Να σε ρωτήσω;</span></p>
    <p>Род. мн. <span class="greek">τους</span> — одна форма для всех родов: «им; их».</p>`,
  eimai_pres: `<p>Окончания <span class="greek">-μαι, -σαι, -ναι…</span> похожи на окончания страдательного залога (<span class="greek">έρχομαι, έρχεσαι</span>), поэтому это хороший образец на будущее.</p>
    <p>Будущее — <span class="greek">θα είμαι</span>, отрицание — <span class="greek">δεν είμαι</span>. Вопрос — та же форма с интонацией: <span class="greek">Είσαι καλά;</span></p>`,
  echo_pres: `<p>έχω — образец обычного глагола на -ω: окончания <span class="greek">-ω, -εις, -ει, -ουμε, -ετε, -ουν</span>. Так же спрягаются <span class="greek">θέλω, κάνω, μένω, πίνω.</span></p>
    <p>Устойчивые выражения: <span class="greek">έχω δίκιο</span> — я прав, <span class="greek">έχω ραντεβού</span> — у меня встреча, <span class="greek">έχω πυρετό</span> — у меня температура.</p>`,
  eimai_past: `<p>Это единственное прошедшее у είμαι. Будущее — <span class="greek">θα είμαι</span>.</p>
    <p>3 л. ед. и мн. совпадают: <span class="greek">ήταν</span> — «был(а), было, были». <span class="greek">Ήταν ωραία!</span> — Было здорово!</p>`,
  echo_past: `<p>У έχω одно прошедшее — <span class="greek">είχα</span>: и «имел», и «у меня был(о)».</p>
    <p>Окончания <span class="greek">-α, -ες, -ε, -αμε, -ατε, -αν</span> общие для прошедшего почти всех глаголов. Двусложные глаголы получают в прошедшем ударное ε- в начале: <span class="greek">κάνω → έκανα</span>; у έχω на этом месте <span class="greek">εί-</span>.</p>`,
  se_art: `<p>«Где» и «куда» — одна форма: <span class="greek">Είμαι στο σπίτι · Πάω στο σπίτι.</span></p>
    <p>Без артикля σε не сливается: <span class="greek">σε ένα μαγαζί, σε μένα, σε δέκα λεπτά.</span></p>
    <p>Время: <span class="greek">στις οχτώ</span> — в восемь (ώρα женского рода, поэтому στις); <span class="greek">στο τέλος</span> — в конце.</p>`,
  poios: `<p>Выбор из нескольких: <span class="greek">Ποιο θέλεις;</span> — Какой хочешь? Род берётся от того, о чём спрашиваешь: <span class="greek">Ποια είναι η διεύθυνση; · Ποιο είναι το όνομά σας;</span></p>
    <p>«Чей?» — <span class="greek">ποιανού</span> (или <span class="greek">τίνος</span>): <span class="greek">Ποιανού είναι αυτό;</span></p>`,
  aftos_dem: `<p>Формы те же, что у «он, она, оно». Если дальше идёт артикль с существительным, это «этот»: <span class="greek">αυτός ο άντρας</span>; если нет — «он».</p>
    <p><span class="greek">Αυτά για σήμερα</span> — на сегодня всё.</p>`,
  olos: `<p>«Каждый» — это не όλος, а несклоняемое <span class="greek">κάθε</span>: <span class="greek">κάθε μέρα</span>.</p>
    <p>В разговоре артикль после όλος иногда опускают: <span class="greek">όλη μέρα</span>. <span class="greek">όλοι μαζί</span> — все вместе.</p>`,
  kanenas: `<p>Только единственное число. Вин. м. — <span class="greek">κανέναν</span>.</p>
    <p>Ответ одним словом — без δεν: <span class="greek">— Ποιος ήρθε; — Κανένας.</span> (Никто.)</p>`,
  ekeinos: `<p>Склоняется как αυτός. <span class="greek">εκείνη την εποχή</span> — в то время.</p>
    <p>Для «вот этот / вон тот» в разговоре часто показывают: <span class="greek">αυτό εδώ / αυτό εκεί</span>.</p>`,
};
function tableCheat(q) {
  const t = q && FW_TABLES.find(x => x.id === String(q.key).split(':')[0]);
  if (!t) return '';
  return `<h3>${esc(t.title)}</h3>${tableHtml(t)}${t.note ? `<p class="fwnote">${esc(t.note)}</p>` : ''}<div class="more">${MORE[t.id] || ''}</div>`;
}

const tableModeBase = {
  keyed: true,
  group: 'Служебные слова', kind: 'choice',
  options: [LVL, TBL],
  scopeOpts: [],
  goals: [{ lvl: '3', tbl: 'all' }],
  units: o => tablePool(o).map(x => `${x.t.id}:${x.r}.${x.c}`),
  size: o => tablePool(o).length,
  ref: o => ({ html: FW_TABLES.map(t => tableRef(t, o && (o.tbl === t.id || (o.tbl === 'all' && t.lvl === 1)))).join('') }),
  cheat: (o, q) => tableCheat(q),
};

const cellFb = (x, e) => `<div class="fwfb">${exHtml(e)}${x.t.note ? `<p class="fwnote">${esc(x.t.note)}</p>` : ''}</div>`;

export const FW_MODES = [
  {
    ...wordModeBase, options: [LVL, CAT, MULTI], id: 'fwMean', title: 'Что значит', sub: 'греческое слово → смысл',
    gen(o, key) {
      const w = key ? BY_ID[key] : pick(wordPool(o)), e = pick(w.ex);
      if (o.multi === 'all') {
        const own = senses(w.ru), ownN = new Set(own.map(lc));
        const extra = [];
        for (const x of others(w, 12, y => y.ru, undefined, wordPool(o))) {
          for (const sn of shuffle(senses(x.ru))) {
            if (extra.length + own.length >= 6) break;
            if (ownN.has(lc(sn)) || extra.some(z => lc(z.label) === lc(sn))) continue;
            extra.push({ label: sn, ok: false, key: x.id, whom: `«${sn}» — это ${x.el} (${x.tr})` });
          }
        }
        return {
          key: w.id, multi: true,
          prompt: `<span class="mid greek" ${sayAttr(w.el)}>${esc(w.el)}</span><p class="sent greek" ${sayAttr(plain(e[0]))}>${hl(e[0])}</p>${trBox(e[1])}<p class="hint">Отметь все значения этого слова (их ${own.length === 1 ? 'может быть и одно' : 'несколько'})</p>`,
          choices: shuffle([...own.map(sn => ({ label: sn, ok: true })), ...extra]),
          answer: `${w.el} — ${own.join('; ')}`, greek: w.tr, html: wordFb(w, e),
          say: [w.el, plain(e[0])], sayAfter: [w.el, plain(e[0])], exVoice: true,
        };
      }
      const opts = shuffle([w, ...others(w, 3, x => x.ru, undefined, wordPool(o))]);
      return {
        key: w.id,
        prompt: `<span class="mid greek" ${sayAttr(w.el)}>${esc(w.el)}</span><p class="sent greek" ${sayAttr(plain(e[0]))}>${hl(e[0])}</p>${trBox(e[1])}`,
        choices: opts.map(x => ({ label: x.ru, ok: x === w, key: x.id, whom: `«${x.ru}» — это ${x.el} (${x.tr})` })),
        answer: `${w.el} — ${w.ru}`, greek: w.tr, html: wordFb(w, e),
        say: [w.el, plain(e[0])], sayAfter: [w.el, plain(e[0])], exVoice: true,
      };
    },
  },
  {
    ...wordModeBase, options: [LVL, CAT, ANS], scopeExtra: typeScope, goals: [{ lvl: '3', cat: 'all', ans: 'pick' }], id: 'fwGreek', title: 'Как сказать', sub: 'смысл → греческое слово',
    gen(o, key) {
      const w = key ? BY_ID[key] : pick(wordPool(o)), e = pick(w.ex);
      const opts = shuffle([w, ...others(w, 3, x => x.el, x => x.ru !== w.ru, wordPool(o))]);
      return {
        key: w.id,
        prompt: `<span class="mid">${esc(w.ru)}</span><p class="hint">${CAT_NAME[w.cat] || ''} · «${esc(e[2])}»</p>`,
        choices: opts.map(x => ({ label: x.el, ok: x === w, greek: true, key: x.id, whom: `${x.el} (${x.tr}) — это «${x.ru}»` })),
        answer: `${w.el} — ${w.ru}`, accept: synEls(w), greek: w.tr, html: wordFb(w, e),
        sayAfter: [w.el, plain(e[0])], exVoice: true,
      };
    },
  },
  {
    ...wordModeBase, options: [LVL, CAT, ANS], scopeExtra: typeScope, goals: [{ lvl: '3', cat: 'all', ans: 'pick' }], id: 'fwListen', title: 'Слова на слух', sub: 'слово и фраза → выбери', listen: true,
    gen(o, key) {
      const w = key ? BY_ID[key] : pick(wordPool(o)), e = pick(w.ex);
      const opts = shuffle([w, ...others(w, 3, x => phon(x.el), undefined, wordPool(o))]);
      return {
        key: w.id,
        say: [w.el, plain(e[0])], sayAfter: [w.el, plain(e[0])], exVoice: true,
        choices: opts.map(x => ({ label: x.el, ok: x === w, greek: true, key: x.id, whom: `${x.el} (${x.tr}) — это «${x.ru}»` })),
        answer: `${w.el} — ${w.ru}`, accept: synEls(w), greek: w.tr, html: wordFb(w, e),
      };
    },
  },
  {
    ...wordModeBase, options: [LVL, CAT, ANS], scopeExtra: typeScope, goals: [{ lvl: '3', cat: 'all', ans: 'pick' }], id: 'fwGap', title: 'Вставь слово', sub: 'фраза с пропуском',
    gen(o, key) {
      const w = key ? BY_ID[key] : pick(wordPool(o)), e = pick(w.ex);
      const first = e[0].trimStart().startsWith('[');
      const opts = shuffle([w, ...others(w, 3, x => lc(x.el), undefined, wordPool(o))]);
      return {
        key: w.id,
        prompt: `<p class="sent greek big2">${gap(e[0])}</p>${ruHid(e[2])}`,
        choices: opts.map(x => ({ label: first ? capLike(x.el, 'A') : x.el, ok: x === w, greek: true, key: x.id, whom: `${x.el} (${x.tr}) — это «${x.ru}»` })),
        answer: `${w.el} — ${w.ru}`, accept: synEls(w), greek: w.tr, html: wordFb(w, e),
        sayAfter: plain(e[0]),
      };
    },
  },
  DISC_MODE,
  {
    id: 'fwTraps', group: 'Служебные слова', title: 'Ловушки', sub: 'πού/που, πώς/πως, με…', kind: 'choice',
    size: () => FW_TRAPS.length * 2,
    units: () => FW_TRAPS.flatMap(tp => [`${tp.id}:a`, `${tp.id}:b`]),
    keyed: true,
    gen(o, key) {
      const [tid, ks] = key ? key.split(':') : [];
      const tp = key ? FW_TRAPS.find(x => x.id === tid) : pick(FW_TRAPS), side = ks || pick(['a', 'b']), s = tp[side], e = pick(s.ex);
      const both = [tp.a, tp.b];
      const fb = `<div class="fwfb">${exHtml(e)}<p class="fwnote">${esc(tp.rule)}</p></div>`;
      if (tp.kind === 'spell') {
        const first = e[0].trimStart().startsWith('[');
        return {
          key: `${tp.id}:${side}`,
          prompt: `<p class="sent greek big2">${gap(e[0])}</p><p class="hint">${esc(e[2])}</p>`,
          choices: both.map((x, k) => ({ label: first ? capLike(x.el, 'A') : x.el, ok: x === s, greek: true, key: `${tp.id}:${'ab'[k]}`, whom: `${x.el} — ${x.ru}` })),
          answer: `${s.el} — ${s.ru}`, html: fb, sayAfter: plain(e[0]),
        };
      }
      return {
        key: `${tp.id}:${side}`,
        prompt: `<p class="sent greek big2" ${sayAttr(plain(e[0]))}>${hl(e[0])}</p><p class="hint">Что здесь значит выделенное слово?</p>${trBox(e[1])}`,
        choices: both.map((x, k) => ({ label: x.ru, ok: x === s, key: `${tp.id}:${'ab'[k]}`, whom: `«${x.ru}» — это ${x.el}` })),
        answer: `${s.el} — ${s.ru}`, html: fb, say: plain(e[0]), sayAfter: plain(e[0]),
      };
    },
    ref: () => ({
      html: FW_TRAPS.map(tp => `<details class="refsec"><summary class="greek">${esc(tp.a.el)} / ${esc(tp.b.el)}</summary><p class="fwnote">${esc(tp.rule)}</p>
        ${[tp.a, tp.b].map(s => `<h3><span class="greek">${esc(s.el)}</span> — ${esc(s.ru)}</h3>${s.ex.map(e => `<div class="exs" ${sayAttr(plain(e[0]))}><span class="greek">${hl(e[0])}</span><br><small>${esc(e[2])}</small></div>`).join('')}`).join('')}</details>`).join(''),
    }),
    cheat: () => FW_TRAPS.map(tp => `<p><b class="greek">${esc(tp.a.el)} / ${esc(tp.b.el)}</b> — ${esc(tp.rule)}</p>`).join(''),
  },
  {
    ...tableModeBase, options: [LVL, TBL, ANS], scopeExtra: typeScope, goals: [{ lvl: '3', tbl: 'all', ans: 'pick' }], id: 'tblFill', title: 'Таблицы: клетка', sub: 'заполни пустую клетку',
    gen(o, key) {
      const x = key ? cellByKey(key) : pick(tablePool(o)), { t, r, c, f } = x, e = t.ex[`${r}.${c}`];
      const all = [...new Set(t.cells.flat().filter(Boolean))].filter(v => v !== f);
      const opts = shuffle([f, ...shuffle(all).slice(0, 3)]);
      return {
        key: `${t.id}:${r}.${c}`,
        prompt: `<p class="hint">${esc(t.title)}</p>${tableHtml(t, { r, c })}`,
        choices: opts.map(v => ({ label: v, ok: v === f, greek: true, whom: whereForm(t, v) })),
        accept: cellForms(f), answer: `${cellLabel(t, r, c)}: ${f}`, greek: t.tr ? t.tr[r][c] : '', html: cellFb(x, e),
        sayAfter: [cellForms(f)[0], plain(e[0])],
      };
    },
  },
  {
    ...tableModeBase, options: [LVL, TBL, ANS], scopeExtra: typeScope, goals: [{ lvl: '3', tbl: 'all', ans: 'pick' }], id: 'tblPick', title: 'Таблицы: форма', sub: 'выбери форму в фразе',
    gen(o, key) {
      const x = key ? cellByKey(key) : pick(tablePool(o)), { t, r, c, f } = x, e = t.ex[`${r}.${c}`];
      const surf = markText(e), own = cellForms(f).map(lc);
      const pool = [];
      t.cells.forEach(row => row.forEach(g => {
        if (!g) return;
        const v = pick(cellForms(g));
        if (own.includes(lc(v)) || cellForms(g).some(y => own.includes(lc(y))) || pool.some(p => lc(p) === lc(v))) return;
        pool.push(v);
      }));
      const opts = shuffle([lc(surf), ...shuffle(pool).slice(0, 3)]);
      return {
        key: `${t.id}:${r}.${c}`,
        prompt: `<p class="sent greek big2">${gap(e[0])}</p><p class="lbl">${esc(t.title)}: ${esc(cellLabel(t, r, c))}</p><p class="hint">${esc(e[2])}</p>`,
        choices: opts.map(v => ({ label: capLike(v, surf), ok: v === lc(surf), greek: true, whom: whereForm(t, v) })),
        accept: [surf, ...cellForms(f)], answer: `${surf} — ${cellLabel(t, r, c)}`, greek: t.tr ? t.tr[r][c] : '', html: cellFb(x, e),
        sayAfter: plain(e[0]),
      };
    },
  },
  {
    ...tableModeBase, id: 'tblWhat', title: 'Таблицы: что за форма', sub: 'род, число, падеж, лицо',
    gen(o, key) {
      const x = key ? cellByKey(key) : pick(tablePool(o)), { t, r, c, f } = x, e = t.ex[`${r}.${c}`];
      const own = cellForms(f).map(lc);
      const same = [], diff = [], keyOf = {};
      t.cells.forEach((row, rr) => row.forEach((g, cc) => {
        if (!g || (rr === r && cc === c)) return;
        keyOf[cellLabel(t, rr, cc)] = `${t.id}:${rr}.${cc}`;
        (cellForms(g).some(y => own.includes(lc(y))) ? same : diff).push(cellLabel(t, rr, cc));
      }));
      const right = cellLabel(t, r, c);
      const opts = shuffle([right, ...shuffle(diff).slice(0, 3)]);
      return {
        key: `${t.id}:${r}.${c}`,
        prompt: `<p class="hint">${esc(t.title)}</p><p class="sent greek big2" ${sayAttr(plain(e[0]))}>${hl(e[0])}</p><p class="hint">${esc(e[2])}</p>`,
        say: plain(e[0]),
        choices: opts.map(v => ({ label: v, ok: v === right, key: v === right ? undefined : keyOf[v], whom: keyOf[v] ? `${v} — это ${cellByKey(keyOf[v]).f}` : '' })),
        answer: `${f} — ${right}`, greek: same.length ? `так же выглядит: ${same.join('; ')}` : '', html: cellFb(x, e),
        sayAfter: plain(e[0]),
      };
    },
  },
];

const whereForm = (t, v) => {
  const out = [];
  t.cells.forEach((row, rr) => row.forEach((g, cc) => { if (g && cellForms(g).some(y => lc(y) === lc(v))) out.push(cellLabel(t, rr, cc)); }));
  return out.length ? `${v} — это ${out.join('; ')}` : '';
};
const typeNorm = s => noAcc(s).replace(/ς/g, 'σ');
const lineCells = (t, kind, i) => (kind === 'r' ? t.cols.map((_, c) => ({ r: i, c })) : t.rows.map((_, r) => ({ r, c: i }))).filter(x => t.cells[x.r][x.c]);
const typeTables = o => {
  const ids = Array.isArray(o.tbls) && o.tbls.length ? o.tbls : FW_TABLES.filter(t => t.lvl === 1).map(t => t.id);
  return FW_TABLES.filter(t => ids.includes(t.id));
};
function typeLines(o) {
  const out = [];
  for (const t of typeTables(o)) {
    t.rows.forEach((_, i) => { if (lineCells(t, 'r', i).length >= 2) out.push({ t, kind: 'r', i }); });
    t.cols.forEach((_, i) => { if (lineCells(t, 'c', i).length >= 2) out.push({ t, kind: 'c', i }); });
  }
  return out;
}
const lineKey = l => `${l.t.id}:${l.kind}${l.i}`;

function typeTable(t, line, show, marks) {
  const cells = lineCells(t, line.kind, line.i);
  const idx = (r, c) => cells.findIndex(x => x.r === r && x.c === c);
  const hc = c => (line.kind === 'c' && line.i === c ? 'ph hlh' : 'ph');
  const hr = r => (line.kind === 'r' && line.i === r ? 'ph hlh' : 'ph');
  return `<table class="ref para typ"><tr><td></td>${t.cols.map((c, ci) => `<td class="${hc(ci)}">${esc(c)}</td>`).join('')}</tr>${t.rows.map((rw, r) => `
    <tr><td class="${hr(r)}">${esc(rw)}</td>${t.cols.map((_, c) => {
      const f = t.cells[r][c], k = idx(r, c);
      if (!f) return '<td>—</td>';
      if (k < 0) return `<td class="greek ${show ? '' : 'dim'}">${show ? esc(f) : '·'}</td>`;
      if (!marks) return `<td class="blank">${k + 1}</td>`;
      const m = marks[k];
      return `<td class="greek ${m.ok ? 'okc' : 'badc'}">${esc(f)}${m.ok && !m.acc ? '<br><small>ударение</small>' : ''}${!m.ok ? `<br><small><s>${esc(m.given || '—')}</s></small>` : ''}</td>`;
    }).join('')}</tr>`).join('')}</table>`;
}

FW_MODES.push({
  id: 'tblType', group: 'Служебные слова', title: 'Таблицы: напиши ряд', sub: 'впиши строку или столбец', kind: 'type',
  options: [{ key: 'show', label: 'Остальные клетки', values: [['hide', 'скрыты'], ['show', 'видны']] }],
  scopeOpts: [],
  keyed: true,
  goals: [{ tbls: FW_TABLES.map(t => t.id) }],
  units: o => typeLines(o).map(lineKey),
  size: o => typeLines(o).length,
  extra: o => {
    const ts = typeTables(o);
    return `<button class="pickbtn" id="pickTbl">📋 Таблицы: ${ts.length === FW_TABLES.length ? 'все' : ts.map(t => esc(t.short || t.title)).join(', ')}</button>`;
  },
  bindExtra(box, o, apply) {
    $q('#pickTbl', box).onclick = () => {
      const sel = new Set(typeTables(o).map(t => t.id));
      const m = document.createElement('div');
      m.className = 'modal';
      const group = lvl => FW_TABLES.filter(t => (lvl === 1 ? t.lvl === 1 : t.lvl > 1)).map(t => `<label class="row"><input type="checkbox" value="${t.id}" ${sel.has(t.id) ? 'checked' : ''}> ${esc(t.title)}</label>`).join('');
      m.innerHTML = `<div class="mbox"><h3>Какие таблицы учить</h3>
        <div class="mbtns"><button data-q="1">база</button><button data-q="all">все</button><button data-q="none">снять</button></div>
        <h4>База</h4>${group(1)}<h4>Дальше</h4>${group(2)}
        <button class="wide" data-q="ok">Готово</button></div>`;
      document.body.appendChild(m);
      const boxes = [...m.querySelectorAll('input')];
      m.addEventListener('click', e => {
        if (e.target === m) return m.remove();
        const q = e.target.dataset?.q;
        if (!q) return;
        if (q === 'ok') {
          const ids = boxes.filter(b => b.checked).map(b => b.value);
          o.tbls = ids.length ? ids : FW_TABLES.filter(t => t.lvl === 1).map(t => t.id);
          m.remove();
          apply();
        } else boxes.forEach(b => { b.checked = q === 'all' || (q === '1' && FW_TABLES.find(t => t.id === b.value).lvl === 1); });
      });
    };
  },
  gen(o, key) {
    let l;
    if (key) {
      const [tid, ki] = key.split(':');
      l = { t: FW_TABLES.find(t => t.id === tid), kind: ki[0], i: +ki.slice(1) };
    } else l = pick(typeLines(o));
    const { t, kind, i } = l;
    const cells = lineCells(t, kind, i);
    const forms = cells.map(x => t.cells[x.r][x.c]);
    const head = kind === 'r' ? t.rows[i] : t.cols[i];
    const q = {
      key: lineKey(l),
      prompt: `<p class="hint">${esc(t.title)}</p><p class="lbl">${kind === 'r' ? 'строка' : 'столбец'}: ${esc(head)} · ${forms.length} ${forms.length < 5 ? 'формы' : 'форм'}</p>${typeTable(t, l, o.show === 'show')}`,
      answer: forms.join(', '),
      sayAfter: forms.map(f => cellForms(f)[0]).join(', '),
      marks: null,
      grade(s) {
        const given = s.split(/[\s,;.]+/).filter(Boolean);
        q.marks = forms.map((f, k) => {
          const g = given[k] || '';
          const vars = cellForms(f);
          const ok = vars.some(v => typeNorm(v) === typeNorm(g));
          const acc = vars.some(v => lc(v) === lc(g));
          return { ok, acc, given: g };
        });
        return q.marks.every(m => m.ok);
      },
      html: () => {
        const ex = cells.map(x => t.ex[`${x.r}.${x.c}`]).filter(Boolean).slice(0, 3);
        return `<div class="fwfb">${typeTable(t, l, true, q.marks || forms.map(() => ({ ok: false, given: '' })))}${q.marks && q.marks.some(m => m.ok && !m.acc) ? '<p class="fwnote">В клетках с пометкой «ударение» форма засчитана, но ударение пропущено или стоит не там.</p>' : ''}${ex.map(e => exHtml(e)).join('')}${t.note ? `<p class="fwnote">${esc(t.note)}</p>` : ''}</div>`;
      },
    };
    return q;
  },
  ref: () => ({ html: FW_TABLES.map(t => tableRef(t, false)).join('') }),
  cheat: (o, q) => tableCheat(q),
});
