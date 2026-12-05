// Powder flow, tablet weight variation and friability for pharmaceutics practicals. Pure: no DOM access.
import { sum } from '../core/kit.js';

const EPS = 1e-9; // a value exactly on a limit is inside it

export const FLOW_CLASSES = ['Excellent', 'Good', 'Fair', 'Passable', 'Poor', 'Very poor', 'Very, very poor'];

// Upper bound of each class (USP <1174>); anything above the last bound is "very, very poor".
export const FLOW_SCALES = {
  carr: [10, 15, 20, 25, 31, 37],
  hausner: [1.11, 1.18, 1.25, 1.34, 1.45, 1.59],
  angle: [30, 35, 40, 45, 55, 65],
};

/** Index into FLOW_CLASSES for a Carr index, Hausner ratio or angle of repose. */
export const flowIndex = (scale, x) => {
  const i = FLOW_SCALES[scale].findIndex((bound) => x <= bound + EPS);
  return i < 0 ? FLOW_CLASSES.length - 1 : i;
};

/** One row per flow class with the upper bound of each scale. */
export const flowTable = () => FLOW_CLASSES.map((name, i) => [name, ...Object.values(FLOW_SCALES).map((s) => s[i] ?? `above ${s[i - 1]}`)]);

export const carrIndex = (bulk, tapped) => ((tapped - bulk) / tapped) * 100;
export const hausnerRatio = (bulk, tapped) => tapped / bulk;
export const reposeAngle = (height, radius) => (Math.atan2(height, radius) * 180) / Math.PI;
export const porosity = (bulk, ttrue) => (1 - bulk / ttrue) * 100;

// Allowed deviation (%) of a single tablet from the average weight (mg).
export const WEIGHT_LIMITS = {
  ip: (mean) => (mean <= 80 ? 10 : mean < 250 ? 7.5 : 5),
  usp: (mean) => (mean <= 130 ? 10 : mean <= 324 ? 7.5 : 5),
};

/** Deviation of each weight from the mean; passes when at most two are outside the limit and none beyond twice it. */
export function weightVariation(weights, limitOf) {
  const n = weights.length;
  const mean = sum(weights) / n;
  const limit = limitOf(mean);
  const dev = weights.map((w) => ((w - mean) / mean) * 100);
  const sd = Math.sqrt(sum(weights.map((w) => (w - mean) ** 2)) / (n - 1));
  const outside = dev.filter((d) => Math.abs(d) > limit + EPS).length;
  const beyond = dev.filter((d) => Math.abs(d) > 2 * limit + EPS).length;
  return { n, mean, sd, limit, dev, outside, beyond, pass: outside <= 2 && beyond === 0 };
}

export const friability = (before, after) => ((before - after) / before) * 100;
export const friabilityPasses = (loss, limit) => loss <= limit + EPS;
