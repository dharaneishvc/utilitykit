// Haematology: red-cell indices, reticulocyte index, absolute counts and Neubauer chamber counts. Pure helpers: no DOM access.
import { round } from '../core/kit.js';

export const mcv = (hct, rbc) => (hct * 10) / rbc; // fL, Hct in %, RBC in ×10⁶/µL
export const mch = (hb, rbc) => (hb * 10) / rbc; // pg, Hb in g/dL
export const mchc = (hb, hct) => (hb * 100) / hct; // g/dL
export const mentzer = (mcvFl, rbc) => mcvFl / rbc;

export const mcvClass = (v) => (v < 80 ? 'Microcytic (below 80 fL)' : v > 100 ? 'Macrocytic (above 100 fL)' : 'Normocytic (80–100 fL)');
export const mchClass = (v) => (v < 27 ? 'Low (below 27 pg)' : v > 32 ? 'High (above 32 pg)' : 'Normal (27–32 pg)');
export const mchcClass = (v) => (v < 32 ? 'Hypochromic (below 32 g/dL)' : v > 36 ? 'Hyperchromic (above 36 g/dL): often an artefact or spherocytosis' : 'Normochromic (32–36 g/dL)');

export const mentzerClass = (index, mcvFl) => (mcvFl >= 80 ? 'Meant for microcytic samples (MCV below 80 fL)'
  : index > 13 ? 'Above 13 favours iron deficiency' : index < 13 ? 'Below 13 favours thalassaemia trait' : 'Exactly 13: it does not separate the two');

/** In a normocytic, normochromic sample Hct ≈ 3 × Hb (± 3). */
export const ruleOfThree = (hb, hct) => ({ expected: 3 * hb, agrees: round(Math.abs(hct - 3 * hb), 6) <= 3 });

export const correctedRetic = (retic, hct, normalHct) => (retic * hct) / normalHct;

/** Days a reticulocyte stays in the blood before it matures: longer in anaemia, when young cells are released early. */
export const maturationDays = (hct) => (hct > 35 ? 1 : hct > 25 ? 1.5 : hct > 15 ? 2 : 2.5);

/** Absolute reticulocyte count in ×10⁹/L from the retic % and the RBC count in ×10⁶/µL. */
export const absoluteRetic = (retic, rbc) => retic * rbc * 10;

export const correctedWbc = (wbc, nrbc) => (wbc * 100) / (100 + nrbc);

export const absoluteCount = (wbc, percent) => (wbc * percent) / 100;

export const neutropeniaGrade = (anc) => (anc < 0.5 ? 'Severe neutropenia (below 0.5)'
  : anc < 1 ? 'Moderate neutropenia (0.5–1.0)' : anc < 1.5 ? 'Mild neutropenia (1.0–1.5)' : 'Not neutropenic (1.5 or more)');

/** Area counted (mm²), dilution factor and usual reporting unit (`per` cells/µL) of the common Neubauer counts. */
export const CHAMBERS = {
  wbc: { name: 'WBC', area: 4, dilution: 20, unit: '×10³/µL', per: 1e3 },
  rbc: { name: 'RBC', area: 0.2, dilution: 200, unit: '×10⁶/µL', per: 1e6 },
  plt: { name: 'Platelet', area: 1, dilution: 20, unit: '×10³/µL', per: 1e3 },
};
export const CUSTOM_CHAMBER = { name: 'Custom', unit: '×10³/µL', per: 1e3 };

/** Cells per µL from the cells counted, the dilution factor, the area counted (mm²) and the chamber depth (mm). */
export const chamberCount = (counted, dilution, area, depth) => (counted * dilution) / (area * depth);
