import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/math-school.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { integerRoot, missingExponent, powerFacts } from '../../site/src/lib/math-school-squares.js';
import { SYSTEMS, calculate, ladderText, measureText, parseMeasure, parseFactor, split, toSmallest, weights } from '../../site/src/lib/math-school-measures.js';
import { Frac, parseMatrix } from '../../site/src/lib/math-num.js';
import { adjointReport, cofactorSet, det, nilpotentIndex, parseColumn, parseSquare, solveByInverse, symmetricParts, typeReport } from '../../site/src/lib/math-school-matrix.js';
import { divide, factorPolynomial, mul, parsePolynomial } from '../../site/src/lib/math-school-factor.js';
import { forms, fourth, fracSqrt, third } from '../../site/src/lib/math-school-proportion.js';
import { buy, costOf } from '../../site/src/lib/math-school-shares.js';
import { bell, binomial, factorial, onto, oneOne, relationCounts } from '../../site/src/lib/math-school-relations.js';
import { EXPLAIN, KINDS, highlighted, numberFacts, sieveSteps, sieveView } from '../../site/src/lib/math-school-chart.js';

const GROUPS = {
  'perfect-square-cube-finder': 'Number theory',
  'compound-measures-calculator': 'Ratio, proportion and averages',
  'matrix-adjoint-cofactor': 'Linear algebra',
  'factorise-polynomial-steps': 'Polynomials',
  'proportion-properties-calculator': 'Ratio, proportion and averages',
  'shares-dividend-calculator': 'Fractions and percentages',
  'relations-functions-counter': 'Sets and combinatorics',
  'hundred-chart-explorer': 'Arithmetic',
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

// ---- perfect-square-cube-finder ----

test('lib squares: integer roots are exact at every boundary', () => {
  for (const [n, k, r] of [[1, 2, 1], [3, 2, 1], [4, 2, 2], [999999999999, 2, 999999], [1e12, 2, 1e6], [7, 3, 1], [8, 3, 2], [26, 3, 2], [27, 3, 3], [999999999999, 3, 9999], [1e12, 3, 1e4]]) {
    assert.equal(integerRoot(n, k), r, `${n}^(1/${k})`);
  }
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((e) => missingExponent(e, 3)), [2, 1, 0, 2, 1, 0]);
});

test('lib squares: 1800 = 2³ × 3² × 5² needs ×2 or ÷2 for a square and ×15 or ÷225 for a cube', () => {
  const fs = [[2, 3], [3, 2], [5, 2]];
  const sq = powerFacts(1800, fs, 2);
  assert.equal(sq.perfect, false);
  assert.deepEqual([sq.multiplier, sq.grown.value, sq.grown.root], [2n, 3600n, 60n]);
  assert.deepEqual([sq.divisor, sq.shrunk.value, sq.shrunk.root], [2n, 900n, 30n]);
  assert.deepEqual([sq.below, sq.above], [{ root: 42, power: 1764, gap: 36 }, { root: 43, power: 1849, gap: 49 }]);
  const cu = powerFacts(1800, fs, 3);
  assert.deepEqual([cu.multiplier, cu.grown.value, cu.grown.root], [15n, 27000n, 30n]);
  assert.deepEqual([cu.divisor, cu.shrunk.value, cu.shrunk.root], [225n, 8n, 2n]);
  assert.deepEqual([cu.below.power, cu.above.power], [1728, 2197]);
});

test('perfect-square-cube-finder: NCERT Class 8 worked examples', () => {
  const mult = (n, kind, label) => rows('perfect-square-cube-finder', { n: String(n), kind })[label];
  assert.equal(mult(252, 'square', 'Smallest multiplier for a perfect square'), 7); // 252 × 7 = 1764 = 42²
  assert.equal(mult(2352, 'square', 'Smallest divisor for a perfect square'), 3); // 2352 ÷ 3 = 784 = 28²
  assert.equal(mult(243, 'cube', 'Smallest multiplier for a perfect cube'), 3); // 243 × 3 = 729 = 9³
  assert.equal(mult(500, 'cube', 'Smallest divisor for a perfect cube'), 4); // 500 ÷ 4 = 125 = 5³
  assert.equal(mult(2048, 'square', 'Perfect square made'), '4096 = 64²');
  assert.equal(mult(2048, 'cube', 'Perfect cube left'), '512 = 8³');
});

test('perfect-square-cube-finder: defaults show the factorisation, both powers and the exponent table', () => {
  const o = out('perfect-square-cube-finder');
  assert.equal(o.rows[0].label, 'Prime factorisation');
  assert.equal(o.rows[0].value, '2³ × 3² × 5²');
  const r = rows('perfect-square-cube-finder');
  assert.equal(r['Perfect square?'], 'No');
  assert.equal(r['Perfect square made'], '3600 = 60²');
  assert.equal(r['Perfect square left'], '900 = 30²');
  assert.equal(r['Perfect square below 1800'], 1764);
  assert.equal(r['Perfect square above 1800'], 1849);
  assert.equal(r['Smallest multiplier for a perfect cube'], 15);
  assert.equal(r['Perfect cube left'], '8 = 2³');
  assert.equal(r['Digits in the square root'], 2);
  assert.deepEqual(o.table.head, ['Prime', 'Exponent', 'Exponent mod 2', 'Exponent mod 3', 'Factor needed for a square', 'Factor needed for a cube']);
  assert.deepEqual(o.table.rows, [[2, 3, 1, 0, '2', '—'], [3, 2, 0, 2, '—', '3'], [5, 2, 0, 2, '—', '5']]);
});

test('perfect-square-cube-finder: perfect powers, 1, the kind selector and the largest input', () => {
  const sq = rows('perfect-square-cube-finder', { n: '1764' });
  assert.equal(sq['Perfect square?'], 'Yes: 1764 = 42²');
  assert.equal(sq['Smallest multiplier for a perfect square'], 1);
  assert.equal(sq['Perfect square below 1764'], 1681);
  assert.equal(sq['Perfect square above 1764'], 1849);
  assert.equal(rows('perfect-square-cube-finder', { n: '729' })['Perfect cube?'], 'Yes: 729 = 9³');
  const one = rows('perfect-square-cube-finder', { n: '1', kind: 'square' });
  assert.equal(one['Perfect square?'], 'Yes: 1 = 1²');
  assert.ok(!('Perfect square below 1' in one), 'nothing below 1');
  assert.ok(!Object.keys(rows('perfect-square-cube-finder', { kind: 'square' })).some((l) => /cube/.test(l)));
  assert.ok(!Object.keys(rows('perfect-square-cube-finder', { kind: 'cube' })).some((l) => /square/.test(l)));
  const prime = rows('perfect-square-cube-finder', { n: '999999999989' });
  assert.equal(prime['Smallest multiplier for a perfect square'], 999999999989);
  assert.equal(prime['Perfect square made'], '999999999978000000000121 = 999999999989²'); // beyond 2^53, so shown as digits
  assert.equal(prime['Smallest multiplier for a perfect cube'], '999999999978000000000121');
  fails('perfect-square-cube-finder', { n: '0' }, /at least 1/);
  fails('perfect-square-cube-finder', { n: '1000000000001' }, /at most/);
  fails('perfect-square-cube-finder', { n: '2.5' }, /whole number/);
});

// ---- compound-measures-calculator ----

const measure = (text, system = 'length') => {
  const sys = SYSTEMS[system];
  return toSmallest(parseMeasure(text, sys, 'A'), sys, 'A').total;
};

test('lib measures: every ladder multiplies out to the right weights', () => {
  assert.deepEqual(weights(SYSTEMS.length), [1000000n, 1000n, 10n, 1n]);
  assert.deepEqual(weights(SYSTEMS.mass), [1000000000n, 100000000n, 1000000n, 1000n, 1n]); // 1 t = 10 q = 1000 kg
  assert.deepEqual(weights(SYSTEMS.time), [86400n, 3600n, 60n, 1n]);
  assert.deepEqual(weights(SYSTEMS.capacity), [1000000n, 1000n, 1n]);
  assert.deepEqual(weights(SYSTEMS.money), [100n, 1n]);
  assert.deepEqual(weights(SYSTEMS.feet), [36n, 12n, 1n]);
  assert.deepEqual(weights(SYSTEMS.pounds), [16n, 1n]);
  assert.equal(ladderText(SYSTEMS.length), '1 km = 1000 m · 1 m = 100 cm · 1 cm = 10 mm');
});

test('lib measures: units, symbols, plurals, prefixes and decimals all parse to the same totals', () => {
  assert.equal(measure('5 km 300 m'), 5300000n);
  assert.equal(measure('5km300m'), 5300000n);
  assert.equal(measure('5 Kilometres, 300 Metres'), 5300000n);
  assert.equal(measure('5 km and 300 m'), 5300000n);
  assert.equal(measure('5.3 km'), 5300000n);
  assert.equal(measure('1 m 3 cm 4 mm'), 1034n);
  assert.equal(measure('2 h 45 min', 'time'), 9900n);
  assert.equal(measure('2h45m', 'time'), 9900n);
  assert.equal(measure('1 d 2 hrs 3 mins 4 secs', 'time'), 93784n);
  assert.equal(measure('₹12 50 paise', 'money'), 1250n);
  assert.equal(measure('Rs. 12.50', 'money'), 1250n);
  assert.equal(measure('rs 12 50 p', 'money'), 1250n);
  assert.equal(measure('₹१२ ५० paise', 'money'), 1250n); // Devanagari digits
  assert.equal(measure('3 kg 250 g', 'mass'), 3250000n);
  assert.equal(measure('1 t 2 q 3 kg', 'mass'), 1203000000n);
  assert.equal(measure('4 l 500 ml', 'capacity'), 4500n);
  assert.equal(measure("5'10\"", 'feet'), 70n);
  assert.equal(measure('1 yd 2 ft 3 in', 'feet'), 63n);
  assert.equal(measure('2 lb 8 oz', 'pounds'), 40n);
});

test('lib measures: mistakes get a helpful message', () => {
  const bad = (text, pattern, system = 'length') => assert.throws(() => measure(text, system), pattern);
  bad('5 kg', /"kg" is not a unit of Length km-m-cm-mm \(use km, m, cm, mm\)/);
  bad('5', /write a unit after 5, for example 5 km/);
  bad('km', /write a number before "km"/);
  bad('', /enter a measure such as 5 km 300 m/);
  bad('5 km #', /unexpected "#"/);
  bad('0.5 mm', /finer than 1 mm/);
  bad('9999999999999 km', /at most 1,000,000,000,000/);
  bad('₹ 5', /"₹" is not a unit of Length/, 'length');
  assert.throws(() => parseFactor('2.5'), /whole number from 1 to 1,000,000/);
  assert.throws(() => parseFactor('0'), /whole number/);
  assert.throws(() => parseFactor('3 km'), /whole number/);
  assert.equal(parseFactor('1,000'), 1000n);
});

test('lib measures: splitting and writing back mixed units', () => {
  assert.deepEqual(split(8150000n, SYSTEMS.length), [8n, 150n, 0n, 0n]);
  assert.equal(measureText([8n, 150n, 0n, 0n], SYSTEMS.length), '8 km 150 m');
  assert.equal(measureText([0n, 0n, 0n, 0n], SYSTEMS.length), '0 mm');
  assert.equal(measureText([12n, 50n], SYSTEMS.money), '₹12 50 paise');
  assert.equal(measureText([0n, 5n], SYSTEMS.money), '5 paise');
});

