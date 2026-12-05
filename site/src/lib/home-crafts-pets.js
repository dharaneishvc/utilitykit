// Aquarium water care (water changes, salt mix, heater and filter) and daily pet energy needs. Pure: no DOM.

import { fail } from '../core/kit.js';

const EPS = 1e-9;

/** Nitrate (mg/L) after `n` changes, each replacing `fraction` of the water with tap water holding `tap` mg/L: it tends to the tap level. */
export const nitrateAfter = (c0, tap, fraction, n) => tap + (c0 - tap) * (1 - fraction) ** n;

/** Whole number of changes that bring nitrate from `c0` down to `goal` (0 when it is there already). */
export function changesNeeded(c0, tap, goal, fraction) {
  if (c0 <= goal) return 0;
  if (goal < tap || (goal === tap && fraction < 1)) {
    fail(`Water changes only bring nitrate down towards the tap-water level (${tap} mg/L): set a goal above it, or use water with less nitrate`);
  }
  if (fraction >= 1) return 1;
  return Math.ceil(Math.log((goal - tap) / (c0 - tap)) / Math.log(1 - fraction) - EPS);
}

/** Salinity in ppt from the specific gravity read at 25 °C (35 ppt is SG 1.0264). */
export const salinityPpt = (sg) => 1326 * (sg - 1);

export const HEATERS = [25, 50, 75, 100, 150, 200, 250, 300, 400];

/** Heater power to hold `rise` °C above the room: 0.10 W per litre per °C in a hooded tank, 0.15 with an open top. */
export const heaterWatts = (litres, rise, hooded) => (hooded ? 0.1 : 0.15) * litres * rise;

/** Standard heaters to buy: the fewest that reach `watts`, each the smallest standard size that does; `pair` is the size of two equal heaters when one would do. */
export function heaterPlan(watts) {
  const count = Math.max(1, Math.ceil(watts / HEATERS[HEATERS.length - 1]));
  return { count, size: HEATERS.find((s) => s >= watts / count), pair: count === 1 ? HEATERS.find((s) => 2 * s >= watts) : null };
}

/** Resting energy requirement in kcal/day for a body weight in kg (Kleiber scaling, as used by WSAVA and AAHA). */
export const restingEnergy = (kg) => 70 * kg ** 0.75;

// Daily energy requirement as a multiple of the resting requirement, by species and life stage.
export const ENERGY_FACTORS = {
  dog: { puppy4: 3, puppy12: 2, neutered: 1.6, intact: 1.8, inactive: 1.3, loss: 1, senior: 1.4 },
  cat: { kitten: 2.5, neutered: 1.2, intact: 1.4, loss: 0.8, senior: 1.1 },
};

export const STAGE_NAMES = {
  puppy4: 'puppy under 4 months', puppy12: 'puppy 4–12 months', kitten: 'kitten', neutered: 'adult neutered', intact: 'adult not neutered',
  inactive: 'inactive or obesity-prone', loss: 'weight loss', senior: 'senior',
};

/** Daily energy and food for a pet; `treat` is the share of the day's calories given as treats, in per cent. */
export function petFeeding({ sp, wt, stage, food, meals, treat }) {
  const factor = ENERGY_FACTORS[sp][stage];
  if (factor === undefined) {
    fail(`${STAGE_NAMES[stage]} does not apply to a ${sp}: choose ${Object.keys(ENERGY_FACTORS[sp]).map((s) => STAGE_NAMES[s]).join(', ')}`);
  }
  const rer = restingEnergy(wt);
  const mer = rer * factor;
  const treats = (mer * treat) / 100;
  const main = mer - treats;
  const grams = (main / food) * 100;
  return { rer, factor, mer, treats, main, grams, perMeal: grams / meals };
}
