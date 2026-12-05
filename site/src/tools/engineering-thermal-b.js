import { fail, round } from '../core/kit.js';
import { N, I, S, TA } from '../lib/inputs.js';
import { G, system, dampingClass, decrement, zetaFromDecrement, response, parseLoads, dunkerley, rpm } from '../lib/engineering-thermal-b-vibration.js';
import { lever, byVolume, steelData, steel, carbonFromPearlite } from '../lib/engineering-thermal-b-lever.js';

const sig = (x, d = 5) => Number(x.toPrecision(d));
const pct = (x) => round(x * 100, 2);

// ---------- Single-degree-of-freedom vibration ----------
const TWO_PI = 2 * Math.PI;
const MM = 1000;
const NO_OSCILLATION = 'none: the motion does not oscillate';
const RESONANCE = 'An undamped system driven exactly at its natural frequency has no steady state (resonance: the amplitude grows without limit). Add damping or change the frequency';
const TABLE_R = [...Array.from({ length: 31 }, (_, i) => i / 10), Math.SQRT2].sort((a, b) => a - b);

const systemRows = (s) => [
  { label: 'Natural frequency ωn', value: sig(s.wn), unit: 'rad/s', hint: `fn = ${sig(s.fn)} Hz` },
  { label: 'Damping ratio ζ', value: sig(s.zeta), hint: dampingClass(s.zeta) },
];

function responseTable(s) {
  return {
    head: ['Frequency ratio r', 'Frequency (Hz)', 'Magnification M', 'Phase lag φ (°)', 'Transmissibility TR'],
    caption: `Response of this system (ζ = ${sig(s.zeta, 3)}); TR = 1 at r = √2 for every ζ`,
    rows: TABLE_R.map((r) => {
      const q = response(r, s.zeta);
      return q ? [sig(r), sig(r * s.fn), sig(q.magnification), sig(q.phase, 4), sig(q.transmissibility)] : [r, sig(r * s.fn), '∞', '—', '∞'];
    }),
  };
}

function decayRows({ x1, x2, cycles }, s) {
  if (x1 == null && x2 == null) return [];
  if (x1 == null || x2 == null) fail('Free vibration: enter both amplitudes x₁ and x₂, or leave both blank');
  if (!(x2 < x1)) fail('Free vibration: the later amplitude x₂ must be smaller than x₁');
  const d = Math.log(x1 / x2) / cycles;
  const zeta = zetaFromDecrement(d);
  return [
    { label: 'Log decrement from the readings', value: sig(d), hint: cycles > 1 ? `ln(x₁/x₂) / ${cycles} cycles` : 'ln(x₁/x₂)' },
    { label: 'Damping ratio from the readings', value: sig(zeta), hint: 'ζ = δ/√(4π² + δ²)' },
    { label: 'Damping coefficient from the readings', value: sig(zeta * s.cc), unit: 'N·s/m', hint: 'c = ζ·cc' },
  ];
}

function freeRows(v) {
  const s = system(v.m, v.k, v.c);
  const kind = dampingClass(s.zeta);
  const oscillates = kind === 'Underdamped' || kind === 'Undamped';
  const d = oscillates ? decrement(s.zeta) : 0;
  const wd = s.wn * Math.sqrt(1 - s.zeta ** 2);
  const halving = !oscillates ? NO_OSCILLATION : d > 0 ? sig(Math.LN2 / d) : 'never: there is no damping';
  return [
    { label: 'Natural frequency ωn', value: sig(s.wn), unit: 'rad/s', hint: '√(k/m)' },
    { label: 'Natural frequency fn', value: sig(s.fn), unit: 'Hz' },
    { label: 'Time period T', value: sig(s.period), unit: 's' },
    { label: 'Static deflection δst', value: sig(s.deflection * MM), unit: 'mm', hint: `mg/k with g = ${G} m/s²` },
    { label: 'Critical damping cc', value: sig(s.cc), unit: 'N·s/m', hint: '2√(km)' },
    { label: 'Damping ratio ζ', value: sig(s.zeta), hint: 'c/cc' },
    { label: 'Damping class', value: kind },
    oscillates
      ? { label: 'Damped natural frequency ωd', value: sig(wd), unit: 'rad/s', hint: `ωn√(1 − ζ²); fd = ${sig(wd / TWO_PI)} Hz` }
      : { label: 'Damped natural frequency ωd', value: NO_OSCILLATION },
    { label: 'Logarithmic decrement δ', value: oscillates ? sig(d) : NO_OSCILLATION, hint: '2πζ/√(1 − ζ²)' },
    { label: 'Cycles to halve the amplitude', value: halving, hint: 'ln 2 / δ' },
    ...decayRows(v, s),
  ];
}

