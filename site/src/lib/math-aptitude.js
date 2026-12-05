// Solvers behind the commercial-arithmetic aptitude tools: motion, work, trade, races, ages, chain rule, mixtures.
// Pure: no DOM access.

import { fail, round } from '../core/kit.js';
import { Frac, F0, F1, bgcd, blcm } from './math-num.js';

const frac = (x) => Frac.from(x);
/** Whole part of a / b for positive fractions. */
const floorDiv = (a, b) => (a.n * b.d) / (a.d * b.n);
const ceilFrac = (f) => (f.n + f.d - 1n) / f.d;

/** Seconds as h:mm:ss. */
export function hms(sec) {
  const s = Math.round(sec);
  return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** 12-hour clock time `sec` seconds after `start` ("HH:MM"), e.g. "10:00 AM (+1 day)"; '' when it is centuries away. */
export function clockAfter(start, sec) {
  if (!(sec < 1e10)) return '';
  const [h, m, s = 0] = start.split(':').map(Number);
  const total = Math.round(h * 3600 + m * 60 + s + sec);
  const days = Math.floor(total / 86400);
  const t = total - days * 86400;
  const [hh, mm, ss] = [Math.floor(t / 3600), Math.floor(t / 60) % 60, t % 60];
  const pad = (n) => String(n).padStart(2, '0');
  return `${hh % 12 || 12}:${pad(mm)}${ss ? `:${pad(ss)}` : ''} ${hh < 12 ? 'AM' : 'PM'}${days ? ` (+${days} day${days > 1 ? 's' : ''})` : ''}`;
}

/** "25 : 24" for two positive amounts; decimals are scaled to whole numbers. */
export function ratioText(x, y) {
  const f = frac(round(x, 9)).div(frac(round(y, 9)));
  return `${f.n} : ${f.d}`;
}

// ---- Relative speed ----

/** Two movers on a road: A starts first, B `delay` later. Times are measured from A's start. */
export function roadMeeting(chase, va, vb, dist, delay) {
  if (chase && vb <= va) fail('B must be faster than A, otherwise B never catches up.');
  if (chase && dist + vb * delay <= 0) fail('Give A a lead distance or B a delay; with neither, both start level.');
  if (!chase && dist <= 0) fail('The distance apart must be greater than 0.');
  if (!chase && va * delay > dist) fail('A passes B’s starting point before B leaves, so they never meet. Reduce the delay.');
  const rel = chase ? vb - va : va + vb;
  const t = (dist + vb * delay) / rel;
  return { rel, t, a: va * t, b: vb * (t - delay) };
}

/** Two runners starting together on a circular track, running the same way or in opposite ways (exact). */
export function circleMeeting(same, va, vb, len, window) {
  if (len <= 0) fail('The track length must be greater than 0.');
  const [fa, fb, fl] = [va, vb, len].map(frac);
  const rel = same ? (fa.cmp(fb) >= 0 ? fa.sub(fb) : fb.sub(fa)) : fa.add(fb);
  if (rel.isZero()) fail('Equal speeds in the same direction: they never meet.');
  const first = fl.div(rel);
  const [ta, tb] = [fl.div(fa), fl.div(fb)]; // lap times
  const start = new Frac(blcm(ta.n, tb.n), bgcd(ta.d, tb.d)); // LCM of two fractions in lowest terms
  return {
    rel: rel.toNumber(), first: first.toNumber(), lapsFirst: [fa, fb].map((v) => v.mul(first).div(fl).toNumber()),
    start: start.toNumber(), lapsStart: [ta, tb].map((t) => start.div(t).toNumber()),
    meetings: window ? Number(floorDiv(frac(window), first)) : null,
  };
}

// ---- Time and work ----

const NAMES = 'ABC';

/** Work per day of each worker, from the days each needs alone. */
export const workRates = (alone) => alone.map((x) => F1.div(frac(x)));

/**
 * Who works when, as phases { text, days (elapsed), done (days worked by each worker) }, in exact fractions.
 * scenario: leaves (after d days) | leaves-before (d days before the end) | joins (after d days) | alternate (turns, `who` first).
 */
export function workPhases(scenario, alone, who, d) {
  const rates = workRates(alone);
  const all = rates.map((_, i) => i);
  const others = all.filter((i) => i !== who);
  const rate = (idx) => idx.reduce((s, i) => s.add(rates[i]), F0);
  const [R, Ro, days] = [rate(all), rate(others), frac(d)];
  const together = (idx, t) => ({ text: `${idx.map((i) => NAMES[i]).join(' + ')}${idx.length > 1 ? ' together' : ' alone'}`, days: t, done: rates.map((_, i) => (idx.includes(i) ? t : F0)) });
  const left = (r, t) => F1.sub(r.mul(t)); // work left after t days at rate r
  const live = (phases) => phases.filter((p) => p.days.n > 0n);

  if (scenario === 'leaves') {
    return R.mul(days).cmp(F1) >= 0 ? [together(all, F1.div(R))] : live([together(all, days), together(others, left(R, days).div(Ro))]);
  }
  if (scenario === 'joins') {
    return Ro.mul(days).cmp(F1) >= 0 ? [together(others, F1.div(Ro))] : live([together(others, days), together(all, left(Ro, days).div(R))]);
  }
  if (scenario === 'leaves-before') {
    if (Ro.mul(days).cmp(F1) > 0) fail(`The others finish alone in ${F1.div(Ro).toNumber()} days, so a worker cannot leave ${d} days before the end.`);
    return live([together(all, left(Ro, days).div(R)), together(others, days)]);
  }
  const order = all.map((_, k) => (who + k) % all.length);
  const rounds = ceilFrac(F1.div(R)) - 1n;
  const phases = rounds > 0n
    ? [{ text: `${order.map((i) => NAMES[i]).join(', ')} take turns (${rounds} full round${rounds > 1n ? 's' : ''})`, days: new Frac(rounds * BigInt(all.length)), done: rates.map(() => new Frac(rounds)) }]
    : [];
  let rem = left(R, new Frac(rounds));
  for (const i of order) {
    const t = rem.cmp(rates[i]) <= 0 ? rem.div(rates[i]) : F1; // part of the day this worker needs
    phases.push({ text: `${NAMES[i]} works`, days: t, done: rates.map((_, j) => (j === i ? t : F0)) });
    rem = rem.sub(rates[i].mul(t));
    if (rem.isZero()) break;
  }
  return phases;
}

// ---- Marked price, discount and profit ----

// Each row reads [product, factor, factor]; amounts CP, MP, SP and multipliers M = 1 + markup, D = 1 − discount, P = 1 + profit.
const TRADE_LINKS = [
  ['MP', 'CP', 'M', 'marked price = cost price × (1 + markup %)'],
  ['SP', 'MP', 'D', 'selling price = marked price × (1 − discount %)'],
  ['SP', 'CP', 'P', 'selling price = cost price × (1 + profit %)'],
  ['P', 'M', 'D', '1 + profit % = (1 + markup %) × (1 − discount %)'],
];

/** Fill in every cost, price and multiplier that follows from the known ones; fails when entries contradict. */
export function solveTrade(known) {
  const v = { ...known };
  for (let pass = 0; pass < 4; pass++) {
    for (const [z, x, y] of TRADE_LINKS) {
      if (v[z] == null && v[x] != null && v[y] != null) v[z] = v[x] * v[y];
      else if (v[y] == null && v[z] != null && v[x] != null) v[y] = v[z] / v[x];
      else if (v[x] == null && v[z] != null && v[y] != null) v[x] = v[z] / v[y];
    }
  }
  for (const [z, x, y, text] of TRADE_LINKS) {
    if ([x, y, z].every((k) => v[k] != null) && Math.abs(v[z] - v[x] * v[y]) > 1e-9 * Math.abs(v[z])) {
      fail(`These entries contradict each other, so “${text}” cannot hold. Clear a box you do not need.`);
    }
  }
  return v;
}

// ---- Races ----

/** A beats B by `gap` metres (or by `gap` seconds when `byTime`, which needs A's time `tA`). */
export function raceMargin(byTime, len, gap, tA) {
  if (byTime && tA == null) fail('Enter A’s finishing time to turn a time margin into a distance.');
  if (!byTime && gap >= len) fail('A cannot beat B by the whole race length or more.');
  const tB = byTime ? tA + gap : tA == null ? null : (tA * len) / (len - gap);
  return { bRun: byTime ? (len * tA) / tB : len - gap, tA, tB };
}

/** Race of `len` metres in which B is given a head start of `start` metres (exact comparison of the two times). */
export function raceWithStart(len, va, vb, start) {
  if (start >= len) fail('The head start must be shorter than the race.');
  const [fl, fa, fb] = [len, va, vb].map(frac);
  const [ta, tb] = [fl.div(fa), fl.sub(frac(start)).div(fb)];
  const c = ta.cmp(tb);
  const winner = c < 0 ? 'A' : c > 0 ? 'B' : 'Dead heat';
  const by = (c < 0 ? tb.sub(ta) : ta.sub(tb)).toNumber();
  const behind = c < 0 ? len - start - vb * ta.toNumber() : c > 0 ? len - va * tb.toNumber() : 0;
  const faster = va >= vb ? 'A' : 'B';
  const [hi, lo] = [Math.max(va, vb), Math.min(va, vb)];
  return { winner, by, behind: Math.max(0, behind), tA: ta.toNumber(), tB: tb.toNumber(), faster, give: (len * (hi - lo)) / hi };
}

// ---- Ages ----

/** Solves p1·A + q1·B = r1 and p2·A + q2·B = r2. */
function solve2([p1, q1, r1], [p2, q2, r2]) {
  const det = p1 * q2 - q1 * p2;
  if (Math.abs(det) < 1e-12) fail('These two clues say the same thing, so the ages cannot be found.');
  return [(r1 * q2 - q1 * r2) / det, (p1 * r2 - r1 * p2) / det];
}

const ratioClue = (a, b, t) => [b, -a, (a - b) * t]; // (A + t) : (B + t) = a : b
const sumClue = (s) => [1, 1, s];

/** Present ages (A, B) from two clues; `times` lists the moments the clues refer to (years from now). */
export function solveAges(kind, v) {
  const clues = {
    ratios: [ratioClue(v.a, v.b, v.t1), ratioClue(v.c, v.d, v.t2)],
    sum: [ratioClue(v.a, v.b, v.t1), sumClue(v.total)],
    multiples: [ratioClue(v.m, 1, 0), ratioClue(v.n, 1, v.t2)],
  }[kind];
  const times = { ratios: [v.t1, v.t2], sum: [v.t1], multiples: [0, v.t2] }[kind];
  if (kind === 'ratios' && v.t1 === v.t2) fail('The two ratios refer to the same moment; use two different times.');
  if (kind === 'multiples' && v.m === v.n) fail('The two multiples are equal, so the ages cannot be found.');
  const [A, B] = solve2(...clues).map((x) => round(x, 9));
  const at = (t) => [A + t, B + t];
  for (const t of [0, ...times]) {
    const [x, y] = at(t);
    if (x <= 0 || y <= 0) fail(`These clues give an impossible age (A = ${round(x, 6)}, B = ${round(y, 6)} ${t === 0 ? 'now' : `${Math.abs(t)} years ${t > 0 ? 'later' : 'ago'}`}). Check the numbers and the later/earlier signs.`);
  }
  return { A, B, times: [...new Set([...times, 0])].sort((p, q) => p - q) };
}

// ---- Chain rule ----

const CHAIN_KEYS = ['m', 'd', 'h', 'w'];

/** Fills the one missing key of case 2 from work ∝ men × days × hours × efficiency. */
export function chainRule(c1, c2) {
  const blank = CHAIN_KEYS.filter((k) => c2[k] == null);
  if (blank.length !== 1) fail('Leave exactly one of the case 2 boxes (men, days, hours per day, work) empty: that is the value to find.');
  const [key] = blank;
  const power1 = (c1.m * c1.d * c1.h * c1.e) / c1.w; // effort needed per unit of work in case 1
  const effort = (c) => ['m', 'd', 'h'].filter((k) => k !== key).reduce((p, k) => p * c[k], c.e);
  return { key, value: key === 'w' ? (c2.m * c2.d * c2.h * c2.e) / power1 : (power1 * c2.w) / effort(c2) };
}

// ---- Repeated replacement ----

/** Exact "pure : other" ratio after n replacements, or '' when the numbers get too long to read. */
export function replacementRatio(q, x, n) {
  const f = frac(q).sub(frac(x)).div(frac(q));
  if (n * String(f.d).length > 36) return '';
  const [pure, all] = [f.n ** BigInt(n), f.d ** BigInt(n)];
  return `${pure} : ${all - pure}`;
}

/** Fewest replacements that bring the pure fraction down to `target` (0–1) or below. */
export function replacementsNeeded(q, x, target) {
  if (x >= q) return 1;
  const ln = Math.log1p(-x / q);
  let n = Math.max(1, Math.floor(Math.log(target) / ln) - 1);
  if (!(n < 1e15)) fail('That would take far too many replacements; the amount replaced is tiny compared with the vessel.');
  while (Math.exp(n * ln) > target * (1 + 1e-12)) n++;
  return n;
}
