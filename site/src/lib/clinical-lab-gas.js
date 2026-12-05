// Blood gas interpretation: pure helpers for the ABG tool. No DOM access.
import { round } from '../core/kit.js';

const PH_LOW = 7.35;
const PH_MID = 7.4;
const PH_HIGH = 7.45;
const AG_NORMAL = 12;
const HCO3_NORMAL = 24;

const KINDS = {
  ra: { name: 'respiratory acidosis', acid: true },
  ma: { name: 'metabolic acidosis', acid: true },
  rk: { name: 'respiratory alkalosis', acid: false },
  mk: { name: 'metabolic alkalosis', acid: false },
};

/** pH from the Henderson–Hasselbalch equation (HCO₃ in mmol/L, PaCO₂ in mmHg). */
export const hendersonHasselbalch = (hco3, paco2) => 6.1 + Math.log10(hco3 / (0.03 * paco2));

export const phClass = (ph) => (ph < PH_LOW ? 'Acidaemia' : ph > PH_HIGH ? 'Alkalaemia' : 'Normal pH');

/** Disorders suggested by pH, PaCO₂ (mmHg) and HCO₃ (mmol/L): `kinds` holds the keys of KINDS found, `label` names them. */
export function classify(ph, paco2, hco3) {
  const found = [paco2 > 45 && 'ra', paco2 < 35 && 'rk', hco3 < 22 && 'ma', hco3 > 26 && 'mk'].filter(Boolean);
  const normalPh = ph >= PH_LOW && ph <= PH_HIGH;
  // an acidaemia cannot come from an alkalosis, nor an alkalaemia from an acidosis
  let kinds = found.filter((k) => (ph < PH_LOW ? KINDS[k].acid : ph > PH_HIGH ? !KINDS[k].acid : true));
  // with a normal pH, an opposing pair is one disorder plus its compensation when the numbers fit the compensation rule
  if (normalPh && kinds.length === 2 && KINDS[kinds[0]].acid !== KINDS[kinds[1]].acid) {
    const primary = kinds.find((k) => KINDS[k].acid === (ph < PH_MID));
    if (!compensation(primary, paco2, hco3).extra) kinds = [primary];
  }
  let label;
  if (!kinds.length) label = normalPh ? 'Normal acid–base status' : 'No acid–base disorder fits this pH: check the values';
  else if (kinds.length === 1) label = `${normalPh ? 'Compensated ' : ''}${KINDS[kinds[0]].name}`.replace(/^./, (c) => c.toUpperCase());
  else if (KINDS[kinds[0]].acid === KINDS[kinds[1]].acid) label = `Mixed respiratory and metabolic ${KINDS[kinds[0]].acid ? 'acidosis' : 'alkalosis'}`;
  else label = `Mixed disorders with opposing effects: ${KINDS[kinds[0]].name} and ${KINDS[kinds[1]].name}`;
  return { kinds, label };
}

