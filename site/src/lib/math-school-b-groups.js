// Finite groups as Cayley tables: Z_n, U(n), D_n, S_3, S_4, the Klein four-group and Q_8, with element orders, inverses and cyclic subgroups. Pure: no DOM access.

import { fail } from '../core/kit.js';
import { sup } from './math-num.js';

export const MAX_DIHEDRAL_N = 12;

export const GROUP_OPTIONS = [
  ['cyclic', 'ℤₙ under addition mod n'],
  ['units', 'U(n) under multiplication mod n'],
  ['dihedral', 'Dₙ (dihedral group of order 2n)'],
  ['s3', 'S₃ (symmetric group on 3 symbols)'],
  ['s4', 'S₄ (symmetric group on 4 symbols)'],
  ['klein', 'Klein four-group'],
  ['q8', 'Quaternion group Q₈'],
];

const sub = (n) => String(n).replace(/\d/g, (d) => '₀₁₂₃₄₅₆₇₈₉'[d]);
const gcd = (a, b) => (b ? gcd(b, a % b) : a);

/** A group from its element labels and a product function on indices; the identity is element 0 in every group built here. */
const make = (name, op, labels, mul) => ({ name, op, labels, table: labels.map((_, i) => labels.map((__, j) => mul(i, j))) });

const cyclic = (n) => make(`ℤ${sub(n)}: the integers mod ${n} under addition`, '+', Array.from({ length: n }, (_, i) => String(i)), (i, j) => (i + j) % n);

function units(n) {
  const us = Array.from({ length: n - 1 }, (_, i) => i + 1).filter((k) => gcd(k, n) === 1);
  const at = new Map(us.map((u, i) => [u, i]));
  return make(`U(${n}) = {${us.join(', ')}}: the numbers coprime to ${n} under multiplication mod ${n}`, '×', us.map(String), (i, j) => at.get((us[i] * us[j]) % n));
}

// Elements rᵏsᶠ (index k + n·f) with rⁿ = s² = e and sr = r⁻¹s, so (rᵃsᶠ)(rᵇsᵍ) = r^(a + (−1)ᶠ·b) s^(f+g).
function dihedral(n) {
  const labels = [0, 1].flatMap((f) => Array.from({ length: n }, (_, k) => `${k === 0 ? (f ? '' : 'e') : k === 1 ? 'r' : `r${sup(k)}`}${f ? 's' : ''}`));
  const name = `D${sub(n)}: dihedral group of order ${2 * n}, with r = rotation by ${360 / n}° and s = a reflection`;
  return make(name, '·', labels, (i, j) => {
    const [a, f, b, g] = [i % n, i >= n ? 1 : 0, j % n, j >= n ? 1 : 0];
    return (((a + (f ? -b : b)) % n) + n) % n + n * ((f + g) % 2);
  });
}

const permutations = (xs) => (xs.length ? xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p])) : [[]]);

function cycleNotation(p) {
  const seen = new Set();
  let text = '';
  p.forEach((image, start) => {
    if (seen.has(start) || image === start) return;
    const cycle = [];
    for (let x = start; !seen.has(x); x = p[x]) { seen.add(x); cycle.push(x + 1); }
    text += `(${cycle.join('')})`;
  });
  return text || 'e';
}

function permutationOrder(p) {
  let order = 1;
  for (let q = p; q.some((v, i) => v !== i); q = q.map((v) => p[v])) order++;
  return order;
}

// Permutations compose right to left: (στ)(x) = σ(τ(x)). They are listed by order, then by how many points move, then by cycle notation.
function symmetric(n) {
  const entries = permutations(Array.from({ length: n }, (_, i) => i)).map((p) => ({
    p, text: cycleNotation(p), moved: p.filter((v, i) => v !== i).length, order: permutationOrder(p),
  })).sort((a, b) => a.order - b.order || a.moved - b.moved || (a.text < b.text ? -1 : 1));
  const at = new Map(entries.map((e, i) => [e.p.join(''), i]));
  const name = `S${sub(n)}: the ${entries.length} permutations of {${entries[0].p.map((_, i) => i + 1).join(', ')}}, composed right to left`;
  return make(name, '∘', entries.map((e) => e.text), (i, j) => at.get(entries[j].p.map((x) => entries[i].p[x]).join('')));
}

