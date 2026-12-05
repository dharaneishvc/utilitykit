// Food energy from Atwater-type conversion factors: pure helpers. No DOM access.
import { sum } from '../core/kit.js';

export const KJ_PER_KCAL = 4.184;

// kcal per gram. A label's carbohydrate includes the polyols, so the polyol factor replaces the carbohydrate one for that share.
export const FACTOR_SETS = {
  atwater: { protein: 4, fat: 9, carb: 4, polyols: 4, fibre: 0, acids: 0, alcohol: 7 },
  eu: { protein: 4, fat: 9, carb: 4, polyols: 2.4, fibre: 2, acids: 3, alcohol: 7 },
};

export const NUTRIENTS = [
  ['protein', 'Protein'], ['fat', 'Fat'], ['carb', 'Carbohydrate (excluding polyols)'], ['polyols', 'Polyols'],
  ['fibre', 'Fibre'], ['acids', 'Organic acids'], ['alcohol', 'Alcohol'],
];

/** Energy per 100 g from grams per 100 g (carbohydrate includes the polyols, as on a label) and kcal/g factors. */
export function foodEnergy(grams, factors) {
  const g = { ...grams, carb: grams.carb - grams.polyols };
  const parts = NUTRIENTS.map(([id, name]) => ({ id, name, grams: g[id], factor: factors[id], kcal: g[id] * factors[id] }));
  return { parts, kcal: sum(parts.map((p) => p.kcal)) };
}

const GROUPS = [
  ['protein', ['protein']], ['fat', ['fat']], ['carbohydrate (with polyols)', ['carb', 'polyols']],
  ['alcohol', ['alcohol']], ['fibre and organic acids', ['fibre', 'acids']],
];

/** Percentage of the energy from each macronutrient group; call it only when `total` is above 0. */
export const energyShares = (parts, total) => GROUPS.map(([name, ids]) => [name, (sum(parts.filter((p) => ids.includes(p.id)).map((p) => p.kcal)) / total) * 100]);
