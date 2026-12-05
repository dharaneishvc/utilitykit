// Moist-air properties after the ASHRAE Handbook of Fundamentals (SI), chapter 1: a perfect-gas mixture of dry air and water vapour. Pure: no DOM.

import { fail } from '../core/kit.js';

const KELVIN = 273.15;
const TRIPLE_POINT = 0.01; // °C: saturation pressure is taken over ice at or below it, over liquid water above it
const MASS_RATIO = 0.621945; // molar mass of water / molar mass of dry air
export const TON_KW = 3.5168528; // one ton of refrigeration = 12 000 Btu/h

/** Saturation pressure of water vapour in kPa at `t` °C (Hyland–Wexler). */
export function satPressure(t) {
  const T = t + KELVIN;
  const ln = t <= TRIPLE_POINT
    ? -5674.5359 / T + 6.3925247 - 9.677843e-3 * T + 6.2215701e-7 * T ** 2 + 2.0747825e-9 * T ** 3 - 9.484024e-13 * T ** 4 + 4.1635019 * Math.log(T)
    : -5800.2206 / T + 1.3914993 - 4.8640239e-2 * T + 4.1764768e-5 * T ** 2 - 1.4452093e-8 * T ** 3 + 6.5459673 * Math.log(T);
  return Math.exp(ln) / 1000;
}

/** Humidity ratio (kg/kg dry air) for vapour pressure `pw` at total pressure `p` (both kPa). */
export const humidityRatio = (pw, p) => (MASS_RATIO * pw) / (p - pw);
/** Vapour pressure (kPa) for humidity ratio `w` at total pressure `p`. */
export const vapourPressure = (w, p) => (p * w) / (MASS_RATIO + w);
/** Humidity ratio of saturated air at `t` °C. */
export const satRatio = (t, p) => humidityRatio(satPressure(t), p);
/** Specific enthalpy in kJ/kg dry air. */
export const enthalpy = (t, w) => 1.006 * t + w * (2501 + 1.86 * t);
/** Specific volume in m³/kg dry air. */
export const volume = (t, w, p) => (0.287042 * (t + KELVIN) * (1 + 1.607858 * w)) / p;

/** Dew point (frost point below 0 °C) in °C for vapour pressure `pw` kPa, by bisection on the saturation curve. */
export function dewPoint(pw) {
  let [lo, hi] = [-100, 100];
  if (!(pw > satPressure(lo))) fail('The air is too dry: its dew point is below −100 °C');
  if (!(pw < satPressure(hi))) fail('The air is too humid: its vapour pressure is above that of boiling water');
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (satPressure(mid) < pw) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Humidity ratio of air at dry-bulb `t` whose thermodynamic wet-bulb temperature is `tw` (ice-covered wick below 0 °C). */
export function ratioFromWetBulb(t, tw, p) {
  const ws = satRatio(tw, p);
  return tw >= 0
    ? ((2501 - 2.326 * tw) * ws - 1.006 * (t - tw)) / (2501 + 1.86 * t - 4.186 * tw)
    : ((2830 - 0.24 * tw) * ws - 1.006 * (t - tw)) / (2830 + 1.86 * t - 2.1 * tw);
}

/** Wet-bulb temperature of air (t °C, humidity ratio w, dew point tdp) by bisection between the dew point and the dry-bulb. */
export function wetBulb(t, w, p, tdp) {
  let [lo, hi] = [tdp, t];
  for (let i = 0; i < 50; i++) {
    const mid = (lo + hi) / 2;
    if (ratioFromWetBulb(t, mid, p) < w) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Full state of unsaturated or saturated air from dry-bulb `t` °C, humidity ratio `w` and pressure `p` kPa. */
export function moistAir(t, w, p) {
  const pws = satPressure(t);
  const pw = vapourPressure(w, p);
  const ws = humidityRatio(pws, p);
  const tdp = dewPoint(pw);
  const v = volume(t, w, p);
  return { t, w, p, pw, pws, ws, rh: (pw / pws) * 100, mu: w / ws, tdp, twb: wetBulb(t, w, p, tdp), h: enthalpy(t, w), v, rho: (1 + w) / v };
}

/** State from dry-bulb `t` and a second property: basis 'rh' (%), 'wb' (°C), 'dp' (°C) or 'w' (g/kg). */
export function stateFrom(basis, t, value, p) {
  const pws = satPressure(t);
  let w;
  if (basis === 'rh') {
    if (!(value > 0 && value <= 100)) fail('Relative humidity must be above 0 and at most 100 %');
    w = humidityRatio((value / 100) * pws, p);
  } else if (basis === 'dp') {
    if (value > t) fail('The dew point cannot be above the dry-bulb temperature');
    w = humidityRatio(satPressure(value), p);
  } else if (basis === 'wb') {
    if (value > t) fail('The wet-bulb temperature cannot be above the dry-bulb temperature');
    w = ratioFromWetBulb(t, value, p);
    if (!(w > 0)) fail('That wet-bulb is too low for this dry-bulb: the humidity ratio would be zero or negative');
  } else {
    w = value / 1000;
    if (!(w > 0)) fail('Humidity ratio must be above 0');
    if (w > humidityRatio(pws, p)) fail(`Humidity ratio is above saturation (${Math.round(humidityRatio(pws, p) * 1e5) / 100} g/kg at this temperature)`);
  }
  return moistAir(t, w, p);
}

/** Adiabatic mixing of two streams `a`, `b` ({ m, t, w, h }) at pressure `p`; `fog` is true when the mixture is supersaturated. */
export function mix(a, b, p) {
  const m = a.m + b.m;
  const w = (a.m * a.w + b.m * b.w) / m;
  const h = (a.m * a.h + b.m * b.h) / m;
  const t = (h - 2501 * w) / (1.006 + 1.86 * w);
  const fog = w > satRatio(t, p);
  return { m, fog, state: fog ? { t, w, h, rh: (vapourPressure(w, p) / satPressure(t)) * 100 } : moistAir(t, w, p) };
}

/**
 * Cooling and dehumidifying coil with apparatus dew point `adp` (°C) and bypass factor `bf`, for `flow` kg/s of dry air.
 * The coil only dries the air when the ADP is below its dew point; otherwise the air is cooled at constant humidity ratio.
 */
export function coil(inlet, flow, adp, bf, p) {
  if (!(adp < inlet.t)) fail('Apparatus dew point must be below the entering air temperature');
  const wAdp = satRatio(adp, p);
  const dry = wAdp >= inlet.w;
  const t = adp + bf * (inlet.t - adp);
  const w = dry ? inlet.w : wAdp + bf * (inlet.w - wAdp);
  if (w > satRatio(t, p)) fail('These values give leaving air above 100 % relative humidity (fog): raise the apparatus dew point or the bypass factor');
  const leaving = moistAir(t, w, p);
  const total = flow * (inlet.h - leaving.h);
  const sensible = flow * (1.006 + 1.86 * inlet.w) * (inlet.t - t);
  return {
    leaving, dry, total, sensible, latent: total - sensible, shf: sensible / total,
    condensate: flow * (inlet.w - w) * 3600, tons: total / TON_KW,
    adp: { t: adp, w: wAdp, h: enthalpy(adp, wAdp), rh: 100 },
  };
}
