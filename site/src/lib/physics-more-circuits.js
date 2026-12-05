// Series-parallel resistor networks and galvanometer practicals. Pure: no DOM access.

import { fail } from '../core/kit.js';
import { asciiDigits } from '../core/expr.js';
import { sig } from './physics-more-core.js';

export const MAX_RESISTORS = 12;
const R_MIN = 1e-6;
const R_MAX = 1e12;
const LABEL = 'Resistor network';
const SUFFIX = { k: 1e3, K: 1e3, M: 1e6 };
const SEP = { s: ' + ', p: ' ‖ ' };
const TOKEN = /(\d+\.?\d*|\.\d+)(?:e([+-]?\d+))?([kKM])?|[+|()]/y;

function tokenize(src) {
  const s = asciiDigits(src).replace(/[‖∥]/g, '|').replace(/\|{2,}/g, '|').replace(/[Ω\u2126]|ohms?/gi, ' ');
  const out = [];
  for (let i = 0; i < s.length;) {
    if (/\s/.test(s[i])) { i++; continue; }
    TOKEN.lastIndex = i;
    const m = TOKEN.exec(s);
    if (!m) fail(`${LABEL}: "${String.fromCodePoint(s.codePointAt(i))}" is not allowed. Use numbers, + for series, | for parallel and brackets`);
    out.push(m[1] === undefined ? m[0] : Number(`${m[1]}e${m[2] ?? 0}`) * (SUFFIX[m[3]] ?? 1));
    i = TOKEN.lastIndex;
  }
  return out;
}

/** Tree of { type: 'r' | 's' | 'p', R, name, kids }. Parallel binds tighter than series, as in "R1 + R2 | R3". */
function parse(tokens) {
  let p = 0;
  let count = 0;
  const bad = (msg) => fail(`${LABEL}: ${msg}`);
  const join = (type, kids) => (kids.length === 1 ? kids[0] : { type, kids: kids.flatMap((k) => (k.type === type ? k.kids : [k])) });
  const chain = (type, op, next) => () => {
    const kids = [next()];
    while (tokens[p] === op) { p++; kids.push(next()); }
    return join(type, kids);
  };
  const atom = () => {
    const t = tokens[p++];
    if (typeof t === 'number') {
      if (!(t >= R_MIN && t <= R_MAX)) bad('every resistance must be between 1e-6 and 1e12 ohm');
      if (++count > MAX_RESISTORS) bad(`at most ${MAX_RESISTORS} resistors are allowed`);
      return { type: 'r', R: t, name: `R${count}` };
    }
    if (t === '(') {
      const inner = series();
      if (tokens[p++] !== ')') bad('a bracket is not closed');
      return inner;
    }
    return bad(t === undefined ? 'the expression ends where a resistor value is expected' : `"${t}" is not expected here; a resistor value or a bracket should come next`);
  };
  const parallel = chain('p', '|', atom);
  const series = chain('s', '+', parallel);
  const root = series();
  if (p < tokens.length) bad(tokens[p] === ')' ? 'there is a closing bracket without an opening one' : 'put + (series) or | (parallel) between the resistor values');
  return root;
}

/** "66/7" when x is a simple fraction (denominator up to 1000) and not a whole number, otherwise ''. */
export function fraction(x, maxDen = 1000) {
  const target = Math.abs(x);
  let [hPrev, h, kPrev, k] = [0, 1, 1, 0];
  let y = target;
  for (let i = 0; i < 24; i++) {
    const a = Math.floor(y);
    [hPrev, h] = [h, a * h + hPrev];
    [kPrev, k] = [k, a * k + kPrev];
    if (k > maxDen) return '';
    if (Math.abs(target - h / k) <= 1e-9 * target) return k === 1 ? '' : `${x < 0 ? '−' : ''}${h}/${k}`;
    const rest = y - a;
    if (rest < 1e-12) return '';
    y = 1 / rest;
  }
  return '';
}

// A value that does not fit in six significant figures, such as 0.545455, also gets its exact fraction, 6/11.
const exactFraction = (x) => (Math.abs(sig(x, 6) - x) > 1e-9 * Math.abs(x) ? fraction(x) : '');
const value = (x) => {
  const f = exactFraction(x);
  return f ? `${f} ≈ ${sig(x, 6)}` : String(sig(x, 6));
};

const form = (n, leaf, nested = false) => {
  if (n.type === 'r') return leaf(n);
  const text = n.kids.map((k) => form(k, leaf, true)).join(SEP[n.type]);
  return nested ? `(${text})` : text;
};

function reduce(n, steps) {
  if (n.type === 'r') return n.R;
  const parts = n.kids.map((k) => reduce(k, steps));
  n.R = n.type === 's' ? parts.reduce((a, b) => a + b, 0) : 1 / parts.reduce((a, b) => a + 1 / b, 0);
  steps.push({ type: n.type, text: `${parts.map((x) => sig(x, 6)).join(SEP[n.type])} = ${value(n.R)} Ω` });
  return n.R;
}

// Series parts share the current and split the voltage; parallel branches share the voltage and split the current.
function distribute(n, V, I) {
  Object.assign(n, { V, I, P: V * I });
  if (n.type === 's') n.kids.forEach((k) => distribute(k, I * k.R, I));
  else if (n.type === 'p') n.kids.forEach((k) => distribute(k, V, V / k.R));
}

const collect = (n, out = []) => {
  out.push(n);
  (n.kids ?? []).forEach((k) => collect(k, out));
  return out;
};

/** Solve a "5 + (10 | 15)" network driven by an ideal supply of V volts. */
export function solveNetwork(src, V) {
  const root = parse(tokenize(src));
  const steps = [];
  reduce(root, steps);
  distribute(root, V, V / root.R);
  const all = collect(root);
  return {
    root, steps,
    nodes: all.map((n, i) => ({ label: i === 0 && n.type !== 'r' ? 'Whole network' : form(n, (r) => r.name), R: n.R, V: n.V, I: n.I, P: n.P })),
    reading: form(root, (r) => String(sig(r.R, 6))),
    count: all.filter((n) => n.type === 'r').length,
    exact: exactFraction(root.R),
  };
}

// ---------- Galvanometer practicals ----------

/** Galvanometer resistance when a shunt S across it halves the deflection produced with R in series (cell resistance neglected). */
export function halfDeflection(R, S) {
  if (!(R > S)) fail('The series resistance R must be larger than the shunt S that halves the deflection');
  return (R * S) / (R - S);
}

/** Figure of merit k = I/θ: current per division with R in series and the cell emf E. */
export const figureOfMerit = ({ E, R, G, theta }) => E / ((R + G) * theta);

/** Radial-field moving-coil galvanometer: φ/I = NAB/c and φ/V = NAB/(cG). Area in cm². */
export function coilSensitivity({ N, areaCm2, B, c, G }) {
  const perAmp = (N * areaCm2 * 1e-4 * B) / c;
  return { perAmp, perVolt: perAmp / G };
}
