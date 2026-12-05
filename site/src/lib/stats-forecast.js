// Forecast accuracy measures and the tracking signal. Pure: no DOM access.
import { fail, sum } from '../core/kit.js';
import { lines, clip } from './stats-summary.js';
import { toNumber } from './stats-entry.js';

export const MAX_PERIODS = 500;

/** Lines "actual, forecast", optionally after a period label ("Jan, 120, 115"). */
export function parsePairs(text) {
  const rows = lines(text);
  if (rows.length < 3) fail('Enter at least 3 periods, one "actual, forecast" pair per line');
  if (rows.length > MAX_PERIODS) fail(`At most ${MAX_PERIODS} periods`);
  return rows.map((line, i) => {
    const tokens = line.split(/[\s,;]+/).filter(Boolean);
    const [actual, forecast] = tokens.slice(-2).map((t) => toNumber(t));
    if (tokens.length < 2 || !Number.isFinite(actual) || !Number.isFinite(forecast)) {
      fail(`Line ${i + 1} ("${clip(line)}"): enter "actual, forecast", optionally after a period label (no thousands separators)`);
    }
    return { label: tokens.slice(0, -2).join(' ') || `Period ${i + 1}`, actual, forecast };
  });
}

/** Mean of `term(pair)` as a percentage over the pairs where `term` is defined; null when none is. */
const percentMean = (pairs, term) => {
  const used = pairs.filter((p) => term(p) != null);
  return used.length ? { value: (100 * sum(used.map(term))) / used.length, used: used.length } : null;
};

/** Error measures for actuals A and forecasts F with e = A − F, and the running tracking signal ΣE / running MAD. */
export function forecastMetrics(pairs, limit) {
  let cum = 0, absSum = 0;
  const rows = pairs.map((p, i) => {
    const error = p.actual - p.forecast, abs = Math.abs(error);
    cum += error;
    absSum += abs;
    const mad = absSum / (i + 1), signal = mad > 0 ? cum / mad : 0;
    return { ...p, error, abs, squared: error * error, pct: p.actual ? (100 * error) / p.actual : null, cum, mad, signal, alarm: Math.abs(signal) > limit };
  });
  const n = rows.length, mse = sum(rows.map((r) => r.squared)) / n, mad = absSum / n;
  const naive = sum(pairs.slice(1).map((p, i) => Math.abs(p.actual - pairs[i].actual))) / (n - 1);
  const worst = rows.reduce((a, r) => (Math.abs(r.signal) > Math.abs(a.signal) ? r : a));
  return {
    rows, n, mad, mse,
    bias: cum / n,
    rmse: Math.sqrt(mse),
    mape: percentMean(rows, (r) => (r.actual ? r.abs / Math.abs(r.actual) : null)),
    smape: percentMean(rows, (r) => (r.actual || r.forecast ? (2 * r.abs) / (Math.abs(r.actual) + Math.abs(r.forecast)) : null)),
    mase: naive > 0 ? mad / naive : null,
    final: rows.at(-1),
    worst,
  };
}
