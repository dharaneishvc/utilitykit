import { fail, round } from '../core/kit.js';
import { N, S } from '../lib/inputs.js';
import { plane, gate, manometer, dimensionless } from '../lib/engineering-water-soil-b-fluids.js';
import { offset, rolling, fall, cutLength, bore } from '../lib/engineering-water-soil-b-pipework.js';
import { R, RHO0, LIMITS, toGeopotential, isa, atmosphere, heightFromPressure, densityAltitude, airspeeds } from '../lib/engineering-water-soil-b-atmosphere.js';

const sig = (x, digits = 5) => +x.toPrecision(digits);
const kN = (newtons) => sig(newtons / 1000);

// ---------- Hydrostatic force ----------
const planeRows = (v) => {
  const p = plane(v);
  return [
    { label: 'Hydrostatic force F = ρ·g·hc·A', value: kN(p.force), unit: 'kN', hint: 'Acts at right angles to the surface, through the centre of pressure' },
    { label: 'Depth of the centre of pressure', value: sig(p.hcp), unit: 'm', hint: v.theta < 90 ? `${sig(p.ycp)} m from the free-surface line, measured along the surface` : undefined },
    { label: 'Centre of pressure below the centroid', value: sig(p.belowCentroid), unit: 'm', hint: 'Measured along the surface' },
    { label: 'Centre of pressure above the bottom edge', value: sig(p.fromBottom), unit: 'm', hint: 'Measured along the surface' },
    { label: 'Moment about the top-edge hinge', value: kN(p.moment), unit: 'kN·m' },
    { label: 'Area A', value: sig(p.area), unit: 'm²' },
    { label: 'Depth of the centroid hc', value: sig(p.depth), unit: 'm' },
  ];
};

const gateRows = (v) => {
  const g = gate(v);
  return [
    { label: 'Resultant force', value: kN(g.resultant), unit: 'kN', hint: 'Passes through the centre of curvature of the gate' },
    { label: 'Horizontal component FH', value: kN(g.fh), unit: 'kN', hint: `Acts ${sig(g.fhDepth)} m below the free surface` },
    { label: 'Vertical component FV, downward', value: kN(g.fv), unit: 'kN', hint: `Weight of the water above the gate; acts ${sig(g.fvArm)} m from the vertical through the centre, on the gate side` },
    { label: 'Angle of the resultant below the horizontal', value: sig(g.angle), unit: '°' },
  ];
};

const manometerRows = (v) => {
  if (v.rhoM <= v.rho) fail('The manometer liquid must be denser than the fluid in the pipes');
  const m = manometer(v);
  return [
    { label: 'Pressure difference pA − pB', value: sig(m.dp), unit: 'Pa' },
    { label: 'Pressure difference pA − pB', value: sig(m.dp / 1000), unit: 'kPa' },
    { label: 'Pressure head difference', value: sig(m.head), unit: 'm of the pipe fluid' },
    { label: 'From the manometer reading, (ρm − ρ)·g·h', value: sig(m.reading), unit: 'Pa' },
    { label: 'From the height difference, ρ·g·z', value: sig(m.elevation), unit: 'Pa' },
  ];
};

// ---------- Dimensionless numbers ----------
const prop = (id, label, value, unit, max, o = {}) => N(id, label, value, { optional: true, gt: 0, unit, max, ...o });

// ---------- Pipe fitting ----------
const ANGLES = ['11.25', '22.5', '30', '45', '60', '90'];

const offsetRows = (o, angle) => [
  { label: 'Travel (diagonal, centre to centre of the fittings)', value: sig(o.travel), unit: 'mm', hint: 'Offset ÷ sin θ' },
  { label: 'Run (along the pipe)', value: sig(o.run), unit: 'mm', hint: 'Offset ÷ tan θ' },
  { label: 'Multiplier', value: sig(o.multiplier), hint: `1 ÷ sin ${angle}°, so travel = offset × multiplier` },
  { label: 'Shrink (take-up)', value: sig(o.shrink), unit: 'mm', hint: 'Offset × tan(θ/2) = travel − run, the length the offset uses up' },
];

