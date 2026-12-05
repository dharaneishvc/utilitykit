import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run, defaults } from '../../site/src/core/engine.js';
import {
  placeName, parseDecimal, cmpDecimal, groupDigits, columnAdd, columnSub, longMultiply, sqrtLongDivision, surd,
  decimalExpansion, parseSet, setStr, clockWords, clockAngles, pythagoreanTriplets, syntheticDivision, trigGeneral, piFraction,
} from '../../site/src/lib/math-school.js';

const tools = await loadTools({ cats: ['math'], strict: true });
const byId = Object.fromEntries(tools.map((t) => [t.id, t]));

function calc(id, over = {}) {
  const t = byId[id];
  assert.ok(t, `missing tool ${id}`);
  const raw = { ...defaults(t) };
  for (const [k, v] of Object.entries(over)) {
    assert.ok(k in raw, `${id} has no input ${k}`);
    raw[k] = String(v);
  }
  return run(t, raw);
}
function row(res, label) {
  assert.ok(res.ok, `expected ok, got ${res.error}`);
  const r = res.out.rows.find((x) => x.label === label);
  assert.ok(r, `row ${label} not in ${res.out.rows.map((x) => x.label)}`);
  return r.value;
}
const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b} (±${tol})`);
const err = (res) => { assert.equal(res.ok, false, 'expected a user error'); return res.error; };

// ---- lib: math-school ----

test('lib: place names, parsing and grouping', () => {
  assert.equal(placeName(5), 'Lakhs');
  assert.equal(placeName(7), 'Crores');
  assert.equal(placeName(6, 'intl'), 'Millions');
  assert.equal(placeName(7, 'intl'), 'Ten millions');
  assert.equal(placeName(-2), 'Hundredths');
  assert.deepEqual(parseDecimal('0045,072.500'), { int: '45072', dec: '5' });
  assert.throws(() => parseDecimal('-3'));
  assert.throws(() => parseDecimal('1.2345678'));
  assert.equal(groupDigits('123456789', 'indian'), '12,34,56,789');
  assert.equal(groupDigits('123456789', 'intl'), '123,456,789');
  assert.equal(groupDigits('999'), '999');
  assert.equal(cmpDecimal(parseDecimal('3.05'), parseDecimal('3.5')), -1);
  assert.equal(cmpDecimal(parseDecimal('10'), parseDecimal('9.99')), 1);
  assert.equal(cmpDecimal(parseDecimal('2.50'), parseDecimal('2.5')), 0);
});

test('lib: column arithmetic with carries and borrows', () => {
  const add = columnAdd([parseDecimal('4785'), parseDecimal('2396'), parseDecimal('158')]);
  assert.equal(add.sum, '7339');
  assert.deepEqual(add.steps.map((s) => s.write), [9, 3, 3, 7]);
  assert.deepEqual(add.steps.map((s) => s.carryOut), [1, 2, 1, 0]);
  assert.equal(columnAdd([parseDecimal('0.75'), parseDecimal('2.5')]).sum, '3.25');
  const sub = columnSub(parseDecimal('5003'), parseDecimal('1758'));
  assert.equal(sub.diff, '3245');
  assert.deepEqual(sub.steps.map((s) => s.borrowed), [true, true, true, false]);
  assert.equal(columnSub(parseDecimal('10.2'), parseDecimal('3.75')).diff, '6.45');
  assert.throws(() => columnSub(parseDecimal('3'), parseDecimal('5')));
  const mul = longMultiply(parseDecimal('4567'), parseDecimal('308'));
  assert.equal(mul.product, '1406636');
  assert.deepEqual(mul.partials.map((p) => String(p.shifted)), ['36536', '0', '1370100']);
  assert.equal(longMultiply(parseDecimal('1.5'), parseDecimal('0.2')).product, '0.3');
});

test('lib: square root long division, surds and decimal expansions', () => {
  const r = sqrtLongDivision(parseDecimal('529'), 0);
  assert.equal(r.root, '23');
  assert.equal(r.exact, true);
  assert.deepEqual(r.steps.map((s) => s.digit), [2, 3]);
  assert.equal(sqrtLongDivision(parseDecimal('2'), 3).root, '1.414');
  assert.equal(sqrtLongDivision(parseDecimal('2'), 3).exact, false);
  assert.equal(sqrtLongDivision(parseDecimal('6.25'), 0).root, '2.5');
  assert.equal(sqrtLongDivision(parseDecimal('0'), 0).root, '0');
  assert.deepEqual(surd(72), [6, 2]);
  assert.deepEqual(surd(49), [7, 1]);
  assert.deepEqual(surd(0), [0, 1]);
  const t = decimalExpansion(13n, 3125n);
  assert.equal(t.terminating, true);
  assert.equal(t.text, '0.00416');
  const s = decimalExpansion(1n, 7n);
  assert.equal(s.period, 6);
  assert.equal(s.text, '0.(142857)');
  assert.equal(decimalExpansion(1n, 6n).text, '0.1(6)');
  assert.equal(decimalExpansion(-7n, 80n).text, '-0.0875');
  assert.equal(decimalExpansion(22n, 7n).text, '3.(142857)');
});

test('lib: sets, clock, triplets, synthetic division and trig', () => {
  assert.deepEqual(parseSet('{3, 1, 2, 3}'), ['3', '1', '2']);
  assert.deepEqual(parseSet('a b c'), ['a', 'b', 'c']);
  assert.deepEqual(parseSet('{}'), []);
  assert.equal(setStr(['10', '2', '1']), '{1, 2, 10}');
  assert.equal(setStr([]), '∅');
  assert.equal(clockWords(15, 15), 'quarter past three');
  assert.equal(clockWords(3, 35), 'twenty-five minutes to four');
  assert.equal(clockWords(12, 0), 'twelve o’clock');
  assert.equal(clockWords(23, 45), 'quarter to twelve');
  assert.equal(clockAngles(3, 0).between, 90);
  assert.equal(clockAngles(9, 0).between, 90);
  assert.equal(clockAngles(3, 30).between, 75);
  assert.equal(clockAngles(12, 0).between, 0);
  const tr = pythagoreanTriplets(30);
  assert.deepEqual(tr[0], [3, 4, 5, true]);
  assert.ok(tr.some(([a, b, c, p]) => a === 6 && b === 8 && c === 10 && !p));
  assert.ok(tr.some(([a, b, c]) => a === 20 && b === 21 && c === 29));
  assert.equal(pythagoreanTriplets(30, true).length, 5);
  const sd = syntheticDivision([1, -6, 11, -6], 2);
  assert.deepEqual(sd.quotient, [1, -4, 3]);
  assert.equal(sd.remainder, 0);
  const tg = trigGeneral('sin', -Math.sqrt(3) / 2);
  assert.deepEqual(tg.solutions.map(piFraction), ['4π/3', '5π/3']);
  assert.deepEqual(trigGeneral('cos', 0.5).solutions.map(piFraction), ['π/3', '5π/3']);
  assert.deepEqual(trigGeneral('tan', 1).solutions.map(piFraction), ['π/4', '5π/4']);
  assert.deepEqual(trigGeneral('sin', 0).solutions.map(piFraction), ['0', 'π']);
  assert.throws(() => trigGeneral('cos', 2));
  assert.equal(piFraction(1), null);
});

// ---- Primary school ----

test('place value, expanded form and ordering', () => {
  let r = calc('place-value-face-value', { n: '4,50,72,318.65' });
  assert.equal(row(r, 'Number'), '4,50,72,318.65');
  assert.equal(row(r, 'International grouping'), '45,072,318.65');
  assert.deepEqual(r.out.table.rows[0], ['4', 'Crores', 'Crores', '40000000']);
  assert.deepEqual(r.out.table.rows[9], ['5', 'Hundredths', 'Decimal part', '0.05']);
  r = calc('place-value-face-value', { n: '45072318', sys: 'intl' });
  assert.deepEqual(r.out.table.rows[0], ['4', 'Ten millions', 'Millions', '40000000']);
  err(calc('place-value-face-value', { n: '12a' }));

  r = calc('expanded-form', { n: '30452070.5' });
  assert.equal(row(r, 'Expanded form'), '30000000 + 400000 + 50000 + 2000 + 70 + 0.5');
  assert.equal(row(r, 'Scientific notation'), '3.04520705 × 10⁷');
  assert.equal(row(r, 'Using powers of ten').split(' + ').pop(), '5 × 10⁻¹');
  assert.equal(row(calc('expanded-form', { n: '0.0045' }), 'Scientific notation'), '4.5 × 10⁻³');
  assert.equal(row(calc('expanded-form', { n: '0' }), 'Expanded form'), '0');
  r = calc('expanded-form', { mode: 'standard', n: '3×10^5 + 4×10^3 + 7 + 2/10' });
  near(row(r, 'Standard form'), 304007.2);
  assert.equal(row(r, 'With Indian commas'), '3,04,007.2');

  r = calc('compare-order-numbers', { list: '3.5, 3.05, 7/2, 3 1/4, -2' });
  assert.equal(row(r, 'Ascending order'), '-2 < 3.05 < 3 1/4 < 3.5 = 7/2');
  assert.equal(row(calc('compare-order-numbers', { list: '1/2; 0.3; 2/3', order: 'desc' }), 'Descending order'), '2/3 > 1/2 > 0.3');
  err(calc('compare-order-numbers', { list: '5' }));
  err(calc('compare-order-numbers', { list: '1, x' }));
});

test('before/after/between and skip counting', () => {
  let r = calc('number-before-after-between', { a: 99, b: 105 });
  assert.equal(row(r, 'Successor (just after)'), 100);
  assert.equal(row(r, 'Predecessor (just before)'), 98);
  assert.equal(row(r, 'Count of whole numbers between 99 and 105'), 5);
  assert.equal(row(r, 'Numbers between'), '100, 101, 102, 103, 104');
  assert.equal(row(r, 'Middle number'), 102);
  r = calc('number-before-after-between', { a: 7, b: 8 });
  assert.equal(row(r, 'Numbers between'), 'None');
  assert.equal(calc('number-before-after-between', { a: 1, b: '' }).out.rows.length, 2);
  r = calc('skip-counting', { start: 5, step: 5, count: 5 });
  assert.equal(row(r, 'Sequence'), '5, 10, 15, 20, 25');
  r = calc('skip-counting', { start: 100, step: 25, count: 5, dir: 'down' });
  assert.equal(row(r, 'Sequence'), '100, 75, 50, 25, 0');
  assert.equal(row(calc('skip-counting', { start: 0.1, step: 0.2, count: 4 }), 'Sequence'), '0.1, 0.3, 0.5, 0.7');
  err(calc('skip-counting', { step: 0 }));
});

test('column arithmetic, fractions and clocks reference values', () => {
  let r = calc('column-addition-steps');
  assert.equal(row(r, 'Sum'), '7339');
  assert.deepEqual(r.out.table.rows.map((x) => x[5]), [1, 2, 1, 0]);
  r = calc('column-subtraction-steps');
  assert.equal(row(r, 'Difference'), '3245');
  assert.equal(r.out.table.rows.filter((x) => x[4] === 'Yes').length, 3);
  assert.equal(row(calc('long-multiplication-steps'), 'Product'), '1406636');
  r = calc('equivalent-fractions-generator', { n: 3, d: 4, count: 3 });
  assert.deepEqual(r.out.table.rows.map((x) => x[1]), ['3/4', '6/8', '9/12']);
  assert.equal(row(calc('fraction-compare-simplify', { a: '6/8', b: '3/4' }), 'Comparison'), 'Equal');
  assert.equal(row(calc('fraction-compare-simplify', { a: '6/8' }), 'First in lowest terms'), '3/4');
  r = calc('clock-time-reader', { h: 15, m: 15 });
  assert.equal(row(r, 'In words'), 'quarter past three');
  near(row(r, 'Smaller angle'), 7.5);
  err(calc('column-subtraction-steps', { a: '3', b: '5' }));
});

test('commercial arithmetic reference values', () => {
  const r = calc('profit-loss-percentage');
  near(row(r, 'Selling price'), 960);
  near(row(r, 'Profit / loss percentage'), 20);
  near(row(calc('profit-loss-percentage', { find: 'cp', price: 960, pct: 20 }), 'Cost price'), 800);
  near(row(calc('successive-percentage-change', { price: 1000, p: 20, q: -10 }), 'Final amount'), 1080);
  near(row(calc('direct-inverse-proportion', { kind: 'inverse', x1: 4, y1: 12, x2: 6 }), 'Unknown y'), 8);
  near(row(calc('time-work-calculator'), 'Together (days)'), 7.2);
  near(row(calc('pipes-cisterns-calculator'), 'Time to fill (hours)'), 24 / 7);
  near(row(calc('boats-streams-calculator'), 'Boat speed in still water (km/h)'), 12);
  near(row(calc('train-crossing-calculator', { case: 'pole' }), 'Crossing time (s)'), 10);
  near(row(calc('mixture-alligation-calculator'), 'Actual mixture mean price'), 32);
  assert.equal(row(calc('mixture-alligation-calculator'), 'Alligation ratio (cheaper : dearer)'), '3 : 2');
  near(row(calc('partnership-share-calculator'), 'A share'), 16000 * 600000 / 840000);
  near(row(calc('average-age-replacement'), 'New average age (years)'), 26);
  err(calc('mixture-alligation-calculator', { target: 60 }));
});

test('number-system and polynomial reference values', () => {
  near(row(calc('rationalize-denominator'), 'Numerical value'), 1 / (Math.sqrt(5) + Math.sqrt(2)));
  let r = calc('rational-numbers-between', { a: '1/3', b: '1/2', count: 2 });
  assert.deepEqual(r.out.table.rows.map((x) => x[1]), ['7/18', '4/9']);
  assert.equal(row(calc('decimal-expansion-type', { p: '1', q: '7' }), 'Decimal expansion'), '0.(142857)');
  r = calc('pythagorean-triplet-generator', { limit: 30 });
  assert.ok(r.out.table.rows.some((x) => x[0] === 3 && x[1] === 4 && x[2] === 5));
  assert.equal(row(calc('square-root-long-division', { n: '529', dp: 2 }), 'Square root (truncated)'), '23');
  near(row(calc('exponent-laws-demonstrator'), 'Value'), 128);
  assert.equal(row(calc('polynomial-remainder-factor-theorem'), 'Remainder when divided by x − 2'), 0);
  r = calc('polynomial-roots-coefficients', { degree: '3' });
  near(row(r, 'Sum of zeros'), 6);
  near(row(r, 'Product of zeros'), 6);
  assert.equal(row(calc('polynomial-from-roots'), 'Monic polynomial'), 'x³ − 6x² + 11x − 6');
  r = calc('synthetic-division-calculator');
  assert.equal(row(r, 'Quotient polynomial'), 'x² − 4x + 3');
  assert.equal(row(r, 'Remainder'), 0);
  err(calc('rational-numbers-between', { a: '1/2', b: '1/3' }));
});

test('sets, functions and progression reference values', () => {
  let r = calc('set-operations-calculator');
  assert.equal(row(r, 'A ∪ B'), '{1, 2, 3, 4, 5}');
  assert.equal(row(r, 'A ∩ B'), '{3, 4}');
  assert.equal(row(calc('power-set-subsets-calculator'), 'Number of subsets |P(A)|'), '8');
  r = calc('cartesian-product-calculator');
  assert.equal(row(r, '|A × B|'), 6);
  assert.deepEqual(r.out.table.rows[0], ['(1, x)']);
  assert.equal(row(calc('venn-diagram-counts'), 'Outside all sets'), 10);
  assert.equal(row(calc('venn-diagram-counts', { find: 'overlap' }), 'Solved n(A ∩ B)'), 20);
  r = calc('function-composition-evaluator');
  assert.equal(row(r, 'g(x)'), 6);
  assert.equal(row(r, 'f(g(x))'), 37);
  r = calc('function-domain-scan');
  assert.equal(row(r, 'Undefined sample points'), 1);
  near(row(calc('harmonic-progression-calculator', { a: 2, b: 3, n: 2 }), 'HP term H2'), 3);
  r = calc('cramers-rule-pair-solver');
  near(row(r, 'x = Dx/D'), 3);
  near(row(r, 'y = Dy/D'), 2);
  assert.equal(row(calc('cramers-rule-pair-solver', { a1: 2, b1: 4, c1: 6, a2: 1, b2: 2, c2: 3 }), 'Consistency'), 'Infinitely many solutions (dependent equations)');
  assert.equal(row(calc('cramers-rule-pair-solver', { a1: 2, b1: 4, c1: 6, a2: 1, b2: 2, c2: 4 }), 'Consistency'), 'No solution (inconsistent equations)');
  assert.equal(row(calc('binomial-term-middle-calculator', { r: 3 }), 'Term T3'), '216x^2');
  assert.deepEqual(calc('binomial-term-middle-calculator', { mode: 'middle', n: 3 }).out.rows.map((x) => x.label), ['Term T2', 'Term T3']);
  near(row(calc('arithmetic-geometric-progression-sum', { a: 2, d: 1, r: 2, n: 3 }), 'AGP sum'), 24);
  assert.equal(row(calc('permutations-repetition-calculator'), 'Number of arrangements'), '125');
  err(calc('set-operations-calculator', { u: '{1, 2}' }));
});

test('Class 11–12 algebra and calculus-application reference values', () => {
  let r = calc('trigonometric-equation-general-solution', { fn: 'sin', k: 0.5 });
  assert.equal(row(r, 'Solutions in [0, one period)'), '30°, 150°');
  r = calc('compound-angle-values', { a: 30, b: 45 });
  near(r.out.table.rows[0][1], Math.sin(75 * Math.PI / 180));
  near(r.out.table.rows[2][2], 0.5);
  r = calc('tangent-normal-line-calculator');
  near(row(r, 'Tangent slope'), 4, 1e-6);
  near(row(r, 'Normal slope'), -0.25, 1e-6);
  r = calc('function-monotonicity-extrema-scan');
  assert.ok(r.out.table.rows.some((x) => x[0] === 'Local maximum (approx.)'));
  assert.ok(r.out.table.rows.some((x) => x[0] === 'Local minimum (approx.)'));
  assert.ok(r.out.table.rows.some((x) => x[0] === 'Increasing (sampled)'));
  near(r.out.table.rows.find((x) => x[0] === 'Local maximum (approx.)')[1], -1, 1e-6);
  near(r.out.table.rows.find((x) => x[0] === 'Local minimum (approx.)')[1], 1, 1e-6);
  near(row(calc('area-between-curves'), 'Area (square units)'), 1 / 6, 1e-8);
  near(row(calc('related-rates-volume-calculator'), 'Rate dV/dt (m³/s)'), 8 * Math.PI);
  near(row(calc('related-rates-volume-calculator', { shape: 'cylinder', r: 2, h: 5, dr: 0.5, dh: 0 }), 'Rate dV/dt (m³/s)'), 10 * Math.PI);
  err(calc('trigonometric-equation-general-solution', { fn: 'sin', k: 2 }));
  const clock = byId['analog-clock-drawing'];
  assert.equal(clock.type, 'custom');
  assert.equal(typeof clock.render, 'function');
  near(clockAngles(15, 15).between, 7.5);
});
