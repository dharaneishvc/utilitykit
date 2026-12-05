import { fail, round, parseList } from '../core/kit.js';
import { N, I, T, TA, C, S } from '../lib/inputs.js';
import { stateFrom, mix, coil } from '../lib/engineering-thermal-psychro.js';
import { taper, dms, toFraction, STANDARD_GEARS, TRANSLATING_GEAR, gearRatio, changeGears, circlesOf, simpleIndexing, angularIndexing, sineHeight, sineAngle, THREADS, threeWire } from '../lib/engineering-thermal-workshop.js';
import { LONG_FIN, fin, lumped, criticalRadii, pipeLoss, breakEvenRadius } from '../lib/engineering-thermal-heat.js';
import { combustion, orsat } from '../lib/engineering-thermal-fuel.js';
import { morse, heatBalance, airConsumption } from '../lib/engineering-thermal-engine.js';
import { PROCESSES, weldArea, weldMetal, heatInput, carbonEquivalent, weldability } from '../lib/engineering-thermal-weld.js';
import { KEYWAY_REDUCTION, TWIST_GUIDE, shaftTorque, equivalentMoments, designDiameter, maxShear, standardDiameter, twistAngle, stiffDiameter } from '../lib/engineering-thermal-shaft.js';

const ARCSEC = 206264.806;
const holes = (n) => `${n} hole${n === 1 ? '' : 's'}`;
const turns = (n) => `${n} turn${n === 1 ? '' : 's'}`;

// ---------- Psychrometrics ----------
const PSY_HEAD = ['State', 'Dry-bulb (°C)', 'Humidity ratio (g/kg)', 'RH (%)', 'Enthalpy (kJ/kg)'];
const stateCells = (label, s) => [label, round(s.t, 2), round(s.w * 1000, 2), round(s.rh, 1), round(s.h, 2)];

function psychroState({ pressure, dbt, basis, value }) {
  const s = stateFrom(basis, dbt, value, pressure);
  return [
    { label: 'Humidity ratio', value: round(s.w * 1000, 3), unit: 'g/kg dry air', hint: `${round(s.w, 6)} kg/kg` },
    { label: 'Relative humidity', value: round(s.rh, 2), fmt: 'pct' },
    { label: 'Dew-point temperature', value: round(s.tdp, 2), unit: '°C', hint: s.tdp < 0 ? 'frost point (over ice)' : undefined },
    { label: 'Wet-bulb temperature', value: round(s.twb, 2), unit: '°C' },
    { label: 'Specific enthalpy', value: round(s.h, 2), unit: 'kJ/kg dry air' },
    { label: 'Specific volume', value: round(s.v, 4), unit: 'm³/kg dry air' },
    { label: 'Density of the moist air', value: round(s.rho, 4), unit: 'kg/m³' },
    { label: 'Vapour pressure', value: round(s.pw, 4), unit: 'kPa' },
    { label: 'Saturation pressure at the dry-bulb', value: round(s.pws, 4), unit: 'kPa' },
    { label: 'Degree of saturation', value: round(s.mu, 4), hint: 'ω / ωs at the same dry-bulb' },
  ];
}

function psychroMix({ pressure, m1, t1, rh1, m2, t2, rh2 }) {
  const a = { m: m1, ...stateFrom('rh', t1, rh1, pressure) };
  const b = { m: m2, ...stateFrom('rh', t2, rh2, pressure) };
  const { m, fog, state: s } = mix(a, b, pressure);
  return {
    rows: [
      { label: 'Mixed dry-bulb temperature', value: round(s.t, 2), unit: '°C' },
      { label: 'Mixed humidity ratio', value: round(s.w * 1000, 3), unit: 'g/kg dry air' },
      { label: 'Mixed specific enthalpy', value: round(s.h, 2), unit: 'kJ/kg dry air' },
      { label: 'Mixed relative humidity', value: round(s.rh, 1), fmt: 'pct', hint: fog ? 'above 100 %: the mixture is supersaturated' : undefined },
      !fog && { label: 'Mixed dew-point temperature', value: round(s.tdp, 2), unit: '°C' },
      !fog && { label: 'Mixed wet-bulb temperature', value: round(s.twb, 2), unit: '°C' },
      { label: 'Total dry-air flow', value: round(m, 4), unit: 'kg/s' },
    ],
    table: { head: PSY_HEAD, caption: 'States on the mixing line', rows: [stateCells('Stream 1', a), stateCells('Stream 2', b), stateCells('Mixture', s)] },
    note: fog ? 'The mixing line crosses the saturation curve: some water condenses as fog. The figures are for the straight mixing line before the fog forms.' : undefined,
  };
}

function psychroCoil({ pressure, tIn, rhIn, flow, adp, bf }) {
  const inlet = stateFrom('rh', tIn, rhIn, pressure);
  const c = coil(inlet, flow, adp, bf, pressure);
  return {
    rows: [
      { label: 'Total cooling load', value: round(c.total, 2), unit: 'kW', hint: `${round(c.tons, 2)} tons of refrigeration (TR)` },
      { label: 'Sensible load', value: round(c.sensible, 2), unit: 'kW' },
      { label: 'Latent load', value: round(c.latent, 2), unit: 'kW' },
      { label: 'Sensible heat factor (SHF)', value: round(c.shf, 3) },
      { label: 'Condensate', value: round(c.condensate, 2), unit: 'kg/h' },
      { label: 'Leaving air temperature', value: round(c.leaving.t, 2), unit: '°C' },
      { label: 'Leaving humidity ratio', value: round(c.leaving.w * 1000, 3), unit: 'g/kg dry air' },
      { label: 'Leaving relative humidity', value: round(c.leaving.rh, 1), fmt: 'pct' },
      { label: 'Leaving specific enthalpy', value: round(c.leaving.h, 2), unit: 'kJ/kg dry air' },
    ],
    table: { head: PSY_HEAD, caption: 'Coil process', rows: [stateCells('Entering air', inlet), stateCells('Apparatus dew point (saturated)', c.adp), stateCells('Leaving air', c.leaving)] },
    note: c.dry ? 'The apparatus dew point is above the dew point of the entering air, so the coil only cools the air: no condensate and SHF = 1.' : undefined,
  };
}

// ---------- Workshop calculations ----------
function taperRows(v) {
  const t = taper(v);
  return [
    { label: 'Half angle of taper (compound-slide setting)', value: round(t.half, 4), unit: '°', hint: dms(t.half) },
    { label: 'Included angle', value: round(t.included, 4), unit: '°', hint: dms(t.included) },
    { label: 'Tailstock set-over', value: round(t.offset, 3), unit: 'mm', hint: 'job length × (D − d) / 2L' },
    { label: 'Taper ratio', value: `1 in ${round(1 / t.ratio, 3)}`, hint: `${round(t.ratio, 5)} change in diameter per unit length` },
    { label: 'Taper per foot', value: round(t.perFoot, 4), unit: 'in/ft', hint: 'inches of diameter change per foot of length' },
  ];
}

function customGears(text) {
  const gears = parseList(text, { min: 4, label: 'Gears' });
  if (gears.length > 40) fail('Gears: enter at most 40 tooth counts');
  if (gears.some((g) => !Number.isInteger(g) || g < 8 || g > 400)) fail('Gears: each tooth count must be a whole number from 8 to 400');
  return gears;
}