const sizeRows = (flow, vel) => {
  const b = bore(flow, vel);
  return [
    b.size ? { label: 'Smallest nominal size (DN)', value: b.size, unit: 'mm' } : { label: 'Smallest nominal size (DN)', value: 'Above DN 100', hint: 'Choose a larger size from the pipe catalogue' },
    b.size && { label: 'Real velocity in that size', value: sig(b.velocity), unit: 'm/s', hint: `Design velocity ${vel} m/s` },
    { label: 'Theoretical bore', value: sig(b.theoretical), unit: 'mm', hint: 'd = √(4Q/(π·v))' },
  ];
};

// ---------- ISA ----------
const UNIT_M = { m: 1, ft: 0.3048, km: 1000 };
const KNOT = 1852 / 3600; // m/s
const MAX_MACH = 10;
const celsius = (T) => round(T - 273.15, 2);
const feet = (m) => `${round(m / UNIT_M.ft, 0)} ft`;
const knots = (v) => `${sig(v / KNOT, 4)} kt, ${sig(v * 3.6, 4)} km/h`;

/** Geopotential height (m) of an altitude typed in `unit`, after checking the range of the model. */
function geopotentialOf(alt, unit, type) {
  const metres = alt * UNIT_M[unit];
  const [lo, hi] = LIMITS[type];
  if (metres < lo || metres > hi) fail(`Altitude must be from ${round(lo / UNIT_M[unit], 1)} to ${round(hi / UNIT_M[unit], 1)} ${unit} (${type}) in the standard atmosphere`);
  return type === 'geometric' ? toGeopotential(metres) : metres;
}

const altitudeRows = (s) => [
  { label: 'Geopotential altitude H', value: round(s.H, 1), unit: 'm', hint: feet(s.H) },
  { label: 'Geometric altitude h', value: round(s.h, 1), unit: 'm', hint: feet(s.h) },
];

const stateRows = (s) => [
  { label: 'Temperature T', value: round(s.T, 2), unit: 'K', fmt: 2 },
  { label: 'Temperature T', value: celsius(s.T), unit: '°C', fmt: 2 },
  { label: 'Pressure p', value: sig(s.p), unit: 'Pa' },
  { label: 'Pressure p', value: sig(s.p / 1000), unit: 'kPa' },
  { label: 'Density ρ', value: sig(s.rho), unit: 'kg/m³' },
  { label: 'Speed of sound a', value: sig(s.a), unit: 'm/s' },
  { label: 'Dynamic viscosity μ', value: sig(s.mu), unit: 'Pa·s', fmt: 'sci' },
  { label: 'Kinematic viscosity ν', value: sig(s.nu), unit: 'm²/s', fmt: 'sci' },
  { label: 'Pressure ratio δ = p/p₀', value: sig(s.delta) },
  { label: 'Temperature ratio θ = T/T₀', value: sig(s.theta) },
  { label: 'Density ratio σ = ρ/ρ₀', value: sig(s.sigma) },
];

function pressureRows(p, dT) {
  const [pMax, pMin] = LIMITS.geopotential.map((H) => isa(H).p / 1000);
  if (p > pMax || p < pMin) fail(`The pressure must be from ${sig(pMin, 3)} kPa (86 km) to ${sig(pMax)} kPa (−500 m) in the standard atmosphere`);
  const s = atmosphere(heightFromPressure(p * 1000), dT);
  const [H, h] = altitudeRows(s);
  return [{ ...H, label: 'Pressure altitude (geopotential)' }, h, ...stateRows(s)];
}

function densityRows(alt, unit, oat) {
  const Hp = geopotentialOf(alt, unit, 'geopotential');
  const T = oat + 273.15;
  const Hd = densityAltitude(Hp, T);
  if (Hd == null) fail('The density altitude falls outside the standard atmosphere (−5000 m to 84,852 m)');
  const standard = isa(Hp);
  const rho = standard.p / (R * T);
  return [
    { label: 'Density altitude', value: round(Hd, 1), unit: 'm', hint: feet(Hd) },
    { label: 'Pressure altitude', value: round(Hp, 1), unit: 'm', hint: feet(Hp) },
    { label: 'ISA temperature at the pressure altitude', value: celsius(standard.T), unit: '°C', fmt: 2 },
    { label: 'Deviation from ISA (OAT − ISA)', value: round(T - standard.T, 2), unit: 'K', fmt: 2 },
    { label: 'Pressure p', value: sig(standard.p), unit: 'Pa', hint: `${sig(standard.p / 1000)} kPa` },
    { label: 'Air density ρ', value: sig(rho), unit: 'kg/m³' },
    { label: 'Density ratio σ = ρ/ρ₀', value: sig(rho / RHO0) },
  ];
}

