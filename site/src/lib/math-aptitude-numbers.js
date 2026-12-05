// Number-theory helpers for the HCF/LCM word-problem, unit-digit and congruence tools (BigInt). Pure: no DOM access.

import { fail } from '../core/kit.js';
import { bgcd, blcm, babs, modPow, factorize, factorString } from './math-num.js';

const mod = (a, m) => ((a % m) + m) % m;
const floorDiv = (a, b) => (a - mod(a, b)) / b; // b > 0

export const hcf = (xs) => xs.reduce((g, x) => bgcd(g, BigInt(x)), 0n);
export const lcm = (xs) => xs.reduce((l, x) => blcm(l, BigInt(x)), 1n);
const factorText = (n) => (n < 2n ? (n === 0n ? '—' : String(n)) : factorString(factorize(Number(n))));

/** Whole numbers (digits only) separated by commas, spaces or new lines. */
export function parseWhole(text, { label, min, max, lo = 0, hi = 1e12 }) {
  const tokens = String(text).split(/[\s,;]+/).filter(Boolean);
  const xs = tokens.map((t) => {
    if (!/^\d{1,15}$/.test(t)) fail(`${label}: "${t.slice(0, 20)}" is not a whole number`);
    const n = Number(t);
    if (n < lo || n > hi) fail(`${label}: ${t} must be between ${lo} and ${hi}`);
    return n;
  });
  if (xs.length < min || xs.length > max) fail(`${label}: enter ${min === max ? min : `${min} to ${max}`} whole numbers`);
  return xs;
}

// ---- Euclid, congruences, Diophantine equations ----

/** Extended Euclid: a·x + b·y = g ≥ 0, plus the table rows [quotient, remainder, x, y]. */
export function egcd(a, b) {
  let [r0, r1, s0, s1, t0, t1] = [a, b, 1n, 0n, 0n, 1n];
  const rows = [['', r0, s0, t0], ['', r1, s1, t1]];
  while (r1 !== 0n) {
    const q = r0 / r1;
    [r0, r1] = [r1, r0 - q * r1];
    [s0, s1] = [s1, s0 - q * s1];
    [t0, t1] = [t1, t0 - q * t1];
    rows.push([q, r1, s1, t1]);
  }
  const sign = r0 < 0n ? -1n : 1n;
  return { g: sign * r0, x: sign * s0, y: sign * t0, rows };
}

const inverse = (a, m) => mod(egcd(mod(a, m), m).x, m);

/** x ≡ r1 (mod m1) and x ≡ r2 (mod m2) → { r, m } with m = lcm(m1, m2), or null when they conflict. */
export function mergeCongruence(r1, m1, r2, m2) {
  const g = bgcd(m1, m2);
  const diff = r2 - r1;
  if (diff % g) return null;
  const mg = m2 / g;
  const k = mod((diff / g) * inverse(m1 / g, mg), mg);
  return { r: r1 + m1 * k, m: m1 * mg };
}

/** First pair of congruences [r, m] that cannot hold together: [i, j, gcd of the moduli], or null. */
export function firstConflict(pairs) {
  for (let j = 1; j < pairs.length; j++) {
    for (let i = 0; i < j; i++) {
      const g = bgcd(pairs[i][1], pairs[j][1]);
      if ((pairs[i][0] - pairs[j][0]) % g) return [i, j, g];
    }
  }
  return null;
}

/** ax ≡ b (mod m): solutions x ≡ x0 (mod step); there are g of them modulo m. */
export function linearCongruence(a, b, m) {
  const { g, x, rows } = egcd(mod(a, m), m);
  const rhs = mod(b, m);
  if (rhs % g) return { g, rows, solvable: false };
  const step = m / g;
  return { g, rows, solvable: true, step, x0: mod((rhs / g) * x, step) };
}

/** Chinese remainder theorem for [[r, m], …] with m ≥ 1: the merged congruence after each step. */
export function crt(pairs) {
  let [r, m] = [0n, 1n];
  const steps = [];
  for (const [ri, mi] of pairs) {
    const merged = mergeCongruence(r, m, ri, mi);
    if (!merged) return { ok: false };
    ({ m } = merged);
    r = mod(merged.r, m);
    steps.push({ r, m });
  }
  return { ok: true, r, m, steps };
}

/** ax + by = c in integers: x = x0 + dx·t, y = y0 + dy·t with x0 in [0, |dx|); `nonneg` counts the x, y ≥ 0 solutions. */
export function diophantine(a, b, c) {
  const { g, x, y, rows } = egcd(a, b);
  if (c % g) return { g, rows, solvable: false };
  const [dx, dy] = [b / g, -a / g];
  let [x0, y0] = [x * (c / g), y * (c / g)];
  if (dx !== 0n) {
    const s = (mod(x0, babs(dx)) - x0) / dx;
    [x0, y0] = [x0 + s * dx, y0 + s * dy];
  }
  const nonneg = a > 0n && b > 0n && c >= 0n ? (y0 < 0n ? 0n : floorDiv(y0, -dy) + 1n) : null;
  return { g, rows, solvable: true, x0, y0, dx, dy, nonneg };
}

