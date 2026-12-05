import { fail, round } from '../core/kit.js';
import { fmt } from '../core/format.js';
import {
  parseAmount, toPaise, indianWords, internationalWords, digitWords, applyCase, LANGS, wordsToNumber, formatAmount, groupIndian,
} from '../lib/numbers-words.js';
import { SCRIPTS } from '../lib/numbers-script.js';


// ---- shared helpers -------------------------------------------------------------------------
const txt = (id, label, value, extra = {}) => ({ id, label, type: 'textarea', value, required: true, ...extra });
const line = (id, label, value, extra = {}) => ({ id, label, type: 'text', value, required: true, ...extra });
const check = (id, label, value = false) => ({ id, label, type: 'checkbox', value });
const CASES = [['lower', 'lower case'], ['sentence', 'Sentence case'], ['title', 'Title Case'], ['upper', 'UPPER CASE']];
const caseInput = (value = 'sentence') => ({ id: 'cs', label: 'Letter case', type: 'select', value, options: CASES });

const sign = (neg) => (neg ? 'minus ' : '');
const decimalWords = (a) => (a.frac ? ` point ${digitWords(a.frac)}` : '');

function shortIndian(a) {
  const x = Number(a.int) + (a.frac ? Number(`0.${a.frac}`) : 0);
  const [d, n] = x >= 1e7 ? [1e7, 'crore'] : x >= 1e5 ? [1e5, 'lakh'] : x >= 1e3 ? [1e3, 'thousand'] : [1, ''];
  return `${a.neg ? '-' : ''}${fmt(round(x / d, 2))}${n ? ` ${n}` : ''}`;
}

function shortIntl(a) {
  const x = Number(a.int) + (a.frac ? Number(`0.${a.frac}`) : 0);
  const [d, n] = x >= 1e12 ? [1e12, 'trillion'] : x >= 1e9 ? [1e9, 'billion'] : x >= 1e6 ? [1e6, 'million'] : x >= 1e3 ? [1e3, 'thousand'] : [1, ''];
  return `${a.neg ? '-' : ''}${fmt(round(x / d, 2), 'num', { grouping: 'intl', dp: 'auto' })}${n ? ` ${n}` : ''}`;
}

function currencyWords(a, words, [unit, sub]) {
  const { int, paise } = toPaise(a);
  const main = int || !paise ? `${words(int)} ${unit}` : '';
  const minor = paise ? `${words(BigInt(paise))} ${sub}` : '';
  return `${sign(a.neg)}${[main, minor].filter(Boolean).join(' and ')} only`;
}

// ---- exact rationals ------------------------------------------------------------------------
const babs = (x) => (x < 0n ? -x : x);
const gcd = (a, b) => { a = babs(a); b = babs(b); while (b) [a, b] = [b, a % b]; return a; };
function frac(n, d) {
  if (d === 0n) fail('Denominator cannot be zero');
  if (d < 0n) { n = -n; d = -d; }
  const g = gcd(n, d) || 1n;
  return { n: n / g, d: d / g };
}

/** Parse "3/8", "2 3/4", "-0.375", "37.5%", "0.1(6)" into an exact fraction. */
function parseRational(s) {
  const str = String(s).trim().replace(/[−–]/g, '-').replace(/\s+/g, ' ');
  let m = /^(-?)(\d+) (\d+)\/(\d+)$/.exec(str);
  if (m) {
    const d = BigInt(m[4]);
    const f = frac(BigInt(m[2]) * d + BigInt(m[3]), d);
    return m[1] ? { n: -f.n, d: f.d } : f;
  }
  m = /^(-?\d+) ?\/ ?(-?\d+)$/.exec(str);
  if (m) return frac(BigInt(m[1]), BigInt(m[2]));
  m = /^(-?)(\d*)(?:\.(\d*?))?(?:\((\d+)\))?(%?)$/.exec(str);
  if (!m || !/\d/.test(`${m[2]}${m[3] ?? ''}${m[4] ?? ''}`) || str.length > 60) {
    fail('Enter a fraction (3/8), mixed number (2 3/4), decimal (0.375), percent (37.5%) or repeating decimal (0.1(6))');
  }
  const [, neg, ip = '', a = '', b = '', pct] = m;
  let r;
  if (b) {
    // I.A(B) = (IAB − IA) / (10^|A| · (10^|B| − 1))
    r = frac(BigInt(ip + a + b || '0') - BigInt(ip + a || '0'), 10n ** BigInt(a.length) * (10n ** BigInt(b.length) - 1n));
  } else r = frac(BigInt(ip + a || '0'), 10n ** BigInt(a.length));
  if (pct) r = frac(r.n, r.d * 100n);
  return neg ? { n: -r.n, d: r.d } : r;
}

/** Exact decimal expansion with the repeating block in brackets: 1/6 → "0.1(6)". */
function decimalOf({ n, d }, maxDigits = 60) {
  const neg = n < 0n;
  let r = babs(n);
  const ip = r / d;
  r %= d;
  const digits = [];
  const seen = new Map();
  while (r && !seen.has(r) && digits.length < maxDigits) {
    seen.set(r, digits.length);
    r *= 10n;
    digits.push(String(r / d));
    r %= d;
  }
  let fp = digits.join('');
  if (r && seen.has(r)) fp = `${fp.slice(0, seen.get(r))}(${fp.slice(seen.get(r))})`;
  else if (r) fp += '…';
  return `${neg ? '-' : ''}${ip}${fp ? `.${fp}` : ''}`;
}

