// Step-by-step school arithmetic helpers (Class 1–12) for the math tools. Pure: no DOM access.

import { fail } from '../core/kit.js';
import { factorize } from './math-num.js';

// ---- Place value ----

const INDIAN_PLACES = ['Ones', 'Tens', 'Hundreds', 'Thousands', 'Ten thousands', 'Lakhs', 'Ten lakhs', 'Crores', 'Ten crores', 'Arabs', 'Ten arabs', 'Kharabs', 'Ten kharabs', 'Neel', 'Ten neel'];
const INDIAN_PERIODS = ['Ones', 'Thousands', 'Lakhs', 'Crores', 'Arabs', 'Kharabs', 'Neel'];
const INTL_PERIODS = ['Ones', 'Thousands', 'Millions', 'Billions', 'Trillions'];
const DEC_PLACES = ['Tenths', 'Hundredths', 'Thousandths', 'Ten-thousandths', 'Hundred-thousandths', 'Millionths'];

/** Place name of the digit at power-of-ten index i (negative = after the decimal point). */
export function placeName(i, system = 'indian') {
  if (i < 0) return DEC_PLACES[-i - 1] ?? `10^${i}`;
  if (system === 'indian') return INDIAN_PLACES[i] ?? `10^${i}`;
  const p = INTL_PERIODS[Math.floor(i / 3)];
  if (!p) return `10^${i}`;
  return [p === 'Ones' ? 'Ones' : p, p === 'Ones' ? 'Tens' : `Ten ${p.toLowerCase()}`, p === 'Ones' ? 'Hundreds' : `Hundred ${p.toLowerCase()}`][i % 3];
}

export const indianPeriod = (i) => (i < 3 ? INDIAN_PERIODS[0] : INDIAN_PERIODS[Math.floor((i - 3) / 2) + 1]);
export const intlPeriod = (i) => INTL_PERIODS[Math.floor(i / 3)];

/** Parse a non-negative decimal written with digits only (commas/spaces/underscores allowed). */
export function parseDecimal(text, { label = 'Number', maxInt = 15, maxDec = 6, allowDec = true } = {}) {
  const s = String(text ?? '').replace(/[,\s_]/g, '');
  const m = /^(\d*)(?:\.(\d*))?$/.exec(s);
  if (!s || !m || !(m[1] || m[2])) fail(`${label}: enter digits like 45,07,312${allowDec ? ' or 12.5' : ''}`);
  if (!allowDec && m[2] !== undefined) fail(`${label}: enter a whole number`);
  const int = m[1].replace(/^0+(?=\d)/, '') || '0';
  const dec = (m[2] || '').replace(/0+$/, '');
  if (int.length > maxInt) fail(`${label}: at most ${maxInt} digits before the decimal point`);
  if (dec.length > maxDec) fail(`${label}: at most ${maxDec} digits after the decimal point`);
  return { int, dec };
}

/** Compare two parsed decimals: −1, 0 or 1. */
export function cmpDecimal(a, b) {
  if (a.int.length !== b.int.length) return a.int.length < b.int.length ? -1 : 1;
  const w = Math.max(a.dec.length, b.dec.length);
  const s = a.int + a.dec.padEnd(w, '0');
  const t = b.int + b.dec.padEnd(w, '0');
  return s < t ? -1 : s > t ? 1 : 0;
}

/** Group integer digits Indian style (12,34,567) or international (1,234,567). */
export function groupDigits(int, system = 'indian') {
  if (int.length <= 3) return int;
  const last = int.slice(-3);
  const rest = int.slice(0, -3);
  const size = system === 'indian' ? 2 : 3;
  const parts = [];
  for (let i = rest.length; i > 0; i -= size) parts.unshift(rest.slice(Math.max(0, i - size), i));
  return `${parts.join(',')},${last}`;
}

/** Value of digit d at place index i as an exact decimal string. */
export function placeValueStr(d, i) {
  if (d === '0') return '0';
  return i >= 0 ? d + '0'.repeat(i) : `0.${'0'.repeat(-i - 1)}${d}`;
}

