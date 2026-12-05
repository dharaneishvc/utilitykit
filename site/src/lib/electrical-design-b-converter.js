// Ideal DC–DC converters (buck, boost, inverting buck–boost) in continuous conduction. Pure.

import { fail } from '../core/kit.js';

export const TOPOLOGIES = [['buck', 'Buck (step-down)'], ['boost', 'Boost (step-up)'], ['buckboost', 'Buck–boost (inverting)']];

/**
 * First-pass design. vin and vout (magnitude) in V, iout in A, fsw in Hz, dv (peak-to-peak output ripple) in V;
 * ripple = ΔIL / IL and eff are fractions. Efficiency only scales the input current.
 */
export function designConverter({ topology, vin, vout, iout, fsw, ripple, dv, eff }) {
  if (topology === 'buck' && vout >= vin) fail('A buck converter steps down: Vout must be below Vin');
  if (topology === 'boost' && vout <= vin) fail('A boost converter steps up: Vout must be above Vin');
  const buck = topology === 'buck';
  const d = { buck: vout / vin, boost: 1 - vin / vout, buckboost: vout / (vin + vout) }[topology];
  const il = buck ? iout : iout / (1 - d);
  const dil = ripple * il;
  const l = buck ? (vout * (1 - d)) / (fsw * dil) : (vin * d) / (fsw * dil);
  const pout = vout * iout;
  return {
    d, il, dil, l,
    ilPeak: il + dil / 2,
    ilValley: il - dil / 2,
    ccm: il - dil / 2 > 0,
    c: buck ? dil / (8 * fsw * dv) : (iout * d) / (fsw * dv),
    pin: pout / eff,
    iin: pout / (eff * vin),
    stress: { buck: vin, boost: vout, buckboost: vin + vout }[topology],
    lCrit: (l * ripple) / 2,
    minLoad: (iout * ripple) / 2,
  };
}
