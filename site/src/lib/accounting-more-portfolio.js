// Portfolio risk and return for several assets (multi-asset-portfolio). Returns and risks are in %, covariances in %². Pure: no DOM access.

import { fail, parseList } from '../core/kit.js';

/** Lower-triangular Cholesky factor of a symmetric matrix, or null when it is not positive definite. */
export function cholesky(a) {
  const n = a.length;
  const l = Array.from({ length: n }, () => new Array(n).fill(0));
  for (let i = 0; i < n; i++) {
    for (let j = 0; j <= i; j++) {
      let s = a[i][j];
      for (let k = 0; k < j; k++) s -= l[i][k] * l[j][k];
      if (i === j) {
        if (!(s > 1e-10 * Math.abs(a[i][i]))) return null;
        l[i][i] = Math.sqrt(s);
      } else {
        l[i][j] = s / l[j][j];
      }
    }
  }
  return l;
}

/** Solve a·x = b for a positive definite matrix a, given its Cholesky factor l. */
export function solveSpd(l, b) {
  const n = b.length;
  const y = [];
  for (let i = 0; i < n; i++) {
    let s = b[i];
    for (let k = 0; k < i; k++) s -= l[i][k] * y[k];
    y.push(s / l[i][i]);
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = y[i];
    for (let k = i + 1; k < n; k++) s -= l[k][i] * x[k];
    x[i] = s / l[i][i];
  }
  return x;
}

/** Correlation matrix from text, one row per asset; it must be symmetric, have a unit diagonal and be positive definite. */
export function parseCorrelation(text, n) {
  const lines = String(text ?? '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (lines.length !== n) fail(`The correlation matrix needs ${n} rows (one per asset), not ${lines.length}`);
  const m = lines.map((line, i) => {
    const row = parseList(line, { label: `Correlation row ${i + 1}` });
    if (row.length !== n) fail(`Correlation row ${i + 1} needs ${n} numbers, not ${row.length}`);
    return row;
  });
  for (let i = 0; i < n; i++) {
    if (Math.abs(m[i][i] - 1) > 1e-9) fail(`The correlation of asset ${i + 1} with itself (row ${i + 1}, column ${i + 1}) must be 1`);
    for (let j = 0; j < n; j++) {
      if (Math.abs(m[i][j]) > 1) fail(`Correlations must lie between −1 and 1 (row ${i + 1}, column ${j + 1})`);
      if (Math.abs(m[i][j] - m[j][i]) > 1e-9) fail(`The matrix must be symmetric: row ${i + 1}, column ${j + 1} differs from row ${j + 1}, column ${i + 1}`);
    }
  }
  if (!cholesky(m)) fail('The correlation matrix is not positive definite. Check for inconsistent correlations, or a correlation of exactly +1 or −1 between two assets (the two-asset tool handles those)');
  return m;
}

/** Covariance matrix (%²) from correlations and standard deviations (%). */
export const covariance = (corr, sd) => corr.map((row, i) => row.map((c, j) => c * sd[i] * sd[j]));

/** Return, variance, SD and each asset's marginal and percentage contribution to risk for weights w (fractions). */
export function portfolioStats(w, mu, cov) {
  const cw = cov.map((row) => row.reduce((a, c, j) => a + c * w[j], 0));
  const variance = w.reduce((a, wi, i) => a + wi * cw[i], 0);
  const sd = Math.sqrt(variance);
  return {
    ret: w.reduce((a, wi, i) => a + wi * mu[i], 0),
    variance,
    sd,
    marginal: cw.map((c) => c / sd),
    share: w.map((wi, i) => ((wi * cw[i]) / variance) * 100),
  };
}

/**
 * Minimum-variance weights and, when a risk-free rate is given, the tangency (maximum Sharpe) weights.
 * The tangency portfolio exists only when the risk-free rate is below the minimum-variance portfolio's return.
 */
export function optimalWeights(cov, mu, rf) {
  const l = cholesky(cov);
  if (!l) fail('The covariance matrix is not positive definite; check the standard deviations and correlations');
  const normalise = (x) => {
    const total = x.reduce((a, b) => a + b, 0);
    return x.map((v) => v / total);
  };
  const minVar = normalise(solveSpd(l, mu.map(() => 1)));
  const minVarReturn = minVar.reduce((a, w, i) => a + w * mu[i], 0);
  if (rf == null) return { minVar, minVarReturn, tangency: null };
  const x = solveSpd(l, mu.map((m) => m - rf));
  return { minVar, minVarReturn, tangency: x.reduce((a, b) => a + b, 0) > 1e-12 ? normalise(x) : null };
}
