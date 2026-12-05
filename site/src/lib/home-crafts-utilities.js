// Compressed-gas cylinder duration and water conductivity (EC) to TDS conversion. Pure: no DOM.

export const ATM_BAR = 1.01325;

/** Litres of free gas at atmospheric pressure in a cylinder of `cap` litres water capacity reading `gauge` bar (Z: compressibility factor). */
export const freeGas = (cap, gauge, z = 1) => (cap * (gauge + ATM_BAR)) / ATM_BAR / z;

/** Free gas released while the gauge falls from `from` to `to` bar; the atmosphere cancels out. */
export const usableGas = (cap, from, to, z = 1) => (cap * (from - to)) / ATM_BAR / z;

/** 341 → "5 h 41 min"; 2 days or more → "2 d 3 h". */
export function duration(minutes) {
  const total = Math.round(minutes);
  if (total < 1) return 'under a minute';
  const h = Math.floor(total / 60);
  if (h >= 48) return `${Math.floor(h / 24)} d ${h % 24} h`;
  if (!h) return `${total} min`;
  return `${h} h${total % 60 ? ` ${total % 60} min` : ''}`;
}

// µS/cm in one unit of EC; 1 dS/m = 1 mS/cm = 1000 µS/cm.
export const EC_UNITS = { us: 1, ms: 1000, ds: 1000 };

/** TDS in mg/L (ppm) from EC in µS/cm; k is the meter scale: 0.5 (NaCl), 0.64 (442 natural water) or 0.7 (KCl). */
export const tdsFromEc = (ecUs, k) => ecUs * k;
export const ecFromTds = (tds, k) => tds / k;

// WHO palatability bands for drinking water: upper bounds in mg/L TDS (excluded); 900 to 1200 is poor, above 1200 unacceptable.
const TASTE = [[300, 'Excellent'], [600, 'Good'], [900, 'Fair']];

export function taste(tds) {
  if (tds > 1200) return 'Unacceptable';
  return TASTE.find(([upper]) => tds < upper)?.[1] ?? 'Poor';
}

/** FAO Irrigation and Drainage Paper 29, Table 1: restriction on use by water EC in dS/m. */
export function irrigationHazard(dsPerM) {
  if (dsPerM < 0.7) return 'No restriction';
  return dsPerM <= 3 ? 'Slight to moderate restriction' : 'Severe restriction';
}

/** Where a TDS figure stands against an acceptable limit and a permissible limit (BIS IS 10500 gives 500 and 2000 mg/L). */
export function limitCheck(tds, acceptable, permissible) {
  if (tds <= acceptable) return 'Within the acceptable limit';
  return tds <= permissible ? 'Above the acceptable limit, within the permissible limit' : 'Above the permissible limit';
}
