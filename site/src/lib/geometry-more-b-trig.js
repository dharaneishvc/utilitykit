// All six trigonometric ratios from one: exact radicals, the reference right triangle and signs by quadrant. Pure: no DOM access.

import { UserError, fail } from '../core/kit.js';
import { Frac, bgcd, factorize } from './math-num.js';
import { evaluate } from './math-expr.js';

export const RATIOS = ['sin', 'cos', 'tan', 'cosec', 'sec', 'cot'];
export const QUADRANTS = ['I', 'II', 'III', 'IV'];
const SIDE_NAMES = ['opposite', 'adjacent', 'hypotenuse'];

const [OPP, ADJ, HYP] = [0, 1, 2];
const LIMIT = 10n ** 12n;

// The two sides each ratio divides, as [numerator, denominator].
const PARTS = { sin: [OPP, HYP], cos: [ADJ, HYP], tan: [OPP, ADJ], cosec: [HYP, OPP], sec: [HYP, ADJ], cot: [ADJ, OPP] };

// Squares of [opposite, adjacent, hypotenuse] when the ratio squared is n/d in lowest terms (definition plus Pythagoras).
const SQUARES = {
  sin: (n, d) => [n, d - n, d],
  cos: (n, d) => [d - n, n, d],
  tan: (n, d) => [n, d, n + d],
  cosec: (n, d) => [d, n - d, n],
  sec: (n, d) => [n - d, d, n],
  cot: (n, d) => [d, n, n + d],
};

// Signs of (x, y) in each quadrant: sin and cosec follow y, cos and sec follow x, tan and cot follow x·y.
const XY = { I: [1, 1], II: [-1, 1], III: [-1, -1], IV: [1, -1] };

export function signOf(ratio, quad) {
  const [x, y] = XY[quad];
  return ratio === 'sin' || ratio === 'cosec' ? y : ratio === 'cos' || ratio === 'sec' ? x : x * y;
}

// ---- Radicals c·√r (c a rational Frac, r a square-free BigInt) ----

/** √n for a non-negative safe integer n. */
export function sqrtInt(n) {
  if (n === 0) return { c: new Frac(0), r: 1n };
  let [k, m] = [1, 1];
  for (const [p, e] of factorize(n)) {
    k *= p ** (e >> 1);
    if (e & 1) m *= p;
  }
  return { c: new Frac(k), r: BigInt(m) };
}

/** a ÷ b with the denominator rationalised; null when b is zero. */
export function divRad(a, b) {
  if (b.c.isZero()) return null;
  if (a.c.isZero()) return { c: new Frac(0), r: 1n };
  const g = bgcd(a.r, b.r);
  const [u, w] = [a.r / g, b.r / g];
  return { c: a.c.div(b.c).div(new Frac(w)), r: u * w };
}

export const negRad = (x) => ({ c: x.c.neg(), r: x.r });
export const radNum = (x) => x.c.toNumber() * Math.sqrt(Number(x.r));

/** "3/5", "√3/2", "2√3/3", "−4". */
export function radText(x) {
  if (x.c.isZero()) return '0';
  const { n, d } = x.c;
  const [sign, a] = n < 0n ? ['−', -n] : ['', n];
  return `${sign}${x.r === 1n ? a : `${a === 1n ? '' : a}√${x.r}`}${d === 1n ? '' : `/${d}`}`;
}

/** The exact fraction p/q (q ≤ maxDen) equal to x ≥ 0 up to float noise, or null (continued-fraction convergents). */
export function nearFrac(x, maxDen = 10000) {
  let [p0, p1, q0, q1] = [0, 1, 1, 0];
  let y = x;
  for (let i = 0; i < 40; i++) {
    const a = Math.floor(y);
    [p0, p1] = [p1, a * p1 + p0];
    [q0, q1] = [q1, a * q1 + q0];
    if (q1 > maxDen) return null;
    if (Math.abs(x - p1 / q1) <= 1e-13 * Math.max(1, x)) return new Frac(p1, q1);
    if (y === a) return null;
    y = 1 / (y - a);
  }
  return null;
}

