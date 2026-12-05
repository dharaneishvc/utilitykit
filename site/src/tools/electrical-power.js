import { fail, round } from '../core/kit.js';
import { N, I, S, TA } from '../lib/inputs.js';
import { cabs } from '../lib/math-num.js';
import { analyseTransformer, inductionMotor, startingDuty, torqueSlipRows } from '../lib/electrical-power-machines.js';
import { twoWattmeter, wattmeterReadings, equivalentStar, rebase, baseOhms, baseKa, parseElements, busFault, sequenceFault, polar } from '../lib/electrical-power-systems.js';
import { selectCircuit, CURVES } from '../lib/electrical-power-wiring.js';

const SQRT3 = Math.sqrt(3);
const sig = (x, digits = 4) => Number(x.toPrecision(digits));
const sideName = (s) => (s === 'hv' ? 'HV' : 'LV');

// ---------- Transformer OC and SC test ----------
function transformerTest(v) {
  const leading = v.pfType === 'lead';
  const t = analyseTransformer({ ...v, leading });
  const pair = (label, x) => [label, sig(x.hv), sig(x.lv)];
  const notes = [];
  if (t.ez > 1) notes.push('The per-unit impedance is above 100%, which no real transformer has: check the side chosen for the SC test and the rated kVA and voltages.');
  if (t.best.load > 1) notes.push('The iron loss is larger than the full-load copper loss, so the efficiency peaks above full load.');
  return {
    rows: [
      { label: 'Efficiency at this load', value: round(t.efficiency * 100, 3), fmt: 'pct', hint: `${round(v.load * 100, 1)}% of full load at power factor ${v.pf} ${leading ? 'leading' : 'lagging'}` },
      { label: 'Voltage regulation at this load', value: round(t.regulation * 100, 3), fmt: 'pct', hint: t.regulation < 0 ? 'negative: the voltage rises on this leading load' : '(no-load voltage − loaded voltage) ÷ loaded voltage' },
      { label: 'No-load power factor', value: round(t.oc.cosPhi, 4) },
      { label: 'Core-loss current Iw', value: round(t.oc.iw, 4), unit: 'A', hint: `on the ${sideName(v.ocSide)} side` },
      { label: 'Magnetising current Iμ', value: round(t.oc.im, 4), unit: 'A', hint: `on the ${sideName(v.ocSide)} side` },
      { label: 'Iron loss at rated voltage', value: round(t.ironLoss, 3), unit: 'W' },
      { label: 'Full-load copper loss', value: round(t.cuLoss, 3), unit: 'W', hint: `at the rated current of ${round(t.iRated, 3)} A on the ${sideName(v.scSide)} side` },
      { label: '%R, per-unit resistance', value: round(t.er * 100, 3), fmt: 'pct' },
      { label: '%X, per-unit reactance', value: round(t.ex * 100, 3), fmt: 'pct' },
      { label: '%Z, per-unit impedance', value: round(t.ez * 100, 3), fmt: 'pct' },
      { label: 'Load for maximum efficiency', value: round(t.best.load, 4), hint: `${round(t.best.kva, 3)} kVA, where the copper loss equals the iron loss` },
      { label: 'Maximum efficiency', value: round(t.best.efficiency * 100, 3), fmt: 'pct', hint: 'at the same power factor' },
    ],
    table: {
      head: ['Parameter', 'Referred to HV (Ω)', 'Referred to LV (Ω)'],
      caption: 'Equivalent-circuit parameters',
      rows: [pair('R0, core-loss resistance', t.r0), pair('X0, magnetising reactance', t.x0), pair('Re, equivalent resistance', t.re), pair('Ze, equivalent impedance', t.ze), pair('Xe, equivalent reactance', t.xe)],
    },
    note: notes.join(' ') || undefined,
  };
}