function gearRows(v) {
  const ratio = gearRatio({ pitch: v.pitch, pitchTpi: v.pitchUnit === 'tpi', lead: v.lead, leadTpi: v.leadUnit === 'tpi' });
  const mixed = (v.pitchUnit === 'tpi') !== (v.leadUnit === 'tpi');
  let gears = v.gearSet === 'custom' ? customGears(v.gears) : STANDARD_GEARS;
  if (mixed && !gears.includes(TRANSLATING_GEAR)) gears = [...gears, TRANSLATING_GEAR];
  const trains = changeGears(ratio, gears);
  if (!(trains[0].err < 0.2)) fail('This ratio is outside what four gears of this set can make (the closest train is more than 20 % off): use a wider gear set');
  const [p, q] = toFraction(ratio);
  const exact = p > 0 && Math.abs(p / q - ratio) <= 1e-9 * ratio;
  const [best] = trains;
  return {
    rows: [
      { label: 'Required ratio (thread pitch ÷ lead-screw pitch)', value: round(ratio, 6), hint: 'driving teeth ÷ driven teeth, (A × C) / (B × D)' },
      { label: 'As a fraction', value: p > 0 ? `${exact ? '' : '≈ '}${p}/${q}` : '—' },
      { label: 'Best train', value: `A ${best.drivers[0]} → B ${best.driven[0]}, C ${best.drivers[1]} → D ${best.driven[1]}`, hint: best.err < 1e-9 ? 'exact' : `${round(best.err * 100, 4)} % error` },
      mixed && { label: 'Translating gear', value: `${TRANSLATING_GEAR} teeth`, hint: 'millimetre and inch pitches differ by 25.4 = 127/5, so a 127-tooth gear is added to the set' },
    ],
    table: {
      head: ['Train', 'Pair 1: driver A / driven B', 'Pair 2: driver C / driven D', 'Ratio', 'Error (%)'],
      caption: 'Closest compound trains (every gear used once)',
      rows: trains.map((t, i) => [i + 1, `${t.drivers[0]} / ${t.driven[0]}`, `${t.drivers[1]} / ${t.driven[1]}`, round(t.ratio, 6), round(t.err * 100, 4)]),
    },
  };
}

const CIRCLE_HEAD = ['Hole circle', 'Plate', 'Holes to advance', 'Error (°)'];
const circleRows = (list) => list.map((c) => [c.holes, c.plates, c.advance, round(c.error, 4)]);

function angleIndexRows(v, ratio, circles) {
  const a = angularIndexing(v.angle, ratio, circles);
  const [best] = a.usable;
  const carry = best.advance === best.holes;
  const whole = a.whole + (carry ? 1 : 0);
  const advance = carry ? 0 : best.advance;
  return {
    rows: [
      { label: 'Crank movement', value: advance ? `${turns(whole)} + ${holes(advance)} on the ${best.holes}-hole circle` : turns(whole), hint: best.error < 1e-9 ? 'exact' : `nearest hole, ${round(best.error, 4)}° error` },
      { label: 'Crank turns for the angle', value: round(a.turns, 5), hint: `angle × ${ratio} / 360` },
      { label: 'Spindle angle per crank turn', value: round(360 / ratio, 4), unit: '°' },
    ],
    table: a.rest > 1e-9 ? { head: CIRCLE_HEAD, caption: 'Nearest hole on each circle (after the whole turns)', rows: circleRows(a.usable.slice(0, 8)) } : undefined,
  };
}

function indexRows(v) {
  const ratio = Number(v.ratio);
  const circles = circlesOf(v.plates);
  if (v.indexBy === 'angle') return angleIndexRows(v, ratio, circles);
  const s = simpleIndexing(v.n, ratio, circles);
  const [first] = s.usable;
  const rows = [
    {
      label: 'Crank movement per division',
      value: s.p === 0 ? turns(s.whole) : first ? `${s.whole ? `${turns(s.whole)} + ` : ''}${holes(first.advance)} on the ${first.holes}-hole circle` : 'No suitable circle on these plates',
    },
    { label: 'Crank turns per division', value: `${ratio}/${v.n} = ${round(ratio / v.n, 5)}`, hint: s.p === 0 ? undefined : `${s.whole ? `${s.whole} + ` : ''}${s.p}/${s.q}` },
    { label: 'Angle between divisions', value: round(360 / v.n, 5), unit: '°' },
  ];
  if (s.p !== 0 && !first) rows.push({ label: 'Method', value: 'Differential or compound indexing', hint: `no circle on the chosen plates is a multiple of ${s.q}` });
  return { rows, table: s.usable.length ? { head: CIRCLE_HEAD, caption: 'Usable hole circles', rows: circleRows(s.usable) } : undefined };
}

function sineRows({ sineLen, sineFind, sineAngle: angle, sineH }) {
  const byHeight = sineFind === 'angle';
  const deg = byHeight ? sineAngle(sineLen, sineH) : angle;
  const h = byHeight ? sineH : sineHeight(sineLen, deg);
  const cos = Math.cos((deg * Math.PI) / 180);
  const heightRow = { label: 'Gauge-block height h', value: round(h, 4), unit: 'mm', hint: 'h = L sin θ' };
  const angleRow = { label: 'Angle', value: round(deg, 4), unit: '°', hint: dms(deg) };
  return [
    ...(byHeight ? [angleRow, heightRow] : [heightRow, angleRow]),
    cos > 1e-6 && { label: 'Angle change for a 0.01 mm error in h', value: round((0.01 / (sineLen * cos)) * ARCSEC, 2), unit: 'arc-seconds', hint: deg > 45 ? 'sine bars lose accuracy above 45°' : undefined },
  ];
}

function wireRows(v) {
  const t = threeWire({ thread: v.thread, major: v.major, pitch: v.tpitch, wire: v.wire });
  const ratio = t.wire / v.tpitch;
  return [
    { label: 'Measurement over the wires M', value: round(t.over, 4), unit: 'mm', hint: `with a ${round(t.wire, 4)} mm wire` },
    { label: 'Effective (pitch) diameter E', value: round(t.effective, 4), unit: 'mm' },
    { label: 'Best wire size', value: round(t.best, 4), unit: 'mm', hint: 'touches the flanks on the pitch line' },
    { label: 'Wire check', value: ratio >= 0.5 && ratio <= 0.9 ? 'Within the usual 0.5P to 0.9P' : 'Outside 0.5P to 0.9P: the wire may not seat on the flanks' },
  ];
}

const SHOP = { taper: taperRows, gears: gearRows, index: indexRows, sine: sineRows, wire: wireRows };

// ---------- Fins, lumped capacitance, critical radius ----------
const mm = (m) => `${round(m * 1000, 3)} mm`;
const minutes = (s) => `${round(s / 60, 3)} min`;

