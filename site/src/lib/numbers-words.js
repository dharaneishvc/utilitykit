// Number ↔ words in English (Indian and international systems), Hindi and Tamil. Pure.
// Integers are BigInt so very large amounts stay exact.

import { fail } from '../core/kit.js';
import { parseNumber, isGrouped, asciiDigits, numberTip } from '../core/expr.js';

const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const SHORT_SCALE = ['', 'thousand', 'million', 'billion', 'trillion', 'quadrillion', 'quintillion',
  'sextillion', 'septillion', 'octillion', 'nonillion', 'decillion'];
export const MAX_DIGITS = 33;

/**
 * Parse an amount typed by the user. Plain decimals ("1,23,456.78") are parsed exactly;
 * anything else goes through the expression parser ("5L", "2.5cr", "12*3").
 * Returns { neg, int: BigInt, frac: string of decimal digits }.
 */
export function parseAmount(s, label = 'Number') {
  const str = asciiDigits(String(s ?? '')).trim().replace(/[−–]/g, '-');
  if (!str) fail(`${label} is required`);
  let m = /^(-?)([\d,]*)(?:\.(\d*))?$/.exec(str);
  if (!m || !/\d/.test(m[2] + (m[3] || '')) || (m[2].includes(',') && !isGrouped(m[2]))) {
    const x = parseNumber(str);
    if (Number.isNaN(x)) fail(`${label}: enter a number such as 125000, 1,25,000 or 1.25L${numberTip(str) && `. ${numberTip(str)}`}`);
    if (Math.abs(x) >= 1e21) fail(`${label} is too large; type it out in full digits`);
    m = /^(-?)(\d*)(?:\.(\d*))?$/.exec(x.toFixed(10).replace(/\.?0+$/, ''));
  }
  const digits = m[2].replace(/,/g, '') || '0';
  if (digits.replace(/^0+/, '').length > MAX_DIGITS) fail(`${label} has too many digits (max ${MAX_DIGITS})`);
  const frac = (m[3] || '').replace(/0+$/, '');
  const int = BigInt(digits);
  return { neg: m[1] === '-' && (int > 0n || frac !== ''), int, frac };
}

/** Round an amount to 2 decimals (paise/cents); returns { int, paise } as BigInt / number. */
export function toPaise({ int, frac }) {
  const f = (frac + '000').slice(0, 3);
  let paise = Math.round(+f / 10);
  let i = int;
  if (paise === 100) { i += 1n; paise = 0; }
  return { int: i, paise };
}

function below100(n) {
  n = Number(n);
  return n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : '');
}

function below1000(n, and) {
  n = Number(n);
  const h = Math.floor(n / 100);
  const r = n % 100;
  if (!h) return below100(r);
  return `${ONES[h]} hundred` + (r ? `${and ? ' and ' : ' '}${below100(r)}` : '');
}

function joinLast(parts, last, and) {
  if (last) {
    if (and && parts.length && last < 100n) parts.push(`and ${below100(last)}`);
    else parts.push(below1000(last, and));
  }
  return parts.join(' ');
}

/** English words, Indian system: 12,34,56,789 → "twelve crore thirty-four lakh …". */
export function indianWords(n, { and = false } = {}) {
  if (n === 0n) return 'zero';
  const parts = [];
  const crore = n / 10000000n;
  let r = n % 10000000n;
  if (crore) parts.push(`${indianWords(crore, { and })} crore`);
  const lakh = r / 100000n;
  r %= 100000n;
  if (lakh) parts.push(`${below100(lakh)} lakh`);
  const th = r / 1000n;
  r %= 1000n;
  if (th) parts.push(`${below100(th)} thousand`);
  return joinLast(parts, r, and);
}

/** English words, international (short-scale) system: 1,234,567 → "one million two hundred …". */
export function internationalWords(n, { and = false } = {}) {
  if (n === 0n) return 'zero';
  const groups = [];
  for (let x = n; x > 0n; x /= 1000n) groups.push(x % 1000n);
  if (groups.length > SHORT_SCALE.length) fail('Number is too large for named scales (max 10³⁶ − 1)');
  const parts = [];
  for (let g = groups.length - 1; g >= 1; g--) if (groups[g]) parts.push(`${below1000(groups[g], and)} ${SHORT_SCALE[g]}`);
  return joinLast(parts, groups[0], and);
}

export const digitWords = (digits, names = ONES) => [...digits].map((d) => names[+d]).join(' ');

/** "one hundred twenty-three" → "One Hundred Twenty-Three" / UPPER. */
export function applyCase(s, mode) {
  if (mode === 'upper') return s.toUpperCase();
  if (mode === 'title') return s.replace(/(^|[\s-])([a-z])/g, (_, a, b) => a + b.toUpperCase());
  if (mode === 'sentence') return s.charAt(0).toUpperCase() + s.slice(1);
  return s;
}

