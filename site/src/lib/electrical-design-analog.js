// Analog and power-electronics design formulas: linear regulators, transistor switches and DC–DC converters. Pure.

import { fail } from '../core/kit.js';
import { prevE, nextE } from './electrical-si.js';

const sg = (x, d = 4) => Number(x.toPrecision(d));

// ---------- LM317 and linear-regulator thermal design ----------

/** LM317 output: Vout = Vref·(1 + R2/R1) + Iadj·R2 (Iadj in A). */
export const lm317Vout = (vref, r1, r2, iadj) => vref * (1 + r2 / r1) + iadj * r2;

/** R2 for a target output: (Vout − Vref) / (Vref/R1 + Iadj). */
export const lm317R2 = (vref, r1, vout, iadj) => (vout - vref) / (vref / r1 + iadj);

/** Dissipation, headroom and the heat-sink limit θsa ≤ (Tjmax − Tamb)/P − θjc − θcs. */
export function regulatorThermal({ vin, vout, iload, dropout, rjc, rcs, rja, tamb, tjmax }) {
  if (vin <= vout) fail(`The input (${sg(vin)} V) must be above the output (${sg(vout)} V): a linear regulator can only step down`);
  if (tamb >= tjmax) fail('The ambient temperature must be below the maximum junction temperature');
  const p = (vin - vout) * iload;
  return {
    p, efficiency: (vout / vin) * 100, minVin: vout + dropout, headroom: vin >= vout + dropout,
    tjFree: tamb + p * rja, rsa: (tjmax - tamb) / p - rjc - rcs,
  };
}

// ---------- Transistor switch ----------

/** BJT driven hard into saturation: Ib = Ic/β(forced), RB = (Vdrive − Vbe)/Ib, rounded down to an E24 value. */
export function bjtSwitch({ vdrive, vbe, ic, beta, pinmax }) {
  if (vdrive <= vbe) fail('The drive voltage must be above Vbe, otherwise no base current flows');
  const ib = ic / beta;
  const rb = (vdrive - vbe) / ib;
  const rbStd = prevE(rb);
  const ibReal = (vdrive - vbe) / rbStd;
  return { ib, rb, rbStd, ibReal, betaReal: ic / ibReal, pinOk: ibReal <= pinmax };
}

/** Logic-level N-MOSFET: enhanced fully when Vgs ≥ 2·Vth; the gate resistor keeps the pin's charging current within its limit. */
export function mosfetSwitch({ vdrive, vth, rds, ic, pinmax }) {
  const rgMin = vdrive / pinmax;
  return { margin: vdrive - vth, full: vdrive >= 2 * vth, drop: ic * rds, loss: ic * ic * rds, rgMin, rgStd: nextE(rgMin) };
}

// ---------- DC–DC converters in continuous conduction (ideal) ----------

/** Duty cycle, inductor, output capacitor, stresses and CCM boundary for a buck, boost or inverting buck–boost. */
export function dcdc({ topology, vin, vout, iout, fsw, ripple, dv, eff }) {
  if (topology === 'buck' && vout >= vin) fail('A buck converter steps down: Vout must be below Vin');
  if (topology === 'boost' && vout <= vin) fail('A boost converter steps up: Vout must be above Vin');
  const buck = topology === 'buck';
  const d = { buck: vout / vin, boost: 1 - vin / vout, buckboost: vout / (vin + vout) }[topology];
  const off = { buck: (vin - vout) / vin, boost: vin / vout, buckboost: vin / (vin + vout) }[topology];
  const il = buck ? iout : iout / off;
  const dil = ripple * il;
  const l = buck ? (vout * off) / (fsw * dil) : (vin * d) / (fsw * dil);
  return {
    d, il, dil, l,
    ilPeak: il + dil / 2,
    ilMin: il - dil / 2,
    c: buck ? dil / (8 * fsw * dv) : (iout * d) / (fsw * dv),
    iin: (vout * iout) / (eff * vin),
    stress: { buck: vin, boost: vout, buckboost: vin + vout }[topology],
    lCrit: (l * ripple) / 2,
    minLoad: (iout * ripple) / 2,
  };
}
