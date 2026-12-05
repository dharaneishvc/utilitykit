// Transfer-function analysis: poles and zeros, frequency response, stability margins, closed loops and step response. Pure.

import { fail } from '../core/kit.js';
import { C, cadd, csub, cmul, cdiv, cexp, fnum } from './math-num.js';
import { groupRoots, sig } from './engmath-num.js';
import { polyMul, polyAdd, polyText } from './electrical-control.js';

const TWO_PI = 2 * Math.PI;
const DEG = 180 / Math.PI;
const dB = (logMag) => (20 * logMag) / Math.LN10;
const wrapDeg = (x) => x - 360 * Math.floor((x + 180) / 360);

/** Remove numerical dust from the leading end (highest power first). */
export function trimPoly(p) {
  const big = Math.max(...p.map(Math.abs));
  let i = 0;
  while (i < p.length - 1 && Math.abs(p[i]) <= 1e-12 * big) i++;
  return p.slice(i);
}

// ---------- Roots ----------

/** p(z) and p′(z) together (Horner), coefficients highest power first. */
function evalWithDerivative(a, zr, zi) {
  let pr = a[0];
  let pi = 0;
  let dr = 0;
  let di = 0;
  for (let i = 1; i < a.length; i++) {
    const ndr = dr * zr - di * zi + pr;
    di = dr * zi + di * zr + pi;
    dr = ndr;
    const npr = pr * zr - pi * zi + a[i];
    pi = pr * zi + pi * zr;
    pr = npr;
  }
  return [pr, pi, dr, di];
}

/** All roots of a real polynomial with non-zero leading and constant terms (Aberth–Ehrlich iteration). */
function aberth(coef) {
  const n = coef.length - 1;
  const a = coef.map((c) => c / coef[0]);
  if (n === 1) return [{ re: -a[1], im: 0 }];
  const r = Math.abs(a[n]) ** (1 / n); // geometric mean of the root magnitudes
  const z = Array.from({ length: n }, (_, k) => ({ re: r * Math.cos((TWO_PI * k) / n + 0.4), im: r * Math.sin((TWO_PI * k) / n + 0.4) }));
  for (let it = 0; it < 300; it++) {
    let worst = 0;
    for (let k = 0; k < n; k++) {
      const [pr, pi, dr, di] = evalWithDerivative(a, z[k].re, z[k].im);
      if (pr === 0 && pi === 0) continue;
      const dd = dr * dr + di * di;
      const wr = dd ? (pr * dr + pi * di) / dd : 1e-3 * (1 + Math.hypot(z[k].re, z[k].im));
      const wi = dd ? (pi * dr - pr * di) / dd : 0;
      let sr = 0;
      let si = 0;
      for (let j = 0; j < n; j++) {
        if (j === k) continue;
        const xr = z[k].re - z[j].re;
        const xi = z[k].im - z[j].im;
        const xx = xr * xr + xi * xi;
        if (xx) { sr += xr / xx; si -= xi / xx; }
      }
      const qr = 1 - (wr * sr - wi * si);
      const qi = -(wr * si + wi * sr);
      const qq = qr * qr + qi * qi || 1e-300;
      const cr = (wr * qr + wi * qi) / qq;
      const ci = (wi * qr - wr * qi) / qq;
      z[k].re -= cr;
      z[k].im -= ci;
      worst = Math.max(worst, Math.hypot(cr, ci) / Math.max(Math.hypot(z[k].re, z[k].im), 1e-300));
    }
    if (worst < 1e-15) break;
  }
  return z;
}

/** Polynomial derivative, coefficients highest power first. */
const derivative = (p) => p.slice(0, -1).map((c, i) => c * (p.length - 1 - i));

/** A root of multiplicity m is a simple root of the (m − 1)th derivative, so Newton there reaches full precision where Aberth cannot. */
function sharpen(coef, z) {
  let q = coef;
  for (let i = 1; i < z.m; i++) q = derivative(q);
  let { re, im } = z;
  for (let it = 0; it < 30; it++) {
    const [pr, pi, dr, di] = evalWithDerivative(q, re, im);
    const dd = dr * dr + di * di;
    if (!dd) break;
    const sr = (pr * dr + pi * di) / dd;
    const si = (pi * dr - pr * di) / dd;
    re -= sr;
    im -= si;
    if (Math.hypot(sr, si) <= 1e-15 * Math.max(1, Math.hypot(re, im))) break;
  }
  const near = Math.hypot(re - z.re, im - z.im) < 1e-3 * Math.max(1, Math.hypot(z.re, z.im));
  return Number.isFinite(re) && Number.isFinite(im) && near ? { ...z, re, im } : z;
}

