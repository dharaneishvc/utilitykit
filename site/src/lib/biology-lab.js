// Bench calculations behind the biology lab tools: centrifuge, A260, qPCR, enzyme fits, DNA moles, thermal death. Pure: no DOM access.
import { fail, mean, sum } from '../core/kit.js';

/** An input that only some modes use: leaving it blank is a user error when the mode needs it. */
export const need = (value, what) => value ?? fail(`Enter ${what}`);

/** Round to `p` significant digits so results stay readable at any magnitude. */
export const sig = (x, p = 6) => Number(x.toPrecision(p));

// ---- Centrifuge ----

const G = 9.80665; // standard gravity, m/s²
export const RAD_PER_RPM = (2 * Math.PI) / 60;

/** Relative centrifugal force (×g), ω²r/g, at `rpm` for a rotor radius in cm (≈ 1.118×10⁻⁵ · r · rpm²). */
export const rcfFromRpm = (rpm, rCm) => ((rpm * RAD_PER_RPM) ** 2 * rCm) / (100 * G);

/** Speed in rpm that gives `rcf` (×g) at a rotor radius in cm. */
export const rpmFromRcf = (rcf, rCm) => Math.sqrt((rcf * 100 * G) / rCm) / RAD_PER_RPM;

// ---- A260 quantification ----

/** µg/mL (= ng/µL) per 1.0 A260 in a 1 cm path (Sambrook & Russell, Molecular Cloning, appendix 8). */
export const A260_FACTOR = { dsdna: 50, ssdna: 33, rna: 40 };

/** Concentration (µg/mL = ng/µL) from A260 read in a `path` cm cuvette after a `dilution`-fold dilution. */
export const nucleicConcentration = (a260, factor, dilution, path) => (a260 / path) * factor * dilution;

// Acceptable A260/A280 range: pure DNA reads about 1.8 and pure RNA about 2.0.
const RANGE_280 = { dsdna: [1.7, 2.0], ssdna: [1.7, 2.0], rna: [1.9, 2.1] };

/** Plain-language reading of an A260/A280 ratio for the given molecule. */
export function comment280(kind, ratio) {
  const range = RANGE_280[kind];
  if (!range) return 'Pure DNA reads about 1.8 and pure RNA about 2.0';
  const [low, high] = range.map((x) => x.toFixed(1));
  if (ratio < range[0]) return `Low (below ${low}): protein or phenol carry-over is likely`;
  if (ratio > range[1]) return `High (above ${high}): ${kind === 'rna' ? 'check the blank and the reading' : 'RNA contamination is possible'}`;
  return 'In the expected range for a pure sample';
}

/** Plain-language reading of an A260/A230 ratio. */
export const comment230 = (ratio) =>
  (ratio < 1.8 ? 'Low (below 1.8): salt, guanidine, phenol or carbohydrate carry-over is likely' : 'Acceptable (2.0–2.2 is expected)');

// ---- qPCR ----

/** Livak ΔΔCt: Ct of the target (t) and reference (r) gene in the sample (s) and the control (c). */
export function livak({ ts, rs, tc, rc }) {
  const dSample = ts - rs;
  const dControl = tc - rc;
  return { dSample, dControl, ddct: dSample - dControl, fold: 2 ** (dControl - dSample) };
}

/** Pfaffl ratio from the same Ct values; `et` and `er` are amplification factors per cycle (2 = 100 % efficient). */
export const pfaffl = ({ ts, rs, tc, rc }, et, er) => et ** (tc - ts) / er ** (rc - rs);

/** PCR efficiency (a fraction, 1 = 100 %) from the slope of a Ct against log₁₀(template) standard curve. */
export const efficiencyFromSlope = (slope) => 10 ** (-1 / slope) - 1;

// ---- Enzyme kinetics ----

/** Least-squares line through (xs, ys) with its R²; null when every x is the same. */
export function linearFit(xs, ys) {
  const mx = mean(xs);
  const my = mean(ys);
  const sxx = sum(xs.map((x) => (x - mx) ** 2));
  if (!(sxx > 0)) return null;
  const slope = sum(xs.map((x, i) => (x - mx) * (ys[i] - my))) / sxx;
  const intercept = my - slope * mx;
  const sst = sum(ys.map((y) => (y - my) ** 2));
  const sse = sum(ys.map((y, i) => (y - intercept - slope * xs[i]) ** 2));
  return { slope, intercept, r2: sst > 0 ? 1 - sse / sst : 1 };
}

