// Elemental analysis of organic compounds (NCERT Class 11, Organic Chemistry: Some Basic Principles and Techniques):
// Liebig, Dumas, Kjeldahl and Carius calculations with the rounded whole-number atomic masses used in NCERT. Pure: no DOM.

import { fail } from '../core/kit.js';
import { WHOLE_MASS, formulaMass, pretty } from './chemistry-ions.js';

const STP = { t: 273, p: 760 };
const N2_STP_ML = 22400;
const MIN_PERCENT = 0.5;

const sig = (x, digits = 4) => +x.toPrecision(digits);
const show = (x) => String(sig(x));
export const ratioText = (xs) => xs.map(show).join(' : ');
const percentOf = (part, whole) => (part / whole) * 100;

/** Carbon from the CO₂ and hydrogen from the H₂O collected (Liebig's combustion method). */
export function liebig(sample, co2, h2o) {
  const cMass = (WHOLE_MASS.C / formulaMass('CO2')) * co2;
  const hMass = ((2 * WHOLE_MASS.H) / formulaMass('H2O')) * h2o;
  const c = percentOf(cMass, sample);
  const h = percentOf(hMass, sample);
  return {
    c, h,
    steps: [
      ['Carbon in the CO₂', `12 ÷ 44 × ${show(co2)} g`, `${show(cMass)} g`],
      ['Percentage of carbon', `${show(cMass)} ÷ ${show(sample)} × 100`, `${show(c)}%`],
      ['Hydrogen in the H₂O', `2 ÷ 18 × ${show(h2o)} g`, `${show(hMass)} g`],
      ['Percentage of hydrogen', `${show(hMass)} ÷ ${show(sample)} × 100`, `${show(h)}%`],
    ],
  };
}

/** Oxygen as 100 − %C − %H − the other elements; a small overshoot from rounding counts as none. */
export function oxygenByDifference(c, h, others) {
  const o = 100 - c - h - others;
  if (o < -MIN_PERCENT) fail('Carbon, hydrogen and the other elements add up to more than 100%: check the masses and the sample weight');
  return Math.max(0, o);
}

/** Volume of gas at STP from p₁V₁/T₁ = p₂V₂/T₂, with the aqueous tension taken off the atmospheric pressure. */
export const volumeAtStp = (v, { t, p, aq }) => (v * (p - aq) * STP.t) / (t * STP.p);

/** Nitrogen from the volume of N₂ (Dumas): 28 g of N₂ occupy 22400 mL at STP. `gas` is { t, p, aq }, or null when V is already at STP. */
export function dumas(sample, v, gas) {
  const stp = gas ? volumeAtStp(v, gas) : v;
  const nMass = (2 * WHOLE_MASS.N * stp) / N2_STP_ML;
  const n = percentOf(nMass, sample);
  return {
    n, stp, nMass,
    steps: [
      ...(gas ? [['Volume of N₂ at STP', `${show(v)} × (${show(gas.p)} − ${show(gas.aq)}) × ${STP.t} ÷ (${show(gas.t)} × ${STP.p}) mL`, `${show(stp)} mL`]] : []),
      ['Nitrogen in the sample', `28 ÷ 22400 × ${show(stp)} g`, `${show(nMass)} g`],
      ['Percentage of nitrogen', `${show(nMass)} ÷ ${show(sample)} × 100`, `${show(n)}%`],
    ],
  };
}

/** Nitrogen from the acid neutralised by the ammonia (Kjeldahl): %N = 1.4 × N × V ÷ m. */
export function kjeldahl(sample, normality, acidMl) {
  const meq = normality * acidMl;
  const nMass = (WHOLE_MASS.N * meq) / 1000;
  const n = percentOf(nMass, sample);
  return {
    n, meq, nMass,
    steps: [
      ['Acid neutralised by the ammonia', `${show(normality)} N × ${show(acidMl)} mL`, `${show(meq)} milli-equivalents`],
      ['Nitrogen in the sample', `14 × ${show(meq)} ÷ 1000 g`, `${show(nMass)} g`],
      ['Percentage of nitrogen', `${show(nMass)} ÷ ${show(sample)} × 100 (= 1.4 × N × V ÷ m)`, `${show(n)}%`],
    ],
  };
}