function forcedRows(v) {
  const s = system(v.m, v.k, v.c);
  const w = TWO_PI * v.f;
  const r = w / s.wn;
  const q = response(r, s.zeta) ?? fail(RESONANCE);
  const rows = [
    { label: 'Steady-state amplitude X', value: sig((v.f0 / v.k) * q.magnification * MM), unit: 'mm', hint: 'X = (F₀/k)·M' },
    { label: 'Frequency ratio r', value: sig(r), hint: `ω/ωn = ${sig(w)} / ${sig(s.wn)}` },
    { label: 'Magnification factor M', value: sig(q.magnification), hint: '1/√((1 − r²)² + (2ζr)²)' },
    { label: 'Static deflection F₀/k', value: sig((v.f0 / v.k) * MM), unit: 'mm' },
    { label: 'Phase lag φ', value: sig(q.phase, 4), unit: '°', hint: 'the displacement lags the force' },
    { label: 'Force transmitted to the support', value: sig(v.f0 * q.transmissibility), unit: 'N', hint: 'F₀·TR = X√(k² + (cω)²)' },
  ];
  if (v.me != null) {
    rows.push(
      { label: 'Amplitude from the rotating unbalance', value: sig((v.me / v.m) * r * r * q.magnification * MM), unit: 'mm', hint: 'X = (m₀e/m)·r²·M' },
      { label: 'Force transmitted by the unbalance', value: sig(v.me * w * w * q.transmissibility), unit: 'N', hint: 'm₀eω²·TR' },
    );
  }
  return { rows: [...rows, ...systemRows(s)], table: responseTable(s) };
}

function baseRows(v) {
  const s = system(v.m, v.k, v.c);
  const w = TWO_PI * v.f;
  const r = w / s.wn;
  const q = response(r, s.zeta) ?? fail(RESONANCE);
  const x = q.transmissibility * v.y;
  return {
    rows: [
      { label: 'Transmissibility TR = X/Y', value: sig(q.transmissibility), hint: '√(1 + (2ζr)²)/√((1 − r²)² + (2ζr)²)' },
      { label: 'Frequency ratio r', value: sig(r), hint: `ω/ωn = ${sig(w)} / ${sig(s.wn)}` },
      { label: 'Amplitude of the mass X', value: sig(x), unit: 'mm', hint: 'TR × Y' },
      { label: 'Isolation efficiency', value: round((1 - q.transmissibility) * 100, 2), fmt: 'pct', hint: '(1 − TR) × 100; negative means the base motion is amplified' },
      { label: 'Isolation zone (r > √2)', value: r > Math.SQRT2 ? `Yes: r = ${sig(r, 4)} is above √2 = 1.4142, so TR < 1` : `No: r = ${sig(r, 4)} is at most √2 = 1.4142, so TR ≥ 1` },
      { label: 'Relative motion Z of the mass to the base', value: sig(v.y * r * r * q.magnification), unit: 'mm', hint: 'Y·r²·M (spring and damper stroke)' },
      { label: 'Peak force through the spring and damper', value: sig((v.m * w * w * x) / MM), unit: 'N', hint: 'mω²X' },
      ...systemRows(s),
    ],
    table: responseTable(s),
  };
}

function shaftRows(v) {
  const { parts, wc } = dunkerley(parseLoads(v.mass));
  return {
    rows: [
      { label: 'Critical speed Nc (Dunkerley)', value: sig(rpm(wc)), unit: 'rpm', hint: 'a slightly low (safe) estimate of the first critical speed' },
      { label: 'Critical speed ωc', value: sig(wc), unit: 'rad/s', hint: '1/ωc² = Σ 1/ωi² = Σδi/g' },
      { label: 'Critical frequency fc', value: sig(wc / TWO_PI), unit: 'Hz' },
      { label: 'Total static deflection Σδ', value: sig(parts.reduce((a, p) => a + p.deflection, 0) * MM), unit: 'mm', hint: `ωc = √(g/Σδ), g = ${G} m/s²` },
    ],
    table: {
      head: ['No.', 'Mass (kg)', 'Static deflection δ (mm)', 'Stiffness mg/δ (N/m)', 'ωi = √(g/δ) (rad/s)', 'Speed Ni (rpm)'],
      caption: 'Each mass acting alone on the shaft',
      rows: parts.map((p, i) => [i + 1, p.mass, sig(p.deflection * MM), sig(p.stiffness), sig(p.w), sig(rpm(p.w))]),
    },
  };
}

