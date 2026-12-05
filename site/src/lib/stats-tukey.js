// Studentized range distribution (Tukey HSD) and the range of normal samples. Pure: no DOM access.
// P(range ≤ w) uses Hartley's form as in Copenhaver & Holland (1988), the algorithm behind R's ptukey.
// The average over the chi-distributed denominator is done in s = √(χ²/ν), where the integrand is smooth
// for every integer ν ≥ 1, and the range CDF is interpolated once per k so each p-value is cheap.
import { normCdf, gammaQ, lgamma, invertCdf } from './stats-dist.js';

const RANGE_MAX = 16; // P(range ≥ 16) < 1e-13 for any k used here

/** Gauss–Legendre nodes and weights on [−1, 1] by Newton iteration on the Legendre polynomial. */
function gaussLegendre(n) {
  const nodes = [], weights = [];
  for (let i = 0; i < n; i++) {
    let z = Math.cos((Math.PI * (i + 0.75)) / (n + 0.5)), dp = 1;
    for (let it = 0; it < 50; it++) {
      let p0 = 1, p1 = z;
      for (let j = 2; j <= n; j++) [p0, p1] = [p1, ((2 * j - 1) * z * p1 - (j - 1) * p0) / j];
      dp = (n * (z * p1 - p0)) / (z * z - 1);
      const dz = p1 / dp;
      z -= dz;
      if (Math.abs(dz) < 1e-15) break;
    }
    nodes.push(z);
    weights.push(2 / ((1 - z * z) * dp * dp));
  }
  return { nodes, weights };
}
const GL = gaussLegendre(16);

/** ∫ f over [a, b] with `panels` equal 16-point Gauss–Legendre panels. */
export function integrate(f, a, b, panels = 1) {
  const h = (b - a) / panels;
  let s = 0;
  for (let p = 0; p < panels; p++) {
    const mid = a + (p + 0.5) * h;
    for (let i = 0; i < 16; i++) s += GL.weights[i] * f(mid + (h / 2) * GL.nodes[i]);
  }
  return (s * h) / 2;
}

/** P(range of k independent N(0, 1) values ≤ w), by direct quadrature. */
export function rangeProb(w, k) {
  const half = w / 2;
  if (half >= RANGE_MAX / 2) return 1;
  const tail = integrate((x) => Math.exp((-x * x) / 2) * (normCdf(x) - normCdf(x - w)) ** (k - 1), half, 8, w > 3 ? 2 : 3);
  return Math.min(1, (2 * normCdf(half) - 1) ** k + (2 * k * tail) / Math.sqrt(2 * Math.PI));
}

/** Chebyshev interpolant of f on [a, b] through n nodes, evaluated by Clenshaw's recurrence. */
function chebyshev(f, a, b, n) {
  const fx = Array.from({ length: n }, (_, j) => f((a + b) / 2 + ((b - a) / 2) * Math.cos((Math.PI * (j + 0.5)) / n)));
  const c = Array.from({ length: n }, (_, m) => {
    let s = 0;
    for (let j = 0; j < n; j++) s += fx[j] * Math.cos((Math.PI * m * (j + 0.5)) / n);
    return ((m ? 2 : 1) * s) / n;
  });
  return (x) => {
    const t = (2 * x - a - b) / (b - a);
    let b1 = 0, b2 = 0;
    for (let m = n - 1; m > 0; m--) [b1, b2] = [2 * t * b1 - b2 + c[m], b1];
    return t * b1 - b2 + c[0];
  };
}

/** CDF of the range of k independent standard normal values. */
function rangeCdf(k) {
  const W = chebyshev((w) => rangeProb(w, k), 0, RANGE_MAX, 96);
  return (w) => (w <= 0 ? 0 : w >= RANGE_MAX ? 1 : Math.min(1, Math.max(0, W(w))));
}

/**
 * Studentized range distribution for k group means and df error degrees of freedom (df = Infinity allowed).
 * Returns { cdf(q), sf(q), quantile(p) }; build it once and reuse it for many q.
 */
export function studentizedRange(k, df) {
  const W = rangeCdf(k);
  // S = √(χ²_df / df) has density g(s) = 2(df/2)^(df/2) s^(df−1) e^(−df·s²/2) / Γ(df/2), peaking at √((df − 1)/df).
  const logC = Math.LN2 + (df / 2) * Math.log(df / 2) - lgamma(df / 2);
  const g = (s) => Math.exp(logC + (df - 1) * Math.log(s) - (df * s * s) / 2);
  const sd = 1 / Math.sqrt(2 * df), peak = Math.sqrt((df - 1) / df), lo = Math.max(0, peak - 10 * sd), hi = peak + 12 * sd;
  const cdf = (q) => {
    if (!(q > 0)) return 0;
    if (!Number.isFinite(df)) return W(q);
    const top = Math.min(hi, RANGE_MAX / q); // the range CDF is 1 beyond it
    let p = 0;
    if (top > lo) p = integrate((s) => g(s) * W(q * s), lo, top, Math.max(1, Math.ceil((top - lo) / Math.min(2 * sd, 1.5 / q))));
    if (top < hi) p += gammaQ(df / 2, (df * top * top) / 2);
    return Math.min(1, Math.max(0, p));
  };
  return { cdf, sf: (q) => 1 - cdf(q), quantile: (p) => invertCdf(cdf, p, 0, 4) };
}