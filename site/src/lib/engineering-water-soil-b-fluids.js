// Hydrostatic forces and dimensionless groups for the fluid-mechanics tools. Pure: no DOM.

export const G = 9.80665; // standard gravity, m/s²
const DEG = Math.PI / 180;

// Plane figures with a horizontal top edge: area, distance of the centroid from the top edge, extent along the surface and second
// moment of area about the horizontal centroidal axis. `w` is the width (the diameter of a circle), `hh` the height along the surface.
const SHAPES = {
  rect: (w, hh) => ({ area: w * hh, centroid: hh / 2, extent: hh, ig: (w * hh ** 3) / 12 }),
  triTop: (w, hh) => ({ area: (w * hh) / 2, centroid: hh / 3, extent: hh, ig: (w * hh ** 3) / 36 }),
  triApex: (w, hh) => ({ area: (w * hh) / 2, centroid: (2 * hh) / 3, extent: hh, ig: (w * hh ** 3) / 36 }),
  circle: (w) => ({ area: (Math.PI * w * w) / 4, centroid: w / 2, extent: w, ig: (Math.PI * w ** 4) / 64 }),
};

/**
 * Force (N) and centre of pressure on a plane surface inclined at `theta` degrees to the horizontal, its top edge `hTop` m below the
 * free surface. Distances along the surface (`ycp`, `belowCentroid`, `fromBottom`) are in metres; `ycp` is from the free-surface line.
 */
export function plane({ shape, w, hh, hTop, theta, rho }) {
  const { area, centroid, extent, ig } = SHAPES[shape](w, hh);
  const sin = Math.sin(theta * DEG);
  const depth = hTop + centroid * sin;
  const force = rho * G * depth * area;
  const yc = depth / sin;
  const belowCentroid = ig / (area * yc);
  const ycp = yc + belowCentroid;
  const top = hTop / sin;
  return { area, depth, force, ycp, hcp: ycp * sin, belowCentroid, fromBottom: top + extent - ycp, moment: force * (ycp - top) };
}

/**
 * Water on the concave side of a quadrant (centre of curvature O at the free surface) or of a semicircle (vertical diameter from the
 * free surface to depth 2R). The resultant passes through O; `fhDepth` is the depth of the line of action of the horizontal
 * component and `fvArm` the distance of the vertical component from the vertical through O.
 */
export function gate({ gateType, radius: r, width, rho }) {
  const k = rho * G * width * r * r;
  const quadrant = gateType === 'quadrant';
  const fh = quadrant ? k / 2 : 2 * k;
  const fv = (quadrant ? Math.PI / 4 : Math.PI / 2) * k;
  return { fh, fv, resultant: Math.hypot(fh, fv), angle: Math.atan2(fv, fh) / DEG, fhDepth: ((quadrant ? 2 : 4) * r) / 3, fvArm: (4 * r) / (3 * Math.PI) };
}

/** Differential U-tube manometer reading `h` m with B `z` m above A: the two terms of pA − pB (Pa), the difference and its head in m of the pipe fluid. */
export function manometer({ rho, rhoM, h, z }) {
  const reading = G * (rhoM - rho) * h;
  const elevation = G * rho * z;
  return { reading, elevation, dp: reading + elevation, head: (rhoM / rho - 1) * h + z };
}

const pick = (x, steps, last) => (steps.find(([limit]) => x < limit) || [0, last])[1];
const times = (n) => +n.toPrecision(3);

/** Symbols of the inputs, for naming what a blank field leaves out. */
const SYMBOL = { rho: 'ρ', mu: 'μ', cp: 'cp', k: 'k', v: 'v', len: 'L', beta: 'β', dT: 'ΔT', sigma: 'σ', dab: 'D', h: 'h', hm: 'hm', a: 'a', dp: 'Δp', f: 'f', ks: 'ks', alpha: 'α', t: 't' };

