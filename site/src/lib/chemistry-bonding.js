// Atomic structure and bonding helpers: quantum numbers, DBE, formal charge, VSEPR, MO diatomics, Slater's rules.
// Pure: no DOM.

import { fail } from '../core/kit.js';
import { findElement } from './chemistry-elements.js';
import { electronConfig } from './chemistry-structure.js';

export const SUBSHELL_LETTERS = 'spdfghik';

/** Check a set of quantum numbers. Returns { valid, reason, name }. */
export function checkQuantum(n, l, ml) {
  const name = l < SUBSHELL_LETTERS.length && l >= 0 ? `${n}${SUBSHELL_LETTERS[l]}` : null;
  if (l < 0 || l > n - 1) return { valid: false, reason: `l must be between 0 and n − 1 = ${n - 1}`, name };
  if (Math.abs(ml) > l) return { valid: false, reason: `mₗ must be between −${l} and +${l}`, name };
  return { valid: true, reason: 'All rules satisfied', name };
}

/** Degree of unsaturation (double-bond equivalents) from element counts. */
export function unsaturation(counts) {
  const tetra = ['C', 'Si', 'Ge'];
  const tri = ['N', 'P', 'As'];
  const mono = ['H', 'F', 'Cl', 'Br', 'I'];
  const di = ['O', 'S', 'Se'];
  let c = 0, n = 0, h = 0;
  for (const [el, k] of counts) {
    if (tetra.includes(el)) c += k;
    else if (tri.includes(el)) n += k;
    else if (mono.includes(el)) h += k;
    else if (!di.includes(el)) fail(`${el} is not supported — use C, H, N, O, S, P, Si and halogens`);
  }
  if (!c) fail('The formula needs at least one carbon (or Si) atom');
  return { dbe: c + 1 + n / 2 - h / 2, c, n, h };
}

/** Valence electrons of a main-group element (null for d/f-block). */
export function valenceElectrons(el) {
  if (el.symbol === 'He') return 2;
  if (el.group == null || (el.group >= 3 && el.group <= 12)) return null;
  return el.group <= 2 ? el.group : el.group - 10;
}

// [steric number][lone pairs] → shape; ideal angles of the parent geometry.
const SHAPES = {
  2: ['Linear'],
  3: ['Trigonal planar', 'Bent (V-shaped)'],
  4: ['Tetrahedral', 'Trigonal pyramidal', 'Bent (V-shaped)', 'Linear'],
  5: ['Trigonal bipyramidal', 'See-saw', 'T-shaped', 'Linear'],
  6: ['Octahedral', 'Square pyramidal', 'Square planar', 'T-shaped', 'Linear'],
  7: ['Pentagonal bipyramidal', 'Pentagonal pyramidal', 'Pentagonal planar'],
};
const HYBRID = { 2: 'sp', 3: 'sp²', 4: 'sp³', 5: 'sp³d', 6: 'sp³d²', 7: 'sp³d³' };
const GEOMETRY = { 2: ['Linear', '180°'], 3: ['Trigonal planar', '120°'], 4: ['Tetrahedral', '109.5°'], 5: ['Trigonal bipyramidal', '90°, 120°'], 6: ['Octahedral', '90°'], 7: ['Pentagonal bipyramidal', '72°, 90°'] };

/** VSEPR shape from bonded atoms and lone pairs on the central atom. */
export function vsepr(bp, lp) {
  const sn = bp + lp;
  if (bp < 1) fail('There must be at least one bonded atom');
  if (sn < 2 || sn > 7) fail('Steric number (bonded atoms + lone pairs) must be between 2 and 7');
  const shape = SHAPES[sn][lp];
  if (!shape) fail(`No common shape for ${bp} bonded atom(s) with ${lp} lone pairs`);
  return { sn, shape, hybrid: HYBRID[sn], geometry: GEOMETRY[sn][0], angle: GEOMETRY[sn][1] };
}

// ---------- Molecular orbital theory (homonuclear / heteronuclear diatomics up to Ne) ----------

