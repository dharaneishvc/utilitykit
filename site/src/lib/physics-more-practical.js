// Practical-file helpers: least-squares graph fits and result-with-error calculations. Pure: no DOM access.

import { fail } from '../core/kit.js';
import { E_CHARGE } from './physics-core.js';
import { propagate } from './physics-measure.js';
import { sig } from './physics-more-core.js';

const FOUR_PI2 = 4 * Math.PI ** 2;
const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
const sup = (n) => String(n).replace(/./g, (c) => SUP[c]);
const need = (ok, msg) => ok || fail(msg);

// ---------- Least-squares line ----------

/** Ordinary least squares y = slope·x + intercept with errors in y only, standard errors and r². */
export function linearFit(xs, ys) {
  const n = xs.length;
  const mx = xs.reduce((a, x) => a + x, 0) / n;
  const my = ys.reduce((a, y) => a + y, 0) / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  xs.forEach((x, i) => {
    sxx += (x - mx) ** 2;
    sxy += (x - mx) * (ys[i] - my);
    syy += (ys[i] - my) ** 2;
  });
  if (!(sxx > 0)) fail('All the x values are the same, so no line can be fitted');
  const slope = sxy / sxx;
  // Exact readings leave about 1e-16 of rounding noise, which would show up as a tiny intercept, residual or error.
  const clean = (x, scale) => (Math.abs(x) <= 1e-12 * scale ? 0 : x);
  const intercept = clean(my - slope * mx, Math.max(Math.abs(my), Math.abs(slope * mx)));
  const fitted = xs.map((x) => intercept + slope * x);
  const residuals = ys.map((y, i) => clean(y - fitted[i], Math.max(Math.abs(y), Math.abs(fitted[i]))));
  const sse = residuals.reduce((a, r) => a + r * r, 0);
  const s = Math.sqrt(sse / (n - 2));
  return {
    n, slope, intercept, fitted, residuals, sse,
    r2: syy > 0 ? 1 - sse / syy : null,
    seSlope: s / Math.sqrt(sxx),
    seIntercept: s * Math.sqrt(1 / n + (mx * mx) / sxx),
  };
}

// ---------- Graph experiments ----------

const lengthScale = (unit) => (unit === 'cm' ? 0.01 : 1);

/**
 * Each experiment turns the typed readings into the (x, y) of a straight-line graph and reads the result off slope and intercept.
 * result(slope, intercept) is NaN when the graph cannot give a physical value.
 */
