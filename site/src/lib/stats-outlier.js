// Outlier tests for small samples: Dixon's Q and Grubbs' G. Pure: no DOM access.
import { mean } from '../core/kit.js';
import { tInv, tTwoTail } from './stats-dist.js';
import { sampleSd } from './stats-summary.js';

const CONFIDENCE_LEVELS = [90, 95, 99];

/** Dixon's Q critical values for n = 3–10 at 90%, 95% and 99% confidence (Rorabacher, Anal. Chem. 63:139, 1991). */
export const DIXON_Q = {
  3: [0.941, 0.970, 0.994],
  4: [0.765, 0.829, 0.926],
  5: [0.642, 0.710, 0.821],
  6: [0.560, 0.625, 0.740],
  7: [0.507, 0.568, 0.680],
  8: [0.468, 0.526, 0.634],
  9: [0.437, 0.493, 0.598],
  10: [0.412, 0.466, 0.568],
};

/** Dixon's Q = gap / range for whichever end of the sample is more extreme (3 ≤ n ≤ 10, range > 0). */
export function dixon(xs, conf) {
  const s = [...xs].sort((a, b) => a - b), n = s.length, range = s[n - 1] - s[0];
  const high = s[n - 1] - s[n - 2] >= s[1] - s[0];
  const value = high ? s[n - 1] : s[0], neighbour = high ? s[n - 2] : s[1];
  const Q = Math.abs(value - neighbour) / range, crit = DIXON_Q[n][CONFIDENCE_LEVELS.indexOf(conf)];
  return { n, value, neighbour, side: high ? 'high' : 'low', range, stat: Q, crit, outlier: Q > crit };
}

/** Critical value of Grubbs' G for a two-sided test at the given confidence (%) with n ≥ 3 values. */
export function grubbsCritical(n, conf) {
  const t = -tInv((1 - conf / 100) / (2 * n), n - 2);
  return ((n - 1) / Math.sqrt(n)) * Math.sqrt((t * t) / (n - 2 + t * t));
}

/** Grubbs' G = |x − mean| / s for the value furthest from the mean, with an approximate two-sided p-value. */
export function grubbs(xs, conf) {
  const n = xs.length, m = mean(xs), s = sampleSd(xs);
  const index = xs.reduce((best, x, i) => (Math.abs(x - m) > Math.abs(xs[best] - m) ? i : best), 0);
  const G = Math.abs(xs[index] - m) / s, room = (n - 1) ** 2 - n * G * G, crit = grubbsCritical(n, conf);
  // Invert G_crit(t) for t, then p = n × two-tailed t probability (Bonferroni over the n values).
  const p = room > 0 ? Math.min(1, n * tTwoTail(Math.sqrt((n * (n - 2) * G * G) / room), n - 2)) : 0;
  return { n, index, value: xs[index], side: xs[index] > m ? 'high' : 'low', mean: m, sd: s, stat: G, crit, p, outlier: G > crit };
}
