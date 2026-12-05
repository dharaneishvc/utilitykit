// Reaction order and rate constant from experimental data (NCERT Class 12 ch 3, Atkins). Pure: no DOM.

import { fail, parseList, round, sum, mean } from '../core/kit.js';
import { sup } from './chemistry-ions.js';
import { multipleRegression } from './stats-linear.js';

export const MAX_ROWS = 50;
const NAMES = ['A', 'B', 'C'];

/** Round to the nearest 0.5 (and never to −0). */
const halfStep = (m) => Math.round(m * 2) / 2 + 0;
const minus = (x) => String(x).replace('-', '−');
const power = (unit, e) => (e === 1 ? unit : Number.isInteger(e) ? `${unit}${e < 0 ? '⁻' : ''}${sup(Math.abs(e))}` : `${unit}^${minus(e)}`);

/** Unit of k for an overall `order` and a time unit: (mol L⁻¹)^(1 − order) per time unit. */
export function kUnit(order, time) {
  const e = 1 - order;
  const conc = e === 0 ? [] : e > 0 ? [power('mol', e), power('L', -e)] : [power('L', -e), power('mol', e)];
  return [...conc, power(time, -1)].join(' ');
}

/** "rate = k[A]²[B]" from the orders (a zero order drops out; non-integer orders are written as [A]^1.5). */
export function rateLaw(names, orders) {
  const term = (n, m) => (m === 0 ? '' : `[${n}]${m === 1 ? '' : power('', m)}`);
  return `rate = k${names.map((n, j) => term(n, orders[j])).join('')}`;
}

/** Lines of numbers separated by commas, spaces or tabs. Every line needs the same count, which must be in `widths`. */
export function parseRows(text, widths, shape) {
  const lines = String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) fail('Enter the data, one experiment per line');
  if (lines.length > MAX_ROWS) fail(`Use at most ${MAX_ROWS} lines of data`);
  const rows = lines.map((l, i) => parseList(l, { label: `Line ${i + 1}` }));
  const odd = rows.findIndex((r) => r.length !== rows[0].length);
  if (odd >= 0) fail(`Line ${odd + 1} has ${rows[odd].length} numbers but line 1 has ${rows[0].length}: every line needs the same columns`);
  if (!widths.includes(rows[0].length)) fail(`Each line needs ${shape}`);
  return rows;
}

const positive = (rows, what) => {
  if (rows.some((r) => r.some((v) => !(v > 0)))) fail(`${what} must all be greater than 0 (logarithms are needed)`);
};

/** Largest gap between predicted and measured values, in % of the measured value (4 decimals, so float noise shows as 0). */
const worstGap = (predicted, measured) => round(Math.max(...measured.map((m, i) => Math.abs(predicted[i] - m) / m)) * 100, 4);

/** k·t½ for a reaction of `order` starting at concentration a0, so that t½ = factor / k. */
const halfFactor = (order, a0) => (order === 1 ? Math.LN2 : (2 ** (order - 1) - 1) / ((order - 1) * a0 ** (order - 1)));

const finite = (...xs) => {
  if (!xs.flat(Infinity).every(Number.isFinite)) fail('These data do not give a usable fit: check the numbers');
};

/**
 * Orders from initial rates, rows [c₁ … cₚ, rate]: least squares on ln r = ln k + Σ mⱼ ln cⱼ.
 * Orders are rounded to the nearest 0.5; k is the mean of r ÷ Π cⱼ^mⱼ; `deviation` is the worst gap (%) between that law and a measured rate.
 */