export const GRAPH_EXPERIMENTS = {
  line: {
    head: ['x', 'y'], slopeUnit: '', interceptUnit: '',
    map: ([x, y]) => [x, y],
    main: { label: 'Slope m', unit: '' },
    result: (m) => m,
    error: (f) => f.seSlope,
  },
  pendulum: {
    head: ['L (m)', 'T² (s²)'], slopeUnit: 's²/m', interceptUnit: 's²',
    map: ([L, t], { n, lunit }) => {
      need(L > 0 && t > 0, 'Pendulum readings: every length and every time must be positive');
      return [L * lengthScale(lunit), (t / n) ** 2];
    },
    main: { label: 'Acceleration due to gravity g = 4π²/slope', unit: 'm/s²' },
    problem: 'The slope of T² against L is not positive, so g cannot be found. Check that the columns are L and the time for n oscillations',
    result: (m) => (m > 0 ? FOUR_PI2 / m : NaN),
    error: (f) => (FOUR_PI2 * f.seSlope) / f.slope ** 2,
    extras: (f, { lunit }) => [
      { label: 'End correction e = intercept ÷ slope', value: sig((f.intercept / f.slope) / lengthScale(lunit)), unit: lunit, hint: 'the effective length is L + e' },
      { label: 'Length of a seconds pendulum, g ÷ π²', value: sig(FOUR_PI2 / f.slope / Math.PI ** 2), unit: 'm' },
    ],
  },
  ohm: {
    head: ['I (A)', 'V (V)'], slopeUnit: 'Ω', interceptUnit: 'V',
    map: ([I, V], { iunit }) => [I * (iunit === 'mA' ? 1e-3 : 1), V],
    main: { label: 'Resistance R = slope of V against I', unit: 'Ω' },
    problem: 'The slope of V against I is not positive, so R cannot be found. Check that the columns are I then V',
    result: (m) => (m > 0 ? m : NaN),
    error: (f) => f.seSlope,
  },
  lens: {
    head: ['1/u (cm⁻¹)', '1/v (cm⁻¹)'], slopeUnit: '', interceptUnit: 'cm⁻¹',
    map: ([u, v]) => {
      need(u > 0 && v > 0, 'Lens readings: u and v must be positive magnitudes of a real image');
      return [1 / u, 1 / v];
    },
    main: { label: 'Focal length f = 1/intercept', unit: 'cm' },
    problem: 'The intercept of 1/v against 1/u is not positive, so f cannot be found. Enter u then v as positive distances of a real image',
    result: (m, c) => (c > 0 ? 1 / c : NaN),
    error: (f) => f.seIntercept / f.intercept ** 2,
    extra: { head: 'f = uv/(u + v) (cm)', cell: (x, y) => 1 / (x + y) },
    extras: (f, _o, pts) => {
      const fs = pts.map(([x, y]) => 1 / (x + y));
      return [
        { label: 'Slope (ideally −1 for magnitudes)', value: sig(f.slope), hint: `± ${sig(f.seSlope, 2)}` },
        { label: 'Mean of f from each reading', value: sig(fs.reduce((a, b) => a + b, 0) / fs.length), unit: 'cm' },
      ];
    },
  },
  spring: {
    head: ['m (kg)', 'T² (s²)'], slopeUnit: 's²/kg', interceptUnit: 's²',
    map: ([m, t], { n }) => {
      need(m > 0 && t > 0, 'Spring readings: every mass and every time must be positive');
      return [m, (t / n) ** 2];
    },
    main: { label: 'Spring constant k = 4π²/slope', unit: 'N/m' },
    problem: 'The slope of T² against m is not positive, so k cannot be found. Check that the columns are m and the time for n oscillations',
    result: (m) => (m > 0 ? FOUR_PI2 / m : NaN),
    error: (f) => (FOUR_PI2 * f.seSlope) / f.slope ** 2,
    extras: (f) => [{ label: 'Effective mass of the spring mₛ = 3 × intercept ÷ slope', value: sig((3 * f.intercept) / f.slope), unit: 'kg', hint: 'T² = (4π²/k)(m + mₛ/3)' }],
  },
  photo: {
    head: ['ν (10¹⁴ Hz)', 'V₀ (V)'], slopeUnit: 'V per 10¹⁴ Hz', interceptUnit: 'V',
    map: ([nu, V0]) => {
      need(nu > 0, 'Photoelectric readings: the frequency must be positive');
      return [nu, V0];
    },
    main: { label: 'Planck constant h = e × slope', unit: 'J s', fmt: 'sci' },
    problem: 'The slope of V₀ against ν is not positive, so h cannot be found. Check that the columns are ν (in 10¹⁴ Hz) then V₀',
    result: (m) => (m > 0 ? E_CHARGE * m * 1e-14 : NaN),
    error: (f) => E_CHARGE * f.seSlope * 1e-14,
    extras: (f) => [
      { label: 'Work function φ = −intercept', value: sig(-f.intercept), unit: 'eV', hint: `± ${sig(f.seIntercept, 2)}` },
      { label: 'Threshold frequency ν₀ = −intercept ÷ slope', value: sig((-f.intercept / f.slope) * 1e14), unit: 'Hz', fmt: 'sci' },
    ],
  },
};

/** Fit one of the experiments. `rows` are the typed lines (two numbers each). */
export function fitExperiment(kind, rows, opts) {
  const exp = GRAPH_EXPERIMENTS[kind];
  const pts = rows.map((r) => exp.map(r, opts));
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const fit = linearFit(xs, ys);
  const value = exp.result(fit.slope, fit.intercept);
  if (!Number.isFinite(value)) fail(exp.problem);
  // Slope drawn between the two extreme points, as on graph paper.
  const lo = xs.indexOf(Math.min(...xs));
  const hi = xs.indexOf(Math.max(...xs));
  const slope2 = (ys[hi] - ys[lo]) / (xs[hi] - xs[lo]);
  const value2 = exp.result(slope2, ys[lo] - slope2 * xs[lo]);
  const head = [...exp.head, `Fitted ${exp.head[1]}`, 'Residual', ...(exp.extra ? [exp.extra.head] : [])];
  return {
    exp, fit, value, error: exp.error(fit), slope2, value2,
    extras: exp.extras ? exp.extras(fit, opts, pts) : [],
    table: {
      head,
      rows: pts.map(([x, y], i) => [sig(x), sig(y), sig(fit.fitted[i]), sig(fit.residuals[i]), ...(exp.extra ? [sig(exp.extra.cell(x, y))] : [])]),
    },
  };
}