function finRows(v) {
  const f = fin(v);
  const long = v.tip === 'long';
  const enough = f.x >= LONG_FIN;
  return {
    rows: [
      { label: 'Heat rate of one fin', value: round(f.q, 4), unit: 'W', hint: f.q < 0 ? 'negative: heat flows from the fluid into the base' : undefined },
      v.nFins > 1 && { label: `Heat rate of ${v.nFins} fins`, value: round(f.q * v.nFins, 4), unit: 'W' },
      { label: 'Fin parameter m = √(hP/kAc)', value: round(f.m, 4), unit: '1/m', hint: `P = ${mm(f.P)}, Ac = ${round(f.Ac * 1e6, 4)} mm²` },
      (!long || enough) && { label: 'Fin efficiency', value: round(f.efficiency * 100, 3), fmt: 'pct' },
      { label: 'Fin effectiveness', value: round(f.effectiveness, 3), hint: f.effectiveness < 2 ? 'below 2: a fin is hardly justified' : 'heat rate with the fin ÷ heat rate through the bare base' },
      { label: 'Tip temperature', value: round(f.tipT, 3), unit: '°C' },
      { label: 'Biot number across the fin', value: round(f.biot, 5), hint: f.biot < 0.1 ? 'below 0.1: the one-dimensional fin model is valid' : 'at least 0.1: the temperature varies across the section, so the result is approximate' },
      long && { label: 'Very-long-fin check', value: enough ? 'Satisfied' : 'Not satisfied', hint: `mL = ${round(f.x, 3)}; an infinitely long fin needs mL of at least ${LONG_FIN}, otherwise choose the insulated or convective tip` },
    ],
    table: {
      head: ['Distance from the base (mm)', 'Temperature (°C)', 'θ / θb'],
      caption: 'Temperature along the fin',
      rows: [0, 0.2, 0.4, 0.6, 0.8, 1].map((s) => [round(s * v.len * 1000, 3), round(v.tinf + f.theta * f.profile(s), 3), round(f.profile(s), 4)]),
    },
  };
}

function lumpedRows(v) {
  const r = lumped(v);
  return {
    rows: [
      { label: 'Temperature after the time', value: round(r.at(v.time), 3), unit: '°C', hint: `after ${v.time} s` },
      r.reach != null && { label: 'Time to reach the target', value: round(r.reach, 3), unit: 's', hint: minutes(r.reach) },
      { label: 'Time constant τ = ρcLc/h', value: round(r.tau, 4), unit: 's', hint: minutes(r.tau) },
      { label: 'Biot number Bi = hLc/k', value: round(r.biot, 5), hint: r.biot < 0.1 ? 'below 0.1: lumped capacitance is valid' : 'at least 0.1: the temperature is not uniform, so lumped capacitance is not accurate' },
      { label: 'Characteristic length Lc = V/A', value: round(r.lc * 1000, 4), unit: 'mm' },
    ],
    table: {
      head: ['Time', 'Time (s)', 'Temperature (°C)', 'Excess left (%)'],
      caption: 'Cooling curve',
      rows: [0, 0.5, 1, 2, 3, 4, 5].map((n) => [`${n} τ`, round(n * r.tau, 3), round(r.at(n * r.tau), 3), round(100 * Math.exp(-n), 2)]),
    },
  };
}

function insulationRows({ ro, kIns: k, hOut: h, tb, tinf }) {
  const dt = Math.abs(tb - tinf);
  const { cylinder, sphere } = criticalRadii(k, h);
  const equal = breakEvenRadius(ro, k, h);
  const loss = (r) => pipeLoss(r, ro, k, h);
  const radius = (r) => (r < 1 ? mm(r) : r < 1e4 ? `${round(r, 3)} m` : 'an impractically large radius');
  const helps = cylinder <= ro;
  return {
    rows: [
      { label: 'Critical radius, pipe or wire (k/h)', value: round(cylinder * 1000, 4), unit: 'mm' },
      {
        label: 'Does insulation cut the heat loss?',
        value: helps ? 'Yes, from the first layer' : 'Not at first',
        hint: helps ? 'the bare radius is above the critical radius' : `the loss rises until the outer radius reaches ${radius(cylinder)} and drops below the bare value only beyond ${radius(equal)}`,
      },
      { label: 'Critical radius, sphere (2k/h)', value: round(sphere * 1000, 4), unit: 'mm', hint: sphere > ro ? 'above the bare radius: a thin layer raises the heat loss' : 'below the bare radius: insulation helps from the first layer' },
      { label: 'Heat flow per metre, bare pipe', value: round(loss(ro) * dt, 4), unit: 'W/m' },
      !helps && { label: 'Heat flow per metre at the critical radius', value: round(loss(cylinder) * dt, 4), unit: 'W/m', hint: `the maximum, ${round((loss(cylinder) / loss(ro) - 1) * 100, 2)} % above the bare pipe` },
      equal != null && equal < 1e4 && { label: 'Outer radius where the loss is back to the bare value', value: round(equal * 1000, 3), unit: 'mm' },
    ],
    table: {
      head: ['Insulation thickness (mm)', 'Outer radius (mm)', 'Heat flow (W/m)', 'Compared with the bare pipe (%)'],
      caption: 'Heat flow per metre of pipe',
      rows: [0, 2, 5, 10, 20, 30, 50, 100].map((t) => {
        const r = ro + t / 1000;
        return [t, round(r * 1000, 3), round(loss(r) * dt, 3), round((loss(r) / loss(ro)) * 100, 1)];
      }),
    },
  };
}

const HEAT = { fin: finRows, lumped: lumpedRows, critical: insulationRows };

// ---------- Combustion ----------
function fuelRows(v) {
  const r = combustion(v, v.excess);
  const mj = (x) => round(x / 1000, 3);
  return {
    rows: [
      { label: 'Higher heating value (HHV, Dulong)', value: mj(r.hhv), unit: 'MJ/kg' },
      { label: 'Lower heating value (LHV)', value: mj(r.lhv), unit: 'MJ/kg', hint: 'HHV − 2442 (9H + M)' },
      { label: 'Theoretical oxygen', value: round(r.o2, 4), unit: 'kg/kg fuel', hint: '8C/3 + 8H + S − O' },
      { label: 'Theoretical air', value: round(r.theoretical, 4), unit: 'kg/kg fuel', hint: 'oxygen ÷ 0.232' },
      { label: 'Actual air', value: round(r.actual, 4), unit: 'kg/kg fuel', hint: `at ${v.excess} % excess air: the air–fuel ratio by mass` },
      { label: 'Flue gas produced', value: round(r.fluePerKg, 4), unit: 'kg/kg fuel' },
      Math.abs(r.total - 100) > 0.5 && { label: 'Analysis total', value: round(r.total, 2), fmt: 'pct', hint: 'a complete analysis adds up to 100 %' },
    ],
    table: {
      head: ['Flue-gas component', 'kg per kg of fuel', 'Share by mass (%)'],
      caption: 'Wet flue gas',
      rows: Object.entries(r.flue).map(([name, kg]) => [name, round(kg, 4), round((kg / r.fluePerKg) * 100, 2)]),
    },
  };
}

function orsatRows(v) {
  const r = orsat(v);
  return [
    { label: 'Excess air', value: round(r.excess, 2), fmt: 'pct', hint: '(O₂ − CO/2) ÷ (0.264 N₂ − (O₂ − CO/2))' },
    { label: 'Air supplied', value: round(1 + r.excess / 100, 4), unit: '× the theoretical air' },
    { label: 'Nitrogen by difference', value: round(r.n2, 2), fmt: 'pct', hint: '100 − CO₂ − O₂ − CO' },
    { label: 'Check: CO₂ + O₂ + CO/2', value: round(r.sum, 2), fmt: 'pct', hint: r.sum > 21.2 ? 'above 21 %: air cannot supply that much oxygen, so recheck the readings' : 'within the 21 % that air can supply' },
  ];
}

const FUEL = { fuel: fuelRows, orsat: orsatRows };

