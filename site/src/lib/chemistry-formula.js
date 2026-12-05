// Chemical formula parser, molar mass and equation balancer. Pure: no DOM.

import { fail } from '../core/kit.js';
import { elementBySymbol } from './chemistry-elements.js';

const OPEN = { '(': ')', '[': ']', '{': '}' };
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const SUB = '₀₁₂₃₄₅₆₇₈₉';

/**
 * Split a trailing ionic charge off a formula. Accepts "SO4^2-", "SO4 2-", "SO4{2-}", "SO4²⁻", "NH4+", "Fe3+", "SO42-".
 * Without ^/space/braces, a single trailing digit belongs to the formula unless the formula is a single element
 * (Fe3+ → Fe, 3+), and with two or more digits the last one is the charge (SO42- → SO4, 2−).
 */
export function splitCharge(text) {
  const s = String(text ?? '').trim()
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+$/, (m) => '^' + [...m].map((c) => (c === '⁺' ? '+' : c === '⁻' ? '-' : SUP.indexOf(c))).join(''))
    .replace(/[−–]/g, '-');
  const sign = (c) => (c === '+' ? 1 : -1);
  let m = /(?:\^|\s+)[({]?(\d*)([+-])[)}]?$/.exec(s) || /\{(\d*)([+-])\}$/.exec(s) || /\^([+-])(\d*)$/.exec(s);
  if (m) {
    const [d, c] = /\d/.test(m[2]) || m[2] === '' ? [m[2], m[1]] : [m[1], m[2]];
    return { body: s.slice(0, m.index).trim(), charge: sign(c) * (+d || 1) };
  }
  m = /(\d*)([+-]+)$/.exec(s);
  if (m && m.index > 0) {
    const [, digits, signs] = m;
    let body = s.slice(0, m.index + digits.length);
    let charge = signs.length;
    if (digits && signs.length === 1) {
      const head = s.slice(0, m.index);
      if (/^[A-Z][a-z]?$/.test(head)) { body = head; charge = +digits; }
      else if (digits.length >= 2) { body = s.slice(0, m.index + digits.length - 1); charge = +digits.slice(-1); }
    }
    return { body, charge: sign(signs[0]) * charge };
  }
  return { body: s, charge: 0 };
}

function parseGroup(s, i, close, counts) {
  while (i < s.length) {
    const c = s[i];
    if (OPEN[c]) {
      const inner = new Map();
      i = parseGroup(s, i + 1, OPEN[c], inner);
      const m = /^\d*/.exec(s.slice(i))[0];
      i += m.length;
      for (const [el, n] of inner) counts.set(el, (counts.get(el) || 0) + n * (+m || 1));
    } else if (')]}'.includes(c)) {
      if (c !== close) fail(`Mismatched bracket "${c}" in formula`);
      return i + 1;
    } else if (/[A-Z]/.test(c)) {
      const sym = /^[A-Z][a-z]?/.exec(s.slice(i))[0];
      if (!elementBySymbol(sym)) fail(`Unknown element "${sym}" (symbols are case-sensitive, e.g. Co vs CO)`);
      i += sym.length;
      const m = /^\d*/.exec(s.slice(i))[0];
      i += m.length;
      counts.set(sym, (counts.get(sym) || 0) + (+m || 1));
    } else {
      fail(`Unexpected "${c}" in formula — use element symbols like NaCl, H2SO4, Ca(OH)2`);
    }
  }
  if (close) fail('Missing closing bracket in formula');
  return i;
}

