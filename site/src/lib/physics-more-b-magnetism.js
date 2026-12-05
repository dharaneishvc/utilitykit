// Magnetic force, dipoles and the tangent galvanometer. Pure: no DOM access.

import { fail } from '../core/kit.js';
import { sind, cosd } from './physics-more-core.js';

const MU0_4PI = 1e-7; // T·m/A, the textbook value of μ₀/4π
const MU0 = 4 * Math.PI * MU0_4PI;

/** Force on a straight wire of length L carrying I at angle θ to the field B. */
export const wireForce = (B, I, L, angle) => B * I * L * sind(angle);

/** Torque, potential energy and the work to turn a dipole m from θ = 0° to θ in a field B. */
export const dipoleInField = (m, B, angle) => ({
  torque: m * B * sind(angle),
  energy: -m * B * cosd(angle),
  work: m * B * (1 - cosd(angle)),
});

/** Fields at distance r on the axis and on the perpendicular bisector of a magnet of moment m and half-length l (0 = short). */
export function magnetFields(m, r, l) {
  if (!(r > l)) fail('The distance r must be greater than the half-length l: the point has to lie outside the magnet');
  return {
    axial: (MU0_4PI * 2 * m * r) / (r * r - l * l) ** 2,
    equatorial: (MU0_4PI * m) / (r * r + l * l) ** 1.5,
  };
}

/** Reduction factor K = 2·r·B_H/(μ₀N) in amperes, so that I = K·tanθ. */
export const reductionFactor = (r, N, BH) => (2 * r * BH) / (MU0 * N);