// ---- HCF and LCM word problems ----

/** Greatest number leaving remainders `rems` on `nums`; with `rems` null, the greatest leaving one common remainder. */
export function greatestDivisor(nums, rems) {
  const least = Math.min(...nums);
  if (rems?.some((r, i) => r > nums[i])) fail('A remainder cannot be larger than its number.');
  const vals = nums.map((n, i) => BigInt(n - (rems ? rems[i] : least)));
  const g = hcf(vals);
  if (g === 0n) return { ok: false, vals, reason: rems ? 'Every number equals its remainder, so any larger divisor works and there is no greatest.' : 'The numbers are all equal, so every divisor leaves the same remainder and there is no greatest.' };
  if (rems && g <= BigInt(Math.max(...rems))) return { ok: false, vals, reason: `The HCF of the numbers minus their remainders is ${g}, which is not larger than the biggest remainder (${Math.max(...rems)}), so no number works.` };
  return { ok: true, vals, g, remainder: BigInt(least) % g };
}

/** Least number leaving remainder `rems[i]` on `nums[i]`; it must be at least the smallest divisor. */
export function leastNumber(nums, rems) {
  rems.forEach((r, i) => { if (r >= nums[i]) fail(`Remainder ${r} must be smaller than its divisor ${nums[i]}.`); });
  const pairs = nums.map((a, i) => [BigInt(rems[i]), BigInt(a)]);
  const result = crt(pairs);
  if (!result.ok) return { ok: false, conflict: firstConflict(pairs) };
  const n = result.r >= BigInt(Math.min(...nums)) ? result.r : result.r + result.m;
  return { ok: true, n, lcm: result.m };
}

// ---- Unit digits ----

/** Unit digits of u, u², u³ … until they repeat. */
const CYCLES = Array.from({ length: 10 }, (_, u) => {
  const cycle = [];
  let x = u;
  do { cycle.push(x); x = (x * u) % 10; } while (x !== cycle[0]);
  return cycle;
});

/** "7^123, 13^45, 8" → [{ text, base, exp }] (a bare number means exponent 1). */
export function parsePowers(text) {
  const parts = String(text).replace(/\*\*/g, '^').split(/[,;\n×·*+]+/).map((s) => s.trim()).filter(Boolean);
  if (!parts.length || parts.length > 6) fail('Enter 1 to 6 terms such as 7^123, separated by commas');
  return parts.map((p) => {
    const m = /^(\d{1,30})\s*(?:\^\s*(\d{1,19}))?$/.exec(p);
    if (!m) fail(`"${p.slice(0, 20)}" is not a power like 7^123 (whole numbers only)`);
    if (BigInt(m[2] ?? 1) > 10n ** 18n) fail('Exponents can be at most 10^18');
    return { text: m[2] ? `${m[1]}^${m[2]}` : m[1], base: BigInt(m[1]), exp: BigInt(m[2] ?? 1) };
  });
}

/** Unit digit (with its cycle) and last two digits of base^exp. */
export function powerDigits(base, exp) {
  if (base === 0n && exp === 0n) fail('0^0 is undefined');
  const cycle = CYCLES[Number(base % 10n)];
  const len = BigInt(cycle.length);
  return {
    cycle, len: cycle.length, rem: Number(exp % len), digit: Number(base % 10n),
    unit: exp === 0n ? 1 : cycle[Number((exp - 1n) % len)],
    last2: modPow(base % 100n, exp, 100n),
  };
}

// ---- Reports: rows and tables for the tools ----

const bigVal = (b) => (babs(b) <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(b) : String(b));
const int = (label, value) => ({ label, value: bigVal(value), fmt: 'int' });
const noAnswer = (what, why) => ({ rows: [{ label: 'Answer', value: what }, { label: 'Why', value: why }] });
const quotient = (n, d) => `${n / d} remainder ${n % d}`;

