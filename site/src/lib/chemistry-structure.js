// Electron configurations and oxidation-number assignment. Pure: no DOM.

import { fail } from '../core/kit.js';
import { ELEMENTS, elementBySymbol } from './chemistry-elements.js';
import { parseFormula } from './chemistry-formula.js';

const L = 'spdf';
// Madelung (n + l, then n) filling order.
export const ORBITALS = [];
for (let n = 1; n <= 7; n++) for (let l = 0; l < Math.min(n, 4); l++) ORBITALS.push({ n, l, name: `${n}${L[l]}`, cap: 4 * l + 2 });
ORBITALS.sort((a, b) => a.n + a.l - (b.n + b.l) || a.n - b.n);

// Ground-state exceptions to the Madelung rule (measured configurations, Z ≤ 103).
const EXCEPTIONS = {
  24: { '3d': 5, '4s': 1 }, 29: { '3d': 10, '4s': 1 },
  41: { '4d': 4, '5s': 1 }, 42: { '4d': 5, '5s': 1 }, 44: { '4d': 7, '5s': 1 }, 45: { '4d': 8, '5s': 1 },
  46: { '4d': 10, '5s': 0 }, 47: { '4d': 10, '5s': 1 },
  57: { '4f': 0, '5d': 1 }, 58: { '4f': 1, '5d': 1 }, 64: { '4f': 7, '5d': 1 },
  78: { '5d': 9, '6s': 1 }, 79: { '5d': 10, '6s': 1 },
  89: { '5f': 0, '6d': 1 }, 90: { '5f': 0, '6d': 2 }, 91: { '5f': 2, '6d': 1 }, 92: { '5f': 3, '6d': 1 },
  93: { '5f': 4, '6d': 1 }, 96: { '5f': 7, '6d': 1 }, 103: { '6d': 0, '7p': 1 },
};
const NOBLE = [2, 10, 18, 36, 54, 86];

/** Occupied subshells [{ name, n, l, e }] in filling order, with exceptions applied. */
export function electronConfig(z) {
  const occ = new Map();
  let left = z;
  for (const o of ORBITALS) {
    if (left <= 0) break;
    const e = Math.min(o.cap, left);
    occ.set(o.name, e);
    left -= e;
  }
  const ex = EXCEPTIONS[z];
  if (ex) for (const [k, v] of Object.entries(ex)) occ.set(k, v);
  return ORBITALS.filter((o) => occ.get(o.name) > 0).map((o) => ({ ...o, e: occ.get(o.name) }));
}

const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const sup = (n) => String(n).replace(/\d/g, (d) => SUP[d]);
export const configString = (subs) => subs.map((s) => s.name + sup(s.e)).join(' ');

/** Full and noble-gas shorthand configuration strings. */
export function configStrings(z) {
  const subs = electronConfig(z);
  const core = [...NOBLE].reverse().find((g) => g < z);
  if (!core) return { subs, full: configString(subs), short: configString(subs) };
  const coreSubs = new Set(electronConfig(core).map((s) => s.name));
  const rest = subs.filter((s) => !coreSubs.has(s.name));
  return { subs, full: configString(subs), short: `[${ELEMENTS[core - 1].symbol}] ${configString(rest)}`.trim() };
}

// ---------- Oxidation numbers ----------

const typicalNegative = (e) => (e.group >= 15 && e.group <= 17 ? e.group - 18 : e.symbol === 'H' ? -1 : e.group === 14 ? -4 : null);

/**
 * Assign oxidation numbers from a formula with optional charge (e.g. "Cr2O7^2-").
 * Returns [{ symbol, count, ox, rule }]; ox may be fractional (average for mixed valence).
 */
export function oxidationStates(text) {
  const { counts, charge } = parseFormula(text);
  const els = [...counts.keys()];
  const ox = new Map();
  const rule = new Map();
  const set = (el, v, why) => { ox.set(el, v); rule.set(el, why); };
  if (els.length === 1) {
    set(els[0], charge / counts.get(els[0]), charge ? 'Monatomic ion: equals its charge' : 'Element in its free state is 0');
  } else {
    const metalsOnly = els.filter((e) => e !== 'H').every((e) => { const x = elementBySymbol(e); return x.group != null && x.group <= 13 && x.symbol !== 'B'; });
    for (const el of els) {
      const e = elementBySymbol(el);
      if (el === 'F') set(el, -1, 'Fluorine is always −1 in compounds');
      else if (e.group === 1 && el !== 'H') set(el, 1, 'Group 1 metals are +1');
      else if (e.group === 2) set(el, 2, 'Group 2 metals are +2');
      else if (el === 'H') set(el, metalsOnly ? -1 : 1, metalsOnly ? 'Hydrogen is −1 in metal hydrides' : 'Hydrogen is +1 with non-metals');
    }
    for (;;) {
      const unknown = els.filter((e) => !ox.has(e));
      if (unknown.length <= 1) break;
      const cands = unknown.map(elementBySymbol).filter((e) => e.en != null && typicalNegative(e) != null);
      if (!cands.length) fail('Cannot assign oxidation numbers uniquely for this formula');
      const best = cands.reduce((a, b) => (b.en > a.en ? b : a));
      set(best.symbol, typicalNegative(best), 'Most electronegative remaining element takes its usual negative state');
    }
    const unknown = els.filter((e) => !ox.has(e));
    const known = els.filter((e) => ox.has(e)).reduce((a, e) => a + ox.get(e) * counts.get(e), 0);
    if (unknown.length === 1) set(unknown[0], (charge - known) / counts.get(unknown[0]), 'Sum of oxidation numbers equals the overall charge');
    else if (Math.abs(known - charge) > 1e-9) fail('These rules give an inconsistent total — this formula needs special treatment (e.g. peroxide or metal–metal bond)');
  }
  return els.map((el) => ({ symbol: el, count: counts.get(el), ox: ox.get(el), rule: rule.get(el) }));
}

/** Pretty oxidation number: +7, −2, 0, +8/3. */
export function formatOx(v) {
  const s = (x) => (x > 0 ? '+' : x < 0 ? '−' : '') + Math.abs(x);
  if (Number.isInteger(v)) return s(v);
  for (let d = 2; d <= 12; d++) {
    const n = Math.round(v * d);
    if (Math.abs(n / d - v) < 1e-9) return `${v > 0 ? '+' : '−'}${Math.abs(n)}/${d}`;
  }
  return s(+v.toFixed(3));
}
