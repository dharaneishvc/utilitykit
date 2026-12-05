// Power-system maths for the electrical tools: two-wattmeter method, per-unit and fault levels and
// sequence-network faults. Pure: no DOM access.
import { fail, sum } from '../core/kit.js';
import { parseNumber } from '../core/expr.js';
import { C, cadd, cmul, cabs, cpolar } from './math-num.js';
import { csvLines } from './electrical-power-input.js';

const SQRT3 = Math.sqrt(3);
const ONE = C(1);

export const degrees = (rad) => (rad * 180) / Math.PI;

/** [magnitude, angle in degrees] of a complex number. */
export const polar = (z) => [cabs(z), degrees(Math.atan2(z.im, z.re))];

// ---- Two-wattmeter method ----

/** Power, reactive power, apparent power, power factor and load angle (positive = lagging) from the two readings. */
export function twoWattmeter(w1, w2) {
  const p = w1 + w2;
  const q = SQRT3 * (w1 - w2);
  const s = Math.hypot(p, q);
  if (!(s > 0)) fail('Both readings are zero: there is no load to analyse');
  if (p < 0) fail('W1 + W2 is negative: reverse the wattmeter connections, or the load is returning power');
  return { p, q, s, pf: p / s, phi: degrees(Math.atan2(q, p)) };
}

/** The two readings for total power `p` at power factor `pf`; W1 is the larger one for a lagging load. */
export function wattmeterReadings(p, pf, leading) {
  const phi = Math.acos(pf) * (leading ? -1 : 1);
  const k = p / (SQRT3 * pf);
  const clean = (w) => (Math.abs(w) < 1e-9 * p ? 0 : w);
  return [clean(k * Math.cos(Math.PI / 6 - phi)), clean(k * Math.cos(Math.PI / 6 + phi))];
}

/** Line current and the equivalent star resistance and reactance per phase of a balanced load at line voltage `vl`. */
export function equivalentStar({ p, q, s }, vl) {
  const k = (vl * vl) / (s * s);
  return { i: s / (SQRT3 * vl), r: p * k, x: q * k };
}

// ---- Per-unit system and fault levels ----

/** Reactance on a new MVA and kV base: X × (S_new / S_old) × (V_old / V_new)². */
export const rebase = (x, sOld, vOld, sNew, vNew) => x * (sNew / sOld) * (vOld / vNew) ** 2;

export const baseOhms = (kv, mva) => (kv * kv) / mva;
export const baseKa = (mva, kv) => mva / (SQRT3 * kv);

/** Parse "name, MVA, %X" lines (the name is optional); `label` starts every error message. */
export function parseElements(text, label) {
  return csvLines(text, label, 50).map((cells, i) => {
    const [mva, x] = [parseNumber(cells.at(-2)), parseNumber(cells.at(-1).replace(/\s*%$/, ''))]; // "15%" would otherwise read as 0.15
    const where = `${label}, line ${i + 1}`;
    if (!Number.isFinite(mva) || !Number.isFinite(x)) fail(`${where}: use "name, MVA, %X", for example G1, 50, 15`);
    if (!(mva > 0)) fail(`${where}: the MVA rating must be greater than 0`);
    if (x < 0) fail(`${where}: the reactance cannot be negative`);
    return { name: cells.slice(0, -2).join(', ').slice(0, 30) || `Element ${i + 1}`, mva, x };
  });
}

/** Fault level at a bus: parallel sources feeding series elements, all converted to the MVA base `sBase`. */
export function busFault({ parallel, series, sBase, vBus }) {
  const onBase = (e) => ({ ...e, pu: (e.x / 100) * (sBase / e.mva) });
  const sources = parallel.map(onBase);
  const chain = series.map(onBase);
  if (!sources.length) fail('Enter at least one source in parallel');
  if (sources.some((e) => e.pu === 0)) fail('A source with 0% reactance would give an infinite fault level');
  const xSources = 1 / sum(sources.map((e) => 1 / e.pu));
  const xTotal = xSources + sum(chain.map((e) => e.pu));
  const mva = sBase / xTotal;
  return { sources, chain, xSources, xTotal, mva, ka: baseKa(mva, vBus), pu: 1 / xTotal };
}

// Sequence currents [positive, negative, zero] in pu for each fault type (prefault voltage 1 pu).
const SEQUENCE = {
  lll: ({ z1, zf }) => [1 / (z1 + zf), 0, 0],
  slg: ({ z1, z2, z0, zf }) => {
    const i = 1 / (z0 + z1 + z2 + 3 * zf);
    return [i, i, i];
  },
  ll: ({ z1, z2, zf }) => {
    const i = 1 / (z1 + z2 + zf);
    return [i, -i, 0];
  },
  dlg: ({ z1, z2, z0, zf }) => {
    const z0f = z0 + 3 * zf;
    const i1 = 1 / (z1 + (z2 * z0f) / (z2 + z0f));
    return [i1, (-i1 * z0f) / (z2 + z0f), (-i1 * z2) / (z2 + z0f)];
  },
};

const A = cpolar(1, (2 * Math.PI) / 3);
const A2 = cpolar(1, (4 * Math.PI) / 3);

/** The current that is quoted as "the fault current" for each type: faulted phase, phase b, or the earth current. */
const FAULT_CURRENT = {
  lll: (r) => cabs(r.a),
  slg: (r) => cabs(r.a),
  ll: (r) => cabs(r.b),
  dlg: (r) => 3 * cabs(r.c0),
};

/**
 * Sequence and phase currents (complex, pu) of a reactance-only network: z1, z2, z0 and the fault
 * impedance zf are reactances in pu. Phase a is faulted; the line faults involve phases b and c.
 */
export function sequenceFault(type, z) {
  const [i1, i2, i0] = SEQUENCE[type](z);
  const [c1, c2, c0] = [i1, i2, i0].map((i) => C(0, -i)); // a reactive network: every current lags Va by 90°
  const phase = (k1, k2) => cadd(cadd(c0, cmul(k1, c1)), cmul(k2, c2));
  const out = { c1, c2, c0, a: phase(ONE, ONE), b: phase(A2, A), c: phase(A, A2) };
  return { ...out, current: FAULT_CURRENT[type](out) };
}
