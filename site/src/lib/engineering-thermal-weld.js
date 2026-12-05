// Welding estimates: weld cross-section, weld metal and electrode weight, arc heat input and IIW carbon equivalent. Pure: no DOM.

import { fail } from '../core/kit.js';

/** Thermal efficiency k of the arc for each process (EN 1011-1). */
export const PROCESSES = {
  mma: { name: 'Manual metal arc (MMA)', k: 0.8 },
  mig: { name: 'MIG/MAG', k: 0.8 },
  tig: { name: 'TIG', k: 0.6 },
  sub: { name: 'Submerged arc (SAW)', k: 1 },
};

/** Cross-section (mm²) of one weld: an equal-leg fillet, a single-V butt (root gap, no root face) or a square butt, plus `rein` % for the reinforcement. */
export function weldArea({ joint, leg, t, ang, gap, rein }) {
  const bare = joint === 'fillet' ? (leg * leg) / 2 : joint === 'vee' ? t * gap + t * t * Math.tan((ang * Math.PI) / 360) : t * gap;
  if (!(bare > 0)) fail('A square butt weld needs a root gap above 0');
  return bare * (1 + rein / 100);
}

/** Weld metal per metre (kg/m) and in total, the electrode or wire needed at `eff` % deposition efficiency, and the electrode count. */
export function weldMetal({ area, length, rho, eff, ew }) {
  const perMetre = (area * rho) / 1000; // 1 mm² × 1 m = 1 cm³
  const metal = perMetre * length;
  const consumable = metal / (eff / 100);
  return { perMetre, metal, consumable, count: (consumable * 1000) / ew };
}

/** Heat input (kJ/mm) from the arc efficiency k, voltage (V), current (A) and travel speed (mm/min). */
export const heatInput = (k, volts, amps, speed) => (k * volts * amps * 60) / (speed * 1000);

/** Carbon equivalent by the IIW formula (weight %). */
export const carbonEquivalent = ({ c, mn, cr, mo, vn, ni, cu }) => c + mn / 6 + (cr + mo + vn) / 5 + (ni + cu) / 15;

/** Indicative weldability advice for a carbon equivalent. */
export const weldability = (ce) => (ce < 0.4 ? 'below 0.40: usually no special preheat' : ce <= 0.45 ? '0.40 to 0.45: check the plate thickness and control the hydrogen' : 'above 0.45: preheat is usually needed');
