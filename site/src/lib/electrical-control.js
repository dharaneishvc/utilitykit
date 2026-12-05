// Control-system helpers: polynomial parsing, Routh–Hurwitz table, second-order step response, Bessel functions.
import { fail } from '../core/kit.js';

/** Polynomial product (coefficients highest power first). */
export function polyMul(a, b) {
  const out = new Array(a.length + b.length - 1).fill(0);
  a.forEach((x, i) => b.forEach((y, j) => { out[i + j] += x * y; }));
  return out;
}

/** Sum of two polynomials (highest power first). */
export function polyAdd(a, b) {
  const n = Math.max(a.length, b.length);
  const pa = [...new Array(n - a.length).fill(0), ...a];
  const pb = [...new Array(n - b.length).fill(0), ...b];
  return pa.map((x, i) => x + pb[i]);
}

/**
 * Parse polynomial coefficients, highest power first: "1 7 12", "1, 7, 12",
 * or factored products such as "120 (1 2)" or "(1 3)(1 4)".
 */
export function parsePoly(text, label = 'Polynomial', maxDeg = 10) {
  const s = String(text).trim();
  if (!s) fail(`${label}: enter coefficients, highest power first (e.g. 1 7 12)`);
  if (s.length > 500) fail(`${label} is too long`);
  const nums = (t) => {
    const parts = t.split(/[\s,]+/).filter(Boolean);
    const xs = parts.map(Number);
    if (!parts.length || xs.some((x) => !Number.isFinite(x))) fail(`${label}: use numbers separated by spaces or commas, e.g. 1 7 12 or (1 3)(1 4)`);
    return xs;
  };
  let p = [1];
  let groups = 0;
  const rest = s.replace(/\(([^()]*)\)/g, (_, g) => { p = polyMul(p, nums(g)); groups++; return ' '; });
  if (/[()]/.test(rest)) fail(`${label}: unbalanced brackets`);
  if (rest.trim()) {
    const k = nums(rest);
    if (groups && k.length !== 1) fail(`${label}: only a single gain may appear outside brackets`);
    p = groups ? p.map((c) => c * k[0]) : k;
  }
  while (p.length > 1 && p[0] === 0) p.shift();
  if (p.every((c) => c === 0)) fail(`${label} cannot be all zeros`);
  if (p.length - 1 > maxDeg) fail(`${label}: degree must be at most ${maxDeg}`);
  return p;
}

/** Polynomial as text in s, e.g. "s^3 + 10s^2 + 31s + 1030". */
export function polyText(p, v = 's') {
  const n = p.length - 1;
  const terms = [];
  p.forEach((c, i) => {
    if (c === 0) return;
    const k = n - i;
    const a = Math.abs(c);
    const coef = a === 1 && k ? '' : String(Number(a.toPrecision(6)));
    const pow = k === 0 ? '' : k === 1 ? v : `${v}^${k}`;
    terms.push(`${c < 0 ? '−' : terms.length ? '+' : ''}${coef}${pow}`);
  });
  return terms.join(' ').replace(/^\+/, '') || '0';
}

/**
 * Routh–Hurwitz array. Zero first-column element → ε method; row of zeros → derivative of the auxiliary polynomial.
 * Returns rows [{ power, vals, eps, aux }], counts of RHP / jω / LHP roots and roots at the origin.
 */
