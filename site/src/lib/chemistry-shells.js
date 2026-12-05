// Shell distribution, valency and ion formation for Z = 1–36 (NCERT Class 9 ch 4, Class 10 periodic classification). Pure: no DOM.

import { ELEMENTS, position } from './chemistry-elements.js';
import { electronConfig } from './chemistry-structure.js';
import { sub, sup, chargeText } from './chemistry-ions.js';

export const SHELL_NAMES = ['K', 'L', 'M', 'N', 'O'];

/**
 * Electrons in the K, L, M, N shells from the subshell filling order.
 * For Z ≤ 20 this is the Bohr–Bury table of NCERT (K = 2, 8, 8, 1; Ca = 2, 8, 8, 2); Z = 21–36 are beyond Class 9.
 */
export function shellCounts(z) {
  const shells = [];
  for (const s of electronConfig(z)) shells[s.n - 1] = (shells[s.n - 1] ?? 0) + s.e;
  return shells;
}

/** Shells after losing (outermost first) or gaining (outer shell up to 8, duplet for K) electrons; `charge` is the ion charge. */
export function ionShells(base, charge) {
  const shells = [...base];
  for (let i = shells.length - 1, left = charge; i >= 0 && left > 0; i--) {
    const take = Math.min(shells[i], left);
    shells[i] -= take;
    left -= take;
  }
  for (let left = -charge; left > 0;) {
    const i = shells.length - 1;
    const room = (i === 0 ? 2 : 8) - shells[i];
    if (room > 0) {
      const add = Math.min(left, room);
      shells[i] += add;
      left -= add;
    } else shells.push(0);
  }
  while (shells.length && !shells[shells.length - 1]) shells.pop();
  return shells;
}

const NOBLE = new Set([2, 10, 18, 36]);
const METALLOIDS = new Set([5, 14, 32, 33]);
const NON_METALS = new Set([1, 6, 7, 8, 9, 15, 16, 17, 34, 35]);
export const kindOf = (z) => (NOBLE.has(z) ? 'noble gas' : METALLOIDS.has(z) ? 'metalloid' : NON_METALS.has(z) ? 'non-metal' : 'metal');
export const isTransition = (z) => z >= 21 && z <= 30;

// Common valencies (oxidation states) of the first-row d-block elements, NCERT Class 12 ch 8.
const D_VALENCY = { 21: '3', 22: '2, 3, 4', 23: '2, 3, 4, 5', 24: '2, 3, 6', 25: '2, 3, 4, 6, 7', 26: '2, 3', 27: '2, 3', 28: '2', 29: '1, 2', 30: '2' };

const plural = (n, word) => `${n} ${word}${n > 1 ? 's' : ''}`;

function ionFormed(symbol, kind, valence, z) {
  if (kind === 'noble gas') return 'None: the outer shell is already full';
  if (isTransition(z)) return 'Cations of variable charge (the 4s electrons go first, then 3d)';
  if (symbol === 'C') return 'Does not form ions: shares its 4 outer electrons in covalent bonds';
  if (kind === 'metalloid') return 'Mostly forms covalent bonds, rarely simple ions';
  if (kind === 'metal' || symbol === 'H') return `${symbol}${chargeText(valence)} by losing ${plural(valence, 'electron')}`;
  return `${symbol}${chargeText(valence - 8)} by gaining ${plural(8 - valence, 'electron')}`;
}

function outerShellStatus(shells, z) {
  if (isTransition(z)) return 'Not applicable: a d-block element (the M shell can hold up to 18)';
  if (!shells.length) return 'No electrons left (a bare nucleus)';
  const outer = shells[shells.length - 1];
  if (shells.length === 1) return `${outer} of 2: ${outer === 2 ? 'duplet complete' : 'duplet incomplete'}`;
  if (outer > 8) return `${outer} electrons: more than 8 in the outer shell`;
  return `${outer} of 8: ${outer === 8 ? 'octet complete (stable)' : 'octet incomplete'}`;
}

/** Everything the tool shows for atomic number z, optional mass number a (default: nearest whole atomic mass) and ion charge q. */
export function atomInfo(z, a, q) {
  const el = ELEMENTS[z - 1];
  const mass = a ?? Math.round(el.mass);
  const atom = shellCounts(z);
  const kind = kindOf(z);
  const valence = atom[atom.length - 1];
  const shells = ionShells(atom, q);
  const { group, period } = position(z);
  return {
    symbol: el.symbol, name: el.symbol === 'S' ? 'Sulphur' : el.name, kind, mass, group, period, valence, atom, shells,
    neutrons: mass - z, electrons: z - q,
    valency: isTransition(z) ? `variable (common: ${D_VALENCY[z]})` : kind === 'noble gas' ? 0 : valence <= 4 ? valence : 8 - valence,
    ion: ionFormed(el.symbol, kind, valence, z),
    status: outerShellStatus(shells, z),
    notation: `${sup(mass)}${sub(z)}${el.symbol}${q ? chargeText(q) : ''}`,
  };
}