const klein = () => make('Klein four-group V₄ = ℤ₂ × ℤ₂, with a² = b² = c² = e and ab = c', '·', ['e', 'a', 'b', 'c'], (i, j) => i ^ j);

// Q₈ = {±1, ±i, ±j, ±k}: element index 2u + s is (−1)ˢ times the unit u in (1, i, j, k); UNIT[u][v] = [sign, w] means u·v = (−1)^sign · w.
const UNIT = [
  [[0, 0], [0, 1], [0, 2], [0, 3]],
  [[0, 1], [1, 0], [0, 3], [1, 2]],
  [[0, 2], [1, 3], [1, 0], [0, 1]],
  [[0, 3], [0, 2], [1, 1], [1, 0]],
];

function quaternion() {
  const labels = ['1', '−1', 'i', '−i', 'j', '−j', 'k', '−k'];
  return make('Quaternion group Q₈ = {±1, ±i, ±j, ±k}, with i² = j² = k² = ijk = −1', '·', labels, (i, j) => {
    const [sign, w] = UNIT[i >> 1][j >> 1];
    return 2 * w + ((i & 1) ^ (j & 1) ^ sign);
  });
}

/** The group `kind` (see GROUP_OPTIONS); n is used by Zₙ, U(n) and Dₙ only. Returns { name, op, labels, table } with table[i][j] = i·j. */
export function buildGroup(kind, n) {
  switch (kind) {
    case 'cyclic': return cyclic(n);
    case 'units': return units(n);
    case 'dihedral':
      if (n > MAX_DIHEDRAL_N) fail(`For Dₙ, n can be at most ${MAX_DIHEDRAL_N}: the group has 2n elements and the table stops at 24 × 24`);
      return dihedral(n);
    case 's3': return symmetric(3);
    case 's4': return symmetric(4);
    case 'klein': return klein();
    case 'q8': return quaternion();
    default: return fail('Choose one of the listed groups');
  }
}

/**
 * Element orders, inverses, commutativity, generators and the distinct cyclic subgroups of a group built by buildGroup.
 * The order of g is the least k with gᵏ = e; powers[i] lists e, g, g², … for element i.
 */
export function analyse({ table }) {
  const size = table.length;
  const identity = table.findIndex((row) => row.every((v, j) => v === j));
  const inverse = table.map((row) => row.indexOf(identity));
  const powers = table.map((_, g) => {
    const list = [];
    let x = identity;
    do { list.push(x); x = table[x][g]; } while (x !== identity);
    return list;
  });
  const orders = powers.map((p) => p.length);
  const subgroups = new Map();
  powers.forEach((p, gen) => {
    const elements = [...p].sort((a, b) => a - b);
    const key = elements.join(',');
    if (!subgroups.has(key)) subgroups.set(key, { gen, elements, order: elements.length });
  });
  const histogram = new Map();
  for (const o of [...orders].sort((a, b) => a - b)) histogram.set(o, (histogram.get(o) ?? 0) + 1);
  const clash = table.flatMap((row, i) => row.map((v, j) => [i, j, v])).find(([i, j, v]) => i < j && table[j][i] !== v);
  return {
    size, identity, inverse, powers, orders,
    abelian: !clash,
    clash: clash ? [clash[0], clash[1]] : null,
    generators: orders.flatMap((o, i) => (o === size ? [i] : [])),
    subgroups: [...subgroups.values()].sort((a, b) => a.order - b.order || a.gen - b.gen),
    histogram: [...histogram],
    lagrange: orders.every((o) => size % o === 0) && [...subgroups.values()].every((s) => size % s.order === 0),
  };
}
