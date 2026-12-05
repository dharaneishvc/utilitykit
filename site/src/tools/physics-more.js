import { N, I, T, TA, S } from '../lib/inputs.js';
import { sig, deg, parseRows } from '../lib/physics-more-core.js';
import { MAX_RESISTORS, solveNetwork, halfDeflection, figureOfMerit, coilSensitivity } from '../lib/physics-more-circuits.js';
import { PERSISTENCE, MEDIA, soundSpeed, echo } from '../lib/physics-more-sound.js';
import { twoBodies, liftReading, pushedBlocks, parseBodies, centreOfMass, boatShift, verticalCircle } from '../lib/physics-more-mechanics.js';
import { fitExperiment } from '../lib/physics-more-practical.js';

const CAL = 4.184; // J per thermochemical calorie
const KWH = 3.6e6; // J
const AXES = ['x', 'y', 'z'];

const near = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
const between = (lo, hi) => (near(lo, hi) ? `${sig(lo)} N` : `between ${sig(lo)} and ${sig(hi)} N`);
const vec = (xs) => `(${xs.map((x) => sig(x)).join(', ')})`;

// ---------- Connected bodies, lifts and pushed blocks ----------

const tensionRows = (r, M) => {
  if (!r.T) return [{ label: 'Tension in the string', value: between(...r.range), hint: 'friction can share the load in many ways while nothing moves' }];
  if (!(M > 0)) return [{ label: 'Tension in the string', value: sig(r.T[0]), unit: 'N' }];
  return [
    { label: 'Tension T₁ in the string on m₁', value: sig(r.T[0]), unit: 'N' },
    { label: 'Tension T₂ in the string on m₂', value: sig(r.T[1]), unit: 'N', hint: r.moving ? 'differs from T₁ because the pulley turns' : undefined },
  ];
};

function pulleyRows({ m1, m2, theta1, theta2, mu, pulley, g }) {
  const r = twoBodies({ m1, m2, th1: theta1, th2: theta2, mu, M: pulley, g });
  const th = [theta1, theta2];
  const part = (i, down) => `m${'₁₂'[i]} ${th[i] === 90 ? (down ? 'falls' : 'rises') : th[i] === 0 ? 'slides along the table towards the pulley' : down ? 'slides down its slope' : 'moves up its slope'}`;
  const pull = r.balanced ? 0 : Math.abs(r.drive);
  return [
    { label: 'Acceleration', value: sig(r.a), unit: 'm/s²' },
    r.moving
      ? { label: 'Motion', value: `${part(r.down, true)}; ${part(r.up, false)}` }
      : r.balanced
        ? { label: 'Motion', value: 'Stays at rest: the pulls balance', hint: 'm₁g sinθ₁ = m₂g sinθ₂' }
        : { label: 'Motion', value: 'Stays at rest: friction holds it', hint: `the net pull ${sig(pull)} N does not exceed the friction ${sig(r.friction)} N` },
    ...tensionRows(r, pulley),
    r.axle != null && { label: 'Load on the pulley’s axle', value: sig(r.axle), unit: 'N', hint: 'string pulls plus the weight of the pulley' },
    { label: 'Speed after 1 s from rest', value: sig(r.a), unit: 'm/s' },
    { label: 'Net driving force', value: sig(pull), unit: 'N', hint: 'm₁g sinθ₁ − m₂g sinθ₂' },
    { label: r.moving ? 'Kinetic friction on the masses' : 'Largest friction available', value: sig(r.friction), unit: 'N', hint: 'μ times the sum of the normal forces' },
  ];
}

function liftRows({ m1, g, liftA, liftDir }) {
  const lift = liftReading({ m: m1, g, a: liftA, up: liftDir === 'up' });
  const feel = lift.N <= 1e-9 * lift.weight ? 'Weightless (free fall)'
    : near(lift.N, lift.weight) ? 'The same as the true weight'
      : lift.N > lift.weight ? 'Heavier than the true weight' : 'Lighter than the true weight';
  return [
    { label: 'Apparent weight (normal force)', value: sig(lift.N), unit: 'N', hint: liftDir === 'up' ? 'm(g + a)' : 'm(g − a)' },
    { label: 'Apparent weight in kgf', value: sig(lift.kgf), unit: 'kgf', hint: 'N ÷ g, what a weighing machine marked in kg shows' },
    { label: 'True weight mg', value: sig(lift.weight), unit: 'N' },
    { label: 'It feels', value: feel },
  ];
}