/** The four HCF/LCM word problems: greatest | least | events | tile. */
export function hcfLcmReport(problem, numsText, remsText, floorL, floorB) {
  if (problem === 'tile') {
    const [l, b] = [BigInt(floorL), BigInt(floorB)];
    const g = bgcd(l, b);
    return {
      rows: [int('Largest square tile (side)', g), int('Tiles along the length', l / g), int('Tiles along the breadth', b / g), int('Least number of tiles', (l / g) * (b / g))],
      table: { head: ['Side of the floor', 'Size', 'Prime factors', 'Tiles along it'], rows: [['Length', String(l), factorText(l), String(l / g)], ['Breadth', String(b), factorText(b), String(b / g)]], caption: 'The tile side is the HCF of the two sides' },
    };
  }
  const xs = parseWhole(numsText, { label: 'Numbers', min: 2, max: 6, lo: 1 });
  const big = xs.map(BigInt);
  if (problem === 'events') {
    const common = lcm(xs);
    return {
      rows: [int('Next together after', common)],
      table: { head: ['Interval', 'Prime factors', 'Repeats in that time'], rows: big.map((x) => [String(x), factorText(x), String(common / x)]), caption: 'The LCM takes the highest power of every prime' },
    };
  }
  let rems = null;
  if (remsText.trim()) {
    rems = parseWhole(remsText, { label: 'Remainders', min: 1, max: 6 });
    if (rems.length === 1) rems = xs.map(() => rems[0]);
    else if (rems.length !== xs.length) fail(`Remainders: enter one for all the numbers, or exactly ${xs.length}`);
  }
  if (problem === 'greatest') {
    const r = greatestDivisor(xs, rems);
    if (!r.ok) return noAnswer('No such number', r.reason);
    return {
      rows: [
        int('Greatest number', r.g),
        { label: 'Method', value: rems ? 'HCF of (number − remainder) for every number' : 'No remainders given, so the HCF of the differences from the smallest number (each leaves the same remainder)' },
        !rems && int('Common remainder', r.remainder),
      ],
      table: {
        head: ['Number', 'Remainder', rems ? 'Number − remainder' : 'Number − smallest', 'Prime factors', 'Number ÷ answer'],
        rows: big.map((x, i) => [String(x), String(rems ? rems[i] : r.remainder), String(r.vals[i]), factorText(r.vals[i]), quotient(x, r.g)]),
        caption: 'The answer is the HCF of the third column',
      },
    };
  }
  const rs = rems ?? xs.map(() => 0);
  const r = leastNumber(xs, rs);
  if (!r.ok) {
    const [i, j, g] = r.conflict;
    return noAnswer('No such number', `Divisors ${xs[i]} and ${xs[j]} share the factor ${g}, so their remainders must differ by a multiple of ${g}; ${rs[i]} and ${rs[j]} do not.`);
  }
  const gap = BigInt(xs[0] - rs[0]);
  let method = 'The remainders follow no single pattern, so the conditions are combined two at a time (Chinese remainder theorem)';
  if (rs.every((x) => x === rs[0]) && r.n === r.lcm + BigInt(rs[0])) method = rs[0] ? `Every remainder is ${rs[0]}, so the number is LCM + ${rs[0]}` : 'The remainder is 0 each time, so the number is the LCM';
  else if (xs.every((x, i) => BigInt(x - rs[i]) === gap) && r.n === r.lcm - gap) method = `Each divisor is ${gap} more than its remainder, so the number is LCM − ${gap}`;
  return {
    rows: [int('Least number', r.n), int('LCM of the divisors', r.lcm), { label: 'Method', value: method }],
    table: {
      head: ['Divisor', 'Remainder', 'Divisor − remainder', 'Prime factors of divisor', 'Number ÷ divisor'],
      rows: big.map((x, i) => [String(x), String(rs[i]), String(x - BigInt(rs[i])), factorText(x), quotient(r.n, x)]),
      caption: 'The number is at least as large as the smallest divisor',
    },
  };
}

/** Unit digit and last two digits of a product or sum of powers, with each base's cycle. */
export function unitDigitReport(text, combine) {
  const items = parsePowers(text).map((t) => ({ ...t, ...powerDigits(t.base, t.exp) }));
  const sum = combine === 'sum';
  const unit = items.reduce((acc, t) => (sum ? acc + t.unit : acc * t.unit), sum ? 0 : 1) % 10;
  const last2 = items.reduce((acc, t) => (sum ? acc + t.last2 : acc * t.last2), sum ? 0n : 1n) % 100n;
  return {
    rows: [
      { label: 'Unit digit', value: unit, fmt: 'raw' },
      { label: 'Last two digits', value: String(last2).padStart(2, '0') },
      { label: 'Expression', value: items.map((t) => t.text).join(sum ? ' + ' : ' × ') },
    ],
    table: {
      head: ['Term', 'Unit digit of base', 'Cycle of unit digits', 'Cycle length', 'Exponent mod cycle length', 'Unit digit of term', 'Last two digits'],
      rows: items.map((t) => [t.text, String(t.digit), t.cycle.join(', '), String(t.len), String(t.rem), String(t.unit), String(t.last2).padStart(2, '0')]),
      caption: 'If the exponent leaves remainder 0, take the last digit of the cycle (a^0 is 1)',
    },
  };
}

