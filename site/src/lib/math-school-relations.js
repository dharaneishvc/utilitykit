// Counting relations and functions on finite sets (Class 11-12): exact BigInt counts, each with a one-line reason.
// Pure: no DOM access.

import { bigSci } from './math-num.js';

const pw = (b, e) => BigInt(b) ** BigInt(e);

/** Bell number B(n): equivalence relations on an n-element set (Bell triangle). */
export function bell(n) {
  let row = [1n];
  for (let i = 0; i < n; i++) {
    const next = [row[row.length - 1]];
    for (const v of row) next.push(next[next.length - 1] + v);
    row = next;
  }
  return row[0];
}

export const factorial = (n) => {
  let r = 1n;
  for (let i = 2n; i <= BigInt(n); i++) r *= i;
  return r;
};

export function binomial(n, k) {
  let r = 1n;
  for (let i = 0; i < k; i++) r = (r * BigInt(n - i)) / BigInt(i + 1);
  return r;
}

/** One-one functions from an m-set to an n-set: n × (n − 1) × … × (n − m + 1). */
export function oneOne(m, n) {
  let r = 1n;
  for (let i = 0; i < m; i++) r *= BigInt(Math.max(0, n - i));
  return r;
}

/** Onto functions from an m-set to an n-set by inclusion–exclusion. */
export function onto(m, n) {
  let s = 0n;
  for (let k = 0; k <= n; k++) s += (k % 2 ? -1n : 1n) * binomial(n, k) * pw(n - k, m);
  return s;
}

const tri = (m) => (m * (m + 1)) / 2;

/** Every count as { label, count, reason }: relations on A (m elements) and relations and functions from A to B (n elements). */
export function relationCounts(m, n) {
  const off = (m * (m - 1)) / 2;
  const all = pw(n, m);
  const one = oneOne(m, n);
  const sur = onto(m, n);
  const onA = [
    ['Relations on A', pw(2, m * m), `Every subset of A × A is a relation: 2^(m²) = 2^${m * m}`],
    ['Reflexive relations', pw(2, m * m - m), `The ${m} pairs (a, a) must be in; each of the other m² − m = ${m * m - m} pairs is in or out: 2^(m² − m)`],
    ['Symmetric relations', pw(2, tri(m)), `Choose the m(m + 1)/2 = ${tri(m)} pairs on or above the diagonal, the rest follow: 2^(m(m + 1)/2)`],
    ['Antisymmetric relations', pw(2, m) * pw(3, off), `Each of the ${m} pairs (a, a) is in or out, and each of the m(m − 1)/2 = ${off} other pairs has 3 choices: 2^m · 3^(m(m − 1)/2)`],
    ['Reflexive and symmetric relations', pw(2, off), `The diagonal is forced; choose among the m(m − 1)/2 = ${off} pairs above it: 2^(m(m − 1)/2)`],
    ['Equivalence relations', bell(m), `One for every partition of A into blocks: the Bell number B(${m})`],
    ['Binary operations on A', pw(m, m * m), `Each of the m² = ${m * m} ordered pairs gets one of m values: m^(m²)`],
    ['Commutative binary operations', pw(m, tri(m)), `Only the m(m + 1)/2 = ${tri(m)} unordered pairs are free: m^(m(m + 1)/2)`],
  ];
  const between = [
    ['Relations from A to B', pw(2, m * n), `Every subset of A × B is a relation: 2^(mn) = 2^${m * n}`],
    ['Functions from A to B', all, `Each of the ${m} elements of A has ${n} possible images: n^m`],
    ['One-one functions', one, m > n ? `Zero, because A has more elements than B (m > n)` : `n(n − 1)…(n − m + 1) = ${n}P${m}`],
    ['Onto functions', sur, m < n ? 'Zero, because A has fewer elements than B (m < n)' : 'Inclusion–exclusion: Σ (−1)^k C(n, k) (n − k)^m'],
    ['Bijections (one-one and onto)', m === n ? factorial(n) : 0n, m === n ? `m = n, so n! = ${n}!` : 'Zero unless m = n'],
    ['Constant functions', m === 0 ? 1n : BigInt(n), m === 0 ? 'The empty function is the only function from the empty set' : 'One for each element of B: n'],
    ['Many-one functions', all - one, 'All functions minus the one-one functions: n^m − nPm'],
    ['Into functions (not onto)', all - sur, 'All functions minus the onto functions'],
  ];
  return { onA, between };
}

/** "about 1.23457 × 10^56 (57 digits)" for counts too long to read at a glance, otherwise ''. */
export const sizeNote = (count) => (count > 10n ** 15n ? `about ${bigSci(count, 6)} (${String(count).length} digits)` : '');