/** Distinct roots with multiplicities [{ re, im, m }]; exact zeros of the constant end are roots at the origin. */
export function polyRoots(p) {
  const c = [...p];
  const big = Math.max(...c.map(Math.abs));
  let origin = 0;
  while (c.length > 1 && Math.abs(c[c.length - 1]) <= 1e-12 * big) { c.pop(); origin++; }
  const found = c.length > 1 ? groupRoots(aberth(c), 5e-5).map((z) => (z.m > 1 ? sharpen(c, z) : z)) : [];
  if (found.some((z) => !Number.isFinite(z.re) || !Number.isFinite(z.im))) fail('The roots could not be found reliably: check the coefficients');
  return origin ? [...found, { re: 0, im: 0, m: origin }] : found;
}

const magnitude = (z) => Math.hypot(z.re, z.im);

/** System from numerator and denominator coefficients (highest power first). */
export function makeSystem(num, den) {
  return { num, den, zeros: polyRoots(num), poles: polyRoots(den), gain: num[0] / den[0] };
}

const side = (z) => {
  const tol = 1e-8 * Math.max(1, magnitude(z));
  return z.re > tol ? 1 : z.re < -tol ? -1 : 0;
};

/** 'stable', 'marginal' (simple poles on the imaginary axis) or 'unstable', with the pole counts. */
export function stability(sys) {
  let rhp = 0;
  let axis = 0;
  let repeated = false;
  for (const p of sys.poles) {
    const s = side(p);
    if (s > 0) rhp += p.m;
    else if (s === 0) { axis += p.m; repeated ||= p.m > 1; }
  }
  return { verdict: rhp || repeated ? 'unstable' : axis ? 'marginal' : 'stable', rhp, axis };
}

// ---------- Frequency response ----------

// Angle of a factor (jω − r) as ω grows: continuous for roots in either half-plane.
const factorAngle = (re, im) => {
  const a = Math.atan2(im, re);
  return re < 0 && a < 0 ? a + TWO_PI : a;
};

/** ln|G(jω)| and the unwrapped phase (radians), evaluated factor by factor. */
export function response(sys, w) {
  let logMag = Math.log(Math.abs(sys.gain));
  let phase = sys.gain < 0 ? -Math.PI : 0;
  for (const [roots, sign] of [[sys.zeros, 1], [sys.poles, -1]]) {
    for (const r of roots) {
      const re = -r.re;
      const im = w - r.im;
      logMag += sign * r.m * 0.5 * Math.log(re * re + im * im);
      phase += sign * r.m * factorAngle(re, im);
    }
  }
  return { logMag, phase };
}

const logGrid = (lo, hi, perDecade) => {
  const n = Math.max(2, Math.ceil(Math.log10(hi / lo) * perDecade) + 1);
  return Array.from({ length: n }, (_, i) => lo * (hi / lo) ** (i / (n - 1)));
};

const originCount = (roots) => roots.filter((z) => z.re === 0 && z.im === 0).reduce((s, z) => s + z.m, 0);

/** Poles at the origin minus zeros there. */
export const systemType = (sys) => originCount(sys.poles) - originCount(sys.zeros);

/** Root magnitudes (rad/s) that set the frequency scale, plus where the asymptotes cross 0 dB. */
function scale(sys) {
  const cands = [...sys.zeros, ...sys.poles].map(magnitude).filter((m) => m > 0);
  const rel = sys.den.length - sys.num.length;
  if (rel > 0) cands.push(Math.abs(sys.gain) ** (1 / rel));
  const type = systemType(sys);
  if (type !== 0) {
    const rest = (roots) => roots.filter((z) => z.re !== 0 || z.im !== 0).reduce((s, z) => s + z.m * Math.log(magnitude(z)), 0);
    cands.push(Math.exp((Math.log(Math.abs(sys.gain)) + rest(sys.zeros) - rest(sys.poles)) / type));
  }
  const ok = cands.filter((x) => Number.isFinite(x) && x > 0);
  return { lo: ok.length ? Math.min(...ok) : 1, hi: ok.length ? Math.max(...ok) : 1 };
}

