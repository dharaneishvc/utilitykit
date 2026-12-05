// Gauss's law: electric field and potential of symmetric charged bodies in a uniform medium. Pure: no DOM access.

import { EPS0 } from './physics-codata.js';

const FOUR_PI = 4 * Math.PI;
export const NANO = 1e9; // C → nC

/**
 * Charged-body models. `model(q, R, e)` takes the charge amount q (C for spheres, C/m for the line, C/m³ for the solid cylinder,
 * C/m² for sheets), the radius R (m) and the permittivity e = ε₀·ε_r, and returns functions of the distance r (m) from the
 * centre, axis or plane: E(r) field (outward positive), V(r) potential, Q(r) charge inside the Gaussian surface and
 * area(r) of that surface (per metre of length for line and cylinder, per unit sheet area for sheets).
 * `inside` and `outside` are E(R⁻) and E(R⁺) (null where the shape has no surface); `extras` are derived charge densities in SI units.
 * `radius` says whether R is used. At r = R the outside value applies.
 */
export const SHAPES = {
  sphere: {
    name: 'Solid insulating sphere (uniform volume charge)', potential: 'Potential V(r) relative to infinity', unit: 'nC', radius: true,
    model: (q, R, e) => ({
      E: (r) => (r < R ? (q * r) / (FOUR_PI * e * R ** 3) : q / (FOUR_PI * e * r * r)),
      V: (r) => (r < R ? (q * (3 * R * R - r * r)) / (2 * FOUR_PI * e * R ** 3) : q / (FOUR_PI * e * r)),
      Q: (r) => (r < R ? q * (r / R) ** 3 : q),
      area: (r) => FOUR_PI * r * r,
      inside: q / (FOUR_PI * e * R * R), outside: q / (FOUR_PI * e * R * R),
      extras: [['Volume charge density ρ = 3Q / (4πR³)', (3 * q) / (FOUR_PI * R ** 3), 'nC/m³']],
    }),
  },
  shell: {
    name: 'Conducting sphere or thin shell', potential: 'Potential V(r) relative to infinity', unit: 'nC', radius: true,
    model: (q, R, e) => ({
      E: (r) => (r < R ? 0 : q / (FOUR_PI * e * r * r)),
      V: (r) => q / (FOUR_PI * e * Math.max(r, R)),
      Q: (r) => (r < R ? 0 : q),
      area: (r) => FOUR_PI * r * r,
      inside: 0, outside: q / (FOUR_PI * e * R * R),
      extras: [['Surface charge density σ = Q / (4πR²)', q / (FOUR_PI * R * R), 'nC/m²']],
    }),
  },
  line: {
    name: 'Infinite line of charge (λ per metre)', potential: 'Potential difference V(r) − V(R)', unit: 'nC/m', radius: true,
    model: (q, R, e) => ({
      E: (r) => q / (2 * Math.PI * e * r),
      V: (r) => (-q / (2 * Math.PI * e)) * Math.log(r / R),
      Q: () => q,
      area: (r) => 2 * Math.PI * r,
      inside: null, outside: null, extras: [],
    }),
  },
  cylinder: {
    name: 'Solid insulating cylinder (uniform ρ), infinitely long', potential: 'Potential difference V(r) − V(R)', unit: 'nC/m', radius: true,
    model: (q, R, e) => ({
      E: (r) => (r < R ? (q * r) / (2 * e) : (q * R * R) / (2 * e * r)),
      V: (r) => (r < R ? (q * (R * R - r * r)) / (4 * e) : (-q * R * R * Math.log(r / R)) / (2 * e)),
      Q: (r) => Math.PI * Math.min(r, R) ** 2 * q,
      area: (r) => 2 * Math.PI * r,
      inside: (q * R) / (2 * e), outside: (q * R) / (2 * e),
      extras: [['Charge per unit length λ = ρπR²', Math.PI * R * R * q, 'nC/m']],
    }),
  },
  sheet: {
    name: 'Infinite non-conducting sheet (σ per m²)', potential: 'Potential difference V(r) − V(sheet)', unit: 'nC/m²',
    model: (q, _R, e) => ({
      E: () => q / (2 * e),
      V: (r) => (-q * r) / (2 * e),
      Q: () => q,
      area: () => 2,
      inside: null, outside: null, extras: [],
    }),
  },
  plate: {
    name: 'Infinite conducting plate (σ on each face)', potential: 'Potential difference V(r) − V(surface)', unit: 'nC/m²',
    model: (q, _R, e) => ({
      E: () => q / e,
      V: (r) => (-q * r) / e,
      Q: () => q,
      area: () => 1,
      inside: 0, outside: q / e,
      extras: [['Total charge per unit area, both faces (2σ)', 2 * q, 'nC/m²']],
    }),
  },
};

/** Model for a shape with the charge amount in nC-based units, R in metres and relative permittivity epsR. */
export const fieldModel = (shape, qNano, R, epsR) => SHAPES[shape].model(qNano / NANO, R, EPS0 * epsR);
