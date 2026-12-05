// Special functions and probability distributions. Pure: no DOM access.
// Incomplete gamma/beta follow Numerical Recipes (series + Lentz continued fractions).

const LANCZOS = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313,
  -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
const TINY = 1e-300;
const EPS = 1e-15;

/** ln Γ(x) via the Lanczos approximation (g = 7, ~15 significant digits). */
export function lgamma(x) {
  if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - lgamma(1 - x);
  x -= 1;
  let a = LANCZOS[0];
  const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += LANCZOS[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

/** ln C(n, k) */
export const lchoose = (n, k) => lgamma(n + 1) - lgamma(k + 1) - lgamma(n - k + 1);

const gammaPrefix = (a, x) => Math.exp(-x + a * Math.log(x) - lgamma(a));

function gammaSeries(a, x) {
  let sum = 1 / a, term = sum, ap = a;
  for (let n = 0; n < 100000; n++) {
    ap += 1;
    term *= x / ap;
    sum += term;
    if (Math.abs(term) < Math.abs(sum) * EPS) break;
  }
  return Math.min(1, sum * gammaPrefix(a, x));
}

function gammaCf(a, x) {
  let b = x + 1 - a, c = 1 / TINY, d = 1 / b, h = d;
  for (let i = 1; i < 100000; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b; if (Math.abs(d) < TINY) d = TINY;
    c = b + an / c; if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return Math.min(1, gammaPrefix(a, x) * h);
}

/** Regularized lower incomplete gamma P(a, x). */
export const gammaP = (a, x) => (x <= 0 ? 0 : x < a + 1 ? gammaSeries(a, x) : 1 - gammaCf(a, x));
/** Regularized upper incomplete gamma Q(a, x) = 1 − P(a, x). */
export const gammaQ = (a, x) => (x <= 0 ? 1 : x < a + 1 ? 1 - gammaSeries(a, x) : gammaCf(a, x));

function betaCf(x, a, b) {
  const qab = a + b, qap = a + 1, qam = a - 1;
  let c = 1, d = 1 - (qab * x) / qap;
  if (Math.abs(d) < TINY) d = TINY;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 100000; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY;
    c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d; if (Math.abs(d) < TINY) d = TINY;
    c = 1 + aa / c; if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

/** Regularized incomplete beta I_x(a, b). */
export function betaI(x, a, b) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const lbt = lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log1p(-x);
  if (x < (a + 1) / (a + b + 2)) return Math.min(1, (Math.exp(lbt) * betaCf(x, a, b)) / a);
  return Math.max(0, 1 - (Math.exp(lbt) * betaCf(1 - x, b, a)) / b);
}

/** Standard normal CDF Φ(z), using erfc(x) = Q(½, x²) for accuracy in both tails. */
export function normCdf(z) {
  const q = 0.5 * gammaQ(0.5, (z * z) / 2);
  return z < 0 ? q : 1 - q;
}
export const normPdf = (z) => Math.exp((-z * z) / 2) / Math.sqrt(2 * Math.PI);

/** Inverse standard normal CDF: Acklam's rational approximation + one Halley step (~1e-15). */
export function normInv(p) {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  const a = [-3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2, 1.38357751867269e2, -3.066479806614716e1, 2.506628277459239];
  const b = [-5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2, 6.680131188771972e1, -1.328068155288572e1];
  const c = [-7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996, 3.754408661907416];
  const tail = (q) => (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  let x;
  if (p < 0.02425) x = tail(Math.sqrt(-2 * Math.log(p)));
  else if (p > 1 - 0.02425) x = -tail(Math.sqrt(-2 * Math.log1p(-p)));
  else {
    const q = p - 0.5, r = q * q;
    x = ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  const e = normCdf(x) - p;
  const u = e * Math.sqrt(2 * Math.PI) * Math.exp((x * x) / 2);
  return x - u / (1 + (x * u) / 2);
}

/** Student's t CDF. */
export function tCdf(t, df) {
  const tail = 0.5 * betaI(df / (df + t * t), df / 2, 0.5);
  return t > 0 ? 1 - tail : tail;
}
/** Two-tailed p-value P(|T| ≥ |t|). */
export const tTwoTail = (t, df) => betaI(df / (df + t * t), df / 2, 0.5);

export const chi2Cdf = (x, k) => gammaP(k / 2, x / 2);
export const chi2Sf = (x, k) => gammaQ(k / 2, x / 2);

export const fCdf = (x, d1, d2) => (x <= 0 ? 0 : betaI((d1 * x) / (d1 * x + d2), d1 / 2, d2 / 2));
export const fSf = (x, d1, d2) => (x <= 0 ? 1 : betaI(d2 / (d2 + d1 * x), d2 / 2, d1 / 2));

/** Invert a monotone increasing CDF by bracketing + bisection. */
export function invertCdf(cdf, p, lo = -1, hi = 1) {
  for (let i = 0; i < 2000 && cdf(lo) > p; i++) lo = lo < 0 ? lo * 2 : lo / 2 - 1;
  for (let i = 0; i < 2000 && cdf(hi) < p; i++) hi = hi > 0 ? hi * 2 : 1;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (mid === lo || mid === hi) break;
    if (cdf(mid) < p) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

export const tInv = (p, df) => (p === 0.5 ? 0 : invertCdf((t) => tCdf(t, df), p, -1, 1));
export const chi2Inv = (p, k) => invertCdf((x) => chi2Cdf(x, k), p, 0, Math.max(1, k));

/** Critical value for a two-sided confidence level (e.g. 95 → 1.96). df = null → normal. */
export const critical = (levelPct, df = null) => {
  const p = 1 - (1 - levelPct / 100) / 2;
  return df == null ? normInv(p) : tInv(p, df);
};

/** Binomial P(X = k). */
export function binomPmf(k, n, p) {
  if (k < 0 || k > n) return 0;
  if (p === 0) return k === 0 ? 1 : 0;
  if (p === 1) return k === n ? 1 : 0;
  return Math.exp(lchoose(n, k) + k * Math.log(p) + (n - k) * Math.log1p(-p));
}
/** Binomial P(X ≤ k). */
export const binomCdf = (k, n, p) => (k < 0 ? 0 : k >= n ? 1 : betaI(1 - p, n - k, k + 1));
/** Binomial P(X ≥ k). */
export const binomSf = (k, n, p) => (k <= 0 ? 1 : k > n ? 0 : betaI(p, k, n - k + 1));

export const poissonPmf = (k, l) => Math.exp(k * Math.log(l) - l - lgamma(k + 1));
export const poissonCdf = (k, l) => (k < 0 ? 0 : gammaQ(k + 1, l));
export const poissonSf = (k, l) => (k <= 0 ? 1 : gammaP(k, l));

/** Hypergeometric P(X = k): population N with K successes, n draws. */
export function hyperPmf(k, N, K, n) {
  if (k < Math.max(0, n + K - N) || k > Math.min(n, K)) return 0;
  return Math.exp(lchoose(K, k) + lchoose(N - K, n - k) - lchoose(N, n));
}