const fracStr = ({ n, d }) => (d === 1n ? String(n) : `${n}/${d}`);
function mixedStr({ n, d }) {
  const q = babs(n) / d;
  const r = babs(n) % d;
  if (!q || !r) return fracStr({ n, d });
  return `${n < 0n ? '-' : ''}${q} ${r}/${d}`;
}
const ratNum = ({ n, d }) => Number(n) / Number(d);

// ---- decimal rounding -----------------------------------------------------------------------
/** Multiply by 10^k exactly in decimal (no binary drift): shift(1.005, 2) = 100.5. */
function shift(x, k) {
  const [m, e] = x.toExponential().split('e');
  return Number(`${m}e${+e + k}`);
}

const ROUND_MODES = [
  ['half-up', 'Half up (away from zero)', 'Common school rounding: 2.5 → 3, −2.5 → −3'],
  ['half-even', 'Half to even (banker’s)', 'Ties go to the even digit: 2.5 → 2, 3.5 → 4'],
  ['half-down', 'Half down (toward zero)', '2.5 → 2, −2.5 → −2'],
  ['half-ceil', 'Half toward +∞', '2.5 → 3, −2.5 → −2 (JavaScript Math.round)'],
  ['half-floor', 'Half toward −∞', '2.5 → 2, −2.5 → −3'],
  ['ceil', 'Ceiling (round up)', 'Always toward +∞'],
  ['floor', 'Floor (round down)', 'Always toward −∞'],
  ['trunc', 'Truncate (toward zero)', 'Drop the extra digits'],
  ['away', 'Away from zero', 'Any extra digit rounds the magnitude up'],
];

function roundMode(x, dp, mode) {
  const s = shift(x, dp);
  const f = Math.floor(s);
  const diff = s - f;
  const half = Math.abs(diff - 0.5) < 1e-9;
  let r;
  switch (mode) {
    case 'ceil': r = Math.ceil(s); break;
    case 'floor': r = f; break;
    case 'trunc': r = Math.trunc(s); break;
    case 'away': r = s < 0 ? f : Math.ceil(s); break;
    default:
      if (!half) r = diff < 0.5 ? f : f + 1;
      else r = { 'half-up': s > 0 ? f + 1 : f, 'half-down': s > 0 ? f : f + 1, 'half-even': f % 2 === 0 ? f : f + 1, 'half-ceil': f + 1, 'half-floor': f }[mode];
  }
  return shift(r, -dp) + 0;
}

// ---- number systems -------------------------------------------------------------------------
const ROMAN = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
const ROMAN_RE = /^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/;
function toRoman(n) {
  let s = '';
  for (const [v, r] of ROMAN) while (n >= v) { s += r; n -= v; }
  return s;
}
function fromRoman(s) {
  let n = 0;
  for (let i = 0; i < s.length;) {
    const [v, r] = ROMAN.find(([, r]) => s.startsWith(r, i));
    n += v;
    i += r.length;
  }
  return n;
}

const DIGITS36 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
function parseBase(str, base) {
  let s = str.trim().replace(/[\s_]/g, '').toUpperCase();
  const neg = s.startsWith('-');
  if (neg || s.startsWith('+')) s = s.slice(1);
  const pre = { 16: '0X', 2: '0B', 8: '0O' }[base];
  if (pre && s.startsWith(pre)) s = s.slice(2);
  if (!s) fail('Enter a number');
  let v = 0n;
  const b = BigInt(base);
  for (const c of s) {
    const d = DIGITS36.indexOf(c);
    if (d < 0 || d >= base) fail(`"${c}" is not a valid base-${base} digit`);
    v = v * b + BigInt(d);
  }
  return neg ? -v : v;
}
const toBase = (v, base) => (v < 0n ? '-' : '') + babs(v).toString(base).toUpperCase();

const SI_PREFIX = { '-30': 'q', '-27': 'r', '-24': 'y', '-21': 'z', '-18': 'a', '-15': 'f', '-12': 'p', '-9': 'n', '-6': 'µ', '-3': 'm', 0: '', 3: 'k', 6: 'M', 9: 'G', 12: 'T', 15: 'P', 18: 'E', 21: 'Z', 24: 'Y', 27: 'R', 30: 'Q' };
const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
const sup = (n) => String(n).replace(/./g, (c) => SUP[c]);
/** Plain decimal string for any finite number (no exponent). */
function plain(x) {
  if (x === 0 || (Math.abs(x) < 1e21 && Math.abs(x) >= 1e-6)) return String(x);
  const [m, e] = x.toExponential().split('e');
  const digits = m.replace(/[-.]/g, '');
  const exp = +e;
  const out = exp < 0 ? `0.${'0'.repeat(-exp - 1)}${digits}`
    : digits.length > exp + 1 ? `${digits.slice(0, exp + 1)}.${digits.slice(exp + 1)}` : digits.padEnd(exp + 1, '0');
  return (x < 0 ? '-' : '') + out;
}

// Large number names: short scale (US/modern UK), long scale (traditional Europe), Indian.
const ILLIONS = ['m', 'b', 'tr', 'quadr', 'quint', 'sext', 'sept', 'oct', 'non', 'dec', 'undec', 'duodec', 'tredec', 'quattuordec', 'quindec', 'sexdec', 'septendec', 'octodec', 'novemdec', 'vigint'].map((p) => `${p}illion`);
const INDIAN_NAMES = { 2: 'sau', 3: 'hazaar (thousand)', 5: 'lakh', 7: 'crore', 9: 'arab', 11: 'kharab', 13: 'neel', 15: 'padma', 17: 'shankh' };
function largeNameRows() {
  const rows = [];
  for (let p = 2; p <= 63; p++) {
    const short = p === 2 ? 'hundred' : p === 3 ? 'thousand' : p % 3 === 0 ? ILLIONS[p / 3 - 2] : '';
    const long = p === 2 ? 'hundred' : p === 3 ? 'thousand' : p % 6 === 0 ? ILLIONS[p / 6 - 1] : p % 6 === 3 ? ILLIONS[(p - 3) / 6 - 1].replace(/ion$/, 'iard') : '';
    const ind = INDIAN_NAMES[p] || '';
    if (short || long || ind) rows.push([`10${sup(p)}`, short || '—', long || '—', ind || '—']);
  }
  rows.push(['10¹⁰⁰', 'googol', 'googol', '—'], ['10³⁰³', 'centillion', '—', '—'], ['10⁶⁰⁰', '—', 'centillion', '—']);
  return rows;
}

// Indic digit blocks all keep 0–9 at offset 0x66.
const DIGIT_SCRIPTS = [['latin', 'Western (0–9)', 0x30], ...SCRIPTS.map(([id, label, base]) => [id, label.replace(/ \(.*\)/, ''), base + 0x66])];
const INDIC_DIGIT = /[\u0966-\u096f\u09e6-\u09ef\u0a66-\u0a6f\u0ae6-\u0aef\u0b66-\u0b6f\u0be6-\u0bef\u0c66-\u0c6f\u0ce6-\u0cef\u0d66-\u0d6f0-9]/g;
const digitValue = (c) => { const cp = c.codePointAt(0); return cp <= 0x39 ? cp - 0x30 : (cp & 0x7f) - 0x66; };

// Egyptian hieroglyphs (U+13000 block): stroke, heel bone, coil of rope, lotus, finger, tadpole, Heh.
const EGYPT = ['\u{133FA}', '\u{13386}', '\u{13362}', '\u{131BC}', '\u{130AD}', '\u{13190}', '\u{13068}'];
const digitsIn = (n, base) => { const d = []; do { d.unshift(n % base); n = Math.floor(n / base); } while (n); return d; };

function amountRows(a) {
  return [
    { label: 'Indian format', value: formatAmount(a, 'in') },
    { label: 'International format', value: formatAmount(a, 'intl') },
    { label: 'In short (Indian)', value: shortIndian(a) },
    { label: 'In short (international)', value: shortIntl(a) },
  ];
}

