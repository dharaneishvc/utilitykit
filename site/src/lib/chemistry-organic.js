// Homologous series of straight-chain organic compounds (NCERT Class 10 ch 4). Pure: no DOM.

import { sub, WHOLE_MASS } from './chemistry-ions.js';

const STEMS = ['meth', 'eth', 'prop', 'but', 'pent', 'hex', 'hept', 'oct', 'non', 'dec', 'undec', 'dodec', 'tridec', 'tetradec', 'pentadec', 'hexadec', 'heptadec', 'octadec', 'nonadec', 'icos'];
export const MAX_CARBONS = STEMS.length;
const stem = (n) => STEMS[n - 1];

// Structural isomers of the alkane CₙH₂ₙ₊₂ for n = 1 to 20 (OEIS A000602).
export const ALKANE_ISOMERS = [1, 1, 1, 2, 3, 5, 9, 18, 35, 75, 159, 355, 802, 1858, 4347, 10359, 24894, 60523, 148284, 366319];

// A run of k CH₂ groups, written out up to four and then as (CH₂)ₖ.
const chain = (k) => (k <= 0 ? '' : k <= 4 ? 'CH2'.repeat(k) : `(CH2)${k}`);

/**
 * `min` is the fewest carbons; `atoms(n)` the formula; `condensed(n)` the straight chain with the functional group at carbon 1
 * (carbon 2 for ketones); `full(n)` the IUPAC name when a position number is needed; `state` is [last gas, last liquid] near 25 °C.
 */
export const SERIES = [
  { id: 'alkane', label: 'Alkane', min: 1, general: 'CₙH₂ₙ₊₂', atoms: (n) => ({ C: n, H: 2 * n + 2 }), name: (n) => `${stem(n)}ane`, condensed: (n) => (n === 1 ? 'CH4' : `CH3${chain(n - 2)}CH3`), state: [4, 17] },
  { id: 'alkene', label: 'Alkene', min: 2, general: 'CₙH₂ₙ', atoms: (n) => ({ C: n, H: 2 * n }), name: (n) => `${stem(n)}ene`, condensed: (n) => (n === 2 ? 'CH2=CH2' : `CH2=CH${chain(n - 3)}CH3`), full: (n) => n >= 4 && `${stem(n)}-1-ene`, state: [4, 17] },
  { id: 'alkyne', label: 'Alkyne', min: 2, general: 'CₙH₂ₙ₋₂', atoms: (n) => ({ C: n, H: 2 * n - 2 }), name: (n) => `${stem(n)}yne`, condensed: (n) => (n === 2 ? 'CH≡CH' : `CH≡C${chain(n - 3)}CH3`), full: (n) => n >= 4 && `${stem(n)}-1-yne`, state: [4, 17] },
  { id: 'alcohol', label: 'Alcohol', min: 1, general: 'CₙH₂ₙ₊₁OH', atoms: (n) => ({ C: n, H: 2 * n + 2, O: 1 }), name: (n) => `${stem(n)}anol`, condensed: (n) => (n === 1 ? 'CH3OH' : `CH3${chain(n - 2)}CH2OH`), full: (n) => n >= 3 && `${stem(n)}an-1-ol`, state: [0, 11] },
  { id: 'aldehyde', label: 'Aldehyde', min: 1, general: 'CₙH₂ₙO', atoms: (n) => ({ C: n, H: 2 * n, O: 1 }), name: (n) => `${stem(n)}anal`, condensed: (n) => (n === 1 ? 'HCHO' : `CH3${chain(n - 2)}CHO`), state: [1, 11] },
  { id: 'ketone', label: 'Ketone', min: 3, general: 'CₙH₂ₙO', atoms: (n) => ({ C: n, H: 2 * n, O: 1 }), name: (n) => `${stem(n)}anone`, condensed: (n) => `CH3CO${chain(n - 3)}CH3`, full: (n) => n >= 5 && `${stem(n)}an-2-one`, state: [0, 11] },
  { id: 'acid', label: 'Carboxylic acid', min: 1, general: 'CₙH₂ₙO₂', atoms: (n) => ({ C: n, H: 2 * n, O: 2 }), name: (n) => `${stem(n)}anoic acid`, condensed: (n) => (n === 1 ? 'HCOOH' : `CH3${chain(n - 2)}COOH`), state: [0, 9] },
  { id: 'chloroalkane', label: 'Chloroalkane', min: 1, general: 'CₙH₂ₙ₊₁Cl', atoms: (n) => ({ C: n, H: 2 * n + 1, Cl: 1 }), name: (n) => `${n > 2 ? '1-' : ''}chloro${stem(n)}ane`, condensed: (n) => (n === 1 ? 'CH3Cl' : `CH3${chain(n - 2)}CH2Cl`), state: [2, 17] },
  { id: 'alkyl', label: 'Alkyl group', min: 1, general: 'CₙH₂ₙ₊₁', atoms: (n) => ({ C: n, H: 2 * n + 1 }), name: (n) => `${stem(n)}yl`, condensed: (n) => (n === 1 ? 'CH3–' : `CH3${chain(n - 2)}CH2–`) },
];
export const SERIES_BY_ID = Object.fromEntries(SERIES.map((s) => [s.id, s]));

/** Hill-order formula text from an atom-count object: C, H, then the rest alphabetically. */
const hill = (atoms) => ['C', 'H', ...Object.keys(atoms).filter((e) => e !== 'C' && e !== 'H').sort()].map((e) => e + (atoms[e] > 1 ? sub(atoms[e]) : '')).join('');

/** State near room temperature from the usual textbook boundaries; approximate close to a boundary. */
function physicalState(series, n) {
  if (!series.state) return 'Not a stable compound: a group that is part of a molecule';
  if (series.id === 'aldehyde' && n === 2) return 'Volatile liquid (boils at about 20 °C)';
  const [gas, liquid] = series.state;
  return n <= gas ? 'Gas' : n <= liquid ? 'Liquid' : 'Waxy solid';
}

/** One member of a series: names, formulas, mass and state. The caller checks `n >= series.min`. */
export function member(series, n) {
  const atoms = series.atoms(n);
  return {
    name: series.name(n),
    full: series.full?.(n) || '',
    formula: hill(atoms),
    condensed: series.condensed(n).replace(/\d+/g, sub),
    mass: Object.entries(atoms).reduce((a, [el, k]) => a + k * WHOLE_MASS[el], 0),
    state: physicalState(series, n),
  };
}
