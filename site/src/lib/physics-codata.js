// Extra physical constants for the Class 11–12 physics tools.
// CODATA 2018 recommended values (exact SI 2019 constants live in physics-core.js).

import { C, H, E_CHARGE } from './physics-core.js';

export const EPS0 = 8.8541878128e-12; // vacuum permittivity, F/m
export const MU0 = 1.25663706212e-6; // vacuum permeability, N/A²
export const K_E = 1 / (4 * Math.PI * EPS0); // Coulomb constant ≈ 8.9875517923e9 N·m²/C²
export const M_E = 9.1093837015e-31; // electron mass, kg
export const M_P = 1.67262192369e-27; // proton mass, kg
export const M_N = 1.67492749804e-27; // neutron mass, kg
export const M_ALPHA = 6.6446573357e-27; // alpha particle mass, kg
export const U_KG = 1.6605390666e-27; // atomic mass unit, kg
export const U_MEV = 931.49410242; // atomic mass unit energy equivalent, MeV
export const M_H_U = 1.00782503223; // ¹H atom mass, u (AME2016)
export const M_N_U = 1.00866491595; // neutron mass, u
export const R_INF = 10973731.56816; // Rydberg constant, 1/m
export const A0 = 5.29177210903e-11; // Bohr radius, m
export const RY_EV = 13.605693122994; // Rydberg energy, eV
export const ALPHA_FS = 7.2973525693e-3; // fine-structure constant
export const SIGMA_SB = 5.670374419e-8; // Stefan–Boltzmann constant, W/(m²·K⁴) (exact-derived)
export const WIEN_B = 2.897771955e-3; // Wien displacement constant, m·K
export const HC_EV_NM = (H * C) / E_CHARGE * 1e9; // ≈ 1239.84198 eV·nm
export const I_REF = 1e-12; // reference sound intensity, W/m²

export const PARTICLES = [
  ['electron', 'Electron', M_E, -E_CHARGE],
  ['proton', 'Proton', M_P, E_CHARGE],
  ['alpha', 'Alpha particle', M_ALPHA, 2 * E_CHARGE],
  ['deuteron', 'Deuteron', 3.3435837724e-27, E_CHARGE],
];
