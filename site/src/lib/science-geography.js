// Practical indices of human geography: nearest-neighbour analysis, rank-size rule and primacy, location quotient and the gravity model. Pure: no DOM access.
import { mean, sum } from '../core/kit.js';

/** Highest nearest-neighbour index R: a perfect hexagonal pattern (Clark and Evans 1954). */
export const MAX_R = 2 * Math.sqrt(2 / Math.sqrt(3));
/** Two-tailed 5% limit of the z statistic. */
const Z_LIMIT = 1.96;
/** Primacy values the rank-size rule predicts: P1 ÷ P2 = 2 and P1 ÷ (P2 + P3 + P4) = 12/13. */
export const RULE_TWO_CITY = 2;
export const RULE_FOUR_CITY = 1 / (1 / 2 + 1 / 3 + 1 / 4);

/** Clark and Evans (1954) statistics for `n` points in `area` with observed mean nearest-neighbour distance `observed`; the expected distance of a random pattern is 1 / (2√density). */
export function nearestNeighbour(n, area, observed) {
  const density = n / area;
  const expected = 1 / (2 * Math.sqrt(density));
  const se = 0.26136 / Math.sqrt(n * density);
  const z = (observed - expected) / se;
  return { density, expected, se, r: observed / expected, z, pattern: z <= -Z_LIMIT ? 'clustered' : z >= Z_LIMIT ? 'regular' : 'random' };
}

/**
 * Rank-size analysis of city populations in any order: the ranked list with the population the rule P1 ÷ rank expects, the two- and four-city primacy indices
 * (the latter needs 4 cities) and the exponent q of the least-squares line ln P = ln P1 − q·ln rank (q = 1 is the rank-size rule).
 */
export function rankSize(pops) {
  const sorted = [...pops].sort((a, b) => b - a);
  const [p1, p2, p3, p4] = sorted;
  const x = sorted.map((_, i) => Math.log(i + 1));
  const y = sorted.map((p) => Math.log(p));
  const [mx, my] = [mean(x), mean(y)];
  const slope = sum(x.map((v, i) => (v - mx) * (y[i] - my))) / sum(x.map((v) => (v - mx) ** 2));
  return {
    rows: sorted.map((pop, i) => [i + 1, pop, p1 / (i + 1), (pop * (i + 1)) / p1]),
    primacy: p1 / p2,
    fourCity: sorted.length >= 4 ? p1 / (p2 + p3 + p4) : null,
    exponent: -slope,
  };
}

/** Location quotient (regional share of an activity ÷ national share) and the regional amount above what the national share would give. */
export function locationQuotient(local, localTotal, national, nationalTotal) {
  const [localShare, nationalShare] = [local / localTotal, national / nationalTotal];
  return { lq: localShare / nationalShare, localShare, nationalShare, excess: local - localTotal * nationalShare };
}

/**
 * Gravity-model interaction k·P1·P2 ÷ d^b (Stewart 1948) and the breaking point where the pull P ÷ d^b of both centres is equal.
 * With b = 2 this is Reilly's law (1931): the breaking point lies d ÷ (1 + √(P small ÷ P large)) from the larger centre.
 */
export function gravity(p1, p2, dist, b, k) {
  const [large, small] = p1 >= p2 ? [p1, p2] : [p2, p1];
  const fromLarger = dist / (1 + (small / large) ** (1 / b));
  return { interaction: (k * p1 * p2) / dist ** b, fromLarger, fromSmaller: dist - fromLarger };
}
