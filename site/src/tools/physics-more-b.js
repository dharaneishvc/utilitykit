import { fail } from '../core/kit.js';
import { N, I, TA, S } from '../lib/inputs.js';
import { sig, rad, deg, parseRows } from '../lib/physics-more-core.js';
import { errorAnalysis } from '../lib/physics-measure.js';
import { parsePoints, analyseVT } from '../lib/physics-more-mechanics.js';
import { ERROR_EXPERIMENTS, resultError, plusMinus } from '../lib/physics-more-practical.js';
import { LENS_METHODS, lensReadings, surface, sphere, slab, surfacePower, imageNature } from '../lib/physics-more-b-optics.js';
import { GAS_TYPES, DOF, heatGas, mixture, energyPerMolecule, energyPerMole } from '../lib/physics-more-b-gas.js';
import { wireForce, dipoleInField, magnetFields, reductionFactor } from '../lib/physics-more-b-magnetism.js';

const MAX_TURNING_ROWS = 8;
const EXPERIMENTS = Object.entries(ERROR_EXPERIMENTS);

// ---------- Velocity–time graph ----------

function graphRows({ points, x0 }) {
  const r = analyseVT(parsePoints(points), x0);
  const turns = r.events.filter((e) => e.turning);
  const turningRows = turns.length
    ? turns.slice(0, MAX_TURNING_ROWS).map((e, i) => ({ label: `Turning point ${i + 1} (v = 0, direction reverses)`, value: `t = ${sig(e.t)} s, x = ${sig(e.x)} m` }))
    : [{ label: 'Turning points', value: 'None: the velocity never changes sign' }];
  if (turns.length > MAX_TURNING_ROWS) turningRows.push({ label: 'More turning points', value: `${turns.length - MAX_TURNING_ROWS} more not listed` });
  return {
    rows: [
      { label: 'Total displacement', value: sig(r.disp), unit: 'm' },
      { label: 'Total distance travelled', value: sig(r.dist), unit: 'm' },
      { label: 'Average velocity', value: sig(r.disp / r.time), unit: 'm/s', hint: `displacement ÷ ${sig(r.time)} s` },
      { label: 'Average speed', value: sig(r.dist / r.time), unit: 'm/s', hint: `distance ÷ ${sig(r.time)} s` },
      { label: 'Final position', value: sig(r.final), unit: 'm' },
      { label: 'Maximum speed', value: sig(r.vmax.v), unit: 'm/s', hint: `first reached at t = ${sig(r.vmax.t)} s` },
      ...turningRows,
    ],
    table: {
      head: ['From t (s)', 'To t (s)', 'Acceleration (m/s²)', 'Displacement (m)', 'Distance (m)', 'Position at the end (m)'],
      rows: r.segments.map((s) => [sig(s.t1), sig(s.t2), sig(s.a), sig(s.dx), sig(s.d), sig(s.x)]),
      caption: 'One row per straight segment of the graph',
    },
  };
}

// ---------- Practical result with error ----------

const VALUES_HELP = `One quantity per line as symbol = value ± error, in the units shown. ${EXPERIMENTS.map(([, e]) => `${e.label}: ${e.vars.map(([s, u]) => `${s} (${u})`).join(', ')}`).join(' · ')}. For the pendulum, t is the time for the n oscillations below.`;

const plainOrSci = (x) => (x !== 0 && (Math.abs(x) >= 1e6 || Math.abs(x) < 1e-3) ? 'sci' : 'num');