// ---------- Result with percentage error ----------

const MM = 1e-3;
const CM = 1e-2;
const G = 9.8; // m/s², as in the lab manuals' Young's modulus and surface tension formulas

/**
 * Practical formulas with worst-case (maximum) errors. vars: [symbol, unit of the typed value];
 * powers: exponent of each quantity in the result (the effective exponent when the formula is not a pure product).
 */
export const ERROR_EXPERIMENTS = {
  density: {
    label: 'Density of a solid cylinder', vars: [['m', 'g'], ['d', 'cm'], ['l', 'cm']],
    unit: 'g/cm³', si: ['kg/m³', 1000], formula: 'ρ = 4m / (π d² l)',
    calc: ({ m, d, l }) => (4 * m) / (Math.PI * d * d * l),
    powers: () => ({ m: 1, d: -2, l: -1 }),
  },
  resistivity: {
    label: 'Resistivity of a wire', vars: [['R', 'Ω'], ['d', 'mm'], ['L', 'cm']],
    unit: 'Ω·m', formula: 'ρ = π d² R / (4 L)',
    calc: ({ R, d, L }) => (Math.PI * (d * MM) ** 2 * R) / (4 * L * CM),
    powers: () => ({ R: 1, d: 2, L: -1 }),
  },
  pendulum: {
    label: 'g by a simple pendulum', vars: [['L', 'cm'], ['t', 's']],
    unit: 'm/s²', formula: 'g = 4π² L / T², T = t / n',
    calc: ({ L, t }, { n }) => (FOUR_PI2 * L * CM) / (t / n) ** 2,
    powers: () => ({ L: 1, t: -2 }),
  },
  young: {
    label: 'Young’s modulus of a wire', vars: [['M', 'kg'], ['L', 'cm'], ['d', 'mm'], ['l', 'mm']],
    unit: 'N/m²', formula: 'Y = 4 M g L / (π d² l)',
    calc: ({ M, L, d, l }) => (4 * M * G * L * CM) / (Math.PI * (d * MM) ** 2 * l * MM),
    powers: () => ({ M: 1, L: 1, d: -2, l: -1 }),
  },
  tension: {
    label: 'Surface tension by capillary rise', vars: [['r', 'mm'], ['h', 'cm'], ['rho', 'g/cm³']],
    unit: 'N/m', formula: 'S = r h ρ g / 2',
    calc: ({ r, h, rho }) => (r * MM * h * CM * rho * 1000 * G) / 2,
    powers: () => ({ r: 1, h: 1, rho: 1 }),
  },
  sound: {
    label: 'Speed of sound by a resonance tube', vars: [['f', 'Hz'], ['l1', 'cm'], ['l2', 'cm']],
    unit: 'm/s', formula: 'v = 2 f (l₂ − l₁)',
    check: ({ l1, l2 }) => need(l2 > l1, 'The second resonance length l2 must be larger than the first, l1'),
    calc: ({ f, l1, l2 }) => 2 * f * (l2 - l1) * CM,
    powers: ({ l1, l2 }) => ({ f: 1, l1: -l1 / (l2 - l1), l2: l2 / (l2 - l1) }),
  },
  focal: {
    label: 'Focal length by u–v readings', vars: [['u', 'cm'], ['v', 'cm']],
    unit: 'cm', formula: '1/f = 1/u + 1/v, Δf = f² (Δu/u² + Δv/v²)',
    calc: ({ u, v }) => (u * v) / (u + v),
    powers: ({ u, v }) => ({ u: v / (u + v), v: u / (u + v) }),
  },
};

const subscripts = (s) => s.replace(/[₀-₉]/g, (c) => c.codePointAt(0) - 0x2080);

