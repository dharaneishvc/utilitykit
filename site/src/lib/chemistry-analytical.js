// Calibration (standard) curves for analytical chemistry. Pure: no DOM.

import { fail, mean, sum } from '../core/kit.js';

/** Numbers in `text` separated by spaces, commas, semicolons or new lines; `where` names the field in error messages. */
function numbersIn(text, where) {
  return String(text ?? '').split(/[\s,;]+/).filter(Boolean).map((token) => {
    const x = Number(token.replace(/[−–]/g, '-'));
    if (!Number.isFinite(x)) fail(`${where}: "${token.slice(0, 20)}" is not a number`);
    return x;
  });
}

/** "concentration, response" on each line → [[x, y], …]. */
export function parseStandards(text) {
  const pairs = [];
  String(text ?? '').split(/\r?\n/).forEach((line, i) => {
    if (!line.trim()) return;
    const pair = numbersIn(line, `Standards, line ${i + 1}`);
    if (pair.length !== 2) fail(`Standards, line ${i + 1}: enter two numbers, "concentration, response"`);
    pairs.push(pair);
  });
  return pairs;
}

export const parseResponses = (text) => numbersIn(text, 'Unknown responses');

const sig = (x) => +x.toPrecision(4);

/** y = m·x + b as text for the chosen fit. */
export function equationText(fit, m, b) {
  const tail = fit === 'origin' ? '' : ` ${b < 0 ? '−' : '+'} ${sig(Math.abs(b))}`;
  const x = fit === 'semilog' || fit === 'loglog' ? 'log₁₀(x)' : 'x';
  return `${fit === 'loglog' ? 'log₁₀(y)' : 'y'} = ${sig(m)}·${x}${tail}`;
}

/**
 * Least-squares calibration line: 'linear', 'origin' (y = m·x), 'semilog' (y vs log₁₀ x) or 'loglog' (log₁₀ y vs log₁₀ x).
 * Returns slope, intercept, R² (against the mean, so it is comparable between fits), residual SD, LOD and LOQ
 * (ICH Q2(R1): 3.3σ/m and 10σ/m, linear fits only) and `inverse(y)`, the concentration for a response.
 */
export function calibrate(points, fit = 'linear') {
  const n = points.length;
  if (n < 3) fail('Enter at least 3 standards (ICH Q2 recommends 5 or more)');
  if (n > 200) fail('Enter at most 200 standards');
  const logX = fit === 'semilog' || fit === 'loglog';
  const logY = fit === 'loglog';
  if (logX && points.some(([x]) => !(x > 0))) fail('A log fit needs every standard concentration above 0: remove the blank (0) standard');
  if (logY && points.some(([, y]) => !(y > 0))) fail('The log–log fit needs every standard response above 0');
  const X = points.map(([x]) => (logX ? Math.log10(x) : x));
  const Y = points.map(([, y]) => (logY ? Math.log10(y) : y));
  const through0 = fit === 'origin';
  const [mx, my] = [mean(X), mean(Y)];
  const [cx, cy] = through0 ? [0, 0] : [mx, my];
  const sxx = sum(X.map((x) => (x - cx) ** 2));
  if (!Number.isFinite(sxx)) fail('The standards are too large to fit: rescale the concentrations or responses');
  if (!(sxx > 0)) fail('The standards need at least two different concentrations');
  const slope = sum(X.map((x, i) => (x - cx) * (Y[i] - cy))) / sxx;
  if (!(Math.abs(slope) > 0)) fail('The fitted slope is zero: the response does not change with concentration');
  const intercept = through0 ? 0 : my - slope * mx;
  const sse = sum(Y.map((y, i) => (y - slope * X[i] - intercept) ** 2));
  const sst = sum(Y.map((y) => (y - my) ** 2));
  if (!(sst > 0)) fail('All standard responses are equal, so no curve can be fitted');
  const sd = Math.sqrt(sse / (n - (through0 ? 1 : 2)));
  const xs = points.map(([x]) => x);
  return {
    n, slope, intercept, sd,
    r2: 1 - sse / sst,
    lod: logX ? null : (3.3 * sd) / Math.abs(slope),
    loq: logX ? null : (10 * sd) / Math.abs(slope),
    min: Math.min(...xs),
    max: Math.max(...xs),
    inverse(y) {
      if (logY && !(y > 0)) return NaN;
      const t = ((logY ? Math.log10(y) : y) - intercept) / slope;
      return logX ? 10 ** t : t;
    },
  };
}
