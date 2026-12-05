import { fail, round } from '../core/kit.js';

const n = (id, label, value, options = {}) => ({ id, label, type: 'number', value, ...options });
const i = (id, label, value, options = {}) => ({ id, label, type: 'int', value, ...options });
const s = (id, label, options, value) => ({ id, label, type: 'select', options, value });
const G = 9.80665;
const DEG = 180 / Math.PI;
const nearZero = (x) => Math.abs(x) < 1e-12;
const TYPICAL_CD = { venturi: 0.98, orifice: 0.61 };

export function beamDiagram({ type, load, L, position }) {
  if (type === 'ss-point' && (position <= 0 || position >= L)) fail('Point-load position must be strictly inside the span');
  const point = type.endsWith('point');
  const cantilever = type.startsWith('cant');
  const ra = cantilever ? 0 : point ? load * (L - position) / L : load * L / 2;
  const rb = cantilever ? 0 : point ? load * position / L : load * L / 2;
  const sample = (x) => {
    if (type === 'ss-point') {
      const V = ra - (x >= position ? load : 0);
      return [V, ra * x - load * Math.max(0, x - position)];
    }
    if (type === 'ss-udl') return [ra - load * x, ra * x - load * x * x / 2];
    if (type === 'cant-point') return [-load, -load * (L - x)];
    return [-load * (L - x), -load * (L - x) ** 2 / 2];
  };
  const xs = [...new Set([0, L / 4, L / 2, 3 * L / 4, L, ...(type === 'ss-point' ? [position] : [])])].sort((a, b) => a - b);
  const values = xs.map((x) => [x, ...sample(x)]);
  const atMax = cantilever ? 0 : type === 'ss-point' ? position : L / 2;
  const Mmax = Math.abs(sample(atMax)[1]);
  const Vmax = Math.max(...values.map((row) => Math.abs(row[1])));
  return { ra, rb, Vmax, Mmax, rows: values.map(([x, v, m]) => [round(x, 4), round(v, 4), round(m, 4)]) };
}

export function mohrCircle(sx, sy, tau) {
  const centre = (sx + sy) / 2;
  const radius = Math.hypot((sx - sy) / 2, tau);
  return {
    centre, radius, s1: centre + radius, s2: centre - radius, maxShear: radius,
    angle: 0.5 * Math.atan2(2 * tau, sx - sy) * DEG,
  };
}

export function polytropicProcess({ p1, v1, t1, v2, exponent, mass, cv }) {
  if (nearZero(1 - exponent)) fail('Use an exponent other than 1 for the polytropic work equation');
  const ratio = v1 / v2;
  const p2 = p1 * ratio ** exponent;
  const t2 = t1 * ratio ** (exponent - 1);
  const work = (p2 * v2 - p1 * v1) / (1 - exponent);
  const deltaU = mass * cv * (t2 - t1);
  return { p2, t2, work, deltaU, heat: deltaU + work };
}

export function lmtd(d1, d2) {
  if (!(d1 > 0) || !(d2 > 0)) fail('Both terminal temperature differences must be positive for the selected flow arrangement');
  return Math.abs(d1 - d2) < 1e-10 ? d1 : (d1 - d2) / Math.log(d1 / d2);
}

function layerData(text) {
  const rows = String(text).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!rows.length || rows.length > 50) fail('Enter 1–50 layers as thickness_mm, conductivity_W_per_mK (one per line)');
  return rows.map((line, index) => {
    const values = line.split(/[,;\t ]+/).map(Number);
    if (values.length !== 2 || values.some((x) => !Number.isFinite(x) || x <= 0)) {
      fail(`Layer ${index + 1}: enter positive thickness and conductivity`);
    }
    return values;
  });
}

export function compositeConduction({ geometry, layers, area, length, radius, hot, cold }) {
  if (!(hot > cold)) fail('Hot-side temperature must be greater than cold-side temperature');
  const data = layerData(layers);
  let r = radius;
  const records = data.map(([thicknessMm, k], index) => {
    const thickness = thicknessMm / 1000;
    let resistance;
    if (geometry === 'cyl') {
      const next = r + thickness;
      resistance = Math.log(next / r) / (2 * Math.PI * k * length);
      r = next;
    } else resistance = thickness / (k * area);
    return { index: index + 1, thicknessMm, k, resistance };
  });
  const totalResistance = records.reduce((a, x) => a + x.resistance, 0);
  const heatRate = (hot - cold) / totalResistance;
  let temperature = hot;
  const rows = records.map((layer) => {
    const drop = heatRate * layer.resistance;
    temperature -= drop;
    return [layer.index, layer.thicknessMm, layer.k, layer.resistance, drop, temperature];
  });
  return { resistance: totalResistance, heatRate, rows };
}

export function soilPhase({ Gs, e, water }) {
  const porosity = e / (1 + e);
  const saturation = water * Gs / e;
  const dry = G * Gs / (1 + e);
  return {
    porosity, saturation, dry, bulk: dry * (1 + water),
    saturated: G * (Gs + e) / (1 + e),
    submerged: G * (Gs - 1) / (1 + e),
  };
}

// Terzaghi's tabulated Nγ at φ = 0°, 5°, … 50° (general shear failure)
const TERZAGHI_NGAMMA = [0, 0.5, 1.2, 2.5, 5, 9.7, 19.7, 42.4, 100.4, 297.5, 1153.2];

/** Nγ between the tabulated values: linear below 5°, then geometric, because Nγ grows almost exponentially with φ. */
function terzaghiNgamma(phi) {
  const k = Math.min(Math.floor(phi / 5), TERZAGHI_NGAMMA.length - 2);
  const [a, b] = [TERZAGHI_NGAMMA[k], TERZAGHI_NGAMMA[k + 1]];
  const f = phi / 5 - k;
  return k === 0 ? a + (b - a) * f : a * (b / a) ** f;
}

export function terzaghi({ shape, c, phi, gamma, depth, width, factor }) {
  const p = phi / DEG;
  const nq = phi === 0 ? 1 : Math.exp((1.5 * Math.PI - p) * Math.tan(p)) / (2 * Math.cos(Math.PI / 4 + p / 2) ** 2);
  const nc = phi === 0 ? 5.7 : (nq - 1) / Math.tan(p);
  const ng = terzaghiNgamma(phi);
  const sc = shape === 'strip' ? 1 : 1.3;
  const sg = shape === 'strip' ? 0.5 : shape === 'square' ? 0.4 : 0.3;
  const ultimate = sc * c * nc + gamma * depth * nq + sg * gamma * width * ng;
  return { nc, nq, ng, ultimate, allowable: ultimate / factor };
}

export function horizontalCurve(R, delta) {
  const d = delta / DEG / 2;
  return {
    tangent: R * Math.tan(d),
    length: Math.PI * R * delta / 180,
    chord: 2 * R * Math.sin(d),
    external: R * (1 / Math.cos(d) - 1),
    midOrdinate: R * (1 - Math.cos(d)),
  };
}

function parsePairs(text, fields, label) {
  const lines = String(text).split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length || lines.length > 100) fail(`Enter 1–100 ${label} rows`);
  return lines.map((line, index) => {
    const pair = line.split(/[,;\t ]+/).map(Number);
    if (pair.length !== fields || pair.some((x) => !Number.isFinite(x))) fail(`${label} row ${index + 1} must contain ${fields} numeric values`);
    return pair;
  });
}

export function bowditchTraverse(text) {
  const legs = parsePairs(text, 2, 'Traverse');
  const lat = legs.reduce((total, row) => total + row[0], 0);
  const dep = legs.reduce((total, row) => total + row[1], 0);
  const length = legs.reduce((total, [north, east]) => total + Math.hypot(north, east), 0);
  if (!(length > 0)) fail('Traverse legs must have positive total length');
  const rows = legs.map(([north, east], index) => {
    const leg = Math.hypot(north, east);
    const cLat = -lat * leg / length;
    const cDep = -dep * leg / length;
    return [index + 1, north, east, leg, cLat, cDep, north + cLat, east + cDep];
  });
  return { lat, dep, error: Math.hypot(lat, dep), length, rows };
}

