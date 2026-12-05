import { fail, parseList } from '../core/kit.js';
import { solver, gravityInput, humanDuration, C, H, E_CHARGE, G, G0, N_A, R, K_B } from '../lib/physics-core.js';
import { BODIES, bodyById } from '../lib/science-planets.js';
import { EPS0, MU0, K_E, M_E, M_P, M_N, M_ALPHA, U_KG, U_MEV, M_H_U, M_N_U, R_INF, A0, RY_EV, ALPHA_FS, SIGMA_SB, WIEN_B, HC_EV_NM, I_REF, PARTICLES } from '../lib/physics-codata.js';
import { QUANTITIES, formatDims, checkFormula } from '../lib/physics-dimensions.js';
import { errorAnalysis, propagate, collide, iceWater, nodeBranches, resultant } from '../lib/physics-measure.js';
import { DEVICES, CONVENTIONS, solveOptic, imageFacts } from '../lib/physics-more-optics.js';

const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;
const pos = (id, label, unit, value, extra = {}) => ({ id, label, type: 'number', unit, value, gt: 0, ...extra });
const num = (id, label, unit, value, extra = {}) => ({ id, label, type: 'number', unit, value, ...extra });
const bodyOptions = (filter = () => true) => BODIES.filter(filter).map((b) => [b.id, b.name]);
const sel = (id, label, options, value = options[0][0], extra = {}) => ({ id, label, type: 'select', value, options, ...extra });
const int = (id, label, value, extra = {}) => ({ id, label, type: 'int', value, ...extra });
const opt = (id, label, unit, value, extra = {}) => num(id, label, unit, value, { optional: true, ...extra });
const sig = (x, p = 6) => String(+x.toPrecision(p));
const kw = (cls, ...words) => [...words, `class ${cls}`, `class ${cls} physics`, 'ncert', 'cbse', 'jee', 'neet'];

