// Fuel arithmetic: Dulong heating value, air and flue gas per kg of fuel, and excess air from an Orsat analysis. Pure: no DOM.

import { fail } from '../core/kit.js';

const O2_IN_AIR = 0.232; // mass fraction of oxygen in air
const LATENT = 2442; // kJ/kg: latent heat of the water vapour in the flue gas
const N2_PER_O2 = 0.264; // volume ratio used in the Orsat excess-air formula

/** Ultimate analysis in mass % (c, h, o, n, s, ash, moist) burnt with `excess` % excess air; every result is per kg of fuel. */
export function combustion({ c, h, o, n, s, ash, moist }, excess) {
  const total = c + h + o + n + s + ash + moist;
  if (total > 100.5) fail(`The analysis adds up to ${Math.round(total * 100) / 100} %: it cannot exceed 100 %`);
  const [C, H, O, N, S, M] = [c, h, o, n, s, moist].map((x) => x / 100);
  const hhv = 33823 * C + 144250 * (H - O / 8) + 9419 * S;
  if (!(hhv > 0)) fail('This analysis gives no positive heating value: check the oxygen and hydrogen percentages');
  const o2 = (8 * C) / 3 + 8 * H + S - O;
  if (!(o2 > 0)) fail('The fuel holds more oxygen than it needs, so no air is required: check the analysis');
  const theoretical = o2 / O2_IN_AIR;
  const actual = theoretical * (1 + excess / 100);
  const flue = { 'Carbon dioxide (CO₂)': (11 * C) / 3, 'Water vapour (H₂O)': 9 * H + M, 'Sulphur dioxide (SO₂)': 2 * S, 'Nitrogen (N₂)': (1 - O2_IN_AIR) * actual + N, 'Excess oxygen (O₂)': O2_IN_AIR * (actual - theoretical) };
  return { total, hhv, lhv: hhv - LATENT * (9 * H + M), o2, theoretical, actual, flue, fluePerKg: Object.values(flue).reduce((a, b) => a + b, 0) };
}

/** Orsat readings (% by volume, dry): nitrogen by difference and the excess air %. */
export function orsat({ co2, o2, co }) {
  const n2 = 100 - co2 - o2 - co;
  if (!(n2 > 0)) fail('CO₂ + O₂ + CO must be below 100 %: the rest of the dry flue gas is nitrogen');
  const free = o2 - co / 2;
  if (free < 0) fail('O₂ − CO/2 is negative: the fuel is short of air, so the excess-air formula does not apply');
  const room = N2_PER_O2 * n2 - free;
  if (!(room > 0)) fail('These readings leave no room for the nitrogen that came with the air: check the O₂ reading');
  return { n2, excess: (free / room) * 100, sum: co2 + o2 + co / 2 };
}
