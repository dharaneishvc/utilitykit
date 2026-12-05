// Interest-factor tables and equivalent amounts, built on the factors in finance-tvm.js. Pure: no DOM access.

import { fail, parseList } from '../core/kit.js';
import { FACTORS, factors } from './finance-tvm.js';

export const MAX_RATES = 12;

/** Rates in % from a list separated by commas, spaces or semicolons ("5%" is allowed). */
export function parseRates(text) {
  const rates = parseList(String(text ?? '').replace(/%/g, ''), { label: 'Rates' });
  if (rates.length > MAX_RATES) fail(`Enter at most ${MAX_RATES} rates`);
  if (rates.some((r) => r < 0 || r > 100)) fail('Every rate must be from 0 to 100');
  return rates;
}

/** Rows [n, factor at each rate] for n = 1…periods; `key` is one of the keys in FACTORS. */
export const factorTable = (key, rates, periods, due) =>
  Array.from({ length: periods }, (_, k) => [k + 1, ...rates.map((r) => factors(r / 100, k + 1, due)[key])]);

/** Rows [n, then every factor in the order of FACTORS] at one rate i (a fraction). */
export const allFactorRows = (i, periods, due) =>
  Array.from({ length: periods }, (_, k) => {
    const f = factors(i, k + 1, due);
    return [k + 1, ...FACTORS.map(([key]) => f[key])];
  });

/** One value as a present (P), future (F) and uniform (A) amount, from the one that is known; `f` is factors(i, n, due). */
export function equivalents(known, amount, f) {
  const p = amount * { P: 1, F: f.pf, A: f.pa }[known];
  return { P: known === 'P' ? amount : p, F: known === 'F' ? amount : p * f.fp, A: known === 'A' ? amount : p * f.ap };
}

/**
 * Benefit–cost analysis of a first cost with a uniform yearly benefit and running cost, all at the end of each year.
 * B/C = PW of benefits ÷ PW of costs; the modified ratio takes the running cost off the benefits and puts only the first cost below.
 */
export function benefitCost({ i, n, benefit, first, om }) {
  const f = factors(i, n);
  const pwBenefit = benefit * f.pa;
  const pwRunning = om * f.pa;
  const pwCost = first + pwRunning;
  if (!(pwCost > 0)) fail('Enter a first cost or a yearly running cost above 0');
  const npw = pwBenefit - pwCost;
  return { pwBenefit, pwRunning, pwCost, bc: pwBenefit / pwCost, modified: first > 0 ? (pwBenefit - pwRunning) / first : null, npw, annual: npw * f.ap };
}
