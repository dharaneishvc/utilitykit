// Exact and numeric helpers for the math tools: BigInt fractions, primes,
// complex numbers, polynomial roots and matrices. Pure: no DOM access.

import { fail } from '../core/kit.js';

// ---- Number formatting inside strings ----

/** Compact number for use inside text: 10 significant digits, no float noise. */
export function fnum(x, sig = 10) {
  if (typeof x === 'bigint') return String(x);
  if (Number.isNaN(x)) return 'undefined';
  if (!Number.isFinite(x)) return x > 0 ? '∞' : '−∞';
  let r = Number(x.toPrecision(sig));
  if (Object.is(r, -0) || Math.abs(r) < 1e-300) r = 0;
  const a = Math.abs(r);
  if (a !== 0 && (a >= 1e15 || a < 1e-6)) return r.toExponential(Math.min(sig - 1, 8)).replace(/\.?0+e/, 'e');
  return String(r);
}

// ---- BigInt helpers ----

export const babs = (a) => (a < 0n ? -a : a);
export function bgcd(a, b) {
  a = babs(a); b = babs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}
export const blcm = (a, b) => (a === 0n || b === 0n ? 0n : babs(a / bgcd(a, b) * b));
export function modPow(b, e, m) {
  let r = 1n;
  b %= m;
  if (b < 0n) b += m;
  while (e > 0n) {
    if (e & 1n) r = (r * b) % m;
    b = (b * b) % m;
    e >>= 1n;
  }
  return m === 1n ? 0n : r;
}
/** BigInt factorial (or double factorial with step 2). */
export function bigFact(n, step = 1) {
  let r = 1n;
  for (let i = BigInt(n); i > 1n; i -= BigInt(step)) r *= i;
  return r;
}
/** Scientific approximation "1.234 × 10^56" of a big integer. */
export function bigSci(n, digits = 6) {
  const s = babs(n).toString();
  if (s.length <= 15) return String(n);
  return `${n < 0n ? '−' : ''}${s[0]}.${s.slice(1, digits)} × 10^${s.length - 1}`;
}

// ---- Fractions (exact, BigInt) ----

const DEC_RE = /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i;

export class Frac {
  constructor(n, d = 1n) {
    n = BigInt(n); d = BigInt(d);
    if (d === 0n) fail('Division by zero');
    if (d < 0n) { n = -n; d = -d; }
    const g = bgcd(n, d) || 1n;
    this.n = n / g;
    this.d = d / g;
  }

  /** Parse "3/4", "-1 1/2", "0.125", "2.5e3", "7". */
  static parse(s, label = 'Value') {
    const str = String(s ?? '').trim().replace(/[−–]/g, '-');
    if (str.length > 60) fail(`${label}: number is too long`);
    let m = /^([+-]?)(\d+)\s+(\d+)\s*\/\s*(\d+)$/.exec(str);
    if (m) {
      const f = new Frac(BigInt(m[2]) * BigInt(m[4]) + BigInt(m[3]), BigInt(m[4]));
      return m[1] === '-' ? f.neg() : f;
    }
    m = /^(.+?)\s*\/\s*(.+)$/.exec(str);
    if (m) {
      const den = Frac.parse(m[2], label);
      if (den.isZero()) fail(`${label}: denominator cannot be zero`);
      return Frac.parse(m[1], label).div(den);
    }
    m = DEC_RE.exec(str);
    if (!m || !(m[2] || m[3])) fail(`${label}: "${str.slice(0, 20)}" is not a number or fraction`);
    const frac = m[3] || '';
    let n = BigInt((m[2] || '0') + frac);
    let d = 10n ** BigInt(frac.length);
    const e = Number(m[4] || 0);
    if (Math.abs(e) > 50) fail(`${label}: exponent is too large`);
    if (e > 0) n *= 10n ** BigInt(e); else d *= 10n ** BigInt(-e);
    return new Frac(m[1] === '-' ? -n : n, d);
  }

  /** Exact fraction from a finite JS number (via its shortest decimal string). */
  static from(x) {
    if (x instanceof Frac) return x;
    if (typeof x === 'bigint') return new Frac(x);
    if (!Number.isFinite(x)) fail('Value must be finite');
    return Frac.parse(String(x));
  }