function practicalRows({ experiment, values, n }) {
  const { exp, value, abs, rel, rows } = resultError(experiment, values, { n });
  const written = (x, dx, unit) => `${plusMinus(x, dx)} ${unit}`;
  return {
    rows: [
      { label: exp.label, value: written(value, abs, exp.unit), hint: `${sig(rel * 100, 3)}% maximum error` },
      { label: 'Calculated value', value: sig(value), unit: exp.unit, fmt: plainOrSci(value) },
      { label: 'Maximum absolute error', value: sig(abs), unit: exp.unit, fmt: plainOrSci(abs) },
      { label: 'Relative error', value: sig(rel, 3) },
      { label: 'Percentage error', value: sig(rel * 100, 3), fmt: 'pct' },
      exp.si && { label: 'In SI units', value: written(value * exp.si[1], abs * exp.si[1], exp.si[0]) },
    ],
    table: {
      head: ['Quantity', 'Value', 'Error', 'Power in the formula', 'Share of the total error (%)', 'Flag'],
      rows,
      caption: `${exp.formula}; relative error = Σ |power| × Δx/x`,
    },
  };
}

// ---------- Focal length practicals ----------

function lensRows({ method, data, accepted }) {
  const m = LENS_METHODS[method];
  const readings = lensReadings(method, parseRows(data, { label: 'Readings', columns: [2], min: 1, max: 15 }));
  const e = errorAnalysis(readings.map((r) => r.f));
  const several = readings.length > 1;
  return {
    rows: [
      { label: method === 'contact' ? 'Mean focal length of the concave lens' : 'Mean focal length f', value: sig(e.mean), unit: 'cm' },
      several && { label: 'Mean absolute deviation Δf', value: sig(e.mae, 3), unit: 'cm' },
      several && { label: 'Result with error', value: `${plusMinus(e.mean, e.mae)} cm` },
      several && { label: 'Relative error Δf/f', value: sig(e.rel, 3) },
      several && { label: 'Percentage error', value: sig(e.pct, 3), fmt: 'pct' },
      { label: 'Power of the lens', value: sig(100 / e.mean), unit: 'D' },
      { label: 'Nature of the lens', value: e.mean > 0 ? 'Convex (converging)' : 'Concave (diverging)' },
      accepted != null && { label: 'Deviation from the marked value', value: sig((100 * Math.abs(Math.abs(e.mean) - accepted)) / accepted, 3), fmt: 'pct' },
      { label: 'Convention used', value: m.rule },
    ],
    table: {
      head: ['No.', ...m.head, ...(m.extraHead ?? []), m.result, 'Deviation |f − f̄| (cm)'],
      rows: readings.map((r, i) => [i + 1, ...r.cells.map((c) => sig(c, 5)), sig(r.f, 5), sig(e.abs[i], 3)]),
    },
  };
}

// ---------- Refraction at spherical surfaces ----------

const distance = (v) => (Number.isFinite(v) ? { value: sig(v), unit: 'cm' } : { value: 'at infinity', hint: 'the rays are parallel' });
const magnification = (m) => (Number.isFinite(m) ? sig(m) : 'infinite');

function surfaceRows({ n1, n2, u, R }) {
  const s = surface(n1, n2, u, R);
  return [
    { label: 'Image distance v', ...distance(s.v) },
    { label: 'Magnification m = n₁v/(n₂u)', value: magnification(s.m) },
    { label: 'Nature of the image', value: imageNature(s.v, s.m) },
    R === 0
      ? { label: 'Surface power', value: 0, unit: 'D', hint: 'a plane surface has no power' }
      : { label: 'Surface power (n₂ − n₁)/R', value: sig(surfacePower(n1, n2, R)), unit: 'D' },
  ];
}

function sphereRows({ n1, n2, u, sphereR }) {
  const s = sphere(n1, n2, u, sphereR);
  return [
    { label: 'Final image distance from the back surface', ...distance(s.v2) },
    { label: 'Image from the first surface, v₁', ...distance(s.v1) },
    { label: 'Object for the second surface, u₂ = v₁ − 2R', ...distance(s.u2) },
    { label: 'Overall magnification', value: magnification(s.m) },
    { label: 'Nature of the final image', value: imageNature(s.v2, s.m) },
  ];
}

