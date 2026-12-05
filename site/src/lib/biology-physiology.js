// Textbook respiratory and cardiac numericals (NCERT Class 11). Pure: no DOM access.
import { fail } from '../core/kit.js';

/** Lung capacities (mL) from the tidal, inspiratory reserve, expiratory reserve and residual volumes. */
export function lungCapacities({ tv, irv, erv, rv }) {
  const vc = erv + tv + irv;
  return { ic: tv + irv, ec: tv + erv, frc: erv + rv, vc, tlc: vc + rv };
}

/** Minute, alveolar and dead-space ventilation (mL/min) and the alveolar share of a breath (0–1). */
export function ventilation(rr, tv, dead) {
  if (dead >= tv) fail('Dead-space volume must be smaller than the tidal volume');
  return { minute: rr * tv, alveolar: rr * (tv - dead), deadSpace: rr * dead, fraction: (tv - dead) / tv };
}

/**
 * Cardiac output (mL/min) and the cycle length (s). Any two of stroke volume, EDV and ESV fix the third:
 * with both volumes given the stroke volume is EDV − ESV, and the ejection fraction (0–1) needs EDV, given or SV + ESV.
 */
export function cardiac(hr, sv, edv, esv) {
  let stroke = sv;
  let [end, endSystolic] = [edv, esv];
  if (edv != null && esv != null) {
    if (!(edv > esv)) fail('End-diastolic volume must be greater than end-systolic volume');
    stroke = edv - esv;
  } else if (edv != null) {
    if (sv > edv) fail('Stroke volume cannot be larger than the end-diastolic volume');
    endSystolic = edv - sv;
  } else if (esv != null) {
    end = sv + esv;
  }
  return { output: hr * stroke, sv: stroke, edv: end, esv: endSystolic, ef: end != null ? stroke / end : null, cycle: 60 / hr };
}