const VIBRATION = { free: freeRows, forced: forcedRows, base: baseRows, shaft: shaftRows };

// ---------- Iron–carbon steels and the lever rule ----------
const KIND = {
  ferrite: ['Single-phase ferrite', 'carbon is below the solubility limit of ferrite, so there is no pearlite'],
  hypoeutectoid: ['Hypoeutectoid steel', 'proeutectoid ferrite and pearlite'],
  eutectoid: ['Eutectoid steel', 'all pearlite'],
  hypereutectoid: ['Hypereutectoid steel', 'proeutectoid cementite and pearlite'],
};

const part = (label, x, hint) => ({ label, value: pct(x), fmt: 'pct', hint });
const over = (a, b, c, d) => `(${a} − ${b}) / (${c} − ${d})`;

function steelRows(v) {
  const p = steelData(v);
  const s = steel(v.c0, p);
  const [a, e, f, c] = [p.cAlpha, p.cEut, p.cFe3C, v.c0].map((x) => sig(x, 6));
  const [name, hint] = KIND[s.kind];
  if (s.kind === 'ferrite') return [{ label: 'Steel class', value: name, hint }, part('Total ferrite (α)', 1, 'single phase')];
  const hypo = s.kind === 'hypoeutectoid';
  return [
    { label: 'Steel class', value: name, hint },
    ...(s.kind === 'eutectoid' ? [] : [hypo ? part('Proeutectoid ferrite', s.pro, over(e, c, e, a)) : part('Proeutectoid cementite', s.pro, over(c, e, f, e))]),
    part('Pearlite', s.pearlite, hypo ? over(c, a, e, a) : s.kind === 'eutectoid' ? 'the whole structure' : over(f, c, f, e)),
    part('Ferrite inside the pearlite', s.inPearlite.ferrite, 'pearlite × (cFe₃C − cEut)/(cFe₃C − cα)'),
    part('Cementite inside the pearlite', s.inPearlite.cementite, 'pearlite × (cEut − cα)/(cFe₃C − cα)'),
    part('Total ferrite (α)', s.ferrite, over(f, c, f, a)),
    part('Total cementite (Fe₃C)', s.cementite, '1 − total ferrite'),
  ];
}

function carbonRows(v) {
  const p = steelData(v);
  const q = v.pearlitePct / 100;
  const { hypo, hyper } = carbonFromPearlite(q, p);
  const [a, e, f] = [p.cAlpha, p.cEut, p.cFe3C].map((x) => sig(x, 6));
  const rows = q === 1
    ? [{ label: 'Carbon content (eutectoid steel)', value: sig(p.cEut, 4), unit: 'wt% C', hint: 'all pearlite means the eutectoid composition' }]
    : [
      { label: 'Carbon content if hypoeutectoid', value: sig(hypo, 4), unit: 'wt% C', hint: `cα + P(cEut − cα) = ${a} + ${sig(q, 6)} × (${e} − ${a})` },
      { label: 'Carbon content if hypereutectoid', value: hyper == null ? 'not possible: it would exceed the steel limit of 2.14 wt% C' : sig(hyper, 4), unit: hyper == null ? undefined : 'wt% C', hint: `cFe₃C − P(cFe₃C − cEut) = ${f} − ${sig(q, 6)} × (${f} − ${e})` },
    ];
  return [...rows, part('Proeutectoid phase', 1 - q, 'ferrite if hypoeutectoid, cementite if hypereutectoid')];
}