test('lib measures: textbook sums, differences, products and quotients', () => {
  const say = (o) => {
    const r = calculate(o);
    return measureText(r.counts, SYSTEMS[o.system]);
  };
  assert.equal(say({ system: 'length', op: 'add', a: '5 km 300 m', b: '2 km 850 m' }), '8 km 150 m');
  assert.equal(say({ system: 'mass', op: 'add', a: '3 kg 250 g', b: '2 kg 800 g' }), '6 kg 50 g');
  assert.equal(say({ system: 'money', op: 'add', a: '₹12 50 paise', b: '₹7 75 paise' }), '₹20 25 paise');
  assert.equal(say({ system: 'time', op: 'add', a: '2 h 45 min', b: '3 h 30 min' }), '6 h 15 min');
  assert.equal(say({ system: 'time', op: 'sub', a: '5 h 20 min', b: '2 h 45 min' }), '2 h 35 min');
  assert.equal(say({ system: 'length', op: 'sub', a: '8 km 150 m', b: '2 km 850 m' }), '5 km 300 m');
  assert.equal(say({ system: 'capacity', op: 'mul', a: '4 L 500 mL', b: '3' }), '13 L 500 mL');
  assert.equal(say({ system: 'mass', op: 'div', a: '12 kg 600 g', b: '4' }), '3 kg 150 g');
  assert.equal(say({ system: 'time', op: 'rewrite', a: '3 h 125 min' }), '5 h 5 min');
  assert.equal(say({ system: 'mass', op: 'rewrite', a: '2.5 kg' }), '2 kg 500 g');
  assert.equal(say({ system: 'feet', op: 'add', a: "5'10\"", b: '2 ft 7 in' }), '2 yd 2 ft 5 in');
  assert.equal(say({ system: 'pounds', op: 'mul', a: '1 lb 9 oz', b: '5' }), '7 lb 13 oz'); // 25 oz × 5 = 125 oz
  const d = calculate({ system: 'length', op: 'div', a: '5 km 300 m', b: '7' });
  assert.equal(measureText(d.counts, SYSTEMS.length), '757 m 14 cm 2 mm');
  assert.equal(d.remainder, 6n);
  assert.equal(d.total * 7n + d.remainder, 5300000n); // quotient × 7 + remainder = A
  assert.throws(() => calculate({ system: 'length', op: 'sub', a: '1 km', b: '2 km' }), /A is smaller than B/);
  assert.throws(() => calculate({ system: 'length', op: 'add', a: '1 km', b: ' ' }), /Enter measure B/);
});

test('lib measures: the column working always agrees with the total, for every operation', () => {
  let seed = 11;
  const next = (n) => (seed = (seed * 48271) % 2147483647) % n;
  const text = (sys) => sys.units.map(([s]) => `${next(2000)} ${s}`).join(' ');
  for (const [system, sys] of Object.entries(SYSTEMS)) {
    for (let i = 0; i < 60; i++) {
      const [a, b] = [text(sys), text(sys)];
      const [ta, tb] = [measure(a, system), measure(b, system)];
      assert.equal(calculate({ system, op: 'add', a, b }).total, ta + tb);
      assert.equal(measureText(calculate({ system, op: 'add', a, b }).counts, sys), measureText(split(ta + tb, sys), sys), `${a} + ${b}`);
      const [hi, lo] = ta >= tb ? [a, b] : [b, a];
      const sub = calculate({ system, op: 'sub', a: hi, b: lo });
      assert.deepEqual(sub.counts, split(sub.total, sys), `${hi} − ${lo}`);
      const k = String(1 + next(50));
      const mul = calculate({ system, op: 'mul', a, b: k });
      assert.deepEqual(mul.counts, split(ta * BigInt(k), sys), `${a} × ${k}`);
      const div = calculate({ system, op: 'div', a, b: k });
      assert.deepEqual(div.counts, split(ta / BigInt(k), sys), `${a} ÷ ${k}`);
      assert.equal(div.remainder, ta % BigInt(k));
      assert.deepEqual(calculate({ system, op: 'rewrite', a }).counts, split(ta, sys));
    }
  }
});

test('compound-measures-calculator: defaults add 5 km 300 m and 2 km 850 m with the carry shown', () => {
  const o = out('compound-measures-calculator');
  assert.deepEqual([o.rows[0].label, o.rows[0].value], ['Result', '8 km 150 m']);
  assert.equal(o.rows[0].hint, '5 km 300 m + 2 km 850 m');
  assert.equal(rows('compound-measures-calculator')['Result as a decimal in km'], 8.15);
  assert.equal(rows('compound-measures-calculator')['Total in m'], 8150);
  assert.deepEqual(o.table.head, ['Unit', 'A', 'B', 'Working', 'Result']);
  assert.deepEqual(o.table.rows[0], ['km', 5, 2, '5 + 2 + 1 carried = 8', 8]);
  assert.deepEqual(o.table.rows[1], ['m', 300, 850, '300 + 850 = 1150 → 150, carry 1 km', 150]);
  assert.equal(o.note, 'Conversion ladder: 1 km = 1000 m · 1 m = 100 cm · 1 cm = 10 mm');
});

test('compound-measures-calculator: subtraction shows the borrow, division shows the remainder', () => {
  const sub = out('compound-measures-calculator', { op: 'sub', a: '8 km 150 m', b: '2 km 850 m' });
  assert.equal(sub.rows[0].value, '5 km 300 m');
  assert.equal(sub.table.rows[1][3], 'borrow 1 km = 1000 m: 150 + 1000 − 850 = 300');
  const div = out('compound-measures-calculator', { op: 'div', b: '7' });
  assert.equal(div.rows[0].value, '757 m 14 cm 2 mm');
  assert.deepEqual(div.rows.at(-1).value, '6 mm');
  assert.deepEqual(div.table.head, ['Unit', 'A', 'Working', 'Result']);
  assert.equal(div.table.rows[1][2], '(5 km = 5000 m) 5300 ÷ 7 = 757 remainder 1 m');
  assert.equal(rows('compound-measures-calculator', { op: 'div', b: '5' })['Remainder'], 'None');
});

test('compound-measures-calculator: money, time and rewriting read naturally', () => {
  const money = rows('compound-measures-calculator', { system: 'money', a: '₹12 50 paise', b: 'Rs. 7.75' });
  assert.equal(money['Result'], '₹20 25 paise');
  assert.equal(money['Result as a decimal in ₹'], 20.25);
  assert.equal(rows('compound-measures-calculator', { system: 'time', a: '2 h 45 min', b: '3 h 30 min' })['Result as a decimal in h'], 6.25);
  const rewrite = out('compound-measures-calculator', { op: 'rewrite', a: '8150 m', b: 'ignored' });
  assert.equal(rewrite.rows[0].value, '8 km 150 m');
  assert.deepEqual(rewrite.table.head, ['Unit', 'Working', 'Result']);
  assert.equal(rewrite.table.rows[0][1], '8150 m ÷ 1000 = 8 remainder 150 m');
  assert.equal(run(tool('compound-measures-calculator'), { op: 'rewrite', b: '' }).ok, true); // B is not needed
});

test('compound-measures-calculator: wrong units, negative answers and bad multipliers are explained', () => {
  fails('compound-measures-calculator', { a: '5 kg' }, /"kg" is not a unit of Length/);
  fails('compound-measures-calculator', { op: 'sub', a: '1 km', b: '2 km' }, /A is smaller than B/);
  fails('compound-measures-calculator', { op: 'mul', b: '2.5' }, /whole number from 1 to 1,000,000/);
  fails('compound-measures-calculator', { op: 'div', b: '0' }, /whole number from 1 to 1,000,000/);
  fails('compound-measures-calculator', { a: 'x'.repeat(61) }, /too long/);
});

// ---- matrix-adjoint-cofactor ----

const mat = (text) => parseMatrix(text, 'M');
const show = (M) => M.map((r) => r.map(String));
const randomMatrix = (rand, n, spread = 7) => Array.from({ length: n }, () => Array.from({ length: n }, () => new Frac(BigInt(Math.floor(rand() * (2 * spread + 1)) - spread))));
const seeded = (seed) => () => (seed = (seed * 48271) % 2147483647) / 2147483647;

// Independent check: Laplace expansion along the first row on plain BigInt matrices.
const laplace = (M) => (M.length === 1 ? M[0][0] : M[0].reduce((s, x, j) => s + (j % 2 ? -1n : 1n) * x * laplace(M.slice(1).map((r) => r.filter((_, c) => c !== j))), 0n));

test('lib matrix: the NCERT adjoint examples agree with hand calculation', () => {
  const r = adjointReport(mat('2 -1 3\n0 4 1\n5 2 -2'));
  assert.equal(String(r.det), '-85');
  assert.deepEqual(show(r.adj), [['-10', '4', '-13'], ['5', '-19', '-2'], ['-20', '-9', '8']]);
  assert.deepEqual(show(r.cof), [['-10', '5', '-20'], ['4', '-19', '-9'], ['-13', '-2', '8']]);
  assert.deepEqual(show(r.minors), [['-10', '-5', '-20'], ['-4', '-19', '9'], ['-13', '2', '8']]);
  const e = adjointReport(mat('1 -1 2\n2 3 5\n-2 0 1')); // Exercise 4.5: |A| = 27
  assert.equal(String(e.det), '27');
  assert.deepEqual(show(e.adj), [['3', '1', '-11'], ['-12', '5', '-1'], ['6', '2', '5']]);
  assert.deepEqual(show(adjointReport(mat('1 2 3\n0 2 4\n0 0 5')).inverse), [['1', '-1', '1/5'], ['0', '1/2', '-2/5'], ['0', '0', '1/5']]);
});

test('lib matrix: a 2 × 2 adjoint swaps the diagonal and negates the other two entries', () => {
  const r = adjointReport(mat('1 2\n3 4'));
  assert.deepEqual(show(r.adj), [['4', '-2'], ['-3', '1']]);
  assert.deepEqual(show(r.inverse), [['-2', '1'], ['3/2', '-1/2']]);
  const singular = adjointReport(mat('2 3\n-4 -6')); // NCERT Class 12: A·adj A = O
  assert.equal(singular.inverse, null);
  assert.deepEqual(show(singular.adj), [['-6', '-3'], ['4', '2']]);
  assert.deepEqual(show(singular.product), [['0', '0'], ['0', '0']]);
  assert.ok(singular.productOk && singular.detAdj.cmp(singular.detAdjExpected) === 0, '|adj A| = |A|^(n−1) = 0^1');
});

test('lib matrix: A·adj A = |A|·I, |adj A| = |A|ⁿ⁻¹ and adj(adj A) = |A|ⁿ⁻²·A hold for random matrices of every size, singular ones included', () => {
  const rand = seeded(42);
  for (let n = 2; n <= 5; n++) {
    for (let k = 0; k < 12; k++) {
      const A = randomMatrix(rand, n, k < 4 ? 1 : 7);
      const r = adjointReport(A);
      assert.equal(r.det.n, laplace(A.map((row) => row.map((x) => x.n))), `|A| for ${n}×${n} #${k}`);
      assert.ok(r.productOk, `A·adj A ${n}×${n} #${k}`);
      assert.equal(r.detAdj.cmp(r.detAdjExpected), 0, `|adj A| ${n}×${n} #${k}`);
      assert.deepEqual(show(r.adjAdj), show(r.adjAdjExpected), `adj(adj A) ${n}×${n} #${k}`);
      if (r.inverse) assert.deepEqual(show(r.inverse.map((row) => row.map((x) => x.mul(r.det)))), show(r.adj));
    }
  }
});

