// Water-treatment unit sizing: sedimentation tank, rapid sand filter, mixers and chemical doses. Pure: no DOM.

import { G } from './engineering-water-soil-numeric.js';

export const SOLID_DENSITY = 2650; // kg/m³, sand and silt particles
const DAY = 86400; // s

/** Dynamic viscosity of water (Pa·s) at t °C: within about 2% from 0 to 100 °C. */
export const waterViscosity = (t) => 2.414e-5 * 10 ** (247.8 / (t + 133.15));

/** Density of water (kg/m³) at t °C, 0 to 40 °C (Tanaka et al., 2001). */
export const waterDensity = (t) => 999.97495 * (1 - ((t - 3.983035) ** 2 * (t + 301.797)) / (522528.9 * (t + 69.34881)));

/**
 * Plain sedimentation tank for a flow q (MLD). The plan area is the larger of the area for the surface overflow rate `sor` (m³/m²·d) and the
 * area for the detention time `det` (h) at the side water depth. `stokes` is the smallest particle (m) that settles in the overflow velocity.
 */
export function sedimentationTank({ q, sor, det, depth, shape, ratio, weirLoad, temp }) {
  const flow = q * 1000;
  const byOverflow = flow / sor;
  const byDetention = (flow * det) / 24 / depth;
  const area = Math.max(byOverflow, byDetention);
  const width = Math.sqrt(area / ratio);
  const diameter = Math.sqrt((4 * area) / Math.PI);
  const velocity = flow / area / DAY;
  const [mu, rho] = [waterViscosity(temp), waterDensity(temp)];
  const stokes = Math.sqrt((18 * mu * velocity) / (G * (SOLID_DENSITY - rho)));
  return {
    byOverflow, byDetention, area, governs: byDetention > byOverflow ? 'detention time' : 'surface overflow rate',
    width, length: ratio * width, diameter, weir: flow / weirLoad, periphery: Math.PI * diameter,
    volume: area * depth, overflowRate: flow / area, detention: (area * depth * 24) / flow, velocity,
    stokes, reynolds: (rho * velocity * stokes) / mu,
    circular: shape === 'circ',
  };
}

/**
 * Rapid sand filters for a flow q (MLD): total area at the filtration rate (m/h), the number of units N = 1.22√Q (at least two), the plan size
 * of each unit at length : breadth `ratio`, and the backwash water per cycle at `bwRate` (m/h) for `bwTime` (min).
 */
export function rapidSandFilter({ q, rate, bwRate, bwTime, ratio }) {
  const flow = q * 1000;
  const area = flow / 24 / rate;
  const units = Math.max(2, Math.ceil(1.22 * Math.sqrt(q)));
  const each = area / units;
  const width = Math.sqrt(each / ratio);
  return {
    area, units, each, width, length: ratio * width,
    backwash: (bwRate * each * bwTime) / 60, backwashRate: (bwRate * each) / 60,
    rateOneOut: flow / 24 / (each * (units - 1)),
  };
}

/** Rapid-mix or flocculation basin for a flow q (MLD) at velocity gradient g (1/s) and detention t (s): volume (m³), power (W) and the product G·t. */
export function mixingBasin({ q, g, t, temp }) {
  const volume = ((q * 1000) / DAY) * t;
  return { volume, power: g * g * waterViscosity(temp) * volume, gt: g * t };
}

/** Daily chemical quantities for a flow q (MLD); doses in mg/L, `avail` is the available chlorine in bleaching powder (%). */
export function chemicalDoses({ q, demand, residual, avail, alum }) {
  const flow = q * 1000;
  const dose = demand + residual;
  const chlorine = (flow * dose) / 1000;
  return { dose, chlorine, bleaching: chlorine / (avail / 100), alum: (flow * alum) / 1000, alkalinity: 0.5 * alum };
}