/** Expected compensation for one disorder: { expected, unit, rule, verdict, extra }; `extra` names an additional disorder the numbers point to. */
export function compensation(kind, paco2, hco3) {
  if (kind === 'ma' || kind === 'mk') {
    const [centre, tolerance, rule] = kind === 'ma'
      ? [1.5 * hco3 + 8, 2, "Winter's formula: PaCO₂ = 1.5 × HCO₃ + 8, ± 2"]
      : [40 + 0.7 * (hco3 - HCO3_NORMAL), 5, 'PaCO₂ = 40 + 0.7 × (HCO₃ − 24), ± 5: it rises about 0.7 mmHg per 1 mmol/L of HCO₃'];
    const [lo, hi] = [centre - tolerance, centre + tolerance];
    const extra = paco2 > hi ? 'respiratory acidosis' : paco2 < lo ? 'respiratory alkalosis' : null;
    const verdict = extra ? `PaCO₂ is ${paco2 > hi ? 'higher' : 'lower'} than expected: an additional ${extra}` : 'Appropriate respiratory compensation';
    return { expected: `${round(lo, 1)}–${round(hi, 1)}`, unit: 'mmHg PaCO₂', rule, verdict, extra };
  }
  const acidosis = kind === 'ra';
  const drift = Math.abs(paco2 - 40) / 10;
  const [acuteStep, chronicStep] = acidosis ? [1, 3.5] : [2, 4.5];
  const sign = acidosis ? 1 : -1;
  const [acute, chronic] = [acuteStep, chronicStep].map((step) => HCO3_NORMAL + sign * step * drift);
  const moved = sign * (hco3 - HCO3_NORMAL); // how far HCO₃ has moved in the compensating direction
  const [short, beyond] = acidosis ? ['metabolic acidosis', 'metabolic alkalosis'] : ['metabolic alkalosis', 'metabolic acidosis'];
  let verdict;
  let extra = null;
  if (moved < acuteStep * drift - 2) {
    extra = short;
    verdict = `HCO₃ has moved less than even an acute change would: an additional ${short}`;
  } else if (moved <= acuteStep * drift + 2) verdict = 'Fits an acute disorder: the kidneys have not yet compensated';
  else if (moved < chronicStep * drift - 2) verdict = 'Between the acute and chronic expectations: partly compensated, or acute on chronic';
  else if (moved <= chronicStep * drift + 2) verdict = 'Fits a chronic disorder with full renal compensation';
  else {
    extra = beyond;
    verdict = `HCO₃ has moved more than chronic compensation explains: an additional ${beyond}`;
  }
  const rule = acidosis
    ? 'HCO₃ rises 1 (acute) or 3.5 (chronic) mmol/L for every 10 mmHg rise in PaCO₂, ± 2'
    : 'HCO₃ falls 2 (acute) or 4–5 (chronic, taken as 4.5) mmol/L for every 10 mmHg fall in PaCO₂, ± 2';
  return { expected: `${round(acute, 1)} if acute, ${round(chronic, 1)} if chronic`, unit: 'mmol/L HCO₃', rule, verdict, extra };
}

/** Each 1 g/dL of albumin below 4 lowers the gap by about 2.5 mmol/L. */
export const correctedGap = (gap, albumin) => gap + 2.5 * (4 - albumin);

export const gapClass = (gap) => (gap > AG_NORMAL ? 'Raised (above 12)' : gap < 3 ? 'Low: check the values, albumin and paraproteins' : 'Not raised (12 or less)');

/** (gap − 12) ÷ (24 − HCO₃) to 2 decimals, only for a raised gap with a fallen HCO₃. */
export const deltaRatio = (gap, hco3) => (gap > AG_NORMAL && hco3 < HCO3_NORMAL ? round((gap - AG_NORMAL) / (HCO3_NORMAL - hco3), 2) : null);

export const deltaMeaning = (r) => (r < 0.4 ? 'Mostly a normal-gap (hyperchloraemic) acidosis'
  : r < 0.8 ? 'Mixed high-gap and normal-gap acidosis'
    : r <= 2 ? 'Pure high-gap acidosis'
      : 'High-gap acidosis with an added metabolic alkalosis (or a high HCO₃ to begin with)');

/** PAO₂ from the alveolar gas equation with R = 0.8 (FiO₂ in %, pressures in mmHg). */
export const alveolarO2 = (fio2, patm, paco2) => (fio2 / 100) * (patm - 47) - paco2 / 0.8;

/** Upper limit of the normal A–a gradient on room air. */
export const expectedAaGradient = (age) => age / 4 + 4;

/** PaO₂/FiO₂ to the nearest whole number (FiO₂ in %). */
export const pfRatio = (pao2, fio2) => round(pao2 / (fio2 / 100));

export const berlinClass = (pf) => (pf <= 100 ? 'Severe range (100 or less)'
  : pf <= 200 ? 'Moderate range (101–200)' : pf <= 300 ? 'Mild range (201–300)' : 'Above 300: outside the ARDS range');

/** Arterial oxygen content in mL O₂/dL: haemoglobin-bound plus dissolved (the dissolved term is dropped when PaO₂ is unknown). */
export const oxygenContent = (hb, sao2, pao2 = 0) => 1.34 * hb * (sao2 / 100) + 0.003 * pao2;