function bisect(f, a, b) {
  const positive = f(a) > 0;
  for (let i = 0; i < 80; i++) {
    const m = Math.sqrt(a * b);
    if ((f(m) > 0) === positive) a = m; else b = m;
  }
  return Math.sqrt(a * b);
}

const axisFrequencies = (sys) => [...sys.zeros, ...sys.poles].filter((z) => side(z) === 0 && z.im !== 0).map((z) => Math.abs(z.im));

/**
 * Gain crossovers (|G| = 1) with phase margins and phase crossovers (G on the negative real axis) with gain margins.
 * Several crossovers are all returned; `pm` and `gm` hold the smallest (worst) values.
 */
export function loopMargins(L) {
  const { lo, hi } = scale(L);
  const grid = logGrid(lo / 1e3, hi * 1e3, 40);
  const pts = grid.map((w) => response(L, w));
  const axis = axisFrequencies(L);
  const onAxis = (w) => axis.some((a) => Math.abs(w - a) <= 1e-6 * a);
  const gc = [];
  const pc = [];
  for (let i = 1; i < grid.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    if (Math.sign(a.logMag) !== Math.sign(b.logMag)) {
      const w = bisect((x) => response(L, x).logMag, grid[i - 1], grid[i]);
      const r = response(L, w);
      if (Math.abs(r.logMag) < 1e-6 && !onAxis(w)) gc.push({ w, pm: wrapDeg(r.phase * DEG + 180) });
    }
    const [ka, kb] = [a, b].map((p) => Math.floor((p.phase + Math.PI) / TWO_PI));
    if (ka !== kb) {
      const level = Math.max(ka, kb) * TWO_PI - Math.PI;
      const w = bisect((x) => response(L, x).phase - level, grid[i - 1], grid[i]);
      const r = response(L, w);
      if (Number.isFinite(r.logMag) && Math.abs(r.phase - level) < 1e-6 && !onAxis(w)) pc.push({ w, gm: -dB(r.logMag) });
    }
  }
  const dc = L.num.at(-1) / L.den.at(-1);
  if (dc < 0 && L.den.at(-1) !== 0) pc.push({ w: 0, gm: -dB(Math.log(-dc)) });
  const first = (list, key) => (list.length ? list.reduce((b, x) => (x[key] < b[key] ? x : b)) : null);
  return { gc, pc, pm: first(gc, 'pm'), gm: first(pc, 'gm') };
}

/** Rows [ω, dB, degrees] on a logarithmic grid. */
export function bodeRows(L, wmin, wmax, perDecade) {
  return logGrid(wmin, wmax, perDecade).map((w) => {
    const r = response(L, w);
    return [w, dB(r.logMag), r.phase * DEG];
  });
}

/** Automatic Bode range: two decades beyond the smallest and largest root, widened to show the crossovers. */
export function autoRange(L, crossovers = []) {
  const { lo, hi } = scale(L);
  const ws = crossovers.filter((w) => w > 0);
  const low = Math.min(lo / 100, ...ws.map((w) => w / 10));
  const high = Math.max(hi * 100, ...ws.map((w) => w * 10));
  return [10 ** Math.floor(Math.log10(low)), 10 ** Math.ceil(Math.log10(high))];
}

