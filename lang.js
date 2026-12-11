export const api = '1.0.0';
export const code = 'el';
export const speech = 'el-GR';
export const voice = /^el/i;
export const locale = 'el';

const ONES_N = ['μηδέν', 'ένα', 'δύο', 'τρία', 'τέσσερα', 'πέντε', 'έξι', 'εφτά', 'οχτώ', 'εννιά'];
const ONES_F = { 1: 'μία', 3: 'τρεις', 4: 'τέσσερις' };
const ONES_M = { 1: 'ένας', 3: 'τρεις', 4: 'τέσσερις' };
const TEENS_N = ['δέκα', 'έντεκα', 'δώδεκα', 'δεκατρία', 'δεκατέσσερα', 'δεκαπέντε', 'δεκαέξι', 'δεκαεφτά', 'δεκαοχτώ', 'δεκαεννιά'];
const TEENS_FM = { 13: 'δεκατρείς', 14: 'δεκατέσσερις' };
const TENS = { 2: 'είκοσι', 3: 'τριάντα', 4: 'σαράντα', 5: 'πενήντα', 6: 'εξήντα', 7: 'εβδομήντα', 8: 'ογδόντα', 9: 'ενενήντα' };
const HUNDREDS = { 2: 'διακόσι', 3: 'τριακόσι', 4: 'τετρακόσι', 5: 'πεντακόσι', 6: 'εξακόσι', 7: 'εφτακόσι', 8: 'οχτακόσι', 9: 'εννιακόσι' };
const H_END = { n: 'α', f: 'ες', m: 'οι' };

function unit(n, g) {
  if (g === 'f' && ONES_F[n]) return ONES_F[n];
  if (g === 'm' && ONES_M[n]) return ONES_M[n];
  return ONES_N[n];
}

function below100(n, g) {
  if (n < 10) return unit(n, g);
  if (n < 20) return g !== 'n' && TEENS_FM[n] ? TEENS_FM[n] : TEENS_N[n - 10];
  const t = Math.floor(n / 10), u = n % 10;
  return u ? `${TENS[t]} ${unit(u, g)}` : TENS[t];
}

function below1000(n, g) {
  if (n < 100) return below100(n, g);
  const h = Math.floor(n / 100), r = n % 100;
  const head = h === 1 ? (r ? 'εκατόν' : 'εκατό') : HUNDREDS[h] + H_END[g];
  return r ? `${head} ${below100(r, g)}` : head;
}

export function num(n, g = 'n') {
  if (n === 0) return 'μηδέν';
  const parts = [];
  const mil = Math.floor(n / 1e6);
  const th = Math.floor((n % 1e6) / 1000);
  const rest = n % 1000;
  if (mil) parts.push(mil === 1 ? 'ένα εκατομμύριο' : `${below1000(mil, 'n')} εκατομμύρια`);
  if (th) parts.push(th === 1 ? { n: 'χίλια', f: 'χίλιες', m: 'χίλιοι' }[g] : `${below1000(th, 'f')} χιλιάδες`);
  if (rest) parts.push(below1000(rest, g));
  return parts.join(' ');
}

export function price(euros, cents, style = 'full') {
  const e = euros === 1 ? 'ένα ευρώ' : `${num(euros)} ευρώ`;
  const c = cents === 1 ? 'ένα λεπτό' : `${num(cents)} λεπτά`;
  if (!cents) return e;
  if (!euros) return c;
  if (style === 'short') return `${num(euros)} και ${num(cents)}`;
  return `${e} και ${c}`;
}

const HALF = {
  1: 'μιάμιση', 2: 'δυόμισι', 3: 'τρεισήμισι', 4: 'τεσσερισήμισι', 5: 'πεντέμισι', 6: 'εξίμισι',
  7: 'εφτάμισι', 8: 'οχτώμισι', 9: 'εννιάμισι', 10: 'δεκάμισι', 11: 'εντεκάμισι', 12: 'δωδεκάμισι',
};