export function initialRates(rows) {
  const p = rows[0].length - 1;
  const names = NAMES.slice(0, p);
  positive(rows, 'Concentrations and rates');
  if (rows.length < p + 1) fail(`${p} reactant${p > 1 ? 's' : ''} need${p > 1 ? '' : 's'} at least ${p + 1} experiments (one more than the number of reactants)`);
  names.forEach((n, j) => {
    if (rows.every((r) => r[j] === rows[0][j])) fail(`[${n}] is the same in every experiment, so its order cannot be found: change it between experiments`);
  });
  const fit = multipleRegression(rows.map((r) => Math.log(r[p])), rows.map((r) => r.slice(0, p).map(Math.log)));
  if (!fit) fail('The concentrations do not vary independently (for example [B] is always a fixed multiple of [A]), so the orders cannot be separated');
  const fitted = fit.b.slice(1);
  const orders = fitted.map(halfStep);
  const factor = (r) => orders.reduce((f, m, j) => f * r[j] ** m, 1);
  const ks = rows.map((r) => r[p] / factor(r));
  const k = mean(ks);
  const predicted = rows.map((r) => k * factor(r));
  const deviation = worstGap(predicted, rows.map((r) => r[p]));
  finite(fitted, k, ks, predicted, deviation);
  return { names, fitted, orders, overall: sum(orders), k, ks, predicted, deviation };
}

// Integrated rate laws as straight lines: [A] = [A]₀ − kt, ln[A] = ln[A]₀ − kt, 1/[A] = 1/[A]₀ + kt.
const LINES = [
  { order: 0, label: '[A] vs t', y: (a) => a, k: (slope) => -slope },
  { order: 1, label: 'ln [A] vs t', y: Math.log, k: (slope) => -slope },
  { order: 2, label: '1/[A] vs t', y: (a) => 1 / a, k: (slope) => slope },
];

/** Order (0, 1 or 2) from rows [t, [A]]: the straight line with the highest r² wins. Returns every fit, the best one and the half-life at the first [A]. */
export function concentrationTime(rows) {
  positive(rows.map((r) => [r[1]]), 'Concentrations');
  if (rows.length < 3) fail('Give at least 3 readings (t, [A]) to compare the orders');
  const t = rows.map((r) => r[0]);
  const a = rows.map((r) => r[1]);
  if (new Set(t).size < 2) fail('The times must not all be the same');
  if (new Set(a).size < 2) fail('[A] does not change with time, so no rate constant can be found');
  const fits = LINES.map((line) => {
    const f = multipleRegression(a.map(line.y), t.map((v) => [v]));
    return { ...line, r2: f.r2, slope: f.b[1], intercept: f.b[0], rate: line.k(f.b[1]) };
  });
  if (fits[0].slope >= 0) fail('[A] should fall as time passes: check that these are reactant concentrations and that each time goes with its own concentration');
  const best = fits.reduce((b, f) => (f.r2 > b.r2 + 1e-12 ? f : b));
  finite(fits.map((f) => [f.r2, f.rate]), best.rate);
  return { fits, best, a0: a[0], halfLife: halfFactor(best.order, a[0]) / best.rate };
}

/**
 * Order from half-lives at different starting concentrations, rows [[A]₀, t½]: t½ ∝ [A]₀^(1 − n), so ln t½ is a straight line in ln [A]₀ with slope 1 − n.
 * The order is rounded to the nearest 0.5; k is the mean over the rows.
 */
export function halfLives(rows) {
  positive(rows, 'Concentrations and half-lives');
  const a = rows.map((r) => r[0]);
  if (new Set(a).size < 2) fail('Use at least two different starting concentrations: the half-lives cannot show an order otherwise');
  const fit = multipleRegression(rows.map((r) => Math.log(r[1])), a.map((v) => [Math.log(v)]));
  const fitted = 1 - fit.b[1];
  const order = halfStep(fitted);
  const ks = rows.map(([a0, th]) => halfFactor(order, a0) / th);
  const k = mean(ks);
  const predicted = rows.map(([a0]) => halfFactor(order, a0) / k);
  const deviation = worstGap(predicted, rows.map((r) => r[1]));
  finite(fitted, k, ks, predicted, deviation);
  return { fitted, order, k, ks, predicted, deviation };
}
