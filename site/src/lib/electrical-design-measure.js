// Instrumentation arithmetic: meter range extension and loading, and process-signal scaling (4–20 mA, 1–5 V, 0–10 V, 3–15 psi). Pure.

import { fail } from '../core/kit.js';

// ---------- Ammeter shunts and voltmeter multipliers (currents in A, resistances in Ω) ----------

/** Shunt that turns a movement (G, Ig) into an ammeter reading up to `i`. */
export function ammeterFromMovement({ g, ig, i }) {
  if (i <= ig) fail(`The new full-scale current must be above the movement's own ${ig * 1000} mA`);
  const shunt = (ig * g) / (i - ig);
  return { shunt, rTotal: (g * shunt) / (g + shunt), multiplier: i / ig, burden: ig * g, shuntCurrent: i - ig, shuntPower: (i - ig) ** 2 * shunt };
}

/** Series multiplier that turns a movement (G, Ig) into a voltmeter reading up to `v`. */
export function voltmeterFromMovement({ g, ig, v }) {
  if (v <= ig * g) fail(`The new full-scale voltage must be above the movement's own ${(ig * g).toPrecision(4)} V (Ig × G)`);
  const series = v / ig - g;
  return { series, rTotal: v / ig, multiplier: v / (ig * g), sensitivity: 1 / ig, seriesPower: ig * ig * series };
}

/** Shunt across an existing ammeter of resistance rm and full scale ifs to reach `i`: Rsh = Rm/(m − 1). */
export function extendAmmeter({ rm, ifs, i }) {
  if (i <= ifs) fail('The new full scale must be larger than the existing full scale');
  const m = i / ifs;
  const shunt = rm / (m - 1);
  return { shunt, rTotal: rm / m, multiplier: m, burden: ifs * rm, shuntCurrent: i - ifs, shuntPower: (i - ifs) ** 2 * shunt };
}

/** Series resistor for an existing voltmeter of resistance rv and full scale vfs to reach `v`: Rs = Rv(m − 1). */
export function extendVoltmeter({ rv, vfs, v }) {
  if (v <= vfs) fail('The new full scale must be larger than the existing full scale');
  const m = v / vfs;
  return { series: rv * (m - 1), rTotal: rv * m, multiplier: m, sensitivity: rv / vfs, seriesPower: (vfs / rv) ** 2 * rv * (m - 1) };
}

/** A voltmeter of resistance rv across a source resistance rs: indicated = true × Rv/(Rv + Rs). */
export function voltmeterLoading({ rv, rs, vTrue }) {
  const fraction = rv / (rv + rs);
  return { fraction, indicated: vTrue * fraction, errorPct: -(rs / (rv + rs)) * 100, rvForOnePercent: 99 * rs };
}

// ---------- Signal scaling ----------

/** Live-zero and full-scale values of each signal type. */
export const SIGNAL_TYPES = {
  '4-20mA': { lo: 4, hi: 20, unit: 'mA', current: true },
  '0-20mA': { lo: 0, hi: 20, unit: 'mA', current: true },
  '1-5V': { lo: 1, hi: 5, unit: 'V', current: false },
  '0-10V': { lo: 0, hi: 10, unit: 'V', current: false },
  '3-15psi': { lo: 3, hi: 15, unit: 'psi', current: false },
};

/** NAMUR NE43 status of a 4–20 mA signal. */
export function namurStatus(ma) {
  if (ma <= 3.6 || ma >= 21) return 'Failure signal (NE43: 3.6 mA or below, 21 mA or above)';
  if (ma < 3.8 || ma > 20.5) return 'Out of range (NE43 measuring range is 3.8 to 20.5 mA)';
  return 'Normal (inside the NE43 range of 3.8 to 20.5 mA)';
}

/**
 * Process value ↔ signal. With the square-root law the process value is a flow and the signal is linear in the
 * differential pressure: DP% = flow%²/100, flow% = 10·√DP%.
 */
export function scaleSignal({ toSignal, lrv, urv, pv, signal, type, root }) {
  if (urv === lrv) fail('The upper range value must differ from the lower range value');
  const { lo, hi } = SIGNAL_TYPES[type];
  const span = urv - lrv;
  let dpPct;
  let flowPct;
  if (toSignal) {
    flowPct = ((pv - lrv) / span) * 100;
    if (root && flowPct < 0) fail('With the square-root law the flow cannot be below the lower range value');
    dpPct = root ? flowPct ** 2 / 100 : flowPct;
  } else {
    dpPct = ((signal - lo) / (hi - lo)) * 100;
    if (root && dpPct < 0) fail('With the square-root law the signal cannot be below its lower value (negative differential pressure)');
    flowPct = root ? 10 * Math.sqrt(dpPct) : dpPct;
  }
  return {
    dpPct, flowPct,
    signal: toSignal ? lo + (dpPct / 100) * (hi - lo) : signal,
    pv: toSignal ? pv : lrv + (flowPct / 100) * span,
  };
}

/** ADC code for a voltage, clipped to the converter's range. */
export function adcCount(volts, bits, vref) {
  const max = 2 ** bits - 1;
  const raw = (volts / vref) * max;
  return { count: Math.max(0, Math.min(max, Math.round(raw))), max, clipped: raw > max || raw < 0 };
}
