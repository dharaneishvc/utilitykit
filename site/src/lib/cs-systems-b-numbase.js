// Number-system conversion with working. Exact BigInt arithmetic, so repeating fractions are detected and never rounded silently. Pure: no DOM access.

import { fail } from '../core/kit.js';

const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
const PREFIX = { 2: 'b', 8: 'o', 16: 'x' };
// A value of at most 59 digits ends within 295 digits in any base, so a longer scan only looks for the repeating block.
const SCAN = 400;
const ROW_CAP = 100;

export const BASE_NAMES = { 2: 'binary', 8: 'octal', 10: 'decimal', 16: 'hexadecimal' };
export const baseText = (b) => `Base ${b}${BASE_NAMES[b] ? ` (${BASE_NAMES[b]})` : ''}`;

const sup = (n) => String(n).replace(/./g, (c) => SUP[c]);
const symbols = (digits) => digits.map((d) => DIGITS[d]).join('');
const digitCell = (d) => (d < 10 ? String(d) : `${DIGITS[d]} (${d})`);
const allowed = (base) => (base <= 10 ? `0-${base - 1}` : `0-9 and A${base > 11 ? `-${DIGITS[base - 1]}` : ''}`);

/** Sign, integer digits and fraction digits (as values) of a number written in `base`. */
export function parseNumber(text, base) {
  let s = String(text).replace(/[\s_]/g, '').replace(/[−–]/g, '-');
  const neg = s[0] === '-';
  if (neg || s[0] === '+') s = s.slice(1);
  if (PREFIX[base] && s[0] === '0' && s[1]?.toLowerCase() === PREFIX[base]) s = s.slice(2);
  const [whole, frac = '', extra] = s.split('.');
  if (extra !== undefined) fail('Use at most one radix point (.)');
  if (!whole && !frac) fail('Enter a number, for example 25.625');
  const read = (part) => Array.from(part, (ch) => {
    const d = /^[0-9a-z]$/i.test(ch) ? parseInt(ch, 36) : -1;
    if (d < 0 || d >= base) fail(`"${ch}" is not a digit in base ${base}; use ${allowed(base)}`);
    return d;
  });
  const int = read(whole);
  return { neg, int: int.length ? int : [0], frac: read(frac) };
}

/** Digits of num/den (0 ≤ num < den) in `base` by repeated multiplication with exact remainders. */
export function fractionDigits(num, den, base, scan = SCAN) {
  const steps = [];
  const seen = new Map();
  let r = num;
  while (r !== 0n) {
    if (seen.has(r)) return { steps, kind: 'repeats', start: seen.get(r) };
    if (steps.length >= scan) return { steps, kind: 'long' };
    seen.set(r, steps.length);
    const prod = r * base;
    steps.push({ r, prod, digit: Number(prod / den), left: prod % den });
    r = prod % den;
  }
  return { steps, kind: 'ends' };
}

/** Integer n in `base` by repeated division; the remainders, read from the last step to the first, are the digits. */
export function integerSteps(n, base) {
  const steps = [];
  do {
    steps.push({ n, q: n / base, r: Number(n % base) });
    n /= base;
  } while (n > 0n);
  return steps;
}

/** ".0(0011)" style text of an expansion; a block longer than the scan is cut after `shown` digits. */
function fractionText({ steps, kind, start }, shown) {
  if (!steps.length) return '';
  const ds = steps.map((s) => s.digit);
  if (kind === 'ends') return `.${symbols(ds)}`;
  if (kind === 'repeats') return `.${symbols(ds.slice(0, start))}(${symbols(ds.slice(start))})`;
  return `.${symbols(ds.slice(0, shown))}…`;
}

/** Exact decimal text of x/den, with the repeating block in brackets, e.g. 1/3 → 0.(3). */
export function decimalText(x, den) {
  return `${x / den}${fractionText(fractionDigits(x % den, den, 10n), 20)}`;
}

/** Group size (bits per digit) when one base is binary and the other 4, 8, 16 or 32; otherwise 0. */
export const groupSize = (from, to) => {
  const other = from === 2 ? to : to === 2 ? from : 0;
  return [4, 8, 16, 32].includes(other) ? Math.log2(other) : 0;
};

const trimLeft = (ds) => {
  const i = ds.findIndex((d) => d !== 0);
  return i < 0 ? [0] : ds.slice(i);
};
const trimRight = (ds) => {
  let n = ds.length;
  while (n > 0 && ds[n - 1] === 0) n--;
  return ds.slice(0, n);
};

function placeValueRows(p, from, den) {
  const all = [...p.int, ...p.frac];
  const b = BigInt(from);
  let total = 0n;
  return all.map((d, i) => {
    const scaled = BigInt(d) * b ** BigInt(all.length - 1 - i);
    total += scaled;
    return ['Place value', `${d} × ${from}${sup(p.int.length - 1 - i)} = ${decimalText(scaled, den)}`, digitCell(d), decimalText(total, den)];
  });
}