function speedRows(H, dT, type, speed) {
  const r = airspeeds({ H, dT, type, speed });
  if (r.mach > MAX_MACH) fail(`That is Mach ${sig(r.mach, 3)}: the pitot relations for a perfect gas are not reliable above Mach ${MAX_MACH}`);
  return [
    { label: 'True airspeed TAS', value: sig(r.tas), unit: 'm/s', hint: knots(r.tas) },
    { label: 'Equivalent airspeed EAS = TAS·√σ', value: sig(r.eas), unit: 'm/s', hint: knots(r.eas) },
    { label: 'Calibrated airspeed CAS', value: sig(r.cas), unit: 'm/s', hint: knots(r.cas) },
    { label: 'Mach number', value: sig(r.mach) },
    { label: 'Dynamic pressure q = ρV²/2', value: sig(r.q), unit: 'Pa' },
    { label: 'Impact pressure qc', value: sig(r.qc), unit: 'Pa', hint: 'Pitot total pressure minus static pressure' },
    { label: 'Speed of sound a', value: sig(r.a), unit: 'm/s' },
    { label: 'Air density ρ', value: sig(r.rho), unit: 'kg/m³', hint: `σ = ${sig(r.sigma)}` },
  ];
}

function isaRows({ mode, alt, altUnit, altType, dT, p, oat, speed, speedType }) {
  if (mode === 'pressure') return pressureRows(p, dT);
  if (mode === 'density') return densityRows(alt, altUnit, oat);
  const H = geopotentialOf(alt, altUnit, altType);
  if (mode === 'speed') return speedRows(H, dT, speedType, speed);
  const s = atmosphere(H, dT);
  return [...stateRows(s), ...altitudeRows(s)];
}

const isaTable = () => ({
  head: ['Altitude (km)', 'T (K)', 'p (kPa)', 'ρ (kg/m³)', 'a (m/s)', 'σ = ρ/ρ₀'],
  rows: Array.from({ length: 21 }, (_, km) => {
    const s = atmosphere(toGeopotential(km * 1000));
    return [km, round(s.T, 2), sig(s.p / 1000), sig(s.rho), round(s.a, 2), sig(s.sigma)];
  }),
  caption: 'Standard atmosphere (ΔT = 0) at geometric altitudes',
});

