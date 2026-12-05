// Crop water need (Hargreaves ET₀ with crop coefficients) and root-zone water balance. Pure: no DOM access.

const GSC = 0.082; // solar constant, MJ m⁻² min⁻¹
const LATENT_HEAT = 2.45; // MJ per kg of water: 1 MJ m⁻² day⁻¹ evaporates 1 ÷ 2.45 mm of water per day

/** Day of the year of the 15th of each month in a normal year (FAO-56 Table 2.5). */
export const MID_MONTH_DAY = [15, 46, 74, 105, 135, 166, 196, 227, 258, 288, 319, 349];

/** Extraterrestrial radiation Ra (MJ m⁻² day⁻¹) and the solar terms behind it (FAO-56 eq. 21–25). */
export function extraterrestrial(latDeg, day) {
  const phi = (latDeg * Math.PI) / 180;
  const angle = (2 * Math.PI * day) / 365;
  const dr = 1 + 0.033 * Math.cos(angle);
  const delta = 0.409 * Math.sin(angle - 1.39);
  const ws = Math.acos(Math.min(1, Math.max(-1, -Math.tan(phi) * Math.tan(delta))));
  const ra = ((24 * 60) / Math.PI) * GSC * dr * (ws * Math.sin(phi) * Math.sin(delta) + Math.cos(phi) * Math.cos(delta) * Math.sin(ws));
  return { ra, dr, delta, ws };
}

/** Radiation as the depth of water it could evaporate, mm/day. */
export const toMm = (ra) => ra / LATENT_HEAT;

/** Hargreaves–Samani reference evapotranspiration (mm/day) from the daily temperatures and Ra (MJ m⁻² day⁻¹). */
export const hargreaves = (tmax, tmin, ra) => 0.0023 * ((tmax + tmin) / 2 + 17.8) * Math.sqrt(tmax - tmin) * toMm(ra);

/** Crop use, net and gross irrigation depth (mm) over a period; `eff` is the application efficiency in %. */
export function irrigationNeed({ etc, days, rain, eff }) {
  const crop = etc * days;
  const net = Math.max(0, crop - rain);
  return { crop, net, gross: net / (eff / 100) };
}

/** Water volume in m³ for a depth in mm over an area in hectares (1 mm over 1 ha is 10 m³). */
export const volumeM3 = (mm, ha) => mm * ha * 10;

/** Soil water held in the root zone (mm) from gravimetric field capacity and wilting point (%), bulk density (g/cm³), root depth (cm) and MAD (%). */
export function rootZoneWater({ fc, pwp, bd, root, mad }) {
  const awc = ((fc - pwp) / 100) * bd * 1000;
  const taw = (awc * root) / 100;
  return { awc, taw, raw: (mad / 100) * taw };
}

/** Water (mm) lost from the root zone since field capacity, for gravimetric moisture `cur` (%); negative above field capacity. */
export const depletionMm = ({ fc, bd, root }, cur) => ((fc - cur) / 100) * bd * root * 10;