/** Each number: its inputs, its value and a one-line reading of what the value means. */
const NUMBERS = [
  {
    key: 'Re', label: 'Reynolds number Re = ρvL/μ', needs: ['rho', 'v', 'len', 'mu'], calc: (x) => (x.rho * x.v * x.len) / x.mu,
    read: (n) => `${pick(n, [[2300, 'Laminar'], [4000, 'Transitional']], 'Turbulent')} in a pipe (laminar below 2300, turbulent above 4000)`,
  },
  {
    key: 'Pr', label: 'Prandtl number Pr = cp·μ/k', needs: ['cp', 'mu', 'k'], calc: (x) => (x.cp * x.mu) / x.k,
    read: (n) => pick(n, [[0.1, 'Heat diffuses much faster than momentum (liquid metals)'], [1.5, 'Heat and momentum diffuse at similar rates (gases)'], [100, 'Momentum diffuses faster than heat (water, light liquids)']], 'Momentum diffuses far faster than heat (oils)'),
  },
  {
    key: 'Pe', label: 'Péclet number Pe = Re·Pr', needs: ['rho', 'v', 'len', 'cp', 'k'], calc: (x) => (x.rho * x.v * x.len * x.cp) / x.k,
    read: (n) => (n > 1 ? 'The flow carries more heat than conduction spreads' : 'Conduction spreads more heat than the flow carries'),
  },
  {
    key: 'Nu', label: 'Nusselt number Nu = hL/k', needs: ['h', 'len', 'k'], calc: (x) => (x.h * x.len) / x.k,
    read: (n) => (n > 1 ? `Convection moves ${times(n)} times the heat of pure conduction in the fluid` : 'Convection is no better than conduction through the still fluid'),
  },
  {
    key: 'St', label: 'Stanton number St = Nu/(Re·Pr) = h/(ρ·v·cp)', needs: ['h', 'rho', 'v', 'cp'], calc: (x) => x.h / (x.rho * x.v * x.cp),
    read: () => 'Heat transferred as a fraction of the heat the stream can carry',
  },
  {
    key: 'Gr', label: 'Grashof number Gr = gβΔT·L³ρ²/μ²', needs: ['beta', 'dT', 'len', 'rho', 'mu'], calc: (x) => (G * x.beta * x.dT * x.len ** 3 * x.rho ** 2) / x.mu ** 2,
    read: () => 'Buoyancy force relative to viscous force in natural convection',
  },
  {
    key: 'Ra', label: 'Rayleigh number Ra = Gr·Pr', needs: ['beta', 'dT', 'len', 'rho', 'mu', 'cp', 'k'], calc: (x) => (G * x.beta * x.dT * x.len ** 3 * x.rho ** 2 * x.cp) / (x.mu * x.k),
    read: (n) => `${n < 1e9 ? 'Laminar' : 'Turbulent'} natural-convection boundary layer (laminar below 10⁹)`,
  },
  {
    key: 'Fr', label: 'Froude number Fr = v/√(gL)', needs: ['v', 'len'], calc: (x) => x.v / Math.sqrt(G * x.len),
    read: (n) => (n < 1 ? 'Subcritical (tranquil) open-channel flow' : n > 1 ? 'Supercritical (rapid) open-channel flow' : 'Critical flow'),
  },
  {
    key: 'We', label: 'Weber number We = ρv²L/σ', needs: ['rho', 'v', 'len', 'sigma'], calc: (x) => (x.rho * x.v ** 2 * x.len) / x.sigma,
    read: (n) => (n > 1 ? 'Inertia dominates surface tension' : 'Surface tension dominates inertia'),
  },
  {
    key: 'Ma', label: 'Mach number Ma = v/a', needs: ['v', 'a'], calc: (x) => x.v / x.a,
    read: (n) => pick(n, [[0.3, 'Incompressible for most purposes'], [0.8, 'Subsonic, compressibility matters'], [1.2, 'Transonic'], [5, 'Supersonic']], 'Hypersonic'),
  },
  {
    key: 'Ca', label: 'Capillary number Ca = μv/σ', needs: ['mu', 'v', 'sigma'], calc: (x) => (x.mu * x.v) / x.sigma,
    read: (n) => (n < 1 ? 'Surface tension dominates viscous forces' : 'Viscous forces dominate surface tension'),
  },
  {
    key: 'Bo', label: 'Bond number Bo = ρgL²/σ', needs: ['rho', 'len', 'sigma'], calc: (x) => (x.rho * G * x.len ** 2) / x.sigma,
    read: (n) => `${n < 1 ? 'Surface tension dominates gravity (capillary effects)' : 'Gravity dominates surface tension'}; the density difference is taken as ρ`,
  },
  {
    key: 'Sc', label: 'Schmidt number Sc = μ/(ρD)', needs: ['mu', 'rho', 'dab'], calc: (x) => x.mu / (x.rho * x.dab),
    read: (n) => (n < 10 ? 'Gas-like: momentum and mass diffuse at similar rates' : 'Liquid-like: momentum diffuses much faster than mass'),
  },
  {
    key: 'Sh', label: 'Sherwood number Sh = hm·L/D', needs: ['hm', 'len', 'dab'], calc: (x) => (x.hm * x.len) / x.dab,
    read: (n) => (n > 1 ? `Convection moves ${times(n)} times the mass of pure diffusion` : 'Convection is no better than diffusion through the still fluid'),
  },
  {
    key: 'Le', label: 'Lewis number Le = Sc/Pr = k/(ρ·cp·D)', needs: ['k', 'rho', 'cp', 'dab'], calc: (x) => x.k / (x.rho * x.cp * x.dab),
    read: (n) => (n > 1 ? 'Heat diffuses faster than mass' : n < 1 ? 'Mass diffuses faster than heat' : 'Heat and mass diffuse equally fast'),
  },
  {
    key: 'Bi', label: 'Biot number Bi = hL/ks', needs: ['h', 'len', 'ks'], calc: (x) => (x.h * x.len) / x.ks,
    read: (n) => (n < 0.1 ? 'Below 0.1: the lumped-capacitance model is valid' : 'Above 0.1: temperature varies inside the solid, so the lumped model is not valid'),
  },
  {
    key: 'Fo', label: 'Fourier number Fo = αt/L²', needs: ['alpha', 't', 'len'], calc: (x) => (x.alpha * x.t) / x.len ** 2,
    read: (n) => (n > 0.2 ? 'Above 0.2: the one-term transient-conduction solution applies' : 'Below 0.2: too early for the one-term transient-conduction solution'),
  },
  {
    key: 'Eu', label: 'Euler number Eu = Δp/(ρv²)', needs: ['dp', 'rho', 'v'], calc: (x) => x.dp / (x.rho * x.v ** 2),
    read: () => 'Pressure force relative to inertia force',
  },
  {
    key: 'Sr', label: 'Strouhal number Sr = fL/v', needs: ['f', 'len', 'v'], calc: (x) => (x.f * x.len) / x.v,
    read: () => 'Vortex shedding behind a cylinder gives about 0.2 (Re 10³ to 10⁵)',
  },
];

/** Every number the given inputs can produce (blank inputs are null) and, for the others, the symbols still missing. */
export function dimensionless(x) {
  const done = [];
  const skipped = [];
  for (const n of NUMBERS) {
    const missing = n.needs.filter((id) => x[id] == null).map((id) => SYMBOL[id]);
    if (missing.length) skipped.push({ key: n.key, missing });
    else {
      const value = n.calc(x);
      done.push({ key: n.key, label: n.label, value, reading: n.read(value) });
    }
  }
  return { done, skipped };
}