/** Digits of a parsed decimal with their place index, most significant first. */
export function digitsWithPlace({ int, dec }) {
  return [...int].map((d, k) => [d, int.length - 1 - k]).concat([...dec].map((d, k) => [d, -k - 1]));
}

// ---- Column arithmetic with steps ----

/** Align decimals to a common scale: returns { ints: BigInt[], scale }. */
function align(parts) {
  const scale = Math.max(...parts.map((p) => p.dec.length));
  return { scale, ints: parts.map((p) => BigInt(p.int + p.dec.padEnd(scale, '0'))) };
}

/** BigInt scaled by 10^scale back to a decimal string. */
export function scaledStr(n, scale) {
  const neg = n < 0n;
  let s = (neg ? -n : n).toString();
  if (scale > 0) {
    s = s.padStart(scale + 1, '0');
    s = `${s.slice(0, -scale)}.${s.slice(-scale)}`.replace(/\.?0+$/, '');
  }
  return (neg ? '-' : '') + s;
}

const digitAt = (n, i) => Number((n / 10n ** BigInt(i)) % 10n);

/** Column addition of decimals with carries; one step per column, right to left. */
export function columnAdd(parts) {
  const { scale, ints } = align(parts);
  const total = ints.reduce((a, b) => a + b, 0n);
  const width = Math.max(...ints.map((n) => n.toString().length));
  const steps = [];
  let carry = 0;
  for (let i = 0; i < width; i++) {
    const ds = ints.map((n) => digitAt(n, i));
    const s = ds.reduce((a, b) => a + b, 0) + carry;
    steps.push({ place: placeName(i - scale), digits: ds, carryIn: carry, total: s, write: s % 10, carryOut: Math.floor(s / 10) });
    carry = Math.floor(s / 10);
  }
  return { sum: scaledStr(total, scale), steps, finalCarry: carry };
}

/** Column subtraction a − b (a ≥ b) with borrowing; one step per column. */
export function columnSub(a, b) {
  const { scale, ints: [x, y] } = align([a, b]);
  if (x < y) fail('First number must be at least the second (swap them)');
  const width = x.toString().length;
  const steps = [];
  let borrow = 0;
  for (let i = 0; i < width; i++) {
    const top = digitAt(x, i);
    const bot = digitAt(y, i);
    let t = top - borrow;
    const lend = t < bot;
    if (lend) t += 10;
    steps.push({ place: placeName(i - scale), top, bottom: bot, lentAway: borrow, borrowed: lend, work: t, result: t - bot });
    borrow = lend ? 1 : 0;
  }
  return { diff: scaledStr(x - y, scale), steps };
}

/** Long multiplication: one partial product per digit of the multiplier. */
export function longMultiply(a, b) {
  const x = BigInt(a.int + a.dec);
  const y = BigInt(b.int + b.dec);
  const scale = a.dec.length + b.dec.length;
  const yd = (b.int + b.dec).replace(/^0+(?=\d)/, '');
  const partials = [...yd].reverse().map((d, j) => ({ digit: +d, shift: j, product: x * BigInt(d), shifted: x * BigInt(d) * 10n ** BigInt(j) }));
  return { product: scaledStr(x * y, scale), partials, scale };
}

// ---- Square root by the long-division method ----

/** Square root of a non-negative decimal to `dp` places; steps per digit pair. */
export function sqrtLongDivision({ int, dec }, dp) {
  const intPairs = [];
  for (let i = int.length; i > 0; i -= 2) intPairs.unshift(int.slice(Math.max(0, i - 2), i));
  const want = Math.max(dp, Math.ceil(dec.length / 2));
  const decPairs = [];
  const d = dec.padEnd(want * 2, '0');
  for (let i = 0; i < want * 2; i += 2) decPairs.push(d.slice(i, i + 2));
  let rem = 0n;
  let root = 0n;
  const steps = [];
  for (const [k, pair] of [...intPairs, ...decPairs].entries()) {
    const cur = rem * 100n + BigInt(pair);
    let digit = 9n;
    while ((20n * root + digit) * digit > cur) digit--;
    const divisor = 20n * root + digit;
    const sub = divisor * digit;
    steps.push({ pair, decimal: k >= intPairs.length, current: cur, divisor, digit: Number(digit), subtract: sub, remainder: cur - sub });
    rem = cur - sub;
    root = root * 10n + digit;
  }
  return { root: scaledStr(root, decPairs.length), exact: rem === 0n, steps };
}

