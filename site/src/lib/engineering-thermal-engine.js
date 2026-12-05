// IC engine test arithmetic: Morse test, heat balance sheet and air consumption through an orifice. Pure: no DOM.

import { fail } from '../core/kit.js';

const G = 9.81; // m/s²
const R_AIR = 0.287; // kJ/kg·K
const CP_WATER = 4.187; // kJ/kg·K

/** Morse test: the indicated power of a cylinder is the brake power with all firing minus the brake power with that cylinder cut out. */
export function morse(bpAll, cuts) {
  const ip = cuts.map((c, i) => {
    if (c < 0) fail(`Cylinder ${i + 1}: a brake power cannot be negative`);
    if (!(c < bpAll)) fail(`Cylinder ${i + 1}: the brake power with it cut out (${c} kW) must be below the all-cylinder value (${bpAll} kW)`);
    return bpAll - c;
  });
  const total = ip.reduce((a, b) => a + b, 0);
  if (!(total > bpAll)) fail(`The indicated power (${Math.round(total * 1e3) / 1e3} kW) must exceed the brake power: check the readings`);
  return { ip, total, friction: total - bpAll, mechanical: bpAll / total };
}

/** Heat balance in kW for a test: heat in the fuel, brake power, cooling water, exhaust gas and the unaccounted remainder. */
export function heatBalance({ fuel, cv, bp, mw, dtw, mg, te, ta, cpg }) {
  const input = (fuel * cv) / 3600;
  if (bp > input) fail('Brake power cannot exceed the heat supplied by the fuel: check the fuel rate and calorific value');
  if (te < ta) fail('The exhaust temperature must not be below the ambient temperature');
  const water = (mw * CP_WATER * dtw) / 3600;
  const gas = (mg * cpg * (te - ta)) / 3600;
  return { input, brake: bp, water, gas, rest: input - bp - water - gas };
}

/** Air drawn through an orifice (`cd`, diameter `orifice` mm, manometer `hw` mm of water) and the volumetric efficiency of the engine. */
export function airConsumption({ cd, orifice, hw, bore, stroke, cyl, rpm, twoStroke, ta, pa, fuel }) {
  const rho = pa / (R_AIR * (ta + 273.15));
  const head = hw / rho; // metres of air: hw mm of water is hw/1000 m × 1000 kg/m³ ÷ ρair
  const volume = cd * (Math.PI / 4) * (orifice / 1000) ** 2 * Math.sqrt(2 * G * head); // m³/s
  const swept = ((Math.PI / 4) * (bore / 1000) ** 2 * (stroke / 1000) * cyl * rpm) / (twoStroke ? 60 : 120); // m³/s
  const mass = volume * rho * 3600; // kg/h
  return { rho, head, volume, swept, mass, etaV: volume / swept, ratio: mass / fuel };
}
