// Densities and inverse CDFs for t, chi-square and F; negative binomial. Pure: no DOM access.
import { lgamma, lchoose, fCdf, betaI, invertCdf } from './stats-dist.js';

export const tPdf = (t, v) => Math.exp(lgamma((v + 1) / 2) - lgamma(v / 2) - 0.5 * Math.log(v * Math.PI) - ((v + 1) / 2) * Math.log1p((t * t) / v));

export function chi2Pdf(x, k) {
  if (x < 0) return 0;
  if (x === 0) return k === 2 ? 0.5 : k < 2 ? Infinity : 0;
  return Math.exp((k / 2 - 1) * Math.log(x) - x / 2 - (k / 2) * Math.LN2 - lgamma(k / 2));
}

export function fPdf(x, a, b) {
  if (x < 0) return 0;
  if (x === 0) return a === 2 ? 1 : a < 2 ? Infinity : 0;
  const lb = lgamma(a / 2) + lgamma(b / 2) - lgamma((a + b) / 2);
  return Math.exp((a / 2) * Math.log(a / b) + (a / 2 - 1) * Math.log(x) - ((a + b) / 2) * Math.log1p((a * x) / b) - lb);
}

export const fInv = (p, a, b) => invertCdf((x) => fCdf(x, a, b), p, 0, 1);

/** Negative binomial: P(X = k failures before the r-th success). */
export const negBinPmf = (k, r, p) => (p === 1 ? (k === 0 ? 1 : 0) : Math.exp(lchoose(k + r - 1, k) + r * Math.log(p) + k * Math.log1p(-p)));
/** P(X ≤ k failures) = I_p(r, k + 1). */
export const negBinCdf = (k, r, p) => (k < 0 ? 0 : betaI(p, r, k + 1));