// ---------- Two-wattmeter method ----------
function wattmeterOutput(v) {
  const find = v.mode === 'find';
  const [w1, w2] = find ? wattmeterReadings(v.pTotal, v.pf, v.load === 'lead') : [v.w1, v.w2];
  const m = twoWattmeter(w1, w2);
  const kind = m.q === 0 ? 'unity' : m.q < 0 ? 'leading' : 'lagging';
  const star = v.vl == null ? null : equivalentStar(m, v.vl);
  const [lo, hi] = [Math.min(w1, w2), Math.max(w1, w2)];
  let note;
  if (hi - lo <= 1e-9 * hi) note = 'Equal readings: the power factor is 1 (a purely resistive load).';
  else if (Math.abs(lo) <= 1e-9 * hi) note = 'One wattmeter reads zero: the power factor is exactly 0.5 (φ = 60°).';
  else if (lo < 0) note = 'One reading is negative (its pointer reverses): the power factor is below 0.5 (φ above 60°). Reverse that wattmeter’s pressure-coil leads and subtract its reading.';
  return {
    rows: [
      find && { label: 'Reading W1', value: round(w1, 3), unit: 'W', hint: 'the larger reading for a lagging load' },
      find && { label: 'Reading W2', value: round(w2, 3), unit: 'W' },
      { label: 'Total power P', value: round(m.p, 3), unit: 'W', hint: 'W1 + W2' },
      { label: 'Reactive power Q', value: round(m.q, 3), unit: 'var', hint: '√3 (W1 − W2)' },
      { label: 'Apparent power S', value: round(m.s, 3), unit: 'VA' },
      { label: 'Power factor', value: round(m.pf, 4), hint: kind },
      { label: 'Load angle φ', value: round(Math.abs(m.phi), 3), unit: '°', hint: kind },
      star && { label: 'Line current I', value: round(star.i, 4), unit: 'A' },
      star && { label: 'Resistance per phase R', value: round(star.r, 4), unit: 'Ω', hint: 'equivalent star' },
      star && { label: 'Reactance per phase X', value: round(star.x, 4), unit: 'Ω', hint: star.x < 0 ? 'capacitive' : 'inductive' },
    ],
    note,
  };
}

// ---------- MCB rating and wire size ----------
function circuitOutput(v) {
  const c = selectCircuit({ ...v, three: v.ph === '3', dropLimit: v.drop });
  const { curve, why } = CURVES[v.kind];
  const metal = v.mat === 'al' ? 'aluminium' : 'copper';
  const upsized = c.chosen.size > c.byCurrent.size;
  return {
    rows: [
      { label: 'Recommended circuit', value: `${c.rating} A ${curve}-curve MCB with ${c.chosen.size} mm² ${metal}` },
      { label: 'Design current Ib', value: round(c.ib, 2), unit: 'A', hint: v.ph === '3' ? 'P ÷ (√3 × V × power factor)' : 'P ÷ (V × power factor)' },
      { label: 'MCB rating In', value: c.rating, unit: 'A', hint: `next standard size at or above ${round(c.ib * v.fac, 2)} A (Ib × ${v.fac})` },
      { label: 'MCB characteristic', value: `${curve} curve`, hint: why },
      { label: 'Smallest wire for the current', value: `${c.byCurrent.size} mm²`, hint: `carries ${round(c.byCurrent.iz, 1)} A after derating, not less than the MCB` },
      { label: 'Wire size after the voltage-drop check', value: `${c.chosen.size} mm²` },
      { label: 'Voltage drop', value: round(c.chosen.drop, 2), fmt: 'pct', hint: `${round((c.chosen.drop * v.v) / 100, 2)} V over ${v.len} m, limit ${v.drop}%` },
      { label: 'Wire current capacity Iz', value: round(c.chosen.iz, 1), unit: 'A', hint: `Ib ≤ In ≤ Iz: ${round(c.ib, 1)} ≤ ${c.rating} ≤ ${round(c.chosen.iz, 1)} A` },
      { label: 'Advice', value: 'Use a 30 mA RCCB on socket and wet-area circuits, and run an earth wire to every point.' },
    ],
    table: {
      head: ['Wire size (mm²)', 'Capacity Iz (A)', 'Voltage drop (%)', 'Result'],
      caption: `Wire sizes (${metal})`,
      rows: c.table.map((r) => [r.size, round(r.iz, 1), round(r.drop, 2), r.verdict]),
    },
    note: upsized ? `The wire was increased from ${c.byCurrent.size} to ${c.chosen.size} mm² to keep the voltage drop within ${v.drop}%.` : undefined,
  };
}