/** −3 dB bandwidth and resonant peak of a closed loop, relative to its DC gain; null parts when undefined. */
export function closedLoopBand(T) {
  const dc = T.den.at(-1) === 0 || T.num.at(-1) === 0 ? 0 : Math.abs(T.num.at(-1) / T.den.at(-1));
  if (!dc || !Number.isFinite(dc)) return { dc: null, bandwidth: null, peak: null };
  const { lo, hi } = scale(T);
  const grid = logGrid(lo / 1e3, hi * 1e3, 60);
  const level = Math.log(dc);
  const logs = grid.map((w) => response(T, w).logMag - level);
  const cut = -0.5 * Math.LN2;
  const i = logs.findIndex((v) => v < cut);
  const bandwidth = i > 0 ? bisect((w) => response(T, w).logMag - level - cut, grid[i - 1], grid[i]) : null;
  let top = 0;
  logs.forEach((v, j) => { if (v > logs[top]) top = j; });
  let peak = null;
  if (logs[top] > 1e-6 && top > 0 && top < grid.length - 1) {
    let [a, b] = [grid[top - 1], grid[top + 1]];
    const g = (w) => response(T, w).logMag - level;
    for (let k = 0; k < 80; k++) {
      const m1 = a + (b - a) / 3;
      const m2 = b - (b - a) / 3;
      if (g(m1) < g(m2)) a = m1; else b = m2;
    }
    const w = (a + b) / 2;
    peak = { w, mr: Math.exp(g(w)) };
  }
  return { dc, bandwidth, peak };
}

// ---------- Static error constants ----------

/** System type (poles at the origin minus zeros there) and Kp, Kv, Ka of a unity-feedback loop. */
export function errorConstants(num, den) {
  const zeros = (p) => { let n = 0; while (n < p.length - 1 && p[p.length - 1 - n] === 0) n++; return n; };
  const zn = zeros(num);
  const zd = zeros(den);
  const type = zd - zn;
  const k0 = num[num.length - 1 - zn] / den[den.length - 1 - zd];
  const K = (i) => (i < type ? Infinity : i === type ? k0 : 0);
  return { type, kp: K(0), kv: K(1), ka: K(2) };
}

// ---------- Step response (partial fractions with multiplicities) ----------

const fact = (n) => (n < 2 ? 1 : n * fact(n - 1));
const zero = C(0);

// Taylor coefficients of a polynomial (highest power first) about p, up to order m − 1.
function taylor(coefs, p, m) {
  let b = coefs.map((c) => C(c));
  const out = [];
  for (let j = 0; j < m; j++) {
    let r = zero;
    const q = [];
    for (const c of b) { r = cadd(cmul(r, p), c); q.push(r); }
    out.push(q.pop() ?? zero);
    b = q;
  }
  return out;
}

const seriesMul = (a, b, len) => Array.from({ length: len }, (_, i) => a.slice(0, i + 1).reduce((s, x, j) => cadd(s, cmul(x, b[i - j])), zero));

// Series of (c + x)^(−k) up to order len − 1.
function inversePower(c, k, len) {
  let f = C(1);
  for (let i = 0; i < k; i++) f = cdiv(f, c);
  const out = [f];
  for (let j = 0; j + 1 < len; j++) {
    f = cdiv(cmul(f, C(-(k + j) / (j + 1))), c);
    out.push(f);
  }
  return out;
}

/** Terms of y(t) for a unit step: Y(s) = N(s) / (s·D(s)) expanded about every distinct pole. */
export function stepTerms(sys) {
  const origin = sys.poles.find((p) => p.re === 0 && p.im === 0);
  const clusters = [...sys.poles.filter((p) => p !== origin), { re: 0, im: 0, m: (origin?.m ?? 0) + 1 }];
  return clusters.map((cl, idx) => {
    const p = C(cl.re, cl.im);
    let phi = taylor(sys.num, p, cl.m);
    clusters.forEach((other, j) => {
      if (j !== idx) phi = seriesMul(phi, inversePower(csub(p, C(other.re, other.im)), other.m, cl.m), cl.m);
    });
    return { p, m: cl.m, phi: phi.map((c) => cdiv(c, C(sys.den[0]))) };
  });
}

export function stepValue(terms, t) {
  let y = 0;
  for (const { p, m, phi } of terms) {
    let poly = zero;
    for (let j = 0; j < m; j++) poly = cadd(poly, cmul(phi[j], C(t ** (m - 1 - j) / fact(m - 1 - j))));
    y += cmul(poly, cexp(C(p.re * t, p.im * t))).re;
  }
  return y;
}

/** Default horizon: 8/(slowest decay rate), or 10/(slowest frequency) when nothing decays; capped so growth stays finite. */
export function defaultHorizon(sys) {
  const decays = sys.poles.filter((p) => side(p) < 0).map((p) => -p.re);
  const freqs = sys.poles.map(magnitude).filter((m) => m > 0);
  let t = decays.length ? 8 / Math.min(...decays) : freqs.length ? 10 / Math.min(...freqs) : 10;
  const growth = Math.max(0, ...sys.poles.map((p) => p.re));
  if (growth > 0) t = Math.min(t, 30 / growth);
  return t;
}