function generalRows(v) {
  if ((v.rhoA == null) !== (v.rhoB == null)) fail('General: enter both densities, or leave both blank');
  const { wa, wb } = lever(v.co, v.ca, v.cb);
  const rows = [
    part('Weight fraction of phase α', wa, over(v.cb, v.co, v.cb, v.ca)),
    part('Weight fraction of phase β', wb, over(v.co, v.ca, v.cb, v.ca)),
  ];
  if (v.rhoA != null) {
    const q = byVolume(wa, wb, v.rhoA, v.rhoB);
    rows.push(
      part('Volume fraction of phase α', q.va, '(Wα/ρα) / (Wα/ρα + Wβ/ρβ)'),
      part('Volume fraction of phase β', q.vb, '(Wβ/ρβ) / (Wα/ρα + Wβ/ρβ)'),
      { label: 'Mean density of the alloy', value: sig(q.density), unit: 'g/cm³', hint: '1 / (Wα/ρα + Wβ/ρβ)' },
    );
  }
  rows.push({ label: 'Degrees of freedom (Gibbs phase rule)', value: 'F = C − P + 1 = 2 − 2 + 1 = 1', hint: 'binary alloy, two phases, constant pressure: fixing the temperature fixes both phase compositions, so only the amounts are left to the lever rule' });
  return rows;
}

const LEVER = { fe: steelRows, general: generalRows, carbon: carbonRows };