/** The precipitate weighed in the Carius method for each element, and how many atoms of the element it holds. */
export const PRECIPITATES = {
  Cl: { name: 'Chlorine', salt: 'AgCl', atoms: 1 },
  Br: { name: 'Bromine', salt: 'AgBr', atoms: 1 },
  I: { name: 'Iodine', salt: 'AgI', atoms: 1 },
  S: { name: 'Sulphur', salt: 'BaSO4', atoms: 1 },
  P: { name: 'Phosphorus', salt: 'Mg2P2O7', atoms: 2 },
};

/** Halogen, sulphur or phosphorus from the mass of its precipitate (Carius method). */
export function carius(sample, element, precipitate) {
  const { name, salt, atoms } = PRECIPITATES[element];
  const saltMass = formulaMass(salt);
  const part = ((atoms * WHOLE_MASS[element]) / saltMass) * precipitate;
  const percent = percentOf(part, sample);
  return {
    percent, part, name, salt,
    steps: [
      [`${name} in the ${pretty(salt)}`, `${atoms > 1 ? `${atoms} × ` : ''}${WHOLE_MASS[element]} ÷ ${show(saltMass)} × ${show(precipitate)} g`, `${show(part)} g`],
      [`Percentage of ${name.toLowerCase()}`, `${show(part)} ÷ ${show(sample)} × 100`, `${show(percent)}%`],
    ],
  };
}

/** Is x close enough to a whole number? Multipliers 1 to 4 allow 0.1 (1% for large counts); 5 and 6 need a closer fit of 0.05. */
const nearWhole = (x, multiplier) => Math.abs(x - Math.round(x)) <= (multiplier <= 4 ? Math.max(0.1, 0.01 * Math.round(x)) : 0.05);

/** Simplest whole-number mole ratio of the elements present (those at 0.5% or more), found by multiplying by 1 to 6, and the empirical formula. */
export function empirical(percents) {
  const elements = Object.keys(percents).filter((el) => percents[el] >= MIN_PERCENT);
  if (!elements.length) fail('No carbon, hydrogen or oxygen was found, so there is no formula to work out');
  const moles = elements.map((el) => percents[el] / WHOLE_MASS[el]);
  const ratio = moles.map((m) => m / Math.min(...moles));
  for (let multiplier = 1; multiplier <= 6; multiplier++) {
    const whole = ratio.map((r) => r * multiplier);
    if (!whole.every((w) => nearWhole(w, multiplier))) continue;
    const counts = whole.map(Math.round);
    return {
      elements, moles, ratio, counts, multiplier,
      formula: pretty(elements.map((el, i) => el + (counts[i] > 1 ? counts[i] : '')).join('')),
      mass: elements.reduce((sum, el, i) => sum + counts[i] * WHOLE_MASS[el], 0),
    };
  }
  return { elements, moles, ratio, counts: null, multiplier: null, formula: null, mass: null };
}

/** The working for the mole ratio and empirical formula, as table rows. */
export function ratioSteps(percents, e) {
  return [
    ['Moles in 100 g', e.elements.map((el) => `${show(percents[el])} ÷ ${WHOLE_MASS[el]}`).join(' : '), ratioText(e.moles)],
    ['Divide by the smallest', `÷ ${show(Math.min(...e.moles))}`, ratioText(e.ratio)],
    ...(e.multiplier > 1 ? [['Multiply to get whole numbers', `× ${e.multiplier}`, ratioText(e.counts)]] : []),
    ['Empirical formula', e.formula ?? 'the ratio is not close to whole numbers', e.formula ? `mass ${show(e.mass)} u` : '—'],
  ];
}