/** Overshoot, peak, rise (10–90%) and 2% settling time from samples that approach `final`; null where undefined. */
export function stepMetrics(t, y, final) {
  const sgn = Math.sign(final);
  const u = y.map((v) => (v * sgn) / Math.abs(final));
  const n = u.length;
  const cross = (level, from = 0) => {
    for (let i = Math.max(1, from); i < n; i++) {
      if (u[i - 1] < level && u[i] >= level) return t[i - 1] + ((level - u[i - 1]) / (u[i] - u[i - 1])) * (t[i] - t[i - 1]);
    }
    return null;
  };
  let top = 0;
  u.forEach((v, i) => { if (v > u[top]) top = i; });
  let peakTime = t[top];
  let peak = u[top];
  // Refine the peak with a parabola through its neighbours, but only for a strict local maximum: a plateau is not a peak.
  if (top > 0 && top < n - 1 && u[top + 1] < u[top]) {
    const [a, b, c] = [u[top - 1], u[top], u[top + 1]];
    const den = a - 2 * b + c;
    if (den < 0) {
      const shift = (0.5 * (a - c)) / den;
      peakTime = t[top] + shift * (t[1] - t[0]);
      peak = b - 0.25 * (a - c) * shift;
    }
  }
  const overshoot = peak - 1 > 1e-9 ? (peak - 1) * 100 : 0;
  const t10 = cross(0.1);
  const t90 = cross(0.9);
  let last = -1;
  u.forEach((v, i) => { if (Math.abs(v - 1) > 0.02) last = i; });
  let settling = null;
  if (last < 0) settling = 0;
  else if (last < n - 1) {
    const edge = u[last] > 1 ? 1.02 : 0.98;
    settling = t[last] + ((edge - u[last]) / (u[last + 1] - u[last])) * (t[last + 1] - t[last]);
  }
  return { overshoot, peakTime: overshoot > 0 ? peakTime : null, riseTime: t10 !== null && t90 !== null ? t90 - t10 : null, settling };
}

// ---------- Everything together ----------

const SAMPLES = 4000;

/**
 * Full analysis of G(s) = k·N/D. `loop`: 'open' (analyse G), 'unity' (close with unity negative feedback) or 'h' (close with H = hnum/hden).
 * Margins and the Bode rows belong to the loop transfer function L = G·H (G itself for 'open' and 'unity').
 */
export function analyze({ num, den, k, loop, hnum, hden, tfinal, wmin, wmax, perDecade }) {
  if (num.length > den.length) fail('The numerator degree must not exceed the denominator degree (a proper transfer function)');
  if (loop === 'h' && hnum.length > hden.length) fail('H(s): the numerator degree must not exceed the denominator degree');
  const gnum = num.map((c) => c * k);
  const G = makeSystem(gnum, den);
  const feedback = loop === 'h';
  const L = feedback ? makeSystem(polyMul(gnum, hnum), polyMul(den, hden)) : G;
  let T = null;
  if (loop !== 'open') {
    const cnum = trimPoly(feedback ? polyMul(gnum, hden) : gnum);
    const cden = trimPoly(feedback ? polyAdd(polyMul(den, hden), polyMul(gnum, hnum)) : polyAdd(den, gnum));
    if (cden.every((c) => c === 0)) fail('The closed loop is undefined: 1 + G(s)·H(s) is identically zero');
    if (cnum.length > cden.length) fail('The closed loop is not proper (numerator degree above the denominator degree)');
    T = makeSystem(cnum, cden);
  }
  const plant = T ?? G;
  const margins = loopMargins(L);
  const [autoLo, autoHi] = autoRange(L, [margins.pm?.w, margins.gm?.w].filter(Boolean));
  const lo = wmin ?? autoLo;
  const hi = wmax ?? autoHi;
  if (!(lo < hi)) fail('The highest frequency must be above the lowest frequency');
  const decades = Math.log10(hi / lo);
  if (decades > 12) fail('The Bode table is limited to 12 decades');
  const bode = bodeRows(L, lo, hi, Math.max(1, Math.min(perDecade, Math.floor(199 / decades))));

  const verdict = stability(plant);
  const final = verdict.verdict === 'stable' && plant.den.at(-1) !== 0 ? plant.num.at(-1) / plant.den.at(-1) : null;
  const terms = stepTerms(plant);
  const sample = (horizon) => {
    const t = Array.from({ length: SAMPLES + 1 }, (_, i) => (horizon * i) / SAMPLES);
    return { t, y: t.map((x) => stepValue(terms, x)) };
  };
  // The metrics always come from the automatic window, so a short or long final time only changes the table.
  const auto = sample(defaultHorizon(plant));
  const step = tfinal ? sample(tfinal) : auto;
  if (![...auto.y, ...step.y].every(Number.isFinite)) fail('The response grows too fast to show: choose a shorter final time');
  const metrics = final !== null && final !== 0 ? stepMetrics(auto.t, auto.y, final) : null;
  return {
    G, L, T, H: feedback ? { num: hnum, den: hden } : null, margins, bode, verdict, final, metrics, step,
    constants: feedback ? null : errorConstants(gnum, den),
    band: T ? closedLoopBand(T) : null,
    loopStability: stability(L),
    closedStability: T ? stability(T) : stability(makeSystem(polyAdd(den, gnum), [1])),
  };
}

