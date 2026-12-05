// Flood-frequency helpers: return period, risk and the Gumbel (EV-I) distribution fitted to annual maxima. Pure: no DOM access.

import { sum } from '../core/kit.js';

const EULER = 0.5772156649015329; // Euler–Mascheroni constant: the mean of the reduced Gumbel variate
const SD_LARGE = Math.PI / Math.sqrt(6); // standard deviation of the reduced Gumbel variate for a very large sample

/** Risk of at least one exceedance of the T-year event in n years: 1 − (1 − 1/T)ⁿ. */
export const exceedanceRisk = (T, years) => -Math.expm1(years * Math.log1p(-1 / T));

/** Return period whose risk over n years equals R (0 < R < 1): T = 1 / (1 − (1 − R)^(1/n)). */
export const periodForRisk = (R, years) => -1 / Math.expm1(Math.log1p(-R) / years);

/** Reduced Gumbel variate y_T = −ln ln (T / (T − 1)). */
export const reducedVariate = (T) => -Math.log(-Math.log1p(-1 / T));

/** Gumbel's reduced mean ȳₙ and standard deviation Sₙ for a record of N years: the moments of y = −ln(−ln(i/(N + 1))), i = 1…N. */
export function reducedMoments(N) {
  const ys = Array.from({ length: N }, (_, m) => reducedVariate((N + 1) / (m + 1)));
  const mean = sum(ys) / N;
  return { mean, sd: Math.sqrt(sum(ys.map((y) => (y - mean) ** 2)) / N) };
}

/**
 * Method-of-moments Gumbel fit to annual maxima. `corrected` uses Gumbel's sample-size values ȳₙ and Sₙ; otherwise the large-sample
 * values γ and π/√6, which give Chow's frequency factor K = −(√6/π)[γ + ln ln(T/(T − 1))].
 */
export function gumbelFit(values, corrected) {
  const n = values.length;
  const mean = sum(values) / n;
  const sd = Math.sqrt(sum(values.map((v) => (v - mean) ** 2)) / (n - 1));
  const { mean: yBar, sd: sN } = corrected ? reducedMoments(n) : { mean: EULER, sd: SD_LARGE };
  const factor = (T) => (reducedVariate(T) - yBar) / sN;
  return { n, mean, sd, yBar, sN, scale: sd / sN, location: mean - (yBar * sd) / sN, factor, quantile: (T) => mean + sd * factor(T) };
}

/** Annual maxima in descending order with Weibull plotting positions: [{ rank, value, p: m/(N + 1), T: (N + 1)/m }]. */
export const plottingPositions = (values) =>
  [...values].sort((a, b) => b - a).map((value, i) => ({ rank: i + 1, value, p: (i + 1) / (values.length + 1), T: (values.length + 1) / (i + 1) }));
