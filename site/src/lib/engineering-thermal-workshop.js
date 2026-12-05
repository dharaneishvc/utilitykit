// Workshop arithmetic: taper turning, lathe change gears, dividing-head indexing, sine bar and three-wire thread checks. Pure: no DOM.

import { fail } from '../core/kit.js';

const DEG = 180 / Math.PI;
const gcd = (a, b) => (b ? gcd(b, a % b) : a);

/** Degrees as 2° 51′ 45″, rounded to the nearest second. */
export function dms(deg) {
  const total = Math.round(deg * 3600);
  return `${Math.floor(total / 3600)}° ${Math.floor((total % 3600) / 60)}′ ${total % 60}″`;
}

/** Taper from the large and small diameters over the tapered length, and the tailstock set-over for a job of length `jobLen` (all mm). */
export function taper({ big, small, taperLen, jobLen }) {
  if (!(big > small)) fail('The large diameter must be greater than the small diameter');
  const diff = big - small;
  const half = Math.atan(diff / (2 * taperLen)) * DEG;
  return { half, included: 2 * half, ratio: diff / taperLen, perFoot: (12 * diff) / taperLen, offset: (jobLen * diff) / (2 * taperLen) };
}

/** Best fraction p/q of x > 0 with q at most `maxDen`, by continued fractions. */
export function toFraction(x, maxDen = 100000) {
  let [p0, q0, p1, q1] = [0, 1, 1, 0];
  let y = x;
  for (let i = 0; i < 40; i++) {
    const a = Math.floor(y);
    const [p2, q2] = [a * p1 + p0, a * q1 + q0];
    if (q2 > maxDen) break;
    [p0, q0, p1, q1] = [p1, q1, p2, q2];
    const rest = y - a;
    if (rest < 1e-12 || Math.abs(x - p1 / q1) < 1e-12 * x) break;
    y = 1 / rest;
  }
  return [p1, q1];
}

export const STANDARD_GEARS = Array.from({ length: 21 }, (_, i) => 20 + 5 * i);
export const TRANSLATING_GEAR = 127; // 127 = 5 × 25.4: turns millimetre pitches into inch pitches

/** Required lead-screw-to-spindle ratio (thread pitch / lead-screw pitch). Each pitch is in mm, or in threads per inch when `tpi`. */
export function gearRatio({ pitch, pitchTpi, lead, leadTpi }) {
  const mm = (x, tpi) => (tpi ? 25.4 / x : x);
  return mm(pitch, pitchTpi) / mm(lead, leadTpi);
}

/**
 * Best compound trains (A·C)/(B·D) from `gears`: A and C drive, B and D are driven, all four are different gears of the set.
 * Ranked by relative error, then by the smaller largest gear, then by the smaller total teeth.
 */
export function changeGears(ratio, gears, top = 5) {
  const pairs = [];
  gears.forEach((a, i) => gears.forEach((b, j) => { if (j > i) pairs.push({ i, j, g: [a, b].sort((x, y) => x - y), prod: a * b }); }));
  const best = [];
  const order = (a, b) => {
    const d = a.err - b.err;
    return Math.abs(d) > 1e-9 ? d : a.max - b.max || a.sum - b.sum;
  };
  for (const d of pairs) {
    for (const v of pairs) {
      if (d.i === v.i || d.i === v.j || d.j === v.i || d.j === v.j) continue;
      const got = d.prod / v.prod;
      const cand = { drivers: d.g, driven: v.g, ratio: got, err: Math.abs(got - ratio) / ratio, max: Math.max(d.g[1], v.g[1]), sum: d.g[0] + d.g[1] + v.g[0] + v.g[1] };
      if (best.length === top && order(cand, best[top - 1]) >= 0) continue;
      best.push(cand);
      best.sort(order);
      if (best.length > top) best.pop();
    }
  }
  return best;
}

/** Hole circles of the usual dividing-head index plates: [plate name, family, circles]. */
export const PLATES = [
  ['Brown & Sharpe plate 1', 'bs', [15, 16, 17, 18, 19, 20]],
  ['Brown & Sharpe plate 2', 'bs', [21, 23, 27, 29, 31, 33]],
  ['Brown & Sharpe plate 3', 'bs', [37, 39, 41, 43, 47, 49]],
  ['Cincinnati plate', 'cincinnati', [24, 25, 28, 30, 34, 37, 38, 39, 41, 42, 43]],
];

/** Circles of the chosen family ('bs', 'cincinnati' or 'both'), each with the plates that carry it, sorted by hole count. */
export function circlesOf(family) {
  const found = new Map();
  for (const [name, fam, circles] of PLATES) {
    if (family !== 'both' && fam !== family) continue;
    for (const c of circles) found.set(c, [...(found.get(c) ?? []), name]);
  }
  return [...found].sort((a, b) => a[0] - b[0]).map(([holes, plates]) => ({ holes, plates: plates.join(' and ') }));
}

/** Simple indexing for `n` equal divisions with a `ratio`:1 head: whole turns plus p/q of a turn, and the circles that give q·k holes. */
export function simpleIndexing(n, ratio, circles) {
  const whole = Math.floor(ratio / n);
  const rest = ratio - whole * n;
  const g = gcd(rest, n);
  const [p, q] = [rest / g, n / g];
  return { whole, p, q, usable: p === 0 ? [] : circles.filter((c) => c.holes % q === 0).map((c) => ({ ...c, advance: (p * c.holes) / q, error: 0 })) };
}

/** Angular indexing: turns of the crank for `angle` degrees, and the nearest hole on every circle with its error in degrees. */
export function angularIndexing(angle, ratio, circles) {
  const turns = (angle * ratio) / 360;
  const whole = Math.floor(turns + 1e-9);
  const rest = Math.max(0, turns - whole);
  const usable = circles.map((c) => {
    const advance = Math.round(rest * c.holes);
    return { ...c, advance, error: (Math.abs(advance / c.holes - rest) * 360) / ratio };
  }).sort((a, b) => a.error - b.error || a.holes - b.holes);
  return { turns, whole, rest, usable };
}

/** Height of gauge blocks under a sine bar of centre distance `len` for `deg` degrees, and the reverse. */
export const sineHeight = (len, deg) => len * Math.sin(deg / DEG);
export function sineAngle(len, height) {
  if (!(height <= len)) fail('The gauge-block height cannot be more than the centre distance of the sine bar');
  return Math.asin(height / len) * DEG;
}

/** Constants for the three-wire method: effective-diameter coefficient, best wire, and M = E + k·w − c·P. */
export const THREADS = {
  metric: { name: 'Metric 60°', e: 0.649519, best: 0.57735, k: 3, c: 0.866025 },
  whitworth: { name: 'Whitworth 55°', e: 0.640327, best: 0.56369, k: 3.1657, c: 0.96049 },
};

/** Effective diameter, best wire and measurement over the wires M (wire defaults to the best size). */
export function threeWire({ thread, major, pitch, wire }) {
  const t = THREADS[thread];
  const effective = major - t.e * pitch;
  if (!(effective > 0)) fail('The major diameter is too small for this pitch');
  const best = t.best * pitch;
  const used = wire ?? best;
  return { effective, best, wire: used, over: effective + t.k * used - t.c * pitch };
}
