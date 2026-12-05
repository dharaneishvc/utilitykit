// Transformer test analysis and induction-motor torque–slip maths for the electrical machines tools. Pure: no DOM access.
import { fail } from '../core/kit.js';

const SQRT3 = Math.sqrt(3);

/** Open-circuit test on one winding: shunt branch of the equivalent circuit, referred to the tested side. */
export function openCircuitTest({ v0, i0, w0 }) {
  if (w0 > v0 * i0) fail('No-load power W0 cannot exceed V0 × I0');
  const iw = w0 / v0;
  const im = Math.sqrt((i0 - iw) * (i0 + iw));
  if (!(im > 0)) fail('W0 equals V0 × I0, so there is no magnetising current from which to find X0');
  return { cosPhi: w0 / (v0 * i0), iw, im, r0: v0 / iw, x0: v0 / im };
}

/** Short-circuit test on one winding: series branch of the equivalent circuit, referred to the tested side. */
export function shortCircuitTest({ vsc, isc, wsc }) {
  if (wsc > vsc * isc) fail('Short-circuit power Wsc cannot exceed Vsc × Isc');
  const re = wsc / isc ** 2;
  const ze = vsc / isc;
  return { re, ze, xe: Math.sqrt(Math.max(0, (ze - re) * (ze + re))) };
}

/** Per-unit voltage regulation by the phasor sum at `x` per-unit load and power factor `pf`. */
export function regulation(er, ex, pf, x, leading) {
  const sin = Math.sqrt(1 - pf * pf) * (leading ? -1 : 1);
  return Math.hypot(1 + x * (er * pf + ex * sin), x * (ex * pf - er * sin)) - 1;
}

/** Efficiency at `x` per-unit load (kVA rating `kva`): output over output plus iron loss and x² × full-load copper loss. */
export function efficiency(x, kva, pf, ironLoss, cuLoss) {
  const out = x * kva * 1000 * pf;
  return out / (out + ironLoss + x * x * cuLoss);
}

/**
 * Everything the OC and SC tests give for one transformer: parameters on both sides, losses,
 * per-unit impedance, regulation and efficiency at the load, and the point of maximum efficiency.
 */
export function analyseTransformer({ kva, v1, v2, ocSide, scSide, v0, i0, w0, vsc, isc, wsc, pf, leading, load }) {
  if (v1 < v2) fail('The HV voltage must not be lower than the LV voltage: swap the two');
  const oc = openCircuitTest({ v0, i0, w0 });
  const sc = shortCircuitTest({ vsc, isc, wsc });
  const hvPerLv = (v1 / v2) ** 2;
  const bothSides = (x, side) => (side === 'hv' ? { hv: x, lv: x / hvPerLv } : { hv: x * hvPerLv, lv: x });
  const rated = { hv: v1, lv: v2 };
  const iRated = (kva * 1000) / rated[scSide];
  const ironLoss = w0 * (rated[ocSide] / v0) ** 2;
  const cuLoss = wsc * (iRated / isc) ** 2;
  const er = (iRated * sc.re) / rated[scSide];
  const ex = (iRated * sc.xe) / rated[scSide];
  const bestLoad = Math.sqrt(ironLoss / cuLoss);
  return {
    oc,
    r0: bothSides(oc.r0, ocSide),
    x0: bothSides(oc.x0, ocSide),
    re: bothSides(sc.re, scSide),
    xe: bothSides(sc.xe, scSide),
    ze: bothSides(sc.ze, scSide),
    iRated,
    ironLoss,
    cuLoss,
    er,
    ex,
    ez: Math.hypot(er, ex),
    regulation: regulation(er, ex, pf, load, leading),
    efficiency: efficiency(load, kva, pf, ironLoss, cuLoss),
    best: { load: bestLoad, kva: bestLoad * kva, efficiency: efficiency(bestLoad, kva, pf, ironLoss, cuLoss) },
  };
}

/**
 * Approximate circuit of a 3-phase induction motor (magnetising branch neglected), per phase.
 * Gives torque (N·m) and phase current (A) at any slip, the slip and value of maximum torque, and the
 * rotor resistance (referred to the stator) that makes the starting torque the maximum.
 */
export function inductionMotor({ vph, f, poles, r1, x1, r2, x2 }) {
  const ws = (4 * Math.PI * f) / poles;
  const x = x1 + x2;
  const zk = Math.hypot(r1, x);
  return {
    ws,
    ns: (120 * f) / poles,
    sm: r2 / zk,
    tmax: (3 * vph ** 2) / (2 * ws * (r1 + zk)),
    rext: Math.max(0, zk - r2),
    torque: (s) => (s > 0 ? (3 * vph ** 2 * (r2 / s)) / (ws * ((r1 + r2 / s) ** 2 + x ** 2)) : 0),
    current: (s) => (s > 0 ? vph / Math.hypot(r1 + r2 / s, x) : 0),
  };
}

/** Line current and torque when started direct-on-line, star–delta (delta motors only) or by autotransformer tap `tap`. */
export function startingDuty(motor, { delta, tap }) {
  const dol = { current: motor.current(1) * (delta ? SQRT3 : 1), torque: motor.torque(1) };
  const scaled = (k) => ({ current: dol.current * k, torque: dol.torque * k });
  return { dol, starDelta: delta ? scaled(1 / 3) : null, auto: scaled(tap * tap) };
}

const GRID = [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2, 0.1, 0.05, 0];

/** Rows of [slip, speed (rpm), torque, line current, mark] from standstill to synchronous speed. */
export function torqueSlipRows(motor, { sfl, delta }) {
  const marked = [[1, 'Starting'], [sfl, 'Full load'], [0, 'Synchronous speed']];
  if (motor.sm < 1) marked.push([motor.sm, 'Maximum torque']);
  const free = GRID.filter((s) => marked.every(([m]) => Math.abs(m - s) >= 0.005)).map((s) => [s, '']);
  return [...marked, ...free]
    .sort((a, b) => b[0] - a[0])
    .map(([s, mark]) => [s, motor.ns * (1 - s), motor.torque(s), motor.current(s) * (delta ? SQRT3 : 1), mark]);
}