/** "symbol = value ± error" lines → { symbol: { x, dx } }; symbols are case-sensitive. */
export function parseQuantities(text, exp) {
  const template = exp.vars.map(([s, u]) => `${s} = value ± error (${u})`).join(', ');
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const out = {};
  lines.forEach((line, i) => {
    const eq = line.indexOf('=');
    const parts = line.slice(eq + 1).replace(/[−–]/g, '-').split(/±|\+\/-|\+-/);
    if (eq < 0 || parts.length !== 2 || !parts[0].trim() || !parts[1].trim()) fail(`Values, line ${i + 1}: write "symbol = value ± error", for example ${exp.vars[0][0]} = 30.2 ± 0.1`);
    const symbol = subscripts(line.slice(0, eq).trim().replace(/ρ/g, 'rho'));
    if (!exp.vars.some(([s]) => s === symbol)) fail(`Values, line ${i + 1}: "${symbol.slice(0, 20)}" is not used by this experiment. Enter ${template}`);
    if (symbol in out) fail(`Values: ${symbol} appears more than once`);
    const [x, dx] = parts.map((s) => Number(s.trim()));
    if (!(Number.isFinite(x) && x > 0)) fail(`Values, line ${i + 1}: the value of ${symbol} must be a positive number written without units (the unit is fixed: ${exp.vars.find(([s]) => s === symbol)[1]})`);
    if (!(Number.isFinite(dx) && dx >= 0)) fail(`Values, line ${i + 1}: the error of ${symbol} must be zero or a positive number`);
    out[symbol] = { x, dx };
  });
  const missing = exp.vars.map(([s]) => s).filter((s) => !(s in out));
  if (missing.length) fail(`Values: add ${missing.join(', ')}. This experiment needs ${template}`);
  return out;
}

/** Error to one significant figure (two when it starts with 1) and the value rounded to the same decimal place. */
export function plusMinus(x, dx) {
  if (!(dx > 1e-12 * Math.abs(x))) return `${sig(x)} ± 0`;
  const roundTo = (a, dec) => (dec >= 0 ? Number(a.toFixed(dec)) : Math.round(a / 10 ** -dec) * 10 ** -dec);
  const write = (scale) => {
    const [v, e] = [x / 10 ** scale, dx / 10 ** scale];
    const lead = Math.floor(Math.log10(e));
    let dec = (Math.floor(e / 10 ** lead) === 1 ? 2 : 1) - 1 - lead;
    if (roundTo(e, dec) >= 10 ** (lead + 1)) dec -= 1; // 0.096 rounds up to 0.1
    const text = (a) => (dec >= 0 ? roundTo(a, dec).toFixed(dec) : String(roundTo(a, dec)));
    return { v: roundTo(v, dec), body: `${text(v)} ± ${text(e)}` };
  };
  let scale = x !== 0 && (Math.abs(x) >= 1e6 || Math.abs(x) < 1e-3) ? Math.floor(Math.log10(Math.abs(x))) : 0;
  let out = write(scale);
  if (scale && Math.abs(out.v) >= 10) out = write(++scale); // 9.98 rounds up to 10.0
  return scale ? `(${out.body}) × 10${sup(scale)}` : out.body;
}

/** Value, maximum error and the share of each quantity in the relative error. */
export function resultError(kind, text, opts) {
  const exp = ERROR_EXPERIMENTS[kind];
  const q = parseQuantities(text, exp);
  const x = Object.fromEntries(exp.vars.map(([s]) => [s, q[s].x]));
  exp.check?.(x);
  const value = exp.calc(x, opts);
  need(Number.isFinite(value) && value > 0, 'These values give no finite result');
  const powers = exp.powers(x);
  // Only parts and rel are used: propagate() multiplies the powers into a product that is meaningless for the effective exponents.
  const { parts, rel } = propagate('power', exp.vars.map(([s]) => ({ x: x[s], dx: q[s].dx, p: powers[s] })));
  const peak = rel > 0 && parts.length > 1 ? parts.indexOf(Math.max(...parts)) : -1;
  return {
    exp, value, abs: value * rel, rel,
    rows: exp.vars.map(([s, unit], i) => [`${s} (${unit})`, sig(x[s]), sig(q[s].dx), sig(powers[s], 3), rel > 0 ? sig((100 * parts[i]) / rel, 3) : 0, i === peak ? '◄ largest' : '']),
  };
}
