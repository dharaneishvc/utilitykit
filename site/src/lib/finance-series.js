// Return and risk statistics from a series of prices, NAVs or period returns. Pure: no DOM access.

import { fail, parseList, sum } from '../core/kit.js';

export const MAX_VALUES = 2000;
const MAX_ROWS = 200;
const FLAT = 1e-12;

/** Numbers separated by commas, spaces or new lines; percent and currency signs are ignored. */
export function parseSeries(text) {
  const xs = parseList(String(text ?? '').replace(/[%₹$€£]/g, ''), { min: 3, label: 'Data' });
  if (xs.length > MAX_VALUES) fail(`Enter at most ${MAX_VALUES} values`);
  return xs;
}

/**
 * Statistics for a series. `kind` is 'prices', 'simple' (returns in %) or 'log' (log returns in %), `ppy` the periods per
 * year and `rf` the annual risk-free rate in %. Returns are chained into an index that starts at 100 when no prices are given.
 */
export function analyse({ values, kind, ppy, rf }) {
  let index = values;
  let returns;
  if (kind === 'prices') {
    if (values.some((v) => !(v > 0))) fail('Prices and NAVs must all be greater than 0');
    returns = values.slice(1).map((p, k) => p / values[k] - 1);
  } else {
    returns = values.map((x) => (kind === 'log' ? Math.expm1(x / 100) : x / 100));
    if (returns.some((r) => r < -1)) fail('A simple return cannot be below −100%');
    index = [100];
    for (const r of returns) index.push(index.at(-1) * (1 + r));
  }

  const n = returns.length;
  const mean = sum(returns) / n;
  const sd = Math.sqrt(sum(returns.map((r) => (r - mean) ** 2)) / (n - 1));
  const total = index.at(-1) / index[0];
  const cagr = total ** (ppy / n) - 1;
  const rfPeriod = (1 + rf / 100) ** (1 / ppy) - 1;
  const downside = Math.sqrt(sum(returns.map((r) => Math.min(0, r - rfPeriod) ** 2)) / n);
  if (![...returns, ...index, mean, sd, downside].every(Number.isFinite)) fail('These values compound to a number too large to handle: check the data');
  const scaled = (mean - rfPeriod) * Math.sqrt(ppy);

  let peak = index[0];
  let peakAt = 0;
  const maxDrawdown = { depth: 0, peak: 0, trough: 0 };
  const drawdown = index.map((p, t) => {
    if (p > peak) {
      peak = p;
      peakAt = t;
    }
    const d = p / peak - 1;
    if (d < maxDrawdown.depth) Object.assign(maxDrawdown, { depth: d, peak: peakAt, trough: t });
    return d;
  });
  const best = returns.indexOf(Math.max(...returns));
  const worst = returns.indexOf(Math.min(...returns));
  return {
    n, mean, sd, index, returns, drawdown, maxDrawdown,
    total: total - 1,
    cagr: Number.isFinite(cagr) ? cagr : null,
    geometric: total ** (1 / n) - 1,
    volatility: sd * Math.sqrt(ppy),
    sharpe: sd > FLAT ? scaled / sd : null,
    sortino: downside > FLAT ? scaled / downside : null,
    bestPeriod: { r: returns[best], period: best + 1 },
    worstPeriod: { r: returns[worst], period: worst + 1 },
    positive: (returns.filter((r) => r > 0).length / n) * 100,
  };
}

/** Table rows [period, price, return %, cumulative %, drawdown %]; a long series shows its first and last 100 periods. */
export function seriesRows({ index, returns, drawdown }) {
  const rows = index.map((p, t) => [t, p, t ? returns[t - 1] * 100 : '—', (p / index[0] - 1) * 100, drawdown[t] * 100]);
  if (rows.length <= MAX_ROWS) return rows;
  const half = MAX_ROWS / 2;
  return [...rows.slice(0, half), ['…', '…', '…', '…', '…'], ...rows.slice(-half)];
}
