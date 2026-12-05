import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/science-more-b.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { MAX_R, nearestNeighbour, rankSize, locationQuotient, gravity } from '../../site/src/lib/science-geography.js';
import { streamOrders, drainage, basinShape, reliefIndices, elongationClass } from '../../site/src/lib/science-morphometry.js';
import { lifeTable, groupAt, LIFE_AGES } from '../../site/src/lib/science-demography.js';

const GEO = 'human-geography-indices';
const BASIN = 'basin-morphometry-calculator';
const LIFE = 'life-table-builder';

const tool = (id) => {
  const found = tools.find((t) => t.id === id);
  assert.ok(found, `missing tool ${id}`);
  return found;
};
const calc = (id, values = {}) => {
  const r = run(tool(id), values);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const value = (id, values, label) => {
  const found = calc(id, values).rows.find((r) => r.label.startsWith(label));
  assert.ok(found, `${id}: no row starting "${label}"`);
  return found.value;
};
const fails = (id, values, pattern) => {
  const r = run(tool(id), values);
  assert.equal(r.ok, false, `${id} should reject ${JSON.stringify(values)}`);
  assert.match(r.error, pattern);
};
const near = (actual, expected, rel = 1e-9) => {
  assert.ok(Math.abs(actual - expected) <= rel * Math.max(Math.abs(expected), Number.MIN_VALUE), `${actual} ≉ ${expected}`);
};

const DEFAULT_MX = [0.03, 0.002, 0.0006, 0.0005, 0.001, 0.0013, 0.0015, 0.0018, 0.0023, 0.0033, 0.005, 0.008, 0.013, 0.021, 0.034, 0.054, 0.085, 0.135, 0.22];

test('every tool uses the science topic the spec names and a description of 140 characters or fewer', () => {
  const topics = CATEGORY_BY_ID.science.topics;
  const expected = { [GEO]: 'Geography', [BASIN]: 'Geography', [LIFE]: 'Population and demography' };
  assert.equal(tools.length, 3);
  for (const t of tools) {
    assert.ok(topics.includes(t.group), `${t.id}: "${t.group}" is not a science topic`);
    assert.equal(t.group, expected[t.id]);
    assert.ok(t.desc.length <= 140, `${t.id}: description is ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${t.id}: ${t.keywords.length} keywords`);
  }
});

// ---- Nearest neighbour ----

test('nearest neighbour: 12 settlements in 100 km² with a 1.4 km mean distance give expected 1.443 km, R 0.970 and z −0.20 (random)', () => {
  const s = nearestNeighbour(12, 100, 1.4);
  near(s.density, 0.12);
  near(s.expected, 1.4433756729740643);
  near(s.se, 0.2178);
  near(s.r, 0.9699484522385713);
  near(s.z, -0.19915368674960707);
  assert.equal(s.pattern, 'random');
  const v = (label, extra = {}) => value(GEO, { mode: 'nn', ...extra }, label);
  near(v('Nearest-neighbour index'), 0.9699484522385713);
  near(v('Expected mean distance'), 1.4433756729740643);
  near(v('z score'), -0.19915368674960707);
  assert.match(v('Pattern'), /^Random/);
  assert.equal(v('Observed mean distance'), 1.4);
});

test('nearest neighbour: closer than random is clustered, farther is regular, and a perfect hexagonal lattice gives R = 2.1491', () => {
  assert.equal(nearestNeighbour(12, 100, 0.8).pattern, 'clustered');
  assert.equal(nearestNeighbour(12, 100, 2.2).pattern, 'regular');
  near(nearestNeighbour(12, 100, 0.8).r, 0.554, 1e-3);
  assert.match(value(GEO, { mode: 'nn', dobs: '0.8' }, 'Pattern'), /^Clustered/);
  assert.match(value(GEO, { mode: 'nn', dobs: '2.2' }, 'Pattern'), /^Regular/);
  near(MAX_R, 2.1491, 1e-4);
  const density = 2 / Math.sqrt(3);
  near(nearestNeighbour(500, 500 / density, 1).r, MAX_R);
  assert.equal(calc(GEO, { mode: 'nn' }).note, undefined);
  assert.match(calc(GEO, { mode: 'nn', dobs: '3.5' }).note, /R above 2\.149 cannot occur/);
});

test('nearest neighbour: at least two settlements and positive area and distance are needed', () => {
  fails(GEO, { mode: 'nn', n: '1' }, /at least 2/);
  fails(GEO, { mode: 'nn', n: '2.5' }, /whole number/);
  fails(GEO, { mode: 'nn', area: '0' }, /greater than 0/);
  fails(GEO, { mode: 'nn', dobs: '0' }, /greater than 0/);
  assert.ok(run(tool(GEO), { mode: 'nn', n: '2' }).ok);
});

// ---- Rank–size and primacy ----

test('rank–size: the default six cities give primacy 1.714, four-city index 0.857 and exponent 1.045', () => {
  const r = rankSize([1200000, 700000, 400000, 300000, 240000, 190000]);
  near(r.primacy, 12 / 7);
  near(r.fourCity, 6 / 7);
  near(r.exponent, 1.0445658704525258);
  assert.deepEqual(r.rows[1], [2, 700000, 600000, 700000 / 600000]);
  const v = (label, extra = {}) => value(GEO, { mode: 'rank', ...extra }, label);
  near(v('Primacy index'), 1.714, 1e-3);
  near(v('Four-city index'), 0.857, 1e-3);
  near(v('Rank–size exponent'), 1.045, 1e-3);
  assert.equal(v('Cities ranked'), 6);
  const { table } = calc(GEO, { mode: 'rank' });
  assert.equal(table.rows.length, 6);
  assert.deepEqual(table.rows[0], [1, 1200000, 1200000, 1]);
});

test('rank–size: a perfect Zipf distribution has q = 1, primacy 2 and four-city index 12/13; order does not matter', () => {
  const r = rankSize([240, 1200, 400, 600, 300]);
  near(r.exponent, 1);
  near(r.primacy, 2);
  near(r.fourCity, 12 / 13);
  assert.deepEqual(r.rows.map((x) => x[1]), [1200, 600, 400, 300, 240]);
  for (const row of r.rows) near(row[3], 1);
  assert.deepEqual(rankSize([190, 1200, 700]).rows, rankSize([1200, 700, 190]).rows);
});

test('rank–size: fewer than four cities have no four-city index, and bad lists are rejected', () => {
  const three = calc(GEO, { mode: 'rank', pops: '900, 300, 100' });
  assert.equal(three.rows.some((r) => r.label.startsWith('Four-city')), false);
  assert.match(three.note, /at least four cities/);
  near(three.rows[0].value, 3);
  fails(GEO, { mode: 'rank', pops: '500' }, /Enter 2 to 100 city populations/);
  fails(GEO, { mode: 'rank', pops: Array(101).fill(5).join(',') }, /Enter 2 to 100 city populations/);
  fails(GEO, { mode: 'rank', pops: '500, 0, 300' }, /greater than 0/);
  fails(GEO, { mode: 'rank', pops: '500, abc' }, /not a number/);
  fails(GEO, { mode: 'rank', pops: '' }, /Enter the city populations/);
  assert.ok(run(tool(GEO), { mode: 'nn', pops: '' }).ok);
});

// ---- Location quotient ----

test('location quotient: 20% of the region against 10% of the nation is 2, with 400 more than the national pattern', () => {
  const q = locationQuotient(800, 4000, 50000, 500000);
  near(q.lq, 2);
  near(q.excess, 400);
  const v = (label, extra = {}) => value(GEO, { mode: 'lq', ...extra }, label);
  assert.equal(v('Location quotient'), 2);
  assert.match(v('Verdict'), /^Specialised/);
  assert.equal(v('Share in the region'), 20);
  assert.equal(v('Share in the nation'), 10);
  assert.equal(v('Above (+) or below (−)'), 400);
  assert.equal(v('Location quotient', { regionIndustry: '100', regionTotal: '1000' }), 1);
  assert.match(v('Verdict', { regionIndustry: '100', regionTotal: '1000' }), /same share/);
  assert.equal(v('Location quotient', { regionIndustry: '50', regionTotal: '1000' }), 0.5);
  assert.match(v('Verdict', { regionIndustry: '50', regionTotal: '1000' }), /^Under-represented/);
  assert.equal(v('Above (+) or below (−)', { regionIndustry: '50', regionTotal: '1000' }), -50);
});

test('location quotient: an industry larger than its total, or a missing national figure, is rejected', () => {
  fails(GEO, { mode: 'lq', regionIndustry: '5000' }, /region’s figure for the industry cannot be larger/);
  fails(GEO, { mode: 'lq', nationIndustry: '600000' }, /nation’s figure for the industry cannot be larger/);
  fails(GEO, { mode: 'lq', nationIndustry: '0' }, /greater than 0/);
  fails(GEO, { mode: 'lq', regionTotal: '0' }, /greater than 0/);
  assert.equal(value(GEO, { mode: 'lq', regionIndustry: '0' }, 'Location quotient'), 0);
});

// ---- Gravity and Reilly's breaking point ----

test('gravity: 500000 and 200000 at 60 km give an interaction of 2.78 × 10⁷ and a breaking point 36.75 km from the larger centre', () => {
  const g = gravity(500000, 200000, 60, 2, 1);
  near(g.interaction, 27777777.777777776);
  near(g.fromLarger, 36.75444679663241);
  near(g.fromSmaller, 60 - 36.75444679663241);
  const v = (label, extra = {}) => value(GEO, { mode: 'gravity', ...extra }, label);
  near(v('Interaction'), 27777778);
  near(v('Breaking point from the larger'), 36.75444679663241);
  near(v('Breaking point from the smaller'), 23.24555320336759);
  assert.match(calc(GEO, { mode: 'gravity' }).rows[1].hint, /Reilly/);
});

test('Reilly’s law: a city of 90,000 and one of 10,000, 40 miles apart, have the break point 10 miles from the smaller; equal cities split the distance', () => {
  near(gravity(90000, 10000, 40, 2, 1).fromSmaller, 10);
  near(gravity(10000, 90000, 40, 2, 1).fromLarger, 30);
  near(gravity(1000, 1000, 80, 2, 1).fromLarger, 40);
  near(gravity(500000, 200000, 60, 2, 1).fromLarger, gravity(200000, 500000, 60, 2, 1).fromLarger);
  near(gravity(500000, 200000, 60, 1, 1).fromLarger, 60 / (1 + 0.4));
  const hint = calc(GEO, { mode: 'gravity', b: '1' }).rows[1].hint;
  assert.match(hint, /\^\(1\/1\)/);
});

test('gravity: the interaction scales with k and falls with the distance exponent', () => {
  near(gravity(10, 20, 5, 2, 3).interaction, 3 * 200 / 25);
  near(gravity(10, 20, 10, 2, 1).interaction * 4, gravity(10, 20, 5, 2, 1).interaction);
  near(gravity(10, 20, 10, 3, 1).interaction * 8, gravity(10, 20, 5, 3, 1).interaction);
  fails(GEO, { mode: 'gravity', dist: '0' }, /greater than 0/);
  fails(GEO, { mode: 'gravity', b: '0' }, /greater than 0/);
  fails(GEO, { mode: 'gravity', p2: '0' }, /greater than 0/);
});

// ---- Basin morphometry ----

test('stream orders: 56, 12, 3, 1 streams give Rb 4.67, 4.00, 3.00, weighted mean 4.475 and simple mean 3.89', () => {
  const o = streamOrders([56, 12, 3, 1], [42, 18, 9, 7]);
  near(o.rb[0], 56 / 12);
  assert.deepEqual(o.rb.slice(1), [4, 3]);
  near(o.rbWeighted, 4.4750957854406135);
  near(o.rbMean, 3.8888888888888893);
  assert.deepEqual(o.means, [0.75, 1.5, 3, 7]);
  near(o.rl[0], 2);
  near(o.rl[1], 2);
  near(o.rl[2], 7 / 3);
  near(o.rlMean, (2 + 2 + 7 / 3) / 3);
  near(streamOrders([10, 2], [5, 5]).rbWeighted, 5);
});

test('basin morphometry: the default basin gives Dd 2.00, Fs 1.89, T 2.15, C 0.50, Lg 0.25, Rf 0.345, Bs 2.90, Rc 0.706, Re 0.662, Cc 1.19, Rh 0.040, Rn 0.84', () => {
  const v = (label, extra = {}) => value(BASIN, extra, label);
  near(v('Mean bifurcation ratio (weighted)'), 4.4750957854406135);
  assert.equal(v('Basin order'), 4);
  assert.equal(v('Total number of streams'), 72);
  assert.equal(v('Total stream length'), 76);
  near(v('Drainage density'), 2);
  near(v('Stream frequency'), 72 / 38);
  near(v('Drainage texture'), 56 / 26);
  near(v('Constant of channel maintenance'), 0.5);
  near(v('Length of overland flow'), 0.25);
  near(v('Mean stream-length ratio'), 2.1111111111, 1e-9);
  near(v('Form factor'), 0.34467120181405897);
  near(v('Shape factor'), 2.901315789473684);
  near(v('Circularity ratio'), 0.7063936144166398);
  near(v('Elongation ratio'), 0.6624567941240046);
  near(v('Compactness coefficient'), 1.189829235425691, 1e-3);
  near(v('Relief ratio'), 0.04);
  near(v('Ruggedness number'), 0.84);
  assert.match(calc(BASIN).rows.find((r) => r.label.startsWith('Elongation ratio')).hint, /^The basin is elongated/);
  assert.equal(calc(BASIN).note, undefined);
});

test('basin shape: a circular basin has Rc = Re = Cc = 1, Rf = π/4 and Bs = 4/π, and the elongation classes follow Schumm', () => {
  const r = 5;
  const s = basinShape(Math.PI * r * r, 2 * Math.PI * r, 2 * r);
  near(s.circularity, 1);
  near(s.elongation, 1);
  near(s.compactness, 1);
  near(s.formFactor, Math.PI / 4);
  near(s.shapeFactor, 4 / Math.PI);
  assert.deepEqual([0.95, 0.9, 0.85, 0.8, 0.75, 0.7, 0.65, 0.3].map(elongationClass), ['circular', 'oval', 'oval', 'oval', 'less elongated', 'less elongated', 'elongated', 'elongated']);
  near(basinShape(38, 26, 10.5).compactness, 1 / Math.sqrt(basinShape(38, 26, 10.5).circularity));
});

test('drainage and relief indices: density, frequency, texture and the relief ratio in consistent units', () => {
  const d = drainage([56, 12, 3, 1], [42, 18, 9, 7], 38, 26);
  assert.deepEqual([d.streams, d.length, d.density], [72, 76, 2]);
  near(d.frequency, 72 / 38);
  near(d.texture, 56 / 26);
  near(d.constant * d.density, 1);
  near(d.overland * 2 * d.density, 1);
  const h = reliefIndices(420, 10.5, 2);
  near(h.ratio, 0.04);
  near(h.ruggedness, 0.84);
});

test('basin morphometry: the relief rows are left out without a relief, and impossible data come with a warning', () => {
  const noRelief = calc(BASIN, { relief: '' });
  assert.equal(noRelief.rows.some((r) => r.label.startsWith('Relief ratio') || r.label.startsWith('Ruggedness')), false);
  assert.equal(noRelief.rows.length, 16);
  assert.match(calc(BASIN, { counts: '10, 8, 1', lengths: '10, 8, 5' }).note, /bifurcation ratio below 2/);
  assert.match(calc(BASIN, { perimeter: '10' }).note, /circularity ratio above 1/);
  assert.match(calc(BASIN, { lb: '4' }).note, /elongation ratio above 1/);
});

test('basin morphometry: the order table lists N, lengths, Rb and RL, with dashes where they do not apply', () => {
  const { table } = calc(BASIN);
  assert.equal(table.head.length, 6);
  assert.equal(table.rows.length, 4);
  assert.deepEqual(table.rows[0].slice(0, 3), [1, 56, 42]);
  assert.equal(table.rows[0][5], '–');
  assert.equal(table.rows[3][4], '–');
  near(table.rows[1][4], 4);
  near(table.rows[3][5], 7 / 3);
  assert.equal(calc(BASIN, { counts: '5, 1', lengths: '9, 4' }).table.rows.length, 2);
});

test('basin morphometry: bad stream lists are rejected', () => {
  fails(BASIN, { counts: '5', lengths: '4' }, /2 to 12 orders/);
  fails(BASIN, { counts: Array.from({ length: 13 }, (_, i) => 2 ** (13 - i)).join(', '), lengths: Array(13).fill(1).join(', ') }, /2 to 12 orders/);
  fails(BASIN, { lengths: '42, 18, 9' }, /one total length for each of the 4 stream orders, not 3/);
  fails(BASIN, { counts: '3, 12, 56, 1' }, /must fall from one order to the next/);
  fails(BASIN, { counts: '56.5, 12, 3, 1' }, /whole numbers/);
  fails(BASIN, { counts: '56, 0, 3, 1' }, /at least 1/);
  fails(BASIN, { lengths: '42, 18, 0, 7' }, /greater than 0/);
  fails(BASIN, { lengths: '42, abc, 9, 7' }, /not a number/);
  fails(BASIN, { area: '0' }, /greater than 0/);
  fails(BASIN, { relief: '-5' }, /at least 0/);
});

// ---- Life table ----

test('life table: the default rates give e₀ 68.89, e₁ 69.96, e₆₀ 16.88 and e₆₅ 13.47 years, with 79.5% reaching 60 and 71.6% reaching 65', () => {
  const t = lifeTable(DEFAULT_MX);
  near(t.e[0], 68.8915897398395);
  near(t.e[1], 69.96154730472935);
  near(t.e[groupAt(60)], 16.880382575646866);
  near(t.e[groupAt(65)], 13.473986977169737);
  near(t.l[groupAt(60)] / 100000, 0.7951944038224121);
  near(t.l[groupAt(65)] / 100000, 0.7158638457213639);
  near(t.q[0], 0.03 / (1 + 0.9 * 0.03));
  near(t.q[1], (4 * 0.002) / (1 + 2.5 * 0.002));
  near(t.q[2], (5 * 0.0006) / (1 + 2.5 * 0.0006));
  const v = (label) => value(LIFE, {}, label);
  near(v('Life expectancy at birth'), 68.8915897398395);
  near(v('Life expectancy at age 1'), 69.96154730472935);
  near(v('Life expectancy at age 60'), 16.880382575646866);
  near(v('Life expectancy at age 65'), 13.473986977169737);
  near(v('Survival from birth to age 60'), 0.7951944038224121);
  near(v('Survival from birth to age 65'), 0.7158638457213639);
  near(v('Infant mortality'), 30 / 1.027);
  near(v('Under-five mortality'), (1 - 96306.10336826094 / 100000) * 1000);
});

test('life table: the columns are consistent (deaths add to the radix, T and e follow from L and l)', () => {
  const t = lifeTable(DEFAULT_MX, { radix: 100000 });
  near(t.d.reduce((a, b) => a + b, 0), 100000, 1e-12);
  near(t.T[0], t.L.reduce((a, b) => a + b, 0), 1e-12);
  near(t.e[0], t.T[0] / t.l[0], 1e-12);
  for (let i = 0; i < 18; i++) {
    assert.ok(t.l[i + 1] < t.l[i]);
    near(t.l[i] - t.d[i], t.l[i + 1], 1e-12);
    near(t.T[i] - t.T[i + 1], t.L[i], 1e-9);
  }
  near(t.L[18], t.l[18] / 0.22, 1e-12);
  near(t.d[18], t.l[18]);
  assert.equal(t.q[18], 1);
  assert.equal(t.ages.length, 19);
  assert.equal(LIFE_AGES[18], '85+');
  assert.deepEqual([0, 1, 5, 60, 65, 85].map(groupAt), [0, 1, 2, 13, 14, 18]);
});

test('life table: with no deaths below 85 and an open-group rate of 0.1, e₀ is 85 + 1/0.1 = 95 years', () => {
  const t = lifeTable([...Array(18).fill(0), 0.1]);
  near(t.e[0], 95);
  near(t.e[18], 10);
  assert.equal(t.l[17], 100000);
  const radix1 = lifeTable(DEFAULT_MX, { radix: 1 });
  near(radix1.e[0], lifeTable(DEFAULT_MX).e[0], 1e-12);
  near(radix1.l[13], lifeTable(DEFAULT_MX).l[13] / 100000, 1e-12);
});

test('life table: probabilities qx give the same table as the rates they came from', () => {
  const t = lifeTable(DEFAULT_MX, { a0: 0.3, a1: 1.4 });
  const fromQ = lifeTable([...t.q.slice(0, 18), DEFAULT_MX[18]], { fromQ: true, a0: 0.3, a1: 1.4 });
  for (let i = 0; i < 19; i++) near(fromQ.m[i], DEFAULT_MX[i], 1e-12);
  near(fromQ.e[0], t.e[0], 1e-12);
  const qx = t.q.slice(0, 18).map((q) => q.toFixed(8)).join(', ');
  const out = value(LIFE, { input: 'qx', rates: `${qx}, 0.22`, a0: '0.3', a1: '1.4' }, 'Life expectancy at birth');
  near(out, t.e[0], 1e-6);
  near((5 * 0.002) / (1 + 2.5 * 0.002), 0.009950248756218905);
  near(lifeTable([...Array(2).fill(0), 0.00995024875621890, ...Array(15).fill(0), 0.1], { fromQ: true }).m[2], 0.002, 1e-12);
});

test('life table: the table has 19 age groups with the open 85+ group last, and radix sets the decimals shown', () => {
  const { table } = calc(LIFE);
  assert.deepEqual(table.head, ['Age group', 'n', 'mx', 'qx', 'lx', 'dx', 'Lx', 'Tx', 'ex']);
  assert.equal(table.rows.length, 19);
  assert.deepEqual(table.rows[0].slice(0, 2), ['0', 1]);
  assert.deepEqual(table.rows[1].slice(0, 2), ['1–4', 4]);
  assert.deepEqual([table.rows[18][0], table.rows[18][1], table.rows[18][3]], ['85+', '∞', 1]);
  assert.equal(table.rows[0][4], 100000);
  assert.deepEqual(table.fmt.slice(4, 8), [0, 0, 0, 0]);
  assert.deepEqual(calc(LIFE, { radix: '1' }).table.fmt.slice(4, 8), [5, 5, 5, 5]);
  assert.equal(calc(LIFE, { radix: '1' }).table.rows[0][4], 1);
});

test('life table: wrong counts, impossible rates and out-of-range factors are rejected', () => {
  const eighteen = DEFAULT_MX.slice(0, 18).join(', ');
  fails(LIFE, { rates: eighteen }, /enter exactly 19 values, not 18/);
  fails(LIFE, { rates: '' }, /required/);
  fails(LIFE, { rates: `${eighteen}, abc` }, /not a number/);
  fails(LIFE, { rates: `10, ${DEFAULT_MX.slice(1).join(', ')}` }, /Age 0: the death rate is too high/);
  fails(LIFE, { rates: `${DEFAULT_MX.slice(0, 18).join(', ')}, 0` }, /open 85\+ group must be greater than 0/);
  fails(LIFE, { rates: `-0.1, ${DEFAULT_MX.slice(1).join(', ')}` }, /at least 0/);
  fails(LIFE, { input: 'qx', rates: `1, ${DEFAULT_MX.slice(1).join(', ')}` }, /Age 0: the probability q must be below 1/);
  fails(LIFE, { a0: '1.5' }, /at most 1/);
  fails(LIFE, { a1: '5' }, /at most 4/);
  fails(LIFE, { radix: '0' }, /at least 1/);
});