test('lib matrix: minors and cofactors have the checkerboard sign', () => {
  const { minors, cof } = cofactorSet(mat('1 2 3\n4 5 6\n7 8 10'));
  assert.deepEqual(show(minors), [['2', '-2', '-3'], ['-4', '-11', '-6'], ['-3', '-6', '-3']]);
  assert.deepEqual(show(cof), [['2', '2', '-3'], ['4', '-11', '6'], ['-3', '6', '-3']]);
  assert.equal(String(det(mat('1 2 3\n4 5 6\n7 8 10'))), '-3');
});

test('lib matrix: parsing asks for a square matrix of 2 × 2 to 5 × 5 and helpful column vectors', () => {
  assert.throws(() => parseSquare('1 2 3\n4 5 6'), /must be square but it is 2×3/);
  assert.throws(() => parseSquare('7'), /at least 2×2/);
  assert.throws(() => parseSquare(Array(6).fill('1 1 1 1 1 1').join('\n')), /at most 5 rows/);
  assert.throws(() => parseSquare('1 2\n3 x'), /not a number or fraction/);
  assert.deepEqual(parseSquare('1/2, 0.25\n-1 3').map((r) => r.map(String)), [['1/2', '1/4'], ['-1', '3']]);
  assert.deepEqual(parseColumn('1\n2\n3', 3).map(String), ['1', '2', '3']);
  assert.deepEqual(parseColumn('1 2 3', 3).map(String), ['1', '2', '3']);
  assert.throws(() => parseColumn('1\n2', 3), /needs 3 entries/);
  assert.throws(() => parseColumn('1 2\n3 4', 2), /needs 2 entries/);
  assert.throws(() => parseColumn('  ', 3), /Enter column B/);
});

test('lib matrix: special matrices are recognised exactly', () => {
  const t = (text) => typeReport(mat(text));
  assert.ok(t('1 2\n2 5').symmetric && !t('1 2\n2 5').skew);
  assert.ok(t('0 -1\n1 0').skew && t('0 -1\n1 0').orthogonal, 'rotation by 90°');
  assert.ok(t('3/5 4/5\n-4/5 3/5').orthogonal && !t('3/5 4/5\n-4/5 3/5').symmetric);
  assert.ok(!t('1 1\n0 1').orthogonal);
  assert.ok(t('2 -2 -4\n-1 3 4\n1 -2 -3').idempotent, 'a classic idempotent matrix');
  assert.ok(t('4 3 3\n-1 0 -1\n-4 -4 -3').involutory, 'a classic involutory matrix');
  assert.equal(t('1 -1\n1 -1').nilpotent, 2);
  assert.equal(t('0 1 0\n0 0 1\n0 0 0').nilpotent, 3);
  assert.equal(t('1 1\n0 1').nilpotent, 0);
  assert.equal(nilpotentIndex(mat('0 1 0 0\n0 0 1 0\n0 0 0 1\n0 0 0 0')), 4);
  const d = t('3 0 0\n0 3 0\n0 0 3');
  assert.ok(d.diagonal && d.scalar && d.upper && d.lower && !d.identity);
  assert.ok(t('1 0\n0 1').identity && t('0 0\n0 0').zero && t('0 0\n0 0').nilpotent === 1);
  const up = t('1 2 3\n0 4 5\n0 0 6');
  assert.ok(up.upper && !up.lower && !up.diagonal);
  assert.deepEqual([String(up.trace), up.rank, String(up.det)], ['11', 3, '24']);
  assert.equal(t('1 2\n2 4').rank, 1);
});

test('lib matrix: A = P + Q with P symmetric and Q skew-symmetric', () => {
  const A = mat('1 2 5\n3 4 -1\n0 6 2');
  const { P, Q } = symmetricParts(A);
  assert.deepEqual(show(P), [['1', '5/2', '5/2'], ['5/2', '4', '5/2'], ['5/2', '5/2', '2']]);
  assert.deepEqual(show(Q), [['0', '-1/2', '5/2'], ['1/2', '0', '-7/2'], ['-5/2', '7/2', '0']]);
  assert.deepEqual(show(P.map((row, i) => row.map((x, j) => x.add(Q[i][j])))), show(A));
  const sym = typeReport(P);
  const skew = typeReport(Q);
  assert.ok(sym.symmetric && skew.skew);
});

test('lib matrix: AX = B by the inverse, and the rank test when A is singular', () => {
  const A = mat('2 3 3\n1 -2 1\n3 -1 -2');
  const s = solveByInverse(A, parseColumn('5\n-4\n3', 3));
  assert.deepEqual(s.X.map(String), ['1', '2', '-1']); // NCERT Class 12 ch. 4: x = 1, y = 2, z = −1
  assert.ok(s.unique && s.check);
  assert.equal(String(s.det), '40');
  const frac = solveByInverse(mat('2 1\n1 3'), [new Frac(1n), new Frac(1n)]);
  assert.deepEqual(frac.X.map(String), ['2/5', '1/5']);
  const same = solveByInverse(mat('1 2\n2 4'), parseColumn('3 6', 2));
  assert.deepEqual([same.unique, same.consistent, same.rankA, same.rankAB], [false, true, 1, 1]);
  const clash = solveByInverse(mat('1 2\n2 4'), parseColumn('3 7', 2));
  assert.deepEqual([clash.unique, clash.consistent, clash.rankA, clash.rankAB], [false, false, 1, 2]);
});

test('matrix-adjoint-cofactor: the default shows |A| = −85, the adjoint, the inverse and the checks', () => {
  const o = out('matrix-adjoint-cofactor');
  assert.equal(o.rows[0].label, 'Determinant |A|');
  const r = rows('matrix-adjoint-cofactor');
  assert.equal(r['Determinant |A|'], -85);
  assert.equal(r['Adjoint adj A'], '-10 4 -13; 5 -19 -2; -20 -9 8');
  assert.equal(r['Cofactors [Cᵢⱼ]'], '-10 5 -20; 4 -19 -9; -13 -2 8');
  assert.equal(r['Minors [Mᵢⱼ]'], '-10 -5 -20; -4 -19 9; -13 2 8');
  assert.equal(r['Inverse A⁻¹'], '2/17 -4/85 13/85; -1/17 19/85 2/85; 4/17 9/85 -8/85');
  assert.equal(r['Check A·(adj A) = |A|·I'], 'Yes');
  assert.equal(r['Check |adj A| = |A|²'], 'Yes');
  assert.equal(r['Check adj(adj A) = |A|·A'], 'Yes');
  assert.deepEqual(o.table.head, ['Matrix', 'Row', 'Col 1', 'Col 2', 'Col 3']);
  assert.equal(o.table.rows.length, 12);
  assert.deepEqual(o.table.rows[6], ['Adjoint adj A', 1, '-10', '4', '-13']);
});

test('matrix-adjoint-cofactor: a singular matrix has an adjoint but no inverse; 2 × 2 labels read naturally', () => {
  const r = rows('matrix-adjoint-cofactor', { a: '1 2\n2 4' });
  assert.equal(r['Determinant |A|'], 0);
  assert.equal(r['Adjoint adj A'], '4 -2; -2 1');
  assert.equal(r['Inverse A⁻¹'], 'None: A is singular');
  assert.equal(r['Check |adj A| = |A|'], 'Yes');
  assert.equal(r['Check adj(adj A) = A'], 'Yes');
  assert.equal(out('matrix-adjoint-cofactor', { a: '1 2\n2 4' }).table.rows.length, 6, 'no inverse block');
  assert.equal(rows('matrix-adjoint-cofactor', { a: '1/2 1/3\n1/4 1/5' })['Determinant |A|'], '1/60');
});

test('matrix-adjoint-cofactor: a 5 × 5 matrix works with exact big numbers', () => {
  const big = '1e20 1 0 0 0\n0 1e20 1 0 0\n0 0 1e20 1 0\n0 0 0 1e20 1\n1 0 0 0 1e20';
  const o = out('matrix-adjoint-cofactor', { a: big });
  assert.equal(o.rows[0].value, `1${'0'.repeat(99)}1`, '|A| = (10²⁰)⁵ + 1 for the cyclic matrix 10²⁰·I + P');
  assert.equal(o.table.rows.length, 20);
});

test('matrix-adjoint-cofactor: type and properties', () => {
  const r = rows('matrix-adjoint-cofactor', { mode: 'type', a: '0 -1\n1 0' });
  assert.equal(r['Types that apply'], 'skew-symmetric, orthogonal');
  assert.equal(r['Symmetric (A = Aᵀ)?'], 'No');
  assert.equal(r['Orthogonal (A·Aᵀ = I)?'], 'Yes');
  assert.equal(r['Determinant |A|'], 1);
  assert.equal(r['Rank'], 2);
  assert.equal(rows('matrix-adjoint-cofactor', { mode: 'type', a: '1 -1\n1 -1' })['Nilpotent (Aᵏ = O)?'], 'Yes: A² = O');
  assert.equal(rows('matrix-adjoint-cofactor', { mode: 'type' })['Types that apply'], 'None of the special types');
  assert.equal(rows('matrix-adjoint-cofactor', { mode: 'type', a: '2 0\n0 2' })['Types that apply'], 'symmetric, diagonal, scalar');
  assert.equal(rows('matrix-adjoint-cofactor', { mode: 'type', a: '1 2 3\n0 4 5\n0 0 6' })['Triangular?'], 'Yes: upper triangular');
  assert.deepEqual(out('matrix-adjoint-cofactor', { mode: 'type' }).table.rows.length, 12);
});

test('matrix-adjoint-cofactor: symmetric and skew-symmetric parts', () => {
  const r = rows('matrix-adjoint-cofactor', { mode: 'parts', a: '1 2\n3 4' });
  assert.equal(r['Symmetric part P = ½(A + Aᵀ)'], '1 5/2; 5/2 4');
  assert.equal(r['Skew-symmetric part Q = ½(A − Aᵀ)'], '0 -1/2; 1/2 0');
  assert.equal(r['Check A = P + Q'], 'Yes');
});

test('matrix-adjoint-cofactor: solving AX = B, singular systems and bad columns', () => {
  const o = out('matrix-adjoint-cofactor', { mode: 'solve', a: '2 3 3\n1 -2 1\n3 -1 -2', b: '5\n-4\n3' });
  assert.equal(o.rows[0].value, '(1, 2, -1)');
  assert.deepEqual(o.rows.slice(1, 4).map((r) => r.value), [1, 2, -1]);
  assert.equal(o.rows.at(-1).value, 'Yes');
  assert.deepEqual(o.table.rows, [['x₁', '40', '1'], ['x₂', '80', '2'], ['x₃', '-40', '-1']]);
  assert.equal(rows('matrix-adjoint-cofactor', { mode: 'solve' })['Determinant |A|'], -85, 'the default B has three entries');
  assert.equal(rows('matrix-adjoint-cofactor', { mode: 'solve', a: '1 2\n2 4', b: '3\n6' }).Solution, 'Infinitely many solutions');
  assert.equal(rows('matrix-adjoint-cofactor', { mode: 'solve', a: '1 2\n2 4', b: '3\n7' }).Solution, 'No solution');
  fails('matrix-adjoint-cofactor', { mode: 'solve', a: '1 2\n3 4' }, /Column B needs 2 entries/);
  fails('matrix-adjoint-cofactor', { mode: 'solve', b: '' }, /Enter column B/);
  assert.ok(run(tool('matrix-adjoint-cofactor'), { b: 'ignored outside the solving mode' }).ok);
});

