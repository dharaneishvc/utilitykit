// Consumer equilibrium from utility schedules: the cardinal (equi-marginal) approach in whole units. Pure.

import { fail, round } from '../core/kit.js';

const EPS = 1e-9;
const TOL = 1e-12; // relative float noise when comparing sums
/** Marginal utilities of successive units, from marginal values or from cumulative total utilities (MU₁ = TU₁). */
export const marginalUtilities = (values, kind) => (kind === 'tu' ? values.map((tu, k) => round(tu - (k ? values[k - 1] : 0), 9)) : values);

/** Position (0-based) of the first unit whose marginal utility is above the previous unit's, or -1 for a diminishing schedule. */
export const firstRise = (mu) => mu.findIndex((m, k) => k > 0 && m > mu[k - 1] + EPS);

const running = (mu) => mu.reduce((tu, m) => [...tu, tu[tu.length - 1] + m], [0]);

/**
 * Every affordable bundle within the two schedules is tried; the highest total utility wins and ties go to the lower spend.
 * rx and ry are the marginal utilities per rupee of the last unit of each good (null when none of it is bought).
 */
export function consumerEquilibrium(muX, muY, px, py, income) {
  const tuX = running(muX);
  const tuY = running(muY);
  let best = null;
  for (let x = 0; x < tuX.length; x++) {
    for (let y = 0; y < tuY.length; y++) {
      const spend = px * x + py * y;
      if (spend > income * (1 + TOL)) break;
      const tu = tuX[x] + tuY[y];
      const tie = best && Math.abs(tu - best.tu) <= TOL * Math.max(1, Math.abs(tu));
      if (!best || (!tie && tu > best.tu) || (tie && spend < best.spend)) best = { x, y, spend, tu };
    }
  }
  if (!best.x && !best.y) fail('This consumer buys nothing: no unit that the income can pay for adds utility.');
  const perRupee = (mu, n, price) => (n ? mu[n - 1] / price : null);
  const rx = perRupee(muX, best.x, px);
  const ry = perRupee(muY, best.y, py);
  const left = Math.max(0, round(income - best.spend, 9));
  return {
    ...best, left, rx, ry, tuX: tuX[best.x], tuY: tuY[best.y],
    equal: rx != null && ry != null && Math.abs(rx - ry) <= EPS * Math.max(Math.abs(rx), Math.abs(ry)),
    budgetUsed: left <= TOL * income,
    totals: [tuX.slice(1), tuY.slice(1)],
  };
}
