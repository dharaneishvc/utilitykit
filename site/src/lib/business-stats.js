// Normal distribution helpers and queueing math for business tools. Pure.

/** Standard normal CDF Φ(x) via erfc (Numerical Recipes Chebyshev fit, |error| < 1.2e-7). */
export function normCdf(x) {
  const z = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.5 * z);
  const erfc = t * Math.exp(-z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806
    + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  return x >= 0 ? 1 - erfc / 2 : erfc / 2;
}

/** Inverse standard normal CDF (Acklam's rational approximation, relative error < 1.2e-9). */
export function normInv(p) {
  if (!(p > 0 && p < 1)) return NaN;
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425;
  if (p < lo || p > 1 - lo) {
    const q = Math.sqrt(-2 * Math.log(p < lo ? p : 1 - p));
    const x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    return p < lo ? x : -x;
  }
  const q = p - 0.5;
  const r = q * q;
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/**
 * Two-proportion z-test (pooled). Returns { pA, pB, z, pTwo, pOne }
 * where pOne is the one-sided p-value for "B better than A".
 */
export function twoProportionZ(nA, cA, nB, cB) {
  const pA = cA / nA;
  const pB = cB / nB;
  const pool = (cA + cB) / (nA + nB);
  const se = Math.sqrt(pool * (1 - pool) * (1 / nA + 1 / nB));
  const z = se ? (pB - pA) / se : 0;
  return { pA, pB, z, pTwo: 2 * (1 - normCdf(Math.abs(z))), pOne: 1 - normCdf(z) };
}

/** M/M/c queue metrics for arrival rate lam, service rate mu per server, c servers (same time unit). */
export function mmc(lam, mu, c) {
  const a = lam / mu;
  const rho = a / c;
  if (rho >= 1) return null;
  let erlangB = 1;
  for (let k = 1; k <= c; k++) erlangB = (a * erlangB) / (k + a * erlangB);
  const pWait = erlangB / (1 - rho * (1 - erlangB));
  const lq = (pWait * rho) / (1 - rho);
  const wq = lq / lam;
  return { rho, pWait, lq, wq, w: wq + 1 / mu, l: lq + a };
}