// ---------- Report rows and tables for the tool ----------

/** "0, -2, -7.5 ± j6.614 (ζ = 0.75, ωn = 10 rad/s)": every conjugate pair once, repeated roots as (×m). */
export function rootsText(roots) {
  const shown = roots.filter((z) => z.im >= 0).sort((a, b) => magnitude(a) - magnitude(b) || a.re - b.re);
  return shown.map((z) => {
    const m = z.m > 1 ? ` (×${z.m})` : '';
    if (z.im === 0) return `${fnum(z.re, 5)}${m}`;
    const wn = magnitude(z);
    return `${fnum(z.re, 5)} ± j${fnum(z.im, 5)}${m} (ζ = ${fnum(-z.re / wn, 4)}, ωn = ${fnum(wn, 5)} rad/s)`;
  }).join(', ') || 'none';
}

const verdictText = ({ verdict, rhp }) => {
  if (verdict === 'stable') return 'Stable';
  if (verdict === 'marginal') return 'Marginally stable (simple poles on the jω axis)';
  return `Unstable (${rhp ? `${rhp} pole${rhp > 1 ? 's' : ''} in the right half-plane` : 'repeated poles on the jω axis'})`;
};

const ratio = (n, d) => `${n.length > 1 ? `(${polyText(n)})` : polyText(n)} / (${polyText(d)})`;
const cell = (x, d) => (Number.isNaN(x) ? '—' : Number.isFinite(x) ? sig(x, d) : x > 0 ? '∞' : '−∞');
const finite = (x) => (Number.isFinite(x) ? sig(x, 6) : '∞');

function stepRows(a) {
  const { metrics, final, verdict } = a;
  if (metrics) {
    return [
      { label: 'Final value of the step response', value: sig(final, 6) },
      { label: 'Overshoot', value: sig(metrics.overshoot, 4), fmt: 'pct' },
      metrics.peakTime !== null && { label: 'Peak time', value: sig(metrics.peakTime, 4), unit: 's' },
      metrics.riseTime !== null && { label: 'Rise time (10–90%)', value: sig(metrics.riseTime, 4), unit: 's' },
      { label: 'Settling time (2%)', value: metrics.settling === null ? 'beyond the window' : sig(metrics.settling, 4), unit: metrics.settling === null ? '' : 's' },
    ];
  }
  if (final === 0) return [{ label: 'Final value of the step response', value: 0, hint: 'the output returns to zero (a zero at s = 0), so overshoot and settling time are not defined' }];
  return [{ label: 'Step response', value: 'Does not settle', hint: verdict.verdict === 'marginal' ? 'simple poles on the jω axis keep the output from settling' : 'the output grows without bound' }];
}

/**
 * Rows and the chosen table for a result of `analyze`. `loop` is as in `analyze`; `table` is 'bode' or 'step'.
 */