export function timeSpoken(h, m) {
  const next = h === 12 ? 1 : h + 1;
  if (m === 0) return `${num(h, 'f')} η ώρα`;
  if (m === 15) return `${num(h, 'f')} και τέταρτο`;
  if (m === 30) return HALF[h];
  if (m === 45) return `${num(next, 'f')} παρά τέταρτο`;
  if (m < 30) return `${num(h, 'f')} και ${num(m)}`;
  return `${num(next, 'f')} παρά ${num(60 - m)}`;
}

export function timeDigital(h, m) {
  if (m === 0) return `${num(h, 'f')} ακριβώς`;
  return `${num(h, 'f')} και ${num(m)}`;
}

export const MONTHS_GEN = ['Ιανουαρίου', 'Φεβρουαρίου', 'Μαρτίου', 'Απριλίου', 'Μαΐου', 'Ιουνίου', 'Ιουλίου', 'Αυγούστου', 'Σεπτεμβρίου', 'Οκτωβρίου', 'Νοεμβρίου', 'Δεκεμβρίου'];
export const MONTHS = ['Ιανουάριος', 'Φεβρουάριος', 'Μάρτιος', 'Απρίλιος', 'Μάιος', 'Ιούνιος', 'Ιούλιος', 'Αύγουστος', 'Σεπτέμβριος', 'Οκτώβριος', 'Νοέμβριος', 'Δεκέμβριος'];
export const MONTHS_RU = ['январь', 'февраль', 'март', 'апрель', 'май', 'июнь', 'июль', 'август', 'сентябрь', 'октябрь', 'ноябрь', 'декабрь'];
export const DAYS = ['Δευτέρα', 'Τρίτη', 'Τετάρτη', 'Πέμπτη', 'Παρασκευή', 'Σάββατο', 'Κυριακή'];
export const DAYS_RU = ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'];

export function date(d, m) {
  return `${d === 1 ? 'πρώτη' : num(d, 'f')} ${MONTHS_GEN[m - 1]}`;
}

export function phone(digits) {
  const pairs = digits.match(/\d{2}/g);
  return pairs.map(p => (p[0] === '0' ? `μηδέν ${num(+p[1])}` : num(+p))).join(', ');
}

export const isTarget = s => /[α-ωά-ώ]/i.test(s);
export const wrongLayout = s => /[a-zа-яё]/i.test(s) && !/[α-ωά-ώ]/i.test(s);
export const norm = s => s.toLocaleLowerCase('el').normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC').replace(/ς/g, 'σ').replace(/[^α-ω0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
export const exact = s => s.toLocaleLowerCase('el').replace(/[^\p{L}\p{M}0-9 ]+/gu, ' ').replace(/\s+/g, ' ').trim();
const colloq = s => s.replace(/επτ/g, 'εφτ').replace(/οκτ/g, 'οχτ').replace(/εννέα/g, 'εννιά').replace(/εννεα/g, 'εννια');
export const numNorm = s => colloq(norm(s));
export const numExact = s => colloq(exact(s));
export const sayNorm = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ς/g, 'σ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
export const lc = s => s.toLocaleLowerCase('el');
export const noAcc = s => lc(s).normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC');
export const typeNorm = s => noAcc(s).replace(/ς/g, 'σ');
export const phon = s => noAcc(s).replace(/ς/g, 'σ').replace(/ει|οι|υι|η|υ/g, 'ι').replace(/αι/g, 'ε').replace(/ω/g, 'ο').replace(/(.)\1/g, '$1').replace(/[^α-ω ]/g, '').trim();
export const capLike = (form, sample) => (sample && sample[0] !== lc(sample[0]) ? form[0].toLocaleUpperCase('el') + form.slice(1) : form);
export const cap = s => s[0].toLocaleUpperCase('el') + s.slice(1);
export const unaccentUpper = w => w.normalize('NFD').replace(/́/g, '').normalize('NFC').toUpperCase();
export const unaccentLower = w => w.normalize('NFD').replace(/́/g, '').normalize('NFC').toLowerCase();