function slabRows({ n1, n2, angle, thickness }) {
  const s = slab(n1, n2, angle, thickness);
  return [
    { label: 'Lateral shift', value: sig(s.lateral), unit: 'cm', hint: 't sin(i − r)/cos r: sideways displacement of the emergent ray' },
    { label: 'Normal shift', value: sig(s.normal), unit: 'cm', hint: 't(1 − 1/n): how far an object seen straight through the slab seems to rise' },
    { label: 'Angle of refraction r', value: sig(s.r), unit: '°' },
  ];
}

const REFRACTION = { surface: surfaceRows, sphere: sphereRows, slab: slabRows };

// ---------- Specific heats of gases ----------

const gasOf = (kind, f, n) => ({ n, f: kind === 'custom' ? f : DOF[kind] });

function gasRows({ gas1, f1, n1, gas2, f2, n2, dT, temp, process }) {
  const first = gasOf(gas1, f1, n1);
  const second = gas2 !== 'none' && n2 > 0 ? gasOf(gas2, f2, n2) : null;
  const all = second ? mixture(first, second) : first;
  const h = heatGas(all, dT, process);
  const of = (name) => (second ? `${name} of the mixture` : name);
  return {
    rows: [
      { label: of('γ = Cp/Cv'), value: sig(h.gamma), hint: '1 + 2/f' },
      { label: of('Cv'), value: sig(h.cv), unit: 'J/(mol·K)', hint: `${sig(h.f / 2)} R` },
      { label: of('Cp'), value: sig(h.cp), unit: 'J/(mol·K)', hint: `Cv + R = ${sig(h.f / 2 + 1)} R` },
      { label: second ? 'Effective degrees of freedom' : 'Degrees of freedom f', value: sig(h.f), hint: second ? '(n₁f₁ + n₂f₂)/(n₁ + n₂)' : undefined },
      { label: 'Change in internal energy ΔU = nCvΔT', value: sig(h.dU), unit: 'J' },
      { label: `Heat supplied at constant ${process}`, value: sig(h.heat), unit: 'J' },
      { label: 'Work done by the gas', value: sig(h.work), unit: 'J', hint: process === 'pressure' ? 'nRΔT' : 'no change in volume' },
      { label: `Mean energy per molecule ½fkT at ${sig(temp)} K`, value: sig(energyPerMolecule(h.f, temp)), unit: 'J', fmt: 'sci' },
      { label: 'Mean translational energy per molecule (3/2)kT', value: sig(energyPerMolecule(3, temp)), unit: 'J', fmt: 'sci' },
      { label: 'Mean energy per mole ½fRT', value: sig(energyPerMole(h.f, temp)), unit: 'J/mol' },
    ],
    table: second ? {
      head: ['Gas', 'n (mol)', 'f', 'Cv (J/mol·K)', 'Cp (J/mol·K)', 'γ', 'ΔU (J)', 'Heat (J)', 'Work (J)', 'Energy per molecule (10⁻²¹ J)'],
      rows: [['Gas 1', first], ['Gas 2', second], ['Mixture', all]].map(([name, g]) => {
        const x = heatGas(g, dT, process);
        return [name, sig(x.n), sig(x.f), sig(x.cv, 5), sig(x.cp, 5), sig(x.gamma, 5), sig(x.dU), sig(x.heat), sig(x.work), sig(energyPerMolecule(x.f, temp) * 1e21, 5)];
      }),
    } : undefined,
  };
}

// ---------- Magnetic force, torque and dipoles ----------

const tesla = (label, value, hint) => ({ label, value, unit: 'T', fmt: 'sci', hint });

