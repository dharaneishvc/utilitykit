// Proximate analysis of food and feed (AOAC Official Methods 934.01 moisture, 942.05 ash, 920.39 fat, 962.09 fibre, 981.10 protein)
// and titration values of foods and fats (AOAC 940.28 and 920.160, IS 548, ISO 660). Pure: no DOM.

import { fail } from '../core/kit.js';

const ATWATER = { protein: 4, fat: 9, carbohydrate: 4 };
export const KJ_PER_KCAL = 4.184;

const asIs = (db, dryMatter) => (db * dryMatter) / 100;

/** Weights from the bench to composition on a wet (as-is) and a dry basis. */
export function proximate({ wet, dried, ash, sdry, fatw, sfat, fibw, sfib, prot }) {
  if (dried > wet) fail('The dried weight cannot be more than the wet weight');
  for (const [part, sample, name] of [[ash, sdry, 'ash'], [fatw, sfat, 'fat'], [fibw, sfib, 'fibre']]) {
    if (part > sample) fail(`The weight of ${name} cannot be more than the sample it came from`);
  }
  const moisture = ((wet - dried) / wet) * 100;
  const dryMatter = 100 - moisture;
  const db = { ash: (ash / sdry) * 100, fat: (fatw / sfat) * 100, fibre: (fibw / sfib) * 100, protein: prot };
  const nfe = 100 - (db.ash + db.fat + db.fibre + db.protein);
  if (nfe < -1e-9) fail('Ash, fat, fibre and protein add up to more than 100% of the dry matter: check the weights');
  db.nfe = Math.max(0, nfe);
  const wetBasis = Object.fromEntries(Object.entries(db).map(([k, x]) => [k, asIs(x, dryMatter)]));
  const kcal = ATWATER.protein * wetBasis.protein + ATWATER.fat * wetBasis.fat + ATWATER.carbohydrate * wetBasis.nfe;
  return { moisture, dryMatter, moistureDry: (moisture / dryMatter) * 100, db, wet: wetBasis, kcal, kj: kcal * KJ_PER_KCAL };
}

/** Acids for titratable acidity: key, name, equivalent weight (g per equivalent). */
export const ACIDS = [
  ['citric', 'Citric acid, anhydrous', 64.04],
  ['citric-h', 'Citric acid monohydrate', 70.05],
  ['malic', 'Malic acid', 67.05],
  ['tartaric', 'Tartaric acid', 75.04],
  ['lactic', 'Lactic acid', 90.08],
  ['acetic', 'Acetic acid', 60.05],
  ['oxalic', 'Oxalic acid, anhydrous', 45.02],
];
const LACTIC_EQ = 90.08;
const KOH = 56.1;
const OLEIC_PER_10 = 28.2;
const IODINE_PER_10 = 12.69;

/** Sample titre minus blank titre, for methods where the sample uses up titrant. */
export function netTitre(sample, blank) {
  if (sample < blank) fail('The sample titre cannot be smaller than the blank titre');
  return sample - blank;
}

/** Blank titre minus sample titre, for back titrations where the sample uses up reagent (saponification, iodine value). */
export function backTitre(sample, blank) {
  if (blank < sample) fail('The blank titre must be larger than the sample titre, because the sample uses up part of the reagent');
  return blank - sample;
}

export const acidityPercent = (net, normality, eq, sample) => (net * normality * eq) / (10 * sample);
/** Degrees Dornic: 10 × grams of lactic acid per litre, for a sample measured in mL. */
export const dornic = (net, normality, sampleMl) => (10 * net * normality * LACTIC_EQ) / sampleMl;
export const acidValue = (net, normality, sample) => (KOH * net * normality) / sample;
export const ffaAsOleic = (net, normality, sample) => (OLEIC_PER_10 * net * normality) / sample;
export const saponificationValue = (diff, normality, sample) => (KOH * normality * diff) / sample;
export const iodineValue = (diff, normality, sample) => (IODINE_PER_10 * normality * diff) / sample;
export const peroxideValue = (net, normality, sample) => (net * normality * 1000) / sample;
