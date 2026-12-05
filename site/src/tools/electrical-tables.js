// Electrical reference tables: resistor E-series and wire gauges.

import { round } from '../core/kit.js';
import { E_SERIES, E_TOLERANCE } from '../lib/electrical-si.js';

const fixed = (x, dp) => x.toFixed(dp);
export const awgDiameter = (n) => 0.127 * 92 ** ((36 - n) / 39);
const awgName = (n) => (n < 0 ? '0'.repeat(1 - n) : String(n));

export default [
  {
    id: 'resistor-e-series', name: 'Resistor E-series values', type: 'table', group: 'Components and PCB design',
    desc: 'IEC 60063 preferred number series E6, E12, E24, E48 and E96 for resistors and capacitors, with tolerances.',
    keywords: ['e series', 'e12', 'e24', 'e96', 'preferred values', 'standard resistor values', 'iec 60063'],
    head: ['Series', 'Tolerance', 'Values per decade', 'Values'],
    rows: () => Object.entries(E_SERIES).map(([s, v]) => [s, E_TOLERANCE[s], v.length, v.map((x) => fixed(x, s === 'E48' || s === 'E96' ? 2 : 1)).join(', ')]),
    note: 'Multiply by any power of ten: 4.7 â†’ 4.7 Î©, 47 Î©, 470 Î©, 4.7 kÎ© â€¦',
  },

  {
    id: 'awg-table', name: 'AWG wire gauge table', type: 'table', group: 'Wiring and installation',
    desc: 'American Wire Gauge 0000 to 40 with diameter in mm and inches, cross-section and copper resistance.',
    keywords: ['awg', 'wire gauge', 'awg to mm', 'awg chart', 'wire size', 'swg', 'mm2', 'american wire gauge'],
    head: ['AWG', 'Diameter (mm)', 'Diameter (in)', 'Area (mmÂ²)', 'Copper resistance (Î©/km at 20 Â°C)'],
    rows: () => Array.from({ length: 44 }, (_, i) => {
      const n = i - 3;
      const d = awgDiameter(n);
      const a = (Math.PI / 4) * d * d;
      return [awgName(n), round(d, 4), round(d / 25.4, 5), round(a, 4), round(17.24 / a, 4)];
    }),
    note: 'd = 0.127 mm Ã— 92^((36 âˆ’ n)/39). Resistance uses annealed copper, 1.724 Ã— 10â»â¸ Î©Â·m.',
  },
];