test('matrix-adjoint-cofactor: mistakes in the matrix are explained', () => {
  fails('matrix-adjoint-cofactor', { a: '1 2 3\n4 5 6' }, /must be square but it is 2×3/);
  fails('matrix-adjoint-cofactor', { a: '5' }, /at least 2×2/);
  fails('matrix-adjoint-cofactor', { a: '1 2\n3' }, /same number of entries/);
  fails('matrix-adjoint-cofactor', { a: '1 2\n3 four' }, /not a number or fraction/);
  fails('matrix-adjoint-cofactor', { a: 'x'.repeat(601) }, /too long/);
});

// ---- factorise-polynomial-steps ----

const factored = (src) => factorPolynomial(parsePolynomial(src));
const keyOf = (cs) => cs.join();
const igcd = (a, b) => (b ? igcd(b, a % b) : Math.abs(a));
const picker = (seed) => {
  const rand = seeded(seed);
  return (n) => Math.floor(rand() * n);
};

test('lib factor: textbook factorisations (NCERT Class 8-10)', () => {
  for (const [src, display] of [
    ['x^2 + 5x + 6', '(x + 2)(x + 3)'],
    ['x^2 - 5x + 6', '(x − 2)(x − 3)'],
    ['x^2 - x - 6', '(x − 3)(x + 2)'],
    ['6x^2 + 5x - 6', '(2x + 3)(3x − 2)'],
    ['12x^2 + 7x + 1', '(4x + 1)(3x + 1)'],
    ['3x^2 - 10x + 8', '(3x − 4)(x − 2)'],
    ['x^2 - 9', '(x − 3)(x + 3)'],
    ['4x^2 - 25', '(2x − 5)(2x + 5)'],
    ['4x^2 + 12x + 9', '(2x + 3)²'],
    ['x^2 - 6x + 9', '(x − 3)²'],
    ['x^3 - 6x^2 + 11x - 6', '(x − 1)(x − 2)(x − 3)'],
    ['2x^3 - 3x^2 - 3x + 2', '(2x − 1)(x − 2)(x + 1)'],
    ['8x^3 + 27', '(2x + 3)(4x² − 6x + 9)'],
    ['x^3 - 8', '(x − 2)(x² + 2x + 4)'],
    ['x^4 - 16', '(x − 2)(x + 2)(x² + 4)'],
    ['x^4 - x^3 - 3x^2 + 5x - 2', '(x − 1)³(x + 2)'],
    ['x^6 - 64', '(x − 2)(x + 2)(x² + 2x + 4)(x² − 2x + 4)'],
    ['x^8 - 1', '(x − 1)(x + 1)(x² + 1)(x⁴ + 1)'],
    ['2x^2 + 4x + 2', '2(x + 1)²'],
    ['x^3 - 4x', 'x(x − 2)(x + 2)'],
    ['-x^2 + 5x - 6', '−(x − 2)(x − 3)'],
    ['6x^3 + 9x^2 - 6x', '3x(x + 2)(2x − 1)'],
    ['(x + 1)(x - 2)(x + 3)', '(x + 1)(x + 3)(x − 2)'],
    ['2x + 4', '2(x + 2)'],
    ['5x', '5x'],
    ['x^3', 'x³'],
  ]) {
    const r = factored(src);
    assert.equal(r.display, display, src);
    assert.ok(r.check, `${src}: the factors must multiply back`);
  }
});

test('lib factor: sophie germain and cyclotomic quartics split into quadratics, true irreducibles are recognised', () => {
  assert.equal(factored('x^4 + 4').display, '(x² − 2x + 2)(x² + 2x + 2)');
  assert.equal(factored('x^4 + x^2 + 1').display, '(x² − x + 1)(x² + x + 1)');
  assert.equal(factored('4x^4 + 1').display, '(2x² − 2x + 1)(2x² + 2x + 1)');
  for (const src of ['x^2 + 1', 'x^2 - 2', 'x^2 + x + 1', 'x^3 - 2', 'x^3 + x + 1', 'x^4 + 1', 'x^4 - x^2 + 1', 'x^4 + x^3 + x^2 + x + 1', 'x^5 - x - 1']) {
    const r = factored(src);
    assert.ok(r.check, src);
    assert.equal(r.unsure.length, 0, `${src} is fully decided`);
    assert.ok(r.irreducible.length > 0, `${src}: has an irreducible factor of degree 2 or more`);
  }
  assert.equal(factored('x^2 + 1').display, 'x² + 1');
  assert.equal(factored('x^4 + 1').display, 'x⁴ + 1');
  assert.equal(factored('x^5 - 1').display, '(x − 1)(x⁴ + x³ + x² + x + 1)');
});

test('lib factor: degree 6 or more with no rational root or quadratic factor is flagged, never called irreducible', () => {
  for (const src of ['x^6 + x^3 + 1', 'x^7 - 1', '720720x^8 + 1']) {
    const r = factored(src);
    assert.ok(r.check, src);
    assert.ok(r.unsure.length > 0, `${src} should be flagged`);
  }
  assert.deepEqual(factored('x^6 + x^3 + 1').irreducible, []);
});

test('lib factor: the middle-term working matches the worked example', () => {
  const r = factored('6x^2 + 5x - 6');
  assert.deepEqual(r.steps, [
    ['Find two numbers', 'ac = 6 × (−6) = −36 and b = 5, so the numbers are 9 and −4'],
    ['Split the middle term', '6x² + 9x − 4x − 6 = 3x(2x + 3) − 2(2x + 3)'],
    ['Common bracket', '= (2x + 3)(3x − 2)'],
    ['Result', '6x² + 5x − 6 = (2x + 3)(3x − 2)'],
  ]);
  assert.deepEqual(r.methods, ['Splitting the middle term']);
  assert.equal(factored('x^2 - x - 6').steps[1][1], 'x² − 3x + 2x − 6 = x(x − 3) + 2(x − 3)');
  assert.equal(factored('x^2 + 5x + 6').steps[1][1], 'x² + 2x + 3x + 6 = x(x + 2) + 3(x + 2)');
  assert.equal(factored('2x^2 + x - 1').steps[1][1], '2x² + 2x − x − 1 = 2x(x + 1) − 1(x + 1)');
});

test('lib factor: identities and the factor theorem show their working', () => {
  assert.deepEqual(factored('4x^2 - 9').steps[0], ['Identity a² − b²', '4x² − 9 = (2x)² − 3² = (2x − 3)(2x + 3)']);
  assert.deepEqual(factored('x^4 - 16').steps[0], ['Identity a² − b²', 'x⁴ − 16 = (x²)² − 4² = (x² − 4)(x² + 4)']);
  assert.deepEqual(factored('4x^2 + 12x + 9').steps[0], ['Identity (a ± b)²', '4x² + 12x + 9 = (2x)² + 2 × 2x × 3 + 3² = (2x + 3)²']);
  assert.deepEqual(factored('9x^2 - 12x + 4').steps[0], ['Identity (a ± b)²', '9x² − 12x + 4 = (3x)² − 2 × 3x × 2 + 2² = (3x − 2)²']);
  assert.deepEqual(factored('8x^3 + 27').steps[0], ['Identity a³ ± b³', '8x³ + 27 = (2x)³ + 3³ = (2x + 3)(4x² − 6x + 9)']);
  assert.deepEqual(factored('x^3 - 8').steps[0], ['Identity a³ ± b³', 'x³ − 8 = x³ − 2³ = (x − 2)(x² + 2x + 4)']);
  const cubic = factored('x^3 - 6x^2 + 11x - 6').steps;
  assert.deepEqual(cubic.slice(0, 2), [
    ['Factor theorem', 'Possible rational roots: ± p ÷ q with p a factor of 6 and q a factor of 1. P(1) = 1 − 6 + 11 − 6 = 0, so (x − 1) is a factor'],
    ['Divide', 'Dividing by (x − 1) leaves x² − 5x + 6'],
  ]);
  assert.match(factored('2x^3 - 3x^2 - 3x + 2').steps[0][1], /P\(1\/2\) = 0, so \(2x − 1\) is a factor/);
  assert.equal(factored('3x^3 - 12x').steps[0][1], '3x³ − 12x = 3x(x² − 4)');
  assert.equal(factored('-x^2 + 5x - 6').steps[0][1], '−x² + 5x − 6 = −(x² − 5x + 6)');
  assert.match(factored('x^2 + 1').steps[0][1], /b² − 4ac = 0² − 4 × 1 × 1 = −4, which is negative/);
  assert.match(factored('x^2 - 2').steps[0][1], /= 8, which is not a perfect square/);
});

test('lib factor: rational zeros come from the linear factors, in order', () => {
  assert.deepEqual(factored('6x^2 + 5x - 6').zeros.map(String), ['-3/2', '2/3']);
  assert.deepEqual(factored('x^3 - 4x').zeros.map(String), ['-2', '0', '2']);
  assert.deepEqual(factored('x^2 + 1').zeros, []);
});

test('lib factor: random products of linear and irreducible quadratic factors are recovered exactly', () => {
  const pick = picker(20240611);
  const QUADS = [[1, 0, 1], [1, 1, 1], [1, -1, 1], [2, 0, 1], [-2, 0, 1], [2, 1, 1], [1, 0, 3], [-3, 0, 1], [-1, 1, 1], [-1, -1, 1], [1, 1, 3], [1, 0, 2]];
  for (let trial = 0; trial < 150; trial++) {
    const expected = [];
    for (let i = pick(4); i >= 0; i--) {
      if (pick(100) < 55) {
        const a = 1 + pick(3);
        const b = pick(13) - 6 || 1;
        const g = igcd(a, b);
        expected.push([b / g, a / g]);
      } else {
        expected.push(QUADS[pick(QUADS.length)]);
      }
    }
    if (expected.reduce((d, f) => d + f.length - 1, 0) > 8) continue;
    const content = [1, 2, 3, -1, -4][pick(5)];
    let product = [content];
    for (const f of expected) product = mul(product, f);
    const r = factorPolynomial(product);
    assert.ok(r.check, `${product}: check`);
    const got = r.factors.flatMap((f) => Array(f.mult).fill(keyOf(f.cs))).sort();
    assert.deepEqual(got, expected.map(keyOf).sort(), `factors of ${product}`);
    assert.equal(r.unsure.length, 0);
  }
});

test('lib factor: every factor is primitive with a positive leading coefficient, and divide() is exact', () => {
  const pick = picker(7);
  for (let trial = 0; trial < 200; trial++) {
    const cs = Array.from({ length: 2 + pick(6) }, () => pick(21) - 10);
    if (!cs[cs.length - 1]) continue;
    const r = factorPolynomial(cs);
    assert.ok(r.check, `${cs}`);
    for (const f of r.factors) {
      assert.ok(f.cs[f.cs.length - 1] > 0, `${f.cs}: leading coefficient`);
      assert.equal(f.cs.reduce(igcd, 0), 1, `${f.cs}: primitive`);
    }
  }
  assert.deepEqual(divide([-6, 11, -6, 1], [-1, 1]), [6, -5, 1]);
  assert.equal(divide([1, 0, 1], [-1, 1]), null);
  assert.equal(divide([2, 1], [1, 2]), null, 'quotients must have whole-number coefficients');
});