// ---------- IC engine tests ----------
function morseRows(v) {
  const cuts = parseList(v.bpCut, { min: 2, label: 'Cylinder readings' });
  if (cuts.length > 24) fail('Cylinder readings: enter at most 24 values');
  const m = morse(v.bpAll, cuts);
  return {
    rows: [
      { label: 'Indicated power, all cylinders', value: round(m.total, 4), unit: 'kW', hint: 'sum of the cylinder values below' },
      { label: 'Friction power', value: round(m.friction, 4), unit: 'kW', hint: 'IP − BP' },
      { label: 'Mechanical efficiency', value: round(m.mechanical * 100, 3), fmt: 'pct', hint: 'BP ÷ IP' },
      { label: 'Brake power, all cylinders', value: v.bpAll, unit: 'kW' },
    ],
    table: {
      head: ['Cylinder', 'BP with it cut out (kW)', 'Indicated power (kW)'],
      caption: 'IP of each cylinder = BP (all firing) − BP (this cylinder cut out)',
      rows: cuts.map((c, i) => [i + 1, c, round(m.ip[i], 4)]),
    },
  };
}

function heatRows(v) {
  const b = heatBalance(v);
  const share = (x) => round((x / b.input) * 100, 2);
  const sheet = [['Heat supplied by the fuel', b.input], ['Brake power', b.brake], ['Cooling water', b.water], ['Exhaust gases', b.gas], ['Unaccounted (radiation, friction, errors)', b.rest]];
  return {
    rows: [
      { label: 'Heat supplied by the fuel', value: round(b.input, 3), unit: 'kW', hint: 'fuel rate × calorific value' },
      { label: 'Brake thermal efficiency', value: share(b.brake), fmt: 'pct', hint: 'brake power ÷ heat supplied' },
      { label: 'Unaccounted loss', value: round(b.rest, 3), unit: 'kW', hint: b.rest < 0 ? 'negative: the measured outputs exceed the fuel energy, so recheck the readings' : `${share(b.rest)} % of the fuel energy` },
    ],
    table: { head: ['Item', 'kW', '% of the fuel energy'], caption: 'Heat balance sheet', rows: sheet.map(([name, kw]) => [name, round(kw, 3), share(kw)]) },
  };
}

function airRows(v) {
  const a = airConsumption({ ...v, orifice: v.dOrifice, twoStroke: v.strokes === 'two', pa: v.pAmb });
  const perMin = (m3s) => round(m3s * 60, 4);
  return [
    { label: 'Volumetric efficiency', value: round(a.etaV * 100, 3), fmt: 'pct', hint: a.etaV > 1 ? 'above 100 %: recheck the orifice and manometer data (or the engine is supercharged)' : 'air drawn in ÷ swept volume' },
    { label: 'Air consumption by volume', value: perMin(a.volume), unit: 'm³/min', hint: `Cd·A·√(2g·ha), with ha = ${round(a.head, 3)} m of air` },
    { label: 'Air consumption by mass', value: round(a.mass, 3), unit: 'kg/h' },
    { label: 'Swept volume rate', value: perMin(a.swept), unit: 'm³/min' },
    { label: 'Air–fuel ratio', value: round(a.ratio, 3), hint: 'mass of air ÷ mass of fuel' },
    { label: 'Density of the air', value: round(a.rho, 4), unit: 'kg/m³' },
  ];
}

const ENGINE = { morse: morseRows, heat: heatRows, air: airRows };

// ---------- Welding ----------
function weldMetalRows(v) {
  const area = weldArea(v);
  const m = weldMetal({ area, length: v.wl, rho: v.rho, eff: v.eff, ew: v.ew });
  return [
    { label: 'Weld metal, total', value: round(m.metal, 4), unit: 'kg', hint: `${v.wl} m of weld` },
    { label: 'Electrode or wire needed', value: round(m.consumable, 4), unit: 'kg', hint: `at ${v.eff} % deposition efficiency` },
    { label: 'Number of electrodes', value: Math.ceil(m.count - 1e-9), fmt: 'int', hint: `of ${v.ew} g each (stick welding)` },
    { label: 'Weld cross-section', value: round(area, 3), unit: 'mm²', hint: 'including the reinforcement' },
    { label: 'Weld metal per metre', value: round(m.perMetre, 5), unit: 'kg/m', hint: `${round(area, 3)} cm³ per metre` },
  ];
}

function weldHeatRows(v) {
  const p = PROCESSES[v.proc];
  const q = heatInput(p.k, v.v, v.i, v.speed);
  const ce = carbonEquivalent(v);
  return [
    { label: 'Heat input', value: round(q, 4), unit: 'kJ/mm', hint: `${p.name}, arc efficiency k = ${p.k}` },
    { label: 'Net energy per metre of weld', value: round(q * 1000, 2), unit: 'kJ/m' },
    { label: 'Arc power', value: round((v.v * v.i) / 1000, 3), unit: 'kW' },
    { label: 'Carbon equivalent (IIW)', value: round(ce, 4), hint: weldability(ce) },
  ];
}

const WELD = { metal: weldMetalRows, heat: weldHeatRows };

// ---------- Shaft design ----------
function shaftRows(v) {
  const T = v.torque ?? shaftTorque(v.power, v.speed);
  const { te, me } = equivalentMoments(v.bm, T, v.km, v.kt);
  const tauAll = v.tauAll * (v.keyway ? KEYWAY_REDUCTION : 1);
  const load = { M: v.bm, T, F: v.axial, km: v.km, kt: v.kt, k: v.k };
  const working = [
    { label: 'Torque T', value: round(T, 3), unit: 'N·m', hint: v.torque == null ? '9550 P / N' : 'as entered' },
    { label: 'Equivalent twisting moment Te', value: round(te, 3), unit: 'N·m', hint: '√((Km·M)² + (Kt·T)²)' },
    { label: 'Equivalent bending moment Me', value: round(me, 3), unit: 'N·m', hint: '½(Km·M + Te)' },
  ];
  const twist = (d) => {
    const angle = twistAngle({ T, len: v.len, g: v.g, d, k: v.k });
    const per = angle / v.len;
    const verdict = per <= TWIST_GUIDE ? `within the ${TWIST_GUIDE} °/m line-shaft guide` : `above the ${TWIST_GUIDE} °/m line-shaft guide, which needs ${round(stiffDiameter({ T, g: v.g, k: v.k }), 2)} mm or more`;
    return { label: 'Angle of twist over the length', value: round(angle, 4), unit: '°', hint: `${round(per, 4)} °/m for ${round(d, 2)} mm: ${verdict}` };
  };
  if (v.mode === 'check') {
    const tau = maxShear({ ...load, d: v.dGiven });
    const factor = tauAll / tau;
    return [
      { label: 'Maximum shear stress', value: round(tau, 3), unit: 'MPa', hint: `in a ${v.dGiven} mm ${v.k > 0 ? 'hollow ' : ''}shaft` },
      { label: 'Allowable shear stress', value: round(tauAll, 3), unit: 'MPa', hint: v.keyway ? 'after the 25 % keyway reduction' : undefined },
      { label: 'Factor against the allowable stress', value: round(factor, 3), hint: '1 or more is safe' },
      { label: 'Verdict', value: factor >= 1 ? 'Safe by the ASME code equation' : 'Not safe: the shaft is overstressed' },
      ...working,
      twist(v.dGiven),
    ];
  }
  const d = designDiameter({ ...load, tau: tauAll });
  const std = standardDiameter(d);
  return [
    { label: v.k > 0 ? 'Outer diameter required' : 'Shaft diameter required', value: round(d, 2), unit: 'mm', hint: `at ${round(tauAll, 2)} MPa allowable shear stress` },
    { label: 'Next standard diameter', value: std.size, unit: 'mm', hint: std.listed ? 'preferred size' : 'above the preferred list: the next 10 mm' },
    v.k > 0 && { label: 'Hollow shaft, outer / inner diameter', value: `${std.size} / ${round(std.size * v.k, 2)} mm`, hint: `di/do = ${v.k}; as calculated ${round(d, 2)} / ${round(d * v.k, 2)} mm` },
    ...working,
    twist(std.size),
  ];
}

