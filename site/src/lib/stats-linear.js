// Linear models: matrix inverse, multiple regression, two-way ANOVA. Pure: no DOM access.
import { sum, mean } from '../core/kit.js';
import { fSf, tTwoTail } from './stats-dist.js';

/** Inverse of a square matrix by Gauss–Jordan elimination with partial pivoting; null when singular. */
export function invert(A) {
  const n = A.length, M = A.map((row, i) => [...row, ...row.map((_, j) => (i === j ? 1 : 0))]);
  const scale = Math.max(...A.flat().map(Math.abs)) || 1;
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (!(Math.abs(M[p][c]) > 1e-12 * scale)) return null;
    [M[c], M[p]] = [M[p], M[c]];
    const piv = M[c][c];
    for (let j = 0; j < 2 * n; j++) M[c][j] /= piv;
    for (let r = 0; r < n; r++) {
      if (r === c || !M[r][c]) continue;
      const f = M[r][c];
      for (let j = 0; j < 2 * n; j++) M[r][j] -= f * M[c][j];
    }
  }
  return M.map((row) => row.slice(n));
}

/**
 * Ordinary least squares y = b₀ + b₁x₁ + … + bₖxₖ via the normal equations (XᵀX)b = Xᵀy.
 * X is an array of observations, each an array of k predictor values. Returns null when XᵀX is singular.
 */
export function multipleRegression(y, X) {
  // Solved on centred predictors scaled to a correlation matrix, which keeps the system well conditioned.
  const n = y.length, k = X[0].length, my = mean(y);
  const mx = X[0].map((_, j) => mean(X.map((r) => r[j])));
  const C = X.map((r) => r.map((v, j) => v - mx[j]));
  const S = mx.map((_, i) => mx.map((__, j) => sum(C.map((r) => r[i] * r[j]))));
  const sd = S.map((row, i) => Math.sqrt(row[i]));
  if (sd.some((v) => !(v > 0))) return null;
  const Rinv = invert(S.map((row, i) => row.map((v, j) => v / (sd[i] * sd[j]))));
  if (!Rinv) return null;
  const Sinv = Rinv.map((row, i) => row.map((v, j) => v / (sd[i] * sd[j])));
  const Sxy = mx.map((_, i) => sum(C.map((r, o) => r[i] * (y[o] - my))));
  const slopes = Sinv.map((row) => sum(row.map((v, j) => v * Sxy[j])));
  const b = [my - sum(slopes.map((v, j) => v * mx[j])), ...slopes];
  const fit = X.map((r) => b[0] + sum(r.map((v, j) => v * slopes[j])));
  const sse = sum(y.map((v, i) => (v - fit[i]) ** 2)), sst = sum(y.map((v) => (v - my) ** 2));
  const dfE = n - k - 1, mse = dfE > 0 ? sse / dfE : NaN;
  const r2 = sst > 0 ? Math.max(0, 1 - sse / sst) : 1;
  const v0 = 1 / n + sum(mx.map((a, i) => sum(mx.map((c, j) => a * Sinv[i][j] * c))));
  const se = [v0, ...Sinv.map((row, i) => row[i])].map((v) => Math.sqrt(Math.max(0, mse * v)));
  const t = b.map((v, i) => v / se[i]);
  const F = ((sst - sse) / k) / mse;
  return {
    n, k, b, fit, sse, sst, r2, dfE, mse, se, t,
    p: t.map((v) => (dfE > 0 && Number.isFinite(v) ? tTwoTail(v, dfE) : NaN)),
    adjR2: dfE > 0 ? 1 - (1 - r2) * (n - 1) / dfE : NaN,
    F, pF: dfE > 0 && Number.isFinite(F) ? fSf(F, k, dfE) : NaN,
  };
}

/** Two-way ANOVA without replication on an r × c table (one observation per cell). */
export function twoWayAnova(M) {
  const r = M.length, c = M[0].length, all = M.flat(), g = mean(all);
  const rowM = M.map(mean), colM = M[0].map((_, j) => mean(M.map((row) => row[j])));
  const ssr = c * sum(rowM.map((m) => (m - g) ** 2)), ssc = r * sum(colM.map((m) => (m - g) ** 2));
  const sst = sum(all.map((v) => (v - g) ** 2)), sse = Math.max(0, sst - ssr - ssc);
  const dfr = r - 1, dfc = c - 1, dfe = dfr * dfc;
  const msr = ssr / dfr, msc = ssc / dfc, mse = sse / dfe;
  const Fr = msr / mse, Fc = msc / mse;
  return { r, c, g, rowM, colM, ssr, ssc, sse, sst, dfr, dfc, dfe, msr, msc, mse, Fr, Fc, pr: fSf(Fr, dfr, dfe), pc: fSf(Fc, dfc, dfe) };
}