function contactRows({ m1, m2, force, mu, g }) {
  const c = pushedBlocks({ m1, m2, F: force, mu, g });
  if (c.moving) {
    return [
      { label: 'Common acceleration', value: sig(c.a), unit: 'm/s²' },
      { label: 'Contact force between the blocks', value: sig(c.contact), unit: 'N', hint: 'm₂a + μm₂g' },
      { label: 'Friction on m₁', value: sig(c.f[0]), unit: 'N' },
      { label: 'Friction on m₂', value: sig(c.f[1]), unit: 'N' },
    ];
  }
  return [
    { label: 'Common acceleration', value: 0, unit: 'm/s²', hint: 'the push does not exceed the friction, so nothing moves' },
    { label: 'Contact force between the blocks', value: between(...c.contact), hint: 'depends on how static friction is shared' },
    { label: 'Largest friction on m₁', value: sig(c.f[0]), unit: 'N' },
    { label: 'Largest friction on m₂', value: sig(c.f[1]), unit: 'N' },
  ];
}

// ---------- Centre of mass ----------

function boatRows({ manMass, boatMass, walk }) {
  const s = boatShift({ m: manMass, M: boatMass, L: walk });
  return [
    { label: 'Boat moves backward by', value: sig(s.boat), unit: 'm', hint: 'mL ÷ (M + m)' },
    { label: 'Man moves forward (relative to the water) by', value: sig(s.man), unit: 'm', hint: 'ML ÷ (M + m)' },
    { label: 'Man’s walk relative to the boat', value: sig(s.boat + s.man), unit: 'm', hint: 'the two shifts add up to the walk' },
    { label: 'Centre of mass of man and boat', value: `stays fixed, ${sig(boatMass / (boatMass + manMass))} of the way from the man to the boat’s centre`, hint: 'it divides that line in the ratio M : m' },
  ];
}

function pointRows(data) {
  const parsed = parseBodies(data);
  const r = centreOfMass(parsed);
  const axes = AXES.slice(0, parsed.dim);
  return {
    rows: [
      ...axes.map((ax, k) => ({ label: `${ax} of the centre of mass`, value: sig(r.R[k]) })),
      { label: 'Distance of the centre of mass from the origin', value: sig(r.dist) },
      { label: 'Total mass (or area) M', value: sig(r.M) },
      ...r.shifts.map((s) => ({ label: `Shift of the centre when the part with m = ${sig(s.m)} is removed`, value: vec(s.shift), hint: `the part sits at ${vec(s.at)}` })),
      ...(r.V ? [{ label: 'Velocity of the centre of mass', value: vec(r.V) }, { label: 'Total momentum', value: vec(r.P) }] : []),
    ],
    table: {
      head: ['Body', 'm', ...axes, ...axes.map((ax) => `m·${ax}`)],
      rows: [
        ...parsed.bodies.map((b, i) => [`${i + 1}${b.m < 0 ? ' (removed)' : ''}`, sig(b.m), ...b.r.map((x) => sig(x)), ...b.r.map((x) => sig(b.m * x))]),
        ['Total', sig(r.M), ...axes.map(() => ''), ...r.moments.map((x) => sig(x))],
      ],
      caption: 'Bodies and their moments m·x, m·y',
    },
  };
}

// ---------- Vertical circle ----------