/** Parse a formula into { counts: Map(symbol → count), charge }. Supports nesting, hydrates (· . * •) and charges. */
export function parseFormula(text) {
  const { body, charge } = splitCharge(text);
  const s = body.replace(/[₀-₉]/g, (d) => SUB.indexOf(d)).replace(/\((?:aq|s|l|g)\)$/i, '').replace(/\s+/g, '');
  if (!s) fail('Enter a chemical formula');
  const counts = new Map();
  for (const part of s.split(/[·•*]|\.(?=\d*[A-Z([{])/)) {
    const m = /^\d+(?:\.\d+)?/.exec(part);
    const k = m ? +m[0] : 1;
    if (!part.slice(m ? m[0].length : 0)) fail('Empty part in formula');
    const sub = new Map();
    parseGroup(part, m ? m[0].length : 0, null, sub);
    for (const [el, n] of sub) counts.set(el, (counts.get(el) || 0) + n * k);
  }
  return { counts, charge };
}

/** Molar mass (g/mol) of a counts map. */
export const massOf = (counts) => [...counts].reduce((a, [el, n]) => a + n * elementBySymbol(el).mass, 0);

export function molarMass(text) {
  const { counts } = parseFormula(text);
  return massOf(counts);
}

/** Per-element breakdown: [{ symbol, name, count, mass, pct }]. */
export function composition(counts) {
  const total = massOf(counts);
  return [...counts].map(([el, n]) => {
    const e = elementBySymbol(el);
    return { symbol: el, name: e.name, count: n, mass: n * e.mass, pct: (n * e.mass * 100) / total };
  });
}

/** Formula string in Hill order (C, H, then alphabetical; purely alphabetical without carbon). */
export function hillFormula(counts) {
  const els = [...counts.keys()].sort();
  const order = counts.has('C') ? ['C', ...(counts.has('H') ? ['H'] : []), ...els.filter((e) => e !== 'C' && e !== 'H')] : els;
  return order.map((e) => e + (counts.get(e) === 1 ? '' : counts.get(e))).join('');
}

// ---------- Equation balancing (integer null space with BigInt) ----------

const babs = (a) => (a < 0n ? -a : a);
const gcd = (a, b) => { a = babs(a); b = babs(b); while (b) [a, b] = [b, a % b]; return a; };
const lcm = (a, b) => (a && b ? babs(a * b) / gcd(a, b) : a || b);

/** Smallest positive integer vector x with M·x = 0 when the null space is one-dimensional. */
export function nullVector(matrix) {
  const rows = matrix.map((r) => r.map(BigInt));
  const ncol = rows[0]?.length ?? 0;
  const pivots = [];
  let r = 0;
  for (let c = 0; c < ncol && r < rows.length; c++) {
    const p = rows.findIndex((row, i) => i >= r && row[c] !== 0n);
    if (p < 0) continue;
    [rows[r], rows[p]] = [rows[p], rows[r]];
    for (let i = 0; i < rows.length; i++) {
      if (i === r || rows[i][c] === 0n) continue;
      const a = rows[r][c];
      const b = rows[i][c];
      rows[i] = rows[i].map((x, j) => x * a - rows[r][j] * b);
      const g = rows[i].reduce((acc, x) => gcd(acc, x), 0n);
      if (g > 1n) rows[i] = rows[i].map((x) => x / g);
    }
    pivots.push(c);
    r++;
  }
  const free = ncol - pivots.length;
  if (free !== 1) return { free, x: null };
  const f = [...Array(ncol).keys()].find((c) => !pivots.includes(c));
  const scale = pivots.reduce((acc, c, i) => lcm(acc, rows[i][c]), 1n);
  const x = Array(ncol).fill(0n);
  x[f] = babs(scale);
  pivots.forEach((c, i) => { x[c] = (-rows[i][f] * x[f]) / rows[i][c]; });
  const g = x.reduce((acc, v) => gcd(acc, v), 0n);
  return { free, x: x.map((v) => v / (g || 1n)) };
}

const splitSide = (side) => (/\s\+\s/.test(side) ? side.split(/\s+\+\s+/) : side.split(/\+(?=[\s\dA-Z([{])/)).map((s) => s.trim());

/** Parse "A + B = C + D" (=, →, ->, ⇌, <=>) into reactant and product species. */
export function parseEquation(text) {
  const sides = String(text ?? '').split(/<=>|<->|⇌|⟶|→|->|=/);
  if (sides.length !== 2) fail('Write the equation as reactants = products, e.g. H2 + O2 = H2O');
  const [lhs, rhs] = sides.map((side) => splitSide(side).filter(Boolean).map((sp) => {
    const name = sp.replace(/^\d+\s*(?=[A-Z([{])/, '').trim();
    return { name, ...parseFormula(name) };
  }));
  if (!lhs.length || !rhs.length) fail('Both sides of the equation need at least one species');
  if (lhs.length + rhs.length > 40) fail('Too many species (max 40)');
  return { lhs, rhs };
}

/** Balance an equation. Returns { lhs, rhs, coefs: number[], text }. */
export function balance(text) {
  const { lhs, rhs } = parseEquation(text);
  const species = [...lhs, ...rhs];
  const els = [...new Set(species.flatMap((s) => [...s.counts.keys()]))];
  const rows = els.map((el) => species.map((s, j) => (s.counts.get(el) || 0) * (j < lhs.length ? 1 : -1)));
  if (species.some((s) => s.charge)) rows.push(species.map((s, j) => s.charge * (j < lhs.length ? 1 : -1)));
  for (const el of els) {
    if (!lhs.some((s) => s.counts.has(el)) || !rhs.some((s) => s.counts.has(el))) fail(`${el} appears on only one side — the equation cannot be balanced`);
  }
  if (species.some((s) => [...s.counts.values()].some((n) => !Number.isInteger(n)))) fail('Use whole-number counts for balancing');
  const { free, x } = nullVector(rows);
  if (free === 0) fail('This equation cannot be balanced — check the formulas');
  if (free > 1) fail('Ambiguous: the equation can be balanced in more than one independent way (it combines several reactions)');
  const sgn = x.find((v) => v !== 0n) > 0n ? 1n : -1n;
  const coefs = x.map((v) => v * sgn);
  if (coefs.some((v) => v <= 0n)) fail('This equation cannot be balanced with positive coefficients — check the formulas');
  if (coefs.some((v) => v > 1000000000n)) fail('Coefficients are unrealistically large — check the formulas');
  const nums = coefs.map(Number);
  const side = (list, off) => list.map((s, i) => `${nums[off + i] === 1 ? '' : nums[off + i]}${s.name}`).join(' + ');
  return { lhs, rhs, coefs: nums, text: `${side(lhs, 0)} → ${side(rhs, lhs.length)}` };
}
