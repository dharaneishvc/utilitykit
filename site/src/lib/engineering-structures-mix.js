// Concrete mix proportioning by IS 10262:2009 (absolute volume method) with the durability limits of IS 456:2000. Pure: no DOM.

import { fail, round } from '../core/kit.js';

export const GRADES = [20, 25, 30, 35, 40, 45, 50];
export const SIZES = [10, 20, 40];
export const MAX_CEMENT = 450; // kg/m³, IS 456 cl. 8.2.4.2
export const EXPOSURES = [['mild', 'Mild'], ['moderate', 'Moderate'], ['severe', 'Severe'], ['very-severe', 'Very severe'], ['extreme', 'Extreme']];
export const SHAPES = [['angular', 'Angular', 0], ['sub-angular', 'Sub-angular', 10], ['crushed', 'Gravel with some crushed particles', 20], ['rounded', 'Rounded gravel', 25]];

const WATER = { 10: 208, 20: 186, 40: 165 }; // Table 2: kg/m³ for 25 to 50 mm slump, angular aggregate
const COARSE = { // Table 3: coarse aggregate per unit volume of total aggregate at w/c 0.5, by zone of fine aggregate
  10: { IV: 0.5, III: 0.48, II: 0.46, I: 0.44 },
  20: { IV: 0.66, III: 0.64, II: 0.62, I: 0.6 },
  40: { IV: 0.75, III: 0.73, II: 0.71, I: 0.69 },
};
// IS 456 Table 5, for 20 mm aggregate: [maximum free w/c, minimum cement kg/m³, minimum grade (0 = not specified)] from mild to extreme exposure
const LIMITS = {
  rc: [[0.55, 300, 20], [0.5, 300, 25], [0.45, 320, 30], [0.45, 340, 35], [0.4, 360, 40]],
  pcc: [[0.6, 220, 0], [0.6, 240, 15], [0.5, 250, 20], [0.45, 260, 20], [0.4, 280, 25]],
};
const CEMENT_ADJUST = { 10: 40, 20: 0, 40: -30 }; // IS 456 Table 6: change to the minimum cement for other sizes

/** Assumed standard deviation (N/mm²), IS 10262 Table 1. */
export const assumedSd = (fck) => (fck <= 15 ? 3.5 : fck <= 25 ? 4 : 5);

/** IS 456 Table 5 and 6 limits for an exposure: free w/c, minimum cement (kg/m³) and minimum grade. */
export function durability(exposure, member, size) {
  const [wc, cement, grade] = LIMITS[member][EXPOSURES.findIndex(([id]) => id === exposure)];
  return { wc, cement: cement + CEMENT_ADJUST[size], grade };
}

/**
 * Trial mix per m³ (IS 10262 clauses 4.1 to 4.6). `v`: grade, sd (null for Table 1), exposure, member ('rc' or 'pcc'), size, slump,
 * shape, zone, wc (null for the exposure limit), spPct, spRed, pump, sgCement, sgFa, sgCa, sgSp, freeFa and freeCa (% of aggregate mass).
 */
export function mixDesign(v) {
  const sd = v.sd ?? assumedSd(v.grade);
  const limit = durability(v.exposure, v.member, v.size);
  const wcAdopted = Math.min(v.wc ?? limit.wc, limit.wc);
  const shapeCut = SHAPES.find(([id]) => id === v.shape)[2];
  const slumpUp = 1 + (0.03 * Math.max(0, v.slump - 50)) / 25;
  const water = (WATER[v.size] - shapeCut) * slumpUp * (v.spPct > 0 ? 1 - v.spRed / 100 : 1);
  const cementCalc = water / wcAdopted;
  const cement = Math.max(cementCalc, limit.cement);
  const wc = water / cement;
  const sp = (v.spPct / 100) * cement;
  const base = COARSE[v.size][v.zone];
  let fraction = round(base + ((0.5 - wc) / 0.05) * 0.01, 2);
  if (v.pump) fraction = round(fraction * 0.9, 2);
  const vCement = cement / (v.sgCement * 1000);
  const vWater = water / 1000;
  const vSp = sp / (v.sgSp * 1000);
  const vAgg = 1 - (vCement + vWater + vSp);
  const vCoarse = fraction * vAgg;
  const vFine = vAgg - vCoarse;
  const fine = vFine * v.sgFa * 1000;
  const coarse = vCoarse * v.sgCa * 1000;
  const waterField = water - (fine * v.freeFa) / 100 - (coarse * v.freeCa) / 100;
  if (waterField < 0) fail('The free moisture of the aggregates is more than the mixing water: check the moisture percentages');
  return {
    sd, assumedSd: v.sd == null, target: v.grade + 1.65 * sd, limit, wcAdopted, shapeCut, slumpUp, base, waterTable: WATER[v.size],
    water, cementCalc, cement, wc, sp, fraction, vCement, vWater, vSp, vFine, vCoarse, fine, coarse,
    fineField: fine * (1 + v.freeFa / 100), coarseField: coarse * (1 + v.freeCa / 100), waterField,
    density: cement + water + sp + fine + coarse,
  };
}
