import { fail } from '../core/kit.js';

const num = (id, label, value, options = {}) => ({ id, label, type: 'number', value, ...options });

export function capacitorState(capacitance, voltage) {
  if (!(capacitance > 0) || voltage < 0) fail('Capacitance must be positive and voltage cannot be negative');
  const c = capacitance * 1e-6;
  return { charge: c * voltage, energy: 0.5 * c * voltage * voltage };
}

export function inductorEnergy(inductance, current) {
  if (!(inductance > 0) || current < 0) fail('Inductance must be positive and current cannot be negative');
  return 0.5 * inductance * 1e-3 * current * current;
}

export const electricalV2Tools = [
  {
    id: 'capacitor-charge-energy', name: 'Capacitor charge and energy', type: 'calc', group: 'Capacitors and inductors',
    desc: 'Calculate stored charge and electrostatic energy for a capacitor at a given voltage.',
    keywords: ['capacitor charge', 'capacitor energy', 'Q=CV', 'electrostatic energy', 'stored charge', 'stored energy', 'ece', 'class 12', 'ncert'],
    inputs: [
      num('c', 'Capacitance', 100, { unit: 'µF', gt: 0, max: 1e9 }),
      num('v', 'Voltage', 12, { unit: 'V', min: 0, max: 1e9 }),
    ],
    compute({ c, v }) {
      const { charge, energy } = capacitorState(c, v);
      return [
        { label: 'Stored charge', value: charge, unit: 'C' },
        { label: 'Stored charge', value: charge * 1000, unit: 'mC' },
        { label: 'Stored energy', value: energy, unit: 'J' },
        { label: 'Stored energy', value: energy * 1000, unit: 'mJ' },
      ];
    },
    formula: 'Q = CV; U = ½CV² (capacitance is converted from µF to F)',
  },
  {
    id: 'inductor-stored-energy', name: 'Inductor stored energy', type: 'calc', group: 'Capacitors and inductors',
    desc: 'Calculate magnetic energy stored in an inductor carrying a steady current.',
    keywords: ['inductor energy', 'magnetic energy', 'stored energy', '½LI²', 'inductance', 'coil', 'ece', 'class 12', 'ncert'],
    inputs: [
      num('l', 'Inductance', 10, { unit: 'mH', gt: 0, max: 1e9 }),
      num('i', 'Current', 2, { unit: 'A', min: 0, max: 1e9 }),
    ],
    compute({ l, i }) {
      const energy = inductorEnergy(l, i);
      return [{ label: 'Stored magnetic energy', value: energy, unit: 'J' }];
    },
    formula: 'U = ½LI² (inductance is converted from mH to H)',
  },
];