/** "remainder modulus" per line → [[r mod m, m], …] (any text around the two numbers is ignored). */
function parseCongruences(text) {
  const lines = String(text).split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length || lines.length > 10) fail('Enter 1 to 10 congruences, one per line');
  return lines.map((line) => {
    const nums = line.match(/-?\d+/g) ?? [];
    if (nums.length !== 2 || nums.some((n) => n.length > 18)) fail(`"${line.slice(0, 30)}": write the remainder and the modulus, like 2 3 (each up to 18 digits)`);
    const m = BigInt(nums[1]);
    if (m < 1n) fail('Every modulus must be at least 1');
    return [mod(BigInt(nums[0]), m), m];
  });
}

const param = (v0, dv) => {
  if (dv === 0n) return String(v0);
  const t = `${babs(dv) === 1n ? '' : babs(dv)}t`;
  return v0 === 0n ? `${dv < 0n ? '−' : ''}${t}` : `${v0} ${dv < 0n ? '−' : '+'} ${t}`;
};
const euclidTable = (rows, labels) => ({
  head: ['Step', 'Quotient', 'Remainder', ...labels],
  rows: rows.map((r, i) => [String(i), r[0] === '' ? '—' : String(r[0]), String(r[1]), String(r[2]), String(r[3])]),
  caption: 'Extended Euclidean algorithm',
});

/** ax ≡ b (mod m), a system of congruences (CRT), or ax + by = c in integers. */
export function congruenceReport(mode, { a, b, m, c, system, tmax }) {
  if (mode === 'crt') {
    const pairs = parseCongruences(system);
    const sol = crt(pairs);
    if (!sol.ok) {
      const [i, j, g] = firstConflict(pairs);
      return noAnswer('No solution', `x ≡ ${pairs[i][0]} (mod ${pairs[i][1]}) and x ≡ ${pairs[j][0]} (mod ${pairs[j][1]}) clash: the moduli share the factor ${g}, so the remainders must differ by a multiple of ${g}.`);
    }
    return {
      rows: [
        { label: 'Solution', value: `x ≡ ${sol.r} (mod ${sol.m})` },
        int('Smallest non-negative x', sol.r),
        int('Combined modulus (lcm)', sol.m),
        { label: 'Moduli pairwise coprime?', value: pairs.every(([, p], i) => pairs.slice(i + 1).every(([, q]) => bgcd(p, q) === 1n)) ? 'Yes' : 'No: merged with the generalised CRT' },
        { label: 'General solution', value: `x = ${sol.r} + ${sol.m}k, for any integer k` },
      ],
      table: { head: ['Step', 'Congruence added', 'Combined so far'], rows: pairs.map(([r, p], i) => [String(i + 1), `x ≡ ${r} (mod ${p})`, `x ≡ ${sol.steps[i].r} (mod ${sol.steps[i].m})`]), caption: 'Merging the congruences one at a time' },
    };
  }
  if (mode === 'linear') {
    const s = linearCongruence(BigInt(a), BigInt(b), BigInt(m));
    const table = euclidTable(s.rows, ['Coefficient of a', 'Coefficient of m']);
    if (!s.solvable) return { ...noAnswer('No solution', `gcd(${mod(BigInt(a), BigInt(m))}, ${m}) = ${s.g} does not divide ${mod(BigInt(b), BigInt(m))}.`), table };
    const all = Array.from({ length: Number(s.g < 12n ? s.g : 12n) }, (_, k) => s.x0 + BigInt(k) * s.step);
    return {
      rows: [
        { label: 'Solution', value: `x ≡ ${s.x0} (mod ${s.step})` },
        int('gcd(a, m)', s.g),
        int('Solutions modulo m', s.g),
        s.g > 1n && { label: 'They are', value: `${all.join(', ')}${s.g > 12n ? ', …' : ''}` },
      ],
      table,
    };
  }
  if (a === 0 && b === 0) fail('a and b cannot both be zero');
  const s = diophantine(BigInt(a), BigInt(b), BigInt(c));
  if (!s.solvable) return noAnswer('No integer solutions', `gcd(${a}, ${b}) = ${s.g} does not divide ${c}.`);
  return {
    rows: [
      { label: 'Particular solution', value: `x = ${s.x0}, y = ${s.y0}` },
      { label: 'General solution', value: `x = ${param(s.x0, s.dx)}, y = ${param(s.y0, s.dy)} (t any integer)` },
      int('gcd(a, b)', s.g),
      s.nonneg != null && int('Solutions with x ≥ 0 and y ≥ 0', s.nonneg),
    ],
    table: {
      head: ['t', 'x', 'y'],
      rows: Array.from({ length: 2 * tmax + 1 }, (_, i) => BigInt(i - tmax)).map((t) => [String(t), String(s.x0 + s.dx * t), String(s.y0 + s.dy * t)]),
      caption: 'Sample solutions',
    },
  };
}
