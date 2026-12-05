import { fail, parseList } from '../core/kit.js';
import { fnum } from './math-num.js';
import { compile } from './math-expr.js';

// ---- Vectors ----
export const dot = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);
export const cross = ([a1, a2, a3], [b1, b2, b3]) => [a2 * b3 - a3 * b2, a3 * b1 - a1 * b3, a1 * b2 - a2 * b1];
export const add = (a, b) => a.map((x, i) => x + b[i]);
export const sub = (a, b) => a.map((x, i) => x - b[i]);
export const scale = (a, k) => a.map((x) => x * k);
export const norm = (a) => Math.hypot(...a);
export const triple = (a, b, c) => dot(a, cross(b, c));
const maxAbs = (a) => Math.max(0, ...a.map(Math.abs));

/** Parse "x, y[, z]" into a vector with one of the allowed sizes; 2D vectors are padded to 3D when pad3. */
export function parseVec(text, label, { dims = [3], pad3 = false } = {}) {
  const v = parseList(text, { label });
  if (!dims.includes(v.length)) fail(`${label}: enter ${dims.join(' or ')} numbers separated by commas`);
  if (maxAbs(v) > 1e12) fail(`${label}: values must be at most 10¹² in size`);
  return pad3 && v.length === 2 ? [...v, 0] : v;
}

/** Sets entries that are tiny compared with the largest one to exactly 0. */
export const snap = (a, rel = 1e-12) => {
  const m = Math.max(1, maxAbs(a));
  return a.map((x) => (Math.abs(x) <= rel * m ? 0 : x));
};

/** "(1, −2, 3)" with clean zeros. */
export const pt = (a) => `(${snap(a).map((x) => fnum(x)).join(', ')})`;

/** "3x + 4y − 12" from coefficients·vars + k. */
export function exprStr(co, vars, k = 0) {
  const [c, ...cs] = snap([k, ...co]);
  let s = '';
  const put = (a, t) => { s += s ? `${a < 0 ? ' − ' : ' + '}${t}` : `${a < 0 ? '−' : ''}${t}`; };
  cs.forEach((a, i) => { if (a) put(a, `${Math.abs(a) === 1 ? '' : fnum(Math.abs(a))}${vars[i]}`); });
  if (c) put(c, fnum(Math.abs(c)));
  return s || '0';
}

/** "3x + 4y − 12 = 0" from coefficients·vars + c = 0 (or "3x + 4y = 12" when rhs). */
export const linStr = (co, vars, c = 0, rhs = false) => (rhs ? `${exprStr(co, vars)} = ${fnum(snap([c, ...co])[0] * -1 || 0)}` : `${exprStr(co, vars, c)} = 0`);

/** "8 : 11" in lowest whole numbers when possible, else "1 : k". */
export function ratioStr(p, q) {
  const r = niceCoeffs([p, q]);
  return r.every((x) => Number.isInteger(x) && Math.abs(x) < 1e6) ? `${r[0]} : ${r[1]}` : `1 : ${fnum(q / p)}`;
}

/** Symmetric (Cartesian) form of the line through P with direction d. */
export function symStr(P, d) {
  const p = snap(P);
  const parts = [];
  const fixed = [];
  ['x', 'y', 'z'].forEach((v, i) => {
    if (d[i] === 0) fixed.push(`${v} = ${fnum(p[i])}`);
    else parts.push(d[i] === 1 ? shiftStr(v, p[i]).replace(/^\((.*)\)$/, '$1') : `${shiftStr(v, p[i])}/${d[i] < 0 ? `(${fnum(d[i])})` : fnum(d[i])}`);
  });
  return [parts.join(' = '), ...fixed].filter(Boolean).join(', ');
}

/** "(x − 2)" / "(y + 3)" / "x" for a shifted variable. */
export const shiftStr = (v, h) => (Math.abs(h) < 1e-15 ? v : `(${v} ${h > 0 ? '−' : '+'} ${fnum(Math.abs(h))})`);

const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return Math.abs(a); };

/** Scales coefficients to the smallest whole numbers when possible (first non-zero made positive). */
export function niceCoeffs(arr) {
  const a = snap(arr);
  const nz = a.filter((x) => x !== 0);
  if (!nz.length) return a;
  const sign = Math.sign(nz[0]);
  const g = Math.min(...nz.map(Math.abs));
  const base = a.map((x) => (x / g) * sign);
  for (let k = 1; k <= 1000; k++) {
    const s = base.map((x) => x * k);
    if (s.every((x) => Math.abs(x) < 1e9 && Math.abs(x - Math.round(x)) < 1e-9 * Math.max(1, Math.abs(x)))) {
      const r = s.map(Math.round);
      const d = r.reduce(gcd) || 1;
      return r.map((x) => x / d || 0);
    }
  }
  return a.map((x) => x * sign);
}