test('lib factor: factors reported as irreducible really have no rational root and no integer quadratic factor (brute force)', () => {
  const pick = picker(99);
  const dividesAll = (n) => range(1, Math.abs(n)).filter((d) => n % d === 0);
  const hasRoot = (cs) => dividesAll(cs[0]).some((p) => dividesAll(cs.at(-1)).some((d) => [1, -1].some((s) => {
    const x = new Frac(BigInt(s * p), BigInt(d));
    return cs.reduceRight((acc, c) => acc.mul(x).add(new Frac(BigInt(c))), new Frac(0n)).isZero();
  })));
  const hasQuadratic = (cs) => dividesAll(cs.at(-1)).some((a) => dividesAll(cs[0]).some((c) => [1, -1].some((sc) => range(-400, 400).some((b) => divide(cs, [sc * c, b, a]) !== null))));
  let checked = 0;
  for (let trial = 0; trial < 100; trial++) {
    const degree = 3 + pick(3);
    const cs = Array.from({ length: degree + 1 }, () => pick(11) - 5);
    if (!cs[degree] || !cs[0]) continue;
    const r = factorPolynomial(cs);
    assert.ok(r.check, `${cs}`);
    for (const f of r.irreducible.filter((g) => g.length > 3)) {
      checked++;
      assert.equal(hasRoot(f), false, `${f} has a rational root`);
      assert.equal(hasQuadratic(f), false, `${f} has an integer quadratic factor`);
    }
  }
  assert.ok(checked > 30, `only ${checked} higher-degree irreducible factors were checked`);
});

test('lib factor: input is parsed to whole-number coefficients, with helpful messages otherwise', () => {
  assert.deepEqual(parsePolynomial('(x+1)(x-2)'), [-2, -1, 1]);
  assert.deepEqual(parsePolynomial('X² − 5x + 6'), [6, -5, 1]);
  assert.deepEqual(parsePolynomial('2x^3 + x'), [0, 1, 0, 2]);
  assert.deepEqual(parsePolynomial('(x+0.1)(x+0.2)*100'), [2, 30, 100]);
  for (const [src, pattern] of [
    ['0', /zero polynomial/], ['x - x', /zero polynomial/], ['7', /degree 1 or more/], ['x^2/2 - 2', /whole-number/], ['0.5x + 1', /whole-number/],
    ['x^9 - 1', /up to degree 8/], ['1000001x + 1', /at most 1,000,000/], ['y^2 - 4', /Unknown name "y"/], ['x^2 +', /Incomplete/], ['sin(x)', /Not a polynomial/],
  ]) {
    assert.throws(() => parsePolynomial(src), pattern, src);
  }
});

test('factorise-polynomial-steps: the default shows the factors, method, check, zeros and the working table', () => {
  const o = out('factorise-polynomial-steps');
  const r = rows('factorise-polynomial-steps');
  assert.equal(o.rows[0].label, 'Factorised form');
  assert.equal(r['Factorised form'], '(2x + 3)(3x − 2)');
  assert.equal(r['Method used'], 'Splitting the middle term');
  assert.equal(r['Common factor taken out'], 'None');
  assert.equal(r['Check: factors multiplied out'], 'Yes');
  assert.equal(o.rows.find((x) => x.label === 'Check: factors multiplied out').hint, '(2x + 3)(3x − 2) = 6x² + 5x − 6');
  assert.equal(r['Rational zeros'], 'x = −3/2, x = 2/3');
  assert.deepEqual(o.table.head, ['Step', 'Working']);
  assert.equal(o.table.rows.length, 4);
  assert.deepEqual(o.table.rows[0], ['Find two numbers', 'ac = 6 × (−6) = −36 and b = 5, so the numbers are 9 and −4']);
});

test('factorise-polynomial-steps: common factors, irreducible factors and doubtful cases are reported', () => {
  const p = (text) => rows('factorise-polynomial-steps', { p: text });
  assert.equal(p('3x^3 + 6x^2 - 9x')['Factorised form'], '3x(x + 3)(x − 1)');
  assert.equal(p('3x^3 + 6x^2 - 9x')['Common factor taken out'], '3x');
  assert.equal(p('3x^3 + 6x^2 - 9x')['Method used'], 'Common factor, Splitting the middle term');
  assert.equal(p('x^3 - 1')['Cannot be factorised further'], 'x² + x + 1');
  assert.equal(p('x^2 + 4')['Method used'], 'Discriminant test');
  assert.equal(p('x^2 + 4')['Factorised form'], 'x² + 4');
  assert.equal(p('x + 3')['Method used'], 'None needed (already irreducible)');
  assert.equal(p('x^6 + x^3 + 1')['May factorise further'], 'x⁶ + x³ + 1');
  assert.equal(p('(x^2+1)(x^2+3)')['Cannot be factorised further'], 'x² + 1 and x² + 3');
  const o = out('factorise-polynomial-steps', { p: 'x^3 - 6x^2 + 11x - 6' });
  assert.equal(o.table.rows.at(-1)[1], 'x³ − 6x² + 11x − 6 = (x − 1)(x − 2)(x − 3)');
  assert.equal(rows('factorise-polynomial-steps', { p: 'x^3 - 6x^2 + 11x - 6' })['Rational zeros'], 'x = 1, x = 2, x = 3');
});

test('factorise-polynomial-steps: bad input is explained', () => {
  for (const [text, pattern] of [
    ['', /required/], ['abc', /Unknown name/], ['7', /degree 1 or more/], ['x^2/3', /whole-number/], ['x^20 + 1', /up to degree 8/], ['x'.repeat(101), /too long/], ['1, 2, 3', /Unexpected/],
  ]) fails('factorise-polynomial-steps', { p: text }, pattern);
});

// ---- proportion-properties-calculator ----

const prop = (raw) => rows('proportion-properties-calculator', raw);
const frac = (s) => Frac.parse(s);

test('lib proportion: fourth, third and mean proportionals match the textbook examples', () => {
  assert.equal(String(fourth(2, 3, 4)), '6');
  assert.equal(String(fourth(3, 5, 12)), '20');
  assert.equal(String(fourth(4, 6, 6)), '9');
  assert.equal(String(fourth(3, 7, 4)), '28/3');
  assert.equal(String(third(4, 6)), '9');
  assert.equal(String(third(9, 12)), '16');
  assert.equal(String(third(2, 3)), '9/2');
  assert.equal(String(fracSqrt(frac('36'))), '6');
  assert.equal(String(fracSqrt(frac('4/9'))), '2/3');
  assert.equal(String(fracSqrt(frac('0.0004'))), '1/50');
  assert.equal(fracSqrt(frac('24')), null);
  assert.equal(fracSqrt(frac('2/9')), null);
  assert.equal(String(fracSqrt(new Frac(10n ** 30n))), String(10n ** 15n));
});

test('lib proportion: all five rewritings are equivalent to a × d = b × c, with decimals exact', () => {
  const cases = [[4, 6, 6, 9], [2, 3, 4, 6], [7, 3, 14, 6], [0.1, 0.3, 0.2, 0.6], [3, 7, 4, 9], [5, 3, 7, 4], [1, 1, 2, 2], [5, 5, 3, 3]];
  const rand = seeded(11);
  for (let i = 0; i < 100; i++) cases.push(Array.from({ length: 4 }, () => 1 + Math.floor(rand() * 9)));
  for (const t of cases) {
    const proportion = frac(String(t[0])).mul(frac(String(t[3]))).cmp(frac(String(t[1])).mul(frac(String(t[2])))) === 0;
    const fs = forms(t.map((x) => Frac.from(x)));
    assert.equal(fs.length, 6);
    for (const f of fs) if (f.holds !== null) assert.equal(f.holds, proportion, `${f.name} for ${t}`);
    assert.equal(fs[0].holds, proportion);
  }
  const equal = forms([5, 5, 3, 3].map((x) => Frac.from(x)));
  assert.equal(equal[5].holds, null, 'componendo and dividendo needs a ≠ b');
  assert.equal(equal[4].holds, true, 'dividendo gives 0 = 0');
});

test('proportion-properties-calculator: the default tests 4 : 6 = 6 : 9', () => {
  const o = out('proportion-properties-calculator');
  assert.equal(o.rows[0].value, 'Yes');
  assert.equal(o.rows[0].hint, '4 : 6 = 6 : 9 because 4 × 9 = 36 = 6 × 6');
  const r = prop();
  assert.equal(r['Product of the extremes a × d'], 36);
  assert.equal(r['Product of the means b × c'], 36);
  assert.equal(r['a : b in lowest terms'], '2 : 3');
  assert.equal(r['c : d in lowest terms'], '2 : 3');
  assert.equal(r['Common ratio a ÷ b'], '2/3 (0.666667)');
  assert.deepEqual(o.table.head, ['Form', 'With the numbers', 'Left ratio', 'Right ratio', 'Equal?']);
  assert.deepEqual(o.table.rows.map((x) => x[0]), ['Given', 'Invertendo', 'Alternendo', 'Componendo', 'Dividendo', 'Componendo and dividendo']);
  assert.deepEqual(o.table.rows.map((x) => x[4]), Array(6).fill('Yes'));
  assert.deepEqual(o.table.rows[3].slice(1), ['(4 + 6) : 6 = (6 + 9) : 9', '5/3 (1.66667)', '5/3 (1.66667)', 'Yes']);
  assert.deepEqual(o.table.rows[5].slice(1), ['(4 + 6) : (4 − 6) = (6 + 9) : (6 − 9)', '−5', '−5', 'Yes']);
});

test('proportion-properties-calculator: numbers that are not in proportion say what d should be', () => {
  const o = out('proportion-properties-calculator', { a: '3', b: '7', c: '4', d: '9' });
  assert.equal(o.rows[0].value, 'No');
  assert.equal(o.rows[0].hint, '3 × 9 = 27 but 7 × 4 = 28');
  const r = prop({ a: '3', b: '7', c: '4', d: '9' });
  near(r['For a proportion d would have to be'], 28 / 3);
  assert.deepEqual(o.table.rows.map((x) => x[4]), Array(6).fill('No'));
  assert.equal(prop({ a: '0.1', b: '0.3', c: '0.2', d: '0.6' })['Is a : b = c : d a proportion?'], 'Yes');
  assert.equal(prop({ a: '1.5', b: '2', c: '3', d: '4' })['Is a : b = c : d a proportion?'], 'Yes');
});

test('proportion-properties-calculator: fourth, third and mean proportional', () => {
  const fourthOf = prop({ mode: 'fourth', a: '3', b: '5', c: '12' });
  assert.equal(fourthOf['Fourth proportional x'], 20);
  assert.equal(fourthOf.Working, 'x = b × c ÷ a = 5 × 12 ÷ 3 = 20');
  assert.equal(fourthOf.Proportion, '3 : 5 = 12 : 20');
  const exactFourth = out('proportion-properties-calculator', { mode: 'fourth', a: '3', b: '7', c: '4' });
  near(exactFourth.rows[0].value, 28 / 3);
  assert.equal(exactFourth.rows[0].hint, 'Exactly 28/3');
  assert.equal(exactFourth.table.rows[0][1], '3 : 7 = 4 : 28/3');
  assert.deepEqual(exactFourth.table.rows.map((x) => x[4]), Array(6).fill('Yes'));
  const thirdOf = out('proportion-properties-calculator', { mode: 'third', a: '9', b: '12' });
  assert.equal(thirdOf.rows[0].value, 16);
  assert.equal(thirdOf.rows[1].value, 'x = b² ÷ a = 12² ÷ 9 = 16');
  assert.equal(thirdOf.rows[2].value, '9 : 12 : 16');
  assert.equal(prop({ mode: 'third', a: '2', b: '3' })['Third proportional x'], 4.5);
  assert.deepEqual(out('proportion-properties-calculator', { mode: 'third', a: '2', b: '3' }).table.rows.map((x) => x[4]), Array(6).fill('Yes'));
  const mean = out('proportion-properties-calculator', { mode: 'mean', a: '4', b: '9' });
  assert.equal(mean.rows[0].value, 6);
  assert.equal(mean.rows[1].value, 'm = √(a × b) = √(4 × 9) = √36 = 6');
  assert.equal(mean.rows[2].value, '4 : 6 = 6 : 9');
  assert.deepEqual(mean.table.rows.map((x) => x[4]), Array(6).fill('Yes'));
  assert.equal(prop({ mode: 'mean', a: '0.01', b: '0.04' })['Mean proportional m'], 0.02);
  const irrational = out('proportion-properties-calculator', { mode: 'mean', a: '2', b: '3' });
  near(irrational.rows[0].value, Math.sqrt(6));
  assert.match(irrational.rows[0].hint, /Irrational/);
  assert.equal(irrational.rows[1].value, 'm = √(a × b) = √(2 × 3) = √6 ≈ 2.4494897');
  assert.equal(irrational.table, undefined);
});