  add(o) { return new Frac(this.n * o.d + o.n * this.d, this.d * o.d); }
  sub(o) { return new Frac(this.n * o.d - o.n * this.d, this.d * o.d); }
  mul(o) { return new Frac(this.n * o.n, this.d * o.d); }
  div(o) { if (o.n === 0n) fail('Division by zero'); return new Frac(this.n * o.d, this.d * o.n); }
  neg() { return new Frac(-this.n, this.d); }
  isZero() { return this.n === 0n; }
  isInt() { return this.d === 1n; }
  cmp(o) { const x = this.n * o.d - o.n * this.d; return x > 0n ? 1 : x < 0n ? -1 : 0; }
  toNumber() {
    const a = Number(this.n);
    const b = Number(this.d);
    if (Number.isFinite(a) && Number.isFinite(b)) return a / b;
    const shift = 17 - (babs(this.n).toString().length - this.d.toString().length);
    const q = shift >= 0 ? (this.n * 10n ** BigInt(shift)) / this.d : this.n / (this.d * 10n ** BigInt(-shift));
    return Number(q) * 10 ** -shift;
  }
  toString() { return this.d === 1n ? String(this.n) : `${this.n}/${this.d}`; }
  /** "2 3/4" style mixed number. */
  toMixed() {
    if (this.d === 1n || babs(this.n) < this.d) return this.toString();
    const w = babs(this.n) / this.d;
    const r = babs(this.n) % this.d;
    return `${this.n < 0n ? '-' : ''}${w} ${r}/${this.d}`;
  }
}
export const F0 = new Frac(0n);
export const F1 = new Frac(1n);

// ---- Primes and factorisation (exact up to Number.MAX_SAFE_INTEGER and beyond) ----

const SMALL_PRIMES = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n];

/** Deterministic Miller–Rabin (these 12 bases are exact for n < 3.3 × 10²⁴). */
export function isPrime(n) {
  n = BigInt(n);
  if (n < 2n) return false;
  for (const p of SMALL_PRIMES) if (n % p === 0n) return n === p;
  let d = n - 1n;
  let s = 0;
  while (!(d & 1n)) { d >>= 1n; s++; }
  outer: for (const a of SMALL_PRIMES) {
    let x = modPow(a, d, n);
    if (x === 1n || x === n - 1n) continue;
    for (let r = 1; r < s; r++) {
      x = (x * x) % n;
      if (x === n - 1n) continue outer;
    }
    return false;
  }
  return true;
}

// Pollard–Brent rho: a non-trivial factor of composite n (BigInt).
function rho(n) {
  for (let c = 1n; ; c++) {
    const f = (v) => (v * v + c) % n;
    let y = 2n;
    let x = y;
    let ys = y;
    let g = 1n;
    let q = 1n;
    for (let r = 1; g === 1n; r *= 2) {
      x = y;
      for (let i = 0; i < r; i++) y = f(y);
      for (let k = 0; k < r && g === 1n; k += 64) {
        ys = y;
        for (let i = 0; i < Math.min(64, r - k); i++) { y = f(y); q = (q * babs(x - y)) % n; }
        g = bgcd(q, n);
      }
    }
    if (g === n) {
      do { ys = f(ys); g = bgcd(babs(x - ys), n); } while (g === 1n);
    }
    if (g !== n) return g;
  }
}

/** Prime factorisation of a positive safe integer → [[prime, exponent], …] ascending. */
export function factorize(n) {
  const out = new Map();
  const add = (p, e = 1) => out.set(p, (out.get(p) || 0) + e);
  let m = n;
  for (const p of [2, 3, 5]) while (m % p === 0) { add(p); m /= p; }
  for (let p = 7, i = 0; p * p <= m && p < 100000; p += [4, 2, 4, 2, 4, 6, 2, 6][i++ % 8]) {
    while (m % p === 0) { add(p); m /= p; }
  }
  const split = (b) => {
    if (b === 1n) return;
    if (isPrime(b)) { add(Number(b)); return; }
    const d = rho(b);
    split(d);
    split(b / d);
  };
  if (m > 1) split(BigInt(m));
  return [...out].sort((a, b) => a[0] - b[0]);
}

/** All divisors of a positive safe integer, ascending. */
export function divisors(n) {
  let ds = [1];
  for (const [p, e] of factorize(n)) {
    const next = [];
    for (const d of ds) for (let k = 0, v = d; k <= e; k++, v *= p) next.push(v);
    ds = next;
  }
  return ds.sort((a, b) => a - b);
}

const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '-': '⁻' };
export const sup = (n) => String(n).replace(/./g, (c) => SUP[c] ?? c);
export const factorString = (fs) => fs.map(([p, e]) => (e > 1 ? `${p}${sup(e)}` : String(p))).join(' × ');

