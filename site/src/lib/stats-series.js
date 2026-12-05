// Time-series smoothing and seasonal indices. Pure: no DOM access.
import { sum, mean } from '../core/kit.js';

/** Trailing moving average with weights w (oldest first); null where not enough history. */
export function movingAverage(y, w) {
  const k = w.length, ws = sum(w);
  return y.map((_, i) => (i < k - 1 ? null : sum(w.map((wt, j) => wt * y[i - k + 1 + j])) / ws));
}

/** Centred moving average of order k (a 2×k average when k is even); null at the ends. */
export function centredMA(y, k) {
  const sma = movingAverage(y, new Array(k).fill(1)), h = Math.floor(k / 2);
  return y.map((_, i) => {
    if (k % 2) return i + h < y.length && i - h >= 0 ? sma[i + h] : null;
    return i - h >= 0 && i + h < y.length ? (sma[i + h - 1] + sma[i + h]) / 2 : null;
  });
}

/**
 * Single exponential smoothing (beta = null) or Holt's linear trend method.
 * Level starts at y₁ (trend at y₂ − y₁). forecast[i] is the one-step forecast made for period i.
 */
export function expSmooth(y, alpha, beta = null) {
  const level = [y[0]], trend = [beta == null ? 0 : y[1] - y[0]], forecast = [null];
  for (let i = 1; i < y.length; i++) {
    const f = level[i - 1] + trend[i - 1];
    forecast.push(f);
    level.push(alpha * y[i] + (1 - alpha) * f);
    trend.push(beta == null ? 0 : beta * (level[i] - level[i - 1]) + (1 - beta) * trend[i - 1]);
  }
  const n = y.length;
  return { level, trend, forecast, next: (h) => level[n - 1] + h * trend[n - 1] };
}

/** Seasonal indices (average 100) for period m by simple averages or ratio to centred moving average. */
export function seasonalIndex(y, m, method = 'simple') {
  const base = method === 'simple' ? null : centredMA(y, m);
  const ratios = y.map((v, i) => (base ? (base[i] ? (v / base[i]) * 100 : null) : v));
  const avg = Array.from({ length: m }, (_, s) => {
    const xs = ratios.filter((v, i) => i % m === s && v != null);
    return xs.length ? mean(xs) : NaN;
  });
  const g = mean(avg);
  return { base, ratios, avg, index: avg.map((v) => (v / g) * 100) };
}
