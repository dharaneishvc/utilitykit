// Hydrology and open-channel hydraulics: SCS curve-number runoff, channel sections, normal and critical depth. Pure: no DOM.

import { G, bisect } from './engineering-water-soil-numeric.js';

// ---------- SCS curve number ----------

export const SOIL_GROUPS = ['A', 'B', 'C', 'D'];

/** Curve number for antecedent moisture condition II by land use and hydrologic soil group A to D (USDA NEH-4 Sec. 4, TR-55). */
export const LAND_USES = [
  ['fallow', 'Fallow (bare soil)', [77, 86, 91, 94]],
  ['row-straight', 'Row crops, straight row, good condition', [67, 78, 85, 89]],
  ['row-contour', 'Row crops, contoured, good condition', [65, 75, 82, 86]],
  ['small-grain', 'Small grain, straight row, good condition', [63, 75, 83, 87]],
  ['pasture-fair', 'Pasture or range, fair condition', [49, 69, 79, 84]],
  ['pasture-good', 'Pasture or range, good condition', [39, 61, 74, 80]],
  ['meadow', 'Meadow (grass, not grazed), good condition', [30, 58, 71, 78]],
  ['woods-fair', 'Woods, fair condition', [36, 60, 73, 79]],
  ['woods-good', 'Woods, good condition', [30, 55, 70, 77]],
  ['farmstead', 'Farmsteads (buildings, lanes, lots)', [59, 74, 82, 86]],
  ['dirt-road', 'Dirt roads including right-of-way', [72, 82, 87, 89]],
  ['residential', 'Residential, 1/8 acre lots (65% impervious)', [77, 85, 90, 92]],
  ['commercial', 'Commercial and business (85% impervious)', [89, 92, 94, 95]],
  ['paved', 'Paved areas and roofs', [98, 98, 98, 98]],
];

/** Curve number for the dry (I), normal (II) or wet (III) antecedent moisture condition from the normal-condition CN (Chow, Maidment and Mays). */
export function adjustForMoisture(cn2, amc) {
  const cn = amc === 'I' ? (4.2 * cn2) / (10 - 0.058 * cn2) : amc === 'III' ? (23 * cn2) / (10 + 0.13 * cn2) : cn2;
  return Math.min(100, cn); // both formulas give 100 at CN 100, and rounding must not push S below zero
}

/** Potential retention S and initial abstraction Ia (mm) for a curve number, and the direct runoff depth Q (mm) from the rainfall depth p (mm). */
export function scsRunoff(p, cn, lambda) {
  const s = 25400 / cn - 254;
  const ia = lambda * s;
  return { s, ia, q: p > ia ? (p - ia) ** 2 / (p - ia + s) : 0 };
}

// ---------- Open-channel sections ----------

/** Flow area, wetted perimeter and top width at depth y. `b` is the bottom width (the pipe diameter for 'circ'), `z` the side slope H:V. */
export function section(shape, b, z, y) {
  if (shape === 'circ') {
    const theta = 2 * Math.acos(Math.min(1, Math.max(-1, 1 - (2 * y) / b)));
    return { a: (b * b * (theta - Math.sin(theta))) / 8, p: (b * theta) / 2, t: b * Math.sin(theta / 2) };
  }
  const side = shape === 'rect' ? 0 : z;
  const bottom = shape === 'tri' ? 0 : b;
  return { a: (bottom + side * y) * y, p: bottom + 2 * y * Math.sqrt(1 + side * side), t: bottom + 2 * side * y };
}

export const hydraulicRadius = (sec) => (sec.p > 0 ? sec.a / sec.p : 0);

/** Manning discharge (m³/s) of a section running full of uniform flow. */
export const manningFlow = (sec, n, s0) => (sec.a * hydraulicRadius(sec) ** (2 / 3) * Math.sqrt(s0)) / n;

export const specificEnergy = (sec, q, y) => y + (q * q) / (2 * G * sec.a * sec.a);

export const froude = (sec, q) => q / sec.a / Math.sqrt((G * sec.a) / sec.t);

