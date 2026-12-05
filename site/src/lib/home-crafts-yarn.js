// Knitting and crochet arithmetic: cast-on from gauge, evenly spread increases and decreases, yarn from a swatch and gauge conversion. Pure: no DOM.

import { fail } from '../core/kit.js';

const EPS = 1e-9;
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Stitches or rows that fit `length` cm at a gauge of `per10` per 10 cm. */
export const countFor = (length, per10) => (length * per10) / 10;

/** `count` rounded to the nearest whole number of pattern repeats (at least one) of `rep` stitches. */
export const roundToRepeats = (count, rep) => rep * Math.max(1, Math.round(count / rep + EPS));

/** Cast-on for `width` cm: whole repeats of the pattern plus edge stitches; `width` of the result excludes the edge stitches (they go into the seams). */
export function castOn(width, sts, rep, edge) {
  const exact = countFor(width, sts);
  const body = roundToRepeats(exact, rep);
  return { exact, body, total: body + edge, width: (body * 10) / sts };
}

export const rowsFor = (height, rows) => Math.max(1, Math.round(countFor(height, rows) + EPS));

/**
 * Spread `count` changes evenly over a row of `stitches`. An increase is worked in one stitch, a decrease (k2tog) uses two,
 * which leaves P plain stitches. The gap before change i is ⌊(i + 1)·P/m⌋ − ⌊i·P/m⌋ plain stitches: only two sizes occur
 * and the sequence repeats after m / gcd(m, P) changes, so the row ends exactly after the last change.
 */
export function spreadChanges(stitches, count, kind) {
  const used = kind === 'inc' ? 1 : 2;
  const most = Math.floor(stitches / used);
  if (count > most) {
    const noun = kind === 'inc' ? 'increase' : 'decrease';
    const why = kind === 'inc' ? 'one per stitch' : 'each uses two stitches';
    fail(`A row of ${plural(stitches, 'stitch', 'stitches')} takes at most ${plural(most, noun)} (${why}): spread the ${noun}s over two or more rows`);
  }
  const plain = stitches - used * count;
  const gaps = Array.from({ length: count }, (_, i) => Math.floor(((i + 1) * plain) / count) - Math.floor((i * plain) / count));
  const repeats = gcd(count, plain);
  return { plain, gaps, unit: gaps.slice(0, count / repeats), repeats };
}

const WORK = { inc: 'inc', dec: 'k2tog' };
const step = (gap, kind) => (gap ? `k${gap}, ${WORK[kind]}` : WORK[kind]);

/** "*k2, inc, k2, inc, k3, inc; repeat from * 10 times", or the counts of the two gap sizes when one repeat is long. */
export function changeText({ gaps, unit, repeats }, kind) {
  if (unit.length <= 6) {
    const once = unit.map((g) => step(g, kind)).join(', ');
    return repeats > 1 ? `*${once}; repeat from * ${repeats} times` : once;
  }
  const small = Math.min(...gaps);
  const smallCount = gaps.filter((g) => g === small).length;
  return `${smallCount} × (${step(small, kind)}) and ${gaps.length - smallCount} × (${step(small + 1, kind)}), alternating as evenly as possible`;
}

/** Every change in order: [change number, what to work, original stitches used so far]. */
export function changeRows({ gaps }, kind) {
  const used = kind === 'inc' ? 1 : 2;
  let total = 0;
  return gaps.map((gap, i) => [i + 1, step(gap, kind), (total += gap + used)]);
}

/** Yarn from a weighed swatch: grams, balls and leftover; `extra` is the spare allowance in per cent. */
export function yarnFor({ sw, sa, area, extra, skein }) {
  const perCm2 = sw / sa;
  const base = perCm2 * area;
  const total = base * (1 + extra / 100);
  const balls = Math.ceil(total / skein - EPS);
  return { perCm2, base, total, balls, left: balls * skein - total };
}

/** A pattern cast on with `pcast` stitches at `psts` per 10 cm, redone for your gauge `sts`. */
export function convertPattern(pcast, psts, sts, rep) {
  const exact = (pcast * sts) / psts;
  const stitches = roundToRepeats(exact, rep);
  return { exact, stitches, change: (stitches / pcast - 1) * 100, asWritten: (psts / sts - 1) * 100 };
}
