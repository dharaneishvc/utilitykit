// Mixed measures such as 5 km 300 m or ₹12 50 paise: parsing, exact arithmetic and column working with carries and borrows. Pure: no DOM access.

import { fail } from '../core/kit.js';
import { asciiDigits, parseNumber } from '../core/expr.js';
import { Frac } from './math-num.js';

// Units run from the largest to the smallest as [symbol, other spellings]; per[i] is how many units[i + 1] make one units[i].
export const SYSTEMS = {
  length: { label: 'Length km-m-cm-mm', per: [1000, 100, 10], units: [['km', 'kms kilometre kilometres kilometer kilometers'], ['m', 'metre metres meter meters mtr'], ['cm', 'cms centimetre centimetres centimeter centimeters'], ['mm', 'mms millimetre millimetres millimeter millimeters']] },
  mass: { label: 'Mass t-q-kg-g-mg', per: [10, 100, 1000, 1000], units: [['t', 'tonne tonnes ton tons'], ['q', 'quintal quintals'], ['kg', 'kgs kilo kilos kilogram kilograms'], ['g', 'gm gms gram grams gramme grammes'], ['mg', 'mgs milligram milligrams']] },
  capacity: { label: 'Capacity kL-L-mL', per: [1000, 1000], units: [['kL', 'kilolitre kilolitres kiloliter kiloliters'], ['L', 'litre litres liter liters ltr'], ['mL', 'millilitre millilitres milliliter milliliters']] },
  time: { label: 'Time d-h-min-s', per: [24, 60, 60], units: [['d', 'day days'], ['h', 'hr hrs hour hours'], ['min', 'm mins minute minutes'], ['s', 'sec secs second seconds']] },
  money: { label: 'Money ₹-paise', per: [100], money: true, units: [['₹', 'rs rupee rupees inr'], ['paise', 'p ps paisa']] },
  feet: { label: 'Length yd-ft-in', per: [3, 12], units: [['yd', 'yds yard yards'], ['ft', "foot feet ' ′"], ['in', 'inch inches " ″']] },
  pounds: { label: 'Mass lb-oz', per: [16], units: [['lb', 'lbs pound pounds'], ['oz', 'ounce ounces']] },
};

const MAX_PART = 1e12;
const MAX_FACTOR = 1e6;
const symbol = (sys, i) => sys.units[i][0];
const roll = (sys, i) => BigInt(sys.per[i - 1]);
const unitIndex = (sys, word) => sys.units.findIndex(([sym, names]) => word === sym.toLowerCase() || names.split(' ').includes(word));

/** How many of the smallest unit make one of each unit, e.g. [1000000n, 1000n, 10n, 1n] for km, m, cm, mm. */
export function weights(sys) {
  const w = [1n];
  for (let i = sys.per.length - 1; i >= 0; i--) w.unshift(w[0] * BigInt(sys.per[i]));
  return w;
}

/** The ladder as text: "1 km = 1000 m · 1 m = 100 cm · 1 cm = 10 mm". */
export const ladderText = (sys) => sys.per.map((p, i) => `1 ${symbol(sys, i)} = ${p} ${symbol(sys, i + 1)}`).join(' · ');