/** Largest depth with a rising discharge in a pipe of diameter d (the maximum open-channel discharge is at about 0.938 d). */
function peakDepth(d, n, s0) {
  let [lo, hi] = [0.5 * d, d];
  const flow = (y) => manningFlow(section('circ', d, 0, y), n, s0);
  for (let i = 0; i < 100; i++) {
    const a = lo + (hi - lo) / 3;
    const c = hi - (hi - lo) / 3;
    if (flow(a) < flow(c)) lo = a;
    else hi = c;
  }
  return (lo + hi) / 2;
}

/** Depth where a monotonic f(y) − target changes sign, searching 0 to `top` (a pipe) or doubling upwards from 1 m; null when there is none. */
function solveDepth(f, top) {
  let hi = top ?? 1;
  while (top == null && f(hi) < 0 && hi < 1e6) hi *= 2;
  return f(hi) < 0 ? null : bisect(f, 0, hi);
}

/**
 * Normal (uniform-flow) depth from Manning's equation, or null when no depth exists. For a pipe the lower of the two depths is returned and
 * `capacity` is the largest discharge it can carry with a free surface.
 */
export function normalDepth({ shape, b, z, q, s0, n }) {
  const flow = (y) => manningFlow(section(shape, b, z, y), n, s0);
  const top = shape === 'circ' ? peakDepth(b, n, s0) : null;
  return { y: solveDepth((y) => flow(y) - q, top), capacity: top == null ? Infinity : flow(top) };
}

/** Critical depth from A³/T = Q²/g, or null when a pipe is too small for the discharge. */
export function criticalDepth({ shape, b, z, q }) {
  const target = (q * q) / G;
  return solveDepth((y) => {
    const sec = section(shape, b, z, y);
    return (sec.a > 0 ? sec.a ** 3 / sec.t : 0) - target;
  }, shape === 'circ' ? b : null);
}

/** Slope at which the discharge q is carried at critical depth yc (Manning). */
export function criticalSlope({ shape, b, z, q, n }, yc) {
  const sec = section(shape, b, z, yc);
  return ((q * n) / (sec.a * hydraulicRadius(sec) ** (2 / 3))) ** 2;
}

/** Depth with the same specific energy as y on the other side of the critical depth yc, or null when none exists (in a pipe). */
export function alternateDepth({ shape, b, z, q }, y, yc) {
  const energy = (x) => specificEnergy(section(shape, b, z, x), q, x);
  const target = energy(y);
  const f = (x) => energy(x) - target;
  if (y === yc) return yc;
  if (y > yc) {
    let lo = yc;
    for (let i = 0; i < 200 && f(lo) < 0; i++) lo /= 2;
    return f(lo) < 0 ? null : bisect(f, lo, yc);
  }
  let hi = shape === 'circ' ? b : yc * 2;
  while (shape !== 'circ' && f(hi) < 0 && hi < 1e9) hi *= 2;
  return f(hi) < 0 ? null : bisect(f, yc, hi);
}

/** Section proportions of the best hydraulic section: area a·y², perimeter p·y (R = y/2 for the rectangle, trapezoid and half-full pipe; the triangle takes z = 1). */
const BEST = {
  rect: () => ({ a: 2, p: 4, width: (y) => 2 * y, slope: 0 }),
  trap: (z) => {
    const k = 2 * Math.sqrt(1 + z * z) - z;
    return { a: k, p: 2 * k, width: (y) => 2 * y * (Math.sqrt(1 + z * z) - z), slope: z };
  },
  tri: () => ({ a: 1, p: 2 * Math.SQRT2, width: () => 0, slope: 1 }),
  circ: () => ({ a: Math.PI / 2, p: Math.PI, width: (y) => 2 * y, slope: 0 }),
};

/** Dimensions of the most efficient section of the given shape that carries q on slope s0: { y, b, z }. */
export function bestSection({ shape, z, q, s0, n }) {
  const k = BEST[shape](z);
  const y = ((q * n) / (k.a * (k.a / k.p) ** (2 / 3) * Math.sqrt(s0))) ** (3 / 8);
  return { y, b: k.width(y), z: k.slope };
}

/** Discharge and velocity of a pipe flowing full. */
export function fullPipe(d, n, s0) {
  const v = ((d / 4) ** (2 / 3) * Math.sqrt(s0)) / n;
  return { q: (v * Math.PI * d * d) / 4, v };
}
