// International Standard Atmosphere (ISO 2533, ICAO Doc 7488) and pitot airspeed relations for air as a perfect gas. Pure: no DOM.

export const G0 = 9.80665; // m/s²
export const R = 287.05287; // J/(kg·K)
export const GAMMA = 1.4;
export const T0 = 288.15; // K
export const P0 = 101325; // Pa
export const RHO0 = P0 / (R * T0); // kg/m³
export const A0 = Math.sqrt(GAMMA * R * T0); // speed of sound at sea level, m/s
const EARTH_RADIUS = 6356766; // m, defines geopotential height

export const toGeopotential = (h) => (EARTH_RADIUS * h) / (EARTH_RADIUS + h);
export const toGeometric = (H) => (EARTH_RADIUS * H) / (EARTH_RADIUS - H);

/** Altitude range of the model (m): −500 m to 86 km geometric, which is 84 852 m geopotential. */
export const LIMITS = { geometric: [-500, 86000], geopotential: [-500, toGeopotential(86000)] };

// Pressure at geopotential height H inside a layer [base height (m), base temperature (K), lapse rate (K/m), base pressure (Pa)].
const layerPressure = ([hb, tb, lapse, pb], H) =>
  (lapse === 0 ? pb * Math.exp((-G0 * (H - hb)) / (R * tb)) : pb * ((tb + lapse * (H - hb)) / tb) ** (-G0 / (R * lapse)));

// Each base pressure follows from the layer below it, starting at sea level (within 7 ppm of the tabulated values).
const LAYERS = [];
for (const [hb, tb, lapse] of [[0, 288.15, -0.0065], [11000, 216.65, 0], [20000, 216.65, 0.001], [32000, 228.65, 0.0028], [47000, 270.65, 0], [51000, 270.65, -0.0028], [71000, 214.65, -0.002]]) {
  LAYERS.push([hb, tb, lapse, LAYERS.length ? layerPressure(LAYERS[LAYERS.length - 1], hb) : P0]);
}

export const BASE_PRESSURES = LAYERS.map((layer) => layer[3]);

/** Standard temperature (K) and pressure (Pa) at geopotential height H (m). */
export function isa(H) {
  let i = LAYERS.length - 1;
  while (i > 0 && H < LAYERS[i][0]) i--;
  return { T: LAYERS[i][1] + LAYERS[i][2] * (H - LAYERS[i][0]), p: layerPressure(LAYERS[i], H) };
}

/** Air state at geopotential height H with the temperature `dT` K above the ISA (the pressure stays the ISA value at that height). */
export function atmosphere(H, dT = 0) {
  const { T: standard, p } = isa(H);
  const T = standard + dT;
  const rho = p / (R * T);
  const mu = (1.458e-6 * T ** 1.5) / (T + 110.4); // Sutherland's law
  return { H, h: toGeometric(H), T, p, rho, a: Math.sqrt(GAMMA * R * T), mu, nu: mu / rho, delta: p / P0, theta: T / T0, sigma: rho / RHO0 };
}

/** Geopotential height (m) at which the standard pressure is p (Pa), by inverting the layer that holds it. */
export function heightFromPressure(p) {
  let i = LAYERS.length - 1;
  while (i > 0 && p > LAYERS[i][3]) i--;
  const [hb, tb, lapse, pb] = LAYERS[i];
  return lapse === 0 ? hb - ((R * tb) / G0) * Math.log(p / pb) : hb + (tb / lapse) * ((p / pb) ** (-(R * lapse) / G0) - 1);
}

/** Root of an increasing function f on [lo, hi] by bisection. */
function solve(f, lo, hi) {
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    if (f(mid) < 0) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

const DENSITY_RANGE = [-5000, LIMITS.geopotential[1]];
const standardDensity = (H) => {
  const { T, p } = isa(H);
  return p / (R * T);
};

/** Density altitude (m): the standard-atmosphere height whose density equals the air density at pressure altitude Hp (m) and temperature T (K). Null outside −5 km to 84.85 km. */
export function densityAltitude(Hp, T) {
  const rho = isa(Hp).p / (R * T);
  const [lo, hi] = DENSITY_RANGE;
  return rho > standardDensity(lo) || rho < standardDensity(hi) ? null : solve((H) => rho - standardDensity(H), lo, hi);
}

/** Pitot impact pressure over static pressure at Mach M: isentropic up to Mach 1, then with the normal shock ahead of the tube (Rayleigh). */
export function impactRatio(M) {
  const m2 = M * M;
  if (M <= 1) return (1 + ((GAMMA - 1) / 2) * m2) ** (GAMMA / (GAMMA - 1)) - 1;
  return (((GAMMA + 1) / 2) * m2) ** (GAMMA / (GAMMA - 1)) * ((GAMMA + 1) / (2 * GAMMA * m2 - (GAMMA - 1))) ** (1 / (GAMMA - 1)) - 1;
}

/** Mach number for a given impact ratio: the inverse of impactRatio. */
export function machFromImpact(r) {
  if (r <= impactRatio(1)) return Math.sqrt((2 / (GAMMA - 1)) * ((r + 1) ** ((GAMMA - 1) / GAMMA) - 1));
  let hi = 2;
  while (impactRatio(hi) < r && hi < 1e6) hi *= 2;
  return solve((M) => impactRatio(M) - r, 1, hi);
}

/**
 * Convert one airspeed (`type` 'tas', 'eas', 'cas' in m/s, or 'mach') at geopotential height H and ISA deviation dT into the others,
 * with the dynamic pressure q = ρV²/2 and the pitot impact pressure qc (Pa) of the true airspeed.
 */
export function airspeeds({ H, dT, type, speed }) {
  const s = atmosphere(H, dT);
  let tas = speed;
  if (type === 'mach') tas = speed * s.a;
  else if (type === 'eas') tas = speed / Math.sqrt(s.sigma);
  else if (type === 'cas') tas = s.a * machFromImpact((P0 * impactRatio(speed / A0)) / s.p);
  const mach = tas / s.a;
  const qc = s.p * impactRatio(mach);
  return { ...s, tas, mach, eas: tas * Math.sqrt(s.sigma), cas: A0 * machFromImpact(qc / P0), qc, q: 0.5 * s.rho * tas * tas };
}
