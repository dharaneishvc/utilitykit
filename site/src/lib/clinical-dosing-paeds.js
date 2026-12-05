// Age-based paediatric estimates and the classical child-dose rules. Pure: no DOM access.
import { fail, round } from '../core/kit.js';

const MAX_AGE = 13; // the weight formulas stop at 12 years 11 months

/** Estimated weight (kg) from completed years and months: APLS (UK) or Weech (Indian textbooks). */
export function estimateWeight(formula, years, months) {
  const age = years + months / 12;
  const total = years * 12 + months;
  if (age >= MAX_AGE) fail('The weight formulas cover 0 to 12 years. For an older child use the measured weight.');
  if (formula === 'apls') {
    if (years === 0) return total === 0 ? 3.5 : total / 2 + 4;
    return years <= 5 ? 2 * (age + 4) : 3 * age + 7;
  }
  if (total < 3) fail('Weech’s formula starts at 3 months. For a younger baby choose the APLS formula, or weigh the baby.');
  if (total < 12) return (total + 9) / 2;
  return years <= 6 ? 2 * age + 8 : (7 * age - 5) / 2;
}

/** Endotracheal tube internal diameter (mm) and oral depth (cm) from the age in years, for a child of 1 year or more. */
export const airway = (age) => ({ uncuffed: age / 4 + 4, cuffed: age / 4 + 3.5, depth: age / 2 + 12 });

/** Systolic pressure (mmHg) below which a child is hypotensive (PALS): 60 in the first month, 70 to 1 year, 70 + 2 × age to 10 years, then 90. */
export const hypotension = (years, months) => (years > 0 ? Math.min(90, 70 + 2 * (years + months / 12)) : months > 0 ? 70 : 60);

/** Median systolic pressure (mmHg) from the age in years. */
export const medianSystolic = (age) => 90 + 2 * age;

export const ADULT_BSA = 1.73; // m²
const ADULT_WEIGHT = 70; // kg

/** Mosteller body surface area (m²) from the height in cm and the weight in kg. */
export const bsa = (ht, wt) => Math.sqrt((ht * wt) / 3600);

/** Child dose as a fraction of the adult dose by each classical rule; Fried's rule is for infants under 2 years. */
export function doseFractions({ years, months, wt, ht }) {
  const age = years + months / 12;
  const total = years * 12 + months;
  const area = bsa(ht, wt);
  return [
    { rule: 'BSA rule', basis: `BSA ${round(area, 3)} m² ÷ ${ADULT_BSA} m²`, fraction: area / ADULT_BSA },
    { rule: 'Clark’s rule (weight)', basis: `${round(wt, 2)} kg ÷ ${ADULT_WEIGHT} kg`, fraction: wt / ADULT_WEIGHT },
    { rule: 'Young’s rule (age)', basis: `age ÷ (age + 12) = ${round(age, 2)} ÷ ${round(age + 12, 2)}`, fraction: age / (age + 12) },
    { rule: 'Cowling’s rule (age)', basis: `age at next birthday ÷ 24 = ${years + 1} ÷ 24`, fraction: (years + 1) / 24 },
    total < 24 && { rule: 'Fried’s rule (under 2 years)', basis: `age in months ÷ 150 = ${total} ÷ 150`, fraction: total / 150 },
  ].filter(Boolean);
}