function circleRows({ support, L, vb, theta, m, g }) {
  const rod = support === 'rod';
  const r = verticalCircle({ rod, L, vb, theta, m, g });
  const force = rod ? 'Force in the rod' : 'Tension in the string';
  const push = rod ? ' (+ pull, − push)' : '';
  const away = r.regime === 'slack' ? `the string goes slack at ${sig(r.slack)}°` : `it turns back at ${sig(r.reach)}°`;
  const what = {
    full: `Completes the circle: the speed at the bottom is at least the minimum ${sig(r.minBottom)} m/s`,
    slack: `The string goes slack at ${sig(r.slack)}° from the lowest point and the mass leaves the circle`,
    swing: `Swings up to ${sig(r.reach)}° and falls back; it never goes round`,
  }[r.regime];
  return [
    r.reached ? { label: `Speed at ${sig(theta)}°`, value: sig(r.v), unit: 'm/s' } : { label: `Speed at ${sig(theta)}°`, value: 'Not reached', hint: away },
    r.reached ? { label: `${force} at ${sig(theta)}°${push}`, value: sig(r.T), unit: 'N' } : { label: `${force} at ${sig(theta)}°`, value: 'Not reached', hint: away },
    { label: 'What happens', value: what },
    { label: `${force} at the lowest point`, value: sig(r.bottomT), unit: 'N', hint: 'mv_b²/L + mg' },
    { label: 'Minimum speed at the lowest point for a full circle', value: sig(r.minBottom), unit: 'm/s', hint: rod ? '√(4gL)' : '√(5gL)' },
    { label: 'Minimum speed at the top', value: sig(r.minTop), unit: 'm/s', hint: rod ? 'a rod can push, so 0' : '√(gL)' },
    r.regime === 'full' && { label: 'Speed at the top', value: sig(r.topV), unit: 'm/s' },
    r.regime === 'full' && { label: `${force} at the top${push}`, value: sig(r.topT), unit: 'N' },
    r.regime === 'slack' && { label: 'Speed when the string goes slack', value: sig(r.slackV), unit: 'm/s', hint: '√(−gL cosθ)' },
    r.regime !== 'full' && { label: r.regime === 'slack' ? 'Height above the lowest point where it goes slack' : 'Height reached above the lowest point', value: sig(r.height), unit: 'm' },
  ];
}

// ---------- Practical graph fit ----------

const fitEquation = (exp, f) => {
  const [x, y] = exp.head.map((h) => h.split(' ')[0]);
  const c = sig(f.intercept);
  return `${y} = ${sig(f.slope)} × ${x} ${c < 0 ? '−' : '+'} ${Math.abs(c)}`;
};

function graphRows({ experiment, data, n, lunit, iunit, accepted }) {
  const r = fitExperiment(experiment, parseRows(data, { label: 'Readings', columns: [2], min: 3, max: 40 }), { n, lunit, iunit });
  const { exp, fit } = r;
  const unit = (u) => u || undefined;
  const bounds = (e) => `± ${sig(e, 2)}`;
  return {
    rows: [
      { label: exp.main.label, value: sig(r.value), unit: unit(exp.main.unit), fmt: exp.main.fmt, hint: `${bounds(r.error)} (standard error)` },
      { label: 'Best-fit line', value: fitEquation(exp, fit) },
      experiment !== 'line' && { label: 'Slope', value: sig(fit.slope), unit: unit(exp.slopeUnit), hint: bounds(fit.seSlope) },
      { label: 'Intercept', value: sig(fit.intercept), unit: unit(exp.interceptUnit), hint: bounds(fit.seIntercept) },
      { label: 'r²', value: fit.r2 == null ? 'undefined: all the y values are equal' : sig(fit.r2) },
      { label: 'Points used', value: fit.n, fmt: 'int' },
      accepted != null && { label: 'Deviation from the accepted value', value: sig((Math.abs(r.value - accepted) / accepted) * 100), fmt: 'pct' },
      ...r.extras,
      { label: 'Slope from the two extreme points', value: sig(r.slope2), unit: unit(exp.slopeUnit), hint: 'as drawn on graph paper' },
      Number.isFinite(r.value2) && { label: 'Result from that slope', value: sig(r.value2), unit: unit(exp.main.unit), fmt: exp.main.fmt },
    ],
    table: { ...r.table, caption: 'Readings after transformation, with the fitted line' },
  };
}

const GRAPH_HELP = 'One reading per line as "x, y". Pendulum: L (cm or m), time for n oscillations (s). Ohm: I, V. Lens: u, v as positive distances (cm). Spring: m (kg), time for n oscillations (s). Photoelectric: ν (10¹⁴ Hz), V₀ (V)';