// ---- Hindi -------------------------------------------------------------------------------
const HI = ('शून्य एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस ' +
  'बीस इक्कीस बाईस तेईस चौबीस पच्चीस छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस ' +
  'चालीस इकतालीस बयालीस तैंतालीस चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ ' +
  'साठ इकसठ बासठ तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उन्यासी ' +
  'अस्सी इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानबे बानबे तिरानबे चौरानबे पचानबे छियानबे सत्तानबे अट्ठानबे निन्यानबे').split(' ');

export function hindiWords(n) {
  if (n === 0n) return HI[0];
  const parts = [];
  const crore = n / 10000000n;
  let r = n % 10000000n;
  if (crore) parts.push(`${hindiWords(crore)} करोड़`);
  for (const [div, name] of [[100000n, 'लाख'], [1000n, 'हज़ार'], [100n, 'सौ']]) {
    const q = r / div;
    r %= div;
    if (q) parts.push(`${HI[Number(q)]} ${name}`);
  }
  if (r) parts.push(HI[Number(r)]);
  return parts.join(' ');
}

// ---- Tamil -------------------------------------------------------------------------------
const TA_UNITS = ['பூஜ்ஜியம்', 'ஒன்று', 'இரண்டு', 'மூன்று', 'நான்கு', 'ஐந்து', 'ஆறு', 'ஏழு', 'எட்டு', 'ஒன்பது'];
const TA_TEENS = ['பத்து', 'பதினொன்று', 'பன்னிரண்டு', 'பதின்மூன்று', 'பதினான்கு', 'பதினைந்து', 'பதினாறு', 'பதினேழு', 'பதினெட்டு', 'பத்தொன்பது'];
const TA_TENS = ['', '', 'இருபது', 'முப்பது', 'நாற்பது', 'ஐம்பது', 'அறுபது', 'எழுபது', 'எண்பது', 'தொண்ணூறு'];
const TA_TENS_C = ['', '', 'இருபத்து', 'முப்பத்து', 'நாற்பத்து', 'ஐம்பத்து', 'அறுபத்து', 'எழுபத்து', 'எண்பத்து', 'தொண்ணூற்று'];
const TA_HUND = ['', 'நூறு', 'இருநூறு', 'முந்நூறு', 'நானூறு', 'ஐந்நூறு', 'அறுநூறு', 'எழுநூறு', 'எண்ணூறு', 'தொள்ளாயிரம்'];
const TA_HUND_C = ['', 'நூற்று', 'இருநூற்று', 'முந்நூற்று', 'நானூற்று', 'ஐந்நூற்று', 'அறுநூற்று', 'எழுநூற்று', 'எண்ணூற்று', 'தொள்ளாயிரத்து'];

function taBelow100(n) {
  if (n < 10) return TA_UNITS[n];
  if (n < 20) return TA_TEENS[n - 10];
  const t = Math.floor(n / 10);
  return n % 10 ? `${TA_TENS_C[t]} ${TA_UNITS[n % 10]}` : TA_TENS[t];
}

function taBelow1000(n) {
  const h = Math.floor(n / 100);
  const r = n % 100;
  if (!h) return taBelow100(r);
  return r ? `${TA_HUND_C[h]} ${taBelow100(r)}` : TA_HUND[h];
}

// "ஆயிரம்" → "ஆயிரத்து", "கோடி" → "கோடியே" when more words follow.
const taJoin = (w) => (w.endsWith('ம்') ? `${w.slice(0, -2)}த்து` : w.endsWith('கோடி') ? `${w}யே` : w);

// 5 → ஐந்தாயிரம், 11 → பதினோராயிரம், 21 → இருபத்து ஓராயிரம்
function taThousands(n) {
  if (n === 1) return 'ஆயிரம்';
  if (n === 3) return 'மூவாயிரம்';
  const w = taBelow100(n);
  if (w.endsWith('ஒன்று')) return `${w.slice(0, -5)}ஓராயிரம்`;
  if (w.endsWith('ொன்று')) return `${w.slice(0, -5)}ோராயிரம்`;
  return w.endsWith('ு') ? `${w.slice(0, -1)}ாயிரம்` : `${w} ஆயிரம்`;
}

export function tamilWords(n) {
  if (n === 0n) return TA_UNITS[0];
  const parts = [];
  const crore = n / 10000000n;
  let r = n % 10000000n;
  if (crore) parts.push(crore === 1n ? 'ஒரு கோடி' : `${tamilWords(crore)} கோடி`);
  const lakh = Number(r / 100000n);
  r %= 100000n;
  if (lakh) parts.push(lakh === 1 ? 'ஒரு லட்சம்' : `${taBelow100(lakh)} லட்சம்`);
  const th = Number(r / 1000n);
  r %= 1000n;
  if (th) parts.push(taThousands(th));
  if (r) parts.push(taBelow1000(Number(r)));
  return parts.map((w, i) => (i < parts.length - 1 ? taJoin(w) : w)).join(' ');
}

export const LANGS = {
  hi: { name: 'Hindi', words: hindiWords, point: 'दशमलव', minus: 'ऋण', digits: HI.slice(0, 10), rupees: 'रुपये', paise: 'पैसे', and: 'और' },
  ta: { name: 'Tamil', words: tamilWords, point: 'புள்ளி', minus: 'கழித்தல்', digits: TA_UNITS, rupees: 'ரூபாய்', paise: 'பைசா', and: '' },
};

