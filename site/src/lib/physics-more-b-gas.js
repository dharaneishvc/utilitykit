// Ideal-gas heat capacities from degrees of freedom (classical equipartition). Pure: no DOM access.

import { R, K_B } from './physics-core.js';

export const GAS_TYPES = [
  ['monatomic', 'Monatomic (f = 3)'],
  ['diatomic', 'Diatomic, rigid (f = 5)'],
  ['vibrating', 'Diatomic with vibration (f = 7)'],
  ['polyatomic', 'Non-linear polyatomic (f = 6)'],
  ['custom', 'Custom f (enter below)'],
];

export const DOF = { monatomic: 3, diatomic: 5, vibrating: 7, polyatomic: 6 };

/** Molar heat capacities, ΔU and heat for `n` mol with f degrees of freedom warmed by dT at constant volume or pressure. */
export function heatGas({ n, f }, dT, process) {
  const cv = (f / 2) * R;
  const dU = n * cv * dT;
  const work = process === 'pressure' ? n * R * dT : 0;
  return { n, f, cv, cp: cv + R, gamma: 1 + 2 / f, dU, work, heat: dU + work };
}

/** Moles and the effective f of a mixture: ½fR is the mole-weighted mean of the Cv values. */
export const mixture = (a, b) => ({ n: a.n + b.n, f: (a.n * a.f + b.n * b.f) / (a.n + b.n) });

/** Mean energy of one molecule, ½·f·k·T, and of one mole, ½·f·R·T. */
export const energyPerMolecule = (f, T) => (f / 2) * K_B * T;
export const energyPerMole = (f, T) => (f / 2) * R * T;