// ---- Surds and decimal expansions ----

/** √n = out·√inside for a non-negative safe integer n. */
export function surd(n) {
  if (n === 0 || n === 1) return [n, 1];
  let out = 1;
  let inside = 1;
  for (const [p, e] of factorize(n)) { out *= p ** Math.floor(e / 2); inside *= p ** (e % 2); }
  return [out, inside];
}

/** Type and digits of the decimal expansion of p/q (BigInt, q > 0). */
export function decimalExpansion(p, q, maxDigits = 60) {
  const neg = p < 0n;
  if (neg) p = -p;
  let twos = 0;
  let fives = 0;
  let rest = q;
  while (rest % 2n === 0n) { rest /= 2n; twos++; }
  while (rest % 5n === 0n) { rest /= 5n; fives++; }
  const pre = Math.max(twos, fives);
  let period = 0;
  if (rest > 1n) {
    const r = Number(rest);
    let x = 10 % r;
    period = 1;
    while (x !== 1 && period < 2e6) { x = (x * 10) % r; period++; }
    if (x !== 1) period = Infinity;
  }
  const intPart = p / q;
  let r = p % q;
  const digits = [];
  const need = Math.min(maxDigits, pre + (Number.isFinite(period) ? period : maxDigits));
  for (let i = 0; i < need && (r !== 0n || rest > 1n); i++) { r *= 10n; digits.push(String(r / q)); r %= q; }
  const sign = neg ? '-' : '';
  const nonRep = digits.slice(0, pre).join('');
  const rep = rest > 1n ? digits.slice(pre).join('') : '';
  const full = Number.isFinite(period) && pre + period <= maxDigits;
  let text;
  if (rest === 1n) text = `${sign}${intPart}${nonRep ? `.${nonRep}` : ''}`;
  else text = `${sign}${intPart}.${nonRep}${full ? `(${rep})` : `${rep}…`}`;
  return { terminating: rest === 1n, twos, fives, pre, period, text, intPart, nonRep, rep };
}

// ---- Sets ----

/** Parse "{1, 2, 3}" or "a b c" into unique element strings (order kept). */
export function parseSet(text, label = 'Set') {
  const s = String(text ?? '').trim().replace(/^\{|\}$/g, '').trim();
  if (!s || s === 'φ' || s === '∅') return [];
  const items = (s.includes(',') ? s.split(',') : s.split(/\s+/)).map((x) => x.trim()).filter(Boolean);
  if (items.length > 500) fail(`${label}: at most 500 elements`);
  return [...new Set(items)];
}

/** Sort elements numerically when all are numbers, else alphabetically. */
export function sortSet(xs) {
  const nums = xs.every((x) => x !== '' && Number.isFinite(Number(x)));
  return [...xs].sort(nums ? (a, b) => a - b : (a, b) => a.localeCompare(b, 'en', { numeric: true }));
}

export const setStr = (xs) => (xs.length ? `{${sortSet(xs).join(', ')}}` : '∅');

// ---- Clock ----

const SMALL = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen', 'twenty'];
const numWord = (n) => (n <= 20 ? SMALL[n] : `twenty-${SMALL[n - 20]}`);

/** Time in words like "quarter past three" for a 24-hour time. */
export function clockWords(h, m) {
  const hour = (x) => numWord(((x % 12) + 12) % 12 || 12);
  if (m === 0) return `${hour(h)} o’clock`;
  if (m === 15) return `quarter past ${hour(h)}`;
  if (m === 30) return `half past ${hour(h)}`;
  if (m === 45) return `quarter to ${hour(h + 1)}`;
  const min = (x) => `${numWord(x)} minute${x === 1 ? '' : 's'}`;
  return m < 30 ? `${min(m)} past ${hour(h)}` : `${min(60 - m)} to ${hour(h + 1)}`;
}

