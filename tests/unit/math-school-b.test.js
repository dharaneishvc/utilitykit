import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/math-school-b.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { PROBLEMS, solveProblem } from '../../site/src/lib/math-school-b-optimise.js';
import { MAX_DIHEDRAL_N, analyse, buildGroup } from '../../site/src/lib/math-school-b-groups.js';

const GROUPS = {
  'maxima-minima-word-problems': 'Calculus',
  'cayley-table-groups': 'Abstract algebra',
};

const tool = (id) => tools.find((t) => t.id === id) ?? assert.fail(`missing tool ${id}`);
const out = (id, raw = {}) => {
  const r = run(tool(id), raw);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const rows = (id, raw) => Object.fromEntries(out(id, raw).rows.map((r) => [r.label, r.value]));
const fails = (id, raw, pattern) => {
  const r = run(tool(id), raw);
  assert.equal(r.ok, false, `${id} should reject ${JSON.stringify(raw)}`);
  assert.match(r.error, pattern);
};
const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≉ ${b}`);

test('every tool sits in a declared topic of the math subject, with a crisp description and 8 to 12 keywords', () => {
  for (const [id, group] of Object.entries(GROUPS)) {
    const t = tool(id);
    assert.equal(t.group, group, id);
    assert.ok(CATEGORY_BY_ID.math.topics.includes(t.group), `${id}: "${t.group}" is not a topic of math`);
    assert.ok(t.desc.length <= 140, `${id}: desc is ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${id}: ${t.keywords.length} keywords`);
  }
  assert.deepEqual(tools.map((t) => t.id).filter((id) => !(id in GROUPS)), [], 'tool missing from GROUPS');
});

// ---- maxima-minima-word-problems ----

const MM = 'maxima-minima-word-problems';

test('maxima: the NCERT open box from an 18 cm square sheet has x = 3 and V = 432', () => {
  const r = rows(MM, { problem: 'open-box', size: '18' });
  near(r['Maximum volume'], 432);
  near(r['Side of each cut-out square (height of the box)'], 3);
  near(r['Side of the square base'], 12);
  assert.match(r['First derivative'], /x = 3 /);
  assert.match(r['Second derivative'], /V″\(3\) = −72 < 0: a maximum/);
});

test('maxima: textbook closed forms for the other problems', () => {
  // cylinder in a sphere of radius 1: h = 2/√3, V = 4π/(3√3)
  let r = rows(MM, { problem: 'cylinder-in-sphere', size: '1' });
  near(r['Height of the cylinder'], 2 / Math.sqrt(3));
  near(r['Radius of the cylinder'], Math.sqrt(2 / 3));
  near(r['Maximum volume'], (4 * Math.PI) / (3 * Math.sqrt(3)));
  // cone in a sphere of radius 12 cm: height 16 cm (NCERT Exercise 6.5), volume 32π·12³/81
  r = rows(MM, { problem: 'cone-in-sphere', size: '12' });
  near(r['Height of the cone'], 16);
  near(r['Maximum volume'], (32 * Math.PI * 12 ** 3) / 81);
  near(r['Maximum volume'] / ((4 / 3) * Math.PI * 12 ** 3), 8 / 27);
  // closed can: h = 2r and S = 6π(V/2π)^(2/3)
  r = rows(MM, { problem: 'closed-can', size: '1000' });
  near(r.Height, 2 * r['Radius of the base']);
  near(r['Radius of the base'], Math.cbrt(1000 / (2 * Math.PI)));
  near(r['Minimum surface area'], 6 * Math.PI * r['Radius of the base'] ** 2);
  // rectangle in a circle: a square of side R√2 and area 2R²
  r = rows(MM, { problem: 'rectangle-in-circle', size: '5' });
  near(r.Length, 5 * Math.SQRT2);
  near(r.Breadth, 5 * Math.SQRT2);
  near(r['Maximum area'], 50);
  // fixed perimeter: the square
  r = rows(MM, { problem: 'rectangle-perimeter', size: '40' });
  near(r.Length, 10);
  near(r['Maximum area'], 100);
});

test('maxima: NCERT wire of 28 m cut for a square and a circle', () => {
  const r = rows(MM, { problem: 'wire-cut', size: '28' });
  near(r['Wire used for the square'], 112 / (Math.PI + 4));
  near(r['Wire used for the circle'], (28 * Math.PI) / (Math.PI + 4));
  near(r['Side of the square'], 2 * r['Radius of the circle']);
  near(r['Minimum total area'], 784 / (4 * (Math.PI + 4)));
});

test('maxima lib: f, f′ and f″ agree with each other and the closed form is the global optimum', () => {
  for (const [id, p] of Object.entries(PROBLEMS)) {
    for (const s of [0.37, 1, 18, 250]) {
      const x = p.best(s);
      const hi = Math.min(p.hi(s), 40 * x) * (1 - 1e-9);
      near(p.f(x, s), p.value(s), 1e-12);
      assert.ok(Math.abs(p.df(x, s)) <= 1e-9 * Math.abs(p.f(x, s)) / x, `${id}: f′(x*) = ${p.df(x, s)}`);
      assert.ok(p.kind === 'max' ? p.d2f(x, s) < 0 : p.d2f(x, s) > 0, `${id}: sign of f″`);
      for (const m of [0.6, 1, 1.3]) {
        const xm = x * m;
        if (xm >= hi) continue;
        const h = 1e-6 * xm;
        near((p.f(xm + h, s) - p.f(xm - h, s)) / (2 * h), p.df(xm, s), 1e-6 * Math.max(1, Math.abs(p.f(x, s)) / x));
        near((p.df(xm + h, s) - p.df(xm - h, s)) / (2 * h), p.d2f(xm, s), 1e-5 * Math.max(1, Math.abs(p.d2f(xm, s))));
      }
      for (let i = 1; i < 2000; i++) {
        const v = p.f((hi * i) / 2000, s);
        assert.ok(p.kind === 'max' ? v <= p.value(s) * (1 + 1e-12) : v >= p.value(s) * (1 - 1e-12), `${id}: f beats the optimum at step ${i}`);
      }
    }
  }
});

test('maxima: the scan table brackets the optimum and the slope changes sign there', () => {
  for (const [id, p] of Object.entries(PROBLEMS)) {
    const { table } = solveProblem(id, 18);
    assert.deepEqual(table.head.length, 4);
    assert.ok(table.rows.length >= 5, id);
    const mid = table.rows.findIndex((row) => row[3] === 'Maximum' || row[3] === 'Minimum');
    assert.ok(mid > 0 && mid < table.rows.length - 1, `${id}: optimum is not inside the scan`);
    assert.equal(table.rows[mid][3], p.kind === 'max' ? 'Maximum' : 'Minimum');
    assert.equal(table.rows[mid][2], 0);
    table.rows.forEach((row, i) => {
      if (i === mid) return;
      assert.ok(p.kind === 'max' ? row[1] < table.rows[mid][1] : row[1] > table.rows[mid][1], `${id}: row ${i} is not worse than the optimum`);
      assert.ok(i < mid ? Math.sign(row[2]) === (p.kind === 'max' ? 1 : -1) : Math.sign(row[2]) === (p.kind === 'max' ? -1 : 1), `${id}: slope sign in row ${i}`);
    });
  }
});

test('maxima: scale invariance and input limits', () => {
  const small = rows(MM, { problem: 'open-box', size: '0.000001' });
  near(small['Maximum volume'], (2 * 1e-18) / 27, 1e-9);
  const big = rows(MM, { problem: 'cone-in-sphere', size: '1000000' });
  near(big['Height of the cone'], 4e6 / 3);
  fails(MM, { problem: 'open-box', size: '0' }, /greater than 0/);
  fails(MM, { problem: 'open-box', size: '-3' }, /greater than 0/);
  fails(MM, { problem: 'open-box', size: '1e7' }, /at most/);
});

// ---- cayley-table-groups ----

const CT = 'cayley-table-groups';
const KINDS = [['cyclic', 12], ['units', 15], ['dihedral', 6], ['s3', 2], ['s4', 2], ['klein', 2], ['q8', 2], ['units', 2], ['cyclic', 2], ['dihedral', 2]];
const gcd = (a, b) => (b ? gcd(b, a % b) : a);
const phi = (n) => Array.from({ length: n }, (_, k) => k + 1).filter((k) => gcd(k, n) === 1).length;
const divisors = (n) => Array.from({ length: n }, (_, k) => k + 1).filter((d) => n % d === 0);
const histogram = (kind, n) => analyse(buildGroup(kind, n)).histogram.map(([o, c]) => `${c}×${o}`).join(' ');

test('groups: every table satisfies the group axioms and has the right shape', () => {
  for (const [kind, n] of KINDS) {
    const g = buildGroup(kind, n);
    const { table, labels } = g;
    const size = labels.length;
    const e = analyse(g).identity;
    assert.equal(new Set(labels).size, size, `${kind}: labels are distinct`);
    assert.ok(table.length === size && table.every((r) => r.length === size), `${kind}: square table`);
    for (let a = 0; a < size; a++) {
      assert.equal(table[e][a], a, `${kind}: left identity`);
      assert.equal(table[a][e], a, `${kind}: right identity`);
      assert.equal(new Set(table[a]).size, size, `${kind}: row ${a} is a permutation`);
      assert.equal(new Set(table.map((r) => r[a])).size, size, `${kind}: column ${a} is a permutation`);
      for (let b = 0; b < size; b++) for (let c = 0; c < size; c++) assert.equal(table[table[a][b]][c], table[a][table[b][c]], `${kind}: associativity`);
    }
  }
});

test('groups: element orders of Z12 and the divisor structure of cyclic groups', () => {
  assert.equal(histogram('cyclic', 12), '1×1 1×2 2×3 2×4 2×6 4×12');
  for (let n = 2; n <= 24; n++) {
    const a = analyse(buildGroup('cyclic', n));
    assert.equal(a.size, n);
    assert.equal(a.generators.length, phi(n), `Z${n} has φ(${n}) generators`);
    assert.deepEqual(a.subgroups.map((s) => s.order), divisors(n), `Z${n}: one cyclic subgroup per divisor`);
    assert.deepEqual(a.generators, Array.from({ length: n }, (_, k) => k).filter((k) => gcd(k, n) === 1), `Z${n}: the generators are the k coprime to ${n}`);
  }
});

test('groups: U(n) has order φ(n) and is cyclic exactly for 2, 4, p^k and 2p^k', () => {
  const CYCLIC = [2, 3, 4, 5, 6, 7, 9, 10, 11, 13, 14, 17, 18, 19, 22, 23];
  for (let n = 2; n <= 24; n++) {
    const a = analyse(buildGroup('units', n));
    assert.equal(a.size, phi(n), `|U(${n})|`);
    assert.equal(a.generators.length > 0, CYCLIC.includes(n), `U(${n}) cyclic?`);
    if (a.generators.length) assert.equal(a.generators.length, phi(phi(n)), `U(${n}) generators`);
  }
  const u10 = buildGroup('units', 10);
  assert.deepEqual(u10.labels, ['1', '3', '7', '9']);
  assert.deepEqual(analyse(u10).generators.map((i) => u10.labels[i]), ['3', '7']);
  assert.equal(histogram('units', 8), '1×1 3×2');
  assert.equal(histogram('units', 15), '1×1 3×2 4×4');
});

test('groups: dihedral, symmetric, Klein and quaternion groups have the textbook order structure', () => {
  assert.equal(histogram('dihedral', 3), '1×1 3×2 2×3');
  assert.equal(histogram('dihedral', 4), '1×1 5×2 2×4');
  assert.equal(histogram('dihedral', 6), '1×1 7×2 2×3 2×6');
  assert.equal(histogram('s3', 2), histogram('dihedral', 3));
  assert.equal(histogram('s4', 2), '1×1 9×2 8×3 6×4');
  assert.equal(histogram('klein', 2), '1×1 3×2');
  assert.equal(histogram('q8', 2), '1×1 1×2 6×4');
  assert.equal(histogram('dihedral', 2), histogram('klein', 2));
  for (let n = 3; n <= MAX_DIHEDRAL_N; n++) {
    const a = analyse(buildGroup('dihedral', n));
    assert.equal(a.size, 2 * n);
    assert.equal(a.abelian, false, `D${n} is not abelian`);
    assert.equal(a.orders.filter((o) => o === 2).length, n + (n % 2 ? 0 : 1), `D${n}: reflections plus the half turn`);
  }
  assert.deepEqual(['s3', 's4', 'klein', 'q8', 'cyclic', 'units'].map((k) => analyse(buildGroup(k, 9)).abelian), [false, false, true, false, true, true]);
  assert.equal(analyse(buildGroup('s4', 2)).subgroups.length, 17);
  assert.equal(analyse(buildGroup('q8', 2)).subgroups.length, 5);
});

test('groups: permutations compose right to left and Q8 follows ij = k', () => {
  const s3 = buildGroup('s3', 2);
  const at = (name) => s3.labels.indexOf(name);
  assert.equal(s3.labels[s3.table[at('(12)')][at('(13)')]], '(132)');
  assert.equal(s3.labels[s3.table[at('(13)')][at('(12)')]], '(123)');
  const q8 = buildGroup('q8', 2);
  const q = (name) => q8.labels.indexOf(name);
  assert.equal(q8.labels[q8.table[q('i')][q('j')]], 'k');
  assert.equal(q8.labels[q8.table[q('j')][q('i')]], '−k');
  assert.equal(q8.labels[q8.table[q('i')][q('i')]], '−1');
  assert.equal(q8.labels[q8.table[q('−1')][q('−1')]], '1');
  const d4 = buildGroup('dihedral', 4);
  const d = (name) => d4.labels.indexOf(name);
  assert.equal(d4.labels[d4.table[d('s')][d('r')]], 'r³s', 'sr = r⁻¹s');
  assert.equal(d4.labels[d4.table[d('r')][d('r³')]], 'e');
});

test('cayley-table-groups: the default U(12) result and table', () => {
  const o = out(CT);
  const r = Object.fromEntries(o.rows.map((x) => [x.label, x.value]));
  assert.equal(r['Order of the group'], 4);
  assert.equal(r.Identity, '1');
  assert.equal(r['Abelian?'], 'Yes');
  assert.equal(r['Cyclic?'], 'No');
  assert.equal(r['Elements by order'], '1 of order 1 · 3 of order 2');
  assert.equal(r['Lagrange check'], 'Passed');
  assert.deepEqual(o.table.head, ['×', '1', '5', '7', '11', 'Order', 'Inverse']);
  assert.deepEqual(o.table.rows[1], ['5', '5', '1', '11', '7', 2, '5']);
});

test('cayley-table-groups: Z12 generators, D3 non-commutativity, S4 size and the table cap', () => {
  let r = rows(CT, { group: 'cyclic', n: '12' });
  assert.equal(r.Generators, '1, 5, 7, 11');
  assert.equal(r['Cyclic subgroups (6)'].split(' · ').length, 6);
  assert.match(r['Cyclic subgroups (6)'], /⟨3⟩ = \{0, 3, 6, 9\}/);
  r = rows(CT, { group: 'dihedral', n: '3' });
  assert.equal(r['Abelian?'], 'No');
  assert.equal(out(CT, { group: 'dihedral', n: '3' }).rows.find((x) => x.label === 'Abelian?').hint, 'r · s = rs but s · r = r²s');
  const s4 = out(CT, { group: 's4' });
  assert.equal(s4.table.rows.length, 24);
  assert.equal(s4.table.head.length, 27);
  assert.equal(out(CT, { group: 'dihedral', n: '12' }).table.rows.length, 24);
  fails(CT, { group: 'dihedral', n: '13' }, /at most 12/);
  fails(CT, { group: 'cyclic', n: '25' }, /at most 24/);
  fails(CT, { group: 'cyclic', n: '1' }, /at least 2/);
  assert.equal(out(CT, { group: 'units', n: '2' }).table.rows.length, 1);
});