/** A typed ratio value as { sign, sq }: its sign and its exact square. Accepts fractions, decimals and surds such as sqrt(3)/2 or 1/√2. */
export function parseRatioValue(text) {
  const s = String(text).trim().replace(/[−–]/g, '-').replace(/÷/g, '/');
  try {
    const f = Frac.parse(s);
    return { sign: f.n < 0n ? -1 : f.n > 0n ? 1 : 0, sq: f.mul(f) };
  } catch (e) {
    if (!(e instanceof UserError)) throw e;
  }
  let v = NaN;
  try {
    v = evaluate(s);
  } catch (e) {
    if (!(e instanceof UserError)) throw e;
  }
  const sq = Number.isFinite(v * v) ? nearFrac(v * v) : null;
  if (!sq) fail('Value: enter a fraction, a decimal or a simple surd such as 3/5, 0.6 or sqrt(3)/2');
  return { sign: Math.sign(v), sq };
}

/**
 * Solve the reference triangle from `kind` = value and place A in the quadrant `quad`.
 * Returns { squares, sides, values, reference, angle }: squares and sides are [opposite, adjacent, hypotenuse],
 * values maps each ratio to a radical (null where the ratio is undefined) and the angles are in degrees.
 */
export function solveFromRatio(kind, text, quad) {
  const { sign, sq } = parseRatioValue(text);
  if (sq.n > LIMIT || sq.d > LIMIT) fail('That value is too precise for an exact answer: use a simpler fraction (numerator and denominator below 1,000,000)');
  const squares = SQUARES[kind](Number(sq.n), Number(sq.d));
  if (squares.some((q) => q < 0)) {
    fail(kind === 'sin' || kind === 'cos'
      ? `${kind} A must lie between −1 and 1, because the hypotenuse is the longest side`
      : `${kind} A must be at least 1 or at most −1, because its reciprocal lies between −1 and 1`);
  }
  const need = signOf(kind, quad);
  if (sign && sign !== need) {
    const word = sign > 0 ? 'positive' : 'negative';
    const fits = QUADRANTS.filter((q) => signOf(kind, q) === sign).join(' or ');
    fail(`${kind} A is ${need > 0 ? 'positive' : 'negative'} in quadrant ${quad}, but you entered a ${word} value: a ${word} ${kind} A needs quadrant ${fits}`);
  }
  const sides = squares.map(sqrtInt);
  const values = Object.fromEntries(RATIOS.map((k) => {
    const r = divRad(sides[PARTS[k][0]], sides[PARTS[k][1]]);
    return [k, r && (signOf(k, quad) < 0 ? negRad(r) : r)];
  }));
  const reference = (Math.atan2(Math.sqrt(squares[OPP]), Math.sqrt(squares[ADJ])) * 180) / Math.PI;
  const angle = { I: reference, II: 180 - reference, III: 180 + reference, IV: 360 - reference }[quad] % 360;
  return { kind, quad, squares, sides, values, reference, angle };
}

/** The ratio squared as an exact fraction (null where undefined). */
export function ratioSquare({ squares }, ratio) {
  const [a, b] = PARTS[ratio];
  return squares[b] === 0 ? null : new Frac(squares[a], squares[b]);
}

/** One line of working: which sides the given ratio fixes and how Pythagoras gives the third. */
export function triangleWorking({ kind, squares, sides }) {
  const [a, b] = PARTS[kind];
  const t = 3 - a - b;
  const leg = a === HYP ? b : a;
  const sq = (i) => (sides[i].r === 1n && sides[i].c.isInt() ? `${sides[i].c}²` : `(${radText(sides[i])})²`);
  const rhs = t === HYP
    ? `${sq(a)} + ${sq(b)} = ${squares[a]} + ${squares[b]}`
    : `${sq(HYP)} − ${sq(leg)} = ${squares[HYP]} − ${squares[leg]}`;
  return `${kind} A = ${SIDE_NAMES[a]} ÷ ${SIDE_NAMES[b]}: take ${SIDE_NAMES[a]} = ${radText(sides[a])} and ${SIDE_NAMES[b]} = ${radText(sides[b])}. Pythagoras: ${SIDE_NAMES[t]}² = ${rhs} = ${squares[t]}, so ${SIDE_NAMES[t]} = ${radText(sides[t])}`;
}