/** Hand angles (degrees clockwise from 12) and the smaller angle between them. */
export function clockAngles(h, m, s = 0) {
  const hour = ((h % 12) * 30 + m * 0.5 + s / 120) % 360;
  const minute = (m * 6 + s * 0.1) % 360;
  const d = Math.abs(hour - minute);
  return { hour, minute, second: s * 6, between: Math.min(d, 360 - d) };
}

export const partOfDay = (h) => (h < 5 ? 'at night' : h < 12 ? 'in the morning' : h < 17 ? 'in the afternoon' : h < 21 ? 'in the evening' : 'at night');

// ---- Pythagorean triplets ----

/** All triplets (a < b < c) with c ≤ limit, sorted by c then a. */
export function pythagoreanTriplets(limit, primitiveOnly = false) {
  const out = [];
  const g = (a, b) => (b ? g(b, a % b) : a);
  for (let m = 2; m * m + 1 <= limit; m++) {
    for (let n = 1; n < m; n++) {
      if ((m - n) % 2 === 0 || g(m, n) !== 1) continue;
      const c0 = m * m + n * n;
      const a0 = Math.min(m * m - n * n, 2 * m * n);
      const b0 = Math.max(m * m - n * n, 2 * m * n);
      for (let k = 1; k * c0 <= limit; k++) {
        if (primitiveOnly && k > 1) break;
        out.push([k * a0, k * b0, k * c0, k === 1]);
      }
    }
  }
  return out.sort((x, y) => x[2] - y[2] || x[0] - y[0]);
}

// ---- Synthetic division ----

/** Divide a polynomial (coefficients high → low) by (x − c): { quotient, remainder, products, sums }. */
export function syntheticDivision(cs, c) {
  const sums = [];
  const products = [];
  for (const [i, a] of cs.entries()) {
    const p = i === 0 ? 0 : sums[i - 1] * c;
    products.push(p);
    sums.push(a + p);
  }
  return { quotient: sums.slice(0, -1), remainder: sums[sums.length - 1], products, sums };
}

// ---- Trigonometric equations ----

/** Principal value and general solution of sin/cos/tan x = k (radians). */
export function trigGeneral(fn, k) {
  if (fn !== 'tan' && Math.abs(k) > 1) fail(`${fn} x = ${k} has no real solution: ${fn} x is always between −1 and 1`);
  const alpha = fn === 'sin' ? Math.asin(k) : fn === 'cos' ? Math.acos(k) : Math.atan(k);
  const at = (n) => (fn === 'sin' ? [n * Math.PI + (-1) ** Math.abs(n) * alpha] : fn === 'cos' ? [2 * n * Math.PI + alpha, 2 * n * Math.PI - alpha] : [n * Math.PI + alpha]);
  const sols = [];
  for (let n = -3; n <= 3; n++) {
    for (const x of at(n)) {
      const y = Math.abs(x) < 1e-12 ? 0 : x;
      if (y >= -1e-12 && y < 2 * Math.PI - 1e-12 && !sols.some((s) => Math.abs(s - y) < 1e-9)) sols.push(Math.max(0, y));
    }
  }
  return { alpha, solutions: sols.sort((a, b) => a - b) };
}

/** Radian value as a multiple of π like "5π/6" when it is a simple fraction of π, else null. */
export function piFraction(x) {
  if (Math.abs(x) < 1e-12) return '0';
  const r = x / Math.PI;
  for (let q = 1; q <= 12; q++) {
    const p = Math.round(r * q);
    if (Math.abs(r * q - p) < 1e-9) {
      const g = (a, b) => (b ? g(b, a % b) : a);
      const d = g(Math.abs(p), q);
      const [pp, qq] = [p / d, q / d];
      const num = pp === 1 ? 'π' : pp === -1 ? '−π' : `${pp < 0 ? '−' : ''}${Math.abs(pp)}π`;
      return qq === 1 ? num : `${num}/${qq}`;
    }
  }
  return null;
}
