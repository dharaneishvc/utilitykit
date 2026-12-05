// Acid–base equilibria for the buffer and titration tools: proton-ladder maths, buffer recipes, titration curves. Pure: no DOM.

import { fail } from '../core/kit.js';
import { bisect } from './chemistry-equilibrium.js';

const KW = 1e-14; // at 25 °C
const SUB = '₀₁₂₃₄₅₆₇₈₉';

/** "Na2HPO4" → "Na₂HPO₄" (hydrate counts such as ·2H₂O keep their size). */
export const subscripts = (formula) => formula.replace(/([A-Za-z)\]])(\d+)/g, (_, el, n) => el + [...n].map((c) => SUB[c]).join(''));

/**
 * Mean and variance of the number of protons lost per molecule at `ph`, for the stepwise pKa values of a (poly)protic acid.
 * Species weights relative to the fully protonated form are 10^Σ(pH − pKₖ).
 */
export function protonLadder(pkas, ph) {
  const w = [1];
  let s = 0;
  for (const pk of pkas) w.push(10 ** (s += ph - pk));
  const total = w.reduce((a, x) => a + x, 0);
  const mean = w.reduce((a, x, i) => a + i * x, 0) / total;
  return { mean, variance: w.reduce((a, x, i) => a + x * (i - mean) ** 2, 0) / total };
}

// ---------- Buffer recipes ----------

// pKa at 25 °C (Good et al. 1966, CRC Handbook, supplier tables; values differ by ±0.1 between sources).
// `from` and `to` count the protons lost, from the most protonated species, by the acid form and by the base form that are weighed out.
const good = (id, name, pka, acid, sodium) => ({ id, name, pkas: [pka], from: 0, to: 1, acid: [`${name} (free acid)`, acid], base: [`${name} sodium salt`, sodium] });

export const BUFFERS = [
  { id: 'acetate', name: 'Acetate', pkas: [4.76], from: 0, to: 1, acid: ['Acetic acid', 'CH3COOH'], base: ['Sodium acetate', 'CH3COONa'] },
  { id: 'citrate', name: 'Citrate', pkas: [3.13, 4.76, 6.4], from: 0, to: 3, acid: ['Citric acid monohydrate', 'C6H8O7·H2O'], base: ['Trisodium citrate dihydrate', 'Na3C6H5O7·2H2O'] },
  good('mes', 'MES', 6.1, 'C6H13NO4S', 'C6H12NNaO4S'),
  { id: 'pipes', name: 'PIPES', pkas: [2.67, 6.76], from: 0, to: 2, acid: ['PIPES (free acid)', 'C8H18N2O6S2'], base: ['PIPES disodium salt', 'C8H16N2Na2O6S2'] },
  { id: 'phosphate', name: 'Phosphate', pkas: [2.15, 7.21, 12.33], from: 1, to: 2, acid: ['Sodium dihydrogen phosphate (anhydrous)', 'NaH2PO4'], base: ['Disodium hydrogen phosphate (anhydrous)', 'Na2HPO4'] },
  good('mops', 'MOPS', 7.14, 'C7H15NO4S', 'C7H14NNaO4S'),
  good('hepes', 'HEPES', 7.48, 'C8H18N2O4S', 'C8H17N2NaO4S'),
  { id: 'tris', name: 'Tris', pkas: [8.07], from: 0, to: 1, acid: ['Tris hydrochloride', 'C4H11NO3·HCl'], base: ['Tris base', 'C4H11NO3'] },
  good('tricine', 'Tricine', 8.05, 'C6H13NO5', 'C6H12NNaO5'),
  good('bicine', 'Bicine', 8.26, 'C6H13NO4', 'C6H12NNaO4'),
  good('ches', 'CHES', 9.5, 'C8H17NO3S', 'C8H16NNaO3S'),
  good('caps', 'CAPS', 10.4, 'C9H19NO3S', 'C9H18NNaO3S'),
  { id: 'carbonate', name: 'Carbonate–bicarbonate', pkas: [6.35, 10.33], from: 1, to: 2, acid: ['Sodium bicarbonate', 'NaHCO3'], base: ['Sodium carbonate (anhydrous)', 'Na2CO3'] },
];

/**
 * Split a buffer of total strength `conc` (mM) and volume `vol` (mL) between its acid and base forms at `ph`.
 * The mean number of protons lost at that pH fixes the base fraction (this is Henderson–Hasselbalch for one pKa).
 * Capacity β = 2.303·C·Var(protons lost) in mol L⁻¹ pH⁻¹.
 */