test('proportion-properties-calculator: continued proportion needs b² = a × c', () => {
  const yes = prop({ mode: 'continued', a: '4', b: '6', c: '9' });
  assert.equal(yes['Are a, b, c in continued proportion?'], 'Yes');
  assert.equal(yes['b²'], 36);
  assert.equal(yes['a × c'], 36);
  assert.equal(yes['Common ratio b ÷ a'], '3/2 (1.5)');
  const no = out('proportion-properties-calculator', { mode: 'continued' });
  assert.equal(no.rows[0].value, 'No', 'the defaults 4, 6, 6 are not continued');
  assert.equal(no.rows[3].label, 'For a continued proportion c would have to be');
  assert.equal(no.rows[3].value, 9);
  assert.equal(no.table.rows.length, 6);
  assert.equal(prop({ mode: 'continued', a: '1', b: '2', c: '4' })['Common ratio b ÷ a'], '2');
});

test('proportion-properties-calculator: componendo and dividendo, including a = b and non-proportions', () => {
  const o = out('proportion-properties-calculator', { mode: 'cd' });
  assert.equal(o.rows[0].label, 'Componendo and dividendo');
  assert.equal(o.rows[0].value, '−5');
  assert.equal(prop({ mode: 'cd' }).Componendo, '5/3 (1.66667)');
  assert.equal(prop({ mode: 'cd' }).Dividendo, '−1/3 (−0.333333)');
  assert.equal(prop({ mode: 'cd', a: '7', b: '3', c: '14', d: '6' })['Componendo and dividendo'], '5/2 (2.5)');
  const same = prop({ mode: 'cd', a: '5', b: '5', c: '3', d: '3' });
  assert.equal(same['Componendo and dividendo'], 'Undefined');
  assert.equal(same.Dividendo, '0');
  assert.match(prop({ mode: 'cd', a: '5', b: '3', c: '7', d: '4' })['Componendo and dividendo'], /^4 ≠ 11\/3/);
});

test('proportion-properties-calculator: every number must be positive and at most 1,000,000,000,000', () => {
  fails('proportion-properties-calculator', { a: '0' }, /greater than 0/);
  fails('proportion-properties-calculator', { d: '-9' }, /greater than 0/);
  fails('proportion-properties-calculator', { b: '1e13' }, /at most/);
  fails('proportion-properties-calculator', { c: '' }, /Enter c for this option/);
  fails('proportion-properties-calculator', { d: '' }, /Enter d for this option/);
  fails('proportion-properties-calculator', { c: '', d: '', mode: 'cd' }, /Enter c and d for this option/);
  fails('proportion-properties-calculator', { mode: 'continued', c: '' }, /Enter c for this option/);
  assert.equal(prop({ mode: 'third', a: '2', b: '3', c: '', d: '' })['Third proportional x'], 4.5, 'c and d are not needed');
  assert.equal(prop({ mode: 'mean', a: '4', b: '9', c: '', d: '' })['Mean proportional m'], 6);
  assert.equal(prop({ mode: 'fourth', a: '3', b: '5', c: '12', d: '' })['Fourth proportional x'], 20, 'd is not needed');
  const big = out('proportion-properties-calculator', { mode: 'fourth', a: '1e-9', b: '1e12', c: '1e12' });
  assert.ok(Number.isFinite(big.rows[0].value));
});

// ---- shares-dividend-calculator ----

const shares = (raw) => rows('shares-dividend-calculator', raw);

test('lib shares: whole shares are exact for decimal prices and the brokerage is added to the market value', () => {
  assert.equal(buy(0.3, costOf(0.1, 0)).shares, 3, '0.3 ÷ 0.1 is exactly 3 although the doubles give 2.9999999999999996');
  assert.deepEqual(buy(25000, costOf(120, 0)), { shares: 208, left: 40 });
  assert.equal(costOf(120, 0.25).toNumber(), 120.3);
  assert.equal(costOf(100, 0).toNumber(), 100);
  near(buy(20000, costOf(125, 0.25)).left, 75.3125);
  assert.throws(() => buy(1e12, costOf(1e-9, 0)), /too many shares/);
});

test('shares-dividend-calculator: the default is 200 shares of 8% ₹100 at ₹120 for ₹24,000', () => {
  const o = out('shares-dividend-calculator');
  assert.equal(o.rows[0].label, 'Annual dividend');
  assert.equal(o.rows[0].value, 1600);
  const r = shares();
  assert.equal(r['Premium per share'], 20);
  assert.equal(r['Shares held'], 200);
  assert.equal(r['Investment including brokerage'], 24000);
  assert.equal(r['Dividend per share'], 8);
  near(r['Rate of return on the investment'], 6.6667, 1e-6);
  assert.deepEqual(o.table.head, ['Step', 'Working']);
  assert.deepEqual(o.table.rows.map((x) => x[1]), [
    '₹120 − ₹100 = ₹20 premium per share',
    '200 × ₹120 = ₹24,000',
    '8% of ₹100 = ₹8',
    '200 × ₹8 = ₹1,600',
    '₹1,600 ÷ ₹24,000 × 100 = 6.67%',
  ]);
});

test('shares-dividend-calculator: ICSE worked examples (discount, par, brokerage, whole shares)', () => {
  const sh = (raw) => shares({ find: 'shares', ...raw });
  const a = sh({ inv: '20000', mv: '125', rate: '8' });
  assert.equal(a['Shares bought'], 160);
  assert.equal(a['Annual dividend'], 1280);
  near(a['Rate of return on the investment'], 6.4, 1e-9);
  assert.equal(sh({ inv: '25000' })['Shares bought'], 208);
  assert.equal(out('shares-dividend-calculator', { find: 'shares', inv: '25000' }).rows[0].hint, '₹40 is left over');
  const discount = shares({ mv: '80' });
  assert.equal(discount['Discount per share'], 20);
  assert.equal(discount['Investment including brokerage'], 16000);
  near(discount['Rate of return on the investment'], 10, 1e-9);
  const par = shares({ mv: '100' });
  assert.equal(par['Market value against face value'], 'At par');
  near(par['Rate of return on the investment'], 8, 1e-9);
  const brokerage = shares({ brk: '0.25' });
  near(brokerage['Cost of one share with brokerage'], 120.3);
  near(brokerage['Investment including brokerage'], 24060);
  near(brokerage['Rate of return on the investment'], (1600 / 24060) * 100, 1e-5);
  const withBrokerage = out('shares-dividend-calculator', { brk: '0.25' });
  assert.equal(withBrokerage.table.rows[1][1], '₹120 + 0.25% brokerage (₹0.30) = ₹120.30');
  assert.equal(withBrokerage.table.rows[2][1], '200 × ₹120.30 = ₹24,060');
  const odd = out('shares-dividend-calculator', { find: 'shares', inv: '20000', mv: '125', brk: '0.25' });
  assert.equal(odd.rows[0].value, 159);
  assert.equal(odd.table.rows[2][1], '₹20,000 ÷ ₹125.3125 = 159.601, so 159 whole shares and ₹75.3125 is left over');
});

test('shares-dividend-calculator: the dividend rate from the dividend received', () => {
  const r = out('shares-dividend-calculator', { find: 'rate', n: '250', mv: '100', div: '2500' });
  assert.equal(r.rows[0].label, 'Dividend rate');
  assert.equal(r.rows[0].value, 10);
  assert.equal(r.table.rows.find((x) => x[0] === 'Dividend rate')[1], '₹10 ÷ ₹100 × 100 = 10%');
  assert.equal(shares({ find: 'rate', n: '', inv: '24000', div: '1600' })['Dividend rate'], 8, 'the shares come from the amount invested');
  assert.equal(shares({ find: 'rate', n: '', inv: '24000', div: '1600' })['Shares held'], 200);
  assert.equal(shares({ find: 'rate', n: '40', div: '0' })['Dividend rate'], 0);
  near(shares({ find: 'rate', n: '200', fv: '10', mv: '12', div: '250' })['Dividend rate'], 12.5, 1e-9);
});

test('shares-dividend-calculator: a second share gives the same-money comparison', () => {
  const o = out('shares-dividend-calculator', { mv2: '125', rate2: '10' });
  const r = Object.fromEntries(o.rows.map((x) => [x.label, x.value]));
  assert.equal(r['Second share: shares bought with the same money'], 192);
  assert.equal(r['Second share: annual dividend'], 1920);
  assert.equal(r['Change in annual income'], 320);
  assert.equal(o.rows.find((x) => x.label === 'Change in annual income').hint, 'The second share gives more income');
  near(r['Second share: rate of return'], 8, 1e-9);
  assert.equal(r['Better rate of return'], 'The second share');
  assert.equal(o.table.rows.at(-1)[1], '₹1,920 − ₹1,600 = ₹320');
  const fewer = shares({ mv2: '150', rate2: '8', fv2: '100' });
  assert.equal(fewer['Second share: annual dividend'], 1280);
  assert.equal(fewer['Change in annual income'], -320);
  assert.equal(fewer['Better rate of return'], 'The first share');
  assert.equal(shares({ mv2: '150', rate2: '10' })['Better rate of return'], 'Both are equal');
  assert.equal(shares({ find: 'shares', inv: '24000', mv2: '125', rate2: '10', fv2: '50' })['Second share: annual dividend'], 960);
  assert.equal(shares({ find: 'rate', div: '1600', mv2: '125', rate2: '10' })['Change in annual income'], 320, 'the real dividend is compared');
  assert.equal('Change in annual income' in shares({ find: 'shares', rate: '', mv2: '125', rate2: '10' }), false, 'no income to compare when the rate is not given');
});

test('shares-dividend-calculator: missing or impossible inputs are explained', () => {
  fails('shares-dividend-calculator', { n: '' }, /Enter the number of shares held/);
  fails('shares-dividend-calculator', { rate: '' }, /Enter the dividend rate/);
  fails('shares-dividend-calculator', { find: 'shares', inv: '' }, /Enter the amount invested/);
  fails('shares-dividend-calculator', { find: 'shares', inv: '100' }, /less than the cost of one share \(₹120\)/);
  fails('shares-dividend-calculator', { find: 'rate' }, /Enter the annual dividend received/);
  fails('shares-dividend-calculator', { find: 'rate', n: '', inv: '' }, /number of shares held, or the amount invested/);
  fails('shares-dividend-calculator', { mv2: '125' }, /dividend rate of the second share/);
  fails('shares-dividend-calculator', { rate2: '10' }, /market value and the dividend rate of the second share/);
  fails('shares-dividend-calculator', { mv2: '125', rate2: '10', find: 'shares', inv: '100' }, /less than the cost of one share/);
  fails('shares-dividend-calculator', { fv: '0' }, /greater than 0/);
  fails('shares-dividend-calculator', { brk: '6' }, /at most 5/);
  fails('shares-dividend-calculator', { rate: '101' }, /at most 100/);
  fails('shares-dividend-calculator', { n: '2.5' }, /whole number/);
});