export function tfReport(a, { loop, table }) {
  const { G, L, T, margins: m, band, constants: kc } = a;
  const g = loop === 'h' ? 'G(s)H(s)' : 'G(s)';
  const type = systemType(L);
  const tight = a.verdict.verdict === 'stable' && band; // bandwidth and peaking mean little for a loop that is not stable
  const corners = [...new Set([...L.zeros, ...L.poles].map(magnitude).filter((w) => w > 0).map((w) => fnum(w, 4)))].sort((x, y) => x - y);
  const rows = [
    { label: T ? 'Closed-loop stability' : 'Stability of G(s)', value: verdictText(a.verdict) },
    T
      ? { label: `Open-loop ${g} stability`, value: verdictText(a.loopStability) }
      : { label: 'Closed loop with unity feedback', value: verdictText(a.closedStability) },
    { label: 'Transfer function', value: `G(s) = ${ratio(G.num, G.den)}` },
    a.H && { label: 'Feedback path', value: `H(s) = ${ratio(a.H.num, a.H.den)}` },
    { label: 'Order and type', value: `Order ${G.den.length - 1}, type ${type}`, hint: loop === 'h' ? 'type of G(s)H(s)' : type ? `${Math.abs(type)} ${type > 0 ? 'pole' : 'zero'}${Math.abs(type) > 1 ? 's' : ''} at s = 0` : '' },
    { label: T ? 'Open-loop poles' : 'Poles', value: rootsText(G.poles) },
    { label: T ? 'Open-loop zeros' : 'Zeros', value: rootsText(G.zeros) },
    T && { label: 'Closed-loop poles', value: rootsText(T.poles) },
    tight && band.dc != null && { label: 'Closed-loop DC gain', value: sig(band.dc, 5) },
    tight && band.bandwidth != null && { label: 'Bandwidth (−3 dB)', value: sig(band.bandwidth, 4), unit: 'rad/s' },
    tight && band.peak && {
      label: 'Resonant peak Mr',
      value: sig(band.peak.mr, 4),
      hint: `${sig(20 * Math.log10(band.peak.mr), 3)} dB at ${sig(band.peak.w, 4)} rad/s`,
    },
    kc && { label: 'DC gain G(0) = Kp', value: finite(kc.kp) },
    kc && { label: 'Velocity constant Kv', value: finite(kc.kv) },
    kc && { label: 'Acceleration constant Ka', value: finite(kc.ka) },
    m.pm
      ? { label: 'Gain crossover ωgc', value: sig(m.pm.w, 5), unit: 'rad/s', hint: m.gc.length > 1 ? `${m.gc.length} crossovers: the worst margin is shown` : '' }
      : { label: 'Gain crossover', value: 'none', hint: `|${g}| never reaches 0 dB, so the phase margin is not defined` },
    m.pm && { label: 'Phase margin', value: sig(m.pm.pm, 4), unit: '°' },
    m.gm
      ? { label: 'Phase crossover ωpc', value: sig(m.gm.w, 5), unit: 'rad/s', hint: m.gm.w === 0 ? 'the phase is −180° at DC' : '' }
      : { label: 'Phase crossover', value: 'none', hint: 'the phase never reaches −180°, so the gain margin is infinite' },
    m.gm && { label: 'Gain margin', value: sig(m.gm.gm, 4), unit: 'dB' },
    corners.length > 0 && { label: 'Corner frequencies', value: corners.join(', '), unit: 'rad/s' },
    { label: 'High-frequency slope', value: 20 * (L.num.length - L.den.length), unit: 'dB/decade' },
    ...stepRows(a),
  ];
  const bode = { head: ['ω (rad/s)', `|${g}| (dB)`, 'Phase (°)'], rows: a.bode.map(([w, db, ph]) => [cell(w, 4), cell(db, 5), cell(ph, 5)]), caption: `Bode data of ${g}` };
  const last = a.step.t.length - 1;
  const step = {
    head: ['t (s)', 'y(t)'],
    rows: Array.from({ length: 21 }, (_, i) => [cell(a.step.t[(i * last) / 20], 4), cell(a.step.y[(i * last) / 20], 5)]),
    caption: `Unit-step response of ${T ? 'the closed loop T(s)' : 'G(s)'}`,
  };
  return { rows, table: table === 'step' ? step : bode };
}
