// Hundred chart helpers: highlighted number sets, the sieve of Eratosthenes step by step and facts about one number.
// Pure: no DOM access.

import { factorString, factorize, isPrime } from './math-num.js';
import { internationalWords } from './numbers-words.js';

export const SIZES = { '1-100': [1, 100], '1-120': [1, 120], '0-99': [0, 99] };
export const COLUMNS = 10;

export const KINDS = [
  ['multiples', 'Multiples of n'], ['even', 'Even numbers'], ['odd', 'Odd numbers'], ['prime', 'Prime numbers'],
  ['square', 'Square numbers'], ['triangular', 'Triangular numbers'], ['sieve', 'Sieve of Eratosthenes (step by step)'],
];

export const EXPLAIN = {
  multiples: 'Multiples of n are found by skip counting: n, 2n, 3n, … (0 counts as a multiple of every number).',
  even: 'Even numbers end in 0, 2, 4, 6 or 8 and are divisible by 2.',
  odd: 'Odd numbers end in 1, 3, 5, 7 or 9 and are not divisible by 2.',
  prime: 'A prime number has exactly two factors, 1 and itself. 0 and 1 are neither prime nor composite.',
  square: 'A square number is a number multiplied by itself: 1 × 1, 2 × 2, 3 × 3, …',
  triangular: 'A triangular number is 1, 1 + 2, 1 + 2 + 3, 1 + 2 + 3 + 4, … (dots that make a triangle).',
};

const isSquare = (k) => k > 0 && Number.isInteger(Math.sqrt(k));
const triangularIndex = (k) => {
  const t = Math.round((Math.sqrt(8 * k + 1) - 1) / 2);
  return k > 0 && (t * (t + 1)) / 2 === k ? t : 0;
};

/** The numbers from lo to hi picked by one of the highlight kinds (every kind except the sieve). */
export function highlighted(kind, n, lo, hi) {
  const test = {
    multiples: (k) => k % n === 0,
    even: (k) => k % 2 === 0,
    odd: (k) => k % 2 === 1,
    prime: (k) => isPrime(k),
    square: isSquare,
    triangular: triangularIndex,
  }[kind];
  return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).filter((k) => Boolean(test(k)));
}

/** The sieve up to `end`: for each prime p with p² ≤ end, the multiples of p (from p²) that are not struck out yet. */
export function sieveSteps(end) {
  const struck = new Set();
  const steps = [];
  for (let p = 2; p * p <= end; p++) {
    if (struck.has(p)) continue;
    const fresh = [];
    for (let m = p * p; m <= end; m += p) {
      if (!struck.has(m)) {
        struck.add(m);
        fresh.push(m);
      }
    }
    steps.push({ prime: p, struck: fresh });
  }
  return steps;
}

/** What the chart shows after `done` steps: struck-out numbers, circled primes, the current prime, and the final primes. */
export function sieveView(lo, hi, steps, done) {
  const upTo = steps.slice(0, done);
  const struck = new Set(upTo.flatMap((s) => s.struck));
  const finished = upTo.length >= steps.length;
  const primes = finished ? Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).filter((k) => k >= 2 && !struck.has(k)) : [];
  return { struck, circled: new Set(upTo.map((s) => s.prime)), current: upTo.length ? upTo[upTo.length - 1].prime : null, finished, primes };
}

const PLACES = [[100, 'hundred'], [10, 'ten'], [1, 'one']];

// 72 → "2³ × 3² = 2 × 2 × 2 × 3 × 3"; 6 → "2 × 3".
const factorsText = (fs) => {
  const long = fs.flatMap(([p, e]) => Array(e).fill(p)).join(' × ');
  return fs.every(([, e]) => e === 1) ? long : `${factorString(fs)} = ${long}`;
};

/** Place values such as "7 tens + 2 ones = 70 + 2". */
const placeValues = (k) => {
  const parts = PLACES.filter(([v]) => k >= v || v === 1).map(([v, name]) => {
    const d = Math.floor(k / v) % 10;
    return [d, d * v, `${d} ${name}${d === 1 ? '' : 's'}`];
  });
  return `${parts.map((p) => p[2]).join(' + ')} = ${parts.map((p) => p[1]).join(' + ')}`;
};

/** Facts shown when a cell is clicked. */
export function numberFacts(k) {
  const fs = k >= 2 ? factorize(k) : [];
  const prime = fs.length === 1 && fs[0][1] === 1;
  const root = isSquare(k) ? Math.sqrt(k) : 0;
  const tri = triangularIndex(k);
  return {
    words: internationalWords(BigInt(k)),
    kind: k < 2 ? 'neither prime nor composite' : prime ? 'prime' : 'composite',
    parity: k % 2 === 0 ? 'even' : 'odd',
    factors: k < 2 ? 'none' : prime ? `${k} is prime: its only factors are 1 and ${k}` : factorsText(fs),
    places: placeValues(k),
    special: [root && `a square number (${root} × ${root})`, tri && `a triangular number (1 + 2 + … + ${tri})`].filter(Boolean),
  };
}