export const engineeringV2Tools = [
  // Strength of materials
  {
    id: 'beam-shear-moment-diagram', name: 'Beam shear force and bending moment', type: 'calc', group: 'Structural analysis',
    desc: 'Calculate support reactions and key shear-force and bending-moment ordinates for common point-load and UDL beam cases.',
    keywords: ['shear force', 'bending moment', 'SFD', 'BMD', 'simply supported beam', 'cantilever', 'UDL', 'point load', 'strength of materials', 'class 12', 'ncert', 'gate civil', 'btech'],
    inputs: [
      s('type', 'Beam and loading', [['ss-point', 'Simply supported · point load'], ['ss-udl', 'Simply supported · full-span UDL'], ['cant-point', 'Cantilever · end point load'], ['cant-udl', 'Cantilever · full-span UDL']], 'ss-point'),
      n('L', 'Span / cantilever length', 6, { unit: 'm', gt: 0, max: 1e4 }),
      n('load', 'Point load P or UDL w', 10, { unit: 'kN or kN/m', gt: 0, max: 1e7 }),
      n('position', 'Point-load distance from left support', 3, { unit: 'm', min: 0, max: 1e4 }),
    ],
    compute({ type, L, load, position }) {
      const x = beamDiagram({ type, L, load, position });
      return {
        rows: [
          { label: 'Maximum absolute shear', value: x.Vmax, unit: 'kN' },
          { label: 'Maximum absolute bending moment', value: x.Mmax, unit: 'kN·m' },
          ...(type.startsWith('ss') ? [{ label: 'Left reaction', value: x.ra, unit: 'kN' }, { label: 'Right reaction', value: x.rb, unit: 'kN' }] : []),
        ],
        table: { head: ['x (m)', 'Shear V (kN)', 'Moment M (kN·m)'], rows: x.rows },
      };
    },
    formula: 'Simply supported point load: Rₐ = P(L−a)/L, Rᵦ = Pa/L; full-span UDL: Rₐ = Rᵦ = wL/2. Cantilever ordinates use the fixed-end sign convention.',
    note: 'Ordinates are sampled at the ends, quarter points, midpoint and point-load location; only standard single-load cases are modelled.',
  },
  {
    id: 'bending-stress-section', name: 'Bending stress from section properties', type: 'calc', group: 'Strength of materials',
    desc: 'Find elastic bending stress from moment, second moment of area and distance from the neutral axis.',
    keywords: ['bending stress', 'flexure formula', 'sigma=My/I', 'neutral axis', 'section modulus', 'mechanics of materials', 'gate', 'class 11'],
    inputs: [n('M', 'Bending moment', 10, { unit: 'kN·m', max: 1e9 }), n('I', 'Second moment of area', 8e6, { unit: 'mm⁴', gt: 0, max: 1e20 }), n('y', 'Distance from neutral axis', 100, { unit: 'mm', min: 0, max: 1e7 })],
    compute({ M, I, y }) {
      const stress = M * 1e6 * y / I;
      return [{ label: 'Bending stress magnitude', value: stress, unit: 'MPa' }, { label: 'Section modulus I/y', value: y ? I / y : 0, unit: 'mm³' }];
    },
    formula: 'σ = My/I; M in N·mm, I in mm⁴ and y in mm give stress in N/mm² = MPa',
  },
  {
    id: 'circular-shaft-torsion-design', name: 'Circular shaft torsion design', type: 'calc', group: 'Strength of materials',
    desc: 'Calculate shear stress, twist and required solid-shaft diameter from torque and material limits.',
    keywords: ['shaft torsion', 'torsion equation', 'shear stress', 'angle of twist', 'shaft diameter', 'power torque rpm', 'mechanics', 'gate mechanical'],
    inputs: [
      n('T', 'Torque', 500, { unit: 'N·m', gt: 0, max: 1e10 }), n('d', 'Solid shaft diameter', 30, { unit: 'mm', gt: 0, max: 1e6 }),
      n('L', 'Shaft length', 1000, { unit: 'mm', gt: 0, max: 1e8 }), n('Gm', 'Shear modulus', 80, { unit: 'GPa', gt: 0, max: 1e5 }),
      n('allow', 'Allowable shear stress', 60, { unit: 'MPa', gt: 0, max: 1e8 }), n('rpm', 'Rotational speed', 1000, { unit: 'rpm', min: 0, max: 1e8 }),
    ],
    compute({ T, d, L, Gm, allow, rpm }) {
      const stress = 16 * T * 1000 / (Math.PI * d ** 3);
      const twist = 32 * T * 1000 * L / (Math.PI * (Gm * 1000) * d ** 4);
      const required = (16 * T * 1000 / (Math.PI * allow)) ** (1 / 3);
      return [{ label: 'Maximum torsional shear stress', value: stress, unit: 'MPa' }, { label: 'Angle of twist', value: twist * DEG, unit: 'degrees' }, { label: 'Minimum diameter by stress limit', value: required, unit: 'mm' }, { label: 'Power at entered speed', value: 2 * Math.PI * rpm * T / 60000, unit: 'kW' }];
    },
    formula: 'τmax = 16T/(πd³); θ = 32TL/(πGd⁴); P = 2πNT/60',
  },
  {
    id: 'euler-column-buckling', name: 'Euler column buckling load', type: 'calc', group: 'Structural analysis',
    desc: 'Estimate elastic critical buckling load and slenderness ratio for common column end conditions.',
    keywords: ['Euler buckling', 'column buckling', 'critical load', 'effective length', 'slenderness ratio', 'strut', 'gate civil', 'gate mechanical'],
    inputs: [
      s('ends', 'End condition', [['pinned', 'Pinned–pinned (K = 1)'], ['fixed-free', 'Fixed–free (K = 2)'], ['fixed-fixed', 'Fixed–fixed (K = 0.5)'], ['fixed-pinned', 'Fixed–pinned (K ≈ 0.699)']], 'pinned'),
      n('E', 'Young’s modulus', 200, { unit: 'GPa', gt: 0, max: 1e6 }), n('I', 'Least second moment of area', 8e6, { unit: 'mm⁴', gt: 0, max: 1e20 }),
      n('L', 'Unsupported length', 3, { unit: 'm', gt: 0, max: 1e6 }), n('rg', 'Radius of gyration', 40, { unit: 'mm', gt: 0, max: 1e6 }),
    ],
    compute({ ends, E, I, L, rg }) {
      const k = { pinned: 1, 'fixed-free': 2, 'fixed-fixed': 0.5, 'fixed-pinned': 0.699 }[ends];
      const Le = k * L * 1000;
      return [{ label: 'Euler critical load', value: Math.PI ** 2 * E * 1000 * I / Le ** 2 / 1000, unit: 'kN' }, { label: 'Effective length', value: Le / 1000, unit: 'm' }, { label: 'Slenderness ratio KL/r', value: Le / rg }];
    },
    formula: 'Pcr = π²EI/(KL)²; slenderness ratio = KL/r₉',
    note: 'Euler theory applies to a straight, elastic, slender column with idealised end restraints; it can overestimate capacity for stocky columns.',
  },
  {
    id: 'mohr-circle-stress', name: 'Mohr’s circle and principal stresses', type: 'calc', group: 'Strength of materials',
    desc: 'Find principal stresses, maximum in-plane shear stress and principal-plane angle from a 2D stress state.',
    keywords: ['Mohr circle', 'principal stress', 'maximum shear', 'combined stress', 'plane stress', 'strength of materials', 'gate'],
    inputs: [n('sx', 'Normal stress σx', 80, { unit: 'MPa', max: 1e9 }), n('sy', 'Normal stress σy', 20, { unit: 'MPa', max: 1e9 }), n('tau', 'Shear stress τxy', 30, { unit: 'MPa', max: 1e9 })],
    compute({ sx, sy, tau }) {
      const r = mohrCircle(sx, sy, tau);
      return [{ label: 'Major principal stress σ₁', value: r.s1, unit: 'MPa' }, { label: 'Minor principal stress σ₂', value: r.s2, unit: 'MPa' }, { label: 'Maximum in-plane shear stress', value: r.maxShear, unit: 'MPa' }, { label: 'Principal plane angle', value: r.angle, unit: 'degrees' }, { label: 'Circle centre', value: r.centre, unit: 'MPa' }];
    },
    formula: 'σavg = (σx+σy)/2; R = √[((σx−σy)/2)²+τxy²]; σ₁,₂ = σavg ± R; tan 2θp = 2τxy/(σx−σy)',
  },
  {
    id: 'thin-cylinder-stress', name: 'Thin-cylinder hoop and longitudinal stress', type: 'calc', group: 'Strength of materials',
    desc: 'Calculate membrane stresses in a thin-walled closed-end pressure vessel.',
    keywords: ['thin cylinder', 'hoop stress', 'longitudinal stress', 'pressure vessel', 'thin walled', 'class 11', 'gate mechanical'],
    inputs: [n('p', 'Internal gauge pressure', 1, { unit: 'MPa', gt: 0, max: 1e7 }), n('d', 'Internal diameter', 1000, { unit: 'mm', gt: 0, max: 1e8 }), n('t', 'Wall thickness', 10, { unit: 'mm', gt: 0, max: 1e7 })],
    compute({ p, d, t }) {
      if (d / t < 20) fail('Thin-wall assumption requires diameter / thickness of at least 20');
      return [{ label: 'Hoop (circumferential) stress', value: p * d / (2 * t), unit: 'MPa' }, { label: 'Longitudinal stress', value: p * d / (4 * t), unit: 'MPa' }, { label: 'Hoop-to-longitudinal ratio', value: 2 }];
    },
    formula: 'Thin closed cylinder: σh = pD/(2t); σl = pD/(4t)',
    note: 'Membrane theory; ignores local stress concentration and is suitable only when D/t ≥ 20.',
  },
  {
    id: 'restrained-thermal-stress', name: 'Restrained thermal stress', type: 'calc', group: 'Strength of materials',
    desc: 'Estimate axial stress and force in a bar prevented from expanding freely by a temperature change.',
    keywords: ['thermal stress', 'restrained bar', 'thermal expansion force', 'coefficient expansion', 'mechanics of materials'],
    inputs: [n('E', 'Young’s modulus', 200, { unit: 'GPa', gt: 0, max: 1e6 }), n('alpha', 'Linear expansion coefficient', 12, { unit: 'µm/(m·°C)', gt: 0, max: 1e6 }), n('dt', 'Temperature change', 50, { unit: '°C', max: 1e6 }), n('restraint', 'Degree of restraint', 100, { unit: '%', min: 0, max: 100 }), n('A', 'Cross-sectional area', 500, { unit: 'mm²', gt: 0, max: 1e12 })],
    compute({ E, alpha, dt, restraint, A }) {
      const stress = E * 1000 * alpha * 1e-6 * dt * restraint / 100;
      return [{ label: 'Axial thermal stress magnitude', value: Math.abs(stress), unit: 'MPa' }, { label: 'Restraining force magnitude', value: Math.abs(stress * A / 1000), unit: 'kN' }, { label: 'Stress sense', value: dt >= 0 ? 'Compression for heating' : 'Tension for cooling' }];
    },
    formula: 'σ = ηEαΔT; restraint fraction η = 0…1',
  },
  {
    id: 'axial-strain-energy', name: 'Axial strain energy', type: 'calc', group: 'Strength of materials',
    desc: 'Calculate elastic strain energy stored in a uniform bar under axial load.',
    keywords: ['strain energy', 'axial load', 'bar extension', 'resilience', 'P²L/2AE', 'gate'],
    inputs: [n('P', 'Axial load', 50, { unit: 'kN', gt: 0, max: 1e9 }), n('L', 'Bar length', 2, { unit: 'm', gt: 0, max: 1e7 }), n('A', 'Cross-sectional area', 500, { unit: 'mm²', gt: 0, max: 1e12 }), n('E', 'Young’s modulus', 200, { unit: 'GPa', gt: 0, max: 1e6 })],
    compute({ P, L, A, E }) {
      const energy = (P * 1000) ** 2 * L * 1000 / (2 * A * E * 1000);
      return [{ label: 'Strain energy', value: energy / 1000, unit: 'J' }, { label: 'Elongation', value: P * 1000 * L * 1000 / (A * E * 1000), unit: 'mm' }, { label: 'Axial stress', value: P * 1000 / A, unit: 'MPa' }];
    },
    formula: 'U = P²L/(2AE) = ½Pδ; linear elastic, uniform prismatic bar',
  },

  // Thermodynamics and heat transfer
  {
    id: 'ideal-thermal-cycle-efficiency', name: 'Ideal air-standard cycle efficiency', type: 'calc', group: 'Thermodynamics and heat transfer',
    desc: 'Estimate ideal Otto, Diesel, dual or Brayton cycle thermal efficiency using air-standard relations.',
    keywords: ['Otto cycle', 'Diesel cycle', 'dual cycle', 'Brayton cycle', 'thermal efficiency', 'air standard', 'gate mechanical', 'class 11'],
    inputs: [s('cycle', 'Cycle', [['otto', 'Otto'], ['diesel', 'Diesel'], ['dual', 'Dual combustion'], ['brayton', 'Brayton']], 'otto'), n('r', 'Compression ratio r (or pressure ratio for Brayton)', 8, { gt: 1, max: 1e4 }), n('gamma', 'Specific heat ratio γ', 1.4, { gt: 1, max: 2 }), n('cutoff', 'Diesel / dual cut-off ratio ρ', 2, { gt: 1, max: 1e4 }), n('pressure', 'Dual-cycle pressure ratio α', 1.5, { gt: 1, max: 1e4 })],
    compute({ cycle, r, gamma, cutoff, pressure }) {
      let eta;
      if (cycle === 'otto') eta = 1 - 1 / r ** (gamma - 1);
      else if (cycle === 'diesel') eta = 1 - (cutoff ** gamma - 1) / (gamma * r ** (gamma - 1) * (cutoff - 1));
      else if (cycle === 'dual') eta = 1 - (pressure * cutoff ** gamma - 1) / (r ** (gamma - 1) * (pressure - 1 + gamma * pressure * (cutoff - 1)));
      else eta = 1 - 1 / r ** ((gamma - 1) / gamma);
      if (!(eta >= 0 && eta < 1)) fail('These ratios do not give a physically valid efficiency; check compression and cut-off ratios');
      return [{ label: 'Ideal thermal efficiency', value: eta * 100, fmt: 'pct' }, { label: 'Heat rejected / supplied', value: 1 - eta }];
    },
    formula: 'Otto: 1−r^(1−γ); Diesel: 1−(ρ^γ−1)/(γr^(γ−1)(ρ−1)); Brayton: 1−rp^((1−γ)/γ); dual uses constant-volume and constant-pressure heat addition.',
    note: 'Ideal air-standard cycles; real engine efficiencies are lower.',
  },
  {
    id: 'refrigeration-cop-capacity', name: 'Refrigeration COP and capacity', type: 'calc', group: 'Thermodynamics and heat transfer',
    desc: 'Calculate refrigerator or heat-pump COP, heat rejection and cooling capacity in refrigeration tons.',
    keywords: ['refrigeration COP', 'heat pump COP', 'ton of refrigeration', 'TR', 'cooling capacity', 'compressor power', 'gate mechanical'],
    inputs: [s('mode', 'Cycle', [['refrigerator', 'Refrigerator'], ['heat-pump', 'Heat pump']], 'refrigerator'), n('capacity', 'Cooling capacity', 10.5506, { unit: 'kW', gt: 0, max: 1e9 }), n('power', 'Compressor input power', 2.5, { unit: 'kW', gt: 0, max: 1e9 })],
    compute({ mode, capacity, power }) {
      const cop = capacity / power;
      return [{ label: mode === 'refrigerator' ? 'Refrigerator COP' : 'Heat-pump COP', value: mode === 'refrigerator' ? cop : (capacity + power) / power }, { label: 'Cooling capacity', value: capacity, unit: 'kW' }, { label: 'Cooling capacity (tons of refrigeration)', value: capacity / 3.51685284, unit: 'TR' }, { label: 'Heat rejected', value: capacity + power, unit: 'kW' }, { label: 'Specific cooling power', value: power / capacity, unit: 'kW/kW cooling' }];
    },
    formula: 'Refrigerator COP = Q̇L/Ẇ; heat-pump COP = Q̇H/Ẇ = (Q̇L+Ẇ)/Ẇ; 1 refrigeration ton = 12000 BtuIT/h ≈ 3.51685 kW',
  },
  {
    id: 'ic-engine-performance', name: 'IC engine performance', type: 'calc', group: 'Thermodynamics and heat transfer',
    desc: 'Calculate friction power, mechanical and brake thermal efficiency, BSFC, torque and mean effective pressure.',
    keywords: ['engine performance', 'indicated power', 'brake power', 'friction power', 'BSFC', 'mechanical efficiency', 'mean effective pressure', 'gate mechanical'],
    inputs: [n('ip', 'Indicated power', 20, { unit: 'kW', gt: 0, max: 1e7 }), n('bp', 'Brake power', 15, { unit: 'kW', gt: 0, max: 1e7 }), n('fuel', 'Fuel consumption', 4, { unit: 'kg/h', gt: 0, max: 1e7 }), n('cv', 'Fuel calorific value', 42, { unit: 'MJ/kg', gt: 0, max: 1e5 }), n('rpm', 'Engine speed', 1500, { unit: 'rpm', gt: 0, max: 1e8 }), n('disp', 'Total displacement', 2, { unit: 'L', gt: 0, max: 1e6 }), s('stroke', 'Engine cycle', [['four', 'Four-stroke'], ['two', 'Two-stroke']], 'four')],
    compute({ ip, bp, fuel, cv, rpm, disp, stroke }) {
      if (ip < bp) fail('Indicated power must be at least brake power');
      const torque = bp * 1000 * 60 / (2 * Math.PI * rpm);
      const mep = bp * 1000 * (stroke === 'four' ? 120 : 60) / ((disp / 1000) * rpm) / 1e5;
      const heat = fuel * cv / 3.6;
      return [{ label: 'Friction power', value: ip - bp, unit: 'kW' }, { label: 'Mechanical efficiency', value: bp / ip * 100, fmt: 'pct' }, { label: 'Brake thermal efficiency', value: bp / heat * 100, fmt: 'pct' }, { label: 'Brake-specific fuel consumption', value: fuel * 1000 / bp, unit: 'g/kWh' }, { label: 'Brake torque', value: torque, unit: 'N·m' }, { label: 'Brake mean effective pressure', value: mep, unit: 'bar' }];
    },
    formula: 'ηm = BP/IP; ηbth = BP/(ṁf·CV); BSFC = ṁf/BP; T = 60BP/(2πN); four-stroke BMEP = 120BP/(VdN)',
  },
  {
    id: 'polytropic-process', name: 'Polytropic process work and heat', type: 'calc', group: 'Thermodynamics and heat transfer',
    desc: 'Find final pressure and temperature, boundary work and heat transfer for an ideal-gas polytropic process.',
    keywords: ['polytropic process', 'PV^n', 'work heat', 'thermodynamics', 'ideal gas', 'gate mechanical'],
    inputs: [n('p1', 'Initial pressure', 100, { unit: 'kPa', gt: 0, max: 1e9 }), n('v1', 'Initial volume', 1, { unit: 'm³', gt: 0, max: 1e9 }), n('t1', 'Initial temperature', 300, { unit: 'K', gt: 0, max: 1e6 }), n('v2', 'Final volume', 0.5, { unit: 'm³', gt: 0, max: 1e9 }), n('exponent', 'Polytropic exponent n', 1.3, { max: 1e4 }), n('mass', 'Gas mass', 1, { unit: 'kg', gt: 0, max: 1e9 }), n('cv', 'Specific heat at constant volume', 0.718, { unit: 'kJ/(kg·K)', gt: 0, max: 1e6 })],
    compute(values) {
      const x = polytropicProcess(values);
      return [{ label: 'Final pressure', value: x.p2, unit: 'kPa' }, { label: 'Final temperature', value: x.t2, unit: 'K' }, { label: 'Boundary work (by gas positive)', value: x.work, unit: 'kJ' }, { label: 'Change in internal energy', value: x.deltaU, unit: 'kJ' }, { label: 'Heat transfer (to gas positive)', value: x.heat, unit: 'kJ' }];
    },
    formula: 'PVⁿ = constant; T₂/T₁ = (V₁/V₂)^(n−1); W = (P₂V₂−P₁V₁)/(1−n); Q = ΔU + W',
  },
  {
    id: 'lmtd-heat-exchanger', name: 'Heat-exchanger LMTD', type: 'calc', group: 'Thermodynamics and heat transfer',
    desc: 'Calculate log-mean temperature difference and heat duty for parallel- or counter-flow exchangers.',
    keywords: ['LMTD', 'log mean temperature difference', 'heat exchanger', 'counterflow', 'parallel flow', 'heat duty', 'gate mechanical'],
    inputs: [s('flow', 'Flow arrangement', [['counter', 'Counter-flow'], ['parallel', 'Parallel-flow']], 'counter'), n('thi', 'Hot fluid inlet', 150, { unit: '°C', max: 1e5 }), n('tho', 'Hot fluid outlet', 90, { unit: '°C', max: 1e5 }), n('tci', 'Cold fluid inlet', 30, { unit: '°C', max: 1e5 }), n('tco', 'Cold fluid outlet', 70, { unit: '°C', max: 1e5 }), n('U', 'Overall heat-transfer coefficient', 500, { unit: 'W/(m²·K)', min: 0, max: 1e9 }), n('A', 'Heat-transfer area', 10, { unit: 'm²', min: 0, max: 1e9 })],
    compute({ flow, thi, tho, tci, tco, U, A }) {
      if (tho > thi || tco < tci) fail('For heating, hot outlet cannot exceed hot inlet and cold outlet cannot be below cold inlet');
      const d1 = flow === 'counter' ? thi - tco : thi - tci;
      const d2 = flow === 'counter' ? tho - tci : tho - tco;
      const d = lmtd(d1, d2);
      return [{ label: 'Log-mean temperature difference', value: d, unit: '°C' }, { label: 'Heat-transfer rate UA·LMTD', value: U * A * d / 1000, unit: 'kW' }];
    },
    formula: 'ΔTlm = (ΔT₁−ΔT₂)/ln(ΔT₁/ΔT₂); Q̇ = U A ΔTlm',
  },
  {
    id: 'heat-exchanger-ntu-effectiveness', name: 'Heat-exchanger NTU and effectiveness', type: 'calc', group: 'Thermodynamics and heat transfer',
    desc: 'Estimate heat-exchanger effectiveness and heat duty from capacity rates, UA and parallel- or counter-flow arrangement.',
    keywords: ['NTU', 'effectiveness method', 'heat exchanger effectiveness', 'capacity rate ratio', 'epsilon NTU', 'counterflow', 'parallel flow', 'gate mechanical'],
    inputs: [s('flow', 'Flow arrangement', [['counter', 'Counter-flow'], ['parallel', 'Parallel-flow']], 'counter'), n('Ch', 'Hot-stream heat capacity rate', 5, { unit: 'kW/K', gt: 0, max: 1e9 }), n('Cc', 'Cold-stream heat capacity rate', 3, { unit: 'kW/K', gt: 0, max: 1e9 }), n('U', 'Overall heat-transfer coefficient', 500, { unit: 'W/(m²·K)', gt: 0, max: 1e9 }), n('A', 'Heat-transfer area', 10, { unit: 'm²', gt: 0, max: 1e9 }), n('thi', 'Hot fluid inlet', 150, { unit: '°C', max: 1e6 }), n('tci', 'Cold fluid inlet', 30, { unit: '°C', max: 1e6 })],
    compute({ flow, Ch, Cc, U, A, thi, tci }) {
      if (thi <= tci) fail('Hot-fluid inlet temperature must exceed cold-fluid inlet temperature');
      const cmin = Math.min(Ch, Cc);
      const cr = cmin / Math.max(Ch, Cc);
      const ntu = U * A / 1000 / cmin;
      const exp = Math.exp(-ntu * (1 - cr));
      const effectiveness = flow === 'parallel'
        ? (1 - Math.exp(-ntu * (1 + cr))) / (1 + cr)
        : cr === 1 ? ntu / (1 + ntu) : (1 - exp) / (1 - cr * exp);
      const duty = effectiveness * cmin * (thi - tci);
      return [{ label: 'Number of transfer units NTU', value: ntu }, { label: 'Capacity-rate ratio Cr', value: cr }, { label: 'Heat-exchanger effectiveness', value: effectiveness * 100, fmt: 'pct' }, { label: 'Estimated heat-transfer rate', value: duty, unit: 'kW' }];
    },
    formula: 'NTU=UA/Cmin; Cr=Cmin/Cmax; Q̇=εCmin(Thi−Tci); standard counter-flow and parallel-flow ε–NTU relations',
    note: 'Steady-state, single-phase exchanger with constant heat capacities and no external heat loss.',
  },
  {
    id: 'composite-wall-conduction', name: 'Composite wall or cylinder conduction', type: 'calc', group: 'Thermodynamics and heat transfer',
    desc: 'Calculate steady conduction through multiple plane-wall or cylindrical layers and show each temperature drop.',
    keywords: ['composite wall', 'thermal resistance', 'cylindrical conduction', 'heat conduction', 'series layers', 'Fourier law', 'gate mechanical'],
    inputs: [s('geometry', 'Geometry', [['plane', 'Plane wall'], ['cyl', 'Cylindrical wall']], 'plane'), { id: 'layers', label: 'Layers: thickness_mm, conductivity_W_per_mK (one per line)', type: 'textarea', value: '100, 0.8\n50, 0.04', maxLength: 3000 }, n('area', 'Plane-wall area', 10, { unit: 'm²', gt: 0, max: 1e9 }), n('length', 'Cylinder length', 1, { unit: 'm', gt: 0, max: 1e9 }), n('radius', 'Inner radius (cylinder only)', 0.1, { unit: 'm', gt: 0, max: 1e6 }), n('hot', 'Hot-side temperature', 100, { unit: '°C', max: 1e6 }), n('cold', 'Cold-side temperature', 20, { unit: '°C', max: 1e6 })],
    compute(values) {
      const x = compositeConduction(values);
      return { rows: [{ label: 'Total thermal resistance', value: x.resistance, unit: 'K/W' }, { label: 'Steady heat-transfer rate', value: x.heatRate, unit: 'W' }], table: { head: ['Layer', 'Thickness (mm)', 'k (W/m·K)', 'R (K/W)', 'Temperature drop (°C)', 'Outer-face temperature (°C)'], rows: x.rows.map((r) => r.map((v) => typeof v === 'number' ? round(v, 6) : v)) } };
    },
    formula: 'Plane: R = L/(kA); cylinder: R = ln(r₂/r₁)/(2πkL); heat rate = ΔT/ΣR',
  },
  {
    id: 'newton-law-cooling-rate', name: 'Convection heat-transfer rate', type: 'calc', group: 'Thermodynamics and heat transfer',
    desc: 'Calculate convective heat-transfer rate from surface area, convection coefficient and temperature difference.',
    keywords: ['convection', 'Newton cooling law', 'heat transfer coefficient', 'q=hA deltaT', 'surface heat loss', 'gate mechanical'],
    inputs: [n('h', 'Convection coefficient', 25, { unit: 'W/(m²·K)', gt: 0, max: 1e9 }), n('A', 'Surface area', 2, { unit: 'm²', gt: 0, max: 1e9 }), n('ts', 'Surface temperature', 80, { unit: '°C', max: 1e6 }), n('tf', 'Fluid temperature', 20, { unit: '°C', max: 1e6 })],
    compute({ h, A, ts, tf }) {
      const q = h * A * (ts - tf);
      return [{ label: 'Heat-transfer rate magnitude', value: Math.abs(q), unit: 'W' }, { label: 'Heat-flow direction', value: q >= 0 ? 'Surface to fluid' : 'Fluid to surface' }];
    },
    formula: 'q̇ = hA(Ts−T∞), positive from the surface to the surrounding fluid',
  },

  // Fluid mechanics
  {
    id: 'manning-open-channel-flow', name: 'Manning open-channel flow', type: 'calc', group: 'Open-channel flow',
    desc: 'Estimate uniform open-channel velocity and discharge for a rectangular or trapezoidal channel.',
    keywords: ['Manning equation', 'open channel', 'channel flow', 'normal depth', 'discharge', 'hydraulic radius', 'gate civil'],
    inputs: [s('shape', 'Channel section', [['rect', 'Rectangular'], ['trap', 'Trapezoidal']], 'rect'), n('b', 'Bottom width', 3, { unit: 'm', gt: 0, max: 1e5 }), n('y', 'Water depth', 1, { unit: 'm', gt: 0, max: 1e5 }), n('z', 'Side slope (horizontal:vertical)', 1, { min: 0, max: 1e4 }), n('slope', 'Bed slope S', 0.001, { gt: 0, max: 1 }), n('rough', 'Manning roughness n', 0.015, { gt: 0, max: 10 })],
    compute({ shape, b, y, z, slope, rough }) {
      const area = shape === 'trap' ? y * (b + z * y) : b * y;
      const perimeter = shape === 'trap' ? b + 2 * y * Math.hypot(1, z) : b + 2 * y;
      const radius = area / perimeter;
      const v = radius ** (2 / 3) * Math.sqrt(slope) / rough;
      return [{ label: 'Flow area', value: area, unit: 'm²' }, { label: 'Hydraulic radius', value: radius, unit: 'm' }, { label: 'Mean velocity', value: v, unit: 'm/s' }, { label: 'Discharge', value: area * v, unit: 'm³/s' }];
    },
    formula: 'V = (1/n)R^(2/3)S^(1/2); Q = AV',
  },
  {
    id: 'weir-discharge', name: 'Weir discharge calculator', type: 'calc', group: 'Open-channel flow',
    desc: 'Estimate discharge over a sharp-crested rectangular or V-notch weir from head and geometry.',
    keywords: ['weir discharge', 'rectangular weir', 'V notch', 'notch', 'Francis formula', 'flow measurement', 'gate civil'],
    inputs: [s('type', 'Weir type', [['rect', 'Rectangular'], ['v', 'V-notch']], 'rect'), n('head', 'Head above crest', 0.2, { unit: 'm', gt: 0, max: 1e4 }), n('width', 'Rectangular crest width', 1, { unit: 'm', gt: 0, max: 1e5 }), n('angle', 'V-notch angle', 90, { unit: 'degrees', gt: 0, max: 179 }), n('cd', 'Discharge coefficient Cd', 0.62, { gt: 0, max: 2 })],
    compute({ type, head, width, angle, cd }) {
      const q = type === 'rect' ? (2 / 3) * cd * width * Math.sqrt(2 * G) * head ** 1.5 : cd * (8 / 15) * Math.sqrt(2 * G) * Math.tan(angle / (2 * DEG)) * head ** 2.5;
      return [{ label: 'Discharge', value: q, unit: 'm³/s' }, { label: 'Discharge', value: q * 1000, unit: 'L/s' }];
    },
    formula: 'Rectangular: Q = (2/3)Cd·b·√(2g)·H^(3/2); V-notch: Q = Cd·(8/15)√(2g)tan(θ/2)H^(5/2)',
    note: 'Sharp-crested weir approximations; approach velocity and end-contraction corrections are not included.',
  },
  {
    id: 'venturimeter-orifice-flow', name: 'Venturimeter and orifice-meter flow', type: 'calc', group: 'Fluid mechanics',
    desc: 'Calculate incompressible flow from differential head, pipe and throat diameters, and discharge coefficient.',
    keywords: ['venturimeter', 'orifice meter', 'flow meter', 'differential head', 'Bernoulli', 'discharge coefficient', 'gate mechanical'],
    inputs: [s('meter', 'Meter', [['venturi', 'Venturimeter'], ['orifice', 'Orifice meter']], 'venturi'), n('d1', 'Pipe diameter', 100, { unit: 'mm', gt: 0, max: 1e6 }), n('d2', 'Throat / orifice diameter', 50, { unit: 'mm', gt: 0, max: 1e6 }), n('head', 'Differential pressure head', 0.5, { unit: 'm of flowing fluid', gt: 0, max: 1e6 }), n('cd', 'Discharge coefficient Cd (optional)', '', { optional: true, gt: 0, max: 2, placeholder: 'Venturimeter 0.98, orifice meter 0.61', help: 'Leave blank for the typical value of the chosen meter' })],
    compute({ meter, d1, d2, head, cd }) {
      if (d2 >= d1) fail('Throat or orifice diameter must be smaller than pipe diameter');
      const beta = d2 / d1;
      const area = Math.PI * (d2 / 1000) ** 2 / 4;
      const coefficient = cd ?? TYPICAL_CD[meter];
      const q = coefficient * area * Math.sqrt(2 * G * head / (1 - beta ** 4));
      return [{ label: 'Discharge', value: q, unit: 'm³/s' }, { label: 'Throat velocity', value: q / area, unit: 'm/s' }, { label: 'Diameter ratio β', value: beta }, { label: 'Discharge coefficient used', value: coefficient, hint: cd == null ? `Typical value for ${meter === 'venturi' ? 'a venturimeter' : 'an orifice meter'}` : 'As entered' }];
    },
    formula: 'Q = Cd·A₂√[2gΔh/(1−β⁴)], β = d₂/d₁',
    note: 'Head is metres of the flowing liquid. The typical Cd is 0.98 for a venturimeter and 0.61 for an orifice meter; use the value from the meter’s design or calibration when you have it.',
  },
  {
    id: 'hydraulic-jump-calculator', name: 'Hydraulic jump in a rectangular channel', type: 'calc', group: 'Open-channel flow',
    desc: 'Calculate Froude number, sequent depth and energy loss across a hydraulic jump.',
    keywords: ['hydraulic jump', 'sequent depth', 'conjugate depth', 'Froude number', 'energy loss', 'open channel', 'gate civil'],
    inputs: [n('y1', 'Upstream depth', 0.3, { unit: 'm', gt: 0, max: 1e5 }), n('v1', 'Upstream velocity', 5, { unit: 'm/s', gt: 0, max: 1e6 })],
    compute({ y1, v1 }) {
      const f = v1 / Math.sqrt(G * y1);
      if (f <= 1) fail('Upstream flow must be supercritical (Froude number greater than 1) for a hydraulic jump');
      const y2 = y1 * (Math.sqrt(1 + 8 * f * f) - 1) / 2;
      const loss = (y2 - y1) ** 3 / (4 * y1 * y2);
      return [{ label: 'Upstream Froude number', value: f }, { label: 'Downstream sequent depth', value: y2, unit: 'm' }, { label: 'Depth ratio y₂/y₁', value: y2 / y1 }, { label: 'Specific energy loss', value: loss, unit: 'm' }];
    },
    formula: 'y₂/y₁ = ½(√(1+8Fr₁²)−1); ΔE = (y₂−y₁)³/(4y₁y₂)',
  },
  {
    id: 'pump-affinity-laws', name: 'Pump affinity laws and specific speed', type: 'calc', group: 'Fluid mechanics',
    desc: 'Scale pump flow, head and power to a new speed and calculate metric pump specific speed.',
    keywords: ['pump affinity laws', 'pump speed', 'pump scaling', 'specific speed', 'flow head power', 'gate mechanical'],
    inputs: [n('q', 'Reference flow', 20, { unit: 'm³/h', gt: 0, max: 1e8 }), n('h', 'Reference head', 30, { unit: 'm', gt: 0, max: 1e8 }), n('p', 'Reference shaft power', 3, { unit: 'kW', gt: 0, max: 1e8 }), n('n1', 'Reference speed', 1450, { unit: 'rpm', gt: 0, max: 1e8 }), n('n2', 'New speed', 1750, { unit: 'rpm', gt: 0, max: 1e8 })],
    compute({ q, h, p, n1, n2 }) {
      const ratio = n2 / n1;
      const qM3s = q / 3600;
      return [{ label: 'Scaled flow', value: q * ratio, unit: 'm³/h' }, { label: 'Scaled head', value: h * ratio ** 2, unit: 'm' }, { label: 'Scaled shaft power', value: p * ratio ** 3, unit: 'kW' }, { label: 'Metric specific speed N√Q/H¾', value: n1 * Math.sqrt(qM3s) / h ** 0.75 }];
    },
    formula: 'Q₂/Q₁=N₂/N₁; H₂/H₁=(N₂/N₁)²; P₂/P₁=(N₂/N₁)³; Ns=N√Q/H^(3/4)',
  },
  {
    id: 'hydraulic-press-force', name: 'Pascal hydraulic press', type: 'calc', group: 'Fluid mechanics',
    desc: 'Calculate ideal hydraulic-press output force, pressure and piston displacement ratio.',
    keywords: ['hydraulic press', 'Pascal law', 'hydraulic jack', 'piston force', 'area ratio', 'class 10', 'ncert'],
    inputs: [n('f1', 'Input force', 100, { unit: 'N', gt: 0, max: 1e12 }), n('d1', 'Small-piston diameter', 20, { unit: 'mm', gt: 0, max: 1e7 }), n('d2', 'Large-piston diameter', 200, { unit: 'mm', gt: 0, max: 1e7 }), n('x1', 'Input piston travel', 100, { unit: 'mm', min: 0, max: 1e9 })],
    compute({ f1, d1, d2, x1 }) {
      const ratio = (d2 / d1) ** 2;
      const pressure = f1 / (Math.PI * (d1 / 1000) ** 2 / 4);
      return [{ label: 'Ideal output force', value: f1 * ratio, unit: 'N' }, { label: 'Pressure in fluid', value: pressure / 1e6, unit: 'MPa' }, { label: 'Output piston travel', value: x1 / ratio, unit: 'mm' }, { label: 'Mechanical advantage', value: ratio }];
    },
    formula: 'P = F₁/A₁ = F₂/A₂; volume continuity: A₁x₁ = A₂x₂',
    note: 'Ideal result; friction and leakage reduce actual force.',
  },

  // Geotechnical and environmental
  {
    id: 'soil-phase-relations', name: 'Soil phase relationships', type: 'calc', group: 'Geotechnical engineering',
    desc: 'Calculate porosity, degree of saturation and bulk, dry, saturated and submerged unit weights from soil phase data.',
    keywords: ['soil phase relation', 'void ratio', 'porosity', 'degree of saturation', 'unit weight', 'water content', 'specific gravity soil', 'gate civil'],
    inputs: [n('Gs', 'Specific gravity of soil solids', 2.65, { gt: 0, max: 100 }), n('e', 'Void ratio e', 0.65, { gt: 0, max: 100 }), n('water', 'Water content w', 15, { unit: '%', min: 0, max: 1e5 })],
    compute({ Gs, e, water }) {
      const x = soilPhase({ Gs, e, water: water / 100 });
      return [{ label: 'Porosity n', value: x.porosity * 100, fmt: 'pct' }, { label: 'Degree of saturation', value: x.saturation * 100, fmt: 'pct' }, { label: 'Dry unit weight', value: x.dry, unit: 'kN/m³' }, { label: 'Bulk unit weight', value: x.bulk, unit: 'kN/m³' }, { label: 'Saturated unit weight', value: x.saturated, unit: 'kN/m³' }, { label: 'Submerged unit weight', value: x.submerged, unit: 'kN/m³' }];
    },
    formula: 'n=e/(1+e); S=wGs/e; γd=Gsγw/(1+e); γ=γd(1+w); γsat=(Gs+e)γw/(1+e)',
    note: 'Water content w is entered as a percentage; the computed saturation is a diagnostic and may exceed 100% for inconsistent inputs.',
  },
  {
    id: 'soil-darcy-seepage', name: 'Darcy soil seepage', type: 'calc', group: 'Geotechnical engineering',
    desc: 'Calculate Darcy discharge, hydraulic gradient and seepage velocity through a soil specimen.',
    keywords: ['Darcy law', 'soil permeability', 'seepage', 'hydraulic gradient', 'coefficient permeability', 'gate civil'],
    inputs: [n('k', 'Hydraulic conductivity', 1e-5, { unit: 'm/s', gt: 0, max: 1e6 }), n('dh', 'Head loss', 1, { unit: 'm', min: 0, max: 1e8 }), n('L', 'Seepage length', 10, { unit: 'm', gt: 0, max: 1e8 }), n('A', 'Flow area', 2, { unit: 'm²', gt: 0, max: 1e9 }), n('porosity', 'Effective porosity', 35, { unit: '%', gt: 0, max: 100 })],
    compute({ k, dh, L, A, porosity }) {
      const gradient = dh / L;
      const darcyVelocity = k * gradient;
      return [{ label: 'Hydraulic gradient', value: gradient }, { label: 'Darcy discharge', value: darcyVelocity * A, unit: 'm³/s' }, { label: 'Darcy (discharge) velocity', value: darcyVelocity, unit: 'm/s' }, { label: 'Average seepage velocity', value: darcyVelocity / (porosity / 100), unit: 'm/s' }];
    },
    formula: 'i=Δh/L; q=kiA; average seepage velocity = ki/nₑ',
  },
  {
    id: 'terzaghi-bearing-capacity', name: 'Terzaghi bearing capacity', type: 'calc', group: 'Geotechnical engineering',
    desc: 'Estimate ultimate and factor-of-safety allowable bearing pressure for strip, square or circular shallow footings.',
    keywords: ['Terzaghi bearing capacity', 'shallow foundation', 'ultimate bearing capacity', 'Nc Nq Nγ', 'soil footing', 'gate civil'],
    inputs: [s('shape', 'Footing shape', [['strip', 'Strip'], ['square', 'Square'], ['circle', 'Circular']], 'strip'), n('c', 'Cohesion c', 25, { unit: 'kPa', min: 0, max: 1e8 }), n('phi', 'Friction angle φ', 30, { unit: 'degrees', min: 0, max: 50, help: 'Terzaghi’s Nγ is tabulated up to 50°' }), n('gamma', 'Soil unit weight', 18, { unit: 'kN/m³', gt: 0, max: 1e6 }), n('depth', 'Foundation depth Df', 1, { unit: 'm', min: 0, max: 1e6 }), n('width', 'Footing width B / diameter', 2, { unit: 'm', gt: 0, max: 1e6 }), n('fs', 'Factor of safety', 3, { gt: 0, max: 1e5 })],
    compute({ shape, c, phi, gamma, depth, width, fs }) {
      const x = terzaghi({ shape, c, phi, gamma, depth, width, factor: fs });
      return [{ label: 'Ultimate gross bearing capacity', value: x.ultimate, unit: 'kPa' }, { label: 'Allowable gross bearing pressure', value: x.allowable, unit: 'kPa' }, { label: 'Bearing-capacity factor Nc', value: x.nc }, { label: 'Bearing-capacity factor Nq', value: x.nq }, { label: 'Bearing-capacity factor Nγ', value: x.ng }];
    },
    formula: 'qᵤ = sc·c·Nc + γ·Df·Nq + sγ·½γ·B·Nγ, with sc = 1, 1.3, 1.3 and sγ = 1, 0.8, 0.6 for strip, square and circular footings\nNq = e^((3π/2 − φ)tanφ) / (2cos²(45° + φ/2));  Nc = (Nq − 1)cotφ (5.7 at φ = 0);  Nγ from Terzaghi’s tabulated values at 5° steps, interpolated',
    note: 'Terzaghi approximation for general shear failure: level ground, vertical concentric load, water table below the footing. Nγ is Terzaghi’s tabulated value (19.7 at 30°), interpolated between the 5° steps. Educational estimate: design to IS 6403 and the soil report.',
  },
  {
    id: 'atterberg-consistency-indices', name: 'Atterberg consistency indices', type: 'calc', group: 'Geotechnical engineering',
    desc: 'Calculate plasticity, liquidity and consistency indices from liquid, plastic and natural water contents.',
    keywords: ['Atterberg limits', 'plasticity index', 'liquidity index', 'consistency index', 'liquid limit', 'plastic limit', 'gate civil'],
    inputs: [n('ll', 'Liquid limit LL', 50, { unit: '%', min: 0, max: 1000 }), n('pl', 'Plastic limit PL', 25, { unit: '%', min: 0, max: 1000 }), n('w', 'Natural water content', 35, { unit: '%', min: 0, max: 1000 })],
    compute({ ll, pl, w }) {
      if (ll <= pl) fail('Liquid limit must be greater than plastic limit');
      const pi = ll - pl;
      return [{ label: 'Plasticity index PI', value: pi, unit: '%' }, { label: 'Liquidity index LI', value: (w - pl) / pi }, { label: 'Consistency index Ic', value: (ll - w) / pi }, { label: 'Shrinkage-side indicator', value: w < pl ? 'Below plastic limit' : 'At or above plastic limit' }];
    },
    formula: 'PI=LL−PL; LI=(w−PL)/PI; Ic=(LL−w)/PI',
  },
  {
    id: 'population-water-demand-forecast', name: 'Population and water-demand forecast', type: 'calc', group: 'Environmental engineering',
    desc: 'Forecast population by arithmetic, geometric or incremental-increase method and estimate demand at a user-entered per-capita rate.',
    keywords: ['population forecast', 'arithmetic increase method', 'geometric increase', 'incremental increase', 'water demand', 'design population', 'gate civil'],
    inputs: [s('method', 'Forecast method', [['arithmetic', 'Arithmetic increase'], ['geometric', 'Geometric growth'], ['incremental', 'Incremental increase']], 'arithmetic'), n('p0', 'Current population', 100000, { unit: 'people', gt: 0, max: 1e12 }), i('years', 'Forecast horizon', 20, { unit: 'years', min: 1, max: 500 }), n('increase', 'Average annual arithmetic increase', 2000, { unit: 'people/year', min: 0, max: 1e10 }), n('rate', 'Annual geometric growth rate', 2, { unit: '%', min: 0, max: 1000 }), n('increment', 'Increment in annual increase per year', 100, { unit: 'people/year²', min: 0, max: 1e9 }), n('demand', 'Water demand', 135, { unit: 'L/person/day', min: 0, max: 1e6 })],
    compute({ method, p0, years, increase, rate, increment, demand }) {
      const pop = method === 'arithmetic' ? p0 + increase * years : method === 'geometric' ? p0 * (1 + rate / 100) ** years : p0 + increase * years + increment * years * (years + 1) / 2;
      return [{ label: 'Forecast population', value: Math.round(pop), fmt: 'int' }, { label: 'Average daily water demand', value: pop * demand / 1e6, unit: 'ML/day' }, { label: 'Average daily water demand', value: pop * demand / 86400, unit: 'L/s' }];
    },
    formula: 'Arithmetic: Pn=P₀+nI; geometric: Pn=P₀(1+r)^n; incremental: Pn=P₀+nI+n(n+1)ΔI/2',
    note: 'All growth rates and per-capita demand are user-supplied planning assumptions, not official forecasts.',
  },
  {
    id: 'bod-test-calculator', name: 'Biochemical oxygen demand', type: 'calc', group: 'Environmental engineering',
    desc: 'Calculate diluted BOD test result and ultimate BOD from incubation time and a user-entered first-order rate constant.',
    keywords: ['BOD', 'biochemical oxygen demand', 'BOD5', 'dilution factor', 'ultimate BOD', 'wastewater', 'gate civil'],
    inputs: [n('initial', 'Initial dissolved oxygen', 8, { unit: 'mg/L', min: 0, max: 1000 }), n('final', 'Dissolved oxygen after incubation', 3, { unit: 'mg/L', min: 0, max: 1000 }), n('dilution', 'Dilution factor', 10, { gt: 0, max: 1e9 }), n('days', 'Incubation time', 5, { unit: 'days', gt: 0, max: 1000 }), n('k', 'First-order deoxygenation constant k', 0.23, { unit: 'day⁻¹', gt: 0, max: 1e5 })],
    compute({ initial, final, dilution, days, k }) {
      if (final > initial) fail('Final dissolved oxygen cannot exceed initial dissolved oxygen in this test');
      const bod = (initial - final) * dilution;
      return [{ label: `BOD${days} (diluted sample)`, value: bod, unit: 'mg/L' }, { label: 'Estimated ultimate BOD L₀', value: bod / (1 - Math.exp(-k * days)), unit: 'mg/L' }];
    },
    formula: 'BODt = (DOinitial−DOfinal) × dilution factor; BODt = L₀(1−e^(−kt))',
    note: 'First-order ultimate BOD estimate; seed correction and blank correction are not included.',
  },
  {
    id: 'rational-runoff-method', name: 'Rational method runoff', type: 'calc', group: 'Environmental engineering',
    desc: 'Estimate peak storm runoff for a small catchment from runoff coefficient, rainfall intensity and area.',
    keywords: ['rational method', 'storm runoff', 'peak discharge', 'runoff coefficient', 'rainfall intensity', 'catchment', 'gate civil'],
    inputs: [n('C', 'Runoff coefficient C', 0.7, { min: 0, max: 1 }), n('I', 'Rainfall intensity', 50, { unit: 'mm/h', min: 0, max: 1e7 }), n('A', 'Catchment area', 10, { unit: 'ha', gt: 0, max: 1e9 })],
    compute({ C, I, A }) {
      const q = 0.00278 * C * I * A;
      return [{ label: 'Peak runoff discharge', value: q, unit: 'm³/s' }, { label: 'Peak runoff discharge', value: q * 1000, unit: 'L/s' }];
    },
    formula: 'Q(m³/s) = 0.00278 C I(mm/h) A(ha)',
    note: 'Rational method is a peak-flow estimate for relatively small catchments; rainfall intensity should match the design duration and return period selected by the user.',
  },

  // Transportation and surveying
  {
    id: 'horizontal-curve-elements', name: 'Horizontal circular curve elements', type: 'calc', group: 'Transportation engineering',
    desc: 'Calculate tangent length, curve length, long chord, external distance and mid-ordinate for a simple circular road curve.',
    keywords: ['horizontal curve', 'simple circular curve', 'tangent length', 'curve length', 'long chord', 'external distance', 'mid ordinate', 'gate civil'],
    inputs: [n('R', 'Curve radius', 250, { unit: 'm', gt: 0, max: 1e8 }), n('delta', 'Intersection / deflection angle Δ', 30, { unit: 'degrees', gt: 0, max: 179 })],
    compute({ R, delta }) {
      const x = horizontalCurve(R, delta);
      return [{ label: 'Tangent length T', value: x.tangent, unit: 'm' }, { label: 'Circular arc length L', value: x.length, unit: 'm' }, { label: 'Long chord', value: x.chord, unit: 'm' }, { label: 'External distance', value: x.external, unit: 'm' }, { label: 'Mid-ordinate', value: x.midOrdinate, unit: 'm' }];
    },
    formula: 'T=Rtan(Δ/2); L=πRΔ/180; long chord=2Rsin(Δ/2); E=R[sec(Δ/2)−1]; M=R[1−cos(Δ/2)]',
  },
  {
    id: 'road-superelevation-radius', name: 'Road superelevation and minimum radius', type: 'calc', group: 'Transportation engineering',
    desc: 'Calculate required superelevation or minimum horizontal-curve radius from speed and side-friction assumptions.',
    keywords: ['superelevation', 'minimum curve radius', 'road banking', 'side friction', 'e+f=v²/127R', 'IRC', 'gate civil'],
    inputs: [n('speed', 'Design speed', 80, { unit: 'km/h', gt: 0, max: 500 }), n('radius', 'Curve radius', 300, { unit: 'm', gt: 0, max: 1e8 }), n('friction', 'Side-friction factor f', 0.15, { min: 0, max: 1 }), n('emax', 'Maximum permitted superelevation', 7, { unit: '%', gt: 0, max: 20 })],
    compute({ speed, radius, friction, emax }) {
      const e = speed ** 2 / (127 * radius) - friction;
      const rmin = speed ** 2 / (127 * (emax / 100 + friction));
      return [{ label: 'Required superelevation', value: e * 100, unit: '%' }, { label: 'Minimum radius at emax and f', value: rmin, unit: 'm' }, { label: 'Within maximum e', value: e <= emax / 100 ? 'Yes' : 'No' }];
    },
    formula: 'e + f = V²/(127R), V in km/h and R in metres; Rmin=V²/[127(emax+f)]',
    note: 'Uses the standard highway-design relation; actual allowable e and f depend on the governing road standard.',
  },
  {
    id: 'sight-distance-calculator', name: 'Stopping and overtaking sight distance', type: 'calc', group: 'Transportation engineering',
    desc: 'Stopping sight distance on level, up or down grades and IRC-style overtaking sight distance from explicit assumptions.',
    keywords: ['stopping sight distance', 'SSD', 'overtaking sight distance', 'OSD', 'reaction time', 'braking distance', 'IRC', 'gate civil'],
    inputs: [n('speed', 'Design speed', 80, { unit: 'km/h', gt: 0, max: 300 }), n('reaction', 'Perception–reaction time for stopping', 2.5, { unit: 's', gt: 0, max: 30 }), n('friction', 'Longitudinal friction factor', 0.35, { gt: 0, max: 1 }), n('grade', 'Longitudinal grade (negative = downhill)', 0, { unit: '%', min: -30, max: 30 }), n('accel', 'Overtaking acceleration assumption', 0.7, { unit: 'm/s²', gt: 0, max: 20 }), n('overtakeReaction', 'Reaction time for overtaking', 2, { unit: 's', gt: 0, max: 30, help: 'IRC uses 2 s' }), n('slower', 'Overtaken vehicle slower than the design speed by', 16, { unit: 'km/h', min: 0, max: 300, help: 'IRC assumes 16 km/h' })],
    compute({ speed, reaction, friction, grade, accel, overtakeReaction, slower }) {
      const braking = friction + grade / 100;
      if (braking <= 0) fail('On this downgrade the friction cannot stop the vehicle: it must be more than the downgrade');
      if (slower >= speed) fail('The overtaken vehicle must still be moving: the speed difference must be less than the design speed');
      const vb = (speed - slower) / 3.6;
      const spacing = 0.7 * vb + 6;
      const time = Math.sqrt(4 * spacing / accel);
      const d1 = vb * overtakeReaction;
      const d2 = vb * time + 2 * spacing;
      const d3 = speed / 3.6 * time;
      const ssd = 0.278 * speed * reaction + speed ** 2 / (254 * braking);
      return [{ label: 'Stopping sight distance', value: ssd, unit: 'm', hint: grade ? `On a ${Math.abs(grade)}% ${grade > 0 ? 'upgrade' : 'downgrade'}` : 'On a level road' }, { label: 'Overtaking sight distance', value: d1 + d2 + d3, unit: 'm', hint: 'd₁ + d₂ + d₃, for a level road' }, { label: 'Overtaking manoeuvre time', value: time, unit: 's' }, { label: 'Reaction distance d₁', value: d1, unit: 'm' }, { label: 'Distance covered while overtaking d₂', value: d2, unit: 'm' }, { label: 'Distance of the oncoming vehicle d₃', value: d3, unit: 'm' }, { label: 'Spacing between the vehicles s', value: spacing, unit: 'm' }];
    },
    formula: 'SSD = 0.278Vt + V²/[254(f ± G/100)] (V in km/h; + upgrade, − downgrade)\nOSD = d₁ + d₂ + d₃ (IRC): d₁ = v_b·t, d₂ = v_b·T + 2s, d₃ = v·T, with v_b = v − 16 km/h, s = 0.7v_b + 6 m, T = √(4s/a) (speeds in m/s)',
    note: 'OSD follows the IRC:66 method (2 s reaction, overtaken vehicle 16 km/h slower than the design speed) for a level road; the acceleration is an assumption. Educational estimate: use the IRC design tables for real road design.',
  },
  {
    id: 'vertical-curve-design', name: 'Vertical curve basic design', type: 'calc', group: 'Transportation engineering',
    desc: 'Calculate algebraic grade difference, K value and mid-ordinate for a parabolic summit or valley curve.',
    keywords: ['vertical curve', 'summit curve', 'valley curve', 'parabolic curve', 'K value', 'mid ordinate', 'road design', 'gate civil'],
    inputs: [n('g1', 'Initial grade', 2, { unit: '%', max: 100 }), n('g2', 'Final grade', -1, { unit: '%', max: 100 }), n('L', 'Curve length', 100, { unit: 'm', gt: 0, max: 1e8 }), n('rl', 'Level at curve start', 100, { unit: 'm', max: 1e9 })],
    compute({ g1, g2, L, rl }) {
      const A = Math.abs(g2 - g1);
      return [{ label: 'Algebraic grade difference A', value: A, unit: '%' }, { label: 'K value L/A', value: A ? L / A : 0, unit: 'm/%' }, { label: 'Mid-ordinate offset', value: A * L / 800, unit: 'm' }, { label: 'Curve level at midpoint', value: rl + (3 * g1 + g2) * L / 800, unit: 'm' }];
    },
    formula: 'K=L/A; mid-ordinate offset=AL/800; parabolic grade changes linearly along the curve',
  },
  {
    id: 'bowditch-traverse-adjustment', name: 'Bowditch traverse adjustment', type: 'calc', group: 'Surveying',
    desc: 'Compute traverse closing error and Bowditch latitude/departure corrections from a list of signed leg components.',
    keywords: ['Bowditch rule', 'compass rule', 'traverse adjustment', 'latitude departure', 'closing error', 'surveying', 'gate civil'],
    inputs: [{ id: 'legs', label: 'Traverse legs: latitude_m, departure_m (positive north/east), one per line', type: 'textarea', value: '100, 0\n0, 100\n-99, 0\n0, -99', maxLength: 5000 }],
    compute({ legs }) {
      const x = bowditchTraverse(legs);
      return { rows: [{ label: 'Latitude misclosure', value: x.lat, unit: 'm' }, { label: 'Departure misclosure', value: x.dep, unit: 'm' }, { label: 'Linear closing error', value: x.error, unit: 'm' }, { label: 'Total traverse length', value: x.length, unit: 'm' }, { label: 'Relative precision', value: x.error ? `1:${round(x.length / x.error, 0)}` : 'Perfect closure' }], table: { head: ['Leg', 'Latitude', 'Departure', 'Length', 'Lat correction', 'Dep correction', 'Adjusted latitude', 'Adjusted departure'], rows: x.rows.map((r) => r.map((v) => round(v, 5))) } };
    },
    formula: 'Bowditch corrections: CLatᵢ=−ΣLat·Lᵢ/ΣL; CDepᵢ=−ΣDep·Lᵢ/ΣL',
  },
  {
    id: 'tacheometry-stadia-distance', name: 'Tacheometry stadia distance', type: 'calc', group: 'Surveying',
    desc: 'Calculate horizontal distance from stadia intercept, multiplying constant and additive constant.',
    keywords: ['tacheometry', 'stadia distance', 'stadia intercept', 'tachometric surveying', 'D=kS+C', 'gate civil'],
    inputs: [n('s', 'Stadia intercept S', 1.25, { unit: 'm', gt: 0, max: 1e6 }), n('k', 'Multiplying constant k', 100, { gt: 0, max: 1e6 }), n('c', 'Additive constant C', 0.3, { unit: 'm', min: 0, max: 1e6 }), n('v', 'Vertical angle from horizontal', 0, { unit: 'degrees', max: 89.9 })],
    compute({ s: intercept, k, c, v }) {
      const horizontal = k * intercept * Math.cos(v / DEG) ** 2 + c * Math.cos(v / DEG);
      return [{ label: 'Horizontal distance', value: horizontal, unit: 'm' }, { label: 'Inclined line of sight distance', value: k * intercept * Math.cos(v / DEG) + c, unit: 'm' }];
    },
    formula: 'Horizontal distance for inclined sight: D = kS cos²θ + C cosθ; horizontal sight reduces to D=kS+C',
  },
  {
    id: 'compass-bearing-converter', name: 'Compass bearing and azimuth converter', type: 'calc', group: 'Surveying',
    desc: 'Convert whole-circle bearing to quadrant bearing and calculate back bearing and included angle.',
    keywords: ['whole circle bearing', 'quadrantal bearing', 'reduced bearing', 'azimuth', 'fore bearing', 'back bearing', 'included angle', 'surveying'],
    inputs: [n('bearing', 'Whole-circle bearing', 135, { unit: 'degrees', min: 0, max: 360 }), n('second', 'Second bearing for included angle', 225, { unit: 'degrees', min: 0, max: 360 })],
    compute({ bearing, second }) {
      const b = bearing % 360;
      const quadrant = b < 90 ? `N ${round(b, 5)}° E` : b < 180 ? `S ${round(180 - b, 5)}° E` : b < 270 ? `S ${round(b - 180, 5)}° W` : `N ${round(360 - b, 5)}° W`;
      const diff = Math.abs((second % 360) - b);
      return [{ label: 'Quadrant bearing', value: quadrant }, { label: 'Back bearing', value: (b + 180) % 360, unit: '°' }, { label: 'Smaller included angle', value: Math.min(diff, 360 - diff), unit: '°' }];
    },
    formula: 'Back bearing = fore bearing ±180° (mod 360°); quadrant bearing is the acute angle from N or S toward E or W',
  },

  // Manufacturing and design
  {
    id: 'machining-mrr-time', name: 'Machining material removal rate and time', type: 'calc', group: 'Manufacturing',
    desc: 'Estimate spindle speed, material removal rate and machining time for turning, drilling or milling.',
    keywords: ['material removal rate', 'MRR', 'machining time', 'turning', 'drilling', 'milling', 'cutting speed', 'feed rate', 'gate mechanical'],
    inputs: [s('op', 'Operation', [['turn', 'Turning'], ['drill', 'Drilling'], ['mill', 'Milling']], 'turn'), n('v', 'Cutting speed', 100, { unit: 'm/min', gt: 0, max: 1e7 }), n('d', 'Work / cutter diameter', 50, { unit: 'mm', gt: 0, max: 1e7 }), n('length', 'Machining length', 100, { unit: 'mm', gt: 0, max: 1e8 }), n('feed', 'Feed per revolution or tooth', 0.2, { unit: 'mm/rev or mm/tooth', gt: 0, max: 1e6 }), n('depth', 'Depth of cut (turn) / drilled depth', 2, { unit: 'mm', gt: 0, max: 1e6 }), n('width', 'Milling width', 20, { unit: 'mm', gt: 0, max: 1e6 }), i('teeth', 'Milling cutter teeth', 4, { min: 1, max: 1000 }), n('approach', 'Approach / over-travel', 5, { unit: 'mm', min: 0, max: 1e7 })],
    compute({ op, v, d, length, feed, depth, width, teeth, approach }) {
      const rpm = 1000 * v / (Math.PI * d);
      let feedRate; let mrr;
      if (op === 'turn') { feedRate = feed * rpm; mrr = Math.PI * d * depth * feedRate; }
      else if (op === 'drill') { feedRate = feed * rpm; mrr = Math.PI * d ** 2 / 4 * feedRate; }
      else { feedRate = feed * teeth * rpm; mrr = depth * width * feedRate; }
      return [{ label: 'Spindle speed', value: rpm, unit: 'rpm' }, { label: 'Table / tool feed rate', value: feedRate, unit: 'mm/min' }, { label: 'Material removal rate', value: mrr / 1000, unit: 'cm³/min' }, { label: 'Ideal cutting time', value: (length + approach) / feedRate, unit: 'min' }];
    },
    formula: 'N=1000V/(πD); turning MRR=πD·ap·fN; drilling MRR=πD²fN/4; milling MRR=ap·ae·fz·z·N',
    note: 'Ideal single-pass geometry; tool changes, acceleration and setup time are excluded.',
  },
  {
    id: 'taylor-tool-life', name: 'Taylor tool-life equation', type: 'calc', group: 'Manufacturing',
    desc: 'Estimate cutting tool life at a cutting speed using Taylor’s empirical tool-life equation.',
    keywords: ['Taylor tool life', 'cutting speed tool life', 'V T^n = C', 'machining', 'tool wear', 'gate mechanical'],
    inputs: [n('V', 'Cutting speed', 100, { unit: 'm/min', gt: 0, max: 1e8 }), n('C', 'Taylor constant C', 300, { unit: 'm/min', gt: 0, max: 1e9 }), n('exponent', 'Taylor exponent n', 0.25, { gt: 0, max: 10 })],
    compute({ V, C, exponent }) {
      const life = (C / V) ** (1 / exponent);
      return [{ label: 'Estimated tool life', value: life, unit: 'min' }, { label: 'Estimated tool life', value: life / 60, unit: 'h' }];
    },
    formula: 'VTⁿ=C; T=(C/V)^(1/n)',
    note: 'C and n are empirical values for the selected tool-workpiece pair and cutting conditions; supply values from a validated source.',
  },
  {
    id: 'bearing-l10-life', name: 'Rolling bearing L10 life', type: 'calc', group: 'Machine design',
    desc: 'Calculate basic rating life in million revolutions and operating hours for a ball or roller bearing.',
    keywords: ['bearing life', 'L10 life', 'bearing rating life', 'dynamic load rating', 'ball bearing', 'roller bearing', 'ISO 281', 'gate mechanical'],
    inputs: [s('kind', 'Bearing type', [['ball', 'Ball bearing'], ['roller', 'Roller bearing']], 'ball'), n('C', 'Basic dynamic load rating C', 20, { unit: 'kN', gt: 0, max: 1e9 }), n('P', 'Equivalent dynamic bearing load P', 5, { unit: 'kN', gt: 0, max: 1e9 }), n('rpm', 'Operating speed', 1500, { unit: 'rpm', gt: 0, max: 1e9 })],
    compute({ kind, C, P, rpm }) {
      if (C < P) fail('Dynamic load rating C should be at least the equivalent load P');
      const L10 = (C / P) ** (kind === 'ball' ? 3 : 10 / 3);
      return [{ label: 'Basic rating life L10', value: L10, unit: 'million revolutions' }, { label: 'Basic rating life L10h', value: L10 * 1e6 / (60 * rpm), unit: 'hours' }];
    },
    formula: 'L₁₀=(C/P)^p million revolutions; p=3 for ball and 10/3 for roller bearings',
    note: 'Basic 90% reliability rating life; lubrication, contamination, misalignment and reliability corrections are not included.',
  },
  {
    id: 'weld-joint-strength', name: 'Basic weld-joint strength', type: 'calc', group: 'Machine design',
    desc: 'Estimate tensile capacity of a straight fillet or butt weld from weld dimensions and user-entered allowable stress.',
    keywords: ['weld strength', 'fillet weld', 'butt weld', 'effective throat', 'weld load capacity', 'welding design', 'gate mechanical'],
    inputs: [s('type', 'Weld type', [['fillet', 'Fillet weld'], ['butt', 'Butt weld']], 'fillet'), n('size', 'Fillet leg size / butt thickness', 6, { unit: 'mm', gt: 0, max: 1e6 }), n('length', 'Effective weld length per line', 100, { unit: 'mm', gt: 0, max: 1e8 }), i('lines', 'Number of identical weld lines', 2, { min: 1, max: 1000 }), n('allow', 'User-supplied allowable stress', 80, { unit: 'MPa', gt: 0, max: 1e8 })],
    compute({ type, size, length, lines, allow }) {
      const throat = type === 'fillet' ? size * Math.SQRT1_2 : size;
      const area = throat * length * lines;
      return [{ label: 'Effective throat thickness', value: throat, unit: 'mm' }, { label: 'Effective weld area', value: area, unit: 'mm²' }, { label: 'Estimated tensile capacity', value: area * allow / 1000, unit: 'kN' }];
    },
    formula: 'Fillet effective throat ≈ 0.707s; basic capacity = effective area × user-entered allowable stress',
    note: 'Preliminary static estimate only. Applicable weld-code factors, fatigue, eccentricity, defects, base-metal strength and load direction must be checked by a qualified designer.',
  },
  {
    id: 'hole-shaft-fit-calculator', name: 'Hole and shaft fit calculator', type: 'calc', group: 'Machine design',
    desc: 'Calculate maximum and minimum clearance or interference from basic size and user-entered hole/shaft deviations.',
    keywords: ['hole shaft fit', 'clearance fit', 'interference fit', 'limits and fits', 'tolerance', 'ISO fits', 'H7 g6', 'gate mechanical'],
    inputs: [n('size', 'Basic size', 50, { unit: 'mm', gt: 0, max: 1e7 }), n('holeLow', 'Hole lower deviation', 0, { unit: 'µm', max: 1e7 }), n('holeHigh', 'Hole upper deviation', 25, { unit: 'µm', max: 1e7 }), n('shaftLow', 'Shaft lower deviation', -25, { unit: 'µm', max: 1e7 }), n('shaftHigh', 'Shaft upper deviation', -9, { unit: 'µm', max: 1e7 })],
    compute({ size, holeLow, holeHigh, shaftLow, shaftHigh }) {
      if (holeHigh < holeLow || shaftHigh < shaftLow) fail('For each part, upper deviation must be at least the lower deviation');
      const minClear = (holeLow - shaftHigh) / 1000;
      const maxClear = (holeHigh - shaftLow) / 1000;
      const kind = minClear >= 0 ? 'Clearance fit' : maxClear <= 0 ? 'Interference fit' : 'Transition fit';
      return [{ label: 'Minimum clearance (negative = interference)', value: minClear, unit: 'mm' }, { label: 'Maximum clearance (negative = interference)', value: maxClear, unit: 'mm' }, { label: 'Fit classification', value: kind }, { label: 'Hole limits', value: `${(size + holeLow / 1000).toFixed(4)}–${(size + holeHigh / 1000).toFixed(4)} mm` }, { label: 'Shaft limits', value: `${(size + shaftLow / 1000).toFixed(4)}–${(size + shaftHigh / 1000).toFixed(4)} mm` }];
    },
    formula: 'Minimum clearance = hole minimum − shaft maximum; maximum clearance = hole maximum − shaft minimum',
    note: 'Enter deviations explicitly; no fit-class tables are embedded.',
  },
  {
    id: 'machining-cycle-cost', name: 'Machining cycle cost', type: 'calc', group: 'Manufacturing',
    desc: 'Estimate per-part machining and total cost from cycle time and user-entered machine and material rates.',
    keywords: ['machining cost', 'cycle time cost', 'machine hourly rate', 'manufacturing cost', 'unit cost', 'shop rate'],
    inputs: [n('time', 'Cycle time per part', 4, { unit: 'min', gt: 0, max: 1e7 }), n('rate', 'Machine rate', 800, { unit: '₹/h', min: 0, max: 1e12 }), n('material', 'Material cost per part', 100, { unit: '₹', min: 0, max: 1e12 }), n('setup', 'Setup cost per batch', 500, { unit: '₹', min: 0, max: 1e12 }), i('qty', 'Batch quantity', 100, { min: 1, max: 1e9 })],
    compute({ time, rate, material, setup, qty }) {
      const machine = time * rate / 60;
      return [{ label: 'Machine cost per part', value: machine, fmt: 'money' }, { label: 'Estimated total cost per part', value: machine + material + setup / qty, fmt: 'money' }, { label: 'Estimated batch cost', value: qty * (machine + material) + setup, fmt: 'money' }];
    },
    formula: 'Machine cost/part = cycle time × machine rate / 60; total = machine + material + setup/batch size',
    note: 'All prices and machine rates are user inputs; excludes overheads, scrap, tooling and taxes unless included in those inputs.',
  },
];