// ---- Words → number ------------------------------------------------------------------------
const WORD_VALUES = Object.fromEntries([
  ...ONES.map((w, i) => [w, i]), ...TENS.slice(2).map((w, i) => [w, (i + 2) * 10]),
  ['oh', 0], ['nought', 0], ['naught', 0], ['nil', 0], ['a', 1], ['an', 1], ['dozen', 12], ['score', 20],
]);
const SCALES = {
  hundred: 100n, thousand: 1000n, k: 1000n, lakh: 100000n, lakhs: 100000n, lac: 100000n, lacs: 100000n, crore: 10n ** 7n, crores: 10n ** 7n,
  arab: 10n ** 9n, kharab: 10n ** 11n, ...Object.fromEntries(SHORT_SCALE.slice(2).map((w, i) => [w, 1000n ** BigInt(i + 2)])),
};
const DIGIT_WORDS = Object.fromEntries(ONES.slice(0, 10).map((w, i) => [w, String(i)]).concat([['oh', '0'], ['nought', '0']]));

/** Parse "one lakh twenty-five thousand", "3.5 crore", "minus twelve point five". Returns { neg, int, frac }. */
export function wordsToNumber(text) {
  const tokens = String(text).toLowerCase().replace(/[‐‑–—-]/g, ' ').replace(/,/g, ' ').split(/\s+/).filter(Boolean);
  if (!tokens.length) fail('Type a number in words, e.g. "one lakh twenty-five thousand"');
  let neg = false;
  let frac = '';
  const stack = []; // [{ value, scale }] completed segments
  let cur = null;
  let i = 0;
  if (tokens[0] === 'minus' || tokens[0] === 'negative') { neg = true; i++; }
  for (; i < tokens.length; i++) {
    const w = tokens[i];
    if (w === 'and' || w === 'rupees' || w === 'only') continue;
    if (w === 'point' || w === 'decimal') {
      for (i++; i < tokens.length && Object.hasOwn(DIGIT_WORDS, tokens[i]); i++) frac += DIGIT_WORDS[tokens[i]];
      if (!frac) fail('Say the digits after "point", e.g. "two point five"');
      i--;
      continue;
    }
    if (/^\d+(\.\d+)?$/.test(w)) {
      if (cur !== null || frac) fail(`Unexpected "${w}"`);
      const [a, b = ''] = w.split('.');
      cur = BigInt(a);
      frac = b;
      continue;
    }
    if (Object.hasOwn(WORD_VALUES, w)) {
      if (frac) fail(`Unexpected "${w}" after the decimal part`);
      const v = BigInt(WORD_VALUES[w]);
      if (w === 'dozen' || w === 'score') cur = (cur ?? 1n) * v;
      else cur = (cur ?? 0n) + v;
      continue;
    }
    if (Object.hasOwn(SCALES, w)) {
      const s = SCALES[w];
      if (s === 100n && !frac) { cur = (cur ?? 1n) * 100n; continue; }
      // "2.5 lakh": apply a numeric decimal to the scale
      if (frac) {
        const f = BigInt(frac);
        const d = 10n ** BigInt(frac.length);
        const total = (cur ?? 0n) * s + (f * s) / d;
        const rem = (f * s) % d;
        frac = rem ? String(rem).padStart(frac.length, '0').replace(/0+$/, '') : '';
        stackPush(stack, total, s, true);
        cur = null;
        continue;
      }
      stackPush(stack, cur, s, false);
      cur = null;
      continue;
    }
    fail(`Unknown word "${w}"`);
  }
  const int = (cur ?? 0n) + stack.reduce((a, x) => a + x.value, 0n);
  if (!stack.length && cur === null && !frac) fail('No number found');
  if (String(int).length > MAX_DIGITS) fail('Number is too large');
  return { neg: neg && (int > 0n || !!frac), int, frac: frac.replace(/0+$/, '') };
}

// Multiply everything smaller than `scale` (plus the current value) by it: "five lakh crore" = 5 × 10⁵ × 10⁷.
function stackPush(stack, cur, scale, scaled) {
  let v = cur ?? 0n;
  let popped = false;
  while (stack.length && stack[stack.length - 1].scale < scale) { v += stack.pop().value; popped = true; }
  if (cur === null && !popped) v = 1n;
  stack.push({ value: scaled ? v : v * scale, scale });
}

// ---- Grouping ------------------------------------------------------------------------------
export function groupIndian(digits) {
  if (digits.length <= 3) return digits;
  const head = digits.slice(0, -3);
  return `${head.replace(/\B(?=(\d{2})+$)/g, ',')},${digits.slice(-3)}`;
}
export const groupInternational = (digits) => digits.replace(/\B(?=(\d{3})+$)/g, ',');

/** Format { neg, int, frac } as a digit string with the chosen grouping. */
export function formatAmount({ neg, int, frac }, system = 'in') {
  const g = system === 'in' ? groupIndian : groupInternational;
  return `${neg ? '-' : ''}${g(String(int))}${frac ? `.${frac}` : ''}`;
}
