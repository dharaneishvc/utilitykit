// Radiography exposure arithmetic: mAs and heat units, the 15% rule, the inverse square law, magnification and unsharpness, and grid conversion. Pure helpers, no DOM access.
import { fail, round } from '../core/kit.js';
import { fmt } from '../core/format.js';

export const XRAY_MODES = [
  ['mas', 'mAs and heat units'],
  ['kvp', '15% rule'],
  ['distance', 'Distance (inverse square)'],
  ['magnification', 'Magnification and unsharpness'],
  ['grid', 'Grid conversion'],
];
export const GENERATORS = [['1', 'Single phase (1.00)'], ['1.35', 'Three-phase, six-pulse (1.35)'], ['1.41', 'Three-phase 12-pulse or high frequency (1.41)']];

// Grid ratio, label and grid conversion factor.
const GRIDS = [['none', 'No grid', 1], ['5:1', '5:1', 2], ['6:1', '6:1', 3], ['8:1', '8:1', 4], ['12:1', '12:1', 5], ['16:1', '16:1', 6]];
export const GRID_OPTIONS = GRIDS.map(([ratio, label]) => [ratio, label]);
export const gridFactor = (ratio) => GRIDS.find(([r]) => r === ratio)[2];

export const heatUnits = (kvp, mas, generator) => kvp * mas * generator;

/** Receptor exposure at `to` kVp relative to `from` kVp at the same mAs: it doubles for every 15% rise. */
export const exposureFactor = (from, to) => 2 ** (Math.log(to / from) / Math.log(1.15));

export const distanceMas = (mas, from, to) => mas * (to / from) ** 2;

/** Source-object distance, magnification factor and geometric unsharpness (same unit as the focal spot) for a set-up in cm. */
export function magnification(sid, oid, focal) {
  if (oid >= sid) fail('The object-image distance must be less than the source-image distance');
  const sod = sid - oid;
  return { sod, mf: sid / sod, ug: (focal * oid) / sod };
}

export function exposureRows(mode, v) {
  switch (mode) {
    case 'kvp': {
      const factor = exposureFactor(v.kvp1, v.kvp2);
      return [
        { label: 'mAs for the same receptor exposure', value: round(v.mas1 / factor, 3), unit: 'mAs', hint: `${fmt(v.mas1)} mAs ÷ exposure factor ${fmt(round(factor, 3))}` },
        { label: 'Exposure factor', value: round(factor, 3), hint: `Receptor exposure at ${fmt(v.kvp2)} kVp against ${fmt(v.kvp1)} kVp at the same mAs: 2^(ln(${fmt(v.kvp2)} ÷ ${fmt(v.kvp1)}) ÷ ln 1.15)` },
        { label: 'Change in kVp', value: round((v.kvp2 / v.kvp1 - 1) * 100, 2), unit: '%', hint: 'A rise of 15% doubles the exposure and a fall of 15% roughly halves it' },
      ];
    }
    case 'distance': {
      const gain = (v.d2 / v.d1) ** 2;
      return [
        { label: 'mAs at the new distance', value: round(distanceMas(v.mas1, v.d1, v.d2), 3), unit: 'mAs', hint: `${fmt(v.mas1)} mAs × (${fmt(v.d2)} ÷ ${fmt(v.d1)})² = ${fmt(v.mas1)} × ${fmt(round(gain, 4))}` },
        { label: 'Relative intensity at the new distance', value: round(100 / gain, 2), unit: '% of that at the first distance', hint: `(${fmt(v.d1)} ÷ ${fmt(v.d2)})² at the same mAs` },
      ];
    }
    case 'magnification': {
      const m = magnification(v.sid, v.oid, v.focal);
      return [
        { label: 'Magnification factor', value: round(m.mf, 4), hint: `SID ÷ SOD = ${fmt(v.sid)} ÷ ${fmt(m.sod)}` },
        { label: 'Image size', value: round(v.size * m.mf, 3), unit: 'cm', hint: `Object size ${fmt(v.size)} cm × magnification factor` },
        { label: 'Geometric unsharpness', value: round(m.ug, 3), unit: 'mm', hint: `Focal spot × OID ÷ SOD = ${fmt(v.focal)} × ${fmt(v.oid)} ÷ ${fmt(m.sod)}` },
        { label: 'Source-object distance (SOD)', value: round(m.sod, 3), unit: 'cm', hint: 'SID − OID' },
      ];
    }
    case 'grid': {
      const factor = gridFactor(v.ratio);
      return [
        { label: 'mAs with the grid', value: round(v.mas1 * factor, 3), unit: 'mAs', hint: `${fmt(v.mas1)} mAs without a grid × ${factor}` },
        { label: 'Grid conversion factor', value: factor, hint: v.ratio === 'none' ? 'No grid: no change' : `${v.ratio} grid` },
        { label: 'mAs without the grid', value: round(v.mas1 / factor, 3), unit: 'mAs', hint: `If ${fmt(v.mas1)} mAs is the technique with the grid: ÷ ${factor}` },
      ];
    }
    default: {
      const mas = v.ma * v.time;
      const generator = Number(v.gen);
      const hu = heatUnits(v.kvp1, mas, generator);
      return [
        { label: 'mAs', value: round(mas, 3), unit: 'mAs', hint: `${fmt(v.ma)} mA × ${fmt(v.time)} s` },
        { label: 'Heat units', value: round(hu, 2), unit: 'HU', hint: `${fmt(v.kvp1)} kVp × ${fmt(round(mas, 3))} mAs × generator factor ${fmt(generator)}` },
        { label: 'Tube energy', value: round(hu * 0.707, 1), unit: 'J', hint: '1 heat unit = 0.707 joule' },
      ];
    }
  }
}
