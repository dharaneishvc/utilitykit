// Vapour pressure: Antoine equation presets and the Clausius–Clapeyron relation. Pure: no DOM.

import { fail } from '../core/kit.js';
import { R } from './physics-core.js';

export const ATM_KPA = 101.325;
export const MMHG_PER_KPA = 760 / ATM_KPA;
const KELVIN = 273.15;

// Antoine constants for log₁₀(P / mmHg) = A − B / (C + T / °C). The temperature range (°C) is where each set was checked against
// CRC Handbook and NIST WebBook vapour pressures (within about 2 %), inside the range stated by its source.
// Sets: classic handbook values (Lange, Dean) for all but chloroform; Stull (1947, NIST WebBook, converted from bar and K) for chloroform.
export const ANTOINE = [
  ['water', 'Water', 8.07131, 1730.63, 233.426, 1, 100],
  ['ethanol', 'Ethanol', 8.20417, 1642.89, 230.3, 0, 80],
  ['methanol', 'Methanol', 8.08097, 1582.271, 239.726, 15, 84],
  ['acetone', 'Acetone', 7.02447, 1161.0, 224.0, -30, 77],
  ['benzene', 'Benzene', 6.90565, 1211.033, 220.79, 8, 103],
  ['toluene', 'Toluene', 6.95464, 1344.8, 219.482, 6, 137],
  ['hexane', 'n-Hexane', 6.87776, 1171.17, 224.408, -25, 92],
  ['ether', 'Diethyl ether', 6.92032, 1064.07, 228.799, -60, 60],
  ['chloroform', 'Chloroform', 7.08278, 1233.129, 232.197, -58, 85],
  ['ethyl-acetate', 'Ethyl acetate', 7.10179, 1244.95, 217.88, 15, 76],
].map(([id, name, a, b, c, tmin, tmax]) => ({ id, name, a, b, c, tmin, tmax }));

/** Vapour pressure (mmHg) at `t` °C from Antoine constants { a, b, c }. */
export function antoinePressure({ a, b, c }, t) {
  if (!(c + t > 0)) fail(`The Antoine equation breaks down at or below ${+(-c).toPrecision(5)} °C for these constants`);
  const p = 10 ** (a - b / (c + t));
  if (!(p > 0 && Number.isFinite(p))) fail('The vapour pressure is out of range for these constants');
  return p;
}

/** Boiling point (°C) at pressure `p` mmHg from Antoine constants { a, b, c }. */
export function antoineTemperature({ a, b, c }, p) {
  const d = a - Math.log10(p);
  if (!(d > 0)) fail('That pressure is too high for these Antoine constants');
  const t = b / d - c;
  if (!(t > -KELVIN)) fail('These constants give a temperature below absolute zero');
  return t;
}

const kelvin = (t) => {
  if (!(t > -KELVIN)) fail('Temperature must be above −273.15 °C');
  return t + KELVIN;
};

/** Clausius–Clapeyron with constant ΔHvap (kJ/mol): pressure at `t2` °C from a known point (`t1` °C, `p1`). */
export const clausiusPressure = (dh, t1, p1, t2) => p1 * Math.exp(((-dh * 1000) / R) * (1 / kelvin(t2) - 1 / kelvin(t1)));

/** Clausius–Clapeyron: temperature (°C) at which the pressure is `p2`, from a known point (`t1` °C, `p1`) and ΔHvap (kJ/mol). */
export function clausiusTemperature(dh, t1, p1, p2) {
  const inverse = 1 / kelvin(t1) - (R * Math.log(p2 / p1)) / (dh * 1000);
  if (!(inverse > 0)) fail('This pressure is too high for the ΔHvap: the equation gives no finite temperature');
  return 1 / inverse - KELVIN;
}

/** Clausius–Clapeyron: ΔHvap (kJ/mol) from two points (`t1` °C, `p1`) and (`t2` °C, `p2`) in the same pressure unit. */
export function clausiusEnthalpy(t1, p1, t2, p2) {
  const [k1, k2] = [kelvin(t1), kelvin(t2)];
  if (k1 === k2) fail('The two temperatures must be different');
  if (p1 === p2) fail('The two pressures must be different');
  const dh = (R * Math.log(p2 / p1)) / (1 / k1 - 1 / k2) / 1000;
  if (!(dh > 0)) fail('The pressure must rise with temperature (ΔHvap would be negative)');
  return dh;
}
