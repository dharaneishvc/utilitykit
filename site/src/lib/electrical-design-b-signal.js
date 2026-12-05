// Process-signal scaling: 4–20 mA, 0–20 mA, 1–5 V, 0–10 V and 3–15 psi, square-root flow, NAMUR NE43 and ADC counts. Pure.

import { fail } from '../core/kit.js';

/** Live-zero (lo) and full-scale (hi) value of each standard signal. */
export const SIGNALS = {
  '4-20mA': { label: '4–20 mA', lo: 4, hi: 20, unit: 'mA' },
  '0-20mA': { label: '0–20 mA', lo: 0, hi: 20, unit: 'mA' },
  '1-5V': { label: '1–5 V', lo: 1, hi: 5, unit: 'V' },
  '0-10V': { label: '0–10 V', lo: 0, hi: 10, unit: 'V' },
  '3-15psi': { label: '3–15 psi', lo: 3, hi: 15, unit: 'psi' },
};

/** Signal value for a fraction of the signal span (0 = live zero, 1 = full scale). */
export const signalAt = (type, fraction) => SIGNALS[type].lo + fraction * (SIGNALS[type].hi - SIGNALS[type].lo);

/**
 * Process value ↔ signal. With the square-root law the process value is a flow and the signal follows the
 * differential pressure: flow% = 10·√(DP%), DP% = flow%²/100.
 */
export function scaleSignal({ toSignal, lrv, urv, pv, signal, type, root }) {
  if (urv === lrv) fail('The upper range value must differ from the lower range value');
  const { lo, hi } = SIGNALS[type];
  let flowPct;
  let dpPct;
  if (toSignal) {
    flowPct = ((pv - lrv) / (urv - lrv)) * 100;
    if (root && flowPct < 0) fail('With the square-root law the process value cannot be below the lower range value');
    dpPct = root ? flowPct ** 2 / 100 : flowPct;
  } else {
    dpPct = ((signal - lo) / (hi - lo)) * 100;
    if (root && dpPct < 0) fail('With the square-root law the signal cannot be below its live zero (negative differential pressure)');
    flowPct = root ? 10 * Math.sqrt(dpPct) : dpPct;
  }
  return {
    flowPct,
    dpPct,
    signal: toSignal ? signalAt(type, dpPct / 100) : signal,
    pv: toSignal ? pv : lrv + (flowPct / 100) * (urv - lrv),
  };
}

/** NAMUR NE43 reading of a 4–20 mA signal: measuring range 3.8–20.5 mA, failure at 3.6 mA or below and 21 mA or above. */
export function namurStatus(ma) {
  if (ma <= 3.6 || ma >= 21) return 'Failure signal (NE43: 3.6 mA or below, 21 mA or above)';
  if (ma < 3.8 || ma > 20.5) return 'Outside the measuring range (NE43 range is 3.8 to 20.5 mA)';
  return 'Normal (inside the NE43 range of 3.8 to 20.5 mA)';
}

/** ADC code for a voltage, clipped to the converter range; `raw` is the unclipped, unrounded code. */
export function adcCount(volts, bits, vref) {
  const full = 2 ** bits - 1;
  const raw = (volts / vref) * full;
  return { count: Math.min(full, Math.max(0, Math.round(raw))), raw, full, clipped: raw > full || raw < 0 };
}