export default [
  {
    id: 'vibration-single-dof', name: 'Single-degree-of-freedom vibration and transmissibility', type: 'calc', group: 'Theory of machines',
    desc: 'Natural frequency, damping, log decrement, forced response, transmissibility and shaft critical speed of a one-degree-of-freedom system.',
    keywords: ['natural frequency calculator', 'damping ratio', 'logarithmic decrement', 'vibration transmissibility', 'vibration isolation', 'forced vibration', 'magnification factor', 'critical speed of shaft', 'dunkerley method', 'mechanical vibrations', 'theory of machines', 'gate me'],
    inputs: [
      S('mode', 'Calculate', [['free', 'Free vibration'], ['forced', 'Forced vibration'], ['base', 'Base excitation and transmissibility'], ['shaft', 'Critical speed of a shaft']]),
      N('m', 'Mass m', 10, { unit: 'kg', gt: 0, max: 1e9 }),
      N('k', 'Spring stiffness k', 40000, { unit: 'N/m', gt: 0, max: 1e12 }),
      N('c', 'Damping coefficient c', 100, { unit: 'N·s/m', min: 0, max: 1e9 }),
      N('x1', 'Free: first amplitude x₁ (optional)', 10, { unit: 'mm', optional: true, gt: 0, max: 1e9, help: 'Two readings of the decaying amplitude, for the damping from a decay record; only their ratio matters' }),
      N('x2', 'Free: later amplitude x₂ (optional)', 6, { unit: 'mm', optional: true, gt: 0, max: 1e9 }),
      I('cycles', 'Free: cycles between x₁ and x₂', 1, { min: 1, max: 1000 }),
      N('f', 'Forced and base: excitation frequency f', 15, { unit: 'Hz', min: 0, max: 1e6 }),
      N('f0', 'Forced: force amplitude F₀', 50, { unit: 'N', min: 0, max: 1e12 }),
      N('me', 'Forced: rotating unbalance m₀e (optional)', null, { unit: 'kg·m', optional: true, gt: 0, max: 1e9, help: 'Unbalanced mass × eccentricity of a rotating machine, for the unbalance response' }),
      N('y', 'Base: amplitude of the base motion Y', 5, { unit: 'mm', min: 0, max: 1e9 }),
      TA('mass', 'Shaft masses', '20, 0.8\n35, 1.2', { required: false, maxLength: 1000, rows: 4, help: 'Shaft mode: one line per mass, "mass in kg, static deflection in mm" of the shaft at that mass with that mass alone on it. Add a line for the shaft\'s own weight if it matters' }),
    ],
    compute(v) {
      return VIBRATION[v.mode](v);
    },
    formula: 'Free: ωn = √(k/m), δst = mg/k, cc = 2√(km), ζ = c/cc, ωd = ωn√(1 − ζ²), δ = 2πζ/√(1 − ζ²) = (1/n)·ln(x₁/x₂), ζ = δ/√(4π² + δ²)\nForced (r = ω/ωn): M = 1/√((1 − r²)² + (2ζr)²), X = (F₀/k)M, φ = atan2(2ζr, 1 − r²), force transmitted = F₀·TR; rotating unbalance: X = (m₀e/m)r²M\nBase excitation: TR = X/Y = √(1 + (2ζr)²)/√((1 − r²)² + (2ζr)²); isolation needs r > √2, efficiency = (1 − TR)·100 %\nShaft (Dunkerley): 1/ωc² = Σ 1/ωi², ωi = √(g/δi), g = 9.81 m/s²; N = 60ωc/2π',
    note: 'Educational estimate for a lumped model with a linear spring and viscous damping: check real machines, foundations and structures with a full dynamic analysis. Damping lowers the resonance peak but raises the transmissibility above r = √2. Dunkerley\'s formula gives a slightly low (safe) first critical speed and ignores gyroscopic effects.',
  },
  {
    id: 'iron-carbon-lever-rule', name: 'Iron–carbon steels: lever rule and microconstituents', type: 'calc', group: 'Materials science',
    desc: 'Phase and microconstituent fractions of slow-cooled Fe–C steels by the lever rule, and a general two-phase lever rule.',
    keywords: ['lever rule calculator', 'iron carbon phase diagram', 'fe fe3c', 'pearlite fraction', 'proeutectoid ferrite', 'hypoeutectoid steel', 'hypereutectoid steel', 'eutectoid composition', 'phase fraction', 'materials science', 'physical metallurgy', 'gate mt'],
    inputs: [
      S('mode', 'Calculate', [['fe', 'Fe–Fe₃C steel, slow cooled'], ['general', 'General two-phase lever rule'], ['carbon', 'Carbon content from observed pearlite']]),
      N('c0', 'Steel: carbon content c₀', 0.4, { unit: 'wt% C', min: 0, max: 2.14, help: 'Plain-carbon steels only, up to 2.14 wt% C' }),
      N('cAlpha', 'Steel: carbon solubility of ferrite at 727 °C', 0.022, { unit: 'wt% C', gt: 0, max: 0.1 }),
      N('cEut', 'Steel: eutectoid composition', 0.76, { unit: 'wt% C', gt: 0, max: 1.5, help: 'Textbooks use 0.76, 0.77 or 0.8; use the value of your text' }),
      N('cFe3C', 'Steel: carbon in cementite (Fe₃C)', 6.67, { unit: 'wt% C', min: 6, max: 7 }),
      N('pearlitePct', 'Pearlite: observed pearlite fraction', 50, { unit: '%', min: 0, max: 100 }),
      N('co', 'General: overall composition C₀', 35, { unit: '%', min: 0, max: 100, help: 'Use one basis for the three compositions, for example wt% of the solute. With atomic % the fractions are mole fractions' }),
      N('ca', 'General: composition of phase α', 10, { unit: '%', min: 0, max: 100 }),
      N('cb', 'General: composition of phase β', 80, { unit: '%', min: 0, max: 100 }),
      N('rhoA', 'General: density of phase α (optional)', 7.87, { unit: 'g/cm³', optional: true, gt: 0, max: 1000, help: 'Give both densities for the volume fractions, or clear both' }),
      N('rhoB', 'General: density of phase β (optional)', 7.66, { unit: 'g/cm³', optional: true, gt: 0, max: 1000 }),
    ],
    compute(v) {
      return LEVER[v.mode](v);
    },
    formula: 'Hypoeutectoid (cα < c₀ < cEut): proeutectoid α = (cEut − c₀)/(cEut − cα), pearlite = (c₀ − cα)/(cEut − cα)\nHypereutectoid (cEut < c₀ ≤ 2.14): proeutectoid Fe₃C = (c₀ − cEut)/(cFe₃C − cEut), pearlite = (cFe₃C − c₀)/(cFe₃C − cEut)\nTotal α = (cFe₃C − c₀)/(cFe₃C − cα), Fe₃C = 1 − α\nPearlite to carbon: c₀ = cα + P(cEut − cα) if hypoeutectoid, c₀ = cFe₃C − P(cFe₃C − cEut) if hypereutectoid\nGeneral: Wα = (Cβ − C₀)/(Cβ − Cα), Wβ = (C₀ − Cα)/(Cβ − Cα), Vα = (Wα/ρα)/(Wα/ρα + Wβ/ρβ)\nGibbs phase rule: F = C − P + 1 at constant pressure',
    note: 'Slow-cooled (equilibrium) plain-carbon steels up to 2.14 wt% C only: cast irons, alloy steels and quenched or fast-cooled structures (bainite, martensite) are not modelled. Fractions are by mass; micrograph area fractions are close because ferrite and pearlite have nearly the same density. Pearlite alone cannot tell which side of the eutectoid a steel is on: look for ferrite or a cementite network at the grain boundaries.',
  },
];
