// Capital budgeting under risk: scenario NPVs, certainty equivalents, risk-adjusted rate and sensitivity. Pure: no DOM access.

import { fail, round, sum } from '../core/kit.js';
import { parseRows } from './finance-core.js';
import { normCdf } from './stats-dist.js';

export const MAX_YEARS = 15;
const STEPS = [-2, -1, 0, 1, 2];

/** "name, probability %, cash flow of year 1, year 2, …" lines. Probabilities must add to 100 (within 0.01) and are then normalised. */
export function parseScenarios(text) {
  const rows = parseRows(text, { label: 'Scenario', cols: MAX_YEARS + 1, minCols: 2, min: 2, max: 6 });
  const years = rows[0].nums.length - 1;
  rows.forEach((r, i) => {
    if (r.nums.length - 1 !== years) fail(`Scenario ${i + 1} has ${r.nums.length - 1} cash flows but scenario 1 has ${years}: give every scenario the same number of years (0 for a year with no cash flow)`);
    if (r.nums[0] < 0 || r.nums[0] > 100) fail(`Scenario ${i + 1}: the probability must be between 0 and 100`);
  });
  const total = sum(rows.map((r) => r.nums[0]));
  if (Math.abs(total - 100) > 0.01 + 1e-9) fail(`The probabilities add up to ${round(total, 4)}%, not 100%`);
  return rows.map((r) => ({ name: r.name, p: r.nums[0] / total, flows: r.nums.slice(1) }));
}

/** "year, factor" lines → certainty-equivalent factor for each year (1 where none is given). */
export function parseCeFactors(text, years) {
  const alpha = new Array(years).fill(1);
  if (!String(text ?? '').trim()) return alpha;
  const seen = new Set();
  for (const { nums: [year, factor] } of parseRows(text, { label: 'CE factor', cols: 2, named: false, max: MAX_YEARS })) {
    if (!Number.isInteger(year) || year < 1 || year > years) fail(`CE factors: the year must be a whole number from 1 to ${years}`);
    if (factor < 0 || factor > 1) fail('CE factors lie between 0 and 1');
    if (seen.has(year)) fail(`CE factors: year ${year} is given twice`);
    seen.add(year);
    alpha[year - 1] = factor;
  }
  return alpha;
}

/** Present value of flows received at the end of years 1, 2, … at rate k (a fraction). */
export const presentValue = (flows, k) => flows.reduce((a, cf, t) => a + cf / (1 + k) ** (t + 1), 0);

/**
 * Risk analysis of a project from probability-weighted scenarios (each scenario is a whole cash-flow path).
 * Rates are percentages; `step` is the relative change in % used for the sensitivity grid.
 */
export function riskAnalysis({ invest, rate, scenarios, rf, alpha, radr, step }) {
  const k = rate / 100;
  const years = scenarios[0].flows.length;
  const expected = Array.from({ length: years }, (_, t) => sum(scenarios.map((s) => s.p * s.flows[t])));
  const npvs = scenarios.map((s) => presentValue(s.flows, k) - invest);
  const mean = sum(scenarios.map((s, i) => s.p * npvs[i]));
  const sd = Math.sqrt(sum(scenarios.map((s, i) => s.p * (npvs[i] - mean) ** 2)));
  const pv = presentValue(expected, k);
  return {
    npvs,
    expected,
    mean,
    sd,
    cv: mean > 0 ? sd / mean : null,
    pLoss: sum(scenarios.filter((_, i) => npvs[i] < -0.005).map((s) => s.p)) * 100,
    pLossNormal: (sd > 0 ? normCdf(-mean / sd) : mean < 0 ? 1 : 0) * 100,
    ce: presentValue(expected.map((cf, t) => cf * alpha[t]), rf / 100) - invest,
    adjusted: presentValue(expected, radr / 100) - invest,
    grid: STEPS.map((m) => {
      const f = 1 + (m * step) / 100;
      return { change: m * step, cash: f * pv - invest, rate: presentValue(expected, k * f) - invest, invest: pv - invest * f, rateAt: rate * f };
    }),
    cashBreakEven: pv > 0 ? (invest / pv - 1) * 100 : null,
    investBreakEven: (pv / invest - 1) * 100,
  };
}