export default [
  // ---------- Current electricity ----------
  {
    id: 'resistor-network-solver', name: 'Series-parallel resistor network solver', type: 'calc', group: 'Current electricity',
    desc: 'Equivalent resistance, current, voltage drop, power and heat for every part of a mixed series and parallel resistor network.',
    keywords: ['resistors in series and parallel', 'equivalent resistance', 'mixed resistor combination', 'current through each resistor', 'potential difference across each resistor', 'series parallel circuit solver', "joule's law heat", 'class 10 electricity numericals', 'resistance network', "ohm's law class 10", 'pratirodh sanyojan'],
    inputs: [
      T('net', 'Resistor network', '5 + (10 | 15)', { maxLength: 120, help: `Resistances in ohm (k and M allowed). + for series, | for parallel, brackets to group; | binds tighter than +. At most ${MAX_RESISTORS} resistors` }),
      N('v', 'Supply voltage', 6, { unit: 'V', gt: 0, max: 1e6 }),
      N('t', 'Time for the heat produced', 60, { unit: 's', gt: 0, max: 1e9, optional: true, help: 'Leave blank to skip the heat' }),
    ],
    compute({ net, v, t }) {
      const s = solveNetwork(net, v);
      const { R, I: total, P } = s.root;
      const timed = t != null;
      return {
        rows: [
          { label: 'Equivalent resistance', value: sig(R), unit: 'Ω', hint: s.exact ? `= ${s.exact} Ω` : undefined },
          { label: 'Total current', value: sig(total), unit: 'A' },
          { label: 'Total power', value: sig(P), unit: 'W' },
          ...(timed ? [
            { label: 'Heat produced (H = I²Rt)', value: sig(P * t), unit: 'J' },
            { label: 'Heat produced in calories', value: sig((P * t) / CAL), unit: 'cal' },
            { label: 'Energy in kilowatt-hours', value: sig((P * t) / KWH), unit: 'kWh' },
          ] : []),
          { label: 'Network as read', value: s.reading },
          ...s.steps.map((st, i) => ({ label: `Step ${i + 1}: ${st.type === 's' ? 'series' : 'parallel'}`, value: st.text })),
        ],
        table: {
          head: ['Element', 'Resistance (Ω)', 'Voltage across (V)', 'Current through (A)', 'Power (W)', ...(timed ? ['Heat in the time (J)'] : [])],
          rows: s.nodes.map((n) => [n.label, sig(n.R), sig(n.V), sig(n.I), sig(n.P), ...(timed ? [sig(n.P * t)] : [])]),
          caption: 'Every resistor and sub-network',
        },
      };
    },
    formula: 'Series: R = R₁ + R₂ + …  (same current, voltages add)\nParallel: 1/R = 1/R₁ + 1/R₂ + …  (same voltage, currents add)\nReduce the innermost brackets first, then share V and I back out: series parts split V in proportion to R, parallel branches carry V ÷ R.\nP = VI = I²R = V²/R;  H = I²Rt (Joule’s law);  1 kWh = 3.6 × 10⁶ J;  1 cal = 4.184 J',
    note: 'Ideal source and wires. | binds tighter than +, so 5 + 10 | 15 means 5 + (10 | 15). A bridge such as the Wheatstone network cannot be written with + and | alone.',
  },
  {
    id: 'galvanometer-half-deflection', name: 'Galvanometer: half-deflection, figure of merit and sensitivity', type: 'calc', group: 'Current electricity',
    desc: 'Galvanometer resistance by half deflection, figure of merit, and current and voltage sensitivity of a moving-coil galvanometer.',
    keywords: ['galvanometer resistance half deflection', 'figure of merit of galvanometer', 'current sensitivity', 'voltage sensitivity', 'moving coil galvanometer', 'galvanometer practical', 'class 12 physics practical', 'NIAB/c', 'deflection per division', 'half deflection method', 'galvanometer sensitivity formula'],
    inputs: [
      S('mode', 'What to find', [['half', 'Resistance by half-deflection'], ['merit', 'Figure of merit'], ['sens', 'Sensitivity from coil constants']]),
      N('R', 'Resistance in the box', 2800, { unit: 'Ω', gt: 0, max: 1e9, help: 'Half-deflection and figure of merit' }),
      N('S', 'Shunt that halves the deflection', 60, { unit: 'Ω', gt: 0, max: 1e9, help: 'Half-deflection only' }),
      N('E', 'Cell emf', 2, { unit: 'V', gt: 0, max: 1e6, help: 'Figure of merit only' }),
      N('G', 'Galvanometer resistance', 61.3, { unit: 'Ω', gt: 0, max: 1e9, help: 'Figure of merit and voltage sensitivity' }),
      N('theta', 'Deflection', 30, { unit: 'divisions', gt: 0, max: 1e6, help: 'Figure of merit only' }),
      I('N', 'Turns of the coil', 100, { min: 1, max: 1e6, help: 'Sensitivity only' }),
      N('area', 'Coil area', 1, { unit: 'cm²', gt: 0, max: 1e6, help: 'Sensitivity only' }),
      N('B', 'Radial magnetic field', 0.1, { unit: 'T', gt: 0, max: 100, help: 'Sensitivity only' }),
      N('c', 'Torsion constant of the suspension', 1e-6, { unit: 'N·m/rad', gt: 0, max: 1e6, help: 'Sensitivity only' }),
    ],
    compute({ mode, R, S: shunt, E, G, theta, N: turns, area, B, c }) {
      if (mode === 'half') {
        return [
          { label: 'Galvanometer resistance G = RS ÷ (R − S)', value: sig(halfDeflection(R, shunt)), unit: 'Ω' },
          { label: 'Working', value: `G = (${sig(R)} × ${sig(shunt)}) ÷ (${sig(R)} − ${sig(shunt)})` },
        ];
      }
      if (mode === 'merit') {
        const k = figureOfMerit({ E, R, G, theta });
        return [
          { label: 'Figure of merit k = E ÷ ((R + G)θ)', value: sig(k * 1e6), unit: 'µA per division' },
          { label: 'Figure of merit in amperes', value: sig(k), unit: 'A per division', fmt: 'sci' },
          { label: 'Current sensitivity 1/k', value: sig(1 / k), unit: 'divisions per A', hint: `${sig(1 / (k * 1e3))} divisions per mA` },
          { label: 'Current through the galvanometer', value: sig((E / (R + G)) * 1e6), unit: 'µA', hint: 'E ÷ (R + G)' },
        ];
      }
      const { perAmp, perVolt } = coilSensitivity({ N: turns, areaCm2: area, B, c, G });
      return [
        { label: 'Current sensitivity φ/I = NAB ÷ c', value: sig(perAmp), unit: 'rad per A', hint: `${sig(perAmp / 1e3)} rad per mA` },
        { label: 'Current sensitivity in degrees', value: sig(deg(perAmp) / 1e3), unit: '° per mA' },
        { label: 'Voltage sensitivity φ/V = NAB ÷ (cG)', value: sig(perVolt), unit: 'rad per V' },
        { label: 'If the turns are doubled', value: `current sensitivity doubles to ${sig(2 * perAmp)} rad/A, but voltage sensitivity stays ${sig(perVolt)} rad/V because the coil resistance doubles too` },
      ];
    },
    formula: 'Half-deflection: with R in series the deflection is θ; a shunt S across the galvanometer that halves it gives G = RS / (R − S)\nFigure of merit: k = E / ((R + G)θ) amperes per division; current sensitivity = 1/k\nMoving coil in a radial field: NIAB = cφ, so φ/I = NAB/c and φ/V = NAB/(cG)',
    note: 'The half-deflection formula neglects the cell’s own resistance, so use a large R (a few kΩ). Doubling the turns doubles NAB/c, but the coil resistance G roughly doubles as well, so the voltage sensitivity does not change.',
  },

  // ---------- Oscillations and waves ----------
  {
    id: 'echo-sonar-calculator', name: 'Echo, SONAR and speed of sound calculator', type: 'calc', group: 'Oscillations and waves',
    desc: 'Distance from an echo or SONAR delay, minimum distance for a distinct echo, and the speed of sound from air temperature.',
    keywords: ['echo distance', 'echo time calculator', 'sonar depth calculator', 'minimum distance to hear an echo', 'speed of sound at temperature', 'distance of reflecting surface', 'depth of sea using ultrasound', 'class 9 sound numericals', 'pratidhwani', 'sound reflection numericals'],
    inputs: [
      S('mode', 'What to find', [['distance', 'Distance from echo time'], ['time', 'Echo time from distance'], ['minimum', 'Minimum distance for a distinct echo'], ['speed', 'Speed of sound from temperature']]),
      N('t', 'Echo time', 2, { unit: 's', gt: 0, max: 1e5, help: 'Used to find the distance' }),
      N('d', 'Distance to the reflector', 340, { unit: 'm', gt: 0, max: 1e9, help: 'Used to find the echo time' }),
      S('medium', 'Medium', [['air', 'Air at the temperature below'], ['sea', `Sea water (SONAR), ${MEDIA.sea[1]} m/s`], ['steel', `Steel, ${MEDIA.steel[1]} m/s`], ['custom', 'Custom speed']]),
      N('temp', 'Air temperature', 20, { unit: '°C', min: -50, max: 100, help: 'Always used by the speed-from-temperature option' }),
      N('vcustom', 'Custom speed of sound', 344, { unit: 'm/s', gt: 0, max: 1e5, help: 'Used with the custom speed medium' }),
      N('freq', 'Frequency (optional)', null, { unit: 'Hz', gt: 0, max: 1e12, optional: true, help: 'Gives the wavelength' }),
    ],
    compute({ mode, t, d, medium, temp, vcustom, freq }) {
      const air = mode === 'speed' || medium === 'air';
      const v = soundSpeed({ medium: air ? 'air' : medium, temp, custom: vcustom });
      const e = echo({ mode, v, t, d });
      const source = air ? `331 + 0.6 × ${sig(temp)}` : medium === 'custom' ? 'typed in' : `typical value in ${MEDIA[medium][0].toLowerCase()}`;
      const rows = {
        speed: { label: air ? `Speed of sound in air at ${sig(temp)} °C` : 'Speed of sound used', value: sig(v), unit: 'm/s', hint: source },
        distance: { label: 'Distance of the reflecting surface', value: sig(e.distance), unit: 'm', hint: e.distance >= 1000 ? `${sig(e.distance / 1000)} km` : 'd = vt ÷ 2' },
        time: { label: 'Time for the echo to return', value: sig(e.time), unit: 's', hint: 't = 2d ÷ v' },
        path: { label: 'Round-trip path of the sound', value: sig(e.path), unit: 'm', hint: '2d = v × t' },
        heard: { label: 'Heard as a separate echo?', value: e.distinct ? `Yes: it returns after at least ${PERSISTENCE} s` : `No: it returns within ${PERSISTENCE} s and merges with the original sound` },
        minimum: { label: 'Minimum distance for a distinct echo', value: sig((v * PERSISTENCE) / 2), unit: 'm', hint: `v × ${PERSISTENCE} s ÷ 2` },
        wave: freq != null && { label: 'Wavelength', value: sig(v / freq), unit: 'm', hint: 'v ÷ f' },
      };
      const order = {
        distance: ['distance', 'path', 'time', 'heard', 'speed', 'minimum', 'wave'],
        time: ['time', 'distance', 'path', 'heard', 'speed', 'minimum', 'wave'],
        minimum: ['minimum', 'speed', 'wave'],
        speed: ['speed', 'minimum', 'wave'],
      };
      return order[mode].map((k) => rows[k]);
    },
    formula: 'Echo: the sound goes to the reflector and back, so 2d = v × t, d = vt/2 and t = 2d/v\nDistinct echo: the delay must be at least 0.1 s (persistence of hearing), so d_min = v × 0.1 / 2, about 17.2 m at 344 m/s\nSpeed of sound in air ≈ 331 + 0.6 T m/s, with T in °C\nSONAR: the same relation with the speed of sound in water;  λ = v / f',
    note: 'Speeds in sea water and steel are typical textbook values near 25 °C; they change with salinity, depth and temperature, so choose Custom speed when a problem gives its own figure. The linear air formula suits −50 to 100 °C.',
  },

  // ---------- Dynamics ----------
  {
    id: 'connected-bodies-pulley-lift', name: 'Connected bodies, pulleys and lifts', type: 'calc', group: 'Dynamics',
    desc: 'Acceleration, tension and contact force for Atwood machines, table and incline pulley setups, lifts and blocks pushed in contact.',
    keywords: ['atwood machine', 'pulley problems', 'tension in string', 'connected bodies', 'two blocks pulley', 'block on table with hanging mass', 'lift problem', 'apparent weight in a lift', 'elevator problem', 'laws of motion numericals', 'ghirni', 'lift mein vajan'],
    inputs: [
      S('setup', 'Setup', [['pulley', 'Two masses over a pulley (table, incline or Atwood)'], ['lift', 'Lift: apparent weight'], ['contact', 'Blocks pushed in contact']]),
      N('m1', 'Mass m₁', 5, { unit: 'kg', gt: 0, max: 1e6, help: 'The passenger in lift mode, the pushed block in contact mode' }),
      N('m2', 'Mass m₂', 3, { unit: 'kg', gt: 0, max: 1e6, help: 'Not used in lift mode' }),
      N('theta1', 'Surface angle under m₁', 0, { unit: '°', min: 0, max: 90, help: '0 = on a table, 90 = hanging. Pulley mode only' }),
      N('theta2', 'Surface angle under m₂', 90, { unit: '°', min: 0, max: 90, help: '0 = on a table, 90 = hanging. Pulley mode only' }),
      N('mu', 'Coefficient of kinetic friction μ', 0, { min: 0, max: 5, help: 'On every slope and table; pulley and contact modes' }),
      N('pulley', 'Mass of the pulley', 0, { unit: 'kg', min: 0, max: 1e6, help: 'Solid disc; 0 = massless. Pulley mode only' }),
      N('liftA', 'Lift acceleration', 2, { unit: 'm/s²', min: 0, max: 1000, help: 'Lift mode only' }),
      { ...S('liftDir', 'Lift direction', [['up', 'Accelerating up'], ['down', 'Accelerating down']]), help: 'A lift slowing down while it moves up counts as accelerating down. Lift mode only' },
      N('force', 'Push on m₁', 20, { unit: 'N', min: 0, max: 1e9, help: 'Contact mode only' }),
      N('g', 'Gravity g', 9.8, { unit: 'm/s²', gt: 0, max: 1000, help: 'Use 10 for JEE-style answers' }),
    ],
    compute(v) {
      return { pulley: pulleyRows, lift: liftRows, contact: contactRows }[v.setup](v);
    },
    formula: 'Two masses: net pull D = m₁g sinθ₁ − m₂g sinθ₂; friction f = μ(m₁g cosθ₁ + m₂g cosθ₂)\na = (|D| − f) / (m₁ + m₂ + M/2) when |D| > f, otherwise 0 (M = mass of a solid-disc pulley)\nMass sliding down: T = mg sinθ − μmg cosθ − ma; the other mass: T = ma + mg sinθ + μmg cosθ; T₁ − T₂ = ½Ma\nAtwood: a = (m₁ − m₂)g / (m₁ + m₂), T = 2m₁m₂g / (m₁ + m₂)\nLift: N = m(g + a) accelerating up, m(g − a) accelerating down (a ≤ g)\nPushed blocks: a = (F − μ(m₁ + m₂)g) / (m₁ + m₂), contact force = m₂a + μm₂g',
    note: 'Massless, inextensible string and a smooth axle. One kinetic friction coefficient μ is used on every surface, and the system stays at rest when the pull cannot beat the friction. Lift mode weighs m₁; contact mode pushes m₁ against m₂.',
  },
  {
    id: 'centre-of-mass-calculator', name: 'Centre of mass: particles, holes and man on a boat', type: 'calc', group: 'Dynamics',
    desc: 'Centre of mass and its velocity for point masses or parts with holes (negative mass), and the shifts in a man-on-boat problem.',
    keywords: ['centre of mass', 'center of mass calculator', 'system of particles', 'disc with hole centre of mass', 'removed portion method', 'man on boat problem', 'shift of boat', 'velocity of centre of mass', 'JEE rotational mechanics', 'dravyaman kendra'],
    inputs: [
      S('mode', 'Problem', [['points', 'Point masses and parts'], ['boat', 'Man on a boat (internal motion)']]),
      TA('data', 'Bodies', '2, 0, 0\n3, 4, 0\n5, 2, 6', { maxLength: 3000, help: 'One body per line: "m, x" · "m, x, y" · "m, x, y, z" · "m, x, y, vx, vy" · "m, x, y, z, vx, vy, vz". A removed part (hole) has a negative m, or a negative area. At most 30 lines' }),
      N('manMass', 'Mass of the man', 60, { unit: 'kg', gt: 0, max: 1e9, help: 'Boat mode' }),
      N('boatMass', 'Mass of the boat', 140, { unit: 'kg', gt: 0, max: 1e9, help: 'Boat mode' }),
      N('walk', 'Distance the man walks relative to the boat', 5, { unit: 'm', gt: 0, max: 1e9, help: 'Boat mode' }),
    ],
    compute({ mode, data, ...boat }) {
      return mode === 'boat' ? boatRows(boat) : pointRows(data);
    },
    formula: 'R = Σmᵢrᵢ / Σmᵢ and V = Σmᵢvᵢ / Σmᵢ\nThe weights can be masses, or areas or volumes of one uniform material; a hole is the same body with a negative weight (superposition)\nMan on a boat, no horizontal external force: the centre of mass stays put, so the boat moves back by mL/(M + m) and the man forward by ML/(M + m), where L is his walk relative to the boat',
    note: 'Uniform density is assumed and you supply the mass, area or volume of every part. Water resistance is ignored in the boat problem.',
  },

  // ---------- Circular and rotational motion ----------
  {
    id: 'vertical-circle-motion', name: 'Vertical circle: speed, tension and minimum speeds', type: 'calc', group: 'Circular and rotational motion',
    desc: 'Speed and tension at any point of a vertical circle, with minimum speeds at the bottom and top for a string or a rod.',
    keywords: ['vertical circle', 'loop the loop', 'minimum speed at top', 'tension in string at bottom', 'string goes slack', 'circular motion JEE', 'root 5 g L', 'rod vs string', 'bucket of water vertical circle', 'vertical circular motion'],
    inputs: [
      S('support', 'Supported by', [['string', 'String'], ['rod', 'Rod']]),
      N('L', 'Radius (length of string or rod)', 1, { unit: 'm', gt: 0, max: 1e4 }),
      N('vb', 'Speed at the lowest point', 7.5, { unit: 'm/s', min: 0, max: 1e4 }),
      N('theta', 'Angle from the lowest point', 90, { unit: '°', min: 0, max: 180, help: '0 = lowest point, 90 = level with the centre, 180 = top' }),
      N('m', 'Mass', 0.5, { unit: 'kg', gt: 0, max: 1e6 }),
      N('g', 'Gravity g', 9.8, { unit: 'm/s²', gt: 0, max: 1000 }),
    ],
    compute: circleRows,
    formula: 'Energy: v² = v_b² − 2gL(1 − cosθ);  radial force: T = mv²/L + mg cosθ, with θ from the lowest point\nString: a full circle needs v_b ≥ √(5gL); for √(2gL) < v_b < √(5gL) it goes slack where cosθ = (2gL − v_b²) / (3gL)\nRod (can push): a full circle needs v_b ≥ √(4gL)\nv_b ≤ √(2gL): the mass only swings, up to a height v_b² / 2g\nFull circle: T_bottom − T_top = 6mg',
    note: 'A point mass on a massless string or rod, with no air resistance.',
  },

  // ---------- Units, measurement and errors ----------
  {
    id: 'practical-graph-fit', name: 'Practical graph fit: slope, intercept and result', type: 'calc', group: 'Units, measurement and errors',
    desc: 'Best-fit line for lab readings with slope, intercept and the result (g, R, f, k or h) for pendulum, Ohm, lens or spring graphs.',
    keywords: ['graph practical', 'best fit line', 'slope of graph', 'L T2 graph', 'g by simple pendulum', 'V I graph resistance', '1/u 1/v graph focal length', 'physics practical file', 'least squares slope', 'graph paper slope', 'lab record', 'practical file calculation'],
    inputs: [
      S('experiment', 'Experiment', [['line', 'General line y = mx + c'], ['pendulum', 'Simple pendulum: T² vs L (g)'], ['ohm', 'Ohm’s law: V vs I (R)'], ['lens', 'Convex lens: 1/v vs 1/u (f)'], ['spring', 'Spring: T² vs m (k)'], ['photo', 'Photoelectric effect: V₀ vs ν (h and work function)']], 'pendulum'),
      TA('data', 'Readings', '50, 14.2\n60, 15.5\n70, 16.8\n80, 17.9\n90, 19.0\n100, 20.1', { maxLength: 3000, help: GRAPH_HELP }),
      I('n', 'Oscillations timed per reading', 10, { min: 1, max: 200, help: 'Pendulum and spring' }),
      S('lunit', 'Length unit of the pendulum', ['cm', 'm']),
      S('iunit', 'Current unit for Ohm’s law', ['A', 'mA']),
      N('accepted', 'Accepted value of the result (optional)', null, { gt: 0, optional: true, help: 'In the unit of the result shown, for the percentage deviation' }),
    ],
    compute: graphRows,
    formula: 'Least squares: m = (nΣxy − ΣxΣy) / (nΣx² − (Σx)²), c = ȳ − m·x̄, r² = 1 − SSE/SST\nSE(m) = s/√Sxx, SE(c) = s√(1/n + x̄²/Sxx), s² = SSE/(n − 2)\nPendulum: T² = (4π²/g)(L + e), so g = 4π²/slope and e = intercept/slope\nOhm: V = RI, R = slope\nLens (real image): 1/v = 1/f − 1/u, f = 1/intercept\nSpring: T² = (4π²/k)(m + mₛ/3), so k = 4π²/slope and mₛ = 3·intercept/slope\nPhotoelectric: V₀ = (h/e)ν − φ/e, so h = e × slope (with ν in 10¹⁴ Hz, h = e × slope × 10⁻¹⁴) and φ = −intercept (in eV)',
    note: 'Errors are taken in y only, and the standard errors need at least 3 readings. The extreme-point slope is the two-point slope drawn on graph paper. linear-regression-calculator fits a general line without transformations.',
  },
];