function divisionRows(steps, to) {
  const rows = steps.slice(0, ROW_CAP).map((s) => [`Integer ÷ ${to}`, `${s.n} ÷ ${to} = ${s.q} remainder ${s.r}`, digitCell(s.r), String(s.q)]);
  if (steps.length > ROW_CAP) rows.push([`Integer ÷ ${to}`, `… ${steps.length - ROW_CAP} more divisions (the converted number has every digit)`, '', '']);
  return rows;
}

function multiplicationRows(res, den, to, limit) {
  const dec = (x) => decimalText(x, den);
  const rows = res.steps.slice(0, limit).map((s) => [`Fraction × ${to}`, `${dec(s.r)} × ${to} = ${dec(s.prod)}`, digitCell(s.digit), dec(s.left)]);
  if (res.kind === 'repeats' && res.steps.length <= limit) {
    rows.push([`Fraction × ${to}`, `${dec(res.steps[res.start].r)} came up before (step ${res.start + 1}), so the digits repeat from there`, '', '']);
  }
  return rows;
}

// Binary ↔ base 4, 8, 16, 32 by grouping; every group of k bits is one digit.
function regroup(p, from, k) {
  const bitsOf = (d) => d.toString(2).padStart(k, '0');
  const rows = [];
  const pack = (bits, left, part) => {
    const pad = (k - (bits.length % k)) % k;
    const padded = left ? [...Array(pad).fill(0), ...bits] : [...bits, ...Array(pad).fill(0)];
    const out = [];
    for (let i = 0; i < padded.length; i += k) {
      const group = padded.slice(i, i + k);
      const d = group.reduce((v, bit) => v * 2 + bit, 0);
      rows.push([`Group ${part} bits`, `${group.join('')} = ${d}`, digitCell(d), '']);
      out.push(d);
    }
    return out;
  };
  const expand = (ds, part) => ds.flatMap((d) => {
    rows.push([`Expand ${part} digits`, `${d} = ${bitsOf(d)}`, bitsOf(d), '']);
    return [...bitsOf(d)].map(Number);
  });
  const [int, frac] = from === 2
    ? [pack(p.int, true, 'integer'), pack(p.frac, false, 'fraction')]
    : [expand(p.int, 'integer'), expand(p.frac, 'fraction')];
  return { rows, int, frac };
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function describe(res, limit) {
  const n = res.steps.length;
  if (res.kind === 'ends') return n <= limit ? `Ends exactly after ${plural(n, 'digit')}` : `Ends after ${n} digits; only the first ${limit} are shown`;
  if (res.kind === 'repeats') return `Does not end: ${fractionText(res)}, the bracketed digits repeat forever; the first ${limit} are shown`;
  return `Does not end, and the repeating block is longer than ${SCAN} digits; the first ${limit} are shown`;
}

const digitAt = (res, i) => {
  const { steps, start = 0 } = res;
  return steps[i < steps.length ? i : start + ((i - start) % (steps.length - start))].digit;
};

/**
 * Convert `text` (written in base `from`) to base `to`, computing at most `digits` fraction digits that do not end.
 * Returns the converted text, the exact decimal value, a fraction summary and the working table rows.
 */
export function convertNumber(text, from, to, digits) {
  if (from === to) fail('Choose two different bases');
  const p = parseNumber(text, from);
  const f = BigInt(from);
  const num = [...p.int, ...p.frac].reduce((n, d) => n * f + BigInt(d), 0n);
  const den = f ** BigInt(p.frac.length);
  const neg = p.neg && num !== 0n;
  const k = groupSize(from, to);
  const rows = from === 10 || k ? [] : placeValueRows(p, from, den);
  let intDigits;
  let res;
  let limit = digits;
  if (k) {
    const g = regroup(p, from, k);
    rows.push(...g.rows);
    intDigits = trimLeft(g.int);
    res = { kind: 'ends', steps: trimRight(g.frac).map((digit) => ({ digit })) };
    limit = Infinity;
  } else {
    const t = BigInt(to);
    const whole = integerSteps(num / den, t);
    res = fractionDigits(num % den, den, t);
    intDigits = whole.map((s) => s.r).reverse();
    if (to !== 10) {
      if (num >= den) rows.push(...divisionRows(whole, to));
      rows.push(...multiplicationRows(res, den, to, digits));
    }
  }
  const complete = res.kind === 'ends' && res.steps.length <= limit;
  const shown = Array.from({ length: res.kind === 'ends' ? Math.min(res.steps.length, limit) : limit }, (_, i) => digitAt(res, i));
  const sign = neg ? '-' : '';
  return {
    converted: `${sign}${symbols(intDigits)}${shown.length ? `.${symbols(shown)}` : ''}${complete ? '' : '…'}`,
    decimal: `${sign}${decimalText(num, den)}`,
    fraction: res.steps.length ? describe(res, limit) : '',
    shortcut: k ? groupText(from, to, k) : '',
    rows,
  };
}

function groupText(from, to, k) {
  return from === 2
    ? `Group the bits in ${k}s outward from the radix point, adding zeros at the outer ends; each group is one base-${to} digit`
    : `Write each base-${from} digit as ${k} bits`;
}
