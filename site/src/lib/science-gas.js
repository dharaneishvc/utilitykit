// Gas concentration conversions between volume mixing ratios (ppm, ppb) and mass concentrations (mg/m³, µg/m³). Pure: no DOM access.

import { R } from './physics-core.js';

/** Gases offered by the converter: [chemical formula (also the option value), label]. */
export const GASES = [
  ['CO', 'CO, carbon monoxide'], ['CO2', 'CO₂, carbon dioxide'], ['SO2', 'SO₂, sulphur dioxide'], ['NO2', 'NO₂, nitrogen dioxide'],
  ['NO', 'NO, nitric oxide'], ['O3', 'O₃, ozone'], ['NH3', 'NH₃, ammonia'], ['H2S', 'H₂S, hydrogen sulphide'], ['CH4', 'CH₄, methane'],
  ['C6H6', 'C₆H₆, benzene'], ['CH2O', 'CH₂O, formaldehyde'],
];

/** Molar volume of an ideal gas in L/mol at t °C and p kPa (R·T/p; 1 J/kPa = 1 L). */
export const molarVolume = (t, p) => (R * (t + 273.15)) / p;

/** mg/m³ from ppm for molar mass M (g/mol) and molar volume Vm (L/mol): 1 ppm is 1 µmol of gas per mol of air. */
export const ppmToMgPerM3 = (ppm, M, Vm) => (ppm * M) / Vm;

/** ppm from mg/m³. */
export const mgPerM3ToPpm = (mg, M, Vm) => (mg * Vm) / M;
