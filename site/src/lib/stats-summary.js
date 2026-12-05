// Small helpers shared by the advanced statistics modules. Pure: no DOM access.
import { sum, mean } from '../core/kit.js';

/** Sum of squared deviations from the mean. */
export const ss = (xs) => {
  const m = mean(xs);
  return sum(xs.map((x) => (x - m) ** 2));
};

/** Sample standard deviation (n − 1 divisor); NaN for fewer than two values. */
export const sampleSd = (xs) => Math.sqrt(ss(xs) / (xs.length - 1));

/** Trimmed non-empty lines of a text area. */
export const lines = (text) => String(text).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

/** Shorten user text for error messages. */
export const clip = (s, max = 40) => (s.length > max ? `${s.slice(0, max)}…` : s);