export function routh(coef) {
  const c = [...coef];
  let origin = 0;
  while (c.length > 1 && c[c.length - 1] === 0) { c.pop(); origin++; }
  const n = c.length - 1;
  const scale = Math.max(...c.map(Math.abs));
  const EPS = 1e-7 * scale;
  const width = Math.floor(n / 2) + 1;
  const pad = (v) => [...v, ...new Array(width - v.length).fill(0)];
  const rows = [{ power: n, vals: pad(c.filter((_, i) => i % 2 === 0)) }];
  let auxAt = -1;
  let auxDeg = 0;
  let usedEps = false;
  for (let k = 1; k <= n; k++) {
    let vals;
    if (k === 1) vals = pad(c.filter((_, i) => i % 2 === 1));
    else {
      const a = rows[k - 2].vals;
      const b = rows[k - 1].vals;
      vals = a.map((_, j) => {
        const x = b[0] * (a[j + 1] ?? 0);
        const y = a[0] * (b[j + 1] ?? 0);
        const v = (x - y) / b[0];
        return Math.abs(x - y) <= 1e-9 * Math.max(Math.abs(x), Math.abs(y)) ? 0 : v;
      });
    }
    const row = { power: n - k, vals };
    if (vals.every((x) => x === 0)) {
      const p = n - k + 1;
      row.vals = rows[k - 1].vals.map((x, j) => (x ? x * (p - 2 * j) : 0));
      row.aux = p;
      if (auxAt < 0) { auxAt = k - 1; auxDeg = p; }
    }
    if (row.vals[0] === 0) { row.vals[0] = EPS; row.eps = true; usedEps = true; }
    rows.push(row);
  }
  const changes = (from) => {
    let s = 0;
    for (let i = from + 1; i < rows.length; i++) if (Math.sign(rows[i].vals[0]) !== Math.sign(rows[i - 1].vals[0])) s++;
    return s;
  };
  const rhp = changes(0);
  const jw = auxAt >= 0 ? auxDeg - 2 * changes(auxAt) : 0;
  return { rows, n, origin, rhp, jw, lhp: n - rhp - jw, usedEps, auxDeg };
}

const poles = (z, wn) => {
  const r = Math.sqrt(z * z - 1);
  return [-wn * (z - r), -wn * (z + r)];
};

/** Unit-step response of ωn² / (s² + 2ζωn s + ωn²). */
export function stepResponse(z, wn, t) {
  if (z < 1) {
    const wd = wn * Math.sqrt(1 - z * z);
    return 1 - (Math.exp(-z * wn * t) / Math.sqrt(1 - z * z)) * Math.sin(wd * t + Math.acos(z));
  }
  if (z === 1) return 1 - Math.exp(-wn * t) * (1 + wn * t);
  const [s1, s2] = poles(z, wn);
  return 1 - (s2 * Math.exp(s1 * t) - s1 * Math.exp(s2 * t)) / (s2 - s1);
}

/** Slowest decay rate (rad/s) of the second-order system. */
export function slowestDecay(z, wn) {
  return z < 1 ? z * wn : wn / (z + Math.sqrt(z * z - 1));
}

const bisect = (f, a, b) => {
  let lo = a;
  let hi = b;
  const flo = f(lo) > 0;
  for (let i = 0; i < 80; i++) {
    const m = (lo + hi) / 2;
    if ((f(m) > 0) === flo) lo = m; else hi = m;
  }
  return (lo + hi) / 2;
};

/** First time the step response reaches `level` (0..1), found numerically. */
export function crossTime(z, wn, level, tEnd) {
  const N = 4000;
  const f = (t) => stepResponse(z, wn, t) - level;
  for (let i = 1; i <= N; i++) {
    const t = (tEnd * i) / N;
    if (f(t) >= 0) return bisect(f, (tEnd * (i - 1)) / N, t);
  }
  return NaN;
}

/** Exact settling time into a ±band (fraction) found numerically; NaN for undamped systems. */
export function settlingTime(z, wn, band = 0.02) {
  if (z <= 0) return NaN;
  const tEnd = 15 / slowestDecay(z, wn);
  const N = 6000;
  const f = (t) => Math.abs(stepResponse(z, wn, t) - 1) - band;
  for (let i = N; i > 0; i--) {
    const t = (tEnd * (i - 1)) / N;
    if (f(t) > 0) return bisect(f, t, (tEnd * i) / N);
  }
  return 0;
}

/** Bessel function of the first kind Jₙ(x) via Bessel's integral (trapezoid rule, spectrally accurate). */
export function besselJ(n, x) {
  const N = 200 + 2 * Math.ceil(Math.abs(x) + n);
  let s = 0;
  for (let i = 0; i <= N; i++) {
    const t = (Math.PI * i) / N;
    const w = i === 0 || i === N ? 0.5 : 1;
    s += w * Math.cos(n * t - x * Math.sin(t));
  }
  return s / N;
}