// ---- Equation parsing ----
/** Students write "2xy"; make adjacent variable letters an explicit product. */
const splitVars = (s) => s.replace(/(^|[^A-Za-z_])([xyz]{2,3})(?![A-Za-z_(])/g, (_, before, run) => before + run.split('').join('*'));

function equationFn(text, vars, example) {
  const parts = String(text).split('=');
  if (parts.length > 2) fail('Use at most one = sign');
  if (!parts[0].trim() || (parts.length === 2 && !parts[1].trim())) fail(`Enter an equation such as ${example}`);
  const [L, R] = parts.map((p) => compile(splitVars(p.trim()), { vars }));
  return (pt_) => {
    const s = Object.fromEntries(vars.map((v, i) => [v, pt_[i]]));
    return L(s) - (R ? R(s) : 0);
  };
}

const CHECK = [[2, 3, -1], [-5, 7, 4], [0.5, -4, 2.5]];

/** Linear equation in vars → { n, c } with n·X + c = 0. */
export function parseLinear(text, vars = ['x', 'y'], what = 'straight-line') {
  const ex = vars.length === 2 ? '3x − 4y + 5 = 0' : '2x − y + 3z = 5';
  const g = equationFn(text, vars, ex);
  const zero = vars.map(() => 0);
  const c = g(zero);
  const n = vars.map((_, i) => g(zero.map((_z, j) => (j === i ? 1 : 0))) - c);
  const sc = Math.max(1, maxAbs([...n, c]));
  const ok = [...n, c].every(Number.isFinite) && CHECK.every((p) => Math.abs(g(p) - (dot(n, p) + c)) <= 1e-8 * sc);
  if (!ok) fail(`That is not a ${what} equation in ${vars.join(', ')} (example: ${ex})`);
  const sn = snap([...n, c], 1e-13);
  if (sn.slice(0, -1).every((x) => x === 0)) fail(`The equation has no ${vars.join(' or ')} term`);
  if (maxAbs(sn) > 1e12) fail('Coefficients must be at most 10¹² in size');
  return { n: sn.slice(0, -1), c: sn[sn.length - 1] };
}

/** Second-degree equation in x, y → coefficients of Ax² + Bxy + Cy² + Dx + Ey + F = 0. */
export function parseConic(text) {
  const g = equationFn(text, ['x', 'y'], 'x² + y² − 4x + 6y − 12 = 0');
  const F = g([0, 0]);
  const [px, mx, py, my] = [g([1, 0]), g([-1, 0]), g([0, 1]), g([0, -1])];
  const A = (px + mx) / 2 - F;
  const D = (px - mx) / 2;
  const C = (py + my) / 2 - F;
  const E = (py - my) / 2;
  const B = g([1, 1]) - A - C - D - E - F;
  const q = [A, B, C, D, E, F];
  const sc = Math.max(1, maxAbs(q));
  const val = ([x, y]) => A * x * x + B * x * y + C * y * y + D * x + E * y + F;
  const ok = q.every(Number.isFinite) && CHECK.every((p) => Math.abs(g(p) - val(p)) <= 1e-8 * sc * 50);
  if (!ok) fail('Enter a polynomial equation of degree 2 in x and y, e.g. 4x² + 9y² − 16x + 18y − 11 = 0');
  if (maxAbs(q) > 1e12) fail('Coefficients must be at most 10¹² in size');
  const [a, b, c, d, e, f] = snap(q, 1e-13);
  return { A: a, B: b, C: c, D: d, E: e, F: f };
}

/** Classifies Ax² + Bxy + Cy² + Dx + Ey + F = 0 using B² − 4AC and the 3×3 determinant Δ. */
export function classifyConic({ A, B, C, D, E, F }) {
  const sc = Math.max(maxAbs([A, B, C, D, E, F]), 1e-300);
  if (Math.max(Math.abs(A), Math.abs(B), Math.abs(C)) <= 1e-12 * sc) fail('This is not a second-degree equation (no x², xy or y² term)');
  const [a, b, c, d, e, f] = [A, B, C, D, E, F].map((x) => x / sc);
  const disc = b * b - 4 * a * c;
  const delta = a * (c * f - (e * e) / 4) - (b / 2) * ((b / 2) * f - (e * d) / 4) + (d / 2) * ((b * e) / 4 - (c * d) / 2);
  const tol = 1e-10;
  const z = (x) => Math.abs(x) <= tol;
  let type;
  if (z(disc)) {
    if (!z(delta)) type = 'Parabola';
    else {
      // Degenerate parabola: the rotation invariant (D² + E²)/4 − (A + C)F separates two/one/no parallel lines.
      const k = (d * d + e * e) / 4 - (a + c) * f;
      type = z(k) ? 'Degenerate: one (repeated) straight line' : k > 0 ? 'Degenerate: two parallel lines' : 'Degenerate: no real points (imaginary parallel lines)';
    }
  } else if (disc < 0) {
    if (z(delta)) type = 'Degenerate: a single point';
    else if ((a + c) * delta > 0) type = 'Imaginary ellipse (no real points)';
    else type = z(b) && z(a - c) ? 'Circle' : 'Ellipse';
  } else type = z(delta) ? 'Degenerate: two intersecting lines' : z(a + c) ? 'Rectangular hyperbola' : 'Hyperbola';
  const det = 4 * A * C - B * B;
  const centre = z(disc) ? null : [(B * E - 2 * C * D) / det, (B * D - 2 * A * E) / det];
  const rotation = B === 0 ? 0 : A === C ? 45 : (Math.atan(B / (A - C)) / 2) * (180 / Math.PI);
  return { type, disc: B * B - 4 * A * C, delta: delta * sc ** 3, centre, rotation };
}

// ---- Triangles and 2D ----
export function triangleCentres(A, B, C) {
  const a = norm(sub(B, C));
  const b = norm(sub(C, A));
  const c = norm(sub(A, B));
  const D = 2 * (A[0] * (B[1] - C[1]) + B[0] * (C[1] - A[1]) + C[0] * (A[1] - B[1]));
  const s = Math.max(a, b, c);
  if (!(Math.abs(D) > 1e-12 * s * s)) fail('The three points are collinear, so they do not form a triangle');
  const q = (P) => P[0] * P[0] + P[1] * P[1];
  const O = [(q(A) * (B[1] - C[1]) + q(B) * (C[1] - A[1]) + q(C) * (A[1] - B[1])) / D, (q(A) * (C[0] - B[0]) + q(B) * (A[0] - C[0]) + q(C) * (B[0] - A[0])) / D];
  const G = [(A[0] + B[0] + C[0]) / 3, (A[1] + B[1] + C[1]) / 3];
  const p = a + b + c;
  const I = [(a * A[0] + b * B[0] + c * C[0]) / p, (a * A[1] + b * B[1] + c * C[1]) / p];
  const H = [A[0] + B[0] + C[0] - 2 * O[0], A[1] + B[1] + C[1] - 2 * O[1]];
  const area = Math.abs(D) / 4;
  return { a, b, c, G, I, O, H, area, r: area / (p / 2), R: (a * b * c) / (4 * area) };
}

/** Foot of the perpendicular and image of P in the line n·X + c = 0 (any dimension, also planes). */
export function footImage(P, n, c) {
  const t = -(dot(n, P) + c) / dot(n, n);
  return { foot: add(P, scale(n, t)), image: add(P, scale(n, 2 * t)), dist: Math.abs(dot(n, P) + c) / norm(n), signed: dot(n, P) + c };
}

/** Point dividing AB in m:n internally (or externally). */
export function sectionPoint(A, B, m, n, external = false) {
  const k = external ? -n : n;
  return A.map((a, i) => (m * B[i] + k * a) / (m + k));
}

// ---- 3D ----
/** Shortest distance and closest points between lines a1 + s·b1 and a2 + t·b2. */
export function skewLines(a1, b1, a2, b2) {
  const n = cross(b1, b2);
  const w = sub(a2, a1);
  const nn = norm(n);
  if (nn <= 1e-12 * norm(b1) * norm(b2)) return { parallel: true, d: norm(cross(b1, w)) / norm(b1) };
  const [b11, b22, b12, w1, w2] = [dot(b1, b1), dot(b2, b2), dot(b1, b2), dot(w, b1), dot(w, b2)];
  const den = b11 * b22 - b12 * b12;
  const s = (w1 * b22 - w2 * b12) / den;
  const t = (w1 * b12 - w2 * b11) / den;
  return { parallel: false, d: Math.abs(dot(w, n)) / nn, n, P1: add(a1, scale(b1, s)), P2: add(a2, scale(b2, t)), s, t };
}

/** Line of intersection of n1·X + c1 = 0 and n2·X + c2 = 0 → { point, dir } or null if parallel. */
export function planesLine(n1, c1, n2, c2) {
  const dir = cross(n1, n2);
  if (norm(dir) <= 1e-12 * norm(n1) * norm(n2)) return null;
  const k = dir.map(Math.abs).indexOf(maxAbs(dir));
  const [i, j] = [0, 1, 2].filter((x) => x !== k);
  const det = n1[i] * n2[j] - n1[j] * n2[i];
  const point = [0, 0, 0];
  point[i] = (-c1 * n2[j] + c2 * n1[j]) / det;
  point[j] = (-n1[i] * c2 + n2[i] * c1) / det;
  return { point, dir };
}