export function bufferRecipe({ pkas, from, to }, ph, conc, vol) {
  const { mean, variance } = protonLadder(pkas, ph);
  const base = (mean - from) / (to - from);
  if (!(base >= 0 && base <= 1)) {
    fail(`These two forms cannot reach pH ${ph}: it is ${base < 0 ? 'lower' : 'higher'} than the pure ${base < 0 ? 'acid' : 'base'} form gives. Pick a buffer with a pKa nearer the pH, or adjust with strong ${base < 0 ? 'acid' : 'base'}.`);
  }
  const mmol = (conc * vol) / 1000;
  return {
    base,
    ratio: base / (1 - base),
    acidMmol: mmol * (1 - base),
    baseMmol: mmol * base,
    capacity: (Math.LN10 * conc * variance) / 1000,
    nearest: pkas.reduce((a, b) => (Math.abs(b - ph) < Math.abs(a - ph) ? b : a)),
  };
}

// ---------- Titration curves ----------

export const STRONG_ACID = -10; // pKa that makes an acid fully dissociated
export const STRONG_BASE = 24; // pKa of the conjugate acid of a fully protonated (never deprotonated) base such as NaOH

// Colour-change ranges (pH) of the standard indicators.
export const INDICATORS = [['Methyl orange', 3.1, 4.4], ['Methyl red', 4.4, 6.2], ['Bromothymol blue', 6.0, 7.6], ['Phenolphthalein', 8.2, 10.0]];

/** The indicator whose colour-change range contains `ph` (the one with the nearest middle if two do), or undefined. */
export function indicatorFor(ph) {
  const mid = ([, lo, hi]) => Math.abs(ph - (lo + hi) / 2);
  return INDICATORS.filter(([, lo, hi]) => ph >= lo && ph <= hi).sort((a, b) => mid(a) - mid(b))[0];
}

/**
 * pH after adding `v` mL of strong titrant (ct mol/L) to `v0` mL of analyte (c0 mol/L), from the exact charge balance.
 * `base` false: acid with stepwise pKa values `pkas` titrated with strong base; true: base whose conjugate acid has pKa `pkas[0]`, titrated with strong acid.
 */
export function titrationPH({ base, pkas }, c0, v0, ct, v) {
  const total = v0 + v;
  const ca = (c0 * v0) / total;
  const cb = (ct * v) / total;
  const balance = (p) => {
    const h = 10 ** -p;
    const lost = protonLadder(pkas, p).mean;
    return base ? ca * (1 - lost) + h - KW / h - cb : cb + h - KW / h - ca * lost;
  };
  return bisect((p) => -balance(p), -2, 16, 100);
}

/**
 * Titration curve: starting pH, every equivalence point (pH, half-equivalence pH, pH jump over ±0.1 %) and a table of
 * [volume mL, pH, stage] rows on a grid of `step` mL, widened when that would need more than `maxRows` rows.
 */
export function titrationCurve(system, { c0, v0, ct, step }, maxRows = 50) {
  const ph = (v) => titrationPH(system, c0, v0, ct, v);
  const n = system.pkas.length;
  const veq = (c0 * v0) / ct;
  const vmax = (n + 1) * veq;
  const h = vmax / step > maxRows ? vmax / maxRows : step;
  const stages = new Map();
  for (let i = 0; i * h <= vmax * (1 + 1e-9); i++) stages.set(i * h, i ? '' : 'Start');
  const mark = (v, label) => {
    const same = [...stages.keys()].find((k) => Math.abs(k - v) < h * 1e-6);
    stages.set(same ?? v, label);
  };
  for (let k = 1; k <= n; k++) {
    if (!system.strong) mark((k - 0.5) * veq, n > 1 ? `Half-equivalence ${k} (pH ≈ pKa${SUB[k]})` : 'Half-equivalence (pH ≈ pKa)');
    mark(k * veq, n > 1 ? `Equivalence point ${k}` : 'Equivalence point');
  }
  return {
    start: ph(0),
    points: Array.from({ length: n }, (_, i) => {
      const volume = (i + 1) * veq;
      return { volume, ph: ph(volume), half: ph(volume - veq / 2), jump: [ph(0.999 * volume), ph(1.001 * volume)] };
    }),
    rows: [...stages].sort((a, b) => a[0] - b[0]).map(([v, label]) => [v, ph(v), label]),
  };
}