const MO_LOW = [['σ1s', 2, 1], ['σ*1s', 2, -1], ['σ2s', 2, 1], ['σ*2s', 2, -1], ['π2p', 4, 1], ['σ2p', 2, 1], ['π*2p', 4, -1], ['σ*2p', 2, -1]];
const MO_HIGH = [['σ1s', 2, 1], ['σ*1s', 2, -1], ['σ2s', 2, 1], ['σ*2s', 2, -1], ['σ2p', 2, 1], ['π2p', 4, 1], ['π*2p', 4, -1], ['σ*2p', 2, -1]];
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';

/** Parse a diatomic species like O2, O2^2-, O2-, N2+, CO, NO+, CN-. */
export function parseDiatomic(text) {
  const s = String(text ?? '').trim()
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (c) => SUP.indexOf(c)).replace(/⁺/g, '+').replace(/[⁻−–]/g, '-');
  const m = /^([A-Z][a-z]?)(?:2|([A-Z][a-z]?))\s*\^?\s*[({]?(\d*)([+-]?)[)}]?$/.exec(s);
  if (!m || (m[3] && !m[4])) fail('Enter a diatomic species such as O2, N2+, O2^2-, CO, NO or CN-');
  const a = findElement(m[1]);
  const b = findElement(m[2] || m[1]);
  if (!a || !b) fail('Unknown element symbol');
  if (a.z > 10 || b.z > 10) fail('MO diagram here covers elements H to Ne only');
  const charge = m[4] ? (m[4] === '+' ? 1 : -1) * (+m[3] || 1) : 0;
  const electrons = a.z + b.z - charge;
  if (electrons < 1) fail('Species has no electrons');
  if (electrons > 20) fail('Too many electrons for the second-period MO diagram (max 20)');
  return { a, b, charge, electrons };
}

/** Fill MOs (π2p below σ2p for ≤ 14 electrons, as for B₂, C₂, N₂). */
export function moConfig(electrons) {
  const order = electrons <= 14 ? MO_LOW : MO_HIGH;
  let left = electrons;
  let nb = 0, na = 0, unpaired = 0;
  const filled = [];
  for (const [name, cap, kind] of order) {
    if (left <= 0) break;
    const e = Math.min(cap, left);
    left -= e;
    if (kind > 0) nb += e; else na += e;
    unpaired += cap === 4 ? (e <= 2 ? e : 4 - e) : e % 2;
    filled.push({ name, e });
  }
  const config = filled.map((f) => `(${f.name})${String(f.e).replace(/\d/g, (d) => SUP[d])}`).join(' ');
  return { nb, na, bondOrder: (nb - na) / 2, unpaired, config };
}

// ---------- Slater's rules ----------

const slaterGroup = (o) => (o.l <= 1 ? `${o.n}sp` : `${o.n}${'spdf'[o.l]}`);
const GROUP_ORDER = ['1sp', '2sp', '3sp', '3d', '4sp', '4d', '4f', '5sp', '5d', '5f', '6sp', '6d', '6f', '7sp'];

/** Effective nuclear charge for an electron in subshell `which` (e.g. '3d'); default the outermost s/p electron. */
export function slater(z, which) {
  const subs = electronConfig(z);
  let target;
  if (which) {
    target = subs.find((s) => s.name === which.trim().toLowerCase());
    if (!target) fail(`${which.trim().slice(0, 6)} is not occupied in the ground state (occupied: ${subs.map((s) => s.name).join(', ')})`);
  } else {
    const maxN = Math.max(...subs.filter((s) => s.l <= 1).map((s) => s.n));
    target = subs.filter((s) => s.n === maxN && s.l <= 1).pop();
  }
  const g = slaterGroup(target);
  const gi = GROUP_ORDER.indexOf(g);
  const parts = { same: 0, n1: 0, inner: 0 };
  for (const s of subs) {
    const sg = slaterGroup(s);
    const si = GROUP_ORDER.indexOf(sg);
    const e = s.name === target.name ? s.e - 1 : s.e;
    if (sg === g) parts.same += e;
    else if (si < gi) {
      if (target.l >= 2 || s.n <= target.n - 2) parts.inner += e;
      else parts.n1 += e;
    }
  }
  const sameF = g === '1sp' ? 0.3 : 0.35;
  const shield = parts.same * sameF + parts.n1 * 0.85 + parts.inner;
  return { subshell: target.name, shield, zeff: z - shield, parts, sameF };
}