// ---------- Induction motor torque–slip curve and starting ----------
function motorOutput(v) {
  if (v.poles % 2) fail('Number of poles must be even');
  const delta = v.connection === 'delta';
  const motor = inductionMotor({ vph: delta ? v.v : v.v / SQRT3, f: v.f, poles: v.poles, r1: v.r1, x1: v.x1, r2: v.r2, x2: v.x2 });
  const slip = v.sfl / 100;
  const duty = startingDuty(motor, { delta, tap: v.tap });
  const tFl = motor.torque(slip);
  const iFl = motor.current(slip) * (delta ? SQRT3 : 1);
  const rpm = (s) => round(motor.ns * (1 - s), 1);
  const tap = `Autotransformer start (tap ${v.tap})`;
  const notes = [];
  if (slip > motor.sm) notes.push('The full-load slip is above the slip at maximum torque, on the unstable side of the curve: check r2 and the full-load slip.');
  if (motor.sm >= 1) notes.push('The slip at maximum torque is 1 or more, so the starting torque is the highest this motor can give and extra rotor resistance does not help.');
  return {
    rows: [
      { label: 'Maximum torque Tmax', value: round(motor.tmax, 2), unit: 'N·m', hint: motor.sm < 1 ? `at ${rpm(motor.sm)} rpm` : 'the peak lies beyond standstill' },
      { label: 'Slip at maximum torque sm', value: round(motor.sm, 4) },
      { label: 'Synchronous speed Ns', value: round(motor.ns, 2), unit: 'rpm' },
      { label: 'Starting torque Tst', value: round(duty.dol.torque, 2), unit: 'N·m', hint: 'direct-on-line' },
      { label: 'Full-load torque Tfl', value: round(tFl, 2), unit: 'N·m', hint: `${round((tFl * motor.ws * (1 - slip)) / 1000, 3)} kW output at ${v.sfl}% slip` },
      { label: 'Starting current Ist', value: round(duty.dol.current, 2), unit: 'A', hint: 'line current, direct-on-line' },
      { label: 'Full-load current Ifl', value: round(iFl, 2), unit: 'A', hint: 'line current' },
      { label: 'Tst / Tfl', value: round(duty.dol.torque / tFl, 3) },
      { label: 'Tmax / Tfl', value: round(motor.tmax / tFl, 3) },
      { label: 'Ist / Ifl', value: round(duty.dol.current / iFl, 3) },
      ...(duty.starDelta
        ? [
          { label: 'Star–delta start: line current', value: round(duty.starDelta.current, 2), unit: 'A', hint: 'one third of direct-on-line' },
          { label: 'Star–delta start: torque', value: round(duty.starDelta.torque, 2), unit: 'N·m', hint: 'one third of direct-on-line' },
        ]
        : [{ label: 'Star–delta start', value: 'Not available', hint: 'the motor must run in delta: choose Delta above to see it' }]),
      { label: `${tap}: line current`, value: round(duty.auto.current, 2), unit: 'A', hint: `tap² = ${round(v.tap ** 2, 4)} of direct-on-line` },
      { label: `${tap}: torque`, value: round(duty.auto.torque, 2), unit: 'N·m', hint: `tap² = ${round(v.tap ** 2, 4)} of direct-on-line` },
      { label: 'Rotor resistance for maximum starting torque', value: round(motor.rext, 4), unit: 'Ω', hint: motor.rext ? 'extra resistance per phase, referred to the stator: slip-ring motors only' : 'none needed' },
    ],
    table: {
      head: ['Slip', 'Speed (rpm)', 'Torque (N·m)', 'Line current (A)', 'Point'],
      caption: 'Torque–slip curve',
      rows: torqueSlipRows(motor, { sfl: slip, delta }).map(([s, speed, torque, current, mark]) => [round(s, 4), round(speed, 1), round(torque, 2), round(current, 2), mark]),
    },
    note: notes.join(' ') || undefined,
  };
}