function magnetismRows({ mode, B, I: current, L, angle, N: turns, area, m, r, halfLength, BH, deflection }) {
  const moment = m ?? turns * current * area * 1e-4;
  if (mode === 'wire') {
    return [
      { label: 'Force on the wire F = BIL sinθ', value: sig(wireForce(B, current, L, angle)), unit: 'N', hint: 'perpendicular to both the wire and the field (Fleming’s left-hand rule)' },
      { label: 'Force per unit length', value: sig(wireForce(B, current, 1, angle)), unit: 'N/m' },
      { label: 'Maximum force (wire at 90° to the field)', value: sig(B * current * L), unit: 'N' },
    ];
  }
  if (mode === 'loop') {
    const d = dipoleInField(moment, B, angle);
    return [
      { label: 'Torque τ = mB sinθ', value: sig(d.torque), unit: 'N·m' },
      { label: m == null ? 'Magnetic moment m = NIA' : 'Magnetic moment m', value: sig(moment), unit: 'A·m²' },
      { label: 'Potential energy U = −mB cosθ', value: sig(d.energy), unit: 'J', hint: { 0: 'minimum: stable equilibrium', 180: 'maximum: unstable equilibrium' }[angle] },
      { label: 'Work to turn it from 0° to θ', value: sig(d.work), unit: 'J', hint: 'mB(1 − cosθ)' },
      { label: 'Maximum torque mB (at 90°)', value: sig(moment * B), unit: 'N·m' },
    ];
  }
  if (mode === 'magnet') {
    const f = magnetFields(moment, r, halfLength);
    return [
      tesla('Axial field (on the line through the poles)', sig(f.axial), halfLength ? '2mr/(r² − l²)² × μ₀/4π' : '2m/r³ × μ₀/4π, short magnet'),
      tesla('Equatorial field (on the perpendicular bisector)', sig(f.equatorial), halfLength ? 'm/(r² + l²)^(3/2) × μ₀/4π' : 'm/r³ × μ₀/4π, short magnet'),
      { label: 'Axial ÷ equatorial', value: sig(f.axial / f.equatorial), hint: halfLength ? undefined : 'exactly 2 for a short magnet' },
      { label: 'Magnetic moment used', value: sig(moment), unit: 'A·m²' },
    ];
  }
  const K = reductionFactor(r, turns, BH);
  return [
    { label: 'Current for the deflection, I = K tanθ', value: sig(K * Math.tan(rad(deflection))), unit: 'A' },
    { label: 'Reduction factor K = 2rB_H/(μ₀N)', value: sig(K), unit: 'A' },
    { label: 'Deflection for the current I', value: sig(deg(Math.atan(current / K))), unit: '°', hint: 'θ = atan(I/K)' },
  ];
}