export default [
  {
    id: 'hydrostatic-force-centre-of-pressure', name: 'Hydrostatic force and centre of pressure', type: 'calc', group: 'Fluid mechanics',
    desc: 'Hydrostatic force and centre of pressure on plane or curved surfaces, and pressure difference from a U-tube manometer.',
    keywords: ['hydrostatic force calculator', 'centre of pressure', 'center of pressure', 'total pressure on submerged surface', 'force on gate', 'dam wall force', 'tainter gate', 'manometer calculation', 'pressure on inclined plane', 'fluid mechanics', 'hydraulics', 'gate civil'],
    inputs: [
      S('mode', 'Calculation', [['plane', 'Plane surface'], ['gate', 'Quadrant or semicircular gate'], ['manometer', 'Differential U-tube manometer']]),
      S('shape', 'Plane shape', [['rect', 'Rectangle'], ['triTop', 'Triangle with base at top'], ['triApex', 'Triangle with apex at top'], ['circle', 'Circle']]),
      N('w', 'Width or diameter', 2, { unit: 'm', gt: 0, max: 1e4, help: 'Plane mode: width of the rectangle or triangle, or the diameter of the circle' }),
      N('hh', 'Height along the surface', 3, { unit: 'm', gt: 0, max: 1e4, help: 'Plane mode: not used for a circle' }),
      N('hTop', 'Depth of the top edge below the free surface', 1, { unit: 'm', min: 0, max: 1e4, help: 'Plane mode: vertical depth, 0 when the top edge is at the surface' }),
      N('theta', 'Inclination to the horizontal', 90, { unit: '°', min: 5, max: 90, help: 'Plane mode: 90° is a vertical surface' }),
      N('rho', 'Fluid density ρ', 1000, { unit: 'kg/m³', gt: 0, max: 30000, help: 'Water 1000, sea water about 1025; for the manometer, the fluid in the pipes' }),
      N('radius', 'Gate radius R', 2, { unit: 'm', gt: 0, max: 1000, help: 'Gate mode' }),
      N('width', 'Gate width W', 3, { unit: 'm', gt: 0, max: 1000, help: 'Gate mode: length along the axis of the curved surface' }),
      S('gateType', 'Gate shape', [['quadrant', 'Quadrant: centre at the free surface'], ['semicircle', 'Semicircle: vertical diameter from the free surface']]),
      N('rhoM', 'Manometer liquid density ρm', 13600, { unit: 'kg/m³', gt: 0, max: 30000, help: 'Manometer mode: mercury 13600' }),
      N('h', 'Manometer reading h', 0.25, { unit: 'm', min: 0, max: 1000, help: 'Manometer mode: difference of the levels of the manometer liquid' }),
      N('z', 'Height of B above A', 0, { unit: 'm', min: -1000, max: 1000, help: 'Manometer mode: negative when B is below A' }),
    ],
    compute: (v) => (v.mode === 'gate' ? gateRows(v) : v.mode === 'manometer' ? manometerRows(v) : planeRows(v)),
    formula: 'Plane surface: F = ρ·g·hc·A, where hc is the depth of the centroid = depth of the top edge + (centroid distance from the top edge)·sin θ\nyc = hc/sin θ;  ycp = yc + IG/(A·yc);  hcp = ycp·sin θ  (distances along the surface, from the free-surface line)\nIG about the horizontal centroidal axis: rectangle w·hh³/12, triangle w·hh³/36, circle π·d⁴/64\nMoment about the top-edge hinge = F·(ycp − distance of the top edge from the free-surface line)\nQuadrant gate (centre of curvature at the free surface, water on the concave side): FH = ρ·g·(R/2)·(R·W), FV = ρ·g·(π·R²/4)·W\nSemicircle (vertical diameter from the free surface to depth 2R): FH = ρ·g·R·(2R·W), FV = ρ·g·(π·R²/2)·W\nResultant = √(FH² + FV²) at atan(FV/FH) below the horizontal, through the centre of curvature\nU-tube manometer, B a height z above A: pA − pB = g·[(ρm − ρ)·h + ρ·z]',
    note: 'Educational estimate for a fluid at rest, with atmospheric pressure acting on both faces; a triangle is taken as isosceles so the centre of pressure lies on its axis. The gate forces assume water on the concave side. Check the design code before sizing a real gate, dam or tank wall.',
  },
  {
    id: 'dimensionless-numbers', name: 'Dimensionless numbers (Re, Pr, Nu, Gr, Fr, We, Ma, Sc and more)', type: 'calc', group: 'Fluid mechanics',
    desc: 'Reynolds, Prandtl, Nusselt, Grashof, Froude, Weber, Mach, Schmidt and other dimensionless numbers from fluid and flow data.',
    keywords: ['dimensionless numbers calculator', 'reynolds number', 'prandtl number', 'nusselt number', 'grashof number', 'rayleigh number', 'froude number', 'weber number', 'mach number', 'schmidt number', 'biot number', 'peclet number'],
    inputs: [
      prop('rho', 'Fluid density ρ', 998, 'kg/m³', 1e5, { help: 'Leave any field blank to skip the numbers that need it' }),
      prop('mu', 'Dynamic viscosity μ', 0.001, 'Pa·s', 1e9),
      prop('cp', 'Specific heat cp', 4182, 'J/(kg·K)', 1e5),
      prop('k', 'Thermal conductivity of the fluid k', 0.6, 'W/(m·K)', 1e4),
      prop('v', 'Velocity v', 1.5, 'm/s', 1e5),
      prop('len', 'Characteristic length L', 0.05, 'm', 1e6, { help: 'Pipe diameter, plate length or flow depth' }),
      prop('beta', 'Volumetric expansion coefficient β', 0.000207, '1/K', 1, { help: 'For a gas, 1/T with T in kelvin' }),
      N('dT', 'Temperature difference ΔT', 20, { optional: true, unit: 'K', min: 0, max: 1e4, help: 'Between the surface and the fluid' }),
      prop('sigma', 'Surface tension σ', 0.072, 'N/m', 10),
      prop('dab', 'Mass diffusivity D', 1e-9, 'm²/s', 1),
      prop('h', 'Heat transfer coefficient h', 1500, 'W/(m²·K)', 1e7),
      prop('hm', 'Mass transfer coefficient hm', 1e-5, 'm/s', 1e3),
      prop('a', 'Speed of sound a', 1480, 'm/s', 1e5),
      prop('dp', 'Pressure drop Δp', 5000, 'Pa', 1e12),
      prop('f', 'Frequency f', 10, 'Hz', 1e9, { help: 'Vortex shedding or oscillation frequency' }),
      prop('ks', 'Thermal conductivity of the solid ks', 45, 'W/(m·K)', 1e4, { help: 'For the Biot number' }),
      prop('alpha', 'Thermal diffusivity of the solid α', 1.2e-5, 'm²/s', 1, { help: 'For the Fourier number' }),
      N('t', 'Time t', 100, { optional: true, unit: 's', min: 0, max: 1e12, help: 'For the Fourier number' }),
    ],
    compute(values) {
      const { done, skipped } = dimensionless(values);
      if (!done.length) fail('Enter the inputs for at least one number, for example ρ, v, L and μ for the Reynolds number');
      return [
        ...done.map((d) => ({ label: d.label, value: sig(d.value, 4), hint: d.reading })),
        skipped.length > 0 && { label: 'Not calculated (inputs left blank)', value: skipped.map((s) => s.key).join(', '), hint: skipped.map((s) => `${s.key} needs ${s.missing.join(', ')}`).join('; ') },
      ];
    },
    formula: 'Re = ρvL/μ;  Pr = cp·μ/k;  Pe = Re·Pr;  Nu = hL/k;  St = Nu/(Re·Pr) = h/(ρ·v·cp)\nGr = g·β·ΔT·L³·ρ²/μ²;  Ra = Gr·Pr;  Fr = v/√(gL);  We = ρv²L/σ;  Ma = v/a;  Ca = μv/σ;  Bo = ρgL²/σ\nSc = μ/(ρD);  Sh = hm·L/D;  Le = Sc/Pr = k/(ρ·cp·D);  Bi = hL/ks;  Fo = αt/L²;  Eu = Δp/(ρv²);  Sr = fL/v\nPipe flow is laminar below Re 2300 and turbulent above 4000; a natural-convection boundary layer is laminar below Ra 10⁹; Bi below 0.1 allows the lumped model; Fo above 0.2 allows the one-term solution\ng = 9.80665 m/s²',
    note: 'The regime limits are rules of thumb for textbook geometries (pipe flow, vertical plates). Take the properties at the film or bulk temperature your course specifies. Sources: Cengel and Ghajar, Heat and Mass Transfer; Bird, Stewart and Lightfoot.',
  },
  {
    id: 'pipe-fitting-calculator', name: 'Pipe offset, fall and sizing calculator', type: 'calc', group: 'Building services',
    desc: 'Pipe offset travel and run, rolling offsets, drain fall, cut length after fittings and pipe diameter from flow, for plumbers and fitters.',
    keywords: ['pipe offset calculator', '45 degree offset travel', 'rolling offset calculator', 'conduit offset multiplier', 'pipe cut length calculator', 'drain slope calculator', 'gradient 1 in 40', 'pipe fall per metre', 'pipe size from flow rate', 'plumber calculator', 'pipe fitter maths', 'pipe ka slope kitna rakhein'],
    inputs: [
      S('mode', 'Calculation', [['offset', 'Offset'], ['rolling', 'Rolling offset'], ['fall', 'Fall (drain gradient)'], ['cut', 'Cut length between fittings'], ['size', 'Pipe size from flow']]),
      N('off', 'Offset', 300, { unit: 'mm', gt: 0, max: 1e5, help: 'Offset mode: distance between the centre lines of the two parallel pipes' }),
      S('ang', 'Angle of the fittings', ANGLES.map((a) => [a, `${a}°`]), '45'),
      N('roll', 'Roll', 200, { unit: 'mm', min: 0, max: 1e5, help: 'Rolling-offset mode: sideways movement' }),
      N('set', 'Set', 300, { unit: 'mm', min: 0, max: 1e5, help: 'Rolling-offset mode: movement in the other plane' }),
      N('len', 'Run length', 6000, { unit: 'mm', gt: 0, max: 1e6, help: 'Fall mode: horizontal length of the pipe' }),
      S('slope', 'Gradient', [['40', '1 in 40'], ['60', '1 in 60'], ['80', '1 in 80'], ['100', '1 in 100'], ['200', '1 in 200'], ['custom', 'Custom']]),
      N('n', 'Custom gradient: 1 in n', 40, { min: 1, max: 1e4, help: 'Fall mode, used when the gradient is Custom' }),
      N('cc', 'Centre to centre', 2000, { unit: 'mm', gt: 0, max: 1e6, help: 'Cut-length mode: between the centres of the two fittings' }),
      N('take', 'Take-off of each fitting', 25, { unit: 'mm', min: 0, max: 1e4, help: 'Cut-length mode: from the centre of the fitting to its face' }),
      N('eng', 'Pipe engagement in each fitting', 15, { unit: 'mm', min: 0, max: 1e4, help: 'Cut-length mode: how far the pipe goes into the socket' }),
      N('flow', 'Flow', 120, { unit: 'L/min', gt: 0, max: 1e5, help: 'Size mode' }),
      N('vel', 'Design velocity', 1.5, { unit: 'm/s', min: 0.3, max: 5, help: 'Size mode' }),
    ],
    compute({ mode, off, ang, roll, set, len, slope, n, cc, take, eng, flow, vel }) {
      const angle = +ang;
      if (mode === 'rolling') {
        if (roll === 0 && set === 0) fail('Roll and set cannot both be zero');
        const r = rolling(roll, set, angle);
        return [
          { label: 'True offset √(roll² + set²)', value: sig(r.trueOffset), unit: 'mm' },
          ...offsetRows(r, angle),
          { label: 'Angle of the offset plane from the set direction', value: sig(r.plane), unit: '°', hint: 'atan(roll ÷ set)' },
        ];
      }
      if (mode === 'fall') {
        const gradient = slope === 'custom' ? n : +slope;
        const f = fall(len, gradient);
        return [
          { label: 'Fall over the run', value: sig(f.drop), unit: 'mm', hint: `Gradient 1 in ${gradient}` },
          { label: 'Fall per metre of run', value: sig(f.perMetre), unit: 'mm/m' },
          { label: 'Slope', value: sig(f.percent), fmt: 'pct' },
          { label: 'Angle', value: sig(f.angle), unit: '°' },
        ];
      }
      if (mode === 'cut') {
        if (eng > take) fail('The engagement cannot be more than the take-off: the pipe would pass the centre of the fitting');
        const cut = cutLength(cc, take, eng);
        if (cut <= 0) fail('The centre-to-centre distance is too short: the two fittings use up all of it');
        return [
          { label: 'Cut length', value: sig(cut), unit: 'mm', hint: 'Centre to centre − 2 × take-off + 2 × engagement' },
          { label: 'Allowance per fitting', value: sig(take - eng), unit: 'mm', hint: 'Take-off − engagement: the part of the fitting that is not pipe' },
          { label: 'Total taken off the centre-to-centre distance', value: sig(2 * (take - eng)), unit: 'mm' },
        ];
      }
      if (mode === 'size') return sizeRows(flow, vel);
      return offsetRows(offset(off, angle), angle);
    },
    formula: 'Offset: travel = offset ÷ sin θ;  run = offset ÷ tan θ;  multiplier = 1 ÷ sin θ;  shrink (take-up) = offset × tan(θ/2) = travel − run\nRolling offset: true offset = √(roll² + set²), then as above; the plane of the offset is atan(roll ÷ set) from the set direction\nFall = run length ÷ n for a gradient of 1 in n;  slope % = 100 ÷ n;  angle = atan(1 ÷ n)\nCut length = centre to centre − 2 × take-off + 2 × engagement\nBore d = √(4Q/(π·v)) with Q in m³/s; the real velocity is Q divided by the area of the nominal size, taken as its bore',
    note: 'Educational estimate. Sizing from flow ignores friction loss and code limits, and treats the nominal size as the bore, which varies with pipe material and class: use the plumbing code and the pipe-friction tools for design. Take fitting dimensions for cut lengths from the maker\'s catalogue.',
  },
  {
    id: 'isa-atmosphere', name: 'International Standard Atmosphere and airspeeds', type: 'calc', group: 'Gas dynamics and aerospace',
    desc: 'Temperature, pressure, density and speed of sound in the ISA from altitude, plus density altitude and CAS, EAS, TAS and Mach.',
    keywords: ['standard atmosphere calculator', 'isa table', 'density altitude', 'pressure altitude', 'true airspeed', 'equivalent airspeed', 'calibrated airspeed', 'mach number', 'speed of sound at altitude', 'air density at altitude', 'aerodynamics', 'aviation'],
    inputs: [
      S('mode', 'Calculation', [['props', 'ISA properties at an altitude'], ['pressure', 'Altitude from pressure'], ['density', 'Density altitude from pressure altitude and temperature'], ['speed', 'Airspeed conversions']]),
      N('alt', 'Altitude', 5000, { min: -1e6, max: 1e6, help: 'Properties and airspeed modes: −500 to 86,000 m geometric (84,852 m geopotential). Density-altitude mode: the pressure altitude, always geopotential' }),
      S('altUnit', 'Altitude unit', [['m', 'm'], ['ft', 'ft'], ['km', 'km']]),
      S('altType', 'Altitude type', [['geometric', 'Geometric'], ['geopotential', 'Geopotential']]),
      N('dT', 'Temperature above the ISA, ΔT', 0, { unit: 'K', min: -100, max: 100, help: 'Properties, pressure and airspeed modes: shifts the temperature at the ISA pressure for the altitude' }),
      N('p', 'Pressure', 54.05, { unit: 'kPa', gt: 0, max: 1000, help: 'Altitude-from-pressure mode' }),
      N('oat', 'Outside air temperature', -10, { unit: '°C', min: -150, max: 150, help: 'Density-altitude mode' }),
      N('speed', 'Speed (m/s, or the Mach number itself)', 150, { min: 0, max: 1e5, help: 'Airspeed mode: metres per second, or the Mach number when the type is Mach' }),
      S('speedType', 'Speed type', [['cas', 'CAS (calibrated)'], ['eas', 'EAS (equivalent)'], ['tas', 'TAS (true)'], ['mach', 'Mach number']]),
    ],
    compute: (v) => ({ rows: isaRows(v), table: isaTable() }),
    formula: 'Layers (geopotential base height km, base temperature K, lapse rate K/km): 0, 288.15, −6.5 | 11, 216.65, 0 | 20, 216.65, +1.0 | 32, 228.65, +2.8 | 47, 270.65, 0 | 51, 270.65, −2.8 | 71, 214.65, −2.0\nGeopotential H = r·h/(r + h) with r = 6 356 766 m;  T = Tb + L·(H − Hb)\nL ≠ 0: p = pb·(T/Tb)^(−g0/(R·L));  L = 0: p = pb·exp(−g0·(H − Hb)/(R·Tb));  g0 = 9.80665 m/s², R = 287.05287 J/(kg·K)\nρ = p/(R·T);  a = √(γ·R·T), γ = 1.4;  μ = 1.458×10⁻⁶·T^1.5/(T + 110.4);  ν = μ/ρ\nDensity altitude: the ISA height whose density equals p/(R·T) at the pressure altitude and the actual temperature (bisection)\nMach M = TAS/a;  qc = p·[(1 + 0.2M²)^3.5 − 1] for M ≤ 1, and p·[166.92·M⁷/(7M² − 1)^2.5 − 1] for M > 1\nCAS = the speed that gives the same qc at sea level (p0, a0);  EAS = TAS·√σ',
    note: 'The ISA is a reference model for dry air; real density altitude depends on the actual temperature and pressure. A temperature above the ISA keeps the ISA pressure for that altitude and raises T. CAS and Mach use the pitot relations of a perfect gas (γ = 1.4). Educational use only, not for flight planning.',
  },
];