// ---- Complex numbers ----

export const C = (re, im = 0) => ({ re, im });
export const cadd = (a, b) => C(a.re + b.re, a.im + b.im);
export const csub = (a, b) => C(a.re - b.re, a.im - b.im);
export const cmul = (a, b) => C(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
export function cdiv(a, b) {
  const d = b.re * b.re + b.im * b.im;
  return C((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d);
}
export const cabs = (a) => Math.hypot(a.re, a.im);
export const carg = (a) => Math.atan2(a.im, a.re);
export function csqrt(a) {
  const r = cabs(a);
  const re = Math.sqrt((r + a.re) / 2);
  const im = Math.sqrt(Math.max(0, (r - a.re) / 2));
  return C(re, a.im < 0 ? -im : im);
}
export const cexp = (a) => C(Math.exp(a.re) * Math.cos(a.im), Math.exp(a.re) * Math.sin(a.im));
export const clog = (a) => C(Math.log(cabs(a)), carg(a));
export function cpow(a, b) {
  if (a.re === 0 && a.im === 0) return b.re > 0 && b.im === 0 ? C(0) : C(NaN, NaN);
  if (b.im === 0 && Number.isInteger(b.re) && Math.abs(b.re) <= 64) {
    let r = C(1);
    for (let i = 0; i < Math.abs(b.re); i++) r = cmul(r, a);
    return b.re < 0 ? cdiv(C(1), r) : r;
  }
  return cexp(cmul(b, clog(a)));
}
export const cpolar = (r, t) => C(r * Math.cos(t), r * Math.sin(t));

/** "3 + 4i", "−2i", "5" with float noise removed. */
export function cx(z, sig = 10) {
  const scale = Math.max(1e-300, Math.abs(z.re), Math.abs(z.im));
  const re = Math.abs(z.re) < 1e-12 * scale ? 0 : z.re;
  const im = Math.abs(z.im) < 1e-12 * scale ? 0 : z.im;
  if (Number.isNaN(re) || Number.isNaN(im)) return 'undefined';
  if (im === 0) return fnum(re, sig);
  const ims = Math.abs(im) === 1 ? '' : fnum(Math.abs(im), sig);
  if (re === 0) return `${im < 0 ? '−' : ''}${ims}i`;
  return `${fnum(re, sig)} ${im < 0 ? '−' : '+'} ${ims}i`;
}

/** Parse "3+4i", "-2i", "i", "5", "2.5 - 1.5j". */
export function parseComplex(s, label = 'Complex number') {
  const str = String(s ?? '').replace(/\s+/g, '').replace(/[−–]/g, '-').replace(/j/gi, 'i').toLowerCase();
  const num = '(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:e[+-]?\\d+)?';
  const m = new RegExp(`^([+-]?${num})?(?:([+-])(${num})?\\*?i|i)?$`).exec(str);
  const m2 = new RegExp(`^([+-]?)(${num})?\\*?i$`).exec(str);
  if (str && m2) return C(0, (m2[1] === '-' ? -1 : 1) * (m2[2] ? Number(m2[2]) : 1));
  if (!str || !m || (!m[1] && !m[2])) fail(`${label}: enter a value like 3+4i, -2i or 5`);
  const re = m[1] ? Number(m[1]) : 0;
  const im = m[2] ? (m[2] === '-' ? -1 : 1) * (m[3] ? Number(m[3]) : 1) : 0;
  return C(re, im);
}

// ---- Polynomial roots ----

/** Evaluate polynomial (coefficients high → low) at complex z. */
export function cpolyEval(cs, z) {
  let r = C(0);
  for (const c of cs) r = cadd(cmul(r, z), C(c));
  return r;
}
const derivHigh = (cs) => cs.slice(0, -1).map((c, i) => c * (cs.length - 1 - i));

// Newton polishing that only accepts improving steps.
function polish(cs, z) {
  const d = derivHigh(cs);
  for (let i = 0; i < 8; i++) {
    const f = cpolyEval(cs, z);
    const fd = cpolyEval(d, z);
    if (cabs(f) === 0 || cabs(fd) === 0) break;
    const nz = csub(z, cdiv(f, fd));
    if (!(cabs(cpolyEval(cs, nz)) < cabs(f))) break;
    z = nz;
  }
  const s = Math.max(1, cabs(z));
  if (Math.abs(z.im) < 1e-9 * s) z = C(z.re, 0);
  if (Math.abs(z.re) < 1e-12 * s) z = C(0, z.im);
  return z;
}

function cubicMonic(b, c, d) {
  const p = c - (b * b) / 3;
  const q = (2 * b * b * b) / 27 - (b * c) / 3 + d;
  const sh = -b / 3;
  const D = (q * q) / 4 + (p * p * p) / 27;
  const tol = 1e-12 * ((q * q) / 4 + Math.abs(p * p * p) / 27) + 1e-300;
  if (Math.abs(p) < 1e-12 * (1 + b * b) && Math.abs(q) < 1e-12 * (1 + Math.abs(b) ** 3)) return [C(sh), C(sh), C(sh)];
  if (Math.abs(D) <= tol) return [C(sh + (3 * q) / p), C(sh - (3 * q) / (2 * p)), C(sh - (3 * q) / (2 * p))];
  if (D > 0) {
    const u = Math.cbrt(-q / 2 + Math.sqrt(D));
    const v = Math.cbrt(-q / 2 - Math.sqrt(D));
    const im = (Math.sqrt(3) / 2) * (u - v);
    return [C(sh + u + v), C(sh - (u + v) / 2, im), C(sh - (u + v) / 2, -im)];
  }
  const m = 2 * Math.sqrt(-p / 3);
  const th = Math.acos(Math.max(-1, Math.min(1, ((3 * q) / (2 * p)) * Math.sqrt(-3 / p)))) / 3;
  return [0, 1, 2].map((k) => C(sh + m * Math.cos(th - (2 * Math.PI * k) / 3)));
}

function quarticMonic(b, c, d, e) {
  const p = c - (3 * b * b) / 8;
  const q = (b * b * b) / 8 - (b * c) / 2 + d;
  const r = (-3 * b ** 4) / 256 + (b * b * c) / 16 - (b * d) / 4 + e;
  const sh = -b / 4;
  let ys;
  if (Math.abs(q) < 1e-14 * (1 + Math.abs(p) ** 1.5 + Math.abs(r) ** 0.75)) {
    ys = quadC(C(1), C(p), C(r)).flatMap((z) => { const s = csqrt(z); return [s, C(-s.re, -s.im)]; });
  } else {
    const m = Math.max(...cubicMonic(p, (p * p) / 4 - r, (-q * q) / 8).filter((z) => z.im === 0).map((z) => z.re));
    const s = Math.sqrt(2 * m);
    ys = [];
    for (const s1 of [1, -1]) {
      const w = csqrt(C(-(2 * p + 2 * m + (s1 * Math.SQRT2 * q) / Math.sqrt(m))));
      for (const s2 of [1, -1]) ys.push(C((s1 * s + s2 * w.re) / 2, (s2 * w.im) / 2));
    }
  }
  return ys.map((y) => C(y.re + sh, y.im));
}

function quadC(a, b, c) {
  const disc = csqrt(csub(cmul(b, b), cmul(C(4), cmul(a, c))));
  // Numerically stable form avoids cancellation.
  const sgn = b.re * disc.re + b.im * disc.im >= 0 ? 1 : -1;
  const qq = cmul(C(-0.5), cadd(b, C(sgn * disc.re, sgn * disc.im)));
  if (cabs(qq) === 0) return [C(0), C(0)];
  return [cdiv(qq, a), cdiv(c, qq)];
}

/** All complex roots of a polynomial (coefficients high → low), degree ≤ 4. */
export function polyRoots(cs) {
  cs = [...cs];
  while (cs.length && cs[0] === 0) cs.shift();
  const n = cs.length - 1;
  if (n < 1) return [];
  if (n > 4) fail('Only polynomials up to degree 4 are supported');
  const [b, c, d, e] = cs.slice(1).map((x) => x / cs[0]);
  let roots;
  if (n === 1) roots = [C(-b)];
  else if (n === 2) roots = quadC(C(1), C(b), C(c));
  else if (n === 3) roots = cubicMonic(b, c, d);
  else roots = quarticMonic(b, c, d, e);
  const mon = [1, ...cs.slice(1).map((x) => x / cs[0])];
  return roots.map((z) => polish(mon, z)).sort((x, y) => (y.im === 0) - (x.im === 0) || x.re - y.re || y.im - x.im);
}

/** Polynomial (low → high coefficients) as "3x² − 2x + 1". */
export function polyString(lo, v = 'x') {
  const terms = [];
  for (let k = lo.length - 1; k >= 0; k--) {
    const c = lo[k];
    if (!c || Math.abs(c) < 1e-14 * Math.max(...lo.map(Math.abs))) continue;
    const a = Math.abs(c);
    const coef = a === 1 && k > 0 ? '' : fnum(a);
    const pow = k === 0 ? '' : k === 1 ? v : `${v}${sup(k)}`;
    terms.push([c < 0 ? '−' : '+', coef + pow]);
  }
  if (!terms.length) return '0';
  return terms.map(([s, t], i) => (i === 0 ? (s === '−' ? '−' : '') + t : ` ${s} ${t}`)).join('');
}

// ---- Matrices ----

/** Parse "1 2; 3 4" or newline-separated rows into a matrix of Frac. */
export function parseMatrix(text, label = 'Matrix', maxSize = 10) {
  const rows = String(text ?? '').split(/[;\n]+/).map((r) => r.trim()).filter(Boolean);
  if (!rows.length) fail(`${label}: enter rows like "1 2; 3 4"`);
  if (rows.length > maxSize) fail(`${label}: at most ${maxSize} rows`);
  const M = rows.map((r, i) => {
    const cells = r.split(/[\s,]+/).filter(Boolean);
    if (cells.length > maxSize) fail(`${label}: at most ${maxSize} columns`);
    return cells.map((c) => Frac.parse(c, `${label} row ${i + 1}`));
  });
  if (M.some((r) => r.length !== M[0].length)) fail(`${label}: every row needs the same number of entries`);
  return M;
}

export const matSize = (M) => `${M.length}×${M[0].length}`;
export const matStr = (M) => M.map((r) => r.map(String).join(' ')).join('; ');
export const matTable = (M, caption) => ({ head: M[0].map((_, j) => `C${j + 1}`), rows: M.map((r) => r.map(String)), caption });
export const transpose = (M) => M[0].map((_, j) => M.map((r) => r[j]));
export const identity = (n) => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? F1 : F0)));
export function matMul(A, B) {
  if (A[0].length !== B.length) fail(`Cannot multiply ${matSize(A)} by ${matSize(B)}: columns of A must equal rows of B`);
  return A.map((r) => B[0].map((_, j) => r.reduce((s, x, k) => s.add(x.mul(B[k][j])), F0)));
}