export default [
  {
    id: 'velocity-time-graph-analyser', name: 'Velocity–time graph analyser', type: 'calc', group: 'Kinematics',
    desc: 'Displacement, distance, average speed and acceleration of each segment from the corner points of a velocity–time graph.',
    keywords: ['velocity time graph', 'v t graph area', 'displacement from graph', 'distance travelled', 'average speed from graph', 'acceleration from graph', 'motion graphs', 'kinematics graphs', 'jee kinematics', 'gati ka graph'],
    inputs: [
      TA('points', 'Corner points: t, v', '0, 0\n5, 10\n12, 10\n16, -6\n20, 0', { maxLength: 2000, help: 'One "t, v" pair per line, 2 to 50 lines, times increasing. Seconds and m/s; a negative v means moving backwards' }),
      N('x0', 'Starting position x₀', 0, { unit: 'm', min: -1e9, max: 1e9 }),
    ],
    compute: graphRows,
    formula: 'Straight lines between the points: displacement of a segment = ½(v₁ + v₂)Δt, acceleration = (v₂ − v₁)/Δt\nIf v changes sign inside a segment: t* = t₁ + v₁Δt/(v₁ − v₂), distance = ½|v₁|(t* − t₁) + ½|v₂|(t₂ − t*)\nAverage velocity = total displacement ÷ time; average speed = total distance ÷ time',
    note: 'Straight-line segments between the points are assumed. Seconds and m/s give metres; any consistent units work.',
  },
  {
    id: 'practical-result-error', name: 'Practical result with percentage error', type: 'calc', group: 'Units, measurement and errors',
    desc: 'Result and maximum percentage error for density, resistivity, g, Young’s modulus, surface tension, sound speed and focal-length practicals.',
    keywords: ['percentage error practical', 'density of cylinder error', 'resistivity of wire practical', 'g by pendulum error', 'young’s modulus practical', 'surface tension capillary practical', 'speed of sound resonance tube', 'focal length error', 'physics practical calculation', 'maximum error', 'result with error'],
    inputs: [
      S('experiment', 'Experiment', EXPERIMENTS.map(([id, e]) => [id, e.label]), 'density'),
      TA('values', 'Values', 'm = 30.2 ± 0.1\nd = 1.52 ± 0.01\nl = 6.15 ± 0.01', { maxLength: 1500, help: VALUES_HELP }),
      I('n', 'Oscillations timed (pendulum only)', 20, { min: 1, max: 200 }),
    ],
    compute: practicalRows,
    formula: `Maximum error of Z = k·Aᵖ·Bᵠ·Cʳ: ΔZ/Z = |p|·ΔA/A + |q|·ΔB/B + |r|·ΔC/C\n${EXPERIMENTS.map(([, e]) => `${e.label}: ${e.formula}`).join('\n')}\nWhere a quantity sits inside a sum (l₂ − l₁, u + v) its power is the effective exponent (x/Z)·∂Z/∂x.\nThe error is rounded to one significant figure (two when it starts with 1) and the value to the same decimal place. g = 9.8 m/s² is used for Young’s modulus and surface tension.`,
    note: 'Worst-case error as in NCERT, not a statistical uncertainty. For repeated readings enter the mean with its mean absolute deviation or the least count.',
  },
  {
    id: 'lens-focal-length-practical', name: 'Focal length practicals (u–v, displacement, lenses in contact)', type: 'calc', group: 'Ray optics and instruments',
    desc: 'Focal length from several u–v readings with mean and error, the displacement method, and a concave lens in contact with a convex lens.',
    keywords: ['focal length of convex lens', 'u v method', 'displacement method focal length', 'focal length of concave lens', 'mean focal length', 'lens practical', '1/u 1/v readings', 'physics practical class 12', 'error in focal length', 'lens combination practical'],
    inputs: [
      S('method', 'Method', Object.entries(LENS_METHODS).map(([id, m]) => [id, m.label]), 'uv'),
      TA('data', 'Readings (cm), one pair per line', '30, 60\n40, 40\n50, 33.3\n60, 30\n75, 27.3', { maxLength: 2000, help: 'u–v: "u, v" as positive magnitudes of a real image. Displacement: "D, d" (object to screen distance, shift between the two lens positions). In contact: "F, f1" (pair, convex lens). 1 to 15 lines' }),
      N('accepted', 'Marked focal length (optional)', null, { optional: true, unit: 'cm', gt: 0, max: 1e6, help: 'Magnitude, for the percentage deviation from the marked value' }),
    ],
    compute: lensRows,
    formula: 'u–v: 1/f = 1/v − 1/u, so f = uv/(u + v) for magnitudes of a real image\nDisplacement: f = (D² − d²)/(4D), valid for D > 4f\nIn contact: 1/F = 1/f₁ + 1/f₂, so f₂ = F·f₁/(f₁ − F), negative for a concave lens\nMean absolute deviation Δf = Σ|fᵢ − f̄|/n; percentage error = Δf/f̄ × 100; power P = 1/f with f in metres',
    note: 'The 1/u and 1/v columns are for the graph: Practical graph fit draws the line. A single reading has no spread, so the error rows need two or more readings.',
  },
  {
    id: 'refraction-spherical-surface', name: 'Refraction at a spherical surface, glass sphere and slab', type: 'calc', group: 'Ray optics and instruments',
    desc: 'Image distance and magnification for refraction at a spherical surface or glass sphere, plus lateral and normal shift through a slab.',
    keywords: ['refraction at spherical surface', 'single refracting surface', 'glass sphere image', 'ball lens', 'n2/v − n1/u', 'lateral shift glass slab', 'normal shift', 'ray optics numericals', 'jee optics', 'spherical refraction formula'],
    inputs: [
      S('mode', 'Calculate', [['surface', 'Single spherical surface'], ['sphere', 'Glass sphere or ball lens'], ['slab', 'Slab: lateral and normal shift']], 'surface'),
      N('n1', 'Refractive index n₁ of the first medium', 1, { gt: 0, max: 10, help: 'Where the object is; the surroundings of a sphere or slab' }),
      N('n2', 'Refractive index n₂ of the second medium', 1.5, { gt: 0, max: 10, help: 'The glass of the surface, sphere or slab' }),
      N('u', 'Object distance u', -60, { unit: 'cm', min: -1e6, max: 1e6, help: 'Surface and sphere modes. Negative in front of the surface; positive for a virtual object' }),
      N('R', 'Radius of curvature R', 15, { unit: 'cm', min: -1e6, max: 1e6, help: 'Surface mode. Positive when the centre of curvature is on the outgoing side; 0 for a plane surface' }),
      N('sphereR', 'Sphere radius', 5, { unit: 'cm', gt: 0, max: 1e6, help: 'Sphere mode' }),
      N('angle', 'Angle of incidence i', 40, { unit: '°', min: 0, max: 89, help: 'Slab mode' }),
      N('thickness', 'Slab thickness t', 6, { unit: 'cm', gt: 0, max: 1e6, help: 'Slab mode' }),
    ],
    compute({ mode, ...v }) {
      if (mode !== 'slab' && v.u === 0) fail('The object distance u cannot be zero');
      return REFRACTION[mode](v);
    },
    formula: 'Single surface: n₂/v − n₁/u = (n₂ − n₁)/R, m = n₁v/(n₂u), power = (n₂ − n₁)/R with R in metres; a plane surface gives v = n₂u/n₁\nSphere: the image from the first surface is the object for the second, with R₂ = −R and u₂ = v₁ − 2R\nSlab (n = n₂/n₁): sin i = n sin r, lateral shift = t sin(i − r)/cos r, normal shift = t(1 − 1/n)\nNew Cartesian signs: distances are measured from the pole, positive along the incident light',
    note: 'Paraxial rays only. The thin lens, a plane surface and flat refraction have their own tools: Lens maker’s formula, Real and apparent depth and Snell’s law.',
  },
  {
    id: 'gas-specific-heats-dof', name: 'Specific heats of gases and degrees of freedom', type: 'calc', group: 'Heat and thermodynamics',
    desc: 'Cv, Cp and γ from degrees of freedom, ΔU and heat for a temperature rise, and the effective γ of a gas mixture.',
    keywords: ['degrees of freedom', 'specific heat of gases', 'cp and cv', 'gamma of mixture of gases', 'equipartition of energy', 'molar specific heat', 'internal energy of ideal gas', 'kinetic theory numericals', 'mixture of monatomic and diatomic gases', 'jee thermodynamics'],
    inputs: [
      S('gas1', 'First gas', GAS_TYPES, 'diatomic'),
      I('f1', 'Degrees of freedom f₁ (custom gas)', 5, { min: 1, max: 20 }),
      N('n1', 'Amount of the first gas', 2, { unit: 'mol', gt: 0, max: 1e9 }),
      S('gas2', 'Second gas (for a mixture)', [['none', 'None: a single gas'], ...GAS_TYPES], 'monatomic'),
      I('f2', 'Degrees of freedom f₂ (custom gas)', 3, { min: 1, max: 20 }),
      N('n2', 'Amount of the second gas', 3, { unit: 'mol', min: 0, max: 1e9 }),
      N('dT', 'Temperature change ΔT', 40, { unit: 'K', min: -1e6, max: 1e6 }),
      N('temp', 'Temperature for the energy per molecule', 300, { unit: 'K', gt: 0, max: 1e9 }),
      S('process', 'Heated at', [['volume', 'Constant volume'], ['pressure', 'Constant pressure']], 'volume'),
    ],
    compute: gasRows,
    formula: 'Equipartition: ½kT per degree of freedom, so the mean energy of a molecule is ½fkT\nCv = (f/2)R, Cp = Cv + R, γ = Cp/Cv = 1 + 2/f\nΔU = nCvΔT in every process; constant volume: Q = nCvΔT, W = 0; constant pressure: Q = nCpΔT, W = nRΔT\nMixture: γ = (n₁Cp₁ + n₂Cp₂)/(n₁Cv₁ + n₂Cv₂), the same as using f = (n₁f₁ + n₂f₂)/(n₁ + n₂)',
    note: 'Ideal gas with classical equipartition. Vibrational modes are frozen at room temperature, so f = 5 is the usual value for diatomic gases. Only 3/2 kT of the mean energy is translational.',
  },
  {
    id: 'magnetic-force-torque-dipole', name: 'Magnetic force, torque and dipoles', type: 'calc', group: 'Magnetism and induction',
    desc: 'Force on a current-carrying wire, torque and energy of a current loop, bar-magnet fields and tangent galvanometer readings.',
    keywords: ['force on current carrying wire', 'torque on current loop', 'magnetic dipole moment', 'bar magnet axial equatorial field', 'tangent galvanometer', 'reduction factor', 'potential energy of magnetic dipole', 'class 12 magnetism numericals', 'f = bil sin theta', 'niab sin theta'],
    inputs: [
      S('mode', 'Calculate', [['wire', 'Force on a straight wire'], ['loop', 'Torque on a current loop or magnet'], ['magnet', 'Bar magnet field'], ['galvanometer', 'Tangent galvanometer']], 'loop'),
      N('B', 'Magnetic field B', 0.5, { unit: 'T', min: 0, max: 1000, help: 'Wire and loop modes' }),
      N('I', 'Current I', 2, { unit: 'A', min: 0, max: 1e6, help: 'Wire and loop modes; in the galvanometer mode the current whose deflection is wanted' }),
      N('L', 'Wire length L', 0.3, { unit: 'm', gt: 0, max: 1e6, help: 'Wire mode' }),
      N('angle', 'Angle θ', 90, { unit: '°', min: 0, max: 180, help: 'Between the wire (or the dipole moment) and the field' }),
      I('N', 'Number of turns N', 100, { min: 1, max: 1e6, help: 'Loop and galvanometer modes' }),
      N('area', 'Loop area A', 20, { unit: 'cm²', gt: 0, max: 1e9, help: 'Loop mode' }),
      N('m', 'Magnetic moment m (optional)', null, { optional: true, unit: 'A·m²', gt: 0, max: 1e12, help: 'Loop and magnet modes. Leave blank to use N·I·A' }),
      N('r', 'Distance r', 0.3, { unit: 'm', gt: 0, max: 1e6, help: 'From the centre of the magnet, or the coil radius of the galvanometer' }),
      N('halfLength', 'Half-length l of the magnet', 0, { unit: 'm', min: 0, max: 1e6, help: 'Magnet mode. 0 means a short magnet' }),
      N('BH', 'Horizontal field of the Earth B_H', 3e-5, { unit: 'T', gt: 0, max: 1, help: 'Galvanometer mode. It varies from place to place' }),
      N('deflection', 'Galvanometer deflection θ', 45, { unit: '°', min: 0, max: 89, help: 'Galvanometer mode' }),
    ],
    compute: magnetismRows,
    formula: 'Wire: F = BIL sinθ\nLoop or magnet: m = NIA, τ = mB sinθ, U = −mB cosθ, work from 0° to θ = mB(1 − cosθ)\nShort magnet: B_axial = (μ₀/4π)·2m/r³, B_equatorial = (μ₀/4π)·m/r³\nMagnet of half-length l: B_axial = (μ₀/4π)·2mr/(r² − l²)², B_equatorial = (μ₀/4π)·m/(r² + l²)^(3/2)\nTangent galvanometer: I = K tanθ with K = 2rB_H/(μ₀N); μ₀/4π = 10⁻⁷ T·m/A',
    note: 'The short-magnet formulas apply unless a half-length is entered. The horizontal field of the Earth depends on the place: enter your local value.',
  },
];