const TOKEN = /(\d+(?:\.\d+)?|\.\d+)|([\p{L}₹'"′″]+)|[\s,;.&+]+/uy;

function tokens(text, label) {
  const s = asciiDigits(text).toLowerCase().replace(/\b(rs|inr)\.\s*(?=\d)/g, '$1 ');
  const out = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < s.length) {
    const at = TOKEN.lastIndex;
    const m = TOKEN.exec(s);
    if (!m) fail(`${label}: unexpected "${String.fromCodePoint(s.codePointAt(at))}"; write measures like 5 km 300 m`);
    if (m[1]) out.push({ num: m[1] });
    else if (m[2] && m[2] !== 'and') out.push({ word: m[2] });
  }
  return out;
}

/** Parse "5 km 300 m", "2h45m" or "₹12 50 paise" into [{ i: unit index, n: Frac }]. */
export function parseMeasure(text, sys, label) {
  const toks = tokens(text, label);
  const names = sys.units.map(([sym]) => sym).join(', ');
  const parts = [];
  let prefix = null; // a leading currency sign such as ₹12
  for (let k = 0; k < toks.length; k++) {
    const t = toks[k];
    const next = toks[k + 1];
    if (t.num !== undefined) {
      if (t.num.length > 16) fail(`${label}: ${t.num.slice(0, 20)} is too large`);
      const n = Frac.parse(t.num, label);
      if (n.toNumber() > MAX_PART) fail(`${label}: numbers can be at most 1,000,000,000,000`);
      if (next?.word) {
        const i = unitIndex(sys, next.word);
        if (i < 0) fail(`${label}: "${next.word.slice(0, 20)}" is not a unit of ${sys.label} (use ${names})`);
        parts.push({ i, n });
        prefix = null;
        k++;
      } else if (prefix !== null) {
        parts.push({ i: prefix, n });
        prefix = null;
      } else fail(`${label}: write a unit after ${t.num}, for example ${t.num} ${symbol(sys, 0)}`);
    } else {
      const i = unitIndex(sys, t.word);
      if (i < 0) fail(`${label}: "${t.word.slice(0, 20)}" is not a unit of ${sys.label} (use ${names})`);
      if (!(sys.money && i === 0 && next?.num !== undefined)) fail(`${label}: write a number before "${t.word}"`);
      prefix = i;
    }
  }
  if (!parts.length) fail(`${label}: enter a measure such as 5 ${symbol(sys, 0)} 300 ${symbol(sys, 1)}`);
  return parts;
}

/** Total of a parsed measure as a whole number of the smallest unit, plus the index of the smallest unit it uses. */
export function toSmallest(parts, sys, label) {
  const w = weights(sys);
  const total = parts.reduce((s, { i, n }) => s.add(n.mul(new Frac(w[i]))), new Frac(0n));
  if (!total.isInt()) fail(`${label}: that is finer than 1 ${symbol(sys, w.length - 1)}; use whole ${symbol(sys, w.length - 1)}`);
  return { total: total.n, lowest: Math.max(...parts.map((p) => p.i)) };
}

/** Whole-number counts of every unit, largest first (the largest takes everything above its ladder). */
export function split(total, sys) {
  let r = total;
  return weights(sys).map((x) => {
    const c = r / x;
    r %= x;
    return c;
  });
}

const unitText = (c, i, sys) => (sys.money && i === 0 ? `₹${c}` : `${c} ${symbol(sys, i)}`);

/** "8 km 150 m" (units with a zero count are left out). */
export function measureText(counts, sys) {
  const parts = counts.flatMap((c, i) => (c > 0n ? [unitText(c, i, sys)] : []));
  return parts.length ? parts.join(' ') : unitText(0n, counts.length - 1, sys);
}

// Column working. Every function returns the counts of the result and one line of working per unit.

// Add or multiply: `base[i]` is the column before the carry and `expr[i]` shows how it came about.
function upward(sys, base, expr) {
  const counts = [];
  const work = [];
  let carry = 0n;
  for (let i = base.length - 1; i >= 0; i--) {
    const s = base[i] + carry;
    counts[i] = i > 0 ? s % roll(sys, i) : s;
    const out = i > 0 ? s / roll(sys, i) : 0n;
    work[i] = s === 0n ? '—' : `${expr[i]}${carry ? ` + ${carry} carried` : ''} = ${s}${out ? ` → ${counts[i]}, carry ${out} ${symbol(sys, i - 1)}` : ''}`;
    carry = out;
  }
  return { counts, work };
}

function subtractColumns(sys, A, B) {
  const counts = [];
  const work = [];
  let lent = 0n;
  for (let i = A.length - 1; i >= 0; i--) {
    const have = A[i] - lent;
    const borrow = have < B[i];
    counts[i] = (borrow ? have + roll(sys, i) : have) - B[i];
    const top = lent ? `(${A[i]} − 1)` : `${A[i]}`;
    work[i] = A[i] === 0n && B[i] === 0n && !lent ? '—'
      : borrow ? `borrow 1 ${symbol(sys, i - 1)} = ${roll(sys, i)} ${symbol(sys, i)}: ${top} + ${roll(sys, i)} − ${B[i]} = ${counts[i]}`
        : `${top} − ${B[i]} = ${counts[i]}`;
    lent = borrow ? 1n : 0n;
  }
  return { counts, work };
}

function divideColumns(sys, A, k) {
  const counts = [];
  const work = [];
  let rem = 0n;
  A.forEach((a, i) => {
    const brought = rem * (i > 0 ? roll(sys, i) : 1n);
    const cur = brought + a;
    counts.push(cur / k);
    work.push(`${rem ? `(${rem} ${symbol(sys, i - 1)} = ${brought} ${symbol(sys, i)}) ` : ''}${cur} ÷ ${k} = ${counts[i]}${cur % k ? ` remainder ${cur % k} ${symbol(sys, i)}` : ''}`);
    rem = cur % k;
  });
  return { counts, work, remainder: rem };
}

// Rewriting: repeated division of the total, counted in the smallest unit that the answer needs.
function rewriteColumns(sys, total) {
  const w = weights(sys);
  const counts = split(total, sys);
  const base = counts.reduce((b, c, i) => (c > 0n ? i : b), counts.length - 1);
  let left = total / w[base];
  const work = counts.map((c, i) => {
    if (i > base) return '—';
    const ratio = w[i] / w[base];
    const line = `${left} ${symbol(sys, base)} ÷ ${ratio} = ${c}${left % ratio ? ` remainder ${left % ratio} ${symbol(sys, base)}` : ''}`;
    left %= ratio;
    return line;
  });
  return { counts, work };
}

/** Parse a whole number to multiply or divide by. */
export function parseFactor(text) {
  const k = parseNumber(text);
  if (!Number.isInteger(k) || k < 1 || k > MAX_FACTOR) fail('B must be a whole number from 1 to 1,000,000 to multiply or divide by (for example 3)');
  return BigInt(k);
}

/**
 * Add, subtract, multiply, divide or rewrite mixed measures.
 * Returns the result as a total of the smallest unit, its counts, the column working and, for a division, the remainder.
 */
export function calculate({ system, op, a, b }) {
  const sys = SYSTEMS[system];
  const A = toSmallest(parseMeasure(a, sys, 'A'), sys, 'A');
  const aCounts = split(A.total, sys);
  const base = { sys, aCounts, lowest: A.lowest };
  if (op === 'rewrite') return { ...base, total: A.total, ...rewriteColumns(sys, A.total) };
  if (op === 'mul' || op === 'div') {
    const k = parseFactor(b);
    if (op === 'mul') return { ...base, k, total: A.total * k, ...upward(sys, aCounts.map((c) => c * k), aCounts.map((c) => `${c} × ${k}`)) };
    const d = divideColumns(sys, aCounts, k);
    return { ...base, k, total: A.total / k, ...d };
  }
  if (!String(b).trim()) fail('Enter measure B (for example 2 km 850 m)');
  const B = toSmallest(parseMeasure(b, sys, 'B'), sys, 'B');
  const bCounts = split(B.total, sys);
  const both = { ...base, bCounts, lowest: Math.max(A.lowest, B.lowest) };
  if (op === 'add') return { ...both, total: A.total + B.total, ...upward(sys, aCounts.map((c, i) => c + bCounts[i]), aCounts.map((c, i) => `${c} + ${bCounts[i]}`)) };
  if (A.total < B.total) fail('A is smaller than B, so A − B would be negative. Swap them or choose Add.');
  return { ...both, total: A.total - B.total, ...subtractColumns(sys, aCounts, bCounts) };
}
