// Availability, downtime and system-reliability formulas for the reliability calculator. Pure.

import { fail, parseList, round, sum } from '../core/kit.js';

// Hours in each period; a month is 365/12 days.
export const PERIODS = [['year', 8760], ['month', 730], ['week', 168], ['day', 24]];
const CLOCK = [[86400, 'd'], [3600, 'h'], [60, 'min']];

/** Fraction of time down: MTTR ÷ (MTBF + MTTR), both in the same unit. */
export const unavailability = (mtbf, mttr) => mttr / (mtbf + mttr);

/** Fraction of time down for an uptime percentage, rounded so that 100 − 99.9 gives exactly 0.001. */
export const downFraction = (uptimePct) => round((100 - uptimePct) / 100, 12);

/** Nines of availability, −log₁₀(unavailability); Infinity when nothing is ever down. */
export const nines = (u) => (u > 0 ? -Math.log10(u) : Infinity);

/** R(t) = e^(−t ÷ MTBF) and the failure probability 1 − R(t), the latter without cancellation for small t. */
export const exponentialLife = (t, mtbf) => ({ r: Math.exp(-t / mtbf), f: -Math.expm1(-t / mtbf) });

/** "8 h 45 min 36 s", "52 min 33.6 s", "31.5 s" or "86.4 ms" from a number of hours. */
export function durationText(hours) {
  const seconds = hours * 3600;
  if (!(seconds > 0)) return '0 s';
  if (seconds < 1) return `${Number((seconds * 1000).toPrecision(3))} ms`;
  let rest = round(seconds, seconds < 3600 ? 1 : 0);
  const parts = [];
  for (const [size, unit] of CLOCK) {
    const k = Math.floor(rest / size);
    if (k) parts.push(`${k} ${unit}`);
    rest = round(rest - k * size, 1);
  }
  if (rest) parts.push(`${rest} s`);
  return parts.join(' ');
}

/** Component reliabilities as probabilities from 0 to 1 (at most 100 of them). */
export function parseReliabilities(text) {
  const rs = parseList(text, { min: 1, label: 'Component reliabilities' });
  if (rs.length > 100) fail('Component reliabilities: at most 100 components');
  if (rs.some((r) => r < 0 || r > 1)) fail('Component reliabilities must be between 0 and 1 (write 95% as 0.95)');
  return rs;
}

/**
 * Reliability r and failure probability f of independent components in series, in parallel, or k out of n.
 * k out of n adds the components one at a time to the probability that exactly j of them work (a Poisson-binomial distribution).
 */
export function systemReliability(structure, rs, k) {
  if (structure === 'series') {
    const r = rs.reduce((a, x) => a * x, 1);
    return { r, f: 1 - r };
  }
  if (structure === 'parallel') {
    const f = rs.reduce((a, x) => a * (1 - x), 1);
    return { r: 1 - f, f };
  }
  if (k > rs.length) fail(`k out of n: k = ${k} is more than the ${rs.length} components listed`);
  const exactly = rs.reduce((d, r) => [...d.map((p, j) => p * (1 - r) + (j ? d[j - 1] * r : 0)), d.at(-1) * r], [1]);
  return { r: sum(exactly.slice(k)), f: sum(exactly.slice(0, k)) };
}
