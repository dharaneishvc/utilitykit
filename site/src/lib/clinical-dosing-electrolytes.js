// Sodium, osmolality and fluid-deficit arithmetic. Pure: no DOM access.

export const KATZ = 1.6; // mmol/L of sodium lost per 100 mg/dL of glucose above normal (Katz, 1973)
export const HILLIER = 2.4; // Hillier et al., 1999

/** Water as a fraction of body weight (Adrogué and Madias, NEJM 2000). */
export const WATER = { man: 0.6, woman: 0.5, oldman: 0.5, oldwoman: 0.45, child: 0.6 };

export const NORMAL_SALINE = 154; // mmol/L of sodium in 0.9% saline
export const HYPERTONIC_SALINE = 513; // mmol/L of sodium in 3% saline
export const UREA_PER_BUN = 2.14; // blood urea ÷ 2.14 = urea nitrogen, both mg/dL (60.06 ÷ 28.01)

/** Sodium corrected for glucose above 100 mg/dL; a lower glucose changes nothing. */
export const correctedSodium = (na, glucose, factor) => na + (factor * Math.max(0, glucose - 100)) / 100;

/** Calculated osmolality (with urea and ethanol) and the effective osmolality (tonicity), mOsm/kg. */
export function osmolality({ na, glucose, bun, ethanol = 0 }) {
  const tonicity = 2 * na + glucose / 18;
  return { tonicity, calculated: tonicity + bun / 2.8 + ethanol / 3.7 };
}

/** Free water (L) to give when sodium is above the target, or sodium (mmol, as 0.9% and 3% saline in mL) when it is below. */
export function deficit({ na, target, tbw }) {
  if (na > target) return { kind: 'water', litres: tbw * (na / target - 1) };
  if (na === target) return { kind: 'none' };
  const mmol = tbw * (target - na);
  return { kind: 'sodium', mmol, normalMl: (mmol / NORMAL_SALINE) * 1000, hypertonicMl: (mmol / HYPERTONIC_SALINE) * 1000 };
}

/** Expected change in serum sodium (mmol/L) from 1 L of an infusate holding `infusate` mmol/L (Adrogué and Madias, formula 1). */
export const sodiumChangePerLitre = (infusate, na, tbw) => (infusate - na) / (tbw + 1);

/** Fractional excretion of sodium (%); creatinine in the same unit in plasma and urine. */
export const fena = ({ una, ucr, na, cr }) => ((una * cr) / (na * ucr)) * 100;