// ---- relations-functions-counter ----

const counts = (raw) => rows('relations-functions-counter', raw);
const asBig = (v) => BigInt(v);

test('lib relations: Bell numbers and onto counts agree with independent recurrences up to 30', () => {
  const choose = (n, k) => binomial(n, k);
  const bells = [1n];
  for (let n = 0; n < 30; n++) bells.push(Array.from({ length: n + 1 }, (_, k) => choose(n, k) * bells[k]).reduce((a, b) => a + b, 0n));
  for (let n = 0; n <= 30; n++) assert.equal(bell(n), bells[n], `B(${n})`);
  assert.equal(bell(20), 51724158235372n);
  assert.equal(bell(30), 846749014511809332450147n);
  // onto(m, n) = n × (onto(m − 1, n) + onto(m − 1, n − 1)), the recurrence for n! S(m, n)
  const surj = Array.from({ length: 31 }, () => Array(31).fill(0n));
  surj[0][0] = 1n;
  for (let m = 1; m <= 30; m++) for (let n = 1; n <= 30; n++) surj[m][n] = BigInt(n) * (surj[m - 1][n] + surj[m - 1][n - 1]);
  for (let m = 0; m <= 30; m++) for (let n = 0; n <= 30; n++) assert.equal(onto(m, n), surj[m][n], `onto(${m}, ${n})`);
  assert.deepEqual([onto(4, 3), onto(5, 2), onto(3, 3), onto(2, 3), onto(0, 0), onto(0, 2), onto(3, 0)], [36n, 30n, 6n, 0n, 1n, 0n, 0n]);
  assert.deepEqual([oneOne(3, 5), oneOne(5, 3), oneOne(0, 0), oneOne(0, 4), oneOne(4, 4)], [60n, 0n, 1n, 1n, 24n]);
  assert.equal(factorial(25), 15511210043330985984000000n);
  assert.deepEqual([binomial(5, 2), binomial(30, 15), binomial(4, 0), binomial(4, 4)], [10n, 155117520n, 1n, 1n]);
});

test('lib relations: counting by brute force on 0 to 3 elements agrees with the formulas', () => {
  for (let m = 0; m <= 3; m++) {
    const tally = { all: 0n, reflexive: 0n, symmetric: 0n, anti: 0n, both: 0n, equivalence: 0n };
    for (let bits = 0; bits < 1 << (m * m); bits++) {
      const has = (i, j) => (bits >> (i * m + j)) & 1;
      const each = (test) => Array.from({ length: m }, (_, i) => Array.from({ length: m }, (_, j) => test(i, j)).every(Boolean)).every(Boolean);
      const reflexive = each((i, j) => i !== j || has(i, j));
      const symmetric = each((i, j) => has(i, j) === has(j, i));
      const anti = each((i, j) => i === j || !(has(i, j) && has(j, i)));
      const transitive = each((i, j) => Array.from({ length: m }, (_, k) => !(has(i, k) && has(k, j)) || has(i, j)).every(Boolean));
      tally.all++;
      if (reflexive) tally.reflexive++;
      if (symmetric) tally.symmetric++;
      if (anti) tally.anti++;
      if (reflexive && symmetric) tally.both++;
      if (reflexive && symmetric && transitive) tally.equivalence++;
    }
    const got = relationCounts(m, 0).onA.map((r) => r[1]);
    assert.deepEqual(got.slice(0, 6), [tally.all, tally.reflexive, tally.symmetric, tally.anti, tally.both, tally.equivalence], `relations on ${m} elements`);
    let commutative = 0n;
    for (let code = 0; code < m ** (m * m); code++) {
      const op = (i, j) => Math.floor(code / m ** (i * m + j)) % m;
      if (Array.from({ length: m }, (_, i) => Array.from({ length: m }, (_, j) => op(i, j) === op(j, i)).every(Boolean)).every(Boolean)) commutative++;
    }
    assert.equal(got[6], BigInt(m ** (m * m)), `binary operations on ${m} elements`);
    assert.equal(got[7], commutative, `commutative operations on ${m} elements`);
  }
});

test('lib relations: counting functions by brute force for sets of up to 4 elements', () => {
  for (let m = 0; m <= 4; m++) {
    for (let n = 0; n <= 4; n++) {
      let all = 0n;
      let one = 0n;
      let sur = 0n;
      let constant = 0n;
      for (let code = 0; code < n ** m; code++) {
        const image = Array.from({ length: m }, (_, i) => Math.floor(code / n ** i) % n);
        const distinct = new Set(image).size;
        all++;
        if (distinct === m) one++;
        if (distinct === n) sur++;
        if (distinct <= 1) constant++;
      }
      const b = Object.fromEntries(relationCounts(m, n).between.map((r) => [r[0], r[1]]));
      assert.equal(b['Functions from A to B'], all, `functions ${m} → ${n}`);
      assert.equal(b['One-one functions'], one, `one-one ${m} → ${n}`);
      assert.equal(b['Onto functions'], sur, `onto ${m} → ${n}`);
      assert.equal(b['Bijections (one-one and onto)'], m === n ? one : 0n, `bijections ${m} → ${n}`);
      assert.equal(b['Many-one functions'], all - one);
      assert.equal(b['Into functions (not onto)'], all - sur);
      assert.equal(b['Relations from A to B'], 2n ** BigInt(m * n));
      if (m > 0) assert.equal(b['Constant functions'], constant, `constant ${m} → ${n}`);
    }
  }
});

test('relations-functions-counter: the default m = 3, n = 4 matches the worked answers', () => {
  const o = out('relations-functions-counter');
  assert.equal(o.rows[0].label, 'Relations on A');
  assert.equal(o.rows[0].value, 512);
  const r = counts();
  assert.deepEqual(
    ['Reflexive relations', 'Symmetric relations', 'Antisymmetric relations', 'Reflexive and symmetric relations', 'Equivalence relations', 'Binary operations on A', 'Commutative binary operations'].map((k) => r[k]),
    [64, 64, 216, 8, 5, 19683, 729],
  );
  assert.deepEqual(
    ['Relations from A to B', 'Functions from A to B', 'One-one functions', 'Onto functions', 'Bijections (one-one and onto)', 'Constant functions', 'Many-one functions', 'Into functions (not onto)'].map((k) => r[k]),
    [4096, 64, 24, 0, 0, 4, 40, 64],
  );
  assert.equal(o.rows.length, 16);
  assert.equal(o.rows[0].hint, 'Every subset of A × A is a relation: 2^(m²) = 2^9');
  assert.equal(o.rows[11].hint, 'Zero, because A has fewer elements than B (m < n)');
  assert.ok(o.rows.every((x) => x.fmt === 'int'));
});

test('relations-functions-counter: other textbook sizes, the empty set and the largest sets', () => {
  const eq = counts({ m: '3', n: '3' });
  assert.deepEqual([eq['One-one functions'], eq['Onto functions'], eq['Bijections (one-one and onto)']], [6, 6, 6]);
  assert.equal(counts({ m: '4', n: '3' })['Onto functions'], 36);
  assert.equal(counts({ m: '5', n: '2' })['Onto functions'], 30);
  assert.equal(counts({ m: '5', n: '3' })['One-one functions'], 0, 'A has more elements than B');
  assert.equal(counts({ m: '5', n: '3' })['Onto functions'], 150);
  const empty = counts({ m: '0', n: '0' });
  assert.ok(Object.entries(empty).filter(([k]) => !/Many-one|Into/.test(k)).every(([, v]) => v === 1));
  assert.equal(empty['Many-one functions'], 0);
  assert.equal(counts({ m: '0', n: '3' })['Onto functions'], 0);
  assert.equal(counts({ m: '2', n: '0' })['Functions from A to B'], 0);
  assert.equal(counts({ m: '1', n: '1' })['Equivalence relations'], 1);
  const big = counts({ m: '30', n: '30' });
  assert.equal(big['Equivalence relations'], '846749014511809332450147');
  assert.equal(big['Binary operations on A'], String(30n ** 900n));
  assert.equal(String(big['Binary operations on A']).length, 1330);
  assert.equal(big['Relations on A'], String(2n ** 900n));
  assert.equal(big['Bijections (one-one and onto)'], String(factorial(30)));
  assert.equal(big['Constant functions'], 30);
  const o = out('relations-functions-counter', { m: '30', n: '30' });
  assert.match(o.rows[0].hint, /about 8\.45271 × 10\^270 \(271 digits\)$/);
  assert.equal(asBig(big['Many-one functions']), 30n ** 30n - factorial(30));
});

test('relations-functions-counter: sizes are whole numbers from 0 to 30', () => {
  fails('relations-functions-counter', { m: '31' }, /at most 30/);
  fails('relations-functions-counter', { n: '-1' }, /at least 0/);
  fails('relations-functions-counter', { m: '2.5' }, /whole number/);
  fails('relations-functions-counter', { n: '' }, /required/);
});

// ---- hundred-chart-explorer ----

const range = (lo, hi) => Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
const PRIMES_TO_100 = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97];
const trialPrime = (k) => k > 1 && range(2, Math.floor(Math.sqrt(k))).every((d) => k % d);

test('lib chart: every highlight kind on the three charts', () => {
  assert.deepEqual(highlighted('multiples', 3, 1, 100), range(1, 33).map((k) => 3 * k));
  assert.deepEqual(highlighted('multiples', 5, 0, 99), range(0, 19).map((k) => 5 * k), '0 is a multiple of every number');
  assert.equal(highlighted('multiples', 20, 1, 120).length, 6);
  assert.deepEqual(highlighted('even', 2, 1, 100), range(1, 50).map((k) => 2 * k));
  assert.deepEqual(highlighted('odd', 2, 1, 100), range(1, 50).map((k) => 2 * k - 1));
  assert.deepEqual([highlighted('even', 2, 0, 99).length, highlighted('odd', 2, 0, 99).length, highlighted('even', 2, 0, 99)[0]], [50, 50, 0]);
  assert.deepEqual(highlighted('prime', 2, 1, 100), PRIMES_TO_100);
  assert.deepEqual(highlighted('prime', 2, 0, 99), PRIMES_TO_100);
  assert.equal(highlighted('prime', 2, 1, 120).length, 30);
  assert.equal(highlighted('prime', 2, 1, 120).at(-1), 113);
  assert.deepEqual(highlighted('square', 2, 1, 100), range(1, 10).map((k) => k * k));
  assert.deepEqual(highlighted('square', 2, 1, 120), range(1, 10).map((k) => k * k));
  assert.deepEqual(highlighted('square', 2, 0, 99), range(1, 9).map((k) => k * k), '0 is not listed');
  assert.deepEqual(highlighted('triangular', 2, 1, 100), [1, 3, 6, 10, 15, 21, 28, 36, 45, 55, 66, 78, 91]);
  assert.deepEqual(highlighted('triangular', 2, 1, 120).slice(-2), [105, 120]);
  assert.deepEqual(highlighted('triangular', 2, 0, 99).slice(0, 3), [1, 3, 6]);
  for (const kind of KINDS.map((k) => k[0]).filter((k) => k !== 'sieve')) assert.ok(EXPLAIN[kind], `${kind} needs an explanation`);
});

