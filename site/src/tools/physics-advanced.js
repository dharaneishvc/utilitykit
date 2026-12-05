import { fail } from '../core/kit.js';
import { N, I, S } from '../lib/inputs.js';
import { E_CHARGE } from '../lib/physics-core.js';
import { M_E, M_P, M_N, HC_EV_NM, SIGMA_SB, WIEN_B } from '../lib/physics-codata.js';
import { boxUnit, boxEnergy, boxProbability, lowestLevels, degeneracy, polyene, planckX, planckRadiance, powerFractionBelow, spectralRegion } from '../lib/physics-quantum.js';
import { dSpacing, isAllowed, braggSin, firstReflections, gratingSpacing, maxOrder, gratingAngle, dispersion } from '../lib/physics-diffraction.js';
import { SHAPES, fieldModel, NANO } from '../lib/physics-fields.js';

const deg = (r) => (r * 180) / Math.PI;
const eV = (joules) => joules / E_CHARGE;
const sig6 = (x) => Number(x.toPrecision(6));
const AXES = ['x', 'y', 'z'];
const MASSES = { electron: M_E, proton: M_P, neutron: M_N };
const NODES = ['Nodes inside the box (n − 1)', 'Nodal lines (nx − 1) + (ny − 1)', 'Nodal planes (nx − 1) + (ny − 1) + (nz − 1)'];

function particleMass({ mass, m }) {
  if (mass !== 'custom') return MASSES[mass];
  if (m == null) fail('Enter the particle mass in kg for the custom option');
  return m;
}

/** Free-electron model of a conjugated dye: HOMO → LUMO absorption of a chain of N π electrons. */
function dye({ np, bond }) {
  if (np % 2) fail('Enter an even number of π electrons: each level holds two electrons');
  const p = polyene(np, bond * 1e-12);
  const unit = boxUnit(M_E, p.L);
  const nm = p.lambda * 1e9;
  return {
    rows: [
      { label: 'Absorption wavelength (HOMO → LUMO)', value: nm, unit: 'nm', hint: spectralRegion(nm) },
      { label: 'Energy gap ΔE', value: eV(p.dE), unit: 'eV' },
      { label: 'Box length L = (N − 1) × bond length', value: p.L * 1e9, unit: 'nm' },
      { label: 'Frontier levels', value: `HOMO n = ${p.homo}, LUMO n = ${p.homo + 1}` },
    ],
    table: {
      head: ['Level n', 'Energy (eV)', 'Electrons'],
      rows: Array.from({ length: p.homo + 2 }, (_, i) => [i + 1, eV(unit * (i + 1) ** 2), i < p.homo ? 2 : 0]),
      caption: 'Energy levels and π-electron filling',
    },
  };
}

const hklText = (hkl) => (hkl.every((v) => v >= 0 && v < 10) ? `(${hkl.join('')})` : `(${hkl.join(' ').replace(/-/g, '−')})`);
const SOURCES = [['1.54056', 'Cu Kα1 (1.54056 Å)'], ['0.70930', 'Mo Kα1 (0.70930 Å)'], ['1.78897', 'Co Kα1 (1.78897 Å)'], ['1.93604', 'Fe Kα1 (1.93604 Å)'], ['2.28970', 'Cr Kα1 (2.28970 Å)'], ['custom', 'Custom wavelength']];
const LATTICES = [['P', 'Primitive (simple)'], ['I', 'Body-centred (BCC)'], ['F', 'Face-centred (FCC)']];

const PROFILE = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4];
const PEAK_RATIOS = [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.2, 1.5, 2, 3, 5, 10];

