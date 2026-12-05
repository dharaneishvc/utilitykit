// Moisture content on the wet and dry basis, mass after drying or wetting, constant- and falling-rate drying times and
// fibre regain (Geankoplis, Transport Processes and Unit Operations; IS 2720 Part 2). Pure: no DOM.

import { fail } from '../core/kit.js';

/** Moisture contents (%) on both bases from `m` (%) given on `basis` ('wet' or 'dry'). */
export function bases(m, basis) {
  if (basis === 'wet') {
    if (!(m < 100)) fail('A moisture content on the wet basis must be below 100 %');
    return { wet: m, dry: (m / (100 - m)) * 100 };
  }
  return { wet: (m / (100 + m)) * 100, dry: m };
}

/** Mass fraction of dry solid in a material of moisture content `m` (%) on `basis`. */
export const solidFraction = (m, basis) => 100 / (100 + bases(m, basis).dry);

/** Mass `w2` after the moisture changes from `m1` to `m2` (% on `basis`) for a starting mass `w1`; the dry solid is conserved. */
export function massChange(w1, m1, m2, basis) {
  const solid = w1 * solidFraction(m1, basis);
  const w2 = solid / solidFraction(m2, basis);
  return { solid, w2, removed: w1 - w2 };
}

/**
 * Drying time in hours of `ws` kg dry solid on `area` m² at a constant rate `rc` kg/(m²·h) down to the critical moisture `xc`
 * (kg water per kg dry solid), then a falling rate that is linear in (X − Xeq), from `x1` to `x2`.
 */
export function dryingTime({ ws, x1, xc, x2, xeq, rc, area }) {
  if (!(xeq < xc)) fail('The equilibrium moisture must be below the critical moisture');
  if (!(x2 > xeq)) fail('The final moisture must be above the equilibrium moisture: the solid cannot dry below it');
  if (!(x2 < x1)) fail('The final moisture must be below the initial moisture');
  const scale = ws / (area * rc);
  const constant = x1 > xc ? scale * (x1 - Math.max(xc, x2)) : 0;
  const start = Math.min(x1, xc);
  const falling = x2 < start ? scale * (xc - xeq) * Math.log((start - xeq) / (x2 - xeq)) : 0;
  return { constant, falling, total: constant + falling, water: ws * (x1 - x2) };
}

/** "4 h 21 min" for a time in hours. */
export function clock(hours) {
  const total = Math.round(hours * 60);
  return total <= Number.MAX_SAFE_INTEGER ? `${Math.floor(total / 60)} h ${total % 60} min` : '';
}

/** Regain (on the oven-dry mass), moisture content (on the wet mass) and commercial weight of a sample; `comm` is the commercial regain (%). */
export function regain({ wet, dry, comm }) {
  if (wet < dry) fail('The conditioned mass cannot be less than the oven-dry mass');
  return { regain: ((wet - dry) / dry) * 100, moisture: ((wet - dry) / wet) * 100, commercial: dry * (1 + comm / 100) };
}