export default [
  // ---------- Motion ----------
  solver({
    id: 'speed-distance-time', name: 'Speed, distance and time calculator', group: 'Kinematics',
    desc: 'Solve speed = distance ÷ time for any one of speed, distance or travel time.',
    keywords: ['speed', 'distance', 'time', 'sdt', 'km/h', 'travel time', 'average speed', 'gati', 'doori', 'samay'],
    vars: [pos('v', 'Speed', 'km/h', 60), pos('d', 'Distance', 'km', 150), pos('t', 'Time', 'h', 2.5)],
    solve: { v: ({ d, t }) => d / t, d: ({ v, t }) => v * t, t: ({ d, v }) => d / v },
    extra: ({ v, t }) => [
      { label: 'Speed', value: v / 3.6, unit: 'm/s' },
      { label: 'Speed', value: v / 1.609344, unit: 'mph' },
      { label: 'Time', value: humanDuration(t * 3600) },
    ],
    formula: 'v = d / t,  d = v × t,  t = d / v\n1 km/h = 1/3.6 m/s; 1 mile = 1.609344 km',
  }),
  {
    id: 'average-velocity', name: 'Average velocity calculator', type: 'calc', group: 'Kinematics',
    desc: 'Average velocity from initial and final positions and times (displacement ÷ elapsed time).',
    keywords: ['velocity', 'average velocity', 'displacement', 'vector', 'veg'],
    inputs: [
      num('x1', 'Initial position', 'm', 0), num('x2', 'Final position', 'm', 120),
      num('t1', 'Initial time', 's', 0), num('t2', 'Final time', 's', 15),
    ],
    compute({ x1, x2, t1, t2 }) {
      if (t2 <= t1) fail('Final time must be after initial time');
      const v = (x2 - x1) / (t2 - t1);
      return [
        { label: 'Average velocity', value: v, unit: 'm/s' },
        { label: 'Displacement', value: x2 - x1, unit: 'm' },
        { label: 'Elapsed time', value: t2 - t1, unit: 's' },
        { label: 'Velocity', value: v * 3.6, unit: 'km/h' },
      ];
    },
    formula: 'v̄ = Δx / Δt = (x₂ − x₁) / (t₂ − t₁)',
    note: 'Velocity is signed: a negative value means motion in the negative direction.',
  },
  solver({
    id: 'acceleration-calculator', name: 'Acceleration calculator', group: 'Kinematics',
    desc: 'Solve a = (v − u) / t for acceleration, initial velocity, final velocity or time.',
    keywords: ['acceleration', 'deceleration', 'retardation', 'm/s2', 'g-force', 'tvaran'],
    vars: [num('a', 'Acceleration', 'm/s²', 2), num('u', 'Initial velocity', 'm/s', 0), num('v', 'Final velocity', 'm/s', 20), pos('t', 'Time', 's', 10)],
    solve: { a: ({ u, v, t }) => (v - u) / t, u: ({ v, a, t }) => v - a * t, v: ({ u, a, t }) => u + a * t, t: ({ u, v, a }) => (v - u) / a },
    extra: ({ a }) => [{ label: 'In g', value: a / G0, unit: 'g' }],
    formula: 'a = (v − u) / t   (1 g = 9.80665 m/s²)',
  }),
  {
    id: 'suvat-calculator', name: 'SUVAT equations solver', type: 'calc', group: 'Kinematics',
    desc: 'Enter any three of s, u, v, a, t for uniform acceleration and get the other two.',
    keywords: ['suvat', 'equations of motion', 'kinematics', 'uniform acceleration', 'v = u + at', 's = ut + 1/2at2', 'gati ke samikaran'],
    inputs: [
      num('s', 'Displacement s', 'm', '', { optional: true }),
      num('u', 'Initial velocity u', 'm/s', 5, { optional: true }),
      num('v', 'Final velocity v', 'm/s', '', { optional: true }),
      num('a', 'Acceleration a', 'm/s²', 2, { optional: true }),
      num('t', 'Time t', 's', 10, { optional: true, min: 0 }),
    ],
    compute(k) {
      const keys = ['s', 'u', 'v', 'a', 't'];
      const given = keys.filter((x) => k[x] != null);
      if (given.length !== 3) fail('Enter exactly three of s, u, v, a and t (leave two blank)');
      const x = { ...k };
      const ok = (n) => Number.isFinite(n);
      const rules = [
        ['v', 'uat', () => x.u + x.a * x.t], ['u', 'vat', () => x.v - x.a * x.t],
        ['a', 'uvt', () => (x.v - x.u) / x.t], ['t', 'uva', () => (x.v - x.u) / x.a],
        ['s', 'uvt', () => ((x.u + x.v) / 2) * x.t], ['s', 'uat', () => x.u * x.t + 0.5 * x.a * x.t ** 2],
        ['s', 'vat', () => x.v * x.t - 0.5 * x.a * x.t ** 2], ['s', 'uva', () => (x.v ** 2 - x.u ** 2) / (2 * x.a)],
        ['v', 'uas', () => Math.sqrt(x.u ** 2 + 2 * x.a * x.s)], ['u', 'vas', () => Math.sqrt(x.v ** 2 - 2 * x.a * x.s)],
        ['t', 'suv', () => (2 * x.s) / (x.u + x.v)], ['a', 'sut', () => (2 * (x.s - x.u * x.t)) / x.t ** 2],
        ['a', 'svt', () => (2 * (x.v * x.t - x.s)) / x.t ** 2], ['u', 'svt', () => (2 * x.s) / x.t - x.v],
        ['v', 'sut', () => (2 * x.s) / x.t - x.u], ['a', 'suv', () => (x.v ** 2 - x.u ** 2) / (2 * x.s)],
        ['t', 'sua', () => (x.a ? (Math.sqrt(x.u ** 2 + 2 * x.a * x.s) - x.u) / x.a : x.s / x.u)],
      ];
      for (let pass = 0; pass < 3; pass++) {
        for (const [out, needs, f] of rules) {
          if (x[out] == null && [...needs].every((n) => x[n] != null)) {
            const r = f();
            if (ok(r)) x[out] = r;
          }
        }
      }
      if (keys.some((n) => x[n] == null)) fail('These values have no real solution (check signs, or a zero divisor)');
      if (x.t < 0) fail('These values give a negative time — check the signs of u, v and a');
      const label = { s: 'Displacement s', u: 'Initial velocity u', v: 'Final velocity v', a: 'Acceleration a', t: 'Time t' };
      const unit = { s: 'm', u: 'm/s', v: 'm/s', a: 'm/s²', t: 's' };
      const missing = keys.filter((n) => k[n] == null);
      return {
        rows: [...missing, ...given].map((n) => ({ label: label[n], value: x[n], unit: unit[n] })),
        note: 'Square-root cases take the positive root; reverse the sign if the body moves the other way.',
      };
    },
    formula: 'v = u + at\ns = ut + ½at²\ns = vt − ½at²\nv² = u² + 2as\ns = ½(u + v)t',
  },
  {
    id: 'free-fall', name: 'Free fall calculator', type: 'calc', group: 'Kinematics',
    desc: 'Fall time, impact speed and drop height for an object falling from rest, ignoring air resistance.',
    keywords: ['free fall', 'drop', 'falling object', 'gravity', 'impact velocity', 'fall time', 'mukt patan'],
    inputs: [
      { id: 'known', label: 'I know the', type: 'select', value: 'h', options: [['h', 'Height (m)'], ['t', 'Fall time (s)'], ['v', 'Impact speed (m/s)']] },
      { id: 'x', label: 'Value', type: 'number', value: 20, gt: 0 },
      gravityInput,
    ],
    compute({ known, x, g }) {
      const h = known === 'h' ? x : known === 't' ? 0.5 * g * x * x : (x * x) / (2 * g);
      const t = Math.sqrt((2 * h) / g);
      const v = g * t;
      return [
        { label: 'Fall time', value: t, unit: 's' },
        { label: 'Impact speed', value: v, unit: 'm/s' },
        { label: 'Impact speed', value: v * 3.6, unit: 'km/h' },
        { label: 'Height', value: h, unit: 'm' },
      ];
    },
    formula: 'h = ½gt²,  v = gt = √(2gh)',
    note: 'No air resistance; real objects reach a terminal velocity.',
  },
  {
    id: 'projectile-motion', name: 'Projectile motion calculator', type: 'calc', group: 'Kinematics',
    desc: 'Range, flight time, maximum height and trajectory points of a projectile launched at an angle.',
    keywords: ['projectile', 'trajectory', 'range', 'max height', 'launch angle', 'time of flight', 'prakshepya'],
    inputs: [
      pos('v0', 'Launch speed', 'm/s', 20),
      num('angle', 'Launch angle', '°', 45, { min: 0, max: 90 }),
      num('h0', 'Launch height', 'm', 0, { min: 0 }),
      gravityInput,
    ],
    compute({ v0, angle, h0, g }) {
      const vx = v0 * Math.cos(rad(angle));
      const vy = v0 * Math.sin(rad(angle));
      const T = (vy + Math.sqrt(vy * vy + 2 * g * h0)) / g;
      const hmax = h0 + (vy * vy) / (2 * g);
      const rows = [];
      for (let i = 0; i <= 10; i++) {
        const t = (T * i) / 10;
        rows.push([+t.toPrecision(6), +(vx * t).toPrecision(6), +Math.max(0, h0 + vy * t - 0.5 * g * t * t).toPrecision(6)]);
      }
      return {
        rows: [
          { label: 'Horizontal range', value: vx * T, unit: 'm' },
          { label: 'Time of flight', value: T, unit: 's' },
          { label: 'Maximum height', value: hmax, unit: 'm' },
          { label: 'Time to peak', value: vy / g, unit: 's' },
          { label: 'Impact speed', value: Math.hypot(vx, vy - g * T), unit: 'm/s' },
        ],
        table: { head: ['Time (s)', 'x (m)', 'y (m)'], rows, caption: 'Trajectory' },
      };
    },
    formula: 'vx = v₀cosθ, vy = v₀sinθ\nT = (vy + √(vy² + 2gh₀)) / g\nRange = vx·T,  Hmax = h₀ + vy²/(2g)',
    note: 'Ignores air resistance. On level ground the maximum range is at 45°.',
  },
  solver({
    id: 'momentum-calculator', name: 'Momentum calculator', group: 'Dynamics',
    desc: 'Linear momentum p = m × v; solve for momentum, mass or velocity.',
    keywords: ['momentum', 'p = mv', 'linear momentum', 'sanveg', 'kg m/s'],
    vars: [num('p', 'Momentum', 'kg·m/s', 30), pos('m', 'Mass', 'kg', 1.5), num('v', 'Velocity', 'm/s', 20)],
    solve: { p: ({ m, v }) => m * v, m: ({ p, v }) => p / v, v: ({ p, m }) => p / m },
    formula: 'p = m·v',
  }),
  solver({
    id: 'impulse-calculator', name: 'Impulse calculator', group: 'Dynamics',
    desc: 'Impulse J = F × Δt equals the change in momentum; solve for impulse, force or contact time.',
    keywords: ['impulse', 'force time', 'change in momentum', 'aavegh', 'n s'],
    vars: [num('j', 'Impulse', 'N·s', 50), num('f', 'Force', 'N', 500), pos('t', 'Contact time', 's', 0.1)],
    solve: { j: ({ f, t }) => f * t, f: ({ j, t }) => j / t, t: ({ j, f }) => j / f },
    formula: 'J = F·Δt = Δp = m(v − u)',
  }),
  solver({
    id: 'force-mass-acceleration', name: 'Force calculator (F = ma)', group: 'Dynamics',
    desc: 'Newton’s second law F = m × a; solve for force, mass or acceleration.',
    keywords: ['force', 'f=ma', 'newton second law', 'newtons', 'bal', 'mass acceleration'],
    vars: [num('f', 'Force', 'N', 1500), pos('m', 'Mass', 'kg', 1000), num('a', 'Acceleration', 'm/s²', 1.5)],
    solve: { f: ({ m, a }) => m * a, m: ({ f, a }) => f / a, a: ({ f, m }) => f / m },
    extra: ({ f }) => [{ label: 'Force', value: f / G0, unit: 'kgf' }],
    formula: 'F = m·a   (1 kgf = 9.80665 N)',
  }),
  
  solver({
    id: 'friction-force', name: 'Friction calculator', group: 'Dynamics',
    desc: 'Friction force F = μ × N; solve for friction, coefficient of friction or normal force.',
    keywords: ['friction', 'coefficient of friction', 'mu', 'normal force', 'gharshan', 'static', 'kinetic'],
    vars: [{ ...pos('f', 'Friction force', 'N', 196.133), min: 0, gt: undefined }, { ...pos('mu', 'Coefficient μ', '', 0.4), min: 0, gt: undefined }, pos('n', 'Normal force', 'N', 490.3325)],
    solve: { f: ({ mu, n }) => mu * n, mu: ({ f, n }) => f / n, n: ({ f, mu }) => f / mu },
    formula: 'F = μ·N  (on level ground N = m·g)',
    note: 'Typical μ: rubber on dry concrete ≈ 0.7–1, wood on wood ≈ 0.25–0.5, steel on steel ≈ 0.5–0.8, ice ≈ 0.03.',
  }),
  {
    id: 'inclined-plane', name: 'Inclined plane calculator', type: 'calc', group: 'Dynamics',
    desc: 'Forces and acceleration of a block on a slope with friction: normal force, parallel component and net force.',
    keywords: ['inclined plane', 'slope', 'ramp', 'incline', 'block on slope', 'friction', 'naat samtal'],
    inputs: [
      pos('m', 'Mass', 'kg', 10),
      num('angle', 'Slope angle', '°', 30, { min: 0, max: 90 }),
      num('mu', 'Coefficient of friction μ', '', 0.2, { min: 0, max: 10 }),
      gravityInput,
    ],
    compute({ m, angle, mu, g }) {
      const W = m * g;
      const par = W * Math.sin(rad(angle));
      const N = W * Math.cos(rad(angle));
      const fr = mu * N;
      const net = Math.max(0, par - fr);
      return [
        { label: 'Acceleration down the slope', value: net / m, unit: 'm/s²' },
        { label: 'Status', value: par > fr ? 'Slides down' : 'Stays at rest (friction holds it)' },
        { label: 'Weight', value: W, unit: 'N' },
        { label: 'Component along slope', value: par, unit: 'N' },
        { label: 'Normal force', value: N, unit: 'N' },
        { label: 'Maximum friction', value: fr, unit: 'N' },
        { label: 'Net force', value: net, unit: 'N' },
        { label: 'Angle of repose (tan⁻¹ μ)', value: deg(Math.atan(mu)), unit: '°' },
      ];
    },
    formula: 'N = mg·cosθ, F∥ = mg·sinθ, f = μN\na = (mg·sinθ − μN) / m  (if positive)',
    note: 'Treats μ as a single coefficient for both starting and sliding.',
  },
  solver({
    id: 'centripetal-force', name: 'Centripetal force calculator', group: 'Circular and rotational motion',
    desc: 'Centripetal force F = m·v²/r; solve for force, mass, speed or radius.',
    keywords: ['centripetal', 'centrifugal', 'circular', 'radius', 'turning force', 'abhikendri bal'],
    vars: [pos('f', 'Centripetal force', 'N', 4000), pos('m', 'Mass', 'kg', 1000), pos('v', 'Speed', 'm/s', 20), pos('r', 'Radius', 'm', 100)],
    solve: { f: ({ m, v, r }) => (m * v * v) / r, m: ({ f, v, r }) => (f * r) / (v * v), v: ({ f, m, r }) => Math.sqrt((f * r) / m), r: ({ m, v, f }) => (m * v * v) / f },
    extra: ({ v, r }) => [{ label: 'Centripetal acceleration', value: (v * v) / r, unit: 'm/s²' }, { label: 'In g', value: (v * v) / r / G0, unit: 'g' }],
    formula: 'F = m·v² / r,  a = v² / r',
  }),
  {
    id: 'circular-motion', name: 'Circular motion calculator', type: 'calc', group: 'Circular and rotational motion',
    desc: 'Angular velocity, linear speed, period, frequency and centripetal acceleration from radius and RPM.',
    keywords: ['circular motion', 'rpm', 'angular velocity', 'omega', 'rad/s', 'period', 'frequency', 'tangential speed'],
    inputs: [pos('r', 'Radius', 'm', 0.5), pos('rpm', 'Rotation rate', 'rpm', 120)],
    compute({ r, rpm }) {
      const w = (2 * Math.PI * rpm) / 60;
      return [
        { label: 'Linear (tangential) speed', value: w * r, unit: 'm/s' },
        { label: 'Angular velocity ω', value: w, unit: 'rad/s' },
        { label: 'Period T', value: 60 / rpm, unit: 's' },
        { label: 'Frequency f', value: rpm / 60, unit: 'Hz' },
        { label: 'Centripetal acceleration', value: w * w * r, unit: 'm/s²' },
        { label: 'Speed', value: w * r * 3.6, unit: 'km/h' },
      ];
    },
    formula: 'ω = 2π·rpm / 60,  v = ω·r,  T = 1/f,  a = ω²·r',
  },

  // ---------- Energy and gravity ----------
  solver({
    id: 'work-done', name: 'Work calculator', group: 'Work, energy and power',
    desc: 'Work W = F·d·cosθ; solve for work, force or distance with the angle between force and motion.',
    keywords: ['work', 'work done', 'joule', 'force distance', 'karya'],
    vars: [num('w', 'Work', 'J', 500), num('f', 'Force', 'N', 50), num('d', 'Distance', 'm', 10)],
    params: [num('angle', 'Angle between force and motion', '°', 0, { min: 0, max: 180 })],
    solve: {
      w: ({ f, d, angle }) => f * d * Math.cos(rad(angle)),
      f: ({ w, d, angle }) => (Math.abs(Math.cos(rad(angle))) < 1e-12 ? NaN : w / (d * Math.cos(rad(angle)))),
      d: ({ w, f, angle }) => (Math.abs(Math.cos(rad(angle))) < 1e-12 ? NaN : w / (f * Math.cos(rad(angle)))),
    },
    extra: ({ w }) => [{ label: 'Work', value: w / 4184, unit: 'kcal' }, { label: 'Work', value: w / 3.6e6, unit: 'kWh' }],
    formula: 'W = F·d·cosθ  (1 kcal = 4184 J, 1 kWh = 3.6 MJ)',
  }),
  solver({
    id: 'power-calculator', name: 'Power calculator', group: 'Work, energy and power',
    desc: 'Power P = W / t; solve for power, work (energy) or time, with horsepower equivalents.',
    keywords: ['power', 'watt', 'horsepower', 'hp', 'energy per time', 'shakti', 'kw'],
    vars: [num('p', 'Power', 'W', 1000), num('w', 'Work / energy', 'J', 60000), pos('t', 'Time', 's', 60)],
    solve: { p: ({ w, t }) => w / t, w: ({ p, t }) => p * t, t: ({ w, p }) => w / p },
    extra: ({ p }) => [
      { label: 'Power', value: p / 735.49875, unit: 'PS (metric hp)' },
      { label: 'Power', value: p / 745.69987158, unit: 'hp (mechanical)' },
    ],
    formula: 'P = W / t   (1 PS = 735.49875 W, 1 hp = 745.69987 W)',
  }),
  solver({
    id: 'kinetic-energy', name: 'Kinetic energy calculator', group: 'Work, energy and power',
    desc: 'Kinetic energy KE = ½mv²; solve for energy, mass or speed.',
    keywords: ['kinetic energy', 'ke', '1/2 mv2', 'gatij urja', 'motion energy'],
    vars: [{ ...num('ke', 'Kinetic energy', 'J', 200000), min: 0 }, pos('m', 'Mass', 'kg', 1000), { ...num('v', 'Speed', 'm/s', 20), min: 0 }],
    solve: { ke: ({ m, v }) => 0.5 * m * v * v, m: ({ ke, v }) => (2 * ke) / (v * v), v: ({ ke, m }) => Math.sqrt((2 * ke) / m) },
    extra: ({ v }) => [{ label: 'Speed', value: v * 3.6, unit: 'km/h' }],
    formula: 'KE = ½·m·v²',
    note: 'Classical formula, accurate well below the speed of light.',
  }),
  solver({
    id: 'potential-energy', name: 'Potential energy calculator', group: 'Work, energy and power',
    desc: 'Gravitational potential energy PE = mgh; solve for energy, mass or height.',
    keywords: ['potential energy', 'pe', 'mgh', 'gravitational', 'sthitij urja', 'height energy'],
    vars: [num('pe', 'Potential energy', 'J', 980.665), pos('m', 'Mass', 'kg', 10), num('h', 'Height', 'm', 10)],
    params: [gravityInput],
    solve: { pe: ({ m, g, h }) => m * g * h, m: ({ pe, g, h }) => pe / (g * h), h: ({ pe, m, g }) => pe / (m * g) },
    formula: 'PE = m·g·h',
  }),
  solver({
    id: 'efficiency-calculator', name: 'Efficiency calculator', group: 'Work, energy and power',
    desc: 'Efficiency = useful output ÷ input × 100 for energy or power; solve for any one of them.',
    keywords: ['efficiency', 'output input', 'losses', 'motor efficiency', 'kshamata', 'percent efficiency'],
    vars: [{ ...pos('eta', 'Efficiency', '%', 80), fmt: 'pct' }, { ...pos('out', 'Useful output', 'W or J', 800), min: 0, gt: undefined }, pos('in', 'Input', 'W or J', 1000)],
    solve: { eta: (x) => (x.out / x.in) * 100, out: (x) => (x.eta * x.in) / 100, in: (x) => (x.out * 100) / x.eta },
    extra: (x) => [{ label: 'Losses', value: x.in - x.out, unit: 'W or J' }],
    formula: 'η = output / input × 100%',
    note: 'Efficiency above 100% would violate energy conservation — check your values if you see it.',
  }),
  solver({
    id: 'pendulum-period', name: 'Pendulum period calculator', group: 'Oscillations and waves',
    desc: 'Period of a simple pendulum T = 2π√(L/g); solve for period or length.',
    keywords: ['pendulum', 'period', 'swing', 'simple pendulum', 'length', 'lolak', 'oscillation'],
    vars: [pos('t', 'Period', 's', 2.006), pos('l', 'Length', 'm', 1)],
    params: [gravityInput],
    solve: { t: ({ l, g }) => 2 * Math.PI * Math.sqrt(l / g), l: ({ t, g }) => g * (t / (2 * Math.PI)) ** 2 },
    extra: ({ t }) => [{ label: 'Frequency', value: 1 / t, unit: 'Hz' }, { label: 'Swings per minute', value: 60 / t }],
    formula: 'T = 2π·√(L / g)',
    note: 'Small-angle approximation (amplitude under about 15°).',
  }),
  solver({
    id: 'hookes-law', name: 'Hooke’s law calculator', group: 'Elasticity',
    desc: 'Spring force F = k·x; solve for force, spring constant or extension, plus stored elastic energy.',
    keywords: ['hooke', 'spring', 'spring constant', 'extension', 'elastic', 'stiffness', 'k'],
    vars: [num('f', 'Force', 'N', 50), pos('k', 'Spring constant', 'N/m', 500), num('x', 'Extension', 'm', 0.1)],
    solve: { f: ({ k, x }) => k * x, k: ({ f, x }) => f / x, x: ({ f, k }) => f / k },
    extra: ({ k, x }) => [{ label: 'Elastic potential energy', value: 0.5 * k * x * x, unit: 'J' }],
    formula: 'F = k·x,  E = ½·k·x²',
    note: 'Valid only within the spring’s elastic limit.',
  }),
  solver({
    id: 'gravitational-force', name: 'Gravitational force calculator', group: 'Gravitation',
    desc: 'Newton’s law of gravitation F = G·m₁·m₂/r²; solve for force, either mass or distance.',
    keywords: ['gravitation', 'newton law of gravitation', 'gravity', 'big g', 'gurutvakarshan'],
    vars: [pos('f', 'Force', 'N', 1.982e20), pos('m1', 'Mass 1', 'kg', 5.9722e24), pos('m2', 'Mass 2', 'kg', 7.342e22), pos('r', 'Distance between centres', 'm', 3.844e8)],
    solve: {
      f: ({ m1, m2, r }) => (G * m1 * m2) / (r * r),
      m1: ({ f, m2, r }) => (f * r * r) / (G * m2),
      m2: ({ f, m1, r }) => (f * r * r) / (G * m1),
      r: ({ f, m1, m2 }) => Math.sqrt((G * m1 * m2) / f),
    },
    formula: 'F = G·m₁·m₂ / r²,  G = 6.67430 × 10⁻¹¹ m³/(kg·s²) (CODATA 2018)',
    note: 'Default: Earth and Moon at their mean distance.',
  }),
  {
    id: 'escape-velocity', name: 'Escape velocity calculator', type: 'calc', group: 'Gravitation',
    desc: 'Escape velocity √(2GM/r) from the surface (or any altitude) of a planet, moon, star or custom body.',
    keywords: ['escape velocity', 'escape speed', 'pallayan veg', 'rocket', 'planet', 'gravity well'],
    inputs: [
      { id: 'body', label: 'Body', type: 'select', value: 'earth', options: [...bodyOptions(), ['custom', 'Custom']] },
      pos('mass', 'Mass (custom)', 'kg', 5.9722e24),
      pos('radius', 'Radius (custom)', 'km', 6371),
      num('alt', 'Altitude above surface', 'km', 0, { min: 0 }),
    ],
    compute({ body, mass, radius, alt }) {
      const b = body === 'custom' ? { mass, radius } : bodyById(body);
      const r = (b.radius + alt) * 1000;
      const v = Math.sqrt((2 * G * b.mass) / r);
      return [
        { label: 'Escape velocity', value: v / 1000, unit: 'km/s' },
        { label: 'Escape velocity', value: v, unit: 'm/s' },
        { label: 'Escape velocity', value: v * 3.6, unit: 'km/h' },
        { label: 'Circular orbital speed at this radius', value: v / Math.SQRT2 / 1000, unit: 'km/s' },
      ];
    },
    formula: 'v_esc = √(2GM / r), r = radius + altitude',
    note: 'Ignores air drag and the body’s rotation.',
  },
  {
    id: 'orbital-velocity-period', name: 'Orbital velocity and period calculator', type: 'calc', group: 'Gravitation',
    desc: 'Speed and period of a circular orbit at a given altitude around Earth, another planet or a custom body.',
    keywords: ['orbital velocity', 'orbital period', 'satellite', 'kepler', 'geostationary', 'iss', 'kaksha'],
    inputs: [
      { id: 'body', label: 'Central body', type: 'select', value: 'earth', options: [...bodyOptions(), ['custom', 'Custom']] },
      pos('mass', 'Mass (custom)', 'kg', 5.9722e24),
      pos('radius', 'Radius (custom)', 'km', 6371),
      num('alt', 'Orbit altitude', 'km', 400, { min: 0 }),
    ],
    compute({ body, mass, radius, alt }) {
      const b = body === 'custom' ? { mass, radius } : bodyById(body);
      const r = (b.radius + alt) * 1000;
      const mu = G * b.mass;
      const v = Math.sqrt(mu / r);
      const T = 2 * Math.PI * Math.sqrt(r ** 3 / mu);
      return [
        { label: 'Orbital velocity', value: v / 1000, unit: 'km/s' },
        { label: 'Orbital period', value: humanDuration(T) },
        { label: 'Orbital period', value: T / 60, unit: 'min' },
        { label: 'Orbit radius from centre', value: r / 1000, unit: 'km' },
        { label: 'Orbits per day', value: 86400 / T },
      ];
    },
    formula: 'v = √(GM / r),  T = 2π·√(r³ / GM)',
    note: 'Circular orbit, point-mass body. ISS ≈ 400 km (~92 min); geostationary ≈ 35 786 km.',
  },

  // ---------- Matter and fluids ----------
  solver({
    id: 'density-calculator', name: 'Density calculator', group: 'Fluid mechanics',
    desc: 'Density ρ = m / V; solve for density, mass or volume.',
    keywords: ['density', 'mass volume', 'kg/m3', 'g/cm3', 'specific gravity', 'ghanatva'],
    vars: [pos('rho', 'Density', 'kg/m³', 1000), pos('m', 'Mass', 'kg', 2), pos('v', 'Volume', 'm³', 0.002)],
    solve: { rho: ({ m, v }) => m / v, m: ({ rho, v }) => rho * v, v: ({ m, rho }) => m / rho },
    extra: ({ rho }) => [{ label: 'Density', value: rho / 1000, unit: 'g/cm³' }, { label: 'Specific gravity (vs water 1000 kg/m³)', value: rho / 1000 }],
    formula: 'ρ = m / V   (1 g/cm³ = 1000 kg/m³)',
  }),
  solver({
    id: 'pressure-calculator', name: 'Pressure calculator', group: 'Fluid mechanics',
    desc: 'Pressure P = F / A; solve for pressure, force or area, with bar, atm and psi equivalents.',
    keywords: ['pressure', 'force area', 'pascal', 'psi', 'bar', 'atm', 'dab', 'dabav'],
    vars: [num('p', 'Pressure', 'Pa', 10000), num('f', 'Force', 'N', 500), pos('a', 'Area', 'm²', 0.05)],
    solve: { p: ({ f, a }) => f / a, f: ({ p, a }) => p * a, a: ({ f, p }) => f / p },
    extra: ({ p }) => [
      { label: 'Pressure', value: p / 1e5, unit: 'bar' },
      { label: 'Pressure', value: p / 101325, unit: 'atm' },
      { label: 'Pressure', value: p / 6894.757293168, unit: 'psi' },
    ],
    formula: 'P = F / A  (1 atm = 101 325 Pa, 1 psi = 6894.757 Pa)',
  }),
  {
    id: 'buoyancy-calculator', name: 'Buoyancy calculator', type: 'calc', group: 'Fluid mechanics',
    desc: 'Archimedes’ buoyant force on a submerged object and whether it floats or sinks.',
    keywords: ['buoyancy', 'archimedes', 'upthrust', 'float', 'sink', 'buoyant force', 'utplavan'],
    inputs: [
      pos('rho', 'Fluid density', 'kg/m³', 1000, { help: 'Fresh water 1000, sea water ≈ 1025' }),
      pos('v', 'Object volume', 'L', 10),
      num('m', 'Object mass (optional)', 'kg', 7, { optional: true, gt: 0 }),
      gravityInput,
    ],
    compute({ rho, v, m, g }) {
      const Fb = rho * (v / 1000) * g;
      const rows = [{ label: 'Buoyant force (fully submerged)', value: Fb, unit: 'N' }];
      if (m != null) {
        const W = m * g;
        const objRho = m / (v / 1000);
        rows.push(
          { label: 'Result', value: objRho < rho ? 'Floats' : objRho > rho ? 'Sinks' : 'Neutrally buoyant' },
          { label: 'Object weight', value: W, unit: 'N' },
          { label: 'Object density', value: objRho, unit: 'kg/m³' },
          objRho < rho
            ? { label: 'Fraction submerged when floating', value: (objRho / rho) * 100, fmt: 'pct' }
            : { label: 'Apparent weight in fluid', value: W - Fb, unit: 'N' },
        );
      }
      return rows;
    },
    formula: 'F_b = ρ_fluid · V · g\nFloats if ρ_object < ρ_fluid',
  },
  {
    id: 'bernoulli-equation', name: 'Bernoulli equation calculator', type: 'calc', group: 'Fluid mechanics',
    desc: 'Downstream pressure from Bernoulli’s equation for an ideal fluid with speed and height changes.',
    keywords: ['bernoulli', 'fluid flow', 'pipe pressure', 'venturi', 'hydraulics'],
    inputs: [
      num('p1', 'Pressure at point 1', 'kPa', 200),
      num('v1', 'Speed at point 1', 'm/s', 2, { min: 0 }),
      num('h1', 'Height at point 1', 'm', 0),
      num('v2', 'Speed at point 2', 'm/s', 4, { min: 0 }),
      num('h2', 'Height at point 2', 'm', 5),
      pos('rho', 'Fluid density', 'kg/m³', 1000),
      gravityInput,
    ],
    compute({ p1, v1, h1, v2, h2, rho, g }) {
      const p2 = p1 * 1000 + 0.5 * rho * (v1 * v1 - v2 * v2) + rho * g * (h1 - h2);
      return [
        { label: 'Pressure at point 2', value: p2 / 1000, unit: 'kPa' },
        { label: 'Pressure change', value: p2 / 1000 - p1, unit: 'kPa' },
        { label: 'Dynamic pressure at 1', value: (0.5 * rho * v1 * v1) / 1000, unit: 'kPa' },
        { label: 'Dynamic pressure at 2', value: (0.5 * rho * v2 * v2) / 1000, unit: 'kPa' },
        p2 < 0 ? { label: 'Warning', value: 'Negative absolute pressure — flow would cavitate' } : null,
      ];
    },
    formula: 'P₁ + ½ρv₁² + ρgh₁ = P₂ + ½ρv₂² + ρgh₂',
    note: 'Steady, incompressible, frictionless flow along a streamline. Use absolute or gauge pressure consistently.',
  },

  // ---------- Waves and optics ----------
  solver({
    id: 'wave-speed', name: 'Wave speed calculator', group: 'Oscillations and waves',
    desc: 'Wave equation v = f·λ; solve for wave speed, frequency or wavelength.',
    keywords: ['wave speed', 'frequency', 'wavelength', 'v = f lambda', 'tarang', 'hz'],
    vars: [pos('v', 'Wave speed', 'm/s', 343), pos('f', 'Frequency', 'Hz', 440), pos('l', 'Wavelength', 'm', 0.7795)],
    solve: { v: ({ f, l }) => f * l, f: ({ v, l }) => v / l, l: ({ v, f }) => v / f },
    extra: ({ f }) => [{ label: 'Period', value: 1 / f, unit: 's' }],
    formula: 'v = f·λ,  T = 1/f',
  }),
  {
    id: 'doppler-effect', name: 'Doppler effect calculator', type: 'calc', group: 'Oscillations and waves',
    desc: 'Observed frequency of sound when the source and/or observer move towards or away from each other.',
    keywords: ['doppler', 'doppler shift', 'siren', 'frequency shift', 'moving source', 'observer'],
    inputs: [
      pos('f', 'Source frequency', 'Hz', 500),
      num('vs', 'Source speed towards observer', 'm/s', 30, { help: 'Negative if moving away' }),
      num('vo', 'Observer speed towards source', 'm/s', 0, { help: 'Negative if moving away' }),
      pos('c', 'Speed of sound', 'm/s', 343),
    ],
    compute({ f, vs, vo, c }) {
      if (vs >= c) fail('Source speed must be below the speed of sound (sonic boom otherwise)');
      if (vo <= -c) fail('Observer cannot outrun the sound wave');
      const fo = (f * (c + vo)) / (c - vs);
      return [
        { label: 'Observed frequency', value: fo, unit: 'Hz' },
        { label: 'Shift', value: fo - f, unit: 'Hz' },
        { label: 'Ratio', value: fo / f },
        { label: 'Observed wavelength', value: (c + vo) / fo, unit: 'm' },
      ];
    },
    formula: "f' = f · (c + v_o) / (c − v_s)   (speeds positive when approaching)",
  },
  {
    id: 'sound-wavelength', name: 'Sound wavelength calculator', type: 'calc', group: 'Oscillations and waves',
    desc: 'Wavelength and speed of sound in air at any temperature, or in water and steel, for a given frequency.',
    keywords: ['sound wavelength', 'speed of sound', 'acoustics', 'audio', 'dhwani', 'frequency'],
    inputs: [
      pos('f', 'Frequency', 'Hz', 1000),
      { id: 'medium', label: 'Medium', type: 'select', value: 'air', options: [['air', 'Air (use temperature)'], ['1481', 'Fresh water (≈1481 m/s)'], ['1531', 'Sea water (≈1531 m/s)'], ['5960', 'Steel (≈5960 m/s)']] },
      num('t', 'Air temperature', '°C', 20, { min: -100, max: 1000 }),
    ],
    compute({ f, medium, t }) {
      const c = medium === 'air' ? 331.3 * Math.sqrt(1 + t / 273.15) : +medium;
      const l = c / f;
      return [
        { label: 'Wavelength', value: l, unit: 'm' },
        { label: 'Wavelength', value: l * 100, unit: 'cm' },
        { label: 'Speed of sound', value: c, unit: 'm/s' },
        { label: 'Period', value: 1000 / f, unit: 'ms' },
      ];
    },
    formula: 'c_air = 331.3·√(1 + T/273.15) m/s,  λ = c / f',
  },
  {
    id: 'decibel-addition', name: 'Decibel addition calculator', type: 'calc', group: 'Oscillations and waves',
    desc: 'Combine several sound levels in dB (incoherent sources) into a total level and the energy average.',
    keywords: ['decibel', 'db', 'add decibels', 'sound level', 'noise', 'spl', 'combine db'],
    inputs: [{ id: 'list', label: 'Sound levels (dB)', type: 'textarea', value: '80, 80, 85', placeholder: '80, 80, 85' }],
    compute({ list }) {
      const xs = parseList(list, { label: 'Sound levels' });
      if (xs.some((x) => Math.abs(x) > 400)) fail('Sound levels must be between −400 and 400 dB');
      const sum = xs.reduce((a, x) => a + 10 ** (x / 10), 0);
      return [
        { label: 'Total level', value: 10 * Math.log10(sum), unit: 'dB' },
        { label: 'Energy average', value: 10 * Math.log10(sum / xs.length), unit: 'dB' },
        { label: 'Loudest single source', value: Math.max(...xs), unit: 'dB' },
        { label: 'Sources', value: xs.length, fmt: 'int' },
      ];
    },
    formula: 'L_total = 10·log₁₀(Σ 10^(Lᵢ/10))\nTwo equal sources add 3.01 dB.',
  },
  solver({
    id: 'lens-mirror-equation', name: 'Lens and mirror equation calculator', group: 'Ray optics and instruments',
    desc: 'Mirror and lens formula in New Cartesian or real-is-positive signs: find f, u or v, with magnification, image nature and lens power.',
    keywords: ['lens formula', 'mirror formula', 'thin lens', 'focal length', 'object distance', 'image distance', 'new cartesian sign convention', 'concave mirror numericals', 'convex lens numericals', 'power of lens in dioptre', 'class 10 light', 'optics'],
    vars: [
      num('f', 'Focal length', 'cm', 10, { help: 'With its sign. Ignored when solving for this' }),
      num('u', 'Object distance', 'cm', -30, { help: 'With its sign; a real object is negative in the New Cartesian convention. Ignored when solving for this' }),
      num('v', 'Image distance', 'cm', 15, { help: 'With its sign. Ignored when solving for this' }),
    ],
    params: [sel('device', 'Device', DEVICES, 'convex-lens'), sel('convention', 'Sign convention', CONVENTIONS)],
    solve: { f: solveOptic, u: solveOptic, v: solveOptic },
    extra: (all) => {
      const im = imageFacts(all);
      return [
        { label: 'Magnification m', value: im.m },
        { label: 'Image', value: im.summary },
        { label: 'Image position', value: im.where },
        im.power != null && { label: 'Power of the lens', value: im.power, unit: 'D', hint: '1/f with f in metres' },
        im.virtualObject && { label: 'Object', value: 'Virtual object', hint: 'u has the sign of a virtual object; a real object in front has the opposite sign' },
      ];
    },
    formula: 'New Cartesian (default): distances are measured from the pole or optical centre, positive along the incident light, so a real object has u < 0.\nMirror: 1/v + 1/u = 1/f, m = −v/u.  Lens: 1/v − 1/u = 1/f, m = v/u, power P = 1/f (f in metres).\nConcave mirror f < 0, convex mirror f > 0, convex lens f > 0, concave lens f < 0.\nReal is positive: 1/f = 1/u + 1/v and m = −v/u for both; converging f > 0, real object u > 0, real image v > 0, virtual image v < 0.',
    note: 'The default is the New Cartesian convention of NCERT, CBSE, ICSE and JEE. Enter u, v and f with their signs for the convention chosen; f must suit the device (for example, negative for a concave mirror in the New Cartesian convention). Thin lenses and paraxial rays only.',
  }),
  {
    id: 'optical-magnification', name: 'Magnification calculator', type: 'calc', group: 'Ray optics and instruments',
    desc: 'Linear magnification, image height and image nature from the object and image distances of a mirror or lens, in either sign convention.',
    keywords: ['magnification', 'image height', 'object height', 'lens', 'mirror', 'aavardhan', 'linear magnification formula', 'new cartesian sign convention', 'm = v/u', 'real and virtual image'],
    inputs: [
      sel('device', 'Device', DEVICES, 'convex-lens'),
      sel('convention', 'Sign convention', CONVENTIONS),
      num('ho', 'Object height', 'cm', 5),
      num('u', 'Object distance', 'cm', -30, { help: 'With its sign; a real object is negative in the New Cartesian convention' }),
      num('v', 'Image distance', 'cm', 15, { help: 'With its sign' }),
    ],
    compute({ device, convention, ho, u, v }) {
      if (u === 0) fail('The object distance cannot be zero');
      if (v === 0) fail('The image distance cannot be zero');
      const im = imageFacts({ device, convention, u, v });
      return [
        { label: 'Magnification m', value: im.m },
        { label: 'Image height', value: im.m * ho, unit: 'cm' },
        { label: 'Orientation', value: im.m < 0 ? 'Inverted' : 'Upright' },
        { label: 'Size', value: Math.abs(im.m) > 1 ? 'Magnified' : Math.abs(im.m) < 1 ? 'Diminished' : 'Same size' },
        { label: 'Image', value: `${im.real ? 'Real' : 'Virtual'}: ${im.where.toLowerCase()}` },
      ];
    },
    formula: 'm = hᵢ / hₒ.  New Cartesian: mirror m = −v/u, lens m = v/u.  Real is positive: m = −v/u for both.\nm < 0 means an inverted image, m > 0 an upright one; |m| > 1 is magnified.',
    note: 'Enter u and v with their signs for the chosen convention: a real object in front of the mirror or lens has u < 0 in the New Cartesian convention and u > 0 in Real is positive.',
  },
  solver({
    id: 'snells-law', name: 'Snell’s law calculator', group: 'Ray optics and instruments',
    desc: 'Refraction n₁·sinθ₁ = n₂·sinθ₂; solve for either refractive index or angle.',
    keywords: ['snell', 'refraction', 'refractive index', 'angle of refraction', 'apvartan', 'optics'],
    vars: [
      num('t2', 'Refraction angle θ₂', '°', 22.0, { min: 0, max: 90 }), pos('n1', 'Refractive index n₁', '', 1.000293),
      num('t1', 'Incidence angle θ₁', '°', 30, { min: 0, max: 90 }), pos('n2', 'Refractive index n₂', '', 1.333),
    ],
    solve: {
      t2: ({ n1, t1, n2 }) => {
        const s = (n1 * Math.sin(rad(t1))) / n2;
        if (s > 1) fail('Total internal reflection — there is no refracted ray');
        return deg(Math.asin(s));
      },
      t1: ({ n1, t2, n2 }) => {
        const s = (n2 * Math.sin(rad(t2))) / n1;
        if (s > 1) fail('No incidence angle can give this refraction angle');
        return deg(Math.asin(s));
      },
      n1: ({ t1, n2, t2 }) => (n2 * Math.sin(rad(t2))) / Math.sin(rad(t1)),
      n2: ({ t1, n1, t2 }) => (n1 * Math.sin(rad(t1))) / Math.sin(rad(t2)),
    },
    formula: 'n₁·sinθ₁ = n₂·sinθ₂\nAir 1.000293, water 1.333, glass ≈ 1.5, diamond 2.417',
  }),
  {
    id: 'critical-angle', name: 'Critical angle calculator', type: 'calc', group: 'Ray optics and instruments',
    desc: 'Critical angle for total internal reflection when light goes from a denser to a rarer medium.',
    keywords: ['critical angle', 'total internal reflection', 'tir', 'optical fibre', 'kranti kon'],
    inputs: [pos('n1', 'Refractive index of denser medium n₁', '', 1.5), pos('n2', 'Refractive index of rarer medium n₂', '', 1.000293)],
    compute({ n1, n2 }) {
      if (n2 >= n1) fail('n₁ must be greater than n₂ — total internal reflection needs light going into a rarer medium');
      const c = deg(Math.asin(n2 / n1));
      return [
        { label: 'Critical angle', value: c, unit: '°' },
        { label: 'Relative index n₁/n₂', value: n1 / n2 },
      ];
    },
    formula: 'θc = sin⁻¹(n₂ / n₁)',
  },

  // ---------- Heat ----------
  solver({
    id: 'specific-heat', name: 'Heat energy calculator (Q = mcΔT)', group: 'Heat and thermodynamics',
    desc: 'Heat energy Q = m·c·ΔT; solve for heat, mass, specific heat capacity or temperature change.',
    keywords: ['specific heat', 'q=mcat', 'heat capacity', 'mcdeltat', 'heat energy', 'calorimetry', 'ushma'],
    vars: [num('q', 'Heat energy', 'J', 334680), pos('m', 'Mass', 'kg', 1), pos('c', 'Specific heat capacity', 'J/(kg·K)', 4184), num('dt', 'Temperature change ΔT', 'K (= °C)', 80)],
    solve: { q: ({ m, c, dt }) => m * c * dt, m: ({ q, c, dt }) => q / (c * dt), c: ({ q, m, dt }) => q / (m * dt), dt: ({ q, m, c }) => q / (m * c) },
    extra: ({ q }) => [{ label: 'Heat energy', value: q / 4184, unit: 'kcal' }, { label: 'Heat energy', value: q / 3.6e6, unit: 'kWh' }],
    formula: 'Q = m·c·ΔT\nc: water 4184, ice 2100, aluminium 897, copper 385, iron 449 J/(kg·K)',
  }),
  solver({
    id: 'latent-heat', name: 'Latent heat calculator', group: 'Heat and thermodynamics',
    desc: 'Heat for a phase change Q = m·L (melting or boiling); solve for heat, mass or specific latent heat.',
    keywords: ['latent heat', 'fusion', 'vaporisation', 'melting', 'boiling', 'gupt ushma', 'phase change'],
    vars: [pos('q', 'Heat energy', 'J', 334000), pos('m', 'Mass', 'kg', 1), pos('l', 'Specific latent heat', 'J/kg', 334000)],
    solve: { q: ({ m, l }) => m * l, m: ({ q, l }) => q / l, l: ({ q, m }) => q / m },
    extra: ({ q }) => [{ label: 'Heat energy', value: q / 1000, unit: 'kJ' }, { label: 'Heat energy', value: q / 4184, unit: 'kcal' }],
    formula: 'Q = m·L\nWater: L_fusion ≈ 334 kJ/kg, L_vaporisation ≈ 2257 kJ/kg',
  }),
  {
    id: 'thermal-expansion', name: 'Thermal expansion calculator', type: 'calc', group: 'Heat and thermodynamics',
    desc: 'Linear, area and volume expansion of a material for a temperature change.',
    keywords: ['thermal expansion', 'linear expansion', 'coefficient of expansion', 'alpha', 'tapiya prasar', 'expansion joint'],
    inputs: [
      { id: 'mat', label: 'Material', type: 'select', value: '12', options: [['12', 'Steel (12)'], ['17.3', 'Stainless steel (17.3)'], ['23.1', 'Aluminium (23.1)'], ['16.5', 'Copper (16.5)'], ['19', 'Brass (19)'], ['11.8', 'Iron (11.8)'], ['8.5', 'Glass, soda-lime (8.5)'], ['3.3', 'Glass, borosilicate (3.3)'], ['12.0', 'Concrete (≈12)'], ['52', 'PVC (≈52)'], ['custom', 'Custom α']] },
      num('alpha', 'Custom α', '×10⁻⁶ /K', 12, { min: 0, max: 1e5 }),
      pos('l0', 'Original length', 'm', 10),
      num('dt', 'Temperature change', 'K (= °C)', 40),
    ],
    compute({ mat, alpha, l0, dt }) {
      const a = (mat === 'custom' ? alpha : +mat) * 1e-6;
      const dl = a * l0 * dt;
      return [
        { label: 'Change in length', value: dl * 1000, unit: 'mm' },
        { label: 'New length', value: l0 + dl, unit: 'm' },
        { label: 'Area expansion factor (≈2α·ΔT)', value: 2 * a * dt * 100, fmt: 'pct' },
        { label: 'Volume expansion factor (≈3α·ΔT)', value: 3 * a * dt * 100, fmt: 'pct' },
      ];
    },
    formula: 'ΔL = α·L₀·ΔT,  ΔA ≈ 2α·A₀·ΔT,  ΔV ≈ 3α·V₀·ΔT',
    note: 'Coefficients are typical values near room temperature (×10⁻⁶ per K).',
  },
  solver({
    id: 'ideal-gas-law', name: 'Ideal gas law calculator (PV = nRT)', group: 'Heat and thermodynamics',
    desc: 'Solve PV = nRT for pressure, volume, amount of gas (moles) or temperature.',
    keywords: ['ideal gas', 'pv=nrt', 'gas law', 'moles', 'gas constant', 'adarsh gas'],
    vars: [pos('p', 'Pressure', 'kPa', 101.325), pos('v', 'Volume', 'L', 22.711), pos('n', 'Amount', 'mol', 1), pos('t', 'Temperature', 'K', 273.15)],
    solve: {
      p: ({ n, t, v }) => (n * R * t) / v,
      v: ({ n, t, p }) => (n * R * t) / p,
      n: ({ p, v, t }) => (p * v) / (R * t),
      t: ({ p, v, n }) => (p * v) / (n * R),
    },
    extra: ({ t, p }) => [{ label: 'Temperature', value: t - 273.15, unit: '°C' }, { label: 'Pressure', value: p / 101.325, unit: 'atm' }],
    formula: 'P·V = n·R·T,  R = 8.314462618 J/(mol·K) = 8.314462618 kPa·L/(mol·K)',
    note: 'Ideal-gas behaviour; real gases deviate at high pressure or low temperature. Temperatures must be in kelvin.',
  }),
  solver({
    id: 'combined-gas-law', name: 'Boyle’s, Charles’s and Gay-Lussac’s law calculator', group: 'Heat and thermodynamics',
    desc: 'Combined gas law P₁V₁/T₁ = P₂V₂/T₂; hold one quantity equal for Boyle, Charles or Gay-Lussac.',
    keywords: ['boyle law', 'charles law', 'gay lussac', 'combined gas law', 'p1v1=p2v2', 'v1/t1=v2/t2', 'gas laws'],
    vars: [
      pos('v2', 'Final volume V₂', 'L', 5), pos('p1', 'Initial pressure P₁', 'kPa', 100), pos('v1', 'Initial volume V₁', 'L', 10),
      pos('t1', 'Initial temperature T₁', 'K', 300), pos('p2', 'Final pressure P₂', 'kPa', 200), pos('t2', 'Final temperature T₂', 'K', 300),
    ],
    solve: {
      p1: (x) => (x.p2 * x.v2 * x.t1) / (x.t2 * x.v1),
      v1: (x) => (x.p2 * x.v2 * x.t1) / (x.t2 * x.p1),
      t1: (x) => (x.p1 * x.v1 * x.t2) / (x.p2 * x.v2),
      p2: (x) => (x.p1 * x.v1 * x.t2) / (x.t1 * x.v2),
      v2: (x) => (x.p1 * x.v1 * x.t2) / (x.t1 * x.p2),
      t2: (x) => (x.p2 * x.v2 * x.t1) / (x.p1 * x.v1),
    },
    formula: 'P₁V₁/T₁ = P₂V₂/T₂\nBoyle (T₁ = T₂): P₁V₁ = P₂V₂\nCharles (P₁ = P₂): V₁/T₁ = V₂/T₂\nGay-Lussac (V₁ = V₂): P₁/T₁ = P₂/T₂',
    note: 'Temperatures in kelvin (°C + 273.15). Any consistent pressure/volume units work.',
  }),

  // ---------- Modern physics ----------
  solver({
    id: 'mass-energy-equivalence', name: 'E = mc² calculator', group: 'Modern physics',
    desc: 'Mass–energy equivalence E = mc²; convert mass to energy (J, kWh, TNT) or energy to mass.',
    keywords: ['e=mc2', 'mass energy', 'einstein', 'relativity', 'nuclear energy', 'urja dravyaman'],
    vars: [pos('e', 'Energy', 'J', 8.98755178736818e13), pos('m', 'Mass', 'kg', 0.001)],
    solve: { e: ({ m }) => m * C * C, m: ({ e }) => e / (C * C) },
    extra: ({ e }) => [
      { label: 'Energy', value: e / 3.6e6, unit: 'kWh' },
      { label: 'TNT equivalent', value: e / 4.184e9, unit: 'tonnes' },
      { label: 'Energy', value: e / E_CHARGE / 1e6, unit: 'MeV' },
    ],
    formula: 'E = m·c²,  c = 299 792 458 m/s (exact); 1 t TNT = 4.184 GJ',
  }),
  {
    id: 'time-dilation', name: 'Time dilation calculator', type: 'calc', group: 'Modern physics',
    desc: 'Special-relativity time dilation and Lorentz factor for a clock moving at a fraction of light speed.',
    keywords: ['time dilation', 'lorentz factor', 'gamma', 'special relativity', 'twin paradox', 'length contraction'],
    inputs: [
      num('beta', 'Speed', '% of c', 80, { min: 0, lt: 100 }),
      pos('t0', 'Proper time (moving clock)', 'years', 1),
    ],
    compute({ beta, t0 }) {
      const b = beta / 100;
      const gamma = 1 / Math.sqrt(1 - b * b);
      return [
        { label: 'Time for stationary observer', value: t0 * gamma, unit: 'years' },
        { label: 'Lorentz factor γ', value: gamma },
        { label: 'Length contraction factor 1/γ', value: 1 / gamma },
        { label: 'Speed', value: b * C / 1000, unit: 'km/s' },
      ];
    },
    formula: 'γ = 1 / √(1 − v²/c²),  Δt = γ·Δt₀,  L = L₀ / γ',
  },
  solver({
    id: 'half-life-decay', name: 'Half-life decay calculator', group: 'Modern physics',
    desc: 'Radioactive decay N = N₀·(½)^(t/T½); solve for remaining amount, initial amount, time or half-life.',
    keywords: ['half life', 'radioactive decay', 'exponential decay', 'ardh aayu', 'isotope', 'decay constant'],
    vars: [pos('n', 'Remaining amount N', '', 25), pos('n0', 'Initial amount N₀', '', 100), { ...pos('t', 'Elapsed time t', 'any unit', 10), min: 0, gt: undefined }, pos('h', 'Half-life T½', 'same unit', 5)],
    solve: {
      n: ({ n0, t, h }) => n0 * 0.5 ** (t / h),
      n0: ({ n, t, h }) => n / 0.5 ** (t / h),
      t: ({ n, n0, h }) => (h * Math.log(n / n0)) / Math.log(0.5),
      h: ({ n, n0, t }) => (t * Math.log(0.5)) / Math.log(n / n0),
    },
    extra: ({ n, n0, h }) => [
      { label: 'Fraction remaining', value: (n / n0) * 100, fmt: 'pct' },
      { label: 'Decay constant λ', value: Math.LN2 / h, unit: 'per time unit' },
      { label: 'Mean lifetime τ', value: h / Math.LN2 },
    ],
    formula: 'N = N₀·(½)^(t/T½) = N₀·e^(−λt),  λ = ln2 / T½',
  }),
  {
    id: 'carbon-dating', name: 'Carbon-14 dating calculator', type: 'calc', group: 'Modern physics',
    desc: 'Age of a sample from the percentage of carbon-14 remaining, or the C-14 left after a given age.',
    keywords: ['carbon dating', 'radiocarbon', 'c14', 'carbon 14', 'age of fossil', 'archaeology'],
    inputs: [
      { id: 'mode', label: 'Calculate', type: 'select', value: 'age', options: [['age', 'Age from % C-14 remaining'], ['pct', '% C-14 remaining from age']] },
      num('pct', 'C-14 remaining', '%', 25, { gt: 0, max: 100 }),
      num('age', 'Age', 'years', 5730, { min: 0, max: 1e7 }),
    ],
    compute({ mode, pct, age }) {
      if (mode === 'age') {
        const f = pct / 100;
        return [
          { label: 'Age (half-life 5730 y)', value: (-5730 / Math.LN2) * Math.log(f), unit: 'years', fmt: 'int' },
          { label: 'Conventional radiocarbon age (Libby 5568 y)', value: -8033 * Math.log(f), unit: 'years BP', fmt: 'int' },
          { label: 'Half-lives elapsed', value: -Math.log2(f) },
        ];
      }
      return [
        { label: 'C-14 remaining', value: 100 * 0.5 ** (age / 5730), fmt: 'pct' },
        { label: 'Half-lives elapsed', value: age / 5730 },
      ];
    },
    formula: 't = −(T½ / ln2)·ln(N/N₀), T½ = 5730 years\nConventional age uses the Libby mean life 8033 years.',
    note: 'Uncalibrated; real dates need a calibration curve (e.g. IntCal). Useful up to about 50 000 years.',
  },
  
  {
    id: 'de-broglie-wavelength', name: 'de Broglie wavelength calculator', type: 'calc', group: 'Modern physics',
    desc: 'Matter wavelength λ = h/p of an electron, proton, neutron or any mass moving at a given speed.',
    keywords: ['de broglie', 'matter wave', 'wave particle duality', 'electron wavelength', 'quantum'],
    inputs: [
      { id: 'particle', label: 'Particle', type: 'select', value: '9.1093837015e-31', options: [['9.1093837015e-31', 'Electron'], ['1.67262192369e-27', 'Proton'], ['1.67492749804e-27', 'Neutron'], ['6.6446573357e-27', 'Alpha particle'], ['custom', 'Custom mass']] },
      pos('mass', 'Custom mass', 'kg', 0.145),
      { ...pos('v', 'Speed', 'm/s', 1e6), lt: C },
    ],
    compute({ particle, mass, v }) {
      const m = particle === 'custom' ? mass : +particle;
      const gamma = 1 / Math.sqrt(1 - (v / C) ** 2);
      const p = gamma * m * v;
      const l = H / p;
      return [
        { label: 'Wavelength', value: l * 1e9, unit: 'nm' },
        { label: 'Wavelength', value: l, unit: 'm' },
        { label: 'Momentum', value: p, unit: 'kg·m/s' },
        { label: 'Kinetic energy', value: ((gamma - 1) * m * C * C) / E_CHARGE, unit: 'eV' },
      ];
    },
    formula: 'λ = h / p,  p = γ·m·v (relativistic momentum)',
    note: 'Particle masses are CODATA 2018 values.',
  },

  // ---------- Lab and measurement ----------
  {
    id: 'vernier-caliper-reading', name: 'Vernier caliper reading calculator', type: 'calc', group: 'Units, measurement and errors',
    desc: 'Vernier caliper reading from main scale reading, coinciding vernier division and least count, with zero-error correction.',
    keywords: kw(11, 'vernier caliper', 'vernier calliper', 'vernier reading', 'msr', 'vsr', 'zero error', 'zero correction', 'physics practical', 'lab manual'),
    inputs: [
      num('msr', 'Main scale reading (MSR)', 'mm', 23, { min: 0, max: 1e6 }),
      int('vsd', 'Coinciding vernier division', 6, { min: 0, max: 1000 }),
      pos('lc', 'Least count', 'mm', 0.1, { max: 10, help: 'Usually 0.1 mm (0.01 cm)' }),
      int('zero', 'Zero error', 0, { min: -1000, max: 1000, unit: 'divisions', help: '+ when the vernier zero is right of the main-scale zero, − when left' }),
    ],
    compute({ msr, vsd, lc, zero }) {
      const obs = msr + vsd * lc;
      const ze = zero * lc;
      const corr = obs - ze;
      return [
        { label: 'Corrected reading', value: corr, unit: 'mm' },
        { label: 'Corrected reading', value: corr / 10, unit: 'cm' },
        { label: 'Observed reading (MSR + VSR)', value: obs, unit: 'mm' },
        { label: 'Vernier scale reading (VSD × LC)', value: vsd * lc, unit: 'mm' },
        { label: 'Zero error', value: ze, unit: 'mm', hint: ze > 0 ? 'positive — subtract' : ze < 0 ? 'negative — add its size' : 'none' },
      ];
    },
    formula: 'Observed = MSR + (coinciding VSD × LC)\nCorrected = observed − zero error (zero correction = −zero error)',
  },
  {
    id: 'screw-gauge-reading', name: 'Screw gauge reading calculator', type: 'calc', group: 'Units, measurement and errors',
    desc: 'Screw gauge (micrometer) reading from pitch scale and circular scale readings with least count and zero-error correction.',
    keywords: kw(11, 'screw gauge', 'micrometer', 'psr', 'csr', 'pitch', 'circular scale', 'zero error', 'wire diameter', 'physics practical'),
    inputs: [
      pos('pitch', 'Pitch', 'mm', 0.5, { max: 10 }),
      int('n', 'Circular scale divisions', 50, { min: 1, max: 1000 }),
      num('psr', 'Pitch (linear) scale reading', 'mm', 2.5, { min: 0, max: 1e4 }),
      int('csr', 'Circular scale division on the reference line', 37, { min: 0, max: 999 }),
      int('zero', 'Zero error', 0, { min: -500, max: 500, unit: 'divisions', help: '+ when the circular zero is below the reference line, − when above' }),
    ],
    compute({ pitch, n, psr, csr, zero }) {
      if (csr >= n) fail('Circular scale reading must be less than the number of circular divisions');
      const lc = pitch / n;
      const obs = psr + csr * lc;
      const corr = obs - zero * lc;
      return [
        { label: 'Corrected reading', value: corr, unit: 'mm' },
        { label: 'Least count', value: lc, unit: 'mm' },
        { label: 'Observed reading', value: obs, unit: 'mm' },
        { label: 'Zero error', value: zero * lc, unit: 'mm' },
        { label: 'Cross-section area (if a wire)', value: (Math.PI * corr ** 2) / 4, unit: 'mm²' },
      ];
    },
    formula: 'LC = pitch / number of circular divisions\nReading = PSR + CSR × LC; corrected = reading − zero error',
  },
  {
    id: 'least-count-calculator', name: 'Least count calculator', type: 'calc', group: 'Units, measurement and errors',
    desc: 'Least count of a vernier caliper (n VSD = m MSD) or a screw gauge / spherometer (pitch ÷ circular divisions).',
    keywords: kw(11, 'least count', 'lc', 'vernier constant', 'vernier caliper', 'screw gauge', 'spherometer', 'msd', 'vsd'),
    inputs: [
      sel('mode', 'Instrument', [['vernier', 'Vernier caliper'], ['screw', 'Screw gauge / spherometer']]),
      pos('msd', 'Value of 1 main-scale division', 'mm', 1, { max: 100 }),
      int('nv', 'Vernier divisions (n)', 10, { min: 1, max: 1000 }),
      int('nm', 'Main-scale divisions they cover (m)', 9, { min: 1, max: 100000, optional: true, help: 'Blank = n − 1' }),
      pos('pitch', 'Pitch (distance per rotation)', 'mm', 1, { max: 100 }),
      int('nc', 'Circular scale divisions', 100, { min: 1, max: 10000 }),
    ],
    compute({ mode, msd, nv, nm, pitch, nc }) {
      let lc;
      let rows;
      if (mode === 'vernier') {
        const m = nm ?? nv - 1;
        if (m >= nv) fail('The n vernier divisions must cover fewer main-scale divisions (m < n)');
        if (m < 1) fail('Need at least 2 vernier divisions');
        const vsd = (m * msd) / nv;
        lc = msd - vsd;
        rows = [{ label: '1 VSD', value: vsd, unit: 'mm' }];
      } else {
        lc = pitch / nc;
        rows = [{ label: 'Pitch', value: pitch, unit: 'mm' }];
      }
      return [
        { label: 'Least count', value: lc, unit: 'mm' },
        { label: 'Least count', value: lc / 10, unit: 'cm' },
        { label: 'Least count', value: lc * 1000, unit: 'µm' },
        ...rows,
      ];
    },
    formula: 'Vernier: LC = 1 MSD − 1 VSD = MSD × (1 − m/n)  (n VSD = m MSD)\nScrew gauge: LC = pitch / circular divisions',
  },
  {
    id: 'measurement-error-calculator', name: 'Absolute, relative and percentage error calculator', type: 'calc', group: 'Units, measurement and errors',
    desc: 'Mean value, absolute errors, mean absolute error, relative error and percentage error of repeated measurements.',
    keywords: kw(11, 'absolute error', 'relative error', 'percentage error', 'mean absolute error', 'errors in measurement', 'units and measurement', 'accuracy', 'precision', 'trutiyan'),
    inputs: [
      { id: 'list', label: 'Readings', type: 'textarea', value: '2.63, 2.56, 2.42, 2.71, 2.80', maxLength: 5000, placeholder: '2.63, 2.56, 2.42' },
      opt('truth', 'True / accepted value', '', '', { help: 'Optional: for percentage error against a known value' }),
    ],
    compute({ list, truth }) {
      const xs = parseList(list, { label: 'Readings', min: 2 });
      if (xs.length > 200) fail('Enter at most 200 readings');
      const r = errorAnalysis(xs);
      if (r.mean === 0) fail('Mean is zero, so relative error is undefined');
      return {
        rows: [
          { label: 'Result', value: `${sig(r.mean, 4)} ± ${sig(r.mae, 2)}` },
          { label: 'Mean value', value: r.mean },
          { label: 'Mean absolute error', value: r.mae },
          { label: 'Relative error', value: r.rel },
          { label: 'Percentage error', value: r.pct, fmt: 'pct' },
          truth != null && truth !== 0 && { label: 'Error vs true value', value: (Math.abs(r.mean - truth) / Math.abs(truth)) * 100, fmt: 'pct' },
        ],
        table: { head: ['#', 'Reading', 'Δa = |a − ā|'], rows: xs.map((x, i) => [i + 1, x, r.abs[i]]) },
      };
    },
    formula: 'ā = Σa/n;  Δaᵢ = |aᵢ − ā|;  Δā = Σ|Δaᵢ|/n\nRelative error = Δā/ā;  percentage error = (Δā/ā) × 100',
  },
  {
    id: 'error-propagation', name: 'Error propagation calculator', type: 'calc', group: 'Units, measurement and errors',
    desc: 'Combine errors for Z = A ± B ± C (absolute errors add) or Z = Aᵖ·B^q·C^r (relative errors × powers add).',
    keywords: kw(11, 'error propagation', 'combination of errors', 'propagation of errors', 'percentage error of product', 'error in power', 'uncertainty'),
    inputs: [
      sel('mode', 'Combination', [['power', 'Product / quotient / power: Z = Aᵖ·B^q·C^r'], ['sum', 'Sum / difference: Z = ±A ± B ± C']]),
      num('a', 'A', '', 100, { min: -1e15, max: 1e15 }), num('da', 'ΔA', '', 5, { min: 0, max: 1e15 }), num('pa', 'Power of A (or sign for sums)', '', 1, { min: -10, max: 10 }),
      num('b', 'B', '', 10, { min: -1e15, max: 1e15 }), num('db', 'ΔB', '', 0.2, { min: 0, max: 1e15 }), num('pb', 'Power of B (or sign)', '', -1, { min: -10, max: 10 }),
      opt('c', 'C (optional)', '', '', { min: -1e15, max: 1e15 }), num('dc', 'ΔC', '', 0, { min: 0, max: 1e15 }), num('pc', 'Power of C (or sign)', '', 1, { min: -10, max: 10 }),
    ],
    compute({ mode, a, da, pa, b, db, pb, c, dc, pc }) {
      const terms = [{ n: 'A', x: a, dx: da, p: pa }, { n: 'B', x: b, dx: db, p: pb }];
      if (c != null) terms.push({ n: 'C', x: c, dx: dc, p: pc });
      if (mode === 'sum') {
        if (terms.some((t) => t.p === 0)) fail('For sums use +1 or −1 as the sign of each quantity');
        for (const t of terms) t.p = Math.sign(t.p);
      }
      const r = propagate(mode, terms);
      return {
        rows: [
          { label: 'Result Z', value: `${sig(r.z, 5)} ± ${sig(r.dz, 3)}` },
          { label: 'Z', value: r.z },
          { label: 'Absolute error ΔZ', value: r.dz },
          { label: 'Relative error ΔZ/Z', value: r.rel },
          { label: 'Percentage error', value: r.rel * 100, fmt: 'pct' },
        ],
        table: {
          head: ['Quantity', 'Value', 'Error', mode === 'sum' ? 'Sign' : 'Power', mode === 'sum' ? 'Adds to ΔZ' : 'Adds to ΔZ/Z (%)'],
          rows: terms.map((t, i) => [t.n, t.x, t.dx, t.p, mode === 'sum' ? r.parts[i] : r.parts[i] * 100]),
        },
      };
    },
    formula: 'Z = A ± B: ΔZ = ΔA + ΔB\nZ = Aᵖ·B^q·C^r: ΔZ/Z = |p|·ΔA/A + |q|·ΔB/B + |r|·ΔC/C',
    note: 'Maximum (worst-case) error, as in NCERT. Example: R = V/I with V = 100 ± 5 V, I = 10 ± 0.2 A gives 7%.',
  },
  {
    id: 'dimensional-formula', name: 'Dimensional formula finder', type: 'calc', group: 'Units, measurement and errors',
    desc: 'Dimensional formula [M L T A K mol] and SI unit of common physical quantities, with a full reference table.',
    keywords: kw(11, 'dimensional formula', 'dimensions', 'dimension of', 'mlt', 'dimensional analysis', 'si unit', 'units and dimensions', 'vimiya sutra'),
    inputs: [sel('q', 'Quantity', QUANTITIES.map((q, i) => [String(i), q[0]]), '12')],
    compute({ q }) {
      const [name, dims, unit] = QUANTITIES[+q];
      return {
        rows: [
          { label: 'Dimensional formula', value: formatDims(dims) },
          { label: 'SI unit', value: unit },
          { label: 'Quantity', value: name },
          { label: 'Exponents M, L, T, A, K, mol', value: dims.join(', ') },
        ],
        table: { head: ['Quantity', 'Dimensions', 'SI unit'], rows: QUANTITIES.map(([n, d, u]) => [n, formatDims(d), u]) },
      };
    },
    formula: 'Base dimensions: mass M, length L, time T, current A (I), temperature K (Θ), amount mol (N).',
  },
  {
    id: 'dimensional-consistency-check', name: 'Dimensional consistency checker', type: 'calc', group: 'Units, measurement and errors',
    desc: 'Check whether a formula such as v² = u² + 2as is dimensionally correct (principle of homogeneity), term by term.',
    keywords: kw(11, 'dimensional analysis', 'check formula', 'dimensionally correct', 'principle of homogeneity', 'dimensional consistency', 'verify equation'),
    inputs: [
      { id: 'f', label: 'Formula', type: 'text', value: 'v^2 = u^2 + 2*a*s', required: true, maxLength: 500, placeholder: 'T = 2*pi*sqrt(l/g)' },
      { id: 'syms', label: 'Symbol meanings (one per line)', type: 'textarea', value: '', maxLength: 2000, placeholder: 'k = spring constant\nmu = M L^-1', help: 'Defaults: v,u,c velocity; a,g acceleration; s,x,h,l,r,d length; t,T time; m,M mass; F force; E,W energy; P power; p momentum; rho density; f frequency; omega; k spring constant; G' },
    ],
    compute({ f, syms }) {
      const r = checkFormula(f, syms);
      const rows = [
        { label: 'Verdict', value: r.consistent ? 'Dimensionally consistent ✓' : 'Not dimensionally consistent ✗' },
        ...r.sides.map((s, i) => ({ label: r.sides.length === 1 ? 'Dimensions' : i ? 'Right side' : 'Left side', value: formatDims(s.dims) })),
      ];
      const table = {
        head: ['Side', 'Term', 'Dimensions'],
        rows: [
          ...r.terms.map((t) => [r.sides.length === 1 ? '—' : t.side ? 'Right' : 'Left', t.text, formatDims(t.dims)]),
          ...[...r.used].map(([s, v]) => ['Symbol', `${s} = ${v.src}`, formatDims(v.dims)]),
        ],
      };
      return { rows, table, note: r.issues.length ? r.issues.join('; ') : 'A consistent formula may still have wrong numerical factors (like ½ or 2π).' };
    },
    formula: 'Every added term and both sides must have the same [M L T] dimensions; arguments of sin, cos, exp, log must be dimensionless.',
  },

  // ---------- Mechanics ----------
  {
    id: 'resultant-of-forces', name: 'Resultant of forces calculator', type: 'calc', group: 'Dynamics',
    desc: 'Resultant (magnitude and direction) and equilibrant of up to four coplanar forces by resolving into x and y components.',
    keywords: kw(11, 'resultant force', 'vector addition', 'resolution of vectors', 'components', 'parallelogram law', 'equilibrant', 'net force', 'concurrent forces'),
    inputs: [
      num('f1', 'Force 1', 'N', 3, { min: 0, max: 1e12 }), num('a1', 'Angle 1 (from +x)', '°', 0, { min: -360, max: 360 }),
      num('f2', 'Force 2', 'N', 4, { min: 0, max: 1e12 }), num('a2', 'Angle 2', '°', 90, { min: -360, max: 360 }),
      opt('f3', 'Force 3 (optional)', 'N', '', { min: 0, max: 1e12 }), num('a3', 'Angle 3', '°', 180, { min: -360, max: 360 }),
      opt('f4', 'Force 4 (optional)', 'N', '', { min: 0, max: 1e12 }), num('a4', 'Angle 4', '°', 270, { min: -360, max: 360 }),
    ],
    compute({ f1, a1, f2, a2, f3, a3, f4, a4 }) {
      const forces = [{ F: f1, angle: a1 }, { F: f2, angle: a2 }];
      if (f3 != null) forces.push({ F: f3, angle: a3 });
      if (f4 != null) forces.push({ F: f4, angle: a4 });
      const r = resultant(forces);
      const zero = r.R === 0;
      return {
        rows: [
          { label: 'Resultant magnitude', value: r.R, unit: 'N' },
          zero ? { label: 'Direction', value: 'None — the forces are in equilibrium' } : { label: 'Direction (from +x, anticlockwise)', value: r.dir, unit: '°', fmt: 2 },
          { label: 'Σ Fx', value: r.x, unit: 'N' },
          { label: 'Σ Fy', value: r.y, unit: 'N' },
          !zero && { label: 'Equilibrant', value: `${sig(r.R)} N at ${sig((r.dir + 180) % 360, 5)}°` },
        ],
        table: { head: ['Force', 'Magnitude (N)', 'Angle (°)', 'Fx = F cos θ', 'Fy = F sin θ'], rows: r.comps.map((c, i) => [`F${i + 1}`, c.F, c.angle, c.x, c.y]) },
      };
    },
    formula: 'Fx = Σ Fᵢ cos θᵢ,  Fy = Σ Fᵢ sin θᵢ\nR = √(Fx² + Fy²),  direction = atan2(Fy, Fx)\nTwo forces: R² = P² + Q² + 2PQ cos θ',
  },
  {
    id: 'rain-umbrella-relative-velocity', name: 'Rain and umbrella relative velocity', type: 'calc', group: 'Kinematics',
    desc: 'Apparent velocity of rain for a moving person and the angle at which to hold the umbrella (relative velocity in 2D).',
    keywords: kw(11, 'relative velocity', 'rain man problem', 'umbrella angle', 'rain falling vertically', 'motion in a plane', 'cyclist rain'),
    inputs: [
      num('vr', 'Rain speed', 'm/s', 35, { min: 0, max: 1e6 }),
      num('ar', 'Rain angle from vertical', '°', 0, { min: -89, max: 89, help: '+ if the rain slants in the direction the person walks' }),
      num('vm', 'Person’s speed', 'm/s', 12, { min: 0, max: 1e6 }),
    ],
    compute({ vr, ar, vm }) {
      const x = vr * Math.sin(rad(ar)) - vm;
      const y = vr * Math.cos(rad(ar));
      const speed = Math.hypot(x, y);
      if (speed === 0) fail('Rain and person have the same velocity: no relative motion');
      const tilt = deg(Math.atan2(Math.abs(x), y));
      return [
        { label: 'Hold umbrella at (from vertical)', value: tilt, unit: '°', fmt: 2, hint: Math.abs(x) < 1e-12 ? 'vertical' : x < 0 ? 'tilted forward' : 'tilted backward' },
        { label: 'Apparent rain speed', value: speed, unit: 'm/s' },
        { label: 'Horizontal component (relative)', value: x, unit: 'm/s' },
        { label: 'Vertical component', value: y, unit: 'm/s' },
      ];
    },
    formula: 'v_rain,person = v_rain − v_person;  tan θ = |horizontal| / vertical\nVertical rain: tan θ = v_person / v_rain',
  },
  {
    id: 'river-boat-crossing', name: 'River crossing (boat/swimmer) calculator', type: 'calc', group: 'Kinematics',
    desc: 'Time and drift to cross a river by the shortest time, and heading and time for the shortest path (no drift).',
    keywords: kw(11, 'river boat problem', 'relative velocity', 'swimmer crossing river', 'drift', 'shortest path', 'shortest time', 'upstream angle'),
    inputs: [
      pos('w', 'River width', 'm', 1000, { max: 1e8 }),
      pos('vb', 'Boat/swimmer speed in still water', 'km/h', 4, { max: 1e5 }),
      num('vw', 'River current speed', 'km/h', 3, { min: 0, max: 1e5 }),
    ],
    compute({ w, vb, vw }) {
      const t1 = w / 1000 / vb;
      const rows = [
        { label: 'Shortest crossing time (head straight across)', value: t1 * 60, unit: 'min' },
        { label: 'Drift downstream', value: vw * t1 * 1000, unit: 'm' },
        { label: 'Resultant speed', value: Math.hypot(vb, vw), unit: 'km/h' },
        { label: 'Resultant direction from straight across', value: deg(Math.atan2(vw, vb)), unit: '°', fmt: 2 },
      ];
      if (vb > vw) {
        rows.push(
          { label: 'Zero-drift heading (upstream from straight across)', value: deg(Math.asin(vw / vb)), unit: '°', fmt: 2 },
          { label: 'Zero-drift crossing time', value: (w / 1000 / Math.sqrt(vb ** 2 - vw ** 2)) * 60, unit: 'min' },
        );
      } else {
        rows.push(
          { label: 'Zero-drift crossing', value: 'Not possible: current is as fast as the boat' },
          vw > 0 && { label: 'Minimum possible drift', value: (w * Math.sqrt(vw ** 2 - vb ** 2)) / vb, unit: 'm' },
          vw > 0 && { label: 'Heading for minimum drift (upstream from straight across)', value: deg(Math.asin(vb / vw)), unit: '°', fmt: 2 },
        );
      }
      return rows;
    },
    formula: 'Shortest time: t = d / v_b, drift = v_w·t\nShortest path: sin θ = v_w / v_b (upstream), t = d / √(v_b² − v_w²)',
  },
  {
    id: 'collision-1d', name: 'Collision calculator (elastic and inelastic)', type: 'calc', group: 'Work, energy and power',
    desc: 'Final velocities and kinetic-energy loss in a head-on (1-D) elastic, perfectly inelastic or partially elastic collision.',
    keywords: kw(11, 'collision', 'elastic collision', 'inelastic collision', 'coefficient of restitution', 'conservation of momentum', 'kinetic energy loss', 'head on collision', 'takkar'),
    inputs: [
      pos('m1', 'Mass 1', 'kg', 2, { max: 1e12 }), num('u1', 'Initial velocity 1', 'm/s', 3, { min: -1e8, max: 1e8 }),
      pos('m2', 'Mass 2', 'kg', 1, { max: 1e12 }), num('u2', 'Initial velocity 2', 'm/s', 0, { min: -1e8, max: 1e8 }),
      sel('type', 'Collision type', [['elastic', 'Perfectly elastic (e = 1)'], ['inelastic', 'Perfectly inelastic (stick together, e = 0)'], ['partial', 'Partially elastic (enter e)']]),
      num('e', 'Coefficient of restitution e', '', 0.5, { min: 0, max: 1 }),
    ],
    compute({ m1, u1, m2, u2, type, e }) {
      if (u1 <= u2) fail('Body 1 must be faster than body 2 (u₁ > u₂) for a collision; take the +direction along u₁');
      const k = type === 'elastic' ? 1 : type === 'inelastic' ? 0 : e;
      const r = collide(m1, u1, m2, u2, k);
      return [
        { label: 'Final velocity v₁', value: r.v1, unit: 'm/s' },
        { label: 'Final velocity v₂', value: r.v2, unit: 'm/s' },
        { label: 'Total momentum (conserved)', value: r.p, unit: 'kg·m/s' },
        { label: 'Kinetic energy before', value: r.ke0, unit: 'J' },
        { label: 'Kinetic energy after', value: r.ke1, unit: 'J' },
        { label: 'Kinetic energy lost', value: r.loss, unit: 'J' },
        { label: 'Fraction of KE lost', value: (r.loss / r.ke0) * 100, fmt: 'pct' },
      ];
    },
    formula: 'v₁ = [m₁u₁ + m₂u₂ − m₂e(u₁ − u₂)] / (m₁ + m₂)\nv₂ = [m₁u₁ + m₂u₂ + m₁e(u₁ − u₂)] / (m₁ + m₂)\nElastic, equal masses: velocities are exchanged',
  },
  {
    id: 'coefficient-of-restitution', name: 'Coefficient of restitution calculator', type: 'calc', group: 'Work, energy and power',
    desc: 'Coefficient of restitution from velocities before and after impact, or from drop and bounce heights, with bounce series.',
    keywords: kw(11, 'coefficient of restitution', 'restitution', 'bounce height', 'ball bounce', 'elasticity of collision', 'newton experimental law'),
    inputs: [
      sel('mode', 'From', [['height', 'Drop and bounce heights'], ['vel', 'Velocities before and after']]),
      pos('h1', 'Drop height', 'm', 2, { max: 1e6 }), num('h2', 'Bounce height', 'm', 1.28, { min: 0, max: 1e6 }),
      num('u1', 'u₁ (before)', 'm/s', 4, { min: -1e8, max: 1e8 }), num('u2', 'u₂ (before)', 'm/s', 0, { min: -1e8, max: 1e8 }),
      num('v1', 'v₁ (after)', 'm/s', 1, { min: -1e8, max: 1e8 }), num('v2', 'v₂ (after)', 'm/s', 3, { min: -1e8, max: 1e8 }),
      gravityInput,
    ],
    compute({ mode, h1, h2, u1, u2, v1, v2, g }) {
      if (mode === 'vel') {
        if (u1 === u2) fail('Approach speed u₁ − u₂ cannot be zero');
        const e = (v2 - v1) / (u1 - u2);
        return [
          { label: 'Coefficient of restitution e', value: e, fmt: 4, hint: e > 1 ? 'e > 1: energy was added (explosive)' : e < 0 ? 'negative: bodies pass through each other — check signs' : e === 1 ? 'perfectly elastic' : e === 0 ? 'perfectly inelastic' : 'inelastic' },
          { label: 'Velocity of separation', value: v2 - v1, unit: 'm/s' },
          { label: 'Velocity of approach', value: u1 - u2, unit: 'm/s' },
        ];
      }
      if (h2 > h1) fail('Bounce height cannot exceed drop height for a passive ball');
      const e = Math.sqrt(h2 / h1);
      const v0 = Math.sqrt(2 * g * h1);
      const rows = [
        { label: 'Coefficient of restitution e', value: e, fmt: 4 },
        { label: 'Impact speed', value: v0, unit: 'm/s' },
        { label: 'Rebound speed', value: e * v0, unit: 'm/s' },
      ];
      if (e < 1) {
        rows.push(
          { label: 'Total distance until rest', value: (h1 * (1 + e * e)) / (1 - e * e), unit: 'm' },
          { label: 'Total time until rest', value: Math.sqrt((2 * h1) / g) * ((1 + e) / (1 - e)), unit: 's' },
        );
      }
      return {
        rows,
        table: { head: ['Bounce', 'Height after bounce (m)'], rows: Array.from({ length: 8 }, (_, i) => [i + 1, h1 * e ** (2 * (i + 1))]) },
      };
    },
    formula: 'e = (v₂ − v₁)/(u₁ − u₂) = separation speed / approach speed\nBall on floor: e = √(h₂/h₁), hₙ = e²ⁿ·h₁, total distance = h(1 + e²)/(1 − e²)',
  },
  (() => {
    // [id, label, I/M as a function of R, L, b, through centre of mass?]
    const BODIES_MOI = [
      ['ring', 'Ring about its axis', (R) => R * R, 'MR²', true],
      ['ring-dia', 'Ring about a diameter', (R) => (R * R) / 2, '½MR²', true],
      ['disc', 'Disc / solid cylinder about its axis', (R) => (R * R) / 2, '½MR²', true],
      ['disc-dia', 'Disc about a diameter', (R) => (R * R) / 4, '¼MR²', true],
      ['hollow-cyl', 'Thin hollow cylinder about its axis', (R) => R * R, 'MR²', true],
      ['cyl-perp', 'Solid cylinder about central perpendicular axis', (R, L) => (R * R) / 4 + (L * L) / 12, 'M(R²/4 + L²/12)', true],
      ['sphere', 'Solid sphere about a diameter', (R) => (2 * R * R) / 5, '⅖MR²', true],
      ['shell', 'Thin spherical shell about a diameter', (R) => (2 * R * R) / 3, '⅔MR²', true],
      ['rod', 'Thin rod about its centre (⊥)', (R, L) => (L * L) / 12, 'ML²/12', true],
      ['rod-end', 'Thin rod about one end (⊥)', (R, L) => (L * L) / 3, 'ML²/3', false],
      ['plate', 'Rectangular plate about centre (⊥ to plate)', (R, L, b) => (L * L + b * b) / 12, 'M(a² + b²)/12', true],
    ];
    return {
      id: 'moment-of-inertia-bodies', name: 'Moment of inertia of standard bodies', type: 'calc', group: 'Circular and rotational motion',
      desc: 'Moment of inertia and radius of gyration of a ring, disc, cylinder, sphere, rod or plate, with the parallel-axis theorem.',
      keywords: kw(11, 'moment of inertia', 'radius of gyration', 'parallel axis theorem', 'perpendicular axis theorem', 'rotational inertia', 'ring disc sphere', 'jadatva aghurn'),
      inputs: [
        sel('body', 'Body and axis', BODIES_MOI.map(([id, label]) => [id, label]), 'disc'),
        pos('m', 'Mass M', 'kg', 2, { max: 1e12 }),
        pos('r', 'Radius R', 'm', 0.5, { max: 1e6 }),
        pos('l', 'Length L / side a', 'm', 1, { max: 1e6 }),
        pos('b', 'Side b (plate)', 'm', 0.5, { max: 1e6 }),
        num('d', 'Shift axis parallel by d', 'm', 0, { min: 0, max: 1e6, help: 'Parallel-axis theorem: I = I_cm + Md²' }),
      ],
      compute({ body, m, r, l, b, d }) {
        const [, label, f, text, cm] = BODIES_MOI.find((x) => x[0] === body);
        if (!cm && d > 0) fail('The parallel-axis theorem needs an axis through the centre of mass — use “rod about its centre” and d = L/2');
        const I0 = m * f(r, l, b);
        const I = I0 + m * d * d;
        return {
          rows: [
            { label: d > 0 ? 'Moment of inertia about shifted axis' : 'Moment of inertia', value: I, unit: 'kg·m²' },
            d > 0 && { label: 'About the original axis', value: I0, unit: 'kg·m²' },
            { label: 'Radius of gyration k', value: Math.sqrt(I / m), unit: 'm' },
            { label: 'Formula', value: `${label}: I = ${text}${d > 0 ? ' + Md²' : ''}` },
          ],
          table: { head: ['Body and axis', 'Formula', 'I (kg·m²)'], rows: BODIES_MOI.map(([, lb, fn, t]) => [lb, t, m * fn(r, l, b)]) },
        };
      },
      formula: 'Parallel axis: I = I_cm + Md²;  perpendicular axis (lamina): I_z = I_x + I_y\nk = √(I/M)',
    };
  })(),
  {
    id: 'torque-angular-momentum', name: 'Torque, angular momentum and rotational KE', type: 'calc', group: 'Circular and rotational motion',
    desc: 'Torque τ = rF sin θ, angular acceleration, angular momentum L = Iω and rotational kinetic energy ½Iω².',
    keywords: kw(11, 'torque', 'moment of force', 'angular momentum', 'rotational kinetic energy', 'angular acceleration', 'rotational motion', 'bal aghurn'),
    inputs: [
      pos('r', 'Lever arm distance r', 'm', 0.5, { max: 1e6 }),
      num('f', 'Force F', 'N', 20, { min: 0, max: 1e12 }),
      num('th', 'Angle between r and F', '°', 90, { min: 0, max: 180 }),
      pos('i', 'Moment of inertia I', 'kg·m²', 2, { max: 1e12 }),
      num('w', 'Angular velocity ω', 'rad/s', 10, { min: 0, max: 1e8 }),
    ],
    compute({ r, f, th, i, w }) {
      const tau = r * f * Math.sin(rad(th));
      const t = Math.abs(tau) < 1e-12 ? 0 : tau;
      return [
        { label: 'Torque τ', value: t, unit: 'N·m' },
        { label: 'Angular acceleration α = τ/I', value: t / i, unit: 'rad/s²' },
        { label: 'Angular momentum L = Iω', value: i * w, unit: 'kg·m²/s' },
        { label: 'Rotational kinetic energy', value: 0.5 * i * w * w, unit: 'J' },
        { label: 'Speed', value: (w * 60) / (2 * Math.PI), unit: 'rpm' },
        t > 0 && { label: 'Time to reach ω from rest', value: (i * w) / t, unit: 's' },
        { label: 'Power at ω (τω)', value: t * w, unit: 'W' },
      ];
    },
    formula: 'τ = r F sin θ;  α = τ / I;  L = Iω;  KE_rot = ½Iω²;  P = τω',
  },
  (() => {
    const SHAPES = [['ring', 'Ring / thin hollow cylinder', 1], ['disc', 'Disc / solid cylinder', 0.5], ['sphere', 'Solid sphere', 0.4], ['shell', 'Hollow sphere (shell)', 2 / 3]];
    const roll = (beta, g, th, h) => {
      const a = (g * Math.sin(rad(th))) / (1 + beta);
      const s = h / Math.sin(rad(th));
      return { a, v: Math.sqrt((2 * g * h) / (1 + beta)), t: Math.sqrt((2 * s) / a), s };
    };
    return {
      id: 'rolling-on-incline', name: 'Rolling down an incline calculator', type: 'calc', group: 'Circular and rotational motion',
      desc: 'Acceleration, speed at the bottom and time for a ring, disc, cylinder or sphere rolling without slipping down a slope.',
      keywords: kw(11, 'rolling motion', 'rolling without slipping', 'inclined plane', 'ring disc sphere race', 'k2/r2', 'rolling acceleration', 'minimum friction'),
      inputs: [
        sel('shape', 'Body', [...SHAPES.map(([id, l]) => [id, l]), ['custom', 'Custom k²/R²']], 'sphere'),
        num('beta', 'Custom k²/R²', '', 0.5, { min: 0, max: 10 }),
        num('th', 'Incline angle', '°', 30, { gt: 0, lt: 90 }),
        pos('h', 'Vertical height of the slope', 'm', 2, { max: 1e6 }),
        gravityInput,
      ],
      compute({ shape, beta, th, h, g }) {
        const b = shape === 'custom' ? beta : SHAPES.find((s) => s[0] === shape)[2];
        const r = roll(b, g, th, h);
        return {
          rows: [
            { label: 'Acceleration down the slope', value: r.a, unit: 'm/s²' },
            { label: 'Speed at the bottom', value: r.v, unit: 'm/s' },
            { label: 'Time to roll down', value: r.t, unit: 's' },
            { label: 'Slope length', value: r.s, unit: 'm' },
            { label: 'Minimum μ for rolling without slipping', value: (Math.tan(rad(th)) * b) / (1 + b), fmt: 4 },
            { label: 'Share of KE that is rotational', value: (b / (1 + b)) * 100, fmt: 'pct' },
          ],
          table: {
            head: ['Body', 'k²/R²', 'a (m/s²)', 'v at bottom (m/s)', 'Time (s)'],
            rows: [...SHAPES.map(([, l, k]) => [l, k, ...Object.values(roll(k, g, th, h)).slice(0, 3)]), ['Sliding block (no friction)', 0, ...Object.values(roll(0, g, th, h)).slice(0, 3)]],
          },
        };
      },
      formula: 'a = g sin θ / (1 + k²/R²);  v = √(2gh / (1 + k²/R²))\nμ_min = tan θ · (k²/R²) / (1 + k²/R²)',
      note: 'The body with the smallest k²/R² (solid sphere) reaches the bottom first.',
    };
  })(),
  {
    id: 'simple-harmonic-motion', name: 'Simple harmonic motion calculator', type: 'calc', group: 'Oscillations and waves',
    desc: 'Displacement, velocity, acceleration and energies at time t in SHM x = A cos(ωt + φ), for a given period or spring–mass system.',
    keywords: kw(11, 'simple harmonic motion', 'shm', 'oscillations', 'spring mass system', 'time period', 'angular frequency', 'phase', 'saral aavart gati'),
    inputs: [
      pos('a', 'Amplitude A', 'm', 0.05, { max: 1e6 }),
      sel('src', 'Period from', [['k', 'Spring constant and mass'], ['T', 'Given period T']]),
      pos('k', 'Spring constant k', 'N/m', 200, { max: 1e12 }),
      pos('m', 'Mass m', 'kg', 0.5, { max: 1e12 }),
      pos('T', 'Period T', 's', 1, { max: 1e8 }),
      num('phi', 'Initial phase φ', '°', 0, { min: -360, max: 360 }),
      num('t', 'Time t', 's', 0.1, { min: 0, max: 1e8 }),
    ],
    compute({ a, src, k, m, T, phi, t }) {
      const w = src === 'k' ? Math.sqrt(k / m) : (2 * Math.PI) / T;
      const per = (2 * Math.PI) / w;
      const state = (tt) => {
        const ph = w * tt + rad(phi);
        const x = a * Math.cos(ph);
        return { x, v: -a * w * Math.sin(ph), acc: -w * w * x };
      };
      const s = state(t);
      const E = 0.5 * m * w * w * a * a;
      const ke = 0.5 * m * s.v * s.v;
      return {
        rows: [
          { label: 'Displacement x', value: s.x, unit: 'm' },
          { label: 'Velocity v', value: s.v, unit: 'm/s' },
          { label: 'Acceleration a', value: s.acc, unit: 'm/s²' },
          { label: 'Period T', value: per, unit: 's' },
          { label: 'Frequency', value: 1 / per, unit: 'Hz' },
          { label: 'Angular frequency ω', value: w, unit: 'rad/s' },
          { label: 'Maximum speed Aω', value: a * w, unit: 'm/s' },
          { label: 'Maximum acceleration Aω²', value: a * w * w, unit: 'm/s²' },
          { label: 'Total energy ½mω²A²', value: E, unit: 'J' },
          { label: 'Kinetic energy at t', value: ke, unit: 'J' },
          { label: 'Potential energy at t', value: E - ke, unit: 'J' },
        ],
        table: { head: ['t (s)', 'x (m)', 'v (m/s)', 'a (m/s²)'], rows: Array.from({ length: 9 }, (_, i) => { const tt = (i * per) / 8; const q = state(tt); return [tt, q.x, q.v, q.acc]; }) },
      };
    },
    formula: 'x = A cos(ωt + φ);  v = −Aω sin(ωt + φ);  a = −ω²x\nSpring: ω = √(k/m), T = 2π√(m/k);  E = ½mω²A² = ½kA²',
    note: 'Mass is used for the energies (and for ω in spring mode).',
  },
  {
    id: 'spring-combination', name: 'Springs in series and parallel', type: 'calc', group: 'Oscillations and waves',
    desc: 'Effective spring constant of springs joined in series or parallel, with the oscillation period of an attached mass.',
    keywords: kw(11, 'spring combination', 'springs in series', 'springs in parallel', 'effective spring constant', 'equivalent k', 'spring mass period'),
    inputs: [
      { id: 'list', label: 'Spring constants (N/m)', type: 'textarea', value: '100, 200', maxLength: 2000, placeholder: '100, 200, 300' },
      sel('conn', 'Connection', [['series', 'Series (end to end)'], ['parallel', 'Parallel (side by side)']]),
      opt('m', 'Attached mass', 'kg', 1, { gt: 0, max: 1e12 }),
    ],
    compute({ list, conn, m }) {
      const ks = parseList(list, { label: 'Spring constants' });
      if (ks.length > 100) fail('Enter at most 100 springs');
      if (ks.some((k) => k <= 0)) fail('Spring constants must be positive');
      const k = conn === 'series' ? 1 / ks.reduce((a, x) => a + 1 / x, 0) : ks.reduce((a, x) => a + x, 0);
      return [
        { label: 'Effective spring constant', value: k, unit: 'N/m' },
        m != null && { label: 'Period with mass', value: 2 * Math.PI * Math.sqrt(m / k), unit: 's' },
        m != null && { label: 'Frequency', value: 1 / (2 * Math.PI * Math.sqrt(m / k)), unit: 'Hz' },
        { label: 'Springs', value: ks.length, fmt: 'int' },
      ];
    },
    formula: 'Series: 1/k = 1/k₁ + 1/k₂ + …;  Parallel: k = k₁ + k₂ + …;  T = 2π√(m/k)',
    note: 'Cutting a spring into n equal parts makes each part n times stiffer.',
  },
  {
    id: 'gravity-height-depth', name: 'Acceleration due to gravity at height and depth', type: 'calc', group: 'Gravitation',
    desc: 'Variation of g with altitude above, or depth below, the Earth’s surface (exact and approximate formulas) and the weight there.',
    keywords: kw(11, 'variation of g', 'g at height', 'g at depth', 'acceleration due to gravity', 'gravitation', 'weight at altitude', 'gurutvakarshan'),
    inputs: [
      sel('mode', 'Location', [['height', 'Height above surface'], ['depth', 'Depth below surface']]),
      num('x', 'Height or depth', 'km', 32, { min: 0, max: 1e7 }),
      pos('g0', 'Surface g', 'm/s²', 9.8, { max: 1000 }),
      pos('re', 'Planet radius R', 'km', 6400, { max: 1e7, help: 'NCERT uses 6400 km; mean Earth radius 6371 km' }),
      opt('m', 'Mass (for weight)', 'kg', 60, { gt: 0, max: 1e12 }),
    ],
    compute({ mode, x, g0, re, m }) {
      let g;
      let approx;
      if (mode === 'height') {
        g = g0 * (re / (re + x)) ** 2;
        approx = g0 * (1 - (2 * x) / re);
      } else {
        if (x > re) fail('Depth cannot exceed the planet’s radius');
        g = g0 * (1 - x / re);
        approx = g;
      }
      return [
        { label: 'g there', value: g, unit: 'm/s²' },
        mode === 'height' && { label: 'Approximation g(1 − 2h/R) (h ≪ R)', value: approx, unit: 'm/s²' },
        { label: 'Decrease in g', value: ((g0 - g) / g0) * 100, fmt: 'pct' },
        m != null && { label: 'Weight there', value: m * g, unit: 'N' },
        m != null && { label: 'Weight at surface', value: m * g0, unit: 'N' },
      ];
    },
    formula: 'Height: g_h = g·R²/(R + h)² ≈ g(1 − 2h/R)\nDepth: g_d = g(1 − d/R)  (zero at the centre)',
  },
  {
    id: 'kepler-third-law', name: 'Kepler’s third law calculator', type: 'calc', group: 'Gravitation',
    desc: 'Orbital period from semi-major axis (or the reverse) around the Sun, Earth or any body, incl. the geostationary orbit check.',
    keywords: kw(11, 'kepler third law', 'law of periods', 't2 r3', 'orbital period', 'semi major axis', 'geostationary orbit height', 'satellite', 'planetary motion'),
    inputs: [
      sel('body', 'Central body', [...bodyOptions((b) => ['sun', 'earth', 'jupiter', 'mars', 'moon'].includes(b.id)), ['custom', 'Custom mass']], 'sun'),
      pos('mass', 'Custom mass', 'kg', 5.9722e24, { max: 1e45 }),
      sel('find', 'Find', [['T', 'Period from semi-major axis'], ['a', 'Semi-major axis from period']]),
      pos('a', 'Semi-major axis a', 'km', 227.9e6, { max: 1e15, help: '1 AU = 149 597 870.7 km' }),
      pos('T', 'Period T', 'days', 0.99726958, { max: 1e12, help: 'Sidereal day = 0.99726958 d (geostationary)' }),
    ],
    compute({ body, mass, find, a, T }) {
      const b = body === 'custom' ? { mass, radius: null } : bodyById(body);
      const mu = G * b.mass;
      const aM = find === 'T' ? a * 1000 : Math.cbrt((mu * (T * 86400) ** 2) / (4 * Math.PI ** 2));
      const TS = find === 'T' ? 2 * Math.PI * Math.sqrt(aM ** 3 / mu) : T * 86400;
      return [
        find === 'T' ? { label: 'Orbital period', value: TS / 86400, unit: 'days' } : { label: 'Semi-major axis', value: aM / 1000, unit: 'km' },
        { label: 'Period', value: TS / 31557600, unit: 'years' },
        { label: 'Period', value: humanDuration(TS) },
        { label: 'Semi-major axis', value: aM / 149597870700, unit: 'AU' },
        b.radius && { label: 'Altitude above surface (circular orbit)', value: aM / 1000 - b.radius, unit: 'km' },
        { label: 'Mean orbital speed', value: (2 * Math.PI * aM) / TS / 1000, unit: 'km/s' },
        { label: 'T²/a³', value: TS ** 2 / aM ** 3, unit: 's²/m³' },
      ];
    },
    formula: 'T² = (4π² / GM)·a³  (G = 6.6743 × 10⁻¹¹ N·m²/kg²)\nFor the Sun: T(years)² ≈ a(AU)³',
    note: 'Assumes the orbiting body’s mass is negligible. Geostationary: T = 1 sidereal day → a ≈ 42 164 km, altitude ≈ 35 786 km.',
  },
  {
    id: 'banking-of-roads', name: 'Banking of roads calculator', type: 'calc', group: 'Circular and rotational motion',
    desc: 'Optimum speed and maximum/minimum safe speeds on a banked curve with friction, and the ideal banking angle for a speed.',
    keywords: kw(11, 'banking of roads', 'banked curve', 'banking angle', 'maximum safe speed', 'circular motion', 'race track', 'superelevation'),
    inputs: [
      pos('r', 'Radius of the curve', 'm', 300, { max: 1e7 }),
      num('th', 'Banking angle θ', '°', 15, { min: 0, lt: 90 }),
      num('mu', 'Coefficient of friction μ', '', 0.2, { min: 0, max: 5 }),
      opt('v', 'Design speed (for ideal angle)', 'km/h', 60, { gt: 0, max: 1e5 }),
      gravityInput,
    ],
    compute({ r, th, mu, v, g }) {
      const t = Math.tan(rad(th));
      const v0 = Math.sqrt(r * g * t);
      const vmax = 1 - mu * t > 1e-12 ? Math.sqrt((r * g * (mu + t)) / (1 - mu * t)) : null;
      const vmin = t > mu ? Math.sqrt((r * g * (t - mu)) / (1 + mu * t)) : 0;
      return [
        { label: 'Optimum speed (no friction needed)', value: v0, unit: 'm/s' },
        { label: 'Optimum speed', value: v0 * 3.6, unit: 'km/h' },
        vmax == null ? { label: 'Maximum safe speed', value: 'No upper limit (μ·tan θ ≥ 1)' } : { label: 'Maximum safe speed', value: vmax, unit: 'm/s', hint: `${sig(vmax * 3.6, 4)} km/h` },
        { label: 'Minimum speed (to not slide down)', value: vmin, unit: 'm/s' },
        { label: 'Max speed on a flat road √(μrg)', value: Math.sqrt(mu * r * g), unit: 'm/s' },
        v != null && { label: 'Ideal banking angle for design speed', value: deg(Math.atan((v / 3.6) ** 2 / (r * g))), unit: '°', fmt: 2 },
      ];
    },
    formula: 'v₀ = √(rg tan θ)\nv_max = √[rg(μ + tan θ)/(1 − μ tan θ)],  v_min = √[rg(tan θ − μ)/(1 + μ tan θ)]\nIdeal angle: tan θ = v²/(rg)',
  },
  {
    id: 'conical-pendulum', name: 'Conical pendulum calculator', type: 'calc', group: 'Circular and rotational motion',
    desc: 'Period, speed, radius and string tension of a conical pendulum from its string length and cone half-angle.',
    keywords: kw(11, 'conical pendulum', 'circular motion', 'string tension', 'horizontal circle', 'period of conical pendulum'),
    inputs: [
      pos('l', 'String length L', 'm', 1, { max: 1e6 }),
      num('th', 'Angle with vertical θ', '°', 60, { gt: 0, lt: 90 }),
      pos('m', 'Bob mass', 'kg', 0.2, { max: 1e9 }),
      gravityInput,
    ],
    compute({ l, th, m, g }) {
      const r = l * Math.sin(rad(th));
      const h = l * Math.cos(rad(th));
      const T = 2 * Math.PI * Math.sqrt(h / g);
      return [
        { label: 'Period', value: T, unit: 's' },
        { label: 'Speed of bob', value: (2 * Math.PI * r) / T, unit: 'm/s' },
        { label: 'Radius of circle', value: r, unit: 'm' },
        { label: 'Height of cone (L cos θ)', value: h, unit: 'm' },
        { label: 'String tension', value: (m * g) / Math.cos(rad(th)), unit: 'N' },
        { label: 'Centripetal force', value: m * g * Math.tan(rad(th)), unit: 'N' },
        { label: 'Angular speed', value: (2 * Math.PI) / T, unit: 'rad/s' },
      ];
    },
    formula: 'T = 2π√(L cos θ / g);  r = L sin θ;  tension = mg / cos θ;  tan θ = v²/(rg)',
  },
  // ---------- Properties of matter ----------
  solver({
    id: 'youngs-modulus-calculator', name: 'Young’s modulus calculator (wire / rod)', group: 'Elasticity',
    desc: 'Young’s modulus, load or extension of a wire or rod from its length and diameter, with stress, strain and stored energy.',
    keywords: kw(11, 'youngs modulus', 'young modulus', 'elasticity', 'stress', 'strain', 'extension of wire', 'searle', 'mechanical properties of solids', 'hookes law'),
    vars: [pos('dl', 'Extension ΔL', 'mm', 1.59, { max: 1e6 }), pos('Y', 'Young’s modulus Y', 'GPa', 200, { max: 1e4 }), pos('F', 'Load force F', 'N', 100000, { max: 1e12, help: 'For a hanging mass F = mg' })],
    params: [pos('L', 'Original length L', 'm', 1, { max: 1e6 }), pos('d', 'Diameter', 'mm', 20, { max: 1e6 })],
    solve: {
      dl: ({ F, L, d, Y }) => ((F * L) / ((Math.PI * (d / 2000) ** 2) * Y * 1e9)) * 1000,
      Y: ({ F, L, d, dl }) => (F * L) / ((Math.PI * (d / 2000) ** 2) * (dl / 1000)) / 1e9,
      F: ({ Y, L, d, dl }) => (Y * 1e9 * Math.PI * (d / 2000) ** 2 * (dl / 1000)) / L,
    },
    extra: ({ F, L, d, dl }) => {
      const A = Math.PI * (d / 2000) ** 2;
      return [
        { label: 'Stress F/A', value: F / A, unit: 'Pa', fmt: 'sci' },
        { label: 'Strain ΔL/L', value: dl / 1000 / L, fmt: 'sci' },
        { label: 'Strain', value: (dl / 10 / L), fmt: 'pct' },
        { label: 'Cross-section area', value: A * 1e6, unit: 'mm²' },
        { label: 'Elastic energy stored ½FΔL', value: 0.5 * F * (dl / 1000), unit: 'J' },
      ];
    },
    formula: 'Y = stress / strain = (F/A) / (ΔL/L) = FL / (AΔL),  A = πd²/4',
    note: 'Valid within the elastic (Hooke’s law) limit. Steel ≈ 200 GPa, copper ≈ 110–120 GPa, aluminium ≈ 70 GPa.',
  }),
  solver({
    id: 'bulk-modulus-calculator', name: 'Bulk modulus calculator', group: 'Elasticity',
    desc: 'Bulk modulus B = −ΔP / (ΔV/V): solve for modulus, pressure change or fractional volume change, with compressibility.',
    keywords: kw(11, 'bulk modulus', 'compressibility', 'volume strain', 'hydraulic stress', 'mechanical properties of solids', 'water compression'),
    vars: [pos('dv', 'Volume decrease ΔV/V', '%', 1.34, { max: 100 }), pos('B', 'Bulk modulus B', 'GPa', 2.2, { max: 1e4 }), pos('p', 'Pressure increase ΔP', 'MPa', 29.4, { max: 1e9 })],
    solve: { dv: ({ p, B }) => (p / 1000 / B) * 100, B: ({ p, dv }) => p / 1000 / (dv / 100), p: ({ B, dv }) => B * 1000 * (dv / 100) },
    extra: ({ B, dv }) => [
      { label: 'Compressibility 1/B', value: 1 / (B * 1e9), unit: '1/Pa', fmt: 'sci' },
      { label: 'Density increase', value: (1 / (1 - dv / 100) - 1) * 100, fmt: 'pct' },
    ],
    formula: 'B = −ΔP / (ΔV/V);  compressibility k = 1/B\nPressure at depth h: ΔP = hρg',
    note: 'Water ≈ 2.2 GPa, steel ≈ 160 GPa, air (isothermal at 1 atm) ≈ 1.0 × 10⁻⁴ GPa.',
  }),
  solver({
    id: 'shear-modulus-calculator', name: 'Shear modulus (modulus of rigidity) calculator', group: 'Elasticity',
    desc: 'Modulus of rigidity G = shear stress / shear strain; solve for G, tangential force or sideways displacement of a block.',
    keywords: kw(11, 'shear modulus', 'modulus of rigidity', 'shearing stress', 'shear strain', 'torsion', 'mechanical properties of solids'),
    vars: [pos('dx', 'Sideways displacement Δx', 'mm', 0.16, { max: 1e6 }), pos('G', 'Shear modulus G', 'GPa', 5.6, { max: 1e4 }), pos('F', 'Tangential force F', 'N', 90000, { max: 1e12 })],
    params: [pos('A', 'Area of the face the force acts on', 'm²', 0.05, { max: 1e6 }), pos('h', 'Height (perpendicular to the force)', 'm', 0.5, { max: 1e6 })],
    solve: {
      dx: ({ F, A, h, G }) => ((F / A) / (G * 1e9)) * h * 1000,
      G: ({ F, A, h, dx }) => (F / A) / (dx / 1000 / h) / 1e9,
      F: ({ G, A, h, dx }) => G * 1e9 * (dx / 1000 / h) * A,
    },
    extra: ({ F, A, h, dx }) => [
      { label: 'Shear stress F/A', value: F / A, unit: 'Pa', fmt: 'sci' },
      { label: 'Shear strain Δx/h', value: dx / 1000 / h, fmt: 'sci' },
      { label: 'Shear angle θ', value: deg(Math.atan(dx / 1000 / h)), unit: '°' },
    ],
    formula: 'G = (F/A) / (Δx/h) = (F/A) / θ',
    note: 'Lead ≈ 5.6 GPa, aluminium ≈ 25 GPa, steel ≈ 80 GPa.',
  }),
  solver({
    id: 'stokes-terminal-velocity', name: 'Stokes’ law and terminal velocity calculator', group: 'Fluid mechanics',
    desc: 'Terminal velocity of a small sphere in a viscous fluid by Stokes’ law, or the viscosity or radius from the others.',
    keywords: kw(11, 'stokes law', 'terminal velocity', 'viscosity', 'viscous drag', 'falling ball viscometer', 'rain drop speed', 'mechanical properties of fluids'),
    vars: [pos('v', 'Terminal velocity', 'cm/s', 6.5, { max: 1e8 }), pos('eta', 'Viscosity η', 'Pa·s', 0.99, { max: 1e8 }), pos('r', 'Sphere radius', 'mm', 2, { max: 1e6 })],
    params: [pos('rho', 'Sphere density', 'kg/m³', 8900, { max: 1e6 }), num('sigma', 'Fluid density', 'kg/m³', 1500, { min: 0, max: 1e6 }), gravityInput],
    solve: {
      v: ({ r, rho, sigma, g, eta }) => ((2 * (r / 1000) ** 2 * (rho - sigma) * g) / (9 * eta)) * 100,
      eta: ({ r, rho, sigma, g, v }) => (2 * (r / 1000) ** 2 * (rho - sigma) * g) / (9 * (v / 100)),
      r: ({ eta, v, rho, sigma, g }) => Math.sqrt((9 * eta * (v / 100)) / (2 * (rho - sigma) * g)) * 1000,
    },
    extra: ({ v, eta, r, sigma }) => {
      const re = (sigma * (v / 100) * (2 * r / 1000)) / eta;
      return [
        { label: 'Viscous drag at terminal velocity 6πηrv', value: 6 * Math.PI * eta * (r / 1000) * (v / 100), unit: 'N', fmt: 'sci' },
        { label: 'Reynolds number', value: re, hint: re < 1 ? 'Stokes’ law valid' : 'Re > 1: Stokes’ law is only approximate' },
      ];
    },
    formula: 'v_t = 2r²(ρ − σ)g / (9η);  drag F = 6πηrv',
    note: 'The sphere must be denser than the fluid; for a lighter sphere it rises at the same speed.',
  }),
  {
    id: 'poiseuille-flow', name: 'Poiseuille’s law flow rate calculator', type: 'calc', group: 'Fluid mechanics',
    desc: 'Volume flow rate of viscous laminar flow through a narrow tube (Poiseuille), with mean speed and Reynolds number.',
    keywords: kw(11, 'poiseuille', 'poiseuille equation', 'viscous flow', 'flow through capillary', 'laminar flow rate', 'hagen poiseuille'),
    inputs: [
      pos('dp', 'Pressure difference', 'Pa', 1000, { max: 1e12 }),
      pos('r', 'Tube radius', 'mm', 1, { max: 1e5 }),
      pos('l', 'Tube length', 'm', 1, { max: 1e6 }),
      pos('eta', 'Viscosity η', 'Pa·s', 0.001, { max: 1e8, help: 'Water at 20 °C ≈ 0.001, blood ≈ 0.003–0.004' }),
      pos('rho', 'Fluid density', 'kg/m³', 1000, { max: 1e6 }),
    ],
    compute({ dp, r, l, eta, rho }) {
      const R = r / 1000;
      const Q = (Math.PI * dp * R ** 4) / (8 * eta * l);
      const vm = Q / (Math.PI * R * R);
      const re = (rho * vm * 2 * R) / eta;
      return [
        { label: 'Flow rate Q', value: Q, unit: 'm³/s', fmt: 'sci' },
        { label: 'Flow rate', value: Q * 1e6, unit: 'mL/s' },
        { label: 'Flow rate', value: Q * 6e4, unit: 'L/min' },
        { label: 'Mean speed', value: vm, unit: 'm/s' },
        { label: 'Centre-line speed (2 × mean)', value: 2 * vm, unit: 'm/s' },
        { label: 'Reynolds number', value: re, hint: re < 2000 ? 'laminar — formula valid' : 'turbulent — formula not valid' },
      ];
    },
    formula: 'Q = πΔP r⁴ / (8ηL)  (laminar flow only)',
  },
  {
    id: 'reynolds-number', name: 'Reynolds number calculator', type: 'calc', group: 'Fluid mechanics',
    desc: 'Reynolds number Re = ρvD/η of a flow and whether it is streamline (laminar), transitional or turbulent, plus critical speed.',
    keywords: kw(11, 'reynolds number', 'laminar', 'turbulent', 'streamline flow', 'critical velocity', 'flow regime', 'mechanical properties of fluids'),
    inputs: [
      pos('rho', 'Fluid density ρ', 'kg/m³', 1000, { max: 1e6 }),
      opt('v', 'Flow speed v', 'm/s', '', { min: 0, max: 1e6, help: 'Leave blank to use the flow rate' }),
      opt('q', 'or Flow rate', 'L/min', 0.48, { min: 0, max: 1e9 }),
      pos('d', 'Pipe diameter D', 'cm', 1.25, { max: 1e6 }),
      pos('eta', 'Viscosity η', 'Pa·s', 0.001, { max: 1e8 }),
    ],
    compute({ rho, v, q, d, eta }) {
      if (v == null && q == null) fail('Enter the flow speed or the flow rate');
      const D = d / 100;
      const speed = v ?? q / 6e4 / (Math.PI * (D / 2) ** 2);
      const re = (rho * speed * D) / eta;
      const regime = re < 2000 ? 'Laminar (streamline)' : re <= 4000 ? 'Transitional' : 'Turbulent';
      return [
        { label: 'Reynolds number Re', value: re },
        { label: 'Flow regime (pipe)', value: regime },
        { label: 'Flow speed', value: speed, unit: 'm/s' },
        { label: 'Critical speed for Re = 2000', value: (2000 * eta) / (rho * D), unit: 'm/s' },
      ];
    },
    formula: 'Re = ρvD/η;  v = Q / (πD²/4)\nRe < 2000 laminar; 2000–4000 transitional; > 4000 turbulent',
    note: 'NCERT: Re < 1000 streamline, Re > 2000 turbulent; engineering pipe practice often uses 2300/4000.',
  },
  solver({
    id: 'capillary-rise', name: 'Capillary rise calculator', group: 'Fluid mechanics',
    desc: 'Height of liquid rise (or fall) in a capillary tube from surface tension, contact angle and bore radius: h = 2T cos θ / (rρg).',
    keywords: kw(11, 'capillary rise', 'capillarity', 'surface tension', 'angle of contact', 'jurins law', 'ascent formula', 'mercury depression'),
    vars: [num('h', 'Rise height h', 'cm', 2.97, { min: -1e6, max: 1e6, help: 'Negative = depression (θ > 90°)' }), pos('T', 'Surface tension T', 'N/m', 0.0728, { max: 100 }), pos('r', 'Capillary radius r', 'mm', 0.5, { max: 1e4 })],
    params: [num('th', 'Contact angle θ', '°', 0, { min: 0, max: 180, help: 'Water–glass ≈ 0°, mercury–glass ≈ 140°' }), pos('rho', 'Liquid density', 'kg/m³', 1000, { max: 1e6 }), gravityInput],
    solve: {
      h: ({ T, th, r, rho, g }) => ((2 * T * Math.cos(rad(th))) / ((r / 1000) * rho * g)) * 100,
      T: ({ h, r, rho, g, th }) => ((h / 100) * (r / 1000) * rho * g) / (2 * Math.cos(rad(th))),
      r: ({ T, th, h, rho, g }) => ((2 * T * Math.cos(rad(th))) / ((h / 100) * rho * g)) * 1000,
    },
    extra: ({ h }) => [{ label: 'Effect', value: h > 0 ? 'Liquid rises' : h < 0 ? 'Liquid is depressed' : 'No change' }],
    formula: 'h = 2T cos θ / (rρg)',
  }),
  {
    id: 'excess-pressure-drop-bubble', name: 'Excess pressure in drops and bubbles', type: 'calc', group: 'Fluid mechanics',
    desc: 'Excess pressure inside a liquid drop, a soap bubble or an air bubble in a liquid, with total pressure and surface energy.',
    keywords: kw(11, 'excess pressure', 'soap bubble', 'liquid drop', 'air bubble', 'surface tension', 'laplace pressure', '4t/r', '2t/r'),
    inputs: [
      sel('type', 'Type', [['drop', 'Liquid drop (one surface): 2T/r'], ['soap', 'Soap bubble in air (two surfaces): 4T/r'], ['air', 'Air bubble inside a liquid: 2T/r']], 'soap'),
      pos('t', 'Surface tension T', 'N/m', 0.025, { max: 100 }),
      pos('r', 'Radius r', 'mm', 5, { max: 1e6 }),
      num('depth', 'Depth below liquid surface (air bubble)', 'm', 0.4, { min: 0, max: 1e5 }),
      pos('rho', 'Liquid density', 'kg/m³', 1200, { max: 1e6 }),
      num('p0', 'Atmospheric pressure', 'Pa', 101325, { min: 0, max: 1e9 }),
      gravityInput,
    ],
    compute({ type, t, r, depth, rho, p0, g }) {
      const R = r / 1000;
      const ex = ((type === 'soap' ? 4 : 2) * t) / R;
      const outside = p0 + (type === 'air' ? rho * g * depth : 0);
      const area = 4 * Math.PI * R * R * (type === 'soap' ? 2 : 1);
      return [
        { label: 'Excess pressure', value: ex, unit: 'Pa' },
        { label: 'Pressure inside', value: outside + ex, unit: 'Pa' },
        { label: 'Pressure just outside', value: outside, unit: 'Pa' },
        { label: 'Surface energy (T × total surface area)', value: t * area, unit: 'J', fmt: 'sci' },
      ];
    },
    formula: 'Drop or air bubble: ΔP = 2T/r;  soap bubble (two surfaces): ΔP = 4T/r\nAir bubble at depth h: P_in = P₀ + hρg + 2T/r',
  },
  {
    id: 'torricelli-efflux', name: 'Torricelli’s law (speed of efflux) calculator', type: 'calc', group: 'Fluid mechanics',
    desc: 'Speed of liquid flowing out of a hole at depth h (v = √2gh), discharge rate and horizontal range of the jet.',
    keywords: kw(11, 'torricelli', 'speed of efflux', 'velocity of efflux', 'hole in tank', 'bernoulli application', 'jet range', 'orifice'),
    inputs: [
      pos('h', 'Depth of hole below the surface', 'm', 2, { max: 1e5 }),
      opt('d', 'Hole diameter', 'mm', 10, { gt: 0, max: 1e5 }),
      num('cd', 'Discharge coefficient', '', 1, { gt: 0, max: 1, help: '1 = ideal; sharp-edged orifice ≈ 0.61' }),
      opt('y', 'Height of hole above the ground', 'm', 1, { min: 0, max: 1e5 }),
      gravityInput,
    ],
    compute({ h, d, cd, y, g }) {
      const v = Math.sqrt(2 * g * h);
      const Q = d != null ? cd * Math.PI * (d / 2000) ** 2 * v : null;
      return [
        { label: 'Speed of efflux', value: v, unit: 'm/s' },
        Q != null && { label: 'Discharge rate', value: Q * 1000, unit: 'L/s' },
        Q != null && { label: 'Discharge rate', value: Q * 6e4, unit: 'L/min' },
        y != null && { label: 'Horizontal range of the jet', value: v * Math.sqrt((2 * y) / g), unit: 'm' },
        y != null && { label: 'Time for the jet to land', value: Math.sqrt((2 * y) / g), unit: 's' },
      ];
    },
    formula: 'v = √(2gh);  Q = C_d·A·v;  range = v·√(2y/g) = 2√(hy)',
  },
  solver({
    id: 'continuity-equation', name: 'Equation of continuity calculator (A₁v₁ = A₂v₂)', group: 'Fluid mechanics',
    desc: 'Speed of an incompressible fluid in a pipe of changing diameter from A₁v₁ = A₂v₂; solve for any speed or diameter.',
    keywords: kw(11, 'equation of continuity', 'a1v1 a2v2', 'flow rate', 'pipe narrowing', 'incompressible flow', 'mechanical properties of fluids'),
    vars: [pos('v2', 'Speed at section 2', 'm/s', 8, { max: 1e8 }), pos('v1', 'Speed at section 1', 'm/s', 2, { max: 1e8 }), pos('d1', 'Diameter at section 1', 'cm', 4, { max: 1e6 }), pos('d2', 'Diameter at section 2', 'cm', 2, { max: 1e6 })],
    solve: {
      v2: ({ v1, d1, d2 }) => v1 * (d1 / d2) ** 2,
      v1: ({ v2, d1, d2 }) => v2 * (d2 / d1) ** 2,
      d1: ({ v1, v2, d2 }) => d2 * Math.sqrt(v2 / v1),
      d2: ({ v1, v2, d1 }) => d1 * Math.sqrt(v1 / v2),
    },
    extra: ({ v1, d1, d2 }) => [
      { label: 'Volume flow rate', value: Math.PI * (d1 / 200) ** 2 * v1 * 1000, unit: 'L/s' },
      { label: 'Area ratio A₁/A₂', value: (d1 / d2) ** 2 },
    ],
    formula: 'A₁v₁ = A₂v₂ = Q,  A = πd²/4  ⇒  v₂ = v₁(d₁/d₂)²',
  }),

  // ---------- Heat and thermodynamics ----------
  {
    id: 'newtons-law-of-cooling', name: 'Newton’s law of cooling calculator', type: 'calc', group: 'Heat and thermodynamics',
    desc: 'Cooling constant from one observed cooling interval, then the time to cool between two other temperatures (NCERT and exact).',
    keywords: kw(11, 'newtons law of cooling', 'cooling time', 'rate of cooling', 'cooling constant', 'thermal properties of matter', 'hot tea cooling'),
    inputs: [
      num('ts', 'Surrounding temperature', '°C', 20, { min: -273.15, max: 1e4 }),
      num('t1', 'Observed: from', '°C', 94, { min: -273.15, max: 1e4 }),
      num('t2', 'Observed: to', '°C', 86, { min: -273.15, max: 1e4 }),
      pos('dt', 'Observed time taken', 'min', 2, { max: 1e6 }),
      num('t3', 'Predict: from', '°C', 71, { min: -273.15, max: 1e4 }),
      num('t4', 'Predict: to', '°C', 69, { min: -273.15, max: 1e4 }),
    ],
    compute({ ts, t1, t2, dt, t3, t4 }) {
      const q1 = (t1 - ts) / (t2 - ts);
      const q2 = (t3 - ts) / (t4 - ts);
      if (!(q1 > 1) || t2 === ts) fail('Observed temperatures must move towards the surroundings (e.g. 94 → 86 °C in a 20 °C room)');
      if (!(q2 > 1) || t4 === ts) fail('Predicted temperatures must also move towards the surroundings, on the same side');
      const k = Math.log(q1) / dt;
      const kAvg = (t1 - t2) / dt / ((t1 + t2) / 2 - ts);
      const tAvg = (t3 - t4) / (kAvg * ((t3 + t4) / 2 - ts));
      const tEx = Math.log(q2) / k;
      return {
        rows: [
          { label: 'Time to cool (exact exponential law)', value: tEx, unit: 'min', hint: humanDuration(tEx * 60) },
          { label: 'Time (NCERT average-temperature method)', value: tAvg, unit: 'min', hint: humanDuration(tAvg * 60) },
          { label: 'Cooling constant k', value: k, unit: '1/min' },
          { label: 'Half-life of the temperature excess', value: Math.LN2 / k, unit: 'min' },
        ],
        table: { head: ['Time (min)', 'Temperature (°C)'], rows: Array.from({ length: 11 }, (_, i) => [i * dt, ts + (t1 - ts) * Math.exp(-k * i * dt)]) },
      };
    },
    formula: 'Exact: T(t) = Tₛ + (T₀ − Tₛ)e^(−kt)\nNCERT: (T₁ − T₂)/t = K[(T₁ + T₂)/2 − Tₛ]',
    note: 'The table continues the observed cooling from the first temperature.',
  },
  {
    id: 'stefan-boltzmann-radiation', name: 'Stefan–Boltzmann radiation calculator', type: 'calc', group: 'Heat and thermodynamics',
    desc: 'Power radiated by a hot body (P = eσAT⁴) and the net radiative loss to cooler surroundings.',
    keywords: kw(11, 'stefan boltzmann law', 'stefans law', 'black body radiation', 'radiated power', 'emissivity', 'thermal radiation', 'net heat loss'),
    inputs: [
      pos('t', 'Body temperature', 'K', 310, { max: 1e9 }),
      num('ts', 'Surroundings temperature', 'K', 295, { min: 0, max: 1e9 }),
      pos('a', 'Surface area', 'm²', 1.8, { max: 1e24 }),
      num('e', 'Emissivity e', '', 0.97, { gt: 0, max: 1, help: 'Black body = 1' }),
    ],
    compute({ t, ts, a, e }) {
      const P = e * SIGMA_SB * a * t ** 4;
      return [
        { label: 'Power radiated', value: P, unit: 'W' },
        { label: 'Net power lost to surroundings', value: e * SIGMA_SB * a * (t ** 4 - ts ** 4), unit: 'W' },
        { label: 'Radiant exitance (per m²)', value: e * SIGMA_SB * t ** 4, unit: 'W/m²' },
        { label: 'Temperature', value: t - 273.15, unit: '°C' },
      ];
    },
    formula: 'P = eσAT⁴;  P_net = eσA(T⁴ − Tₛ⁴);  σ = 5.670374419 × 10⁻⁸ W m⁻² K⁻⁴',
  },
  solver({
    id: 'wiens-displacement-law', name: 'Wien’s displacement law calculator', group: 'Heat and thermodynamics',
    desc: 'Peak wavelength of black-body radiation from temperature (λₘT = b), or the temperature of a star from its peak wavelength.',
    keywords: kw(11, 'wiens law', 'wien displacement', 'peak wavelength', 'black body', 'temperature of sun', 'star colour temperature', 'lambda max'),
    vars: [pos('l', 'Peak wavelength λₘ', 'nm', 502, { max: 1e12 }), pos('t', 'Temperature', 'K', 5772, { max: 1e12 })],
    solve: { l: ({ t }) => (WIEN_B / t) * 1e9, t: ({ l }) => WIEN_B / (l * 1e-9) },
    extra: ({ l, t }) => [
      { label: 'Temperature', value: t - 273.15, unit: '°C' },
      { label: 'Region of peak', value: l < 10 ? 'X-ray' : l < 380 ? 'Ultraviolet' : l <= 750 ? 'Visible' : l < 1e6 ? 'Infrared' : 'Microwave / radio' },
    ],
    formula: 'λₘ·T = b,  b = 2.897771955 × 10⁻³ m·K',
  }),
  {
    id: 'heat-conduction-slab', name: 'Heat conduction through slabs (composite wall)', type: 'calc', group: 'Heat and thermodynamics',
    desc: 'Rate of heat flow by conduction through one slab or several slabs in series, with interface (junction) temperatures.',
    keywords: kw(11, 'thermal conduction', 'fourier law', 'heat current', 'composite slab', 'junction temperature', 'thermal conductivity', 'thermal resistance', 'compound wall'),
    inputs: [
      pos('a', 'Area', 'm²', 0.02, { max: 1e9 }),
      num('th', 'Hot-side temperature', '°C', 100, { min: -273.15, max: 1e5 }),
      num('tc', 'Cold-side temperature', '°C', 0, { min: -273.15, max: 1e5 }),
      { id: 'layers', label: 'Layers: conductivity k (W/m·K) and thickness (m), hot side first', type: 'textarea', value: '79 0.1\n109 0.1', maxLength: 2000, placeholder: '79 0.1\n109 0.1' },
      opt('time', 'Time (for total heat)', 's', '', { gt: 0, max: 1e12 }),
    ],
    compute({ a, th, tc, layers, time }) {
      const lines = layers.split(/\n+/).map((s) => s.trim()).filter(Boolean);
      if (!lines.length) fail('Enter at least one layer as “k thickness”');
      if (lines.length > 20) fail('Enter at most 20 layers');
      const ls = lines.map((s, i) => {
        const xs = s.split(/[\s,;]+/).map(Number);
        if (xs.length !== 2 || xs.some((x) => !(x > 0) || !Number.isFinite(x))) fail(`Layer ${i + 1}: enter positive k and thickness, e.g. 79 0.1`);
        return { k: xs[0], L: xs[1], R: xs[1] / (xs[0] * a) };
      });
      const Rt = ls.reduce((s, l) => s + l.R, 0);
      const Hc = (th - tc) / Rt;
      let T = th;
      const rows = ls.map((l, i) => {
        const drop = Hc * l.R;
        T -= drop;
        return [i + 1, l.k, l.L, l.R, drop, T];
      });
      const Ltot = ls.reduce((s, l) => s + l.L, 0);
      return {
        rows: [
          { label: 'Heat current H', value: Hc, unit: 'W' },
          { label: 'Total thermal resistance', value: Rt, unit: 'K/W' },
          { label: 'Equivalent conductivity', value: Ltot / (Rt * a), unit: 'W/(m·K)' },
          ls.length > 1 && { label: 'First junction temperature', value: rows[0][5], unit: '°C' },
          time != null && { label: 'Heat conducted in the given time', value: Hc * time, unit: 'J' },
        ],
        table: { head: ['Layer', 'k (W/m·K)', 'Thickness (m)', 'R = L/kA (K/W)', 'Temperature drop (°C)', 'Temperature after layer (°C)'], rows },
      };
    },
    formula: 'H = kA(T₁ − T₂)/L;  slabs in series: H = A(T₁ − T₂) / Σ(Lᵢ/kᵢ)\nJunction: ΔTᵢ = H·Lᵢ/(kᵢA)',
  },
  {
    id: 'carnot-engine-refrigerator', name: 'Carnot engine efficiency and refrigerator COP', type: 'calc', group: 'Heat and thermodynamics',
    desc: 'Carnot (maximum) efficiency of a heat engine and the coefficient of performance of an ideal refrigerator and heat pump.',
    keywords: kw(11, 'carnot engine', 'carnot efficiency', 'heat engine efficiency', 'refrigerator cop', 'coefficient of performance', 'heat pump', 'thermodynamics', 'second law'),
    inputs: [
      sel('unit', 'Temperatures in', [['K', 'Kelvin'], ['C', '°C']]),
      num('th', 'Hot reservoir T₁', '', 500, { min: -273.15, max: 1e9 }),
      num('tc', 'Cold reservoir T₂', '', 300, { min: -273.15, max: 1e9 }),
      opt('q1', 'Heat taken from hot reservoir Q₁', 'J', 1000, { gt: 0, max: 1e18 }),
    ],
    compute({ unit, th, tc, q1 }) {
      const T1 = unit === 'C' ? th + 273.15 : th;
      const T2 = unit === 'C' ? tc + 273.15 : tc;
      if (T2 <= 0) fail('Temperatures must be above absolute zero');
      if (T1 <= T2) fail('Hot reservoir must be hotter than the cold reservoir');
      const eta = 1 - T2 / T1;
      return [
        { label: 'Carnot efficiency', value: eta * 100, fmt: 'pct' },
        { label: 'Refrigerator COP (T₂ / (T₁ − T₂))', value: T2 / (T1 - T2) },
        { label: 'Heat pump COP (T₁ / (T₁ − T₂))', value: T1 / (T1 - T2) },
        q1 != null && { label: 'Work output W = ηQ₁', value: eta * q1, unit: 'J' },
        q1 != null && { label: 'Heat rejected Q₂', value: q1 - eta * q1, unit: 'J' },
      ];
    },
    formula: 'η = 1 − T₂/T₁ = W/Q₁;  COP_ref = Q₂/W = T₂/(T₁ − T₂);  COP_hp = T₁/(T₁ − T₂)',
  },
  {
    id: 'thermodynamic-process-work', name: 'Work done in thermodynamic processes', type: 'calc', group: 'Heat and thermodynamics',
    desc: 'Work, heat and internal-energy change of an ideal gas in isothermal, adiabatic, isobaric or isochoric processes.',
    keywords: kw(11, 'isothermal process', 'adiabatic process', 'isobaric', 'isochoric', 'work done by gas', 'first law of thermodynamics', 'nrt ln v2/v1', 'pv gamma'),
    inputs: [
      sel('proc', 'Process', [['isothermal', 'Isothermal (T constant)'], ['adiabatic', 'Adiabatic (Q = 0)'], ['isobaric', 'Isobaric (P constant)'], ['isochoric', 'Isochoric (V constant)']]),
      pos('n', 'Amount of gas', 'mol', 1, { max: 1e9 }),
      pos('t1', 'Initial temperature T₁', 'K', 300, { max: 1e7 }),
      pos('v1', 'Initial volume V₁', 'L', 10, { max: 1e12 }),
      pos('v2', 'Final volume V₂', 'L', 20, { max: 1e12, help: 'Ignored for isochoric' }),
      pos('t2', 'Final temperature T₂ (isochoric only)', 'K', 400, { max: 1e7 }),
      num('gamma', 'γ = Cp/Cv', '', 1.4, { gt: 1, max: 3, help: 'Monatomic 5/3, diatomic 1.4' }),
    ],
    compute({ proc, n, t1, v1, v2, t2, gamma }) {
      const V1 = v1 / 1000;
      let V2 = v2 / 1000;
      const P1 = (n * R * t1) / V1;
      const cv = R / (gamma - 1);
      let T2;
      let W;
      if (proc === 'isothermal') { T2 = t1; W = n * R * t1 * Math.log(V2 / V1); }
      else if (proc === 'adiabatic') { T2 = t1 * (V1 / V2) ** (gamma - 1); W = (n * R * (t1 - T2)) / (gamma - 1); }
      else if (proc === 'isobaric') { T2 = (t1 * V2) / V1; W = P1 * (V2 - V1); }
      else { V2 = V1; T2 = t2; W = 0; }
      const dU = n * cv * (T2 - t1);
      const P2 = (n * R * T2) / V2;
      return [
        { label: 'Work done by the gas W', value: W, unit: 'J' },
        { label: 'Heat absorbed Q', value: dU + W, unit: 'J' },
        { label: 'Change in internal energy ΔU', value: dU, unit: 'J' },
        { label: 'Final temperature', value: T2, unit: 'K' },
        { label: 'Initial pressure', value: P1 / 1000, unit: 'kPa' },
        { label: 'Final pressure', value: P2 / 1000, unit: 'kPa' },
        { label: 'Final volume', value: V2 * 1000, unit: 'L' },
      ];
    },
    formula: 'Isothermal: W = nRT ln(V₂/V₁), ΔU = 0\nAdiabatic: TV^(γ−1) = const, W = nR(T₁ − T₂)/(γ − 1), Q = 0\nIsobaric: W = PΔV;  Isochoric: W = 0\nFirst law: Q = ΔU + W, ΔU = nCvΔT, Cv = R/(γ − 1)',
    note: 'Quasi-static (reversible) processes of an ideal gas.',
  },
  (() => {
    const GASES = [['2.01588', 'Hydrogen H₂'], ['4.002602', 'Helium He'], ['28.0134', 'Nitrogen N₂'], ['31.9988', 'Oxygen O₂'], ['28.9647', 'Air (dry)'], ['39.948', 'Argon Ar'], ['44.0095', 'Carbon dioxide CO₂'], ['18.01528', 'Water vapour H₂O'], ['custom', 'Custom molar mass']];
    return {
      id: 'gas-molecular-speeds', name: 'RMS, average and most probable speed of gas molecules', type: 'calc', group: 'Heat and thermodynamics',
      desc: 'Root-mean-square, mean and most probable molecular speeds of a gas at a temperature, with average kinetic energy.',
      keywords: kw(11, 'rms speed', 'root mean square velocity', 'average speed', 'most probable speed', 'kinetic theory of gases', 'maxwell distribution', 'vrms'),
      inputs: [
        sel('gas', 'Gas', GASES, '28.0134'),
        pos('mm', 'Custom molar mass', 'g/mol', 28, { max: 1e6 }),
        pos('t', 'Temperature', 'K', 300, { max: 1e9 }),
      ],
      compute({ gas, mm, t }) {
        const M = (gas === 'custom' ? mm : +gas) / 1000;
        const ke = 1.5 * K_B * t;
        return [
          { label: 'RMS speed √(3RT/M)', value: Math.sqrt((3 * R * t) / M), unit: 'm/s' },
          { label: 'Average speed √(8RT/πM)', value: Math.sqrt((8 * R * t) / (Math.PI * M)), unit: 'm/s' },
          { label: 'Most probable speed √(2RT/M)', value: Math.sqrt((2 * R * t) / M), unit: 'm/s' },
          { label: 'Average KE per molecule (3/2)kT', value: ke, unit: 'J', fmt: 'sci' },
          { label: 'Average KE per molecule', value: ke / E_CHARGE, unit: 'eV' },
          { label: 'Translational KE per mole (3/2)RT', value: 1.5 * R * t, unit: 'J/mol' },
        ];
      },
      formula: 'v_rms = √(3RT/M);  v̄ = √(8RT/πM);  v_mp = √(2RT/M);  v_mp : v̄ : v_rms = 1 : 1.128 : 1.225',
    };
  })(),
  {
    id: 'mean-free-path', name: 'Mean free path calculator', type: 'calc', group: 'Heat and thermodynamics',
    desc: 'Mean free path of gas molecules from temperature, pressure and molecular diameter, with number density and collision rate.',
    keywords: kw(11, 'mean free path', 'kinetic theory', 'collision frequency', 'molecular diameter', 'number density', 'loschmidt'),
    inputs: [
      pos('t', 'Temperature', 'K', 373, { max: 1e9 }),
      pos('p', 'Pressure', 'kPa', 101.325, { max: 1e9 }),
      pos('d', 'Molecular diameter', 'pm', 200, { max: 1e6 }),
      opt('mm', 'Molar mass (for collision rate)', 'g/mol', 18, { gt: 0, max: 1e6 }),
    ],
    compute({ t, p, d, mm }) {
      const P = p * 1000;
      const D = d * 1e-12;
      const n = P / (K_B * t);
      const l = 1 / (Math.SQRT2 * Math.PI * D * D * n);
      const vbar = mm != null ? Math.sqrt((8 * R * t) / (Math.PI * (mm / 1000))) : null;
      return [
        { label: 'Mean free path', value: l, unit: 'm', fmt: 'sci' },
        { label: 'Mean free path', value: l * 1e9, unit: 'nm' },
        { label: 'Number density n', value: n, unit: '1/m³', fmt: 'sci' },
        { label: 'Mean free path ÷ diameter', value: l / D },
        { label: 'Mean spacing between molecules', value: n ** (-1 / 3) * 1e9, unit: 'nm' },
        vbar != null && { label: 'Collision frequency v̄/λ', value: vbar / l, unit: '1/s', fmt: 'sci' },
      ];
    },
    formula: 'λ = 1/(√2 π d² n) = kT/(√2 π d² P);  n = P/(kT)',
  },
  {
    id: 'calorimetry-mixing', name: 'Calorimetry mixing (final temperature)', type: 'calc', group: 'Heat and thermodynamics',
    desc: 'Final temperature when two bodies or liquids are mixed in a calorimeter (heat lost = heat gained), with an optional container.',
    keywords: kw(11, 'calorimetry', 'method of mixtures', 'final temperature', 'heat lost heat gained', 'specific heat', 'calorimeter', 'water equivalent'),
    inputs: [
      pos('m1', 'Mass 1', 'kg', 0.047, { max: 1e9 }), pos('c1', 'Specific heat 1', 'J/(kg·K)', 911, { max: 1e6 }), num('t1', 'Temperature 1', '°C', 100, { min: -273.15, max: 1e5 }),
      pos('m2', 'Mass 2', 'kg', 0.25, { max: 1e9 }), pos('c2', 'Specific heat 2', 'J/(kg·K)', 4180, { max: 1e6, help: 'Water 4186, copper 387, aluminium 900, iron 450' }), num('t2', 'Temperature 2', '°C', 20, { min: -273.15, max: 1e5 }),
      num('cc', 'Calorimeter heat capacity (at temperature 2)', 'J/K', 54.18, { min: 0, max: 1e12, help: 'mass × specific heat of the container, e.g. 0.14 kg × 387' }),
    ],
    compute({ m1, c1, t1, m2, c2, t2, cc }) {
      const C1 = m1 * c1;
      const C2 = m2 * c2 + cc;
      const tf = (C1 * t1 + C2 * t2) / (C1 + C2);
      return [
        { label: 'Final temperature', value: tf, unit: '°C' },
        { label: 'Heat lost by hotter side', value: Math.abs(C1 * (t1 - tf)), unit: 'J' },
        { label: 'Heat gained by colder side', value: Math.abs(C2 * (tf - t2)), unit: 'J' },
        { label: 'Heat capacity of body 1', value: C1, unit: 'J/K' },
        { label: 'Heat capacity of body 2 + calorimeter', value: C2, unit: 'J/K' },
      ];
    },
    formula: 'Heat lost = heat gained:  T = (m₁c₁T₁ + (m₂c₂ + C_cal)T₂) / (m₁c₁ + m₂c₂ + C_cal)',
    note: 'No phase change and no heat lost to the surroundings. For ice use the ice–water mixing tool.',
  },
  {
    id: 'ice-water-mixing', name: 'Ice and water mixing calculator', type: 'calc', group: 'Heat and thermodynamics',
    desc: 'Final temperature and how much ice melts (or water freezes) when ice is mixed with water, including latent heat of fusion.',
    keywords: kw(11, 'ice and water mixture', 'latent heat of fusion', 'melting ice', 'calorimetry phase change', 'final temperature of mixture', 'ice melts'),
    inputs: [
      pos('mi', 'Ice mass', 'kg', 0.15, { max: 1e9 }),
      num('ti', 'Ice temperature', '°C', 0, { min: -273.15, max: 0 }),
      pos('mw', 'Water mass', 'kg', 0.3, { max: 1e9 }),
      num('tw', 'Water temperature', '°C', 50, { min: 0, max: 100 }),
      pos('lf', 'Latent heat of fusion', 'kJ/kg', 334, { max: 1e5 }),
      pos('ci', 'Specific heat of ice', 'J/(kg·K)', 2100, { max: 1e5 }),
      pos('cw', 'Specific heat of water', 'J/(kg·K)', 4186, { max: 1e5 }),
    ],
    compute({ mi, ti, mw, tw, lf, ci, cw }) {
      const r = iceWater({ mi, Ti: ti, mw, Tw: tw, cIce: ci, cWater: cw, L: lf * 1000 });
      return [
        { label: 'Final temperature', value: r.T, unit: '°C' },
        { label: 'Outcome', value: r.case },
        { label: 'Ice left', value: r.ice, unit: 'kg' },
        { label: 'Water left', value: r.water, unit: 'kg' },
        { label: 'Heat to melt all the ice', value: mi * ci * -ti + mi * lf * 1000, unit: 'J' },
        { label: 'Heat released cooling water to 0 °C', value: mw * cw * tw, unit: 'J' },
      ];
    },
    formula: 'Compare heat released by water cooling to 0 °C (m_w c_w T_w) with heat to warm ice to 0 °C and melt it (m_i c_i|T_i| + m_i L)\nAll melts: T = [m_w c_w T_w − m_i c_i|T_i| − m_i L] / [(m_i + m_w)c_w]',
    note: 'No heat lost to the container or surroundings.',
  },

  // ---------- Waves and sound ----------
  {
    id: 'string-harmonics', name: 'Vibrating string harmonics calculator', type: 'calc', group: 'Oscillations and waves',
    desc: 'Wave speed v = √(T/μ), fundamental frequency and overtones of a string fixed at both ends (sonometer).',
    keywords: kw(11, 'stretched string', 'harmonics', 'overtones', 'fundamental frequency', 'sonometer', 'standing waves', 'tension', 'linear mass density', 'guitar string'),
    inputs: [
      pos('l', 'String length', 'm', 0.875, { max: 1e5 }),
      pos('t', 'Tension', 'N', 248, { max: 1e9 }),
      pos('mu', 'Linear mass density μ', 'g/m', 40, { max: 1e6, help: 'mass ÷ length' }),
      int('n', 'Harmonics to list', 6, { min: 1, max: 30 }),
    ],
    compute({ l, t, mu, n }) {
      const v = Math.sqrt(t / (mu / 1000));
      const f1 = v / (2 * l);
      return {
        rows: [
          { label: 'Fundamental frequency', value: f1, unit: 'Hz' },
          { label: 'Wave speed', value: v, unit: 'm/s' },
          { label: 'Fundamental wavelength (2L)', value: 2 * l, unit: 'm' },
        ],
        table: {
          head: ['n', 'Name', 'Frequency (Hz)', 'Wavelength (m)', 'Nodes', 'Antinodes'],
          rows: Array.from({ length: n }, (_, i) => [i + 1, i ? `${i + 1}th harmonic (overtone ${i})` : 'Fundamental (1st harmonic)', (i + 1) * f1, (2 * l) / (i + 1), i + 2, i + 1]),
        },
      };
    },
    formula: 'v = √(T/μ);  fₙ = n·v/(2L), n = 1, 2, 3, …;  λₙ = 2L/n',
  },
  {
    id: 'organ-pipe-harmonics', name: 'Open and closed organ pipe harmonics', type: 'calc', group: 'Oscillations and waves',
    desc: 'Fundamental and allowed harmonics of an air column open at both ends or closed at one end, with optional end correction.',
    keywords: kw(11, 'organ pipe', 'open pipe', 'closed pipe', 'air column', 'harmonics', 'overtones', 'end correction', 'standing waves in pipes', 'flute'),
    inputs: [
      sel('type', 'Pipe', [['open', 'Open at both ends'], ['closed', 'Closed at one end']]),
      pos('l', 'Pipe length', 'cm', 30, { max: 1e6 }),
      pos('v', 'Speed of sound', 'm/s', 330, { max: 1e5 }),
      num('d', 'Inner diameter (for end correction)', 'cm', 0, { min: 0, max: 1e5, help: '0 = ignore; end correction 0.3d per open end' }),
      int('n', 'Harmonics to list', 6, { min: 1, max: 30 }),
      opt('fc', 'Check a source frequency', 'Hz', 1100, { gt: 0, max: 1e9 }),
    ],
    compute({ type, l, v, d, n, fc }) {
      const open = type === 'open';
      const L = (l + 0.3 * d * (open ? 2 : 1)) / 100;
      const f1 = open ? v / (2 * L) : v / (4 * L);
      const ks = Array.from({ length: n }, (_, i) => (open ? i + 1 : 2 * i + 1));
      let check = null;
      if (fc != null) {
        const k = fc / f1;
        const near = Math.round(k);
        check = Math.abs(k - near) < 1e-3 * Math.max(1, near) && near >= 1 && (open || near % 2 === 1) ? `Resonates: harmonic n = ${near}` : 'Not a natural frequency of this pipe';
      }
      return {
        rows: [
          { label: 'Fundamental frequency', value: f1, unit: 'Hz' },
          { label: 'Effective length', value: L * 100, unit: 'cm' },
          { label: 'Harmonics present', value: open ? 'All (n = 1, 2, 3, …)' : 'Odd only (n = 1, 3, 5, …)' },
          check && { label: `${sig(fc)} Hz`, value: check },
        ],
        table: { head: ['Harmonic n', 'Overtone', 'Frequency (Hz)', 'Wavelength (m)'], rows: ks.map((k, i) => [k, i ? `${i}` : 'Fundamental', k * f1, v / (k * f1)]) },
      };
    },
    formula: 'Open: fₙ = n·v/(2L), n = 1, 2, 3…\nClosed: fₙ = n·v/(4L), n = 1, 3, 5…\nEnd correction e ≈ 0.3d per open end',
  },
  {
    id: 'beat-frequency', name: 'Beat frequency calculator', type: 'calc', group: 'Oscillations and waves',
    desc: 'Beats per second from two nearby frequencies, or the two possible frequencies of an unknown tuning fork from the beats heard.',
    keywords: kw(11, 'beats', 'beat frequency', 'tuning fork', 'waxing and waning', 'unknown frequency', 'loading a tuning fork', 'filing'),
    inputs: [
      sel('mode', 'Find', [['beats', 'Beats from two frequencies'], ['unknown', 'Unknown frequency from beats']]),
      pos('f1', 'Frequency 1 (known)', 'Hz', 512, { max: 1e9 }),
      pos('f2', 'Frequency 2', 'Hz', 508, { max: 1e9 }),
      num('b', 'Beats per second', 'Hz', 4, { min: 0, max: 1e6 }),
    ],
    compute({ mode, f1, f2, b }) {
      if (mode === 'unknown') {
        return [
          { label: 'Possible frequencies', value: f1 > b ? `${sig(f1 - b)} Hz or ${sig(f1 + b)} Hz` : `${sig(f1 + b)} Hz` },
          { label: 'If loading (wax) the unknown fork increases the beats', value: f1 - b, unit: 'Hz' },
          { label: 'If filing the unknown fork increases the beats', value: f1 + b, unit: 'Hz' },
        ];
      }
      const fb = Math.abs(f1 - f2);
      return [
        { label: 'Beat frequency', value: fb, unit: 'Hz' },
        fb > 0 && { label: 'Time between beats', value: 1 / fb, unit: 's' },
        { label: 'Perceived (average) tone', value: (f1 + f2) / 2, unit: 'Hz' },
        { label: 'Heard as separate beats?', value: fb === 0 ? 'No beats (in unison)' : fb <= 10 ? 'Yes (≤ ~10 Hz)' : 'Too fast — heard as roughness' },
      ];
    },
    formula: 'f_beat = |f₁ − f₂|;  unknown f = f₁ ± f_beat\nLoading a fork lowers its frequency; filing raises it.',
  },
  {
    id: 'resonance-tube', name: 'Resonance tube (end correction) calculator', type: 'calc', group: 'Oscillations and waves',
    desc: 'Speed of sound, wavelength and end correction from the first and second resonance lengths of a resonance-column experiment.',
    keywords: kw(11, 'resonance tube', 'resonance column', 'end correction', 'speed of sound experiment', 'first resonance', 'second resonance', 'physics practical'),
    inputs: [
      pos('f', 'Tuning fork frequency', 'Hz', 512, { max: 1e6 }),
      pos('l1', 'First resonance length l₁', 'cm', 16, { max: 1e5 }),
      opt('l2', 'Second resonance length l₂', 'cm', 50, { gt: 0, max: 1e5 }),
      opt('v', 'or Speed of sound (if no l₂)', 'm/s', '', { gt: 0, max: 1e5 }),
    ],
    compute({ f, l1, l2, v }) {
      let lam;
      if (l2 != null) {
        if (l2 <= l1) fail('Second resonance length must be longer than the first');
        lam = 2 * (l2 - l1);
      } else if (v != null) lam = (v / f) * 100;
      else fail('Enter the second resonance length or the speed of sound');
      const e = lam / 4 - l1;
      return [
        { label: 'Speed of sound', value: (f * lam) / 100, unit: 'm/s' },
        { label: 'Wavelength', value: lam, unit: 'cm' },
        { label: 'End correction e', value: e, unit: 'cm', hint: e < 0 ? 'negative — check readings' : '' },
        { label: 'Estimated tube diameter (e ≈ 0.3d)', value: e > 0 ? e / 0.3 : 0, unit: 'cm' },
        l2 == null && { label: 'Expected second resonance', value: (3 * lam) / 4 - e, unit: 'cm' },
      ];
    },
    formula: 'l₁ + e = λ/4,  l₂ + e = 3λ/4  ⇒  λ = 2(l₂ − l₁),  v = 2f(l₂ − l₁),  e = (l₂ − 3l₁)/2',
  },
  {
    id: 'sound-intensity-distance', name: 'Sound intensity and level vs distance', type: 'calc', group: 'Oscillations and waves',
    desc: 'Intensity and decibel level of a point source at a distance (inverse-square law), or the level at a new distance.',
    keywords: kw(11, 'sound intensity', 'inverse square law', 'decibel', 'sound level', 'loudness', 'db at distance', 'intensity level'),
    inputs: [
      sel('mode', 'Start from', [['power', 'Source power'], ['level', 'Known level at a distance']]),
      pos('p', 'Acoustic power of source', 'W', 0.1, { max: 1e12 }),
      num('l1', 'Known level', 'dB', 90, { min: -100, max: 300 }),
      pos('r1', 'Known distance', 'm', 1, { max: 1e9 }),
      pos('r', 'Distance', 'm', 10, { max: 1e9 }),
    ],
    compute({ mode, p, l1, r1, r }) {
      const I1 = mode === 'power' ? p / (4 * Math.PI * r1 * r1) : I_REF * 10 ** (l1 / 10);
      const at = (d) => I1 * (r1 / d) ** 2;
      const lev = (i) => 10 * Math.log10(i / I_REF);
      return {
        rows: [
          { label: 'Sound level at distance', value: lev(at(r)), unit: 'dB' },
          { label: 'Intensity at distance', value: at(r), unit: 'W/m²', fmt: 'sci' },
          { label: 'Change in level', value: -20 * Math.log10(r / r1), unit: 'dB' },
          { label: 'Equivalent source power', value: I1 * 4 * Math.PI * r1 * r1, unit: 'W' },
        ],
        table: { head: ['Distance (m)', 'Intensity (W/m²)', 'Level (dB)'], rows: [0.5, 1, 2, 4, 8, 16, 32].map((k) => [k * r, at(k * r), lev(at(k * r))]) },
      };
    },
    formula: 'I = P/(4πr²);  β = 10 log₁₀(I/I₀), I₀ = 10⁻¹² W/m²\nL₂ = L₁ − 20 log₁₀(r₂/r₁)  (−6 dB per doubling)',
    note: 'Free field, point source, no absorption or reflections. In "power" mode the known distance is used as the reference.',
  },
  // ---------- Electrostatics and current ----------
  {
    id: 'coulombs-law', name: 'Coulomb’s law calculator', type: 'calc', group: 'Electrostatics',
    desc: 'Electrostatic force between two point charges in vacuum or a dielectric medium, with its nature and the potential energy.',
    keywords: kw(12, 'coulombs law', 'coulomb force', 'electrostatic force', 'point charges', 'dielectric constant', 'electric charges and fields', 'k q1 q2 / r2'),
    inputs: [
      num('q1', 'Charge q₁', 'µC', 2, { min: -1e12, max: 1e12 }),
      num('q2', 'Charge q₂', 'µC', -3, { min: -1e12, max: 1e12 }),
      pos('r', 'Separation r', 'm', 0.1, { max: 1e15 }),
      num('k', 'Dielectric constant K of medium', '', 1, { min: 1, max: 1e6, help: 'Vacuum/air 1, water ≈ 80' }),
    ],
    compute({ q1, q2, r, k }) {
      const Q1 = q1 * 1e-6;
      const Q2 = q2 * 1e-6;
      const F = (K_E * Q1 * Q2) / (k * r * r);
      return [
        { label: 'Force magnitude', value: Math.abs(F), unit: 'N' },
        { label: 'Nature', value: F > 0 ? 'Repulsive (like charges)' : F < 0 ? 'Attractive (unlike charges)' : 'No force' },
        { label: 'Potential energy U', value: (K_E * Q1 * Q2) / (k * r), unit: 'J' },
        { label: 'Field of q₁ at q₂', value: Math.abs((K_E * Q1) / (k * r * r)), unit: 'N/C' },
        { label: 'Force in vacuum', value: Math.abs(F * k), unit: 'N' },
      ];
    },
    formula: 'F = (1/4πε₀K)·q₁q₂/r²,  1/4πε₀ = 8.9875517923 × 10⁹ N·m²/C²\nU = (1/4πε₀K)·q₁q₂/r',
  },
  {
    id: 'point-charge-field-potential', name: 'Electric field and potential of point charges', type: 'calc', group: 'Electrostatics',
    desc: 'Net electric field (magnitude, direction, components) and potential at a point due to one or more point charges (superposition).',
    keywords: kw(12, 'electric field', 'electric potential', 'superposition principle', 'point charge', 'field at midpoint', 'kq/r2', 'kq/r', 'vidyut kshetra'),
    inputs: [
      { id: 'list', label: 'Charges: q (µC), x (m), y (m) — one per line', type: 'textarea', value: '3 -0.1 0\n-3 0.1 0', maxLength: 5000, placeholder: '3 -0.1 0\n-3 0.1 0' },
      num('px', 'Point P: x', 'm', 0, { min: -1e9, max: 1e9 }),
      num('py', 'Point P: y', 'm', 0, { min: -1e9, max: 1e9 }),
    ],
    compute({ list, px, py }) {
      const lines = list.split(/\n+/).map((s) => s.trim()).filter(Boolean);
      if (!lines.length) fail('Enter at least one charge as “q x y”');
      if (lines.length > 50) fail('Enter at most 50 charges');
      let ex = 0;
      let ey = 0;
      let V = 0;
      const rows = lines.map((s, i) => {
        const xs = s.split(/[\s,;]+/).map(Number);
        if (xs.length !== 3 || xs.some((x) => !Number.isFinite(x))) fail(`Line ${i + 1}: enter q x y, e.g. 3 -0.1 0`);
        const [q, x, y] = xs;
        const dx = px - x;
        const dy = py - y;
        const r = Math.hypot(dx, dy);
        if (r === 0) fail(`Point P coincides with charge ${i + 1}`);
        const E = (K_E * q * 1e-6) / (r * r);
        ex += (E * dx) / r;
        ey += (E * dy) / r;
        V += (K_E * q * 1e-6) / r;
        return [i + 1, q, r, Math.abs(E), (K_E * q * 1e-6) / r];
      });
      const E = Math.hypot(ex, ey);
      let dir = deg(Math.atan2(ey, ex));
      if (dir < 0) dir += 360;
      return {
        rows: [
          { label: 'Net field |E|', value: E, unit: 'N/C' },
          E > 0 && { label: 'Direction (from +x, anticlockwise)', value: dir, unit: '°', fmt: 2 },
          { label: 'Eₓ', value: ex, unit: 'N/C' },
          { label: 'E_y', value: ey, unit: 'N/C' },
          { label: 'Potential V', value: V, unit: 'V' },
        ],
        table: { head: ['Charge', 'q (µC)', 'Distance (m)', '|E| (N/C)', 'V (V)'], rows },
      };
    },
    formula: 'E = Σ kqᵢ r̂ᵢ / rᵢ² (vector sum);  V = Σ kqᵢ / rᵢ (scalar sum);  k = 8.9875517923 × 10⁹',
  },
  {
    id: 'electric-dipole', name: 'Electric dipole calculator', type: 'calc', group: 'Electrostatics',
    desc: 'Dipole moment, field on the axial and equatorial lines, potential, and torque and energy of a dipole in a uniform field.',
    keywords: kw(12, 'electric dipole', 'dipole moment', 'axial line', 'equatorial line', 'torque on dipole', 'dipole in uniform field', 'potential energy of dipole'),
    inputs: [
      pos('q', 'Charge magnitude q', 'µC', 10, { max: 1e12 }),
      pos('s', 'Separation 2a', 'mm', 5, { max: 1e9 }),
      pos('r', 'Distance from centre r', 'cm', 15, { max: 1e12 }),
      num('e0', 'External uniform field E', 'N/C', 1e4, { min: 0, max: 1e15 }),
      num('th', 'Angle between p and E', '°', 30, { min: 0, max: 180 }),
    ],
    compute({ q, s, r, e0, th }) {
      const a = s / 2000;
      const R = r / 100;
      if (R <= a) fail('Distance from the centre must exceed half the separation (a)');
      const p = q * 1e-6 * (s / 1000);
      const tq = p * e0 * Math.sin(rad(th));
      return [
        { label: 'Dipole moment p', value: p, unit: 'C·m', fmt: 'sci' },
        { label: 'Field on axial line', value: (2 * K_E * p * R) / (R * R - a * a) ** 2, unit: 'N/C' },
        { label: 'Field on equatorial line', value: (K_E * p) / (R * R + a * a) ** 1.5, unit: 'N/C' },
        { label: 'Axial field (short dipole 2kp/r³)', value: (2 * K_E * p) / R ** 3, unit: 'N/C' },
        { label: 'Potential on axial line', value: (K_E * p) / (R * R - a * a), unit: 'V' },
        { label: 'Torque in field pE sin θ', value: Math.abs(tq) < 1e-30 ? 0 : tq, unit: 'N·m' },
        { label: 'Potential energy −pE cos θ', value: -p * e0 * Math.cos(rad(th)), unit: 'J' },
      ];
    },
    formula: 'p = q·2a;  E_axial = 2kpr/(r² − a²)² ≈ 2kp/r³;  E_equatorial = kp/(r² + a²)^(3/2) ≈ kp/r³\nτ = pE sin θ;  U = −pE cos θ',
  },
  {
    id: 'parallel-plate-capacitor', name: 'Parallel-plate capacitor calculator', type: 'calc', group: 'Electrostatics',
    desc: 'Capacitance of a parallel-plate capacitor with air, a full dielectric or a dielectric slab, plus charge, field and stored energy.',
    keywords: kw(12, 'parallel plate capacitor', 'capacitance', 'dielectric', 'dielectric slab', 'eps0 a / d', 'electrostatic potential and capacitance', 'energy stored in capacitor'),
    inputs: [
      pos('a', 'Plate area', 'cm²', 60, { max: 1e12 }),
      pos('d', 'Plate separation d', 'mm', 3, { max: 1e9 }),
      num('k', 'Dielectric constant K', '', 1, { min: 1, max: 1e6, help: 'Air 1, paper ≈ 3.7, mica ≈ 6, water ≈ 80' }),
      opt('t', 'Dielectric slab thickness t (blank = fills the gap)', 'mm', '', { min: 0, max: 1e9 }),
      num('v', 'Applied voltage', 'V', 100, { min: 0, max: 1e9 }),
    ],
    compute({ a, d, k, t, v }) {
      const th = t ?? d;
      if (th > d) fail('Slab thickness cannot exceed the plate separation');
      const A = a * 1e-4;
      const deff = (d - th + th / k) / 1000;
      const C = (EPS0 * A) / deff;
      const Eair = v / deff;
      return [
        { label: 'Capacitance', value: C * 1e12, unit: 'pF' },
        { label: 'Capacitance without dielectric', value: ((EPS0 * A) / (d / 1000)) * 1e12, unit: 'pF' },
        { label: 'Charge Q = CV', value: C * v, unit: 'C', fmt: 'sci' },
        { label: 'Energy stored ½CV²', value: 0.5 * C * v * v, unit: 'J', fmt: 'sci' },
        th < d && { label: 'Field in air gap', value: Eair, unit: 'V/m' },
        th > 0 && k > 1 && { label: 'Field in dielectric', value: Eair / k, unit: 'V/m' },
        th === d && { label: 'Field between plates', value: v / (d / 1000), unit: 'V/m' },
      ];
    },
    formula: 'C = ε₀KA/d (full);  slab: C = ε₀A / (d − t + t/K);  Q = CV;  U = ½CV²\nε₀ = 8.8541878128 × 10⁻¹² F/m',
  },
  (() => {
    const CAP_UNITS = [['1e-12', 'pF'], ['1e-9', 'nF'], ['1e-6', 'µF'], ['1e-3', 'mF'], ['1', 'F']];
    return {
      id: 'capacitor-energy-sharing', name: 'Capacitor energy and charge sharing', type: 'calc', group: 'Electrostatics',
      desc: 'Energy stored in a charged capacitor and the common potential and energy lost when it is connected to a second capacitor.',
      keywords: kw(12, 'energy stored in capacitor', 'half cv2', 'common potential', 'charge sharing', 'energy loss connecting capacitors', 'capacitor energy'),
      inputs: [
        sel('u', 'Capacitance unit', CAP_UNITS, '1e-12'),
        pos('c1', 'Capacitor 1', '', 900, { max: 1e15 }),
        num('v1', 'Voltage on capacitor 1', 'V', 100, { min: -1e9, max: 1e9 }),
        opt('c2', 'Capacitor 2 (optional)', '', 900, { gt: 0, max: 1e15 }),
        num('v2', 'Initial voltage on capacitor 2', 'V', 0, { min: -1e9, max: 1e9 }),
      ],
      compute({ u, c1, v1, c2, v2 }) {
        const C1 = c1 * +u;
        const U1 = 0.5 * C1 * v1 * v1;
        const rows = [
          { label: 'Energy stored in capacitor 1', value: U1, unit: 'J', fmt: 'sci' },
          { label: 'Charge on capacitor 1', value: C1 * v1, unit: 'C', fmt: 'sci' },
        ];
        if (c2 != null) {
          const C2 = c2 * +u;
          const V = (C1 * v1 + C2 * v2) / (C1 + C2);
          const before = U1 + 0.5 * C2 * v2 * v2;
          const after = 0.5 * (C1 + C2) * V * V;
          rows.push(
            { label: 'Common potential after connecting', value: V, unit: 'V' },
            { label: 'Total energy before', value: before, unit: 'J', fmt: 'sci' },
            { label: 'Total energy after', value: after, unit: 'J', fmt: 'sci' },
            { label: 'Energy lost (heat/radiation)', value: before - after, unit: 'J', fmt: 'sci' },
          );
        }
        return rows;
      },
      formula: 'U = ½CV² = Q²/2C = ½QV\nCommon potential V = (C₁V₁ + C₂V₂)/(C₁ + C₂);  loss = C₁C₂(V₁ − V₂)² / 2(C₁ + C₂)',
      note: 'Plates of like polarity joined together. For opposite polarity, enter V₂ as negative.',
    };
  })(),
  {
    id: 'drift-velocity', name: 'Drift velocity and current density calculator', type: 'calc', group: 'Current electricity',
    desc: 'Drift velocity of electrons, current density, field, relaxation time and mobility in a conductor carrying a current.',
    keywords: kw(12, 'drift velocity', 'current density', 'relaxation time', 'mobility', 'free electron density', 'current electricity', 'i = neav'),
    inputs: [
      pos('i', 'Current I', 'A', 1.5, { max: 1e9 }),
      pos('a', 'Cross-section area', 'mm²', 0.1, { max: 1e9 }),
      pos('n', 'Free-electron density n', '1/m³', 8.5e28, { max: 1e32, help: 'Copper ≈ 8.5 × 10²⁸' }),
      opt('rho', 'Resistivity ρ', 'Ω·m', 1.7e-8, { gt: 0, max: 1e20 }),
      opt('l', 'Wire length (for transit time)', 'm', 3, { gt: 0, max: 1e9 }),
    ],
    compute({ i, a, n, rho, l }) {
      const A = a * 1e-6;
      const J = i / A;
      const vd = J / (n * E_CHARGE);
      const rows = [
        { label: 'Drift velocity', value: vd * 1000, unit: 'mm/s' },
        { label: 'Drift velocity', value: vd, unit: 'm/s', fmt: 'sci' },
        { label: 'Current density J', value: J, unit: 'A/m²', fmt: 'sci' },
      ];
      if (rho != null) {
        const tau = M_E / (n * E_CHARGE ** 2 * rho);
        rows.push(
          { label: 'Electric field E = ρJ', value: rho * J, unit: 'V/m' },
          { label: 'Relaxation time τ', value: tau, unit: 's', fmt: 'sci' },
          { label: 'Mobility μ = eτ/m', value: (E_CHARGE * tau) / M_E, unit: 'm²/(V·s)', fmt: 'sci' },
        );
      }
      if (l != null) rows.push({ label: 'Time to drift along the wire', value: humanDuration(l / vd) });
      return rows;
    },
    formula: 'I = neAv_d  ⇒  v_d = I/(neA);  J = I/A = σE\nτ = m/(ne²ρ);  μ = v_d/E = eτ/m',
  },
  {
    id: 'wheatstone-bridge', name: 'Wheatstone bridge calculator', type: 'calc', group: 'Current electricity',
    desc: 'Unknown resistance from a balanced Wheatstone bridge, or the galvanometer current when the bridge is not balanced.',
    keywords: kw(12, 'wheatstone bridge', 'balanced bridge', 'p/q = r/s', 'galvanometer current', 'unknown resistance', 'null point', 'current electricity'),
    inputs: [
      pos('p', 'P (arm AB)', 'Ω', 10, { max: 1e12 }),
      pos('q', 'Q (arm BC)', 'Ω', 20, { max: 1e12 }),
      pos('r', 'R (arm AD)', 'Ω', 15, { max: 1e12 }),
      opt('s', 'S (arm DC, blank = find for balance)', 'Ω', '', { gt: 0, max: 1e12 }),
      num('g', 'Galvanometer resistance G (B–D)', 'Ω', 50, { min: 0, max: 1e12 }),
      num('e', 'Battery EMF (A–C)', 'V', 2, { min: 0, max: 1e9 }),
    ],
    compute({ p, q, r, s, g, e }) {
      if (s == null) {
        return [
          { label: 'S for balance = R·Q/P', value: (r * q) / p, unit: 'Ω' },
          { label: 'Balance condition', value: 'P/Q = R/S → galvanometer shows zero' },
        ];
      }
      const vb = (e * q) / (p + q);
      const vd = (e * s) / (r + s);
      const rth = (p * q) / (p + q) + (r * s) / (r + s);
      if (rth + g === 0) fail('Total resistance in the galvanometer path is zero');
      const ig = (vb - vd) / (rth + g);
      const bal = Math.abs(p * s - q * r) <= 1e-12 * Math.max(p * s, q * r);
      return [
        { label: 'Galvanometer current', value: bal ? 0 : Math.abs(ig) * 1e6, unit: 'µA' },
        { label: 'Bridge', value: bal ? 'Balanced (P/Q = R/S)' : `Unbalanced — current flows ${ig > 0 ? 'B → D' : 'D → B'}` },
        { label: 'S needed for balance', value: (r * q) / p, unit: 'Ω' },
        { label: 'Thevenin resistance seen by galvanometer', value: rth, unit: 'Ω' },
        { label: 'Open-circuit voltage V_B − V_D', value: vb - vd, unit: 'V' },
      ];
    },
    formula: 'Balance: P/Q = R/S ⇒ S = RQ/P\nUnbalanced: I_g = (V_B − V_D)/(R_th + G), V_B = EQ/(P+Q), V_D = ES/(R+S), R_th = PQ/(P+Q) + RS/(R+S)',
    note: 'Battery internal resistance is taken as zero.',
  },
  {
    id: 'metre-bridge', name: 'Metre bridge calculator', type: 'calc', group: 'Current electricity',
    desc: 'Unknown resistance from the balancing length on a metre bridge, with optional resistivity of the wire specimen.',
    keywords: kw(12, 'metre bridge', 'meter bridge', 'slide wire bridge', 'balancing length', 'null point', 'specific resistance', 'resistivity of wire', 'physics practical'),
    inputs: [
      pos('r', 'Known resistance R', 'Ω', 12.5, { max: 1e12 }),
      num('l', 'Balancing length l (from end A)', 'cm', 39.5, { gt: 0, lt: 100 }),
      sel('gap', 'Unknown X is in the', [['left', 'Left gap (end A side)'], ['right', 'Right gap']]),
      opt('wl', 'Length of the specimen wire', 'm', '', { gt: 0, max: 1e6 }),
      opt('wd', 'Diameter of the specimen wire', 'mm', '', { gt: 0, max: 1e6 }),
    ],
    compute({ r, l, gap, wl, wd }) {
      const X = gap === 'left' ? (r * l) / (100 - l) : (r * (100 - l)) / l;
      return [
        { label: 'Unknown resistance X', value: X, unit: 'Ω' },
        { label: 'Ratio X/R', value: X / r },
        wl != null && wd != null && { label: 'Resistivity ρ = Xπd²/4L', value: (X * Math.PI * (wd / 1000) ** 2) / (4 * wl), unit: 'Ω·m', fmt: 'sci' },
      ];
    },
    formula: 'X/R = l/(100 − l)  (X in the left gap)  ⇒  X = R·l/(100 − l)\nρ = X·πd²/(4L)',
    note: 'Most accurate when the null point is near the middle (≈ 50 cm).',
  },
  {
    id: 'potentiometer-calculator', name: 'Potentiometer calculator (EMF and internal resistance)', type: 'calc', group: 'Current electricity',
    desc: 'Compare EMFs of two cells or find a cell’s internal resistance from potentiometer balancing lengths.',
    keywords: kw(12, 'potentiometer', 'compare emf', 'internal resistance of cell', 'balancing length', 'potential gradient', 'e1/e2 = l1/l2', 'physics practical'),
    inputs: [
      sel('mode', 'Experiment', [['compare', 'Compare EMFs E₁/E₂ = l₁/l₂'], ['internal', 'Internal resistance r = R(l₁/l₂ − 1)']]),
      pos('l1', 'Balancing length l₁', 'cm', 67.3, { max: 1e5, help: 'Internal resistance: open circuit (no R)' }),
      pos('l2', 'Balancing length l₂', 'cm', 82.3, { max: 1e5, help: 'Internal resistance: with shunt R' }),
      opt('e1', 'Known EMF E₁', 'V', 1.02, { gt: 0, max: 1e6 }),
      pos('r', 'Shunt resistance R', 'Ω', 9.5, { max: 1e12 }),
    ],
    compute({ mode, l1, l2, e1, r }) {
      if (mode === 'compare') {
        return [
          { label: 'E₁ / E₂', value: l1 / l2, fmt: 4 },
          e1 != null && { label: 'Unknown EMF E₂', value: (e1 * l2) / l1, unit: 'V' },
          e1 != null && { label: 'Potential gradient', value: e1 / l1, unit: 'V/cm' },
        ];
      }
      if (l2 > l1) fail('With the shunt connected the balancing length l₂ must be shorter than l₁');
      return [
        { label: 'Internal resistance r', value: r * (l1 / l2 - 1), unit: 'Ω' },
        { label: 'Terminal voltage ÷ EMF (V/E)', value: l2 / l1, fmt: 4 },
      ];
    },
    formula: 'E₁/E₂ = l₁/l₂;  r = R(l₁ − l₂)/l₂',
  },
  {
    id: 'cells-series-parallel', name: 'Cells in series and parallel calculator', type: 'calc', group: 'Current electricity',
    desc: 'Equivalent EMF, internal resistance, current and terminal voltage for cells in series, parallel or mixed grouping.',
    keywords: kw(12, 'combination of cells', 'cells in series', 'cells in parallel', 'mixed grouping', 'internal resistance', 'terminal voltage', 'equivalent emf'),
    inputs: [
      sel('mode', 'Arrangement', [['grid', 'Identical cells: n in series × m rows in parallel'], ['two', 'Two different cells']]),
      num('e', 'EMF of each cell / cell 1', 'V', 1.5, { min: 0, max: 1e6 }),
      num('r', 'Internal resistance of each cell / cell 1', 'Ω', 0.5, { min: 0, max: 1e9 }),
      int('ns', 'Cells in series per row (n)', 4, { min: 1, max: 10000 }),
      int('np', 'Rows in parallel (m)', 1, { min: 1, max: 10000 }),
      num('e2', 'EMF of cell 2', 'V', 1, { min: 0, max: 1e6 }),
      num('r2', 'Internal resistance of cell 2', 'Ω', 1, { min: 0, max: 1e9 }),
      sel('conn', 'Two cells joined', [['series', 'Series (aiding)'], ['opposing', 'Series (opposing)'], ['parallel', 'Parallel']]),
      num('load', 'External resistance R', 'Ω', 4, { min: 0, max: 1e12 }),
    ],
    compute({ mode, e, r, ns, np, e2, r2, conn, load }) {
      let E;
      let ri;
      if (mode === 'grid') {
        E = ns * e;
        ri = (ns * r) / np;
      } else if (conn === 'parallel') {
        if (r + r2 === 0) fail('Two ideal cells (zero internal resistance) cannot be joined in parallel');
        E = (e * r2 + e2 * r) / (r + r2);
        ri = (r * r2) / (r + r2);
      } else {
        E = conn === 'series' ? e + e2 : Math.abs(e - e2);
        ri = r + r2;
      }
      if (load + ri === 0) fail('Short circuit with ideal cells: the current is unlimited');
      const I = E / (load + ri);
      return [
        { label: 'Current I', value: I, unit: 'A' },
        { label: 'Equivalent EMF', value: E, unit: 'V' },
        { label: 'Equivalent internal resistance', value: ri, unit: 'Ω' },
        { label: 'Terminal voltage', value: I * load, unit: 'V' },
        { label: 'Power in external resistor', value: I * I * load, unit: 'W' },
        ri > 0 && { label: 'Max power when R = r_eq', value: (E * E) / (4 * ri), unit: 'W' },
      ];
    },
    formula: 'Series: E = ΣEᵢ, r = Σrᵢ;  parallel (two): E = (E₁r₂ + E₂r₁)/(r₁ + r₂), r = r₁r₂/(r₁ + r₂)\nGrid n × m: E = nE, r = nr/m;  I = E/(R + r)',
  },
  {
    id: 'kirchhoff-two-loop', name: 'Kirchhoff’s laws two-loop circuit solver', type: 'calc', group: 'Current electricity',
    desc: 'Branch currents of a two-loop (three-branch) circuit with a battery and resistor in each branch, using Kirchhoff’s laws.',
    keywords: kw(12, 'kirchhoff laws', 'kirchhoffs rules', 'junction rule', 'loop rule', 'kcl kvl', 'two loop circuit', 'mesh analysis', 'branch currents'),
    inputs: [
      num('e1', 'Left branch EMF E₁', 'V', 12, { min: -1e6, max: 1e6, help: '+ when the battery pushes current up toward the top junction' }),
      pos('r1', 'Left branch resistance R₁', 'Ω', 2, { max: 1e12 }),
      num('e3', 'Middle branch EMF E₃', 'V', 0, { min: -1e6, max: 1e6 }),
      pos('r3', 'Middle branch resistance R₃', 'Ω', 4, { max: 1e12 }),
      num('e2', 'Right branch EMF E₂', 'V', 6, { min: -1e6, max: 1e6 }),
      pos('r2', 'Right branch resistance R₂', 'Ω', 3, { max: 1e12 }),
    ],
    compute({ e1, r1, e2, r2, e3, r3 }) {
      const br = [{ n: 'Left (E₁, R₁)', E: e1, R: r1 }, { n: 'Middle (E₃, R₃)', E: e3, R: r3 }, { n: 'Right (E₂, R₂)', E: e2, R: r2 }];
      const { V, I } = nodeBranches(br);
      const clean = (x) => (Math.abs(x) < 1e-12 ? 0 : x);
      return {
        rows: [
          { label: 'I₁ (left branch, upward)', value: clean(I[0]), unit: 'A' },
          { label: 'I₃ (middle branch, upward)', value: clean(I[1]), unit: 'A' },
          { label: 'I₂ (right branch, upward)', value: clean(I[2]), unit: 'A' },
          { label: 'Top junction voltage (bottom = 0 V)', value: V, unit: 'V' },
          { label: 'Junction rule check I₁ + I₂ + I₃', value: clean(I[0] + I[1] + I[2]), unit: 'A' },
        ],
        table: {
          head: ['Branch', 'EMF (V)', 'R (Ω)', 'Current up (A)', 'Power from EMF (W)', 'Heat in R (W)'],
          rows: br.map((b, i) => [b.n, b.E, b.R, clean(I[i]), clean(b.E * I[i]), I[i] ** 2 * b.R]),
        },
        note: 'Negative current = flows downward in that branch. Loop rule: Eᵢ − IᵢRᵢ = V for every branch.',
      };
    },
    formula: 'Junction: I₁ + I₂ + I₃ = 0 (all taken upward)\nLoops: E₁ − I₁R₁ = E₃ − I₃R₃ = E₂ − I₂R₂ = V\n⇒ V = Σ(Eᵢ/Rᵢ) / Σ(1/Rᵢ)  (Millman)',
  },

  // ---------- Magnetism and EMI ----------
  {
    id: 'magnetic-field-current', name: 'Magnetic field of a current (wire, loop, solenoid, toroid)', type: 'calc', group: 'Magnetism and induction',
    desc: 'Magnetic field of a long straight wire, a circular coil (centre or axis), a solenoid or a toroid using Biot–Savart/Ampère.',
    keywords: kw(12, 'magnetic field', 'biot savart law', 'amperes circuital law', 'solenoid', 'toroid', 'circular loop', 'straight wire', 'moving charges and magnetism', 'mu0 n i'),
    inputs: [
      sel('cfg', 'Configuration', [['wire', 'Long straight wire'], ['centre', 'Circular coil — centre'], ['axis', 'Circular coil — on axis'], ['solenoid', 'Long solenoid (inside)'], ['toroid', 'Toroid (inside core)']], 'solenoid'),
      num('i', 'Current I', 'A', 5, { min: 0, max: 1e9 }),
      pos('r', 'Distance / coil radius / toroid mean radius', 'cm', 1, { max: 1e9 }),
      int('n', 'Number of turns N', 500, { min: 1, max: 1e9 }),
      pos('l', 'Solenoid length', 'cm', 50, { max: 1e9 }),
      num('x', 'Distance along axis x', 'cm', 5, { min: 0, max: 1e9 }),
      num('mur', 'Relative permeability μr of core', '', 1, { min: 1e-6, max: 1e7 }),
    ],
    compute({ cfg, i, r, n, l, x, mur }) {
      const mu = MU0 * mur;
      const R = r / 100;
      const B = {
        wire: () => (mu * i) / (2 * Math.PI * R),
        centre: () => (mu * n * i) / (2 * R),
        axis: () => (mu * n * i * R * R) / (2 * (R * R + (x / 100) ** 2) ** 1.5),
        solenoid: () => (mu * (n / (l / 100)) * i),
        toroid: () => (mu * n * i) / (2 * Math.PI * R),
      }[cfg]();
      return [
        { label: 'Magnetic field B', value: B, unit: 'T', fmt: 'sci' },
        { label: 'Magnetic field', value: B * 1e4, unit: 'gauss' },
        { label: 'Magnetic field', value: B * 1e6, unit: 'µT' },
        cfg === 'solenoid' && { label: 'Turns per metre n', value: n / (l / 100) },
        (cfg === 'centre' || cfg === 'axis') && { label: 'Magnetic moment NIA', value: n * i * Math.PI * R * R, unit: 'A·m²' },
      ];
    },
    formula: 'Wire: B = μ₀I/(2πr);  coil centre: B = μ₀NI/(2R);  axis: B = μ₀NIR²/[2(R² + x²)^(3/2)]\nSolenoid: B = μ₀nI;  toroid: B = μ₀NI/(2πr);  μ₀ = 1.25663706212 × 10⁻⁶ N/A²',
  },
  {
    id: 'charged-particle-magnetic-field', name: 'Charged particle in a magnetic field (Lorentz force, cyclotron)', type: 'calc', group: 'Magnetism and induction',
    desc: 'Magnetic Lorentz force, radius of the circular/helical path, period, cyclotron frequency and pitch for a moving charge.',
    keywords: kw(12, 'lorentz force', 'qvb', 'radius of circular path', 'cyclotron frequency', 'helical path', 'pitch of helix', 'cyclotron', 'motion of charge in magnetic field'),
    inputs: [
      sel('p', 'Particle', [...PARTICLES.map(([id, l]) => [id, l]), ['custom', 'Custom']]),
      pos('m', 'Custom mass', 'kg', 1.6726e-27, { max: 1e6 }),
      num('q', 'Custom charge', 'e', 1, { min: -1e6, max: 1e6 }),
      { ...pos('v', 'Speed', 'm/s', 3e7), lt: C },
      pos('b', 'Magnetic field B', 'T', 6e-4, { max: 1e6 }),
      num('th', 'Angle between v and B', '°', 90, { min: 0, max: 180 }),
      opt('rd', 'Cyclotron dee radius (optional)', 'm', '', { gt: 0, max: 1e6 }),
    ],
    compute({ p, m, q, v, b, th, rd }) {
      const pr = PARTICLES.find((x) => x[0] === p);
      const mass = pr ? pr[2] : m;
      const Q = Math.abs(pr ? pr[3] : q * E_CHARGE);
      if (Q === 0) fail('Charge must be non-zero');
      const vp = v * Math.sin(rad(th));
      const T = (2 * Math.PI * mass) / (Q * b);
      const rows = [
        { label: 'Magnetic force qvB sin θ', value: Q * vp * b, unit: 'N', fmt: 'sci' },
        { label: 'Radius of path', value: (mass * vp) / (Q * b), unit: 'm' },
        { label: 'Cyclotron frequency qB/2πm', value: 1 / T, unit: 'Hz', fmt: 'sci' },
        { label: 'Period', value: T, unit: 's', fmt: 'sci' },
        { label: 'Angular frequency', value: (Q * b) / mass, unit: 'rad/s', fmt: 'sci' },
        th % 180 !== 90 && th % 180 !== 0 && { label: 'Pitch of helix', value: v * Math.cos(rad(th)) * T, unit: 'm' },
      ];
      if (rd != null) rows.push({ label: 'Max kinetic energy in cyclotron q²B²R²/2m', value: (Q * b * rd) ** 2 / (2 * mass) / E_CHARGE / 1e6, unit: 'MeV' });
      return rows;
    },
    formula: 'F = qvB sin θ;  r = mv sin θ/(qB);  f_c = qB/(2πm);  pitch = v cos θ · T\nCyclotron: KE_max = q²B²R²/(2m)',
    note: 'Non-relativistic; accurate when v ≪ c. CODATA 2018 particle masses.',
  },
  {
    id: 'parallel-currents-force', name: 'Force between parallel currents', type: 'calc', group: 'Magnetism and induction',
    desc: 'Force per unit length and total force between two long parallel current-carrying wires, and whether they attract or repel.',
    keywords: kw(12, 'force between parallel wires', 'parallel currents', 'definition of ampere', 'mu0 i1 i2 / 2 pi d', 'attract repel wires'),
    inputs: [
      num('i1', 'Current I₁', 'A', 1, { min: -1e9, max: 1e9, help: 'Use opposite signs for opposite directions' }),
      num('i2', 'Current I₂', 'A', 1, { min: -1e9, max: 1e9 }),
      pos('d', 'Separation d', 'cm', 100, { max: 1e12 }),
      pos('l', 'Length of wire', 'm', 1, { max: 1e12 }),
    ],
    compute({ i1, i2, d, l }) {
      const f = (MU0 * i1 * i2) / (2 * Math.PI * (d / 100));
      return [
        { label: 'Force per unit length', value: Math.abs(f), unit: 'N/m', fmt: 'sci' },
        { label: 'Total force', value: Math.abs(f) * l, unit: 'N', fmt: 'sci' },
        { label: 'Nature', value: f > 0 ? 'Attractive (same direction)' : f < 0 ? 'Repulsive (opposite directions)' : 'No force' },
        { label: 'Field of wire 1 at wire 2', value: (MU0 * Math.abs(i1)) / (2 * Math.PI * (d / 100)), unit: 'T', fmt: 'sci' },
      ];
    },
    formula: 'F/L = μ₀I₁I₂/(2πd);  like currents attract, unlike repel',
  },
  {
    id: 'faraday-induced-emf', name: 'Faraday’s law induced EMF calculator', type: 'calc', group: 'Magnetism and induction',
    desc: 'Induced EMF, current and charge in a coil when the magnetic flux through it changes (Faraday’s and Lenz’s laws).',
    keywords: kw(12, 'faraday law', 'induced emf', 'electromagnetic induction', 'magnetic flux', 'lenz law', 'rate of change of flux', 'induced current', 'induced charge'),
    inputs: [
      int('n', 'Turns N', 1, { min: 1, max: 1e9 }),
      pos('a', 'Coil area', 'cm²', 100, { max: 1e12 }),
      num('b1', 'Initial field B₁', 'T', 0.1, { min: -1e6, max: 1e6 }),
      num('b2', 'Final field B₂', 'T', 0, { min: -1e6, max: 1e6 }),
      num('th', 'Angle between B and coil normal', '°', 45, { min: 0, max: 180 }),
      pos('dt', 'Time for the change', 's', 0.7, { max: 1e9 }),
      opt('r', 'Coil resistance', 'Ω', 0.5, { gt: 0, max: 1e12 }),
    ],
    compute({ n, a, b1, b2, th, dt, r }) {
      const A = a * 1e-4;
      const c = Math.cos(rad(th));
      const dphi = (b2 - b1) * A * (Math.abs(c) < 1e-12 ? 0 : c);
      const emf = (-n * dphi) / dt;
      return [
        { label: 'Induced EMF (magnitude)', value: Math.abs(emf), unit: 'V' },
        { label: 'Change in flux ΔΦ (per turn)', value: dphi, unit: 'Wb', fmt: 'sci' },
        { label: 'Initial flux NΦ₁', value: n * b1 * A * c, unit: 'Wb', fmt: 'sci' },
        r != null && { label: 'Induced current', value: Math.abs(emf) / r, unit: 'A' },
        r != null && { label: 'Charge that flows NΔΦ/R', value: Math.abs(n * dphi) / r, unit: 'C', fmt: 'sci' },
        { label: 'Direction (Lenz)', value: dphi === 0 ? 'No EMF' : 'Opposes the change in flux' },
      ];
    },
    formula: 'Φ = BA cos θ;  ε = −N·ΔΦ/Δt;  I = ε/R;  Q = N|ΔΦ|/R (independent of time)',
    note: 'Average EMF for a steady change over Δt.',
  },
  {
    id: 'motional-emf', name: 'Motional EMF and AC generator EMF', type: 'calc', group: 'Magnetism and induction',
    desc: 'EMF induced in a rod moving through a field (Blv), a rod rotating about one end (½Bωl²) or a coil rotating in a field (NBAω).',
    keywords: kw(12, 'motional emf', 'blv', 'rotating rod emf', 'ac generator', 'nbaw', 'peak emf', 'electromagnetic induction', 'wing tip voltage'),
    inputs: [
      sel('mode', 'Situation', [['rod', 'Rod sliding/moving: ε = Blv'], ['spin', 'Rod rotating about one end: ε = ½Bωl²'], ['coil', 'Coil rotating (generator): ε₀ = NBAω']]),
      num('b', 'Magnetic field B', 'T', 0.5, { min: 0, max: 1e6 }),
      pos('l', 'Rod length l', 'm', 1, { max: 1e9 }),
      num('v', 'Rod speed v (⊥ to B and rod)', 'm/s', 2, { min: 0, max: 1e9 }),
      num('w', 'Angular speed ω', 'rad/s', 400, { min: 0, max: 1e9 }),
      int('n', 'Coil turns N', 20, { min: 1, max: 1e9 }),
      pos('a', 'Coil area', 'cm²', 201.06, { max: 1e12 }),
      opt('r', 'Circuit resistance', 'Ω', '', { gt: 0, max: 1e12 }),
    ],
    compute({ mode, b, l, v, w, n, a, r }) {
      const emf = mode === 'rod' ? b * l * v : mode === 'spin' ? 0.5 * b * w * l * l : n * b * (a * 1e-4) * w;
      const I = r != null ? emf / r : null;
      return [
        { label: mode === 'coil' ? 'Peak EMF ε₀' : 'Induced EMF', value: emf, unit: 'V' },
        mode === 'coil' && { label: 'RMS EMF ε₀/√2', value: emf / Math.SQRT2, unit: 'V' },
        mode === 'coil' && { label: 'Frequency ω/2π', value: w / (2 * Math.PI), unit: 'Hz' },
        I != null && { label: mode === 'coil' ? 'Peak current' : 'Current', value: I, unit: 'A' },
        I != null && mode === 'rod' && { label: 'Force needed to keep the rod moving BIl', value: b * I * l, unit: 'N' },
        I != null && mode !== 'coil' && { label: 'Power dissipated', value: emf * I, unit: 'W' },
      ];
    },
    formula: 'Sliding rod: ε = Blv;  rotating rod: ε = ½Bωl²;  coil: ε = NBAω sin ωt, ε₀ = NBAω',
  },
  {
    id: 'solenoid-inductance-energy', name: 'Solenoid self/mutual inductance and magnetic energy', type: 'calc', group: 'Magnetism and induction',
    desc: 'Self-inductance of a long solenoid, mutual inductance with a coaxial coil and the magnetic energy ½LI² stored at a current.',
    keywords: kw(12, 'self inductance', 'mutual inductance', 'inductance of solenoid', 'energy stored in inductor', 'half li2', 'magnetic energy density', 'electromagnetic induction'),
    inputs: [
      int('n1', 'Turns N₁', 500, { min: 1, max: 1e9 }),
      pos('l', 'Solenoid length', 'cm', 50, { max: 1e9 }),
      pos('r', 'Radius', 'cm', 1, { max: 1e9 }),
      num('mur', 'Relative permeability μr of core', '', 1, { min: 1e-6, max: 1e7 }),
      num('i', 'Current I', 'A', 2, { min: 0, max: 1e9 }),
      int('n2', 'Turns N₂ of a second coaxial coil (0 = none)', 0, { min: 0, max: 1e9 }),
    ],
    compute({ n1, l, r, mur, i, n2 }) {
      const len = l / 100;
      const A = Math.PI * (r / 100) ** 2;
      const mu = MU0 * mur;
      const L = (mu * n1 * n1 * A) / len;
      const B = (mu * n1 * i) / len;
      return [
        { label: 'Self-inductance L', value: L * 1000, unit: 'mH' },
        { label: 'Energy stored ½LI²', value: 0.5 * L * i * i, unit: 'J', fmt: 'sci' },
        { label: 'Field inside B', value: B, unit: 'T', fmt: 'sci' },
        { label: 'Energy density B²/2μ', value: (B * B) / (2 * mu), unit: 'J/m³' },
        { label: 'Flux linkage LI', value: L * i, unit: 'Wb', fmt: 'sci' },
        n2 > 0 && { label: 'Mutual inductance M', value: ((mu * n1 * n2 * A) / len) * 1000, unit: 'mH' },
      ];
    },
    formula: 'L = μ₀μr N²A/l;  M = μ₀μr N₁N₂A/l (coaxial, same radius and length);  U = ½LI²;  u = B²/(2μ)',
    note: 'Long-solenoid approximation (length ≫ radius); end effects ignored.',
  },
  (() => {
    // [peak→rms factor, peak→average (rectified) factor]
    const WAVES = { sine: [Math.SQRT1_2, 2 / Math.PI], square: [1, 1], triangle: [1 / Math.sqrt(3), 0.5] };
    return {
      id: 'ac-rms-peak-average', name: 'AC RMS, peak and average value converter', type: 'calc', group: 'Magnetism and induction',
      desc: 'Convert between peak, RMS, average (half-cycle) and peak-to-peak values of sine, square or triangle AC voltage or current.',
      keywords: kw(12, 'rms value', 'peak value', 'average value', 'peak to peak', 'form factor', 'crest factor', 'alternating current', '220 v peak', 'i rms = i0 / root 2'),
      inputs: [
        num('x', 'Value', 'V or A', 220, { min: 0, max: 1e12 }),
        sel('type', 'Value given is', [['rms', 'RMS'], ['peak', 'Peak (amplitude)'], ['avg', 'Average over half cycle'], ['pp', 'Peak-to-peak']]),
        sel('wave', 'Waveform', [['sine', 'Sine'], ['square', 'Square'], ['triangle', 'Triangle']]),
      ],
      compute({ x, type, wave }) {
        const [kr, ka] = WAVES[wave];
        const peak = { rms: x / kr, peak: x, avg: x / ka, pp: x / 2 }[type];
        return [
          { label: 'Peak value', value: peak },
          { label: 'RMS value', value: peak * kr },
          { label: 'Average (half-cycle)', value: peak * ka },
          { label: 'Peak-to-peak', value: 2 * peak },
          { label: 'Form factor (RMS/average)', value: kr / ka, fmt: 4 },
          { label: 'Crest factor (peak/RMS)', value: 1 / kr, fmt: 4 },
        ];
      },
      formula: 'Sine: I_rms = I₀/√2 ≈ 0.707I₀;  I_avg (half cycle) = 2I₀/π ≈ 0.637I₀\nSquare: rms = avg = peak;  triangle: rms = peak/√3, avg = peak/2',
      note: 'The average over a full cycle of a symmetric AC wave is zero.',
    };
  })(),
  

  // ---------- Optics ----------
  {
    id: 'lens-power-combination', name: 'Lens power and combination of lenses', type: 'calc', group: 'Ray optics and instruments',
    desc: 'Power in dioptres of each lens and the equivalent power and focal length of lenses in contact or two lenses separated by d.',
    keywords: kw(12, 'power of lens', 'dioptre', 'diopter', 'combination of lenses', 'lenses in contact', 'equivalent focal length', 'ray optics', 'spectacle power'),
    inputs: [
      { id: 'list', label: 'Focal lengths (cm, + convex, − concave)', type: 'textarea', value: '10, -20', maxLength: 2000, placeholder: '10, -20' },
      num('d', 'Separation (two lenses only, 0 = in contact)', 'cm', 0, { min: 0, max: 1e6 }),
    ],
    compute({ list, d }) {
      const fs = parseList(list, { label: 'Focal lengths' });
      if (fs.length > 50) fail('Enter at most 50 lenses');
      if (fs.some((f) => f === 0)) fail('Focal length cannot be zero');
      if (d > 0 && fs.length !== 2) fail('Separation applies to exactly two lenses');
      const ps = fs.map((f) => 100 / f);
      const P = d > 0 ? ps[0] + ps[1] - (d / 100) * ps[0] * ps[1] : ps.reduce((a, p) => a + p, 0);
      const zero = Math.abs(P) < 1e-12;
      return {
        rows: [
          { label: 'Equivalent power', value: zero ? 0 : P, unit: 'D' },
          zero ? { label: 'Equivalent focal length', value: 'Infinite (acts like a plane glass)' } : { label: 'Equivalent focal length', value: 100 / P, unit: 'cm' },
          { label: 'Nature', value: zero ? 'Neither' : P > 0 ? 'Converging (convex)' : 'Diverging (concave)' },
        ],
        table: { head: ['Lens', 'f (cm)', 'Power (D)'], rows: fs.map((f, i) => [i + 1, f, ps[i]]) },
      };
    },
    formula: 'P = 1/f (f in metres) = 100/f(cm) dioptres\nIn contact: P = P₁ + P₂ + …;  separated by d: P = P₁ + P₂ − dP₁P₂',
  },
  {
    id: 'lens-makers-formula', name: 'Lens maker’s formula calculator', type: 'calc', group: 'Ray optics and instruments',
    desc: 'Focal length and power of a thin lens from its refractive index, surrounding medium and radii of curvature (sign convention).',
    keywords: kw(12, 'lens makers formula', 'lens maker formula', 'radius of curvature', 'focal length', 'refractive index', 'lens in water', 'ray optics'),
    inputs: [
      pos('n', 'Refractive index of lens', '', 1.5, { max: 10 }),
      pos('nm', 'Refractive index of medium', '', 1, { max: 10, help: 'Air 1, water 1.33' }),
      opt('r1', 'R₁ (first surface, blank = plane)', 'cm', 20, { min: -1e9, max: 1e9 }),
      opt('r2', 'R₂ (second surface, blank = plane)', 'cm', -20, { min: -1e9, max: 1e9 }),
    ],
    compute({ n, nm, r1, r2 }) {
      if (r1 === 0 || r2 === 0) fail('Radius of curvature cannot be zero (leave blank for a plane surface)');
      const c1 = r1 == null ? 0 : 1 / r1;
      const c2 = r2 == null ? 0 : 1 / r2;
      const inv = (n / nm - 1) * (c1 - c2);
      if (Math.abs(inv) < 1e-15) fail('No focusing: equal curvatures or lens index equal to the medium');
      const f = 1 / inv;
      return [
        { label: 'Focal length', value: f, unit: 'cm' },
        { label: 'Power (in this medium, 100/f)', value: 100 / f, unit: 'D' },
        { label: 'Nature', value: f > 0 ? 'Converging' : 'Diverging' },
        { label: 'Relative refractive index n/n_m', value: n / nm, fmt: 4 },
      ];
    },
    formula: '1/f = (n_lens/n_medium − 1)(1/R₁ − 1/R₂)  (Cartesian signs: R positive when the centre is on the outgoing side)',
    note: 'Double convex: R₁ > 0, R₂ < 0. A convex lens (n = 1.5) becomes diverging in a medium with n > 1.5.',
  },
  {
    id: 'prism-deviation', name: 'Prism deviation and refractive index calculator', type: 'calc', group: 'Ray optics and instruments',
    desc: 'Refractive index from prism angle and minimum deviation, or deviation for a given incidence, with an i–δ table.',
    keywords: kw(12, 'prism', 'angle of minimum deviation', 'refractive index of prism', 'angle of deviation', 'i delta curve', 'prism formula', 'ray optics', 'physics practical'),
    inputs: [
      sel('mode', 'Find', [['n', 'Refractive index from minimum deviation'], ['dev', 'Deviation from refractive index']]),
      num('a', 'Prism angle A', '°', 60, { gt: 0, lt: 180 }),
      num('dm', 'Minimum deviation δm', '°', 30, { min: 0, lt: 180 }),
      num('n', 'Refractive index n', '', 1.5, { gt: 1, max: 10 }),
      opt('i', 'Angle of incidence i (optional)', '°', 50, { min: 0, max: 90 }),
    ],
    compute({ mode, a, dm, n, i }) {
      let nn = n;
      let dmin = dm;
      if (mode === 'n') {
        if (a + dm >= 180) fail('A + δm must be less than 180°');
        nn = Math.sin(rad((a + dm) / 2)) / Math.sin(rad(a / 2));
      } else {
        const s = n * Math.sin(rad(a / 2));
        if (s > 1) fail('No emergent ray: prism angle exceeds twice the critical angle');
        dmin = 2 * deg(Math.asin(s)) - a;
      }
      const dev = (ii) => {
        const r1 = deg(Math.asin(Math.sin(rad(ii)) / nn));
        const s2 = nn * Math.sin(rad(a - r1));
        if (a - r1 < -90 || s2 > 1 || s2 < -1) return null;
        return ii + deg(Math.asin(s2)) - a;
      };
      const rows = [
        mode === 'n' ? { label: 'Refractive index n', value: nn, fmt: 4 } : { label: 'Minimum deviation δm', value: dmin, unit: '°', fmt: 2 },
        mode === 'n' && { label: 'Speed of light in prism', value: C / nn / 1000, unit: 'km/s' },
        { label: 'Incidence at minimum deviation (A + δm)/2', value: (a + dmin) / 2, unit: '°', fmt: 2 },
        { label: 'Refraction angle inside r = A/2', value: a / 2, unit: '°', fmt: 2 },
        { label: 'Critical angle', value: deg(Math.asin(1 / nn)), unit: '°', fmt: 2 },
      ];
      if (i != null) {
        const d = dev(i);
        rows.push(d == null ? { label: `Deviation at i = ${sig(i)}°`, value: 'No emergent ray (total internal reflection at second face)' } : { label: `Deviation at i = ${sig(i)}°`, value: d, unit: '°', fmt: 2 });
      }
      const table = [];
      for (let ii = 0; ii <= 90; ii += 5) {
        const d = dev(ii);
        if (d != null) table.push([ii, d]);
      }
      return { rows, table: { head: ['Incidence i (°)', 'Deviation δ (°)'], rows: table } };
    },
    formula: 'n = sin[(A + δm)/2] / sin(A/2)\nδ = i + e − A;  sin i = n sin r₁;  r₁ + r₂ = A;  n sin r₂ = sin e',
  },
  {
    id: 'prism-dispersion', name: 'Dispersion by a thin prism calculator', type: 'calc', group: 'Ray optics and instruments',
    desc: 'Deviation of violet, red and mean light, angular dispersion and dispersive power of a thin prism.',
    keywords: kw(12, 'dispersion', 'angular dispersion', 'dispersive power', 'thin prism', 'violet red deviation', 'spectrum', 'ray optics'),
    inputs: [
      num('a', 'Prism angle A (thin prism)', '°', 10, { gt: 0, max: 20 }),
      pos('nv', 'Refractive index for violet nᵥ', '', 1.532, { max: 10 }),
      pos('nr', 'Refractive index for red n_r', '', 1.514, { max: 10 }),
      opt('ny', 'Mean (yellow) index n_y (blank = average)', '', '', { gt: 0, max: 10 }),
    ],
    compute({ a, nv, nr, ny }) {
      if (nv <= nr) fail('Violet light must have the larger refractive index (nᵥ > n_r)');
      const nm = ny ?? (nv + nr) / 2;
      if (nm <= 1) fail('Mean refractive index must be greater than 1');
      return [
        { label: 'Angular dispersion δᵥ − δ_r', value: (nv - nr) * a, unit: '°' },
        { label: 'Dispersive power ω', value: (nv - nr) / (nm - 1), fmt: 4 },
        { label: 'Deviation of violet', value: (nv - 1) * a, unit: '°' },
        { label: 'Deviation of red', value: (nr - 1) * a, unit: '°' },
        { label: 'Mean deviation', value: (nm - 1) * a, unit: '°' },
      ];
    },
    formula: 'Thin prism: δ = (n − 1)A;  angular dispersion = (nᵥ − n_r)A;  ω = (nᵥ − n_r)/(n_y − 1)',
  },
  solver({
    id: 'apparent-depth', name: 'Real and apparent depth calculator', group: 'Ray optics and instruments',
    desc: 'Apparent depth of an object under a liquid or glass slab seen from above, the normal shift, or the refractive index.',
    keywords: kw(12, 'apparent depth', 'real depth', 'normal shift', 'refraction', 'refractive index of water', 'coin in water', 'ray optics', 'tank bottom'),
    vars: [pos('app', 'Apparent depth', 'cm', 9.4, { max: 1e9 }), pos('real', 'Real depth', 'cm', 12.5, { max: 1e9 }), pos('n', 'Refractive index (relative to observer)', '', 1.33, { max: 10 })],
    solve: { app: ({ real, n }) => real / n, real: ({ app, n }) => app * n, n: ({ real, app }) => real / app },
    extra: ({ real, app }) => [{ label: 'Normal shift (image raised by)', value: real - app, unit: 'cm' }],
    formula: 'n = real depth / apparent depth;  shift = t(1 − 1/n)',
    note: 'Viewed along the normal (near-normal incidence).',
  }),
  {
    id: 'youngs-double-slit', name: 'Young’s double slit experiment calculator', type: 'calc', group: 'Wave optics',
    desc: 'Fringe width, positions of bright and dark fringes and angular fringe width in Young’s double-slit interference.',
    keywords: kw(12, 'youngs double slit', 'ydse', 'fringe width', 'interference', 'bright fringe', 'dark fringe', 'wave optics', 'beta = lambda d / d'),
    inputs: [
      pos('lam', 'Wavelength λ', 'nm', 600, { max: 1e9 }),
      pos('d', 'Slit separation d', 'mm', 0.28, { max: 1e6 }),
      pos('D', 'Slit-to-screen distance D', 'm', 1.4, { max: 1e6 }),
      int('n', 'Fringe order n', 4, { min: 0, max: 1000 }),
      num('mu', 'Refractive index of medium', '', 1, { min: 1, max: 10 }),
    ],
    compute({ lam, d, D, n, mu }) {
      const l = (lam * 1e-9) / mu;
      const beta = (l * D) / (d / 1000);
      const kmax = Math.floor((d / 1000) / l);
      return {
        rows: [
          { label: 'Fringe width β', value: beta * 1000, unit: 'mm' },
          { label: `Position of bright fringe ${n}`, value: n * beta * 1000, unit: 'mm' },
          n > 0 && { label: `Position of dark fringe ${n}`, value: (n - 0.5) * beta * 1000, unit: 'mm' },
          { label: 'Angular fringe width λ/d', value: l / (d / 1000), unit: 'rad', fmt: 'sci' },
          { label: 'Highest possible order', value: kmax, fmt: 'int' },
        ],
        table: {
          head: ['Order', 'Bright fringe (mm)', 'Dark fringe (mm)'],
          rows: Array.from({ length: Math.min(11, kmax + 1) }, (_, k) => [k, k * beta * 1000, k ? (k - 0.5) * beta * 1000 : '—']),
        },
      };
    },
    formula: 'β = λD/d;  bright: yₙ = nλD/d;  dark: yₙ = (n − ½)λD/d;  angular width θ = λ/d\nIn a medium: λ → λ/μ',
    note: 'Small-angle approximation (D ≫ d).',
  },
  {
    id: 'single-slit-diffraction', name: 'Single slit diffraction calculator', type: 'calc', group: 'Wave optics',
    desc: 'Angles and positions of diffraction minima, width of the central maximum and Fresnel distance for a single slit.',
    keywords: kw(12, 'single slit diffraction', 'central maximum width', 'diffraction minima', 'a sin theta = n lambda', 'fresnel distance', 'wave optics'),
    inputs: [
      pos('lam', 'Wavelength λ', 'nm', 500, { max: 1e9 }),
      pos('a', 'Slit width a', 'mm', 0.2, { max: 1e6 }),
      pos('D', 'Slit-to-screen distance D', 'm', 1, { max: 1e6 }),
      int('n', 'Minimum order n', 1, { min: 1, max: 1000 }),
    ],
    compute({ lam, a, D, n }) {
      const l = lam * 1e-9;
      const A = a / 1000;
      const kmax = Math.floor(A / l);
      if (kmax < 1) fail('Slit narrower than the wavelength: no minima, light spreads over the whole screen');
      if (n > kmax) fail(`Only ${kmax} minima exist on each side for these values`);
      const th = Math.asin((n * l) / A);
      return {
        rows: [
          { label: `Angle of minimum ${n}`, value: deg(th), unit: '°', fmt: 4 },
          { label: `Position of minimum ${n} on screen`, value: D * Math.tan(th) * 1000, unit: 'mm' },
          { label: 'Central maximum width (2λD/a)', value: ((2 * l * D) / A) * 1000, unit: 'mm' },
          { label: 'Angular width of central maximum', value: deg(2 * Math.asin(l / A)), unit: '°', fmt: 4 },
          { label: 'Fresnel distance a²/λ', value: (A * A) / l, unit: 'm' },
        ],
        table: {
          head: ['Order', 'Minimum angle (°)', 'Minimum position (mm)'],
          rows: Array.from({ length: Math.min(20, kmax) }, (_, k) => { const t = Math.asin(((k + 1) * l) / A); return [k + 1, deg(t), D * Math.tan(t) * 1000]; }),
        },
      };
    },
    formula: 'Minima: a sin θ = nλ;  central maximum width = 2λD/a;  Fresnel distance z_F = a²/λ',
  },
  {
    id: 'malus-law', name: 'Malus’s law polariser calculator', type: 'calc', group: 'Wave optics',
    desc: 'Transmitted intensity through one or more polarisers (I = I₀cos²θ), starting from polarised or unpolarised light.',
    keywords: kw(12, 'malus law', 'polariser', 'analyser', 'polarisation', 'polarization', 'cos squared', 'crossed polaroids', 'wave optics'),
    inputs: [
      pos('i0', 'Incident intensity I₀', 'W/m²', 100, { max: 1e15 }),
      { id: 'unpol', label: 'Incident light is unpolarised', type: 'checkbox', value: true },
      num('pol', 'Polarisation direction (if polarised)', '°', 0, { min: -360, max: 360 }),
      { id: 'list', label: 'Transmission axes of polarisers in order (°)', type: 'textarea', value: '0, 45, 90', maxLength: 1000, placeholder: '0, 45, 90' },
    ],
    compute({ i0, unpol, pol, list }) {
      const axes = parseList(list, { label: 'Polariser angles' });
      if (axes.length > 50) fail('Enter at most 50 polarisers');
      let I = i0;
      let prev = pol;
      const rows = axes.map((ax, k) => {
        const rel = ax - prev;
        if (k === 0 && unpol) I /= 2;
        else {
          const c = Math.cos(rad(rel));
          I *= Math.abs(c) < 1e-12 ? 0 : c * c;
        }
        prev = ax;
        return [k + 1, ax, k === 0 && unpol ? '— (unpolarised: ½)' : rel, I, (I / i0) * 100];
      });
      return {
        rows: [
          { label: 'Transmitted intensity', value: I, unit: 'W/m²' },
          { label: 'Fraction transmitted', value: (I / i0) * 100, fmt: 'pct' },
        ],
        table: { head: ['Polariser', 'Axis (°)', 'Angle from previous (°)', 'Intensity after (W/m²)', '% of I₀'], rows },
      };
    },
    formula: 'I = I₀ cos²θ;  unpolarised light through one polariser: I = I₀/2\nCrossed pair with a third at 45° between: I = I₀/8',
  },
  {
    id: 'brewsters-angle', name: 'Brewster’s angle calculator', type: 'calc', group: 'Wave optics',
    desc: 'Polarising (Brewster) angle tan θ_B = n₂/n₁ at which reflected light is completely polarised, or n from the angle.',
    keywords: kw(12, 'brewster angle', 'brewsters law', 'polarising angle', 'polarization by reflection', 'tan ip = n', 'wave optics'),
    inputs: [
      sel('mode', 'Find', [['angle', 'Brewster angle from refractive indices'], ['index', 'Refractive index from Brewster angle']]),
      pos('n1', 'Incident medium n₁', '', 1, { max: 10 }),
      pos('n2', 'Second medium n₂', '', 1.5, { max: 10 }),
      num('tb', 'Brewster angle', '°', 56.31, { gt: 0, lt: 90 }),
    ],
    compute({ mode, n1, n2, tb }) {
      const n2v = mode === 'index' ? n1 * Math.tan(rad(tb)) : n2;
      const b = deg(Math.atan(n2v / n1));
      return [
        mode === 'index' ? { label: 'Refractive index n₂', value: n2v, fmt: 4 } : { label: 'Brewster angle θ_B', value: b, unit: '°', fmt: 2 },
        { label: 'Angle of refraction (90° − θ_B)', value: 90 - b, unit: '°', fmt: 2 },
        n1 > n2v && { label: 'Critical angle', value: deg(Math.asin(n2v / n1)), unit: '°', fmt: 2 },
      ];
    },
    formula: 'tan θ_B = n₂/n₁;  reflected and refracted rays are perpendicular (θ_B + r = 90°)',
  },
  {
    id: 'resolving-power-rayleigh', name: 'Resolving power of telescope and microscope', type: 'calc', group: 'Wave optics',
    desc: 'Rayleigh limit of resolution and resolving power of a telescope (1.22λ/D) or a microscope (1.22λ/2n sin β).',
    keywords: kw(12, 'resolving power', 'limit of resolution', 'rayleigh criterion', 'numerical aperture', 'telescope resolution', 'microscope resolution', 'wave optics'),
    inputs: [
      sel('inst', 'Instrument', [['telescope', 'Telescope'], ['microscope', 'Microscope']]),
      pos('lam', 'Wavelength λ', 'nm', 600, { max: 1e9 }),
      pos('d', 'Objective diameter (telescope)', 'cm', 254, { max: 1e9 }),
      pos('n', 'Refractive index of medium (microscope)', '', 1, { max: 5, help: 'Oil immersion ≈ 1.5' }),
      num('b', 'Half-angle of cone β (microscope)', '°', 60, { gt: 0, lt: 90 }),
      opt('dist', 'Distance to objects (telescope)', 'km', 384400, { gt: 0, max: 1e30 }),
    ],
    compute({ inst, lam, d, n, b, dist }) {
      const l = lam * 1e-9;
      if (inst === 'telescope') {
        const th = (1.22 * l) / (d / 100);
        return [
          { label: 'Limit of resolution θ', value: th, unit: 'rad', fmt: 'sci' },
          { label: 'Limit of resolution', value: deg(th) * 3600, unit: 'arcsec' },
          { label: 'Resolving power 1/θ', value: 1 / th, fmt: 'sci' },
          dist != null && { label: 'Smallest separation resolved at that distance', value: th * dist * 1000, unit: 'm' },
        ];
      }
      const na = n * Math.sin(rad(b));
      const dmin = (1.22 * l) / (2 * na);
      return [
        { label: 'Minimum separation resolved', value: dmin * 1e9, unit: 'nm' },
        { label: 'Numerical aperture n sin β', value: na, fmt: 3 },
        { label: 'Resolving power 1/d_min', value: 1 / dmin, unit: '1/m', fmt: 'sci' },
      ];
    },
    formula: 'Telescope: θ = 1.22λ/D;  microscope: d_min = 1.22λ/(2n sin β)',
  },
  {
    id: 'microscope-telescope-magnification', name: 'Microscope and astronomical telescope magnification', type: 'calc', group: 'Ray optics and instruments',
    desc: 'Magnifying power of a simple microscope, compound microscope or astronomical telescope in normal adjustment or at the near point.',
    keywords: kw(12, 'magnifying power', 'compound microscope', 'simple microscope', 'astronomical telescope', 'normal adjustment', 'near point', 'least distance of distinct vision', 'ray optics'),
    inputs: [
      sel('inst', 'Instrument', [['compound', 'Compound microscope'], ['simple', 'Simple microscope (magnifier)'], ['telescope', 'Astronomical telescope']]),
      sel('adj', 'Final image at', [['normal', 'Infinity (normal adjustment)'], ['near', 'Near point (D)']]),
      pos('fo', 'Objective focal length (or lens for simple)', 'cm', 2, { max: 1e7 }),
      pos('fe', 'Eyepiece focal length', 'cm', 6.25, { max: 1e7 }),
      pos('l', 'Tube length L (compound)', 'cm', 20, { max: 1e7, help: 'Distance between objective’s 2nd focus and eyepiece’s 1st focus' }),
      pos('dnp', 'Least distance of distinct vision D', 'cm', 25, { max: 1000 }),
    ],
    compute({ inst, adj, fo, fe, l, dnp }) {
      const near = adj === 'near';
      if (inst === 'simple') {
        return [
          { label: 'Magnifying power', value: near ? 1 + dnp / fo : dnp / fo, unit: '×' },
          { label: 'Lens power', value: 100 / fo, unit: 'D' },
        ];
      }
      if (inst === 'compound') {
        const mo = l / fo;
        const me = near ? 1 + dnp / fe : dnp / fe;
        return [
          { label: 'Magnifying power', value: mo * me, unit: '×' },
          { label: 'Objective magnification L/fₒ', value: mo, unit: '×' },
          { label: 'Eyepiece magnification', value: me, unit: '×' },
        ];
      }
      const m = near ? (fo / fe) * (1 + fe / dnp) : fo / fe;
      const ue = near ? (fe * dnp) / (fe + dnp) : fe;
      return [
        { label: 'Magnifying power', value: m, unit: '×' },
        { label: 'Tube length (objective to eyepiece)', value: fo + ue, unit: 'cm' },
        { label: 'Image distance from eyepiece of objective’s image', value: ue, unit: 'cm' },
      ];
    },
    formula: 'Simple: m = 1 + D/f (near point), D/f (infinity)\nCompound: m = (L/fₒ)(D/fₑ) normal; (L/fₒ)(1 + D/fₑ) near point\nTelescope: m = fₒ/fₑ normal (length fₒ + fₑ); (fₒ/fₑ)(1 + fₑ/D) near point',
    note: 'Magnitudes only (the image is inverted for the compound microscope and telescope).',
  },

  // ---------- Modern physics ----------
  (() => {
    const METALS = [['2.14', 'Caesium (2.14 eV)'], ['2.30', 'Potassium (2.30 eV)'], ['2.75', 'Sodium (2.75 eV)'], ['3.20', 'Calcium (3.20 eV)'], ['4.17', 'Molybdenum (4.17 eV)'], ['4.25', 'Lead (4.25 eV)'], ['4.65', 'Copper (4.65 eV)'], ['4.70', 'Silver (4.70 eV)'], ['5.11', 'Selenium (5.11 eV)'], ['5.15', 'Nickel (5.15 eV)'], ['5.65', 'Platinum (5.65 eV)'], ['custom', 'Custom work function']];
    return {
      id: 'photoelectric-effect', name: 'Photoelectric effect calculator', type: 'calc', group: 'Modern physics',
      desc: 'Maximum kinetic energy, stopping potential, threshold frequency and wavelength using Einstein’s photoelectric equation.',
      keywords: kw(12, 'photoelectric effect', 'einstein photoelectric equation', 'work function', 'stopping potential', 'threshold frequency', 'threshold wavelength', 'kmax', 'dual nature of radiation'),
      inputs: [
        sel('mode', 'Light given as', [['thz', 'Frequency (THz = 10¹² Hz)'], ['nm', 'Wavelength (nm)']]),
        pos('x', 'Frequency or wavelength', '', 600, { max: 1e12, help: '6 × 10¹⁴ Hz = 600 THz' }),
        sel('metal', 'Metal', METALS, '2.14'),
        pos('phi', 'Custom work function', 'eV', 2.5, { max: 1e4 }),
      ],
      compute({ mode, x, metal, phi }) {
        const W = metal === 'custom' ? phi : +metal;
        const f = mode === 'nm' ? C / (x * 1e-9) : x * 1e12;
        const E = (H * f) / E_CHARGE;
        const f0 = (W * E_CHARGE) / H;
        const base = [
          { label: 'Photon energy', value: E, unit: 'eV' },
          { label: 'Threshold frequency', value: f0, unit: 'Hz', fmt: 'sci' },
          { label: 'Threshold wavelength', value: HC_EV_NM / W, unit: 'nm' },
        ];
        if (E <= W) return [{ label: 'Result', value: 'No photoemission: photon energy below the work function' }, ...base];
        const K = E - W;
        return [
          { label: 'Maximum kinetic energy', value: K, unit: 'eV' },
          { label: 'Stopping potential', value: K, unit: 'V' },
          { label: 'Maximum electron speed', value: Math.sqrt((2 * K * E_CHARGE) / M_E), unit: 'm/s', fmt: 'sci' },
          ...base,
        ];
      },
      formula: 'K_max = hν − φ₀ = eV₀;  ν₀ = φ₀/h;  λ₀ = hc/φ₀ (hc ≈ 1239.84 eV·nm)',
      note: 'Work functions are typical NCERT values; real surfaces vary.',
    };
  })(),
  {
    id: 'bohr-model', name: 'Bohr model calculator (hydrogen-like atoms)', type: 'calc', group: 'Modern physics',
    desc: 'Orbit radius, electron speed, energy, ionisation energy and orbital frequency in the nth Bohr orbit of H, He⁺, Li²⁺ and others.',
    keywords: kw(12, 'bohr model', 'bohr radius', 'energy levels', 'hydrogen atom', 'orbit radius', 'electron velocity in orbit', '13.6 ev', 'atoms', 'hydrogen like ion'),
    inputs: [
      int('z', 'Atomic number Z', 1, { min: 1, max: 100, help: 'H 1, He⁺ 2, Li²⁺ 3' }),
      int('n', 'Orbit n', 1, { min: 1, max: 100 }),
    ],
    compute({ z, n }) {
      const st = (k) => {
        const r = (A0 * k * k) / z;
        const v = (ALPHA_FS * C * z) / k;
        return { r, v, E: (-RY_EV * z * z) / (k * k), T: (2 * Math.PI * r) / v };
      };
      const s = st(n);
      return {
        rows: [
          { label: 'Energy Eₙ', value: s.E, unit: 'eV' },
          { label: 'Orbit radius rₙ', value: s.r * 1e10, unit: 'Å' },
          { label: 'Electron speed vₙ', value: s.v, unit: 'm/s', fmt: 'sci' },
          { label: 'Kinetic energy', value: -s.E, unit: 'eV' },
          { label: 'Potential energy', value: 2 * s.E, unit: 'eV' },
          { label: 'Energy to ionise from this orbit', value: -s.E, unit: 'eV' },
          { label: 'Orbital frequency', value: 1 / s.T, unit: 'Hz', fmt: 'sci' },
          { label: 'Angular momentum nh/2π', value: (n * H) / (2 * Math.PI), unit: 'J·s', fmt: 'sci' },
        ],
        table: { head: ['n', 'Energy (eV)', 'Radius (Å)', 'Speed (m/s)'], rows: Array.from({ length: 6 }, (_, k) => { const q = st(k + 1); return [k + 1, q.E, q.r * 1e10, q.v]; }) },
      };
    },
    formula: 'rₙ = a₀n²/Z (a₀ = 0.529 Å);  vₙ = αcZ/n (2.19 × 10⁶ m/s for n = 1);  Eₙ = −13.6 Z²/n² eV',
    note: 'Infinite-nuclear-mass Bohr model (CODATA 2018 a₀, Rydberg energy and α).',
  },
  (() => {
    const SERIES = ['Lyman', 'Balmer', 'Paschen', 'Brackett', 'Pfund', 'Humphreys'];
    const region = (nm) => (nm < 10 ? 'X-ray' : nm < 380 ? 'Ultraviolet' : nm <= 750 ? 'Visible' : 'Infrared');
    return {
      id: 'hydrogen-spectral-lines', name: 'Hydrogen spectrum (Rydberg formula) calculator', type: 'calc', group: 'Modern physics',
      desc: 'Wavelength, frequency and photon energy of a hydrogen-like transition and the lines of the Lyman, Balmer, Paschen… series.',
      keywords: kw(12, 'rydberg formula', 'hydrogen spectrum', 'lyman series', 'balmer series', 'paschen series', 'brackett', 'pfund', 'spectral lines', 'series limit', 'h alpha'),
      inputs: [
        int('n1', 'Lower level n₁', 2, { min: 1, max: 20, help: '1 Lyman, 2 Balmer, 3 Paschen, 4 Brackett, 5 Pfund' }),
        int('n2', 'Upper level n₂', 3, { min: 2, max: 200 }),
        int('z', 'Atomic number Z', 1, { min: 1, max: 100 }),
        { id: 'rh', label: 'Use R_H (reduced mass, hydrogen) instead of R∞', type: 'checkbox', value: false },
      ],
      compute({ n1, n2, z, rh }) {
        if (n2 <= n1) fail('Upper level n₂ must be greater than n₁');
        const Rc = rh ? R_INF / (1 + M_E / M_P) : R_INF;
        const lam = (a, b) => 1 / (Rc * z * z * (1 / (a * a) - 1 / (b * b)));
        const l = lam(n1, n2);
        const lim = 1 / (Rc * z * z * (1 / (n1 * n1)));
        const name = SERIES[n1 - 1] ?? `n₁ = ${n1}`;
        return {
          rows: [
            { label: 'Wavelength', value: l * 1e9, unit: 'nm' },
            { label: 'Region', value: region(l * 1e9) },
            { label: 'Photon energy', value: HC_EV_NM / (l * 1e9), unit: 'eV' },
            { label: 'Frequency', value: C / l, unit: 'Hz', fmt: 'sci' },
            { label: 'Wave number', value: 1 / l / 100, unit: '1/cm' },
            { label: 'Series', value: name },
            { label: 'Series limit', value: lim * 1e9, unit: 'nm' },
          ],
          table: {
            head: ['Transition', 'Wavelength (nm)', 'Energy (eV)', 'Region'],
            rows: [...Array.from({ length: 8 }, (_, k) => { const w = lam(n1, n1 + k + 1) * 1e9; return [`${n1 + k + 1} → ${n1}`, w, HC_EV_NM / w, region(w)]; }), [`∞ → ${n1} (limit)`, lim * 1e9, HC_EV_NM / (lim * 1e9), region(lim * 1e9)]],
          },
        };
      },
      formula: '1/λ = R·Z²(1/n₁² − 1/n₂²);  R∞ = 1.0973731568160 × 10⁷ m⁻¹;  R_H = R∞/(1 + mₑ/mₚ)',
      note: 'Vacuum wavelengths. NCERT uses R = 1.097 × 10⁷ m⁻¹.',
    };
  })(),
  (() => {
    const NUCLIDES = [['he4', 'Helium-4', 2, 4, 4.00260325413], ['li7', 'Lithium-7', 3, 7, 7.0160034366], ['c12', 'Carbon-12', 6, 12, 12], ['o16', 'Oxygen-16', 8, 16, 15.99491461957], ['fe56', 'Iron-56', 26, 56, 55.93493633], ['u235', 'Uranium-235', 92, 235, 235.0439299], ['u238', 'Uranium-238', 92, 238, 238.0507882], ['custom', 'Custom']];
    return {
      id: 'mass-defect-binding-energy', name: 'Mass defect and binding energy calculator', type: 'calc', group: 'Modern physics',
      desc: 'Mass defect, nuclear binding energy and binding energy per nucleon from atomic number, mass number and atomic mass.',
      keywords: kw(12, 'mass defect', 'binding energy', 'binding energy per nucleon', 'nuclear stability', 'nuclei', '931.5 mev', 'nuclear physics'),
      inputs: [
        sel('nuc', 'Nuclide', NUCLIDES.map(([id, l]) => [id, l]), 'o16'),
        int('z', 'Custom Z (protons)', 8, { min: 1, max: 130 }),
        int('a', 'Custom A (mass number)', 16, { min: 1, max: 330 }),
        pos('m', 'Custom atomic mass', 'u', 15.99491461957, { max: 400 }),
      ],
      compute({ nuc, z, a, m }) {
        const p = NUCLIDES.find((x) => x[0] === nuc);
        const [Z, A, M] = nuc === 'custom' ? [z, a, m] : p.slice(2);
        if (Z > A) fail('Atomic number Z cannot exceed mass number A');
        const dm = Z * M_H_U + (A - Z) * M_N_U - M;
        const be = dm * U_MEV;
        return [
          { label: 'Binding energy', value: be, unit: 'MeV' },
          { label: 'Binding energy per nucleon', value: be / A, unit: 'MeV' },
          { label: 'Mass defect Δm', value: dm, unit: 'u' },
          { label: 'Mass defect', value: dm * U_KG, unit: 'kg', fmt: 'sci' },
          { label: 'Binding energy', value: be * 1e6 * E_CHARGE, unit: 'J', fmt: 'sci' },
          { label: 'Protons / neutrons', value: `${Z} / ${A - Z}` },
        ];
      },
      formula: 'Δm = Z·m(¹H) + (A − Z)·mₙ − M(atom);  BE = Δm × 931.494 MeV/u\nm(¹H) = 1.00782503 u, mₙ = 1.00866492 u (hydrogen atoms include the electrons)',
      note: 'Atomic masses from AME2016. A negative result means the entered mass is too large.',
    };
  })(),
  {
    id: 'nuclear-q-value', name: 'Nuclear reaction Q-value calculator', type: 'calc', group: 'Modern physics',
    desc: 'Energy released or absorbed (Q-value) in a nuclear reaction, fission or fusion from the masses of reactants and products.',
    keywords: kw(12, 'q value', 'nuclear reaction energy', 'fusion energy', 'fission energy', 'exothermic', 'endothermic', 'nuclei', 'mev released'),
    inputs: [
      { id: 'react', label: 'Reactant masses (u)', type: 'textarea', value: '2.014102, 2.014102', maxLength: 2000, placeholder: '2.014102, 2.014102' },
      { id: 'prod', label: 'Product masses (u)', type: 'textarea', value: '3.016029, 1.008665', maxLength: 2000, placeholder: '3.016029, 1.008665' },
    ],
    compute({ react, prod }) {
      const r = parseList(react, { label: 'Reactant masses' });
      const p = parseList(prod, { label: 'Product masses' });
      if ([...r, ...p].some((x) => x <= 0)) fail('Masses must be positive');
      const dm = r.reduce((a, x) => a + x, 0) - p.reduce((a, x) => a + x, 0);
      const Q = dm * U_MEV;
      return [
        { label: 'Q-value', value: Q, unit: 'MeV' },
        { label: 'Type', value: Q > 0 ? 'Exothermic (energy released)' : Q < 0 ? 'Endothermic (energy needed)' : 'No energy change' },
        { label: 'Mass difference', value: dm, unit: 'u' },
        { label: 'Q-value', value: Q * 1e6 * E_CHARGE, unit: 'J', fmt: 'sci' },
        { label: 'Energy per mole of reactions', value: (Q * 1e6 * E_CHARGE * N_A) / 1e9, unit: 'GJ/mol' },
      ];
    },
    formula: 'Q = (Σm_reactants − Σm_products) × 931.494 MeV/u',
    note: 'Use atomic masses consistently (electrons cancel when Z balances). Example: ²H + ²H → ³He + n, Q ≈ 3.27 MeV.',
  },
  {
    id: 'xray-cutoff-moseley', name: 'X-ray cut-off wavelength and Moseley’s law', type: 'calc', group: 'Modern physics',
    desc: 'Minimum X-ray wavelength for a tube voltage (Duane–Hunt) and the Kα line frequency and wavelength of an element (Moseley).',
    keywords: kw(12, 'x ray', 'cut off wavelength', 'duane hunt law', 'moseley law', 'k alpha', 'characteristic x rays', 'continuous x ray', 'lambda min = hc / ev'),
    inputs: [
      pos('v', 'Tube voltage', 'kV', 30, { max: 1e6 }),
      int('z', 'Target atomic number Z', 29, { min: 2, max: 110, help: 'Copper 29, molybdenum 42, tungsten 74' }),
    ],
    compute({ v, z }) {
      const lmin = HC_EV_NM / (v * 1000);
      const fK = 0.75 * R_INF * C * (z - 1) ** 2;
      return [
        { label: 'Cut-off wavelength λ_min', value: lmin * 1000, unit: 'pm' },
        { label: 'Maximum photon energy', value: v, unit: 'keV' },
        { label: 'Maximum frequency', value: (v * 1000 * E_CHARGE) / H, unit: 'Hz', fmt: 'sci' },
        { label: 'Kα frequency (Moseley)', value: fK, unit: 'Hz', fmt: 'sci' },
        { label: 'Kα wavelength', value: (C / fK) * 1e12, unit: 'pm' },
        { label: 'Kα photon energy', value: (H * fK) / E_CHARGE / 1000, unit: 'keV' },
        { label: 'Kα can be excited at this voltage?', value: v * 1000 > RY_EV * (z - 1) ** 2 ? 'Yes' : 'No (voltage too low)' },
      ];
    },
    formula: 'λ_min = hc/(eV) ≈ 1.23984/V(kV) nm\nMoseley Kα: ν = ¾·R∞c·(Z − 1)²  (√ν ∝ Z − 1)',
    note: 'Moseley’s screening estimate; measured Cu Kα is 154 pm.',
  },
  (() => {
    const PTS = [['electron', 'Electron', M_E], ['proton', 'Proton', M_P], ['neutron', 'Neutron', M_N], ['alpha', 'Alpha particle', M_ALPHA], ['custom', 'Custom mass']];
    return {
      id: 'relativistic-energy-momentum', name: 'Relativistic energy, momentum and length contraction', type: 'calc', group: 'Modern physics',
      desc: 'Lorentz factor, total and kinetic energy, momentum and length contraction of a particle from its speed or its kinetic energy.',
      keywords: kw(12, 'relativistic energy', 'relativistic momentum', 'length contraction', 'lorentz factor', 'special relativity', 'rest mass energy', 'e2 = p2c2 + m2c4', 'kinetic energy relativistic'),
      inputs: [
        sel('p', 'Particle', PTS.map(([id, l]) => [id, l])),
        pos('m', 'Custom mass', 'kg', 1, { max: 1e40 }),
        sel('mode', 'Given', [['speed', 'Speed (% of c)'], ['ke', 'Kinetic energy (MeV)']]),
        num('beta', 'Speed', '% of c', 80, { min: 0, lt: 100 }),
        num('ke', 'Kinetic energy', 'MeV', 1, { min: 0, max: 1e30 }),
        pos('l0', 'Proper length (for contraction)', 'm', 1, { max: 1e30 }),
      ],
      compute({ p, m, mode, beta, ke, l0 }) {
        const mass = p === 'custom' ? m : PTS.find((x) => x[0] === p)[2];
        const rest = (mass * C * C) / E_CHARGE / 1e6;
        const gamma = mode === 'ke' ? 1 + ke / rest : 1 / Math.sqrt(1 - (beta / 100) ** 2);
        const b = Math.sqrt(1 - 1 / (gamma * gamma));
        const pc = rest * Math.sqrt(gamma * gamma - 1);
        return [
          { label: 'Lorentz factor γ', value: gamma, fmt: 6 },
          { label: 'Speed', value: b * 100, unit: '% of c' },
          { label: 'Kinetic energy (γ − 1)mc²', value: (gamma - 1) * rest, unit: 'MeV' },
          { label: 'Classical ½mv² (for comparison)', value: 0.5 * rest * b * b, unit: 'MeV' },
          { label: 'Total energy γmc²', value: gamma * rest, unit: 'MeV' },
          { label: 'Rest energy mc²', value: rest, unit: 'MeV' },
          { label: 'Momentum p', value: pc, unit: 'MeV/c' },
          { label: 'Momentum p', value: (pc * 1e6 * E_CHARGE) / C, unit: 'kg·m/s', fmt: 'sci' },
          { label: 'Contracted length L₀/γ', value: l0 / gamma, unit: 'm' },
        ];
      },
      formula: 'γ = 1/√(1 − v²/c²);  E = γmc²;  K = (γ − 1)mc²;  p = γmv;  E² = (pc)² + (mc²)²;  L = L₀/γ',
      note: 'Time dilation is in the time-dilation calculator.',
    };
  })(),

  // ---------- Semiconductors ----------
  {
    id: 'transistor-alpha-beta', name: 'Transistor α and β (current gain) converter', type: 'calc', group: 'Modern physics',
    desc: 'Convert common-base gain α and common-emitter gain β of a BJT, or find them from base and collector currents.',
    keywords: kw(12, 'transistor current gain', 'alpha beta relation', 'beta = alpha / (1 - alpha)', 'common emitter', 'common base', 'ic ib ie', 'semiconductor electronics', 'bjt'),
    inputs: [
      sel('mode', 'Given', [['alpha', 'α (common base gain)'], ['beta', 'β (common emitter gain)'], ['currents', 'Base and collector currents']]),
      num('alpha', 'α', '', 0.98, { gt: 0, lt: 1 }),
      pos('beta', 'β', '', 100, { max: 1e6 }),
      opt('ib', 'Base current I_B', 'µA', 20, { gt: 0, max: 1e9 }),
      opt('ic', 'Collector current I_C (currents mode)', 'mA', 2, { gt: 0, max: 1e9 }),
    ],
    compute({ mode, alpha, beta, ib, ic }) {
      let b;
      if (mode === 'alpha') b = alpha / (1 - alpha);
      else if (mode === 'beta') b = beta;
      else {
        if (ib == null || ic == null) fail('Enter both base and collector currents');
        b = (ic * 1000) / ib;
      }
      const a = b / (1 + b);
      const IC = ib != null ? (mode === 'currents' ? ic : (b * ib) / 1000) : null;
      return [
        { label: 'β (I_C / I_B)', value: b },
        { label: 'α (I_C / I_E)', value: a, fmt: 6 },
        IC != null && { label: 'Collector current I_C', value: IC, unit: 'mA' },
        IC != null && { label: 'Emitter current I_E = I_B + I_C', value: IC + ib / 1000, unit: 'mA' },
      ];
    },
    formula: 'I_E = I_B + I_C;  α = I_C/I_E;  β = I_C/I_B;  β = α/(1 − α);  α = β/(1 + β)',
  },
];