test('lib chart: the sieve strikes every composite exactly once and leaves the primes', () => {
  const s100 = sieveSteps(100);
  assert.deepEqual(s100.map((s) => s.prime), [2, 3, 5, 7]);
  assert.deepEqual(s100.map((s) => s.struck.length), [49, 16, 6, 3]);
  assert.deepEqual(s100[0].struck.slice(0, 4), [4, 6, 8, 10]);
  assert.deepEqual(s100[1].struck.slice(0, 4), [9, 15, 21, 27], 'the evens are already struck out');
  assert.deepEqual(s100[2].struck, [25, 35, 55, 65, 85, 95]);
  assert.deepEqual(s100[3].struck, [49, 77, 91]);
  assert.deepEqual(sieveSteps(120).map((s) => s.struck.length), [59, 19, 7, 4]);
  assert.deepEqual(sieveSteps(99).map((s) => s.struck.length), [48, 16, 6, 3]);
  for (let hi = 2; hi <= 400; hi++) {
    const steps = sieveSteps(hi);
    const all = steps.flatMap((s) => s.struck);
    assert.equal(new Set(all).size, all.length, `each composite is struck once up to ${hi}`);
    assert.ok(steps.every((s) => s.prime ** 2 <= hi && s.struck[0] === s.prime ** 2));
    const view = sieveView(1, hi, steps, steps.length);
    assert.deepEqual(view.primes, range(2, hi).filter(trialPrime), `primes up to ${hi}`);
    assert.deepEqual([...view.struck].sort((a, b) => a - b), range(2, hi).filter((k) => !trialPrime(k)), `composites up to ${hi}`);
  }
});

test('lib chart: the sieve view after some steps', () => {
  const steps = sieveSteps(100);
  const start = sieveView(1, 100, steps, 0);
  assert.deepEqual([start.struck.size, start.circled.size, start.current, start.finished, start.primes], [0, 0, null, false, []]);
  const one = sieveView(1, 100, steps, 1);
  assert.equal(one.struck.size, 49);
  assert.deepEqual([...one.circled], [2]);
  assert.equal(one.current, 2);
  const three = sieveView(1, 100, steps, 3);
  assert.deepEqual([[...three.circled], three.current, three.struck.size, three.finished], [[2, 3, 5], 5, 71, false]);
  const end = sieveView(0, 99, sieveSteps(99), 4);
  assert.equal(end.finished, true);
  assert.deepEqual(end.primes, PRIMES_TO_100, '0 and 1 are never listed as primes');
  assert.equal(sieveView(1, 100, steps, 99).finished, true);
});

test('lib chart: facts about a number', () => {
  assert.deepEqual(numberFacts(72), {
    words: 'seventy-two', kind: 'composite', parity: 'even', factors: '2³ × 3² = 2 × 2 × 2 × 3 × 3', places: '7 tens + 2 ones = 70 + 2', special: [],
  });
  assert.equal(numberFacts(6).factors, '2 × 3', 'no repeated primes, so no exponent form');
  assert.equal(numberFacts(97).factors, '97 is prime: its only factors are 1 and 97');
  assert.equal(numberFacts(97).kind, 'prime');
  assert.equal(numberFacts(2).parity, 'even');
  assert.deepEqual(numberFacts(36).special, ['a square number (6 × 6)', 'a triangular number (1 + 2 + … + 8)']);
  assert.deepEqual(numberFacts(120).special, ['a triangular number (1 + 2 + … + 15)']);
  const hundred = numberFacts(100);
  assert.deepEqual([hundred.words, hundred.places, hundred.factors], ['one hundred', '1 hundred + 0 tens + 0 ones = 100 + 0 + 0', '2² × 5² = 2 × 2 × 5 × 5']);
  assert.equal(numberFacts(120).words, 'one hundred twenty');
  assert.equal(numberFacts(120).places, '1 hundred + 2 tens + 0 ones = 100 + 20 + 0');
  assert.deepEqual([numberFacts(1).kind, numberFacts(1).factors, numberFacts(1).places, numberFacts(1).words], ['neither prime nor composite', 'none', '1 one = 1', 'one']);
  assert.deepEqual([numberFacts(0).kind, numberFacts(0).words, numberFacts(0).places, numberFacts(0).parity, numberFacts(0).special], ['neither prime nor composite', 'zero', '0 ones = 0', 'even', []]);
  assert.equal(numberFacts(5).places, '5 ones = 5');
  assert.equal(numberFacts(10).places, '1 ten + 0 ones = 10 + 0');
  for (const k of range(0, 120)) assert.ok(numberFacts(k).words.length > 0, `${k}`);
});

// A tiny stand-in for the DOM, enough to run render() and click through it.
class FakeEl {
  constructor(tag) { Object.assign(this, { tag, children: [], attrs: {}, listeners: {}, style: '', value: '', disabled: false, hidden: false, tabIndex: 0 }); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  addEventListener(type, fn) { (this.listeners[type] ??= []).push(fn); }
  append(...kids) { for (const k of kids.flat()) this.children.push(typeof k === 'string' ? { text: k } : k); }
  replaceChildren(...kids) { this.children = []; this.append(...kids); }
  focus() { FakeEl.focused = this; }
  get text() { return this.children.map((c) => c.text).join(' '); }
  fire(type, extra = {}) { for (const fn of this.listeners[type] ?? []) fn({ target: this, preventDefault() {}, ...extra }); }
  querySelector(sel) {
    const n = /^\[data-n="(\d+)"\]$/.exec(sel)?.[1];
    return findAll(this, (e) => e.attrs['data-n'] === n)[0] ?? null;
  }
}
const fakeH = (tag, props, ...kids) => {
  const el = new FakeEl(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style') el.style = v;
    else if (k === 'value') el.value = v;
    else if (k === 'disabled' || k === 'hidden') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids);
  return el;
};
const findAll = (el, pred) => el.children.flatMap((c) => (c instanceof FakeEl ? [...(pred(c) ? [c] : []), ...findAll(c, pred)] : []));

test('hundred-chart-explorer: render builds the chart and every control works', () => {
  const t = tool('hundred-chart-explorer');
  assert.equal(t.type, 'custom');
  const copied = [];
  const root = new FakeEl('div');
  t.render(root, { h: fakeH, copy: (text) => copied.push(text) });
  const grid = findAll(root, (e) => e.attrs.role === 'group')[0];
  const [kindSel, sizeSel] = findAll(root, (e) => e.tag === 'select');
  const nIn = findAll(root, (e) => e.tag === 'input')[0];
  const button = (label) => findAll(root, (e) => e.tag === 'button' && e.text === label)[0];
  const cell = (k) => grid.querySelector(`[data-n="${k}"]`);
  const cls = (k) => cell(k).attrs.class;
  const legend = () => findAll(root, (e) => e.attrs['aria-live'] === 'polite')[0].text;
  const detail = () => findAll(root, (e) => e.attrs['aria-live'] === 'polite')[1].text;

  assert.equal(grid.children.length, 100);
  assert.deepEqual([cls(3), cls(6), cls(99), cls(4)], ['btn primary', 'btn primary', 'btn primary', 'btn']);
  assert.match(legend(), /Multiples of 3: 33 numbers from 1 to 100/);
  assert.equal(cell(1).attrs.tabindex, '0');
  assert.equal(cell(2).attrs.tabindex, '-1');
  assert.equal(detail(), '');

  cell(72).fire('click');
  assert.match(detail(), /72/);
  assert.match(detail(), /seventy-two/);
  assert.match(detail(), /2³ × 3² = 2 × 2 × 2 × 3 × 3/);
  assert.match(detail(), /7 tens \+ 2 ones = 70 \+ 2/);
  assert.match(detail(), /Multiple of 3 72 = 3 × 24/);
  assert.equal(FakeEl.focused.attrs['data-n'], '72', 'the clicked cell keeps the focus');
  assert.equal(cell(72).attrs.tabindex, '0');

  nIn.value = '7';
  nIn.fire('input');
  assert.match(legend(), /Multiples of 7: 14 numbers/);
  assert.equal(cls(98), 'btn primary');
  assert.doesNotMatch(detail(), /Multiple of/, '72 is not a multiple of 7');
  nIn.value = '1';
  nIn.fire('input');
  assert.equal(nIn.attrs['aria-invalid'], 'true');
  assert.match(legend(), /Multiples of 7/, 'an invalid n changes nothing');
  nIn.value = '7';
  nIn.fire('input');
  assert.equal(nIn.attrs['aria-invalid'], 'false');

  kindSel.value = 'prime';
  kindSel.fire('change');
  assert.match(legend(), /Prime numbers: 25 numbers from 1 to 100/);
  assert.equal(nIn.disabled, true);
  assert.equal(cls(97), 'btn primary');
  assert.equal(cls(91), 'btn');
  assert.deepEqual(copied, []);
  button('Copy the numbers').fire('click');
  assert.equal(copied.at(-1), PRIMES_TO_100.join(', '));

  kindSel.value = 'sieve';
  kindSel.fire('change');
  assert.match(legend(), /Start: 1 is neither prime nor composite/);
  assert.equal(button('Next step').disabled, false);
  assert.equal(button('Back').disabled, true);
  assert.equal(cell(1).attrs['aria-label'], '1, neither prime nor composite');
  button('Next step').fire('click');
  assert.match(legend(), /Step 1 of 4: circle 2 and strike out its multiples/);
  assert.match(legend(), /Newly struck out \(49\): 4, 6, 8/);
  assert.equal(cell(2).attrs['aria-label'], '2, circled prime');
  assert.equal(cell(4).attrs['aria-label'], '4, struck out');
  assert.equal(cell(9).attrs['aria-label'], '9');
  assert.match(cell(2).style, /border-radius:50%/);
  button('Next step').fire('click');
  assert.match(legend(), /Step 2 of 4: circle 3/);
  assert.equal(cell(2).attrs['aria-label'], '2, prime', 'earlier primes stay marked');
  assert.equal(cell(3).attrs['aria-label'], '3, circled prime');
  button('Back').fire('click');
  assert.match(legend(), /Step 1 of 4/);
  button('Show all steps').fire('click');
  assert.match(legend(), /Done: the 25 numbers left are the primes up to 100/);
  assert.equal(button('Next step').disabled, true);
  assert.equal(cell(97).attrs['aria-label'], '97, prime');
  assert.equal(cell(91).attrs['aria-label'], '91, struck out');
  button('Copy the numbers').fire('click');
  assert.equal(copied.at(-1), PRIMES_TO_100.join(', '));
  button('Reset').fire('click');
  assert.match(legend(), /Start/);

  sizeSel.value = '1-120';
  sizeSel.fire('change');
  assert.equal(grid.children.length, 120);
  assert.equal(detail(), '', 'changing the chart clears the clicked number');
  button('Show all steps').fire('click');
  assert.match(legend(), /Done: the 30 numbers left are the primes up to 120/);
  sizeSel.value = '0-99';
  sizeSel.fire('change');
  assert.equal(grid.children.length, 100);
  assert.equal(grid.children[0].attrs['data-n'], '0');
  assert.equal(grid.children[0].attrs['aria-label'], '0, neither prime nor composite');
  kindSel.value = 'even';
  kindSel.fire('change');
  assert.match(legend(), /Even numbers: 50 numbers from 0 to 99/);
  assert.equal(cls(0), 'btn primary', '0 is even');

  const key = (name, from) => grid.fire('keydown', { key: name, target: from });
  const first = grid.children[0];
  key('ArrowRight', first);
  assert.equal(FakeEl.focused, grid.children[1]);
  key('ArrowDown', grid.children[1]);
  assert.equal(FakeEl.focused, grid.children[11]);
  key('ArrowLeft', grid.children[0]);
  assert.equal(FakeEl.focused, grid.children[0], 'the first cell has no left neighbour');
  key('ArrowUp', grid.children[0]);
  assert.equal(FakeEl.focused, grid.children[0]);
  key('ArrowDown', grid.children[95]);
  assert.equal(FakeEl.focused, grid.children[99], 'the last row stops at the last cell');
});