const wordUnits = (n, pre) => (n <= 20 || n % 10 === 0 ? [`${pre}${n}`] : [`${pre}${n - n % 10}`, `${pre}${n % 10}`]);
export const SPOKEN_UNITS = [...Array.from({ length: 12 }, (_, i) => `h${i + 1}`), ...Array.from({ length: 12 }, (_, i) => `m${i * 5}`)];
export const DIGITAL_UNITS = [...Array.from({ length: 19 }, (_, i) => `h${i + 5}`), ...Array.from({ length: 21 }, (_, i) => `m${i}`), 'm30', 'm40', 'm50'];
export function timeParts(h, m, style) {
  if (style === 'digital') {
    const mins = m === 0 ? ['m0'] : wordUnits(m, 'm');
    return { hour: [`h${h}`], min: mins };
  }
  const word = m > 30 ? (h === 12 ? 1 : h + 1) : h;
  return { hour: [`h${word}`], min: [`m${m}`] };
}
export const dayUnits = d => (d === 1 ? ['d1'] : d === 21 || d === 31 ? [`d${d - 1}`, 'dμία'] : wordUnits(d, 'd'));
export const DATE_UNITS = [...Array.from({ length: 20 }, (_, i) => `d${i + 1}`), 'd30', 'dμία', ...Array.from({ length: 12 }, (_, i) => `M${i + 1}`)];

const escH = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pad = n => String(n).padStart(2, '0');
export function timeGloss(h, m, spoken) {
  const next = h === 12 ? 1 : h + 1;
  const hh = n => `<b>${n}</b>`;
  let parts, rule;
  if (!spoken) {
    parts = m === 0 ? [[num(h, 'f'), hh(h)], ['ακριβώς', 'ровно']] : [[num(h, 'f'), hh(h)], ['και', 'и'], [num(m), `${hh(m)} мин`]];
    rule = 'Табло и объявления: часы (0–23) + «και» + минуты. Просто читай как написано.';
  } else if (m === 0) {
    parts = [[num(h, 'f'), hh(h)], ['η ώρα', 'час (ровно)']];
    rule = `«${num(h, 'f')} η ώρα» — ровно ${h}:00.`;
  } else if (m === 30) {
    parts = [[timeSpoken(h, m), `${hh(h)} с половиной`]];
    rule = `Половина — одним словом: число + «-μισι» («μισή» — половина). ${h} с половиной = ${h}:30.`;
  } else if (m < 30) {
    parts = [[num(h, 'f'), hh(h)], ['και', 'и'], m === 15 ? ['τέταρτο', 'четверть'] : [num(m), `${hh(m)} мин`]];
    rule = `До получаса минуты ПРИБАВЛЯЮТ к текущему часу: ${h} и ${m === 15 ? 'четверть' : m} = ${h}:${pad(m)}.`;
  } else {
    parts = [[num(next, 'f'), hh(next)], ['παρά', 'без'], m === 45 ? ['τέταρτο', 'четверти'] : [num(60 - m), `${hh(60 - m)} мин`]];
    rule = `После получаса называют СЛЕДУЮЩИЙ час и сколько до него осталось («παρά» = «без»): ${next} без ${m === 45 ? 'четверти' : 60 - m} = ${h}:${pad(m)}. Как по-русски «без пяти пять».`;
  }
  return `<div class="tgloss"><div class="tparts">${parts.map(([g, r]) => `<span><b class="greek">${escH(g)}</b><small>${r}</small></span>`).join('')}</div><p class="fwnote">${rule}</p></div>`;
}
export const NUM_GENDERS = ['n', 'f', 'm'];
export const numForms = n => [num(n), num(n, 'f'), num(n, 'm')];
export function numRows(n, shown) {
  const nt = num(n), ft = num(n, 'f'), mt = num(n, 'm');
  const rows = [{ label: `${shown} — средний род (счёт, цены, το)`, text: nt }];
  if (ft === mt && ft !== nt) rows.push({ label: 'мужской и женский род (ο, η, ώρα, χιλιάδες)', text: ft });
  else {
    if (mt !== nt) rows.push({ label: 'мужской род (ο)', text: mt });
    if (ft !== nt) rows.push({ label: 'женский род (η, ώρα, χιλιάδες)', text: ft });
  }
  return rows;
}
export const MONTHS_RU_GEN = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