export default [
  {
    id: 'particle-in-a-box', name: 'Particle in a box (1D, 2D, 3D)', type: 'calc', group: 'Modern physics',
    desc: 'Energy levels, degeneracy, transition wavelength and probability for a particle in a 1D, 2D or 3D infinite well.',
    keywords: ['particle in a box', 'infinite potential well', 'quantum well', 'energy levels', 'schrodinger equation', 'zero point energy', 'free electron model', 'conjugated polyene', 'degenerate levels', 'b.sc physics', 'csir net physics', 'iit jam physics'],
    inputs: [
      { ...S('dim', 'Box type', [['1', '1D box (a line)'], ['2', '2D box (a rectangle)'], ['3', '3D box (a cuboid)'], ['dye', 'Conjugated polyene dye (free-electron model)']]), help: 'The dye option uses electrons and only the π-electron count and bond length at the bottom' },
      S('mass', 'Particle', [['electron', 'Electron'], ['proton', 'Proton'], ['neutron', 'Neutron'], ['custom', 'Custom mass (enter it below)']]),
      N('m', 'Custom mass', '', { optional: true, unit: 'kg', gt: 0, max: 1e30, help: 'Used only when the particle is “Custom mass”' }),
      ...AXES.map((ax, i) => N(`l${ax}`, `Box length L${ax}`, 1, { unit: 'nm', gt: 0, max: 1e6, help: i ? `Used in ${i === 1 ? '2D and 3D' : '3D'} only` : undefined })),
      ...AXES.map((ax) => I(`n${ax}`, `Initial state n${ax}`, 1, { min: 1, max: 50 })),
      ...AXES.map((ax, i) => I(`f${ax}`, `Final state n${ax} (for the transition)`, i ? 1 : 2, { min: 1, max: 50 })),
      N('x1', 'Probability from x₁', 0, { min: 0, max: 1, help: 'As a fraction of the box length (0 to 1)' }),
      N('x2', 'Probability up to x₂', 0.5, { min: 0, max: 1, help: 'As a fraction of the box length (0 to 1)' }),
      I('np', 'π electrons N (dye option)', 22, { min: 2, max: 100, help: 'Used only for the conjugated polyene dye; must be even' }),
      N('bond', 'Average bond length (dye option)', 140, { unit: 'pm', gt: 0, max: 1000 }),
    ],
    compute(v) {
      if (v.dim === 'dye') return dye(v);
      const d = Number(v.dim);
      const a = AXES.slice(0, d).map((ax) => boxUnit(particleMass(v), v[`l${ax}`] * 1e-9));
      const n = AXES.slice(0, d).map((ax) => v[`n${ax}`]);
      const f = AXES.slice(0, d).map((ax) => v[`f${ax}`]);
      if (v.x1 > v.x2) fail('x₁ must not be greater than x₂');
      const E = boxEnergy(a, n);
      const Ef = boxEnergy(a, f);
      const ground = boxEnergy(a, n.map(() => 1));
      const state = `(${n.join(', ')})`;
      const jump = `${state} → (${f.join(', ')})`;
      const gap = eV(Math.abs(Ef - E));
      const nm = HC_EV_NM / gap;
      const moves = gap > 1e-12 * eV(Math.max(E, Ef));
      const levels = lowestLevels(a, 10);
      return {
        rows: [
          { label: `Energy of the state ${state}`, value: eV(E), unit: 'eV' },
          { label: 'Energy in joules', value: E, unit: 'J', fmt: 'sci' },
          { label: 'Zero-point energy (ground state)', value: eV(ground), unit: 'eV' },
          { label: 'Degeneracy of this level', value: degeneracy(a, n), fmt: 'int' },
          { label: NODES[d - 1], value: n.reduce((s, k) => s + k - 1, 0), fmt: 'int' },
          moves
            ? { label: `Transition energy ${jump}`, value: gap, unit: 'eV', hint: Ef > E ? 'Photon absorbed' : 'Photon emitted' }
            : { label: `Transition ${jump}`, value: 'No energy change: the states have the same energy' },
          moves && { label: 'Photon wavelength hc/ΔE', value: nm, unit: 'nm', hint: spectralRegion(nm) },
          { label: d > 1 ? 'Probability in the sub-box x₁ to x₂ (each axis)' : 'Probability between x₁ and x₂', value: n.reduce((p, k) => p * boxProbability(k, v.x1, v.x2), 1) * 100, unit: '%', fmt: 4 },
        ],
        table: {
          head: ['Level', d > 1 ? `State(s) (${AXES.slice(0, d).map((ax) => `n${ax}`).join(', ')})` : 'n', 'Degeneracy', 'Energy (eV)', 'E ÷ ground state'],
          rows: levels.map((lv, i) => [i + 1, lv.states.map((s) => (d > 1 ? `(${s.join(', ')})` : s[0])).join(' '), lv.states.length, eV(lv.E), lv.E / levels[0].E]),
          caption: 'Lowest 10 energy levels',
        },
      };
    },
    formula: 'Eₙ = n²h² / (8mL²) in 1D;  E = (h²/8m)·Σ(nᵢ/Lᵢ)² in 2D and 3D\nψₙ(x) = √(2/L)·sin(nπx/L), with n − 1 nodes\nP(x₁, x₂) = [x/L − sin(2nπx/L) / (2nπ)] between the limits; in 2D and 3D the axis probabilities multiply\nTransition: ΔE = |E_f − E_i| = hc/λ\nFree-electron dye: λ = 8mcL² / (h(N + 1)) with L = (N − 1) × bond length',
    note: 'Idealised infinite-wall model. The dye option is a rough free-electron estimate; real dyes absorb at different wavelengths.',
  },
  {
    id: 'planck-blackbody-radiation', name: 'Planck’s law (blackbody spectrum)', type: 'calc', group: 'Modern physics',
    desc: 'Blackbody spectral radiance at any wavelength and temperature, with peak wavelength, total power and a spectrum table.',
    keywords: ['planck law', 'plank law', 'blackbody radiation', 'black body spectrum', 'spectral radiance', 'ultraviolet catastrophe', 'rayleigh jeans law', 'stellar temperature', 'peak wavelength', 'class 12 dual nature', 'iit jam physics', 'b.sc physics'],
    inputs: [
      N('t', 'Temperature', 5772, { unit: 'K', gt: 0, max: 1e7, help: 'The Sun’s surface is about 5772 K' }),
      N('wl', 'Wavelength', 500, { unit: 'nm', gt: 0, max: 1e7 }),
      N('area', 'Emitting area', 6.0821e18, { optional: true, unit: 'm²', gt: 0, max: 1e30, help: 'Optional, gives the total power. The default is the Sun’s surface.' }),
      N('emiss', 'Emissivity ε', 1, { gt: 0, max: 1, help: '1 for a black body; a grey body scales every emitted quantity' }),
    ],
    compute({ t, wl, area, emiss }) {
      const lambda = wl * 1e-9;
      const x = planckX(lambda, t);
      const peak = WIEN_B / t;
      const B = emiss * planckRadiance(lambda, t);
      const Bpeak = emiss * planckRadiance(peak, t);
      const exitance = emiss * SIGMA_SB * t ** 4;
      return {
        rows: [
          { label: 'Spectral radiance B_λ', value: B, unit: 'W·sr⁻¹·m⁻³', fmt: 'sci' },
          { label: 'Spectral radiance per nanometre', value: B * 1e-9, unit: 'W·sr⁻¹·m⁻²·nm⁻¹', fmt: 'sci' },
          { label: 'Spectral exitance πB_λ', value: Math.PI * B, unit: 'W/m³', fmt: 'sci' },
          { label: 'Peak wavelength λ_max (Wien)', value: peak * 1e9, unit: 'nm', hint: spectralRegion(peak * 1e9) },
          { label: 'Radiance relative to the peak', value: sig6((100 * B) / Bpeak), unit: '%' },
          { label: 'Total exitance εσT⁴', value: exitance, unit: 'W/m²' },
          area != null && { label: 'Total radiated power', value: exitance * area, unit: 'W' },
          { label: 'Fraction of the power below this wavelength', value: sig6(100 * powerFractionBelow(x)), unit: '%' },
          { label: 'Planck ÷ Rayleigh–Jeans radiance', value: x / Math.expm1(x), hint: 'Below 1 where the classical formula fails (short wavelengths)' },
        ],
        table: {
          head: ['λ (nm)', 'λ ÷ λ_max', 'B_λ (W·sr⁻¹·m⁻³)', '% of peak'],
          rows: PEAK_RATIOS.map((q) => { const b = emiss * planckRadiance(q * peak, t); return [q * peak * 1e9, q, b, sig6((100 * b) / Bpeak)]; }),
          fmt: ['num', 'num', 'sci', 'num'],
          caption: 'Spectrum around the peak',
        },
      };
    },
    formula: 'B_λ = 2hc² / λ⁵ · 1 / (e^(hc/λkT) − 1)\nWien: λ_max·T = 2.897771955 × 10⁻³ m·K\nTotal exitance M = εσT⁴ = ∫ πB_λ dλ, σ = 5.670374419 × 10⁻⁸ W·m⁻²·K⁻⁴\nFraction below λ = (15/π⁴)·∫ₓ^∞ u³/(eᵘ − 1) du with x = hc/λkT\nRayleigh–Jeans: B_λ ≈ 2ckT / λ⁴ (valid only for λkT ≫ hc)',
    note: 'Treats the body as a grey body: every emitted quantity is multiplied by the emissivity ε. Real stars and surfaces deviate from a perfect black body.',
  },
  {
    id: 'bragg-miller-xrd', name: 'Bragg’s law, Miller indices and d-spacing', type: 'calc', group: 'Modern physics',
    desc: 'd-spacing of (hkl) planes in cubic, tetragonal, orthorhombic or hexagonal crystals and Bragg angles for common X-ray lines.',
    keywords: ['bragg law', 'braggs law', 'miller indices', 'interplanar spacing', 'd spacing', 'xrd', 'x ray diffraction', '2 theta', 'cubic lattice', 'crystal planes', 'solid state physics', 'b.sc physics'],
    inputs: [
      S('system', 'Crystal system', [['cubic', 'Cubic'], ['tetragonal', 'Tetragonal'], ['orthorhombic', 'Orthorhombic'], ['hexagonal', 'Hexagonal']]),
      N('a', 'Lattice parameter a', 4.05, { unit: 'Å', gt: 0, max: 1000 }),
      N('b', 'Lattice parameter b', 4.05, { unit: 'Å', gt: 0, max: 1000, help: 'Used by the orthorhombic system only' }),
      N('c', 'Lattice parameter c', 4.05, { unit: 'Å', gt: 0, max: 1000, help: 'Used by the tetragonal, orthorhombic and hexagonal systems' }),
      I('h', 'Miller index h', 1, { min: -20, max: 20 }),
      I('k', 'Miller index k', 1, { min: -20, max: 20 }),
      I('l', 'Miller index l', 1, { min: -20, max: 20 }),
      S('source', 'X-ray source', SOURCES),
      N('lambda', 'Custom wavelength', '', { optional: true, unit: 'Å', gt: 0, max: 1000, help: 'Used only when the source is “Custom wavelength”' }),
      I('order', 'Order of reflection n', 1, { min: 1, max: 5 }),
      S('lattice', 'Lattice type (for allowed reflections)', LATTICES, 'F'),
    ],
    compute({ system, a, b, c, h, k, l, source, lambda, order, lattice }) {
      if (!h && !k && !l) fail('h, k and l cannot all be zero');
      if (source === 'custom' && lambda == null) fail('Enter the wavelength for the custom source');
      const wl = source === 'custom' ? lambda : Number(source);
      const cell = { a, b, c };
      const d = dSpacing(system, h, k, l, cell);
      const sin = braggSin(order, wl, d);
      const reflection = [h, k, l].map((v) => v * order);
      const theta = sin <= 1 ? deg(Math.asin(sin)) : null;
      const miss = `Not possible: nλ/2d = ${+sin.toPrecision(4)} exceeds 1`;
      const reflections = firstReflections(system, cell, lattice, wl);
      return {
        rows: [
          { label: `d-spacing d${hklText([h, k, l])}`, value: d, unit: 'Å' },
          { label: 'Bragg angle θ', value: theta ?? miss, unit: theta == null ? undefined : '°' },
          { label: '2θ (detector angle)', value: theta == null ? miss : 2 * theta, unit: theta == null ? undefined : '°' },
          { label: 'sin θ = nλ / 2d', value: sin },
          { label: `Reflection (nh nk nl) for order ${order}`, value: hklText(reflection) },
          { label: 'Allowed for this lattice?', value: system === 'hexagonal' ? 'Yes (primitive hexagonal cell has no centring absences; hcp crystals have extra ones)' : isAllowed(system, lattice, ...reflection) ? 'Yes' : 'No (forbidden by the lattice centring rule)' },
          { label: 'Wavelength used', value: wl, unit: 'Å' },
          { label: 'Reciprocal spacing 1/d', value: 1 / d, unit: 'Å⁻¹' },
        ],
        table: reflections.length ? {
          head: ['(hkl)', 'd (Å)', '2θ (°)'],
          rows: reflections.map(({ d: dd, hkls }) => [hkls.map(hklText).join(' '), dd, 2 * deg(Math.asin(braggSin(1, wl, dd)))]),
          caption: `First ${reflections.length} allowed reflections (${system}, ${lattice} lattice, λ = ${wl} Å)`,
        } : undefined,
      };
    },
    formula: 'nλ = 2d·sin θ\nCubic: 1/d² = (h² + k² + l²)/a²;  tetragonal: (h² + k²)/a² + l²/c²\nOrthorhombic: h²/a² + k²/b² + l²/c²;  hexagonal: (4/3)(h² + hk + k²)/a² + l²/c²\nAllowed reflections (indices nh, nk, nl): BCC needs h + k + l even; FCC needs h, k, l all odd or all even',
    note: 'Centring rules assume one atom per lattice point; a real structure can have extra absences. Hexagonal cells are treated as primitive.',
  },
  {
    id: 'diffraction-grating', name: 'Diffraction grating', type: 'calc', group: 'Wave optics',
    desc: 'Principal-maximum angles, maximum order, dispersion and resolving power of a diffraction grating.',
    keywords: ['diffraction grating', 'grating equation', 'd sin theta = m lambda', 'lines per mm', 'resolving power', 'angular dispersion', 'spectral orders', 'spectrometer', 'sodium doublet', 'b.sc physics lab', 'class 12 wave optics'],
    inputs: [
      N('lines', 'Grating lines', 600, { unit: 'lines/mm', gt: 0, max: 10000 }),
      N('wl', 'Wavelength λ', 589, { unit: 'nm', gt: 0, max: 1e6 }),
      N('wl2', 'Second wavelength λ₂', 589.6, { optional: true, unit: 'nm', gt: 0, max: 1e6, help: 'Optional: compares two close lines such as the sodium doublet' }),
      I('m', 'Order m', 1, { min: 1, max: 20 }),
      I('ntotal', 'Illuminated lines N', 5000, { optional: true, min: 1, max: 1e7, help: 'Optional: needed for the resolving power' }),
    ],
    compute({ lines, wl, wl2, m, ntotal }) {
      const d = gratingSpacing(lines);
      const top = maxOrder(d, wl);
      if (top < 1) fail(`No diffraction order exists: λ must be shorter than the grating spacing d = ${+d.toPrecision(5)} nm`);
      if (m > top) fail(`Order ${m} does not exist for these values; the highest order is ${top}`);
      if (wl2 === wl) fail('The second wavelength must differ from the first');
      const theta = gratingAngle(d, wl, m);
      const second = wl2 != null && m * wl2 < d ? gratingAngle(d, wl2, m) : null;
      const mean = wl2 == null ? wl : (wl + wl2) / 2;
      const need = wl2 == null ? null : mean / Math.abs(wl2 - wl);
      return {
        rows: [
          { label: `Angle of order ${m} for λ = ${wl} nm`, value: deg(theta), unit: '°', fmt: 4 },
          { label: 'Grating spacing d', value: d / 1000, unit: 'µm' },
          { label: 'Highest observable order', value: top, fmt: 'int' },
          { label: 'Angular dispersion dθ/dλ = m / (d cos θ)', value: deg(dispersion(d, m, theta)), unit: '°/nm' },
          ntotal != null && { label: 'Resolving power R = mN', value: m * ntotal, fmt: 'int' },
          ntotal != null && { label: 'Smallest resolvable Δλ = λ / R', value: wl / (m * ntotal), unit: 'nm' },
          wl2 != null && { label: `Angle of order ${m} for λ₂ = ${wl2} nm`, value: second == null ? `Order ${m} does not exist for λ₂` : deg(second), unit: second == null ? undefined : '°', fmt: 4 },
          second != null && { label: 'Angular separation Δθ', value: Math.abs(deg(second - theta)), unit: '°', fmt: 5 },
          wl2 != null && { label: 'Resolving power needed λ̄ / |Δλ|', value: need, fmt: 1 },
          wl2 != null && { label: 'Lines needed N = λ̄ / (m·|Δλ|)', value: Math.ceil(need / m), fmt: 'int' },
          wl2 != null && ntotal != null && { label: 'Resolved by this grating?', value: m * ntotal >= need ? 'Yes' : 'No' },
        ],
        table: {
          head: ['Order m', 'θ for λ (°)', ...(wl2 == null ? [] : ['θ for λ₂ (°)']), 'Dispersion (°/nm)'],
          rows: Array.from({ length: Math.min(top, 20) }, (_, i) => {
            const t = gratingAngle(d, wl, i + 1);
            return [i + 1, deg(t), ...(wl2 == null ? [] : [(i + 1) * wl2 < d ? deg(gratingAngle(d, wl2, i + 1)) : '—']), deg(dispersion(d, i + 1, t))];
          }),
          caption: 'All observable orders (the same angles occur on the other side)',
        },
      };
    },
    formula: 'Grating equation: d·sin θ = m·λ, with d = 1 / (lines per mm)\nAngular dispersion: dθ/dλ = m / (d·cos θ)\nResolving power: R = λ / Δλ = mN (Rayleigh criterion)',
    note: 'Assumes light at normal incidence on a transmission grating, as in a spectrometer experiment.',
  },
  {
    id: 'gauss-law-fields', name: 'Gauss’s law: fields of charged bodies', type: 'calc', group: 'Electrostatics',
    desc: 'Electric field and potential inside and outside a charged sphere, shell, line, cylinder or infinite sheet.',
    keywords: ['gauss law', 'electric field of sphere', 'charged shell', 'infinite line charge', 'infinite sheet', 'solid cylinder', 'electric flux', 'electrostatics', 'class 12 physics', 'jee neet', 'b.sc physics'],
    inputs: [
      S('shape', 'Charged body', Object.entries(SHAPES).map(([id, s]) => [id, s.name])),
      N('q', 'Charge Q, λ, ρ or σ', 10, { min: -1e12, max: 1e12, help: 'Spheres: total charge Q in nC. Line: λ in nC/m. Solid cylinder: ρ in nC/m³. Sheet or plate: σ in nC/m². Negative values reverse the field.' }),
      N('radius', 'Radius R', 0.1, { unit: 'm', gt: 0, max: 1e9, help: 'Sphere, shell or cylinder radius. For the line it is the reference distance of the potential. Sheets and plates ignore it.' }),
      N('r', 'Distance r from the centre, axis or plane', 0.05, { unit: 'm', gt: 0, max: 1e9 }),
      N('epsr', 'Relative permittivity εr of the medium', 1, { min: 1, max: 1000 }),
    ],
    compute({ shape, q, radius, r, epsr }) {
      const s = SHAPES[shape];
      const f = fieldModel(shape, q, radius, epsr);
      const scale = s.radius ? radius : r;
      return {
        rows: [
          { label: 'Electric field E at r', value: f.E(r), unit: 'N/C', hint: 'Positive means pointing away from the charge' },
          { label: s.potential, value: f.V(r), unit: 'V' },
          f.inside != null && { label: 'Field just inside the surface', value: f.inside, unit: 'N/C' },
          f.outside != null && { label: 'Field just outside the surface', value: f.outside, unit: 'N/C' },
          { label: 'Charge inside the Gaussian surface', value: f.Q(r) * NANO, unit: s.unit },
          ...f.extras.map(([label, value, unit]) => ({ label, value: value * NANO, unit })),
        ],
        table: {
          head: ['Distance (m)', 'E (N/C)', 'V or ΔV (V)'],
          rows: PROFILE.map((p) => [p * scale, f.E(p * scale), f.V(p * scale)]),
          caption: s.radius ? 'Field and potential in steps of the radius R' : 'Field and potential in steps of r',
        },
      };
    },
    formula: '∮ E·dA = Q_enc / (ε₀εr)\nSolid sphere: E = kQr/R³ inside, kQ/r² outside;  shell or conductor: E = 0 inside\nLine: E = λ / (2πε₀εr·r);  solid cylinder: E = ρr/(2ε₀εr) inside, ρR²/(2ε₀εr·r) outside\nSheet: E = σ / (2ε₀εr);  conducting plate (σ on each face): E = σ / (ε₀εr) outside, 0 inside',
    note: 'Assumes a uniform medium everywhere with only the charge you enter; the line, cylinder and sheets are idealised as infinite. Potentials of infinite bodies are differences, since they cannot be measured from infinity.',
  },
];