/** Linearised Michaelis–Menten plots: the x and y of each point, and Vmax and Km from the fitted slope m and intercept b. */
export const KINETIC_PLOTS = {
  lb: { name: 'Lineweaver–Burk', x: (s) => 1 / s, y: (s, v) => 1 / v, vmax: (m, b) => 1 / b, km: (m, b) => m / b },
  eh: { name: 'Eadie–Hofstee', x: (s, v) => v / s, y: (s, v) => v, vmax: (m, b) => b, km: (m) => -m },
  hw: { name: 'Hanes–Woolf', x: (s) => s, y: (s, v) => s / v, vmax: (m) => 1 / m, km: (m, b) => b / m },
};

/** Parse "[S], v" lines into [[S, v], …] (at least 3 points, all positive). */
export function parseSubstrateVelocity(text) {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 3) fail('Enter at least 3 lines of "[S], v"');
  if (lines.length > 100) fail('Enter at most 100 data points');
  return lines.map((line, i) => {
    const pair = line.split(/[\s,;]+/).map((t) => Number(t.replace(/[−–]/g, '-')));
    if (pair.length !== 2 || !pair.every(Number.isFinite)) fail(`Line ${i + 1}: enter [S] and v as two numbers, e.g. "2.5, 31"`);
    if (!pair.every((x) => x > 0)) fail(`Line ${i + 1}: [S] and v must both be greater than 0`);
    return pair;
  });
}

/** Km, Vmax and the plot's R² for one linearisation ('lb', 'eh' or 'hw') of the [S], v points. */
export function fitKinetics(points, id) {
  const plot = KINETIC_PLOTS[id];
  const fit = linearFit(points.map(([s, v]) => plot.x(s, v)), points.map(([s, v]) => plot.y(s, v)));
  if (!fit) fail(`${plot.name}: the plotted points are all identical; use at least two different [S] values whose v is not proportional to [S]`);
  const km = plot.km(fit.slope, fit.intercept);
  const vmax = plot.vmax(fit.slope, fit.intercept);
  if (!(Number.isFinite(km) && Number.isFinite(vmax) && km > 0 && vmax > 0)) {
    fail(`${plot.name} gives a non-positive Km or Vmax: check that v rises with [S] and levels off`);
  }
  return { km, vmax, r2: fit.r2 };
}

// ---- DNA and RNA moles ----

const AVOGADRO = 6.02214076e23;

/** Average molar mass, g/mol per bp (dsDNA) or per nt (ssDNA, RNA). */
export const MOLAR_MASS = { dsdna: 660, ssdna: 330, rna: 340 };

export const pmolFromNg = (ng, len, perUnit) => (ng * 1000) / (perUnit * len);
export const ngFromPmol = (pmol, len, perUnit) => (pmol * perUnit * len) / 1000;
export const copiesFromPmol = (pmol) => pmol * 1e-12 * AVOGADRO;

/** Mass of insert (ng) for an insert:vector molar ratio, from the vector mass and both lengths. */
export const insertNg = (vectorNg, vectorLen, insertLen, ratio) => (ratio * vectorNg * insertLen) / vectorLen;

// ---- Thermal death time ----

/** Decimal reduction time D (time per tenfold kill) from survivor counts n0 → n after time t. */
export const dFromCounts = (n0, n, t) => t / Math.log10(n0 / n);

/** z-value (°C per tenfold change in D) from D₁ at T₁ and D₂ at T₂. */
export const zFromD = (d1, t1, d2, t2) => (t2 - t1) / Math.log10(d1 / d2);

/** Minutes at `tref` that one minute at `temp` is worth: 10^((T − T_ref)/z). */
export function lethalRate(temp, tref, z) {
  const rate = 10 ** ((temp - tref) / z);
  if (!(rate > 0 && rate < Infinity)) fail('These temperatures are too far apart for this z-value: check the inputs');
  return rate;
}