// ---------- Per-unit system and fault calculations ----------
const FAULT_TYPES = [['lll', 'Three-phase (LLL)'], ['slg', 'Single line-to-ground (LG)'], ['ll', 'Line-to-line (LL)'], ['dlg', 'Double line-to-ground (LLG)']];
const FAULT_CURRENT_OF = { lll: 'current in each phase', slg: 'current in the faulted phase', ll: 'current in each faulted phase', dlg: 'current into the ground, 3·Ia0' };

function rebaseOutput(v) {
  const x = rebase(v.xOld, v.sOld, v.vOld, v.sNew, v.vNew);
  const zOld = baseOhms(v.vOld, v.sOld);
  return [
    { label: 'Reactance on the new base', value: round(x, 4), fmt: 'pct' },
    { label: 'Per-unit reactance', value: round(x / 100, 6), unit: 'pu', hint: 'on the new base' },
    { label: 'Ohmic value', value: round((v.xOld / 100) * zOld, 4), unit: 'Ω', hint: `${v.xOld}% of ${round(zOld, 4)} Ω, the base impedance V² ÷ S of the old rating` },
    { label: 'Base impedance of the new base', value: round(baseOhms(v.vNew, v.sNew), 4), unit: 'Ω', hint: 'V² ÷ S' },
    { label: 'Base current of the new base', value: round(baseKa(v.sNew, v.vNew), 4), unit: 'kA', hint: 'S ÷ (√3 × V)' },
  ];
}

function busOutput(v) {
  const f = busFault({
    parallel: parseElements(v.parallel, 'Sources in parallel'),
    series: v.series.trim() ? parseElements(v.series, 'Series elements') : [],
    sBase: v.sBase,
    vBus: v.vBus,
  });
  const listed = (role) => (e) => [e.name, role, e.mva, e.x, round(e.pu, 5)];
  return {
    rows: [
      { label: 'Fault level', value: round(f.mva, 3), unit: 'MVA', hint: `${v.sBase} MVA base ÷ ${round(f.xTotal, 5)} pu` },
      { label: 'Fault current, three-phase', value: round(f.ka, 4), unit: 'kA', hint: `at ${v.vBus} kV` },
      { label: 'Fault current, per unit', value: round(f.pu, 4), unit: 'pu' },
      { label: 'Total reactance to the fault', value: round(f.xTotal, 5), unit: 'pu', hint: `${round(f.xTotal * 100, 3)}% on ${v.sBase} MVA` },
      { label: 'Sources in parallel', value: round(f.xSources, 5), unit: 'pu' },
      { label: 'Series elements', value: round(f.xTotal - f.xSources, 5), unit: 'pu' },
      { label: 'Base current', value: round(baseKa(v.sBase, v.vBus), 4), unit: 'kA', hint: 'S ÷ (√3 × V)' },
    ],
    table: {
      head: ['Element', 'Role', 'Rating (MVA)', 'X on own rating (%)', `X on ${v.sBase} MVA (pu)`],
      caption: 'Elements on the common base',
      rows: [...f.sources.map(listed('Source, in parallel')), ...f.chain.map(listed('In series')), ['Total at the fault', '—', '—', '—', round(f.xTotal, 5)]],
    },
  };
}

function sequenceOutput(v) {
  const r = sequenceFault(v.faultType, { z1: v.z1, z2: v.z2, z0: v.z0, zf: v.zf });
  const base = baseKa(v.sBase, v.vBus);
  const angle = (z) => (cabs(z) < 1e-9 ? undefined : `at ${round(polar(z)[1], 2)}°`);
  const seq = (label, z) => ({ label, value: round(cabs(z), 4), unit: 'pu', hint: angle(z) });
  const phase = (name, z) => {
    const [mag, ang] = polar(z);
    return mag < 1e-9 ? [name, 0, 0, '—'] : [name, round(mag, 4), round(mag * base, 4), round(ang, 2)];
  };
  return {
    rows: [
      { label: 'Fault current', value: round(r.current * base, 4), unit: 'kA', hint: `${FAULT_CURRENT_OF[v.faultType]}, ${round(r.current, 4)} pu at ${v.vBus} kV` },
      { label: 'Fault current, per unit', value: round(r.current, 4), unit: 'pu' },
      seq('Positive-sequence current Ia1', r.c1),
      seq('Negative-sequence current Ia2', r.c2),
      seq('Zero-sequence current Ia0', r.c0),
      { label: 'Base current', value: round(base, 4), unit: 'kA', hint: 'S ÷ (√3 × V)' },
    ],
    table: { head: ['Phase', 'Current (pu)', 'Current (kA)', 'Angle (°)'], caption: 'Phase currents (phase a is the faulted or reference phase)', rows: [phase('a', r.a), phase('b', r.b), phase('c', r.c)] },
  };
}