export default [
  // ---- Numbers ------------------------------------------------------------------------------
  {
    id: 'number-to-words-indian', name: 'Number to words (lakh/crore)', type: 'calc', group: 'Number-to-words conversion',
    desc: 'Write any number or rupee amount in English words using the Indian lakh and crore system.',
    keywords: ['number to words', 'amount in words', 'lakh', 'crore', 'rupees in words', 'spell number', 'indian numbering', 'ankon ko shabdon mein'],
    inputs: [
      line('n', 'Number', '12,34,56,789.50', { help: 'Digits with or without commas; 5L, 2.5cr also work' }),
      { id: 'style', label: 'Style', type: 'select', value: 'plain', options: [['plain', 'Number (… point five)'], ['rupees', 'Rupees and paise']] },
      caseInput(), check('and', 'Use "and" (one hundred and five)'),
    ],
    compute({ n, style, cs, and }) {
      const a = parseAmount(n);
      const words = (x) => indianWords(x, { and });
      const w = style === 'rupees' ? currencyWords(a, words, ['rupees', 'paise']) : `${sign(a.neg)}${words(a.int)}${decimalWords(a)}`;
      return [{ label: 'In words', value: applyCase(w, cs) }, ...amountRows(a)];
    },
    formula: 'Groups from the right: last 3 digits (hundreds), then pairs for thousand, lakh (10⁵) and crore (10⁷).\nAbove 99 crore the crore count itself is read in lakh/thousand (e.g. 1 lakh crore = 10¹²).',
  },
  {
    id: 'number-to-words-international', name: 'Number to words (million/billion)', type: 'calc', group: 'Number-to-words conversion',
    desc: 'Spell numbers in English words using the international system: thousand, million, billion, trillion.',
    keywords: ['number to words', 'million', 'billion', 'trillion', 'spell number', 'dollars in words', 'cheque words us', 'english numbers'],
    inputs: [
      line('n', 'Number', '1,234,567.89'),
      { id: 'style', label: 'Style', type: 'select', value: 'plain', options: [['plain', 'Number (… point eight nine)'], ['dollars', 'Dollars and cents'], ['pounds', 'Pounds and pence'], ['euros', 'Euros and cents']] },
      caseInput(), check('and', 'British "and" (one hundred and five)'),
    ],
    compute({ n, style, cs, and }) {
      const a = parseAmount(n);
      const words = (x) => internationalWords(x, { and });
      const units = { dollars: ['dollars', 'cents'], pounds: ['pounds', 'pence'], euros: ['euros', 'cents'] }[style];
      const w = units ? currencyWords(a, words, units) : `${sign(a.neg)}${words(a.int)}${decimalWords(a)}`;
      return [{ label: 'In words', value: applyCase(w, cs) }, ...amountRows(a)];
    },
    formula: 'Digits are grouped in threes; each group is read as hundreds and named thousand (10³), million (10⁶), billion (10⁹), trillion (10¹²) … decillion (10³³).',
    note: 'Uses the short scale (billion = 10⁹), standard in the US, UK and India today.',
  },
  {
    id: 'number-to-words-indian-languages', name: 'Number to words in Hindi and Tamil', type: 'calc', group: 'Number-to-words conversion',
    desc: 'Write a number or rupee amount in Hindi (Devanagari) and Tamil words, with lakh and crore.',
    keywords: ['hindi number words', 'tamil number words', 'ginti', 'sankhya shabd', 'rupaye shabdon mein', 'எண் சொற்கள்', 'संख्या शब्दों में', 'regional language'],
    inputs: [
      line('n', 'Number', '1,23,456'),
      { id: 'style', label: 'Style', type: 'select', value: 'plain', options: [['plain', 'Number'], ['rupees', 'Rupees and paise']] },
    ],
    compute({ n, style }) {
      const a = parseAmount(n);
      const rows = Object.values(LANGS).map((L) => {
        let w;
        if (style === 'rupees') {
          const { int, paise } = toPaise(a);
          const r = int || !paise ? `${L.words(int)} ${L.rupees}` : '';
          const p = paise ? `${L.words(BigInt(paise))} ${L.paise}` : '';
          w = [r, p].filter(Boolean).join(L.and ? ` ${L.and} ` : ' ');
        } else w = L.words(a.int) + (a.frac ? ` ${L.point} ${digitWords(a.frac, L.digits)}` : '');
        return { label: L.name, value: (a.neg ? `${L.minus} ` : '') + w };
      });
      return [...rows, { label: 'English (Indian)', value: `${sign(a.neg)}${indianWords(a.int)}${decimalWords(a)}` }, { label: 'In figures', value: formatAmount(a, 'in') }];
    },
    formula: 'Hindi has a unique word for every number 1–99 (e.g. 56 = छप्पन); larger numbers add सौ, हज़ार, लाख and करोड़.\nTamil builds tens and hundreds (இருபத்து, நூற்று) and joins groups with ஆயிரத்து / லட்சத்து / கோடியே.',
    note: 'Tamil uses the common written form with spaces between parts (e.g. இருபத்து ஒன்று); spoken Tamil often merges them.',
  },
  {
    id: 'cheque-amount-writer', name: 'Cheque amount writer', type: 'calc', group: 'Number-to-words conversion',
    desc: 'Convert a rupee amount into the exact words and figures to write on an Indian bank cheque.',
    keywords: ['cheque', 'check writing', 'amount in words', 'rupees only', 'bank cheque', 'dd', 'demand draft', 'paise'],
    inputs: [
      { id: 'n', label: 'Amount', type: 'text', value: '125050.50', required: true, unit: '₹' },
      { id: 'cs', label: 'Letter case', type: 'select', value: 'title', options: [['title', 'Title Case'], ['upper', 'UPPER CASE']] },
    ],
    compute({ n, cs }) {
      const a = parseAmount(n, 'Amount');
      if (a.neg) fail('Cheque amount cannot be negative');
      const { int, paise } = toPaise(a);
      if (!int && !paise) fail('Amount must be more than zero');
      const w = (x) => indianWords(x).replace(/-/g, ' ');
      const words = `Rupees ${int ? w(int) : 'zero'}${paise ? ` and ${w(BigInt(paise))} paise` : ''} only`;
      const fig = `${groupIndian(String(int))}${paise ? `.${String(paise).padStart(2, '0')}` : ''}`;
      return [
        { label: 'Amount in words', value: applyCase(words, cs) },
        { label: 'Amount in figures', value: paise ? `₹ ${fig}` : `₹ ${fig}/-` },
      ];
    },
    formula: 'Amount is rounded to the nearest paisa, written in the Indian (lakh/crore) system, prefixed with "Rupees" and closed with "Only".',
    note: 'Start writing at the far left of the line and strike a line after "Only" so nothing can be added.',
  },
  {
    id: 'words-to-number', name: 'Words to number', type: 'calc', group: 'Number-to-words conversion',
    desc: 'Turn a number written in words (lakh, crore, million, point) back into digits.',
    keywords: ['words to digits', 'text to number', 'parse number words', 'lakh', 'crore', 'million', 'shabd se ank'],
    inputs: [line('w', 'Number in words', 'one crore twenty-five lakh fifty thousand and five')],
    compute({ w }) {
      const a = wordsToNumber(w);
      return [
        { label: 'Number', value: formatAmount(a, 'in') },
        { label: 'International format', value: formatAmount(a, 'intl') },
        { label: 'Plain digits', value: `${a.neg ? '-' : ''}${a.int}${a.frac ? `.${a.frac}` : ''}` },
        { label: 'Back to words', value: `${sign(a.neg)}${indianWords(a.int)}${decimalWords(a)}` },
      ];
    },
    formula: 'Units and tens are added; "hundred" multiplies; each scale word (thousand, lakh, crore, million …) multiplies everything smaller before it, so "five lakh crore" = 5 × 10⁵ × 10⁷.',
    note: 'Understands digits mixed with words ("2.5 crore"), "a hundred", "dozen", "minus" and "point".',
  },
  {
    id: 'indian-international-comma', name: 'Indian ↔ international comma format', type: 'calc', group: 'Large numbers and scale',
    desc: 'Regroup a number between Indian commas (12,34,567) and international commas (1,234,567).',
    keywords: ['comma', 'digit grouping', 'indian format', 'international format', 'thousand separator', 'lakh comma', 'number format'],
    inputs: [line('n', 'Number', '1234567890.25', { help: 'Paste with any commas or none' })],
    compute({ n }) {
      const a = parseAmount(n);
      return [...amountRows(a), { label: 'Without commas', value: `${a.neg ? '-' : ''}${a.int}${a.frac ? `.${a.frac}` : ''}` }];
    },
    formula: 'Indian: the last three digits, then groups of two (lakh, crore). International: groups of three (thousand, million, billion).',
  },
  {
    id: 'lakh-crore-converter', name: 'Lakh/crore ↔ million/billion', type: 'units', group: 'Large numbers and scale',
    desc: 'Convert between lakh, crore, arab and thousand, million, billion, trillion.',
    keywords: ['lakh to million', 'crore to million', 'crore to billion', 'million to lakh', 'billion to crore', 'arab', 'kharab', 'lakh crore'],
    from: 'crore', to: 'million', value: 1,
    units: [
      ['one', 'Ones', 1, ['unit', 'units']],
      ['hundred', 'Hundred', 1e2, ['hundreds', 'sau']],
      ['thousand', 'Thousand', 1e3, ['k', 'thousands', 'hazaar', 'hazar']],
      ['lakh', 'Lakh', 1e5, ['lac', 'lakhs', 'lacs', 'l', 'lk']],
      ['million', 'Million', 1e6, ['mn', 'millions', 'mio']],
      ['crore', 'Crore', 1e7, ['cr', 'crores', 'karod', 'karor']],
      ['billion', 'Billion', 1e9, ['bn', 'billions', 'arab', 'hundred crore']],
      ['kharab', 'Kharab (100 billion)', 1e11, ['kharb']],
      ['trillion', 'Trillion (lakh crore)', 1e12, ['tn', 'trillions', 'lakh crore']],
    ],
  },
  {
    id: 'number-base-converter', name: 'Number base converter (2–36)', type: 'calc', group: 'Numeral systems and bases',
    desc: 'Convert whole numbers of any size between binary, octal, decimal, hexadecimal and any base from 2 to 36.',
    keywords: ['binary', 'octal', 'hex', 'hexadecimal', 'decimal', 'radix', 'base 2', 'base 16', 'base 36', 'bin to dec', 'dec to hex'],
    inputs: [
      line('v', 'Number', 'FF', { maxLength: 1000 }),
      { id: 'from', label: 'From base', type: 'int', value: 16, min: 2, max: 36 },
      { id: 'to', label: 'To base', type: 'int', value: 2, min: 2, max: 36 },
    ],
    compute({ v, from, to }) {
      const x = parseBase(v, from);
      return [
        { label: `Base ${to}`, value: toBase(x, to) },
        { label: 'Decimal (10)', value: x.toString() },
        { label: 'Binary (2)', value: toBase(x, 2) },
        { label: 'Octal (8)', value: toBase(x, 8) },
        { label: 'Hexadecimal (16)', value: toBase(x, 16) },
        { label: 'Base 36', value: toBase(x, 36) },
        { label: 'Bits needed', value: x === 0n ? 1 : babs(x).toString(2).length, fmt: 'int' },
      ];
    },
    formula: 'Value = Σ digit × baseᵖᵒˢⁱᵗⁱᵒⁿ; digits 0–9 then A–Z for 10–35. Exact for any length (big integers).',
    note: 'Whole numbers only. 0x, 0b and 0o prefixes are accepted for bases 16, 2 and 8.',
  },
  {
    id: 'roman-numerals', name: 'Roman numeral converter', type: 'calc', group: 'Numeral systems and bases',
    desc: 'Convert numbers 1–3999 to Roman numerals and Roman numerals back to numbers.',
    keywords: ['roman', 'roman numerals', 'mcmxc', 'year in roman', 'numeral converter', 'i v x l c d m'],
    inputs: [line('v', 'Number or Roman numeral', '2026')],
    compute({ v }) {
      const s = v.trim().toUpperCase();
      let n;
      if (/^\d+$/.test(s)) {
        n = +s;
        if (n < 1 || n > 3999) fail('Standard Roman numerals cover 1 to 3999');
      } else if (/^[IVXLCDM]+$/.test(s)) {
        if (!ROMAN_RE.test(s)) fail(`"${s}" is not a valid Roman numeral (e.g. IIII, VX and IC are not allowed)`);
        n = fromRoman(s);
      } else fail('Enter a number (1–3999) or Roman numerals using I V X L C D M');
      const roman = toRoman(n);
      const parts = [];
      let r = n;
      for (const [val, sym] of ROMAN) while (r >= val) { parts.push([sym, val]); r -= val; }
      return {
        rows: [{ label: 'Roman numeral', value: roman }, { label: 'Number', value: n, fmt: 'raw' }],
        table: { head: ['Symbol', 'Value'], rows: parts },
      };
    },
    formula: 'I=1, V=5, X=10, L=50, C=100, D=500, M=1000. A smaller symbol before a larger one subtracts (IV=4, IX=9, XL=40, XC=90, CD=400, CM=900).',
  },
  {
    id: 'scientific-notation', name: 'Scientific, engineering and E notation', type: 'calc', group: 'Fractions and number formats',
    desc: 'Convert a number to scientific notation, engineering notation with SI prefix, E notation and plain decimal.',
    keywords: ['scientific notation', 'standard form', 'engineering notation', 'e notation', 'exponent', 'si prefix', 'power of 10'],
    inputs: [
      { id: 'x', label: 'Number', type: 'number', value: 299792458, help: 'Also accepts 6.022e23 or 1.6*10^-19' },
      { id: 'sig', label: 'Significant figures', type: 'int', value: 6, min: 1, max: 17 },
    ],
    compute({ x, sig }) {
      const [m, e] = x.toExponential(sig - 1).split('e');
      const exp = +e;
      const eng = exp - (((exp % 3) + 3) % 3);
      const em = Number(shift(x, -eng).toPrecision(sig));
      const prefix = SI_PREFIX[eng];
      return [
        { label: 'Scientific', value: `${m} × 10${sup(exp)}` },
        { label: 'E notation', value: `${m}E${exp >= 0 ? '+' : ''}${exp}` },
        { label: 'Engineering', value: `${em} × 10${sup(eng)}` },
        prefix != null && { label: 'With SI prefix', value: `${em} ${prefix}`.trim(), hint: prefix ? `${prefix} = 10${sup(eng)}` : '' },
        { label: 'Decimal', value: plain(Number(x.toPrecision(sig))) },
        { label: 'Order of magnitude', value: exp, fmt: 'raw' },
      ];
    },
    formula: 'Scientific: a × 10ⁿ with 1 ≤ |a| < 10. Engineering: exponent a multiple of 3 (1 ≤ |a| < 1000), matching SI prefixes k, M, G, m, µ, n …',
  },
  {
    id: 'fraction-decimal-percent', name: 'Fraction ↔ decimal ↔ percent', type: 'calc', group: 'Fractions and number formats',
    desc: 'Convert between fractions, mixed numbers, decimals (with repeating digits) and percentages exactly.',
    keywords: ['fraction to decimal', 'decimal to fraction', 'percent to fraction', 'fraction to percent', 'simplify fraction', 'bhinn', 'dashamlav'],
    inputs: [line('v', 'Fraction, decimal or percent', '3/8', { help: 'e.g. 3/8, 2 3/4, 0.375, 37.5%, 0.(3)' })],
    compute({ v }) {
      const r = parseRational(v);
      return [
        { label: 'Fraction (simplest)', value: fracStr(r) },
        { label: 'Mixed number', value: mixedStr(r) },
        { label: 'Decimal', value: decimalOf(r), hint: 'Digits in ( ) repeat forever' },
        { label: 'Percent', value: `${decimalOf({ n: r.n * 100n, d: r.d })}%` },
        { label: 'Ratio', value: `${r.n} : ${r.d}` },
      ];
    },
    formula: 'Decimal → fraction: digits over a power of 10, then divide by the GCD. Fraction → decimal: long division; a repeated remainder marks the repeating block.',
  },
  {
    id: 'repeating-decimal-to-fraction', name: 'Repeating decimal to fraction', type: 'calc', group: 'Fractions and number formats',
    desc: 'Convert a recurring decimal such as 0.1(6) or 2.(142857) into an exact fraction.',
    keywords: ['recurring decimal', 'repeating decimal', 'periodic decimal', 'vinculum', '0.333', 'bar notation', 'avartak dashamlav'],
    inputs: [
      line('a', 'Number before the repeating part', '0.1', { help: 'e.g. 0.1 in 0.1666…' }),
      { id: 'b', label: 'Repeating digits', type: 'text', value: '6', help: 'Digits under the bar, e.g. 6' },
    ],
    compute({ a, b }) {
      const s = a.trim();
      const rep = b.trim();
      if (!/^-?\d*(\.\d*)?$/.test(s) || !/\d/.test(s)) fail('Number before the repeating part must be a decimal such as 0.1 or 2');
      if (rep && !/^\d{1,30}$/.test(rep)) fail('Repeating digits must be 1–30 digits (0–9)');
      const r = parseRational(rep ? `${s.includes('.') ? s : `${s}.`}(${rep})` : s);
      return [
        { label: 'Fraction', value: fracStr(r) },
        { label: 'Mixed number', value: mixedStr(r) },
        { label: 'Written as', value: decimalOf(r) },
        { label: 'Decimal value', value: ratNum(r) },
      ];
    },
    formula: 'For x = I.A(B): x = (IAB − IA) ÷ (10^|A| × (10^|B| − 1)). E.g. 0.1(6) = (16 − 1) / (10 × 9) = 15/90 = 1/6.',
  },
  {
    id: 'mixed-improper-fraction', name: 'Mixed ↔ improper fraction', type: 'calc', group: 'Fractions and number formats',
    desc: 'Convert mixed numbers like 2 3/4 to improper fractions like 11/4 and back, simplified.',
    keywords: ['mixed number', 'improper fraction', 'mixed fraction', 'simplify', 'whole number fraction'],
    inputs: [line('v', 'Fraction', '2 3/4', { help: 'Mixed (2 3/4) or improper (11/4)' })],
    compute({ v }) {
      if (!/\//.test(v)) fail('Enter a fraction with "/", e.g. 2 3/4 or 11/4');
      const r = parseRational(v);
      return [
        { label: 'Improper fraction', value: fracStr(r) },
        { label: 'Mixed number', value: mixedStr(r) },
        { label: 'Decimal', value: decimalOf(r) },
      ];
    },
    formula: 'Mixed → improper: (whole × denominator + numerator) / denominator. Improper → mixed: quotient and remainder of numerator ÷ denominator.',
  },
  {
    id: 'ordinal-numbers', name: 'Ordinal numbers', type: 'calc', group: 'Number-to-words conversion',
    desc: 'Get the ordinal form of a number: 1st, 22nd, 103rd and twenty-first, one hundred and third.',
    keywords: ['ordinal', '1st 2nd 3rd', 'st nd rd th', 'first second third', 'position', 'rank'],
    inputs: [{ id: 'n', label: 'Number', type: 'int', value: 21, min: 0, max: 1e15 }],
    compute({ n }) {
      const r100 = n % 100;
      const suffix = r100 >= 11 && r100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th';
      const words = internationalWords(BigInt(n)).replace(/(\w+)$/, (w) =>
        ({ one: 'first', two: 'second', three: 'third', five: 'fifth', eight: 'eighth', nine: 'ninth', twelve: 'twelfth' }[w] || (w.endsWith('y') ? `${w.slice(0, -1)}ieth` : `${w}th`)));
      return [
        { label: 'Ordinal', value: `${n}${suffix}` },
        { label: 'In words', value: words },
      ];
    },
    formula: 'Suffix: 1 → st, 2 → nd, 3 → rd, others → th; but 11, 12, 13 (and 111, 212 …) always take th.',
  },
  {
    id: 'large-number-names', name: 'Large number names', type: 'table', group: 'Large numbers and scale',
    desc: 'Names of powers of ten in the short scale, long scale and Indian system (lakh, crore, arab, kharab).',
    keywords: ['million', 'billion', 'trillion', 'quadrillion', 'googol', 'milliard', 'arab', 'kharab', 'neel', 'padma', 'shankh', 'number names'],
    head: ['Value', 'Short scale (US/UK/India)', 'Long scale (traditional Europe)', 'Indian'],
    rows: largeNameRows,
    note: 'Short scale: each new -illion is 1000× the last. Long scale: each -illion is 10⁶× and -illiard fills the gap. Indian names above crore (arab, kharab …) are traditional; "lakh crore" is common today.',
  },
  {
    id: 'ancient-numerals', name: 'Ancient numerals (Egyptian, Mayan, Babylonian)', type: 'calc', group: 'Numeral systems and bases',
    desc: 'Write a number in Egyptian hieroglyphs, Mayan base-20 and Babylonian base-60 cuneiform numerals.',
    keywords: ['egyptian numerals', 'hieroglyph', 'mayan numerals', 'base 20', 'vigesimal', 'babylonian', 'sexagesimal', 'base 60', 'cuneiform'],
    inputs: [{ id: 'n', label: 'Number', type: 'int', value: 2026, min: 1, max: 9999999 }],
    compute({ n }) {
      const eg = digitsIn(n, 10).reverse().map((d, p) => EGYPT[p].repeat(d)).reverse().join(' ');
      const maya = digitsIn(n, 20);
      const bab = digitsIn(n, 60);
      return {
        rows: [
          { label: 'Egyptian', value: eg.replace(/\s+/g, ' ').trim() },
          { label: 'Mayan (top → bottom)', value: maya.map((d) => String.fromCodePoint(0x1d2e0 + d)).join(' ') },
          { label: 'Mayan places', value: maya.join(' . '), hint: 'base 20' },
          { label: 'Babylonian', value: bab.map((d) => ('\u{1230B}'.repeat(Math.floor(d / 10)) + '\u{12079}'.repeat(d % 10)) || '␣').join(' ') },
          { label: 'Sexagesimal places', value: bab.join(','), hint: 'base 60' },
        ],
        table: {
          head: ['System', 'Symbol', 'Value'],
          rows: [...EGYPT.map((g, p) => ['Egyptian', g, 10 ** p]), ['Babylonian', '\u{12079}', 1], ['Babylonian', '\u{1230B}', 10]],
        },
      };
    },
    formula: 'Egyptian: additive symbols for 1, 10, 100 … 10⁶. Mayan: base 20, written top to bottom. Babylonian: base 60, each place built from 𒌋 (10) and 𒁹 (1).',
    note: 'Babylonians had no true zero; an empty place is shown as ␣. Needs a font with Egyptian, Mayan and Cuneiform glyphs (e.g. Noto Sans).',
  },
  {
    id: 'indian-digits', name: 'Devanagari and Indian digits converter', type: 'calc', group: 'Numeral systems and bases',
    desc: 'Convert digits in text between Western 0–9 and Devanagari, Bengali, Tamil, Telugu and other Indian digits.',
    keywords: ['devanagari digits', 'hindi numbers', 'hindi ank', '१२३', 'bengali digits', 'tamil numerals', 'gujarati digits', 'marathi numbers', 'indian numerals'],
    inputs: [
      txt('text', 'Text with digits', 'Pin 110001, ₹2,450'),
      { id: 'to', label: 'Convert digits to', type: 'select', value: 'devanagari', options: DIGIT_SCRIPTS.map(([id, label]) => [id, label]) },
    ],
    compute({ text, to }) {
      const base = DIGIT_SCRIPTS.find((s) => s[0] === to)[2];
      let count = 0;
      const out = text.replace(INDIC_DIGIT, (c) => { count++; return String.fromCharCode(base + digitValue(c)); });
      return {
        rows: [{ label: 'Result', value: out }, { label: 'Digits converted', value: count, fmt: 'int' }],
        table: { head: ['Script', ...'0123456789'], rows: DIGIT_SCRIPTS.map(([, label, b]) => [label, ...[...Array(10)].map((_, i) => String.fromCharCode(b + i))]) },
      };
    },
    formula: 'Every Indian script stores digits 0–9 at the same offset of its Unicode block, so each digit maps one-to-one.',
  },
  {
    id: 'significant-figures', name: 'Significant figures', type: 'calc', group: 'Rounding and precision',
    desc: 'Count the significant figures in a number and round it to any number of significant figures.',
    keywords: ['sig figs', 'significant digits', 'round to significant figures', 'precision', 'sigfig counter'],
    inputs: [
      line('v', 'Number', '0.004560', { help: 'Type it exactly as written; trailing zeros matter' }),
      { id: 'n', label: 'Round to', type: 'int', unit: 'sig figs', value: 2, min: 1, max: 17 },
    ],
    compute({ v, n }) {
      const s = v.trim().replace(/[−–]/g, '-').replace(/,/g, '');
      const m = /^[+-]?(\d*)(?:\.(\d*))?(?:e[+-]?\d+)?$/i.exec(s);
      if (!m || !/\d/.test(m[1] + (m[2] || ''))) fail('Enter a plain number such as 0.004560, 1200 or 6.02e23');
      const x = Number(s);
      if (!Number.isFinite(x)) fail('Number is too large');
      const hasPoint = m[2] !== undefined;
      const all = (m[1] + (m[2] || '')).replace(/^0+/, '');
      let count = hasPoint ? all.length : all.replace(/0+$/, '').length;
      if (!all) count = Math.max(1, (m[2] || '').length);
      const ambiguous = !hasPoint && /[1-9]0+$/.test(m[1]);
      const r = x.toPrecision(n);
      return [
        { label: 'Significant figures', value: count, fmt: 'int', hint: ambiguous ? 'Trailing zeros without a decimal point are ambiguous' : '' },
        { label: `Rounded to ${n} s.f.`, value: r.includes('e') ? plain(Number(r)) : r },
        { label: 'Scientific', value: x.toExponential(n - 1).replace(/e\+?/, ' × 10^') },
        { label: 'Decimal places', value: hasPoint ? m[2].length : 0, fmt: 'int' },
      ];
    },
    formula: 'Non-zero digits count; zeros between them count; leading zeros never count; trailing zeros count only after a decimal point.',
  },
  {
    id: 'rounding-modes', name: 'Rounding (all modes)', type: 'calc', group: 'Rounding and precision',
    desc: 'Round a number with half-up, half-even (banker’s), ceiling, floor, truncate and other rounding modes.',
    keywords: ['round', 'rounding', 'bankers rounding', 'half even', 'round half up', 'ceiling', 'floor', 'truncate', 'decimal places'],
    inputs: [
      { id: 'x', label: 'Number', type: 'number', value: 2.345 },
      { id: 'dp', label: 'Decimal places', type: 'int', value: 2, min: -10, max: 12, help: 'Negative rounds to tens, hundreds …' },
      { id: 'mode', label: 'Main mode', type: 'select', value: 'half-up', options: ROUND_MODES.map(([id, label]) => [id, label]) },
    ],
    compute({ x, dp, mode }) {
      const main = roundMode(x, dp, mode);
      return {
        rows: [{ label: 'Rounded', value: main, fmt: 'raw' }],
        table: { head: ['Mode', 'Result', 'Rule'], rows: ROUND_MODES.map(([id, label, rule]) => [label, String(roundMode(x, dp, id)), rule]) },
      };
    },
    formula: 'The number is shifted by 10^places in decimal (avoiding binary float errors such as 1.005 → 1.00), rounded to an integer by the chosen rule, and shifted back.',
  },
  {
    id: 'round-to-nearest', name: 'Round to nearest 5, 10, 100', type: 'calc', group: 'Rounding and precision',
    desc: 'Round a number or price to the nearest 5, 10, 50, 100, 1000 or any step, up, down or nearest.',
    keywords: ['round to nearest', 'nearest 10', 'nearest 100', 'nearest 5', 'mround', 'ceiling to multiple', 'round price', 'nearest rupee'],
    inputs: [
      { id: 'x', label: 'Number', type: 'number', value: 1247 },
      { id: 'step', label: 'Nearest multiple of', type: 'number', value: 50, gt: 0 },
      { id: 'mode', label: 'Direction', type: 'select', value: 'nearest', options: [['nearest', 'Nearest'], ['up', 'Up'], ['down', 'Down']] },
    ],
    compute({ x, step, mode }) {
      const to = (st) => {
        const q = round(x / st, 9);
        const k = mode === 'up' ? Math.ceil(q) : mode === 'down' ? Math.floor(q) : Math.sign(q) * Math.round(Math.abs(q));
        return round(k * st, 10) + 0;
      };
      const r = to(step);
      return {
        rows: [{ label: 'Rounded', value: r }, { label: 'Difference', value: round(r - x, 10) }],
        table: { head: ['Multiple of', 'Result'], rows: [0.05, 0.5, 1, 5, 10, 50, 100, 500, 1000, 10000, 100000].map((s) => [s, to(s)]) },
      };
    },
    formula: 'Result = round(x ÷ step) × step (ties round away from zero); "up" uses ceiling, "down" uses floor.',
  },

  // ---- Text ---------------------------------------------------------------------------------

  // ---- Scripts and codes --------------------------------------------------------------------

  // ---- Word play ----------------------------------------------------------------------------
];