/** Exact reduced row echelon form → { R, pivots, det (for square input), swaps }. */
export function rref(M) {
  const R = M.map((r) => [...r]);
  const rows = R.length;
  const cols = R[0].length;
  const pivots = [];
  let det = F1;
  let r = 0;
  for (let c = 0; c < cols && r < rows; c++) {
    let p = r;
    while (p < rows && R[p][c].isZero()) p++;
    if (p === rows) { det = F0; continue; }
    if (p !== r) { [R[p], R[r]] = [R[r], R[p]]; det = det.neg(); }
    const pv = R[r][c];
    det = det.mul(pv);
    R[r] = R[r].map((x) => x.div(pv));
    for (let i = 0; i < rows; i++) {
      if (i !== r && !R[i][c].isZero()) {
        const f = R[i][c];
        R[i] = R[i].map((x, j) => x.sub(f.mul(R[r][j])));
      }
    }
    pivots.push(c);
    r++;
  }
  return { R, pivots, rank: pivots.length, det: pivots.length === rows ? det : F0 };
}

export function inverse(M) {
  const n = M.length;
  if (n !== M[0].length) fail(`Matrix must be square (got ${matSize(M)})`);
  const I = identity(n);
  const { R, pivots } = rref(M.map((r, i) => [...r, ...I[i]]));
  if (pivots.length < n || pivots[n - 1] !== n - 1) fail('Matrix is singular (determinant is 0), so it has no inverse');
  return R.map((r) => r.slice(n));
}

/** Characteristic polynomial coefficients (high → low) via Faddeev–LeVerrier. */
export function charPoly(A) {
  const n = A.length;
  const mul = (X, Y) => X.map((r) => Y[0].map((_, j) => r.reduce((s, x, k) => s + x * Y[k][j], 0)));
  let Mk = A.map((r) => r.map(() => 0));
  const c = [1];
  for (let k = 1; k <= n; k++) {
    const AM = mul(A, Mk);
    Mk = AM.map((r, i) => r.map((x, j) => x + (i === j ? c[k - 1] : 0)));
    const AMk = mul(A, Mk);
    c.push(-AMk.reduce((s, r, i) => s + r[i], 0) / k);
  }
  return c;
}