const PER_UNIT = { rebase: rebaseOutput, bus: busOutput, seq: sequenceOutput };

export default [
  {
    id: 'transformer-oc-sc-test', name: 'Transformer OC and SC test analysis', type: 'calc', group: 'Electrical machines',
    desc: 'Equivalent-circuit parameters, regulation and efficiency of a transformer from open-circuit and short-circuit test readings.',
    keywords: ['transformer oc sc test', 'open circuit test', 'short circuit test', 'equivalent circuit of transformer', 'r0 x0 re xe', 'iron loss copper loss', 'transformer voltage regulation', 'transformer efficiency', 'maximum efficiency', 'transformer parameters', 'eee lab', 'gate ee'],
    inputs: [
      N('kva', 'Rated power', 25, { unit: 'kVA', gt: 0, max: 1e7 }),
      N('v1', 'Rated HV voltage', 2200, { unit: 'V', gt: 0, max: 1e7 }),
      N('v2', 'Rated LV voltage', 220, { unit: 'V', gt: 0, max: 1e7 }),
      S('ocSide', 'OC test: side tested', [['lv', 'LV side'], ['hv', 'HV side']]),
      N('v0', 'OC test: voltage V0', 220, { unit: 'V', gt: 0, max: 1e7 }),
      N('i0', 'OC test: current I0', 3, { unit: 'A', gt: 0, max: 1e6 }),
      N('w0', 'OC test: power W0', 120, { unit: 'W', gt: 0, max: 1e9 }),
      S('scSide', 'SC test: side tested', [['hv', 'HV side'], ['lv', 'LV side']]),
      N('vsc', 'SC test: voltage Vsc', 90, { unit: 'V', gt: 0, max: 1e7 }),
      N('isc', 'SC test: current Isc', 11.36, { unit: 'A', gt: 0, max: 1e6, help: 'Usually the rated current of the side tested' }),
      N('wsc', 'SC test: power Wsc', 350, { unit: 'W', gt: 0, max: 1e9 }),
      N('pf', 'Load power factor', 0.8, { min: 0.01, max: 1 }),
      S('pfType', 'Power factor is', [['lag', 'Lagging'], ['lead', 'Leading']]),
      N('load', 'Load as a fraction of full load', 1, { min: 0.05, max: 1.5, help: '0.5 means half load' }),
    ],
    compute: transformerTest,
    formula: 'OC test: cos φ0 = W0/(V0·I0); Iw = I0 cos φ0; Iμ = I0 sin φ0; R0 = V0/Iw; X0 = V0/Iμ\nSC test: Re = Wsc/Isc²; Ze = Vsc/Isc; Xe = √(Ze² − Re²)\nTo the other winding, with K = V2/V1: impedance × K² to the LV side, ÷ K² to the HV side\nFull-load copper loss Wcu = Wsc (Irated/Isc)²; per unit: εr = Irated·Re/V, εx = Irated·Xe/V, εz = √(εr² + εx²)\nRegulation = |1 + x(εr cos φ + εx sin φ) + j·x(εx cos φ − εr sin φ)| − 1 (lagging; the sin φ terms change sign for leading), x = fraction of full load\nη = x·S·cos φ/(x·S·cos φ + Wi + x²·Wcu); maximum at x = √(Wi/Wcu), where η = x·S·cos φ/(x·S·cos φ + 2Wi)',
    note: 'For a single-phase transformer; for a three-phase unit use per-phase values. The iron loss is W0 scaled to rated voltage and the copper loss is Wsc scaled to rated current, without temperature correction. Educational estimate.',
  },
  {
    id: 'two-wattmeter-3-phase', name: 'Two-wattmeter method (3-phase power and power factor)', type: 'calc', group: 'AC circuit analysis',
    desc: 'Total power, reactive power, power factor and load angle of a three-phase load from two-wattmeter readings, or the reverse.',
    keywords: ['two wattmeter method', '3 phase power measurement', 'w1 w2 power factor', 'power factor from wattmeter readings', 'balanced load', 'tan phi root 3', 'measurement lab', 'wattmeter reading negative', 'gate ee'],
    inputs: [
      S('mode', 'Calculate', [['read', 'Power and power factor from the readings'], ['find', 'The two readings from power and power factor']]),
      N('w1', 'Reading W1', 5000, { unit: 'W', min: -1e9, max: 1e9, help: 'Used when calculating from the readings; negative if the pointer reversed' }),
      N('w2', 'Reading W2', 2000, { unit: 'W', min: -1e9, max: 1e9 }),
      N('pTotal', 'Total power P', 7000, { unit: 'W', gt: 0, max: 1e9, help: 'Used when finding the readings' }),
      N('pf', 'Power factor', 0.8, { min: 0.01, max: 1, help: 'Used when finding the readings' }),
      S('load', 'Load is', [['lag', 'Lagging (inductive)'], ['lead', 'Leading (capacitive)']]),
      N('vl', 'Line voltage (optional)', 415, { unit: 'V', gt: 0, max: 1e7, optional: true, help: 'Gives the line current and the resistance and reactance per phase' }),
    ],
    compute: wattmeterOutput,
    formula: 'P = W1 + W2;  Q = √3 (W1 − W2);  S = √(P² + Q²);  cos φ = P/S\ntan φ = √3 (W1 − W2)/(W1 + W2);  I = S/(√3·VL);  R = P/(3I²), X = Q/(3I²) per phase of the equivalent star\nW1 = VL·I·cos(30° − φ), W2 = VL·I·cos(30° + φ), so from P and cos φ: W1, W2 = P·cos(30° ∓ φ)/(√3 cos φ)',
    note: 'For a balanced three-phase load on a three-wire supply, with the wattmeters in two lines and their pressure coils joined to the third line. For a lagging load W1 is the larger reading; if your wattmeters are labelled the other way round, enter them in that order.',
  },
  {
    id: 'mcb-and-wire-selector', name: 'MCB rating and wire size selector', type: 'calc', group: 'Wiring and installation',
    desc: 'MCB rating and curve, wire size and voltage drop for a circuit from its load, voltage and cable run.',
    keywords: ['mcb calculator', 'mcb rating for ac', 'wire size for ac', 'wire size for geyser', '1.5 sq mm 2.5 sq mm 4 sq mm 6 sq mm', 'mcb selection', 'b curve c curve d curve', 'circuit breaker size', 'house wiring load', 'electrician calculator', 'kitne amp ka mcb lagayen', 'rccb elcb'],
    inputs: [
      N('load', 'Load', 2000, { unit: 'W', min: 1, max: 1e6 }),
      S('ph', 'Supply', [['1', 'Single-phase'], ['3', 'Three-phase']]),
      N('v', 'Supply voltage', 230, { unit: 'V', min: 50, max: 1000, help: '230 V phase-to-neutral for single-phase, 415 V line-to-line for three-phase' }),
      N('pf', 'Power factor', 0.9, { min: 0.3, max: 1 }),
      S('kind', 'Type of load', [['res', 'Resistive: lights, heater, geyser'], ['mot', 'Motor or compressor: pump, AC, fridge'], ['inr', 'High inrush: welder, large motor']], 'mot'),
      N('fac', 'Safety factor on the design current', 1.25, { min: 1, max: 2 }),
      N('len', 'One-way cable run', 20, { unit: 'm', min: 1, max: 5000 }),
      N('drop', 'Maximum voltage drop', 3, { unit: '%', min: 0.5, max: 10 }),
      S('meth', 'Installation method', [['a1', 'Conduit in an insulated wall'], ['b1', 'Conduit on or in a wall'], ['c', 'Clipped direct to a surface']], 'b1'),
      S('mat', 'Conductor', [['cu', 'Copper'], ['al', 'Aluminium']]),
      N('der', 'Derating factor', 0.87, { min: 0.3, max: 1, help: '1 at 30 °C, 0.87 at 40 °C, 0.79 at 45 °C; also × 0.8 for two circuits and × 0.7 for three in one conduit' }),
    ],
    compute: circuitOutput,
    formula: 'Ib = P/(V·pf) single-phase; Ib = P/(√3·V·pf) three-phase\nIn = smallest standard MCB (6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100 A) not below Ib × safety factor\nCurves (IEC 60898-1): B trips at 3–5 × In, C at 5–10 × In, D at 10–20 × In\nIz = tabulated capacity (PVC copper, two loaded conductors, 30 °C: IEC 60364-5-52 Table B.52.4) × 0.88 for three loaded conductors × 0.78 for aluminium × derating factor; choose the smallest size with Ib ≤ In ≤ Iz\nVoltage drop % = k·ρ·L·Ib/(A·V) × 100, k = 2 (single-phase) or √3 (three-phase), ρ at 70 °C = 0.0206 (Cu) or 0.0339 (Al) Ω·mm²/m; upsize until the drop is within the limit',
    note: 'Educational estimate from typical tabulated capacities, with resistive voltage drop only. The final design must follow IS 732 or the local code, the cable maker’s data and a licensed electrician. This is not a safety certification. Aluminium is offered from 16 mm² upwards.',
  },
      {
        id: 'induction-motor-torque-slip-starting', name: 'Induction motor torque–slip curve and starting', type: 'calc', group: 'Electrical machines',
        desc: 'Torque–slip curve, maximum and starting torque and current of an induction motor, with DOL, star-delta and autotransformer starting.',
        keywords: ['induction motor torque slip characteristic', 'starting torque', 'maximum torque', 'breakdown torque', 'star delta starter', 'dol starter', 'autotransformer starter', 'starting current', 'slip at maximum torque', 'rotor resistance starting', 'electrical machines', 'gate ee'],
        inputs: [
          N('v', 'Supply line voltage', 415, { unit: 'V', gt: 0, max: 1e5 }),
          S('connection', 'Stator connection', [['star', 'Star'], ['delta', 'Delta']]),
          N('f', 'Supply frequency', 50, { unit: 'Hz', gt: 0, max: 1000 }),
          I('poles', 'Number of poles', 4, { min: 2, max: 48 }),
          N('r1', 'Stator resistance r1', 0.8, { unit: 'Ω per phase', min: 0, max: 1e5 }),
          N('x1', 'Stator leakage reactance x1', 1.5, { unit: 'Ω per phase', gt: 0, max: 1e5 }),
          N('r2', 'Rotor resistance r2', 0.6, { unit: 'Ω per phase', gt: 0, max: 1e5, help: 'Referred to the stator' }),
          N('x2', 'Rotor leakage reactance x2', 1.5, { unit: 'Ω per phase', gt: 0, max: 1e5, help: 'Referred to the stator' }),
          N('sfl', 'Full-load slip', 4, { unit: '%', min: 0.5, max: 10 }),
          N('tap', 'Autotransformer tap', 0.65, { min: 0.4, max: 0.9, help: 'Fraction of the line voltage applied to the motor' }),
        ],
        compute: motorOutput,
        formula: 'ωs = 4πf/P rad/s; Vph = VL/√3 (star) or VL (delta)\nT = 3·Vph²·(r2/s) / (ωs·[(r1 + r2/s)² + (x1 + x2)²]); I = Vph / √((r1 + r2/s)² + (x1 + x2)²); output power = T·ωs·(1 − s)\nsm = r2/√(r1² + (x1 + x2)²); Tmax = 3·Vph² / (2·ωs·[r1 + √(r1² + (x1 + x2)²)])\nStar–delta start (delta motor): line current and torque ÷ 3; autotransformer with tap k: × k²\nRext = √(r1² + (x1 + x2)²) − r2 makes Tst = Tmax (slip-ring motor)',
        note: 'Approximate equivalent circuit with the magnetising branch, core loss, friction and windage neglected; r2 and x2 are referred to the stator. Educational estimate: real motors differ, so use the maker’s data to select a starter.',
      },
      {
        id: 'per-unit-fault-level', name: 'Per-unit system and fault calculations', type: 'calc', group: 'Power systems',
        desc: 'Per-unit base conversion, fault MVA and current at a bus, and symmetrical or unsymmetrical fault currents from sequence impedances.',
        keywords: ['per unit system', 'per unit calculator', 'fault level calculation', 'short circuit mva', 'short circuit current', 'symmetrical components fault', 'line to ground fault', 'base change', 'percentage reactance', 'power system analysis', 'gate ee'],
        inputs: [
          S('mode', 'Calculate', [['rebase', 'Per-unit base conversion'], ['bus', 'Fault level at a bus'], ['seq', 'Unsymmetrical fault from sequence impedances']], 'bus'),
          N('xOld', 'Base conversion: reactance on its own rating', 8, { unit: '%', min: 0, max: 1e4 }),
          N('sOld', 'Base conversion: its rating', 10, { unit: 'MVA', gt: 0, max: 1e6 }),
          N('vOld', 'Base conversion: its voltage', 11, { unit: 'kV', gt: 0, max: 1e4 }),
          N('sNew', 'Base conversion: new MVA base', 100, { unit: 'MVA', gt: 0, max: 1e6 }),
          N('vNew', 'Base conversion: new voltage base', 11, { unit: 'kV', gt: 0, max: 1e4 }),
          N('sBase', 'Fault and sequence: MVA base', 100, { unit: 'MVA', gt: 0, max: 1e6 }),
          N('vBus', 'Fault and sequence: voltage at the fault bus', 11, { unit: 'kV', gt: 0, max: 1e4 }),
          TA('parallel', 'Fault level: sources in parallel', 'G1, 50, 15\nG2, 50, 15', { required: false, rows: 3, maxLength: 3000, help: 'One per line: name, MVA, %X' }),
          TA('series', 'Fault level: elements in series with them', 'Transformer, 100, 10\nLine, 100, 5', { required: false, rows: 3, maxLength: 3000, help: 'One per line: name, MVA, %X. Leave blank for a fault at the source bus' }),
          N('z1', 'Sequence: positive-sequence reactance Z1', 0.3, { unit: 'pu', gt: 0, max: 1e6 }),
          N('z2', 'Sequence: negative-sequence reactance Z2', 0.3, { unit: 'pu', gt: 0, max: 1e6 }),
          N('z0', 'Sequence: zero-sequence reactance Z0', 0.1, { unit: 'pu', min: 0, max: 1e6 }),
          N('zf', 'Sequence: fault impedance Zf', 0, { unit: 'pu', min: 0, max: 1e6 }),
          S('faultType', 'Sequence: type of fault', FAULT_TYPES, 'slg'),
        ],
        compute: (v) => PER_UNIT[v.mode](v),
        formula: 'Base change: Xnew = Xold·(Snew/Sold)·(Vold/Vnew)²; Z(Ω) = (X%/100)·V²/S; base current = S/(√3·V)\nCommon base: Xpu = (X%/100)·(Sbase/Srating); sources in parallel: 1/X = Σ 1/X; Xtotal = Xsources + Σ Xseries\nFault MVA = Sbase/Xtotal; If = MVA/(√3·V) = Ibase/Xtotal\nSequence networks, prefault 1 pu: LLL Ia1 = 1/(Z1 + Zf); LG Ia1 = 1/(Z1 + Z2 + Z0 + 3Zf), If = 3·Ia1; LL Ia1 = 1/(Z1 + Z2 + Zf), |Ib| = √3·Ia1\nLLG, Z0′ = Z0 + 3Zf: Ia1 = 1/(Z1 + Z2·Z0′/(Z2 + Z0′)), Ia0 = −Ia1·Z2/(Z2 + Z0′), If = 3·Ia0',
        note: 'Reactance-only network at prefault voltage 1 pu with no load current: Z1, Z2, Z0 and Zf are pure reactances in per unit on the MVA base above. Educational estimate: protection settings need the full network study.',
      },
];