export default [
  {
    id: 'psychrometric-calculator', name: 'Psychrometric calculator', type: 'calc', group: 'Refrigeration and air conditioning',
    desc: 'Humidity ratio, dew point, wet-bulb, enthalpy and volume of moist air, plus air mixing and cooling-coil load.',
    keywords: ['psychrometric calculator', 'psychrometric chart', 'humidity ratio', 'wet bulb temperature', 'dew point', 'enthalpy of moist air', 'sensible heat factor', 'bypass factor', 'apparatus dew point', 'cooling load', 'hvac', 'rac'],
    inputs: [
      S('mode', 'Calculate', [['state', 'State point of moist air'], ['mix', 'Mixing of two air streams'], ['coil', 'Cooling and dehumidifying coil']]),
      N('pressure', 'Total pressure', 101.325, { unit: 'kPa', min: 50, max: 110, help: '101.325 kPa at sea level, about 90 kPa at 1000 m' }),
      N('dbt', 'State point: dry-bulb temperature', 35, { unit: '°C', min: -10, max: 60 }),
      S('basis', 'State point: second property', [['rh', 'Relative humidity (%)'], ['wb', 'Wet-bulb temperature (°C)'], ['dp', 'Dew-point temperature (°C)'], ['w', 'Humidity ratio (g/kg)']]),
      N('value', 'State point: value of the second property', 50, { min: -100, max: 1000 }),
      N('m1', 'Mixing: stream 1 dry-air flow', 1, { unit: 'kg/s', gt: 0, max: 1e6 }),
      N('t1', 'Mixing: stream 1 temperature', 30, { unit: '°C', min: -10, max: 60 }),
      N('rh1', 'Mixing: stream 1 relative humidity', 60, { unit: '%', gt: 0, max: 100 }),
      N('m2', 'Mixing: stream 2 dry-air flow', 0.5, { unit: 'kg/s', gt: 0, max: 1e6 }),
      N('t2', 'Mixing: stream 2 temperature', 15, { unit: '°C', min: -10, max: 60 }),
      N('rh2', 'Mixing: stream 2 relative humidity', 80, { unit: '%', gt: 0, max: 100 }),
      N('tIn', 'Coil: entering dry-bulb temperature', 32, { unit: '°C', min: -10, max: 60 }),
      N('rhIn', 'Coil: entering relative humidity', 60, { unit: '%', gt: 0, max: 100 }),
      N('flow', 'Coil: dry-air flow', 1, { unit: 'kg/s', gt: 0, max: 1e6 }),
      N('adp', 'Coil: apparatus dew point (ADP)', 10, { unit: '°C', min: -20, max: 60, help: 'Saturated air at the coil surface temperature' }),
      N('bf', 'Coil: bypass factor', 0.15, { min: 0, max: 0.9, help: 'Fraction of the air that passes the coil unchanged' }),
    ],
    compute(v) {
      return v.mode === 'mix' ? psychroMix(v) : v.mode === 'coil' ? psychroCoil(v) : psychroState(v);
    },
    formula: 'pws: Hyland–Wexler (ASHRAE Fundamentals, ch. 1), over ice below 0 °C;  pw = RH·pws\nω = 0.621945·pw/(P − pw);  h = 1.006t + ω(2501 + 1.86t) kJ/kg;  v = 0.287042(t + 273.15)(1 + 1.607858ω)/P\nDew point: pws(tdp) = pw.  Wet-bulb t*: ω = [(2501 − 2.326t*)ωs* − 1.006(t − t*)]/(2501 + 1.86t − 4.186t*)\nMixing: ω = Σmω/Σm,  h = Σmh/Σm,  t = (h − 2501ω)/(1.006 + 1.86ω)\nCoil: t₂ = ADP + BF(t₁ − ADP),  ω₂ = ωADP + BF(ω₁ − ωADP);  total = ṁ(h₁ − h₂);  sensible = ṁ(1.006 + 1.86ω₁)(t₁ − t₂);  1 TR = 3.517 kW',
    note: 'Ideal-gas ASHRAE formulas, within about 0.5 % of the real-gas tables. Educational estimate for design checks: confirm important loads with the full design method and the manufacturer data.',
  },
  {
    id: 'lathe-milling-shop-calculations', name: 'Workshop calculations (taper, change gears, indexing, sine bar)', type: 'calc', group: 'Workshop practice',
    desc: 'Taper turning, lathe change gears, milling indexing, sine-bar setting and three-wire thread checks for workshop practice.',
    keywords: ['taper turning calculation', 'tailstock offset', 'change gear calculation lathe', 'indexing calculation milling', 'dividing head', 'index plate', 'sine bar', 'three wire method', 'thread measurement', 'workshop calculation', 'iti turner', 'machinist'],
    inputs: [
      S('mode', 'Calculate', [['taper', 'Taper turning'], ['gears', 'Change gears for thread cutting'], ['index', 'Milling indexing'], ['sine', 'Sine bar'], ['wire', 'Three-wire thread measurement']]),
      N('big', 'Taper: large diameter D', 50, { unit: 'mm', gt: 0, max: 10000 }),
      N('small', 'Taper: small diameter d', 40, { unit: 'mm', min: 0, max: 10000 }),
      N('taperLen', 'Taper: length of the tapered part L', 100, { unit: 'mm', gt: 0, max: 100000 }),
      N('jobLen', 'Taper: total length of the job', 200, { unit: 'mm', gt: 0, max: 100000, help: 'Used for the tailstock set-over' }),
      S('leadUnit', 'Gears: lead screw is given in', [['mm', 'mm pitch'], ['tpi', 'threads per inch (TPI)']]),
      N('lead', 'Gears: lead-screw pitch or TPI', 6, { gt: 0, max: 1000 }),
      S('pitchUnit', 'Gears: thread to cut is given in', [['mm', 'mm pitch'], ['tpi', 'threads per inch (TPI)']]),
      N('pitch', 'Gears: thread pitch or TPI to cut', 1.5, { gt: 0, max: 1000 }),
      S('gearSet', 'Gears: change-gear set', [['standard', '20 to 120 teeth in steps of 5'], ['custom', 'Custom list']]),
      T('gears', 'Gears: custom tooth counts, comma separated', '', { required: false, maxLength: 300, placeholder: '20, 24, 30, 36, 40, 45, 50, 60' }),
      I('n', 'Indexing: number of equal divisions', 17, { min: 2, max: 400 }),
      S('ratio', 'Indexing: dividing-head ratio', [['40', '40 : 1'], ['60', '60 : 1']]),
      S('indexBy', 'Indexing: index by', [['n', 'Equal divisions'], ['angle', 'Angle in degrees']]),
      N('angle', 'Indexing: angle to index', 36, { unit: '°', gt: 0, max: 360 }),
      S('plates', 'Indexing: index plates', [['bs', 'Brown & Sharpe plates 1 to 3'], ['cincinnati', 'Cincinnati plate'], ['both', 'Both sets']]),
      N('sineLen', 'Sine bar: centre distance of the rollers', 200, { unit: 'mm', gt: 0, max: 10000, help: 'Common sizes are 100, 200 and 250 mm' }),
      S('sineFind', 'Sine bar: find', [['height', 'Gauge-block height for an angle'], ['angle', 'Angle from a gauge-block height']]),
      N('sineAngle', 'Sine bar: angle to set', 30, { unit: '°', min: 0, max: 60 }),
      N('sineH', 'Sine bar: gauge-block height', 100, { unit: 'mm', gt: 0, max: 10000 }),
      S('thread', 'Three-wire: thread form', Object.entries(THREADS).map(([id, t]) => [id, t.name])),
      N('major', 'Three-wire: major diameter', 20, { unit: 'mm', gt: 0, max: 1000 }),
      N('tpitch', 'Three-wire: pitch', 2.5, { unit: 'mm', gt: 0, max: 100, help: 'For a thread of N TPI type 25.4/N' }),
      N('wire', 'Three-wire: wire diameter (blank = best size)', null, { unit: 'mm', optional: true, gt: 0, max: 100 }),
    ],
    compute(v) {
      return SHOP[v.mode](v);
    },
    formula: 'Taper: α = atan((D − d)/2L);  set-over = job length × (D − d)/2L;  taper per foot = 12(D − d)/L\nChange gears: (A × C)/(B × D) = pitch to cut ÷ lead-screw pitch (inch pitch = 25.4/TPI, so mixed units need a 127-tooth gear)\nIndexing: crank turns = 40/N = whole turns + p/q; use a circle whose holes are a multiple of q (advance p·holes/q); angle: turns = θ × 40/360\nSine bar: h = L sin θ\nThree-wire (metric): E = d − 0.649519P, best wire = 0.57735P, M = E + 3w − 0.866025P;  Whitworth: E = d − 0.640327P, best wire = 0.56369P, M = E + 3.1657w − 0.96049P',
    note: 'The four gears are all different gears of the set (A and C drive, B and D are driven). Check that the chosen gears mesh and clear each other on your quadrant; a common rule is A + B > C + 15 and C + D > B + 15. Tailstock set-over suits gentle tapers only. Index-plate circles follow the common Brown & Sharpe and Cincinnati plates: check the circles of your own head.',
  },
  {
    id: 'heat-transfer-fins-lumped-insulation', name: 'Fins, lumped cooling and critical radius of insulation', type: 'calc', group: 'Thermodynamics and heat transfer',
    desc: 'Fin heat rate, efficiency and effectiveness, lumped-capacitance cooling time and critical radius of insulation.',
    keywords: ['fin heat transfer', 'fin efficiency', 'fin effectiveness', 'extended surface', 'lumped capacitance', 'biot number', 'cooling time of a sphere', 'critical radius of insulation', 'heat transfer', 'transient conduction', 'pin fin', 'gate mechanical'],
    inputs: [
      S('mode', 'Calculate', [['fin', 'Fin: heat rate, efficiency and effectiveness'], ['lumped', 'Lumped-capacitance cooling or heating'], ['critical', 'Critical radius of insulation']]),
      N('k', 'Fin and lumped: thermal conductivity k', 200, { unit: 'W/m·K', gt: 0, max: 2500 }),
      N('h', 'Fin and lumped: heat-transfer coefficient h', 25, { unit: 'W/m²·K', gt: 0, max: 1e5 }),
      N('tinf', 'Ambient (fluid) temperature', 30, { unit: '°C', min: -200, max: 3000 }),
      N('tb', 'Fin base or pipe surface temperature', 100, { unit: '°C', min: -200, max: 3000 }),
      S('finShape', 'Fin: shape', [['rect', 'Rectangular fin'], ['pin', 'Pin fin (round rod)']]),
      S('tip', 'Fin: tip condition', [['insulated', 'Insulated tip'], ['convective', 'Convective tip'], ['long', 'Very long fin']]),
      N('len', 'Fin: length L', 0.05, { unit: 'm', gt: 0, max: 100 }),
      N('t', 'Fin: thickness (rectangular) or diameter (pin)', 0.003, { unit: 'm', gt: 0, max: 10 }),
      N('w', 'Fin: width (rectangular only)', 0.1, { unit: 'm', gt: 0, max: 100 }),
      I('nFins', 'Fin: number of fins', 1, { min: 1, max: 100000 }),
      S('body', 'Lumped: body shape', [['sphere', 'Sphere'], ['cylinder', 'Long cylinder'], ['slab', 'Slab cooled on both faces'], ['custom', 'Custom V/A']]),
      N('dia', 'Lumped: diameter (sphere, cylinder) or thickness (slab)', 0.02, { unit: 'm', gt: 0, max: 100 }),
      N('va', 'Lumped: V/A of a custom body', null, { unit: 'm', optional: true, gt: 0, max: 100 }),
      N('rho', 'Lumped: density ρ', 2700, { unit: 'kg/m³', gt: 0, max: 30000 }),
      N('c', 'Lumped: specific heat c', 900, { unit: 'J/kg·K', gt: 0, max: 20000 }),
      N('ti', 'Lumped: initial temperature', 200, { unit: '°C', min: -200, max: 3000 }),
      N('time', 'Lumped: time', 60, { unit: 's', min: 0, max: 1e7 }),
      N('target', 'Lumped: target temperature (blank to skip)', 100, { unit: '°C', optional: true, min: -200, max: 3000 }),
      N('ro', 'Critical radius: bare pipe or wire radius', 0.003, { unit: 'm', gt: 0, max: 10 }),
      N('kIns', 'Critical radius: insulation conductivity', 0.04, { unit: 'W/m·K', gt: 0, max: 100 }),
      N('hOut', 'Critical radius: outside heat-transfer coefficient', 10, { unit: 'W/m²·K', gt: 0, max: 1e5 }),
    ],
    compute(v) {
      return HEAT[v.mode](v);
    },
    formula: 'Fin: m = √(hP/kAc);  insulated tip Q = √(hPkAc)·θb·tanh(mL);  convective tip Q = √(hPkAc)·θb·(tanh mL + a)/(1 + a·tanh mL), a = h/mk;  very long fin Q = √(hPkAc)·θb\nEfficiency = Q/(h·As·θb), effectiveness = Q/(h·Ac·θb);  rectangular P = 2(w + t), Ac = wt;  pin P = πD, Ac = πD²/4\nLumped: Lc = V/A (sphere D/6, cylinder D/4, slab half-thickness), Bi = hLc/k < 0.1, τ = ρcLc/h, T = T∞ + (Ti − T∞)e^(−t/τ)\nCritical radius of insulation: r = k/h (cylinder), 2k/h (sphere)',
    note: 'Steady one-dimensional conduction in a fin of constant section with uniform h and k; lumped capacitance needs Bi below 0.1. Educational estimate: confirm real designs by detailed analysis or test.',
  },
  {
    id: 'combustion-fuel-air', name: 'Combustion: heating value, air and excess air', type: 'calc', group: 'Thermodynamics and heat transfer',
    desc: 'Heating value, air required and flue gas from a fuel analysis, and excess air from an Orsat flue-gas analysis.',
    keywords: ['combustion calculator', 'calorific value dulong', 'hcv lcv', 'theoretical air', 'excess air', 'air fuel ratio', 'flue gas analysis', 'orsat', 'fuels and combustion', 'boiler efficiency', 'coal analysis', 'higher heating value'],
    inputs: [
      S('mode', 'Calculate', [['fuel', 'Fuel analysis: heating value, air and flue gas'], ['orsat', 'Orsat flue-gas analysis: excess air']]),
      N('c', 'Fuel: carbon', 70, { unit: '% by mass', min: 0, max: 100 }),
      N('h', 'Fuel: hydrogen', 4.5, { unit: '% by mass', min: 0, max: 100 }),
      N('o', 'Fuel: oxygen', 8, { unit: '% by mass', min: 0, max: 100 }),
      N('n', 'Fuel: nitrogen', 1.5, { unit: '% by mass', min: 0, max: 100 }),
      N('s', 'Fuel: sulphur', 1, { unit: '% by mass', min: 0, max: 100 }),
      N('ash', 'Fuel: ash', 10, { unit: '% by mass', min: 0, max: 100 }),
      N('moist', 'Fuel: moisture', 5, { unit: '% by mass', min: 0, max: 100 }),
      N('excess', 'Fuel: excess air', 20, { unit: '%', min: 0, max: 1000 }),
      N('co2', 'Orsat: CO₂', 12, { unit: '% by volume, dry', min: 0, max: 100 }),
      N('o2', 'Orsat: O₂', 6.5, { unit: '% by volume, dry', min: 0, max: 100 }),
      N('co', 'Orsat: CO', 0, { unit: '% by volume, dry', min: 0, max: 100 }),
    ],
    compute(v) {
      return FUEL[v.mode](v);
    },
    formula: 'Dulong: HHV = 33 823 C + 144 250 (H − O/8) + 9 419 S kJ/kg (mass fractions);  LHV = HHV − 2442 (9H + M)\nOxygen needed = 8C/3 + 8H + S − O kg/kg fuel;  air = oxygen ÷ 0.232\nFlue gas per kg fuel: CO₂ = 11C/3, H₂O = 9H + M, SO₂ = 2S, N₂ = 0.768 × actual air + N, excess O₂ = 0.232 × (actual − theoretical air)\nOrsat: N₂ = 100 − CO₂ − O₂ − CO;  excess air % = (O₂ − CO/2) / (0.264 N₂ − (O₂ − CO/2)) × 100',
    note: 'Educational estimate: Dulong\'s formula is accurate to about ±3 %, so a bomb-calorimeter value is better. Air is dry and 23.2 % oxygen by mass. Orsat readings are on a dry basis and the excess-air formula ignores the nitrogen in the fuel.',
  },
  {
    id: 'ic-engine-test-analysis', name: 'IC engine tests: Morse, heat balance and volumetric efficiency', type: 'calc', group: 'Thermodynamics and heat transfer',
    desc: 'Morse test, heat balance sheet and air consumption with volumetric efficiency for IC engine test data.',
    keywords: ['morse test', 'heat balance sheet', 'indicated power from morse test', 'friction power', 'mechanical efficiency', 'volumetric efficiency', 'air fuel ratio', 'ic engine test', 'engine lab', 'automobile engineering', 'brake thermal efficiency'],
    inputs: [
      S('mode', 'Calculate', [['morse', 'Morse test: indicated power and friction power'], ['heat', 'Heat balance sheet'], ['air', 'Air consumption and volumetric efficiency']]),
      N('bpAll', 'Morse: brake power with all cylinders firing', 20, { unit: 'kW', gt: 0, max: 1e5 }),
      TA('bpCut', 'Morse: brake power with each cylinder cut out, one per line (kW)', '14.2\n13.8\n14.6\n14.0', { maxLength: 500, placeholder: '14.2\n13.8\n14.6\n14.0' }),
      N('fuel', 'Heat balance and air: fuel consumption', 6, { unit: 'kg/h', gt: 0, max: 1e6 }),
      N('cv', 'Heat balance: calorific value of the fuel', 44000, { unit: 'kJ/kg', gt: 0, max: 200000 }),
      N('bp', 'Heat balance: brake power', 20, { unit: 'kW', gt: 0, max: 1e5 }),
      N('mw', 'Heat balance: cooling-water flow', 900, { unit: 'kg/h', min: 0, max: 1e7 }),
      N('dtw', 'Heat balance: cooling-water temperature rise', 10, { unit: 'K', min: 0, max: 100 }),
      N('mg', 'Heat balance: exhaust-gas flow', 180, { unit: 'kg/h', min: 0, max: 1e7 }),
      N('te', 'Heat balance: exhaust-gas temperature', 380, { unit: '°C', min: -50, max: 1500 }),
      N('cpg', 'Heat balance: specific heat of the exhaust gas', 1.05, { unit: 'kJ/kg·K', gt: 0, max: 10 }),
      N('ta', 'Heat balance and air: ambient (intake air) temperature', 27, { unit: '°C', min: -50, max: 60 }),
      N('cd', 'Air: coefficient of discharge of the orifice', 0.62, { gt: 0, max: 1 }),
      N('dOrifice', 'Air: orifice diameter', 50, { unit: 'mm', gt: 0, max: 1000 }),
      N('hw', 'Air: manometer reading across the orifice', 70, { unit: 'mm of water', gt: 0, max: 5000 }),
      N('bore', 'Air: cylinder bore', 85, { unit: 'mm', gt: 0, max: 2000 }),
      N('stroke', 'Air: stroke', 90, { unit: 'mm', gt: 0, max: 2000 }),
      I('cyl', 'Air: number of cylinders', 4, { min: 1, max: 24 }),
      N('rpm', 'Air: engine speed', 3000, { unit: 'rpm', gt: 0, max: 30000 }),
      S('strokes', 'Air: cycle', [['four', 'Four-stroke'], ['two', 'Two-stroke']]),
      N('pAmb', 'Air: ambient pressure', 101.3, { unit: 'kPa', min: 50, max: 120 }),
    ],
    compute(v) {
      return ENGINE[v.mode](v);
    },
    formula: 'Morse: IPᵢ = BP(all firing) − BP(cylinder i cut out);  IP = ΣIPᵢ;  FP = IP − BP;  ηm = BP/IP\nHeat balance: Qin = fuel × CV/3600;  Qwater = mw × 4.187 × ΔT/3600;  Qgas = mg × cpg × (te − ta)/3600;  unaccounted = Qin − BP − Qwater − Qgas\nAir: ρ = p/(0.287 T);  ha = hw/ρ (m of air for hw mm of water);  Q = Cd·(π/4)d²·√(2g·ha);  swept rate = (π/4)D²L × cylinders × N/(60 × 2) for a four-stroke (N/60 for a two-stroke);  ηv = Q ÷ swept rate;  A/F = air ÷ fuel',
    note: 'Take the Morse readings at one constant speed and throttle setting, and let the engine settle after each cylinder is cut out. Educational calculation from the readings you enter.',
  },
  {
    id: 'welding-calculator', name: 'Welding calculator (weld metal, electrodes, heat input)', type: 'calc', group: 'Manufacturing',
    desc: 'Weld metal weight and electrode needed for fillet and butt welds, plus heat input and carbon equivalent for any welding process.',
    keywords: ['welding electrode consumption calculator', 'weld metal weight', 'fillet weld weight per metre', 'welding heat input calculator', 'carbon equivalent calculator', 'electrode kg per metre', 'welding rod calculator', 'kj per mm heat input', 'weldability preheat', 'weld volume calculator', 'welder calculator', 'welding rod kitni lagegi'],
    inputs: [
      S('mode', 'Calculate', [['metal', 'Weld metal and electrodes'], ['heat', 'Heat input and carbon equivalent']]),
      S('joint', 'Weld metal: joint', [['fillet', 'Fillet weld, equal legs'], ['vee', 'Single-V butt weld'], ['square', 'Square butt weld']]),
      N('leg', 'Weld metal: fillet leg size', 6, { unit: 'mm', gt: 0, max: 100 }),
      N('t', 'Weld metal: plate thickness (butt welds)', 12, { unit: 'mm', gt: 0, max: 500 }),
      N('ang', 'Weld metal: V-groove included angle', 60, { unit: '°', min: 10, max: 120 }),
      N('gap', 'Weld metal: root gap (butt welds)', 2, { unit: 'mm', min: 0, max: 50 }),
      N('rein', 'Weld metal: reinforcement added to the area', 15, { unit: '%', min: 0, max: 200 }),
      N('wl', 'Weld metal: total weld length', 10, { unit: 'm', gt: 0, max: 100000, help: 'Add the lengths of every run, both sides of a double-sided joint' }),
      N('rho', 'Weld metal: density', 7.85, { unit: 'g/cm³', gt: 0, max: 25 }),
      N('eff', 'Weld metal: deposition efficiency', 65, { unit: '%', gt: 0, max: 100, help: 'Weld metal as a share of the electrode or wire used: about 60–65 % for stick electrodes, 90–95 % for MIG wire' }),
      N('ew', 'Weld metal: weight of one electrode with flux', 30, { unit: 'g', gt: 0, max: 1000, help: 'About 30 g for a 3.15 mm × 350 mm stick electrode' }),
      S('proc', 'Heat input: welding process', Object.entries(PROCESSES).map(([id, p]) => [id, `${p.name}, k = ${p.k}`])),
      N('v', 'Heat input: arc voltage', 24, { unit: 'V', gt: 0, max: 1000 }),
      N('i', 'Heat input: welding current', 130, { unit: 'A', gt: 0, max: 20000 }),
      N('speed', 'Heat input: travel speed', 150, { unit: 'mm/min', gt: 0, max: 100000 }),
      N('c', 'Carbon equivalent: carbon', 0.2, { unit: 'wt %', min: 0, max: 5 }),
      N('mn', 'Carbon equivalent: manganese', 1, { unit: 'wt %', min: 0, max: 20 }),
      N('cr', 'Carbon equivalent: chromium', 0, { unit: 'wt %', min: 0, max: 30 }),
      N('mo', 'Carbon equivalent: molybdenum', 0, { unit: 'wt %', min: 0, max: 10 }),
      N('vn', 'Carbon equivalent: vanadium', 0, { unit: 'wt %', min: 0, max: 5 }),
      N('ni', 'Carbon equivalent: nickel', 0, { unit: 'wt %', min: 0, max: 40 }),
      N('cu', 'Carbon equivalent: copper', 0.1, { unit: 'wt %', min: 0, max: 5 }),
    ],
    compute(v) {
      return WELD[v.mode](v);
    },
    formula: 'Fillet area = leg²/2;  single-V area = t·gap + t²·tan(angle/2);  square butt = t·gap;  each × (1 + reinforcement)\nPer metre: volume in cm³ = area in mm²;  weight in kg = area × density / 1000\nElectrode or wire = weld metal ÷ deposition efficiency;  count = weight ÷ weight of one electrode\nHeat input (kJ/mm) = k × V × I × 60 / (travel speed × 1000), k = 0.8 MMA and MIG/MAG, 0.6 TIG, 1.0 SAW (EN 1011-1)\nCE (IIW) = C + Mn/6 + (Cr + Mo + V)/5 + (Ni + Cu)/15',
    note: 'Estimating aid only. The welding procedure, qualified welders and the governing code (IS 816, AWS D1.1, EN 1011) decide real work, and the preheat advice is indicative.',
  },
  {
    id: 'shaft-design-asme', name: 'Shaft design (ASME code equation)', type: 'calc', group: 'Machine design',
    desc: 'Shaft diameter from power, speed, bending moment and shock factors by the ASME code equation, with torsional twist.',
    keywords: ['shaft design calculator', 'shaft diameter', 'asme code shaft', 'combined bending and torsion', 'equivalent twisting moment', 'km kt factors', 'hollow shaft', 'torsional deflection', 'machine design', 'power transmission shaft', 'design of machine elements'],
    inputs: [
      S('mode', 'Calculate', [['design', 'Design the diameter'], ['check', 'Check a given diameter']]),
      N('power', 'Power transmitted', 15, { unit: 'kW', gt: 0, max: 1e6 }),
      N('speed', 'Speed', 300, { unit: 'rpm', gt: 0, max: 1e5 }),
      N('torque', 'Torque (blank to use power and speed)', null, { unit: 'N·m', optional: true, gt: 0, max: 1e8 }),
      N('bm', 'Maximum bending moment', 600, { unit: 'N·m', min: 0, max: 1e8 }),
      N('axial', 'Axial load (tension, or compression on a short shaft)', 0, { unit: 'N', min: 0, max: 1e9 }),
      N('km', 'Shock and fatigue factor on bending, Km', 1.5, { min: 1, max: 3, help: 'Rotating shaft: steady load 1.5, minor shock 1.5–2, heavy shock 2–3' }),
      N('kt', 'Shock and fatigue factor on torsion, Kt', 1, { min: 1, max: 3, help: 'Rotating shaft: steady load 1, minor shock 1.5–2, heavy shock 1.5–3' }),
      N('tauAll', 'Allowable shear stress', 40, { unit: 'MPa', gt: 0, max: 1000, help: 'ASME: the smaller of 30 % of yield or 18 % of ultimate strength, before the keyway reduction; about 40 MPa for plain steel shafting' }),
      C('keyway', 'Shaft has a keyway (cuts the allowable shear stress by 25 %)', true),
      N('k', 'Hollow shaft: inner / outer diameter ratio (0 for a solid shaft)', 0, { min: 0, max: 0.9 }),
      N('dGiven', 'Check: outer diameter of the shaft', 60, { unit: 'mm', gt: 0, max: 2000 }),
      N('len', 'Length for the angle of twist', 1, { unit: 'm', gt: 0, max: 1000 }),
      N('g', 'Modulus of rigidity G', 80, { unit: 'GPa', gt: 0, max: 1000 }),
    ],
    compute: shaftRows,
    formula: 'T = 9550 P / N (N·m, kW, rpm);  Te = √((Km·M)² + (Kt·T)²);  Me = ½(Km·M + Te)\nASME code: do³(1 − k⁴) = 16/(πτ) · √((Km·M + F·do(1 + k²)/8)² + (Kt·T)²), k = di/do, solved by iteration when an axial load F acts\nSolid shaft without axial load: d³ = 16·Te/(πτ);  the allowable τ is cut by 25 % when a keyway is cut\nTwist θ = T·L/(G·J), J = π(do⁴ − di⁴)/32;  line shafts are usually kept within 0.25° per metre',
    note: 'Static design only: fatigue, stress concentration at the keyway and the critical speed need separate checks, and compression on a long shaft needs the column-action factor. Educational estimate: a qualified engineer must check a real shaft.',
  },
];
