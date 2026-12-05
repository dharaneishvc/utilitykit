import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/geometry-more.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { CIRCLE_FACTS, TANGENT_TABLE, angleFacts, chordFromTwo, commonTangents, segments } from '../../site/src/lib/geometry-more-circles.js';

const GROUPS = { 'circle-chord-theorems-calculator': 'Circles' };
const ID = 'circle-chord-theorems-calculator';

const tool = (id) => tools.find((t) => t.id === id) ?? assert.fail(`missing tool ${id}`);
const out = (raw = {}) => {
  const r = run(tool(ID), raw);
  assert.ok(r.ok, `${ID}: ${r.error}`);
  return r.out;
};
const rows = (raw) => Object.fromEntries(out(raw).rows.map((r) => [r.label, r.value]));
const fails = (raw, pattern) => {
  const r = run(tool(ID), raw);
  assert.equal(r.ok, false, `should reject ${JSON.stringify(raw)}`);
  assert.match(r.error, pattern);
};
const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≉ ${b}`);

test('every tool sits in a declared topic of the geometry subject, with a crisp description and 8 to 12 keywords', () => {
  for (const [id, group] of Object.entries(GROUPS)) {
    const t = tool(id);
    assert.equal(t.group, group, id);
    assert.ok(CATEGORY_BY_ID.geometry.topics.includes(t.group), `${id}: "${t.group}" is not a topic of geometry`);
    assert.ok(t.desc.length <= 140, `${id}: desc is ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${id}: ${t.keywords.length} keywords`);
  }
  assert.deepEqual(tools.map((t) => t.id).filter((id) => !(id in GROUPS)), [], 'tool missing from GROUPS');
});

// ---- chord, radius and distance ----

test('lib circles: Pythagorean triples give exact chords, distances and radii', () => {
  for (const [r, d, c] of [[13, 5, 24], [5, 3, 8], [10, 8, 12], [17, 8, 30], [6.5, 2.5, 12], [7, 0, 14]]) {
    const a = chordFromTwo(r, d, null);
    const b = chordFromTwo(r, null, c);
    const e = chordFromTwo(null, d, c);
    near(a.c, c);
    near(b.d, d);
    near(e.r, r);
    assert.deepEqual([a.key, b.key, e.key], ['c', 'd', 'r']);
  }
  const x = chordFromTwo(13, 5, null);
  assert.equal(x.working, 'c = 2√(r² − d²) = 2√(13² − 5²) = 2√144 = 24');
  assert.equal(chordFromTwo(13, null, 24).working, 'd = √(r² − (c ÷ 2)²) = √(13² − 12²) = √25 = 5');
  assert.equal(chordFromTwo(null, 5, 24).working, 'r = √(d² + (c ÷ 2)²) = √(5² + 12²) = √169 = 13');
  near(x.half, 12);
  near(x.sagitta, 8);
  near(x.angle, 2 * Math.asin(12 / 13) * (180 / Math.PI));
  near(chordFromTwo(7, 0, null).angle, 180);
});

test('lib circles: chord mistakes are explained', () => {
  assert.throws(() => chordFromTwo(13, 5, 24), /Leave one of the radius/);
  assert.throws(() => chordFromTwo(13, null, null), /any two of the radius/);
  assert.throws(() => chordFromTwo(null, null, null), /any two of the radius/);
  assert.throws(() => chordFromTwo(5, 5, null), /less than the radius/);
  assert.throws(() => chordFromTwo(5, 6, null), /less than the radius/);
  assert.throws(() => chordFromTwo(5, null, 10.5), /longer than the diameter \(2r = 10\)/);
  assert.equal(chordFromTwo(5, null, 10).d, 0, 'a chord equal to the diameter passes through the centre');
});

test('circle-chord-theorems-calculator: the default is the 5-12-13 chord of length 24 with its working', () => {
  const o = out();
  assert.equal(o.rows[0].label, 'Chord length c');
  assert.equal(o.rows[0].value, 24);
  const r = rows();
  assert.equal(r.Working, 'c = 2√(r² − d²) = 2√(13² − 5²) = 2√144 = 24');
  assert.equal(r['Half the chord (c ÷ 2)'], 12);
  assert.equal(r['Height of the minor segment (r − d)'], 8);
  near(r['Angle the chord makes at the centre'], 134.760270103919);
  assert.equal(o.table, undefined);
});

test('circle-chord-theorems-calculator: any two of radius, distance and chord solve for the third', () => {
  assert.equal(rows({ c: '', d: '5', r: '13' })['Chord length c'], 24);
  assert.equal(rows({ r: '13', d: '', c: '24' })['Distance of the chord from the centre d'], 5);
  assert.equal(rows({ r: '', d: '5', c: '24' })['Radius r'], 13);
  const diameter = out({ r: '7', d: '', c: '14' });
  assert.equal(diameter.rows[0].value, 0);
  assert.match(diameter.rows.at(-1).hint, /diameter/);
  fails({ r: '13', d: '5', c: '24' }, /Leave one of the radius/);
  fails({ r: '13', d: '', c: '' }, /any two of the radius/);
  fails({ r: '5', d: '5', c: '' }, /less than the radius/);
  fails({ r: '5', d: '', c: '11' }, /longer than the diameter/);
  fails({ r: '0', d: '', c: '4' }, /greater than 0/);
});

// ---- chords, secants and tangents ----

test('lib circles: intersecting chords, secants and tangent-secant satisfy the power of a point', () => {
  const chords = segments('chords', [6, 4, 3, null]);
  assert.deepEqual(chords.vals, [6, 4, 3, 8]);
  assert.equal(chords.working, '6 × 4 = 3 × PD, so PD = 6 × 4 ÷ 3 = 8');
  assert.deepEqual(chords.extra, [['First chord AB = PA + PB', 10], ['Second chord CD = PC + PD', 11]]);
  assert.deepEqual(segments('chords', [null, 4, 3, 8]).vals, [6, 4, 3, 8]);
  assert.deepEqual(segments('chords', [6, null, 3, 8]).vals, [6, 4, 3, 8]);
  assert.deepEqual(segments('chords', [6, 4, null, 8]).vals, [6, 4, 3, 8]);
  const secants = segments('secants', [3, 12, 4, null]);
  assert.deepEqual(secants.vals, [3, 12, 4, 9]);
  assert.deepEqual(secants.extra, [['Chord AB inside the circle = PB − PA', 9], ['Chord CD inside the circle = PD − PC', 5]]);
  const tangent = segments('tangent', [null, 4, 9, 123]);
  assert.deepEqual(tangent.vals, [6, 4, 9], 'the fourth value is ignored for a tangent');
  assert.equal(tangent.working, 'PT² = 4 × 9, so PT = √(4 × 9) = 6');
  assert.deepEqual(segments('tangent', [6, null, 9, null]).vals, [6, 4, 9]);
  assert.deepEqual(segments('tangent', [6, 4, null, null]).vals, [6, 4, 9]);
  assert.deepEqual(segments('tangent', [12, 8, 18, null]).extra, [['Chord AB inside the circle = PB − PA', 10]]);
  assert.equal(segments('tangent', [6, null, 9, null]).working, '6² = PA × 9, so PA = 6² ÷ 9 = 4');
});

test('lib circles: checking all lengths, with exact decimals', () => {
  const ok = segments('chords', [6, 4, 3, 8]);
  assert.equal(ok.holds, true);
  assert.equal(ok.working, 'PA × PB = PC × PD: 24 = 24');
  const bad = segments('chords', [6, 4, 3, 9]);
  assert.equal(bad.holds, false);
  assert.equal(bad.working, 'PA × PB = PC × PD: 24 ≠ 27');
  assert.equal(segments('chords', [0.1, 0.3, 0.2, 0.15]).holds, true, '0.1 × 0.3 = 0.2 × 0.15 exactly');
  assert.equal(segments('tangent', [6, 4, 9, null]).holds, true);
  assert.equal(segments('tangent', [6, 4, 10, null]).holds, false);
});

test('lib circles: lengths that cannot come from one figure are rejected', () => {
  assert.throws(() => segments('chords', [6, null, null, 8]), /Enter all but one of PA, PB, PC, PD/);
  assert.throws(() => segments('tangent', [null, null, 9, null]), /Enter all but one of PT, PA, PB/);
  assert.throws(() => segments('secants', [5, 4, 2, null]), /whole secant must be longer than its outside part/);
  assert.throws(() => segments('secants', [3, 12, 4, 2]), /PB > PA and PD > PC/);
  assert.throws(() => segments('secants', [6, null, 4, 3]), /PB > PA and PD > PC/, 'a solved PB below PA');
  assert.throws(() => segments('tangent', [6, 9, 4, null]), /whole secant, so it must be longer than PA/);
  assert.throws(() => segments('tangent', [6, 9, null, null]), /whole secant/, 'a solved PB of 36 ÷ 9 = 4 is below PA');
});

test('circle-chord-theorems-calculator: product mode defaults to chords 6 × 4 = 3 × PD', () => {
  const o = out({ mode: 'product' });
  assert.equal(o.rows[0].label, 'Length PD');
  assert.equal(o.rows[0].value, 8);
  assert.equal(o.rows[0].hint, 'part PD of the second chord');
  const r = rows({ mode: 'product' });
  assert.equal(r.Working, '6 × 4 = 3 × PD, so PD = 6 × 4 ÷ 3 = 8');
  assert.equal(r['Both sides: PA × PB = PC × PD'], 24);
  assert.equal(r['First chord AB = PA + PB'], 10);
  assert.equal(r['Second chord CD = PC + PD'], 11);
});

test('circle-chord-theorems-calculator: secants, tangent and secant, and the check', () => {
  const secants = rows({ mode: 'product', kind: 'secants', v1: '3', v2: '12', v3: '4', v4: '' });
  assert.equal(secants['Length PD'], 9);
  assert.equal(secants['Chord CD inside the circle = PD − PC'], 5);
  const tangent = out({ mode: 'product', kind: 'tangent', v1: '', v2: '4', v3: '9', v4: '' });
  assert.equal(tangent.rows[0].label, 'Length PT');
  assert.equal(tangent.rows[0].value, 6);
  assert.equal(tangent.rows[0].hint, 'tangent PT');
  assert.equal(rows({ mode: 'product', kind: 'tangent', v1: '6', v2: '', v3: '9' })['Length PA'], 4);
  assert.equal(rows({ mode: 'product', kind: 'tangent', v1: '6', v2: '4', v3: '', v4: '5' })['Length PB'], 9, 'v4 is ignored for a tangent');
  assert.equal(rows({ mode: 'product', v4: '8' })['Does the theorem hold?'], 'Yes');
  const wrong = out({ mode: 'product', v4: '9' });
  assert.equal(wrong.rows[0].value, 'No');
  assert.deepEqual(wrong.rows.slice(2).map((r) => [r.label, r.value]), [['Left side', 24], ['Right side', 27]]);
  fails({ mode: 'product', v3: '', v4: '' }, /Enter all but one of PA, PB, PC, PD/);
  fails({ mode: 'product', kind: 'secants', v1: '5', v2: '4', v3: '2', v4: '' }, /whole secant must be longer/);
  fails({ mode: 'product', v1: '0' }, /greater than 0/);
});

// ---- common tangents ----

test('lib circles: the number and lengths of common tangents for every position', () => {
  const sep = commonTangents(7, 3, 13);
  assert.equal(sep.count, 4);
  near(sep.direct, Math.sqrt(153));
  near(sep.transverse, Math.sqrt(69));
  near(sep.sum, 10);
  near(sep.diff, 4);
  const equal = commonTangents(5, 5, 12);
  assert.equal(equal.count, 4);
  near(equal.direct, 12, 1e-12);
  near(equal.transverse, Math.sqrt(44));
  const ext = commonTangents(7, 3, 10);
  assert.deepEqual([ext.count, ext.transverse], [3, null]);
  near(ext.direct, Math.sqrt(84));
  const cross = commonTangents(7, 3, 8);
  assert.deepEqual([cross.count, cross.transverse], [2, null]);
  near(cross.direct, Math.sqrt(48));
  const inner = commonTangents(7, 3, 4);
  assert.deepEqual([inner.count, inner.direct, inner.transverse], [1, null, null]);
  assert.deepEqual([commonTangents(7, 3, 2).count, commonTangents(7, 3, 0).count], [0, 0], 'one circle inside the other, also concentric');
  near(commonTangents(9, 4, 13).direct, 12);
  assert.equal(commonTangents(9, 4, 13).count, 3);
  near(commonTangents(8, 3, 13).direct, 12);
  near(commonTangents(4, 1, 5).direct, 4);
  assert.equal(commonTangents(0.1, 0.2, 0.3).count, 3, 'decimals are compared exactly');
  assert.equal(commonTangents(0.7, 0.3, 0.4).count, 1);
  assert.throws(() => commonTangents(5, 5, 0), /infinitely many/);
});

test('lib circles: the position table lists the five cases from 4 to 0 tangents', () => {
  assert.deepEqual(TANGENT_TABLE.map((r) => r[2]), ['4 (2 direct and 2 transverse)', '3 (2 direct and 1 at the point of contact)', '2 (both direct)', '1 (at the point of contact)', '0']);
  for (const [r1, r2, D] of [[7, 3, 13], [7, 3, 10], [7, 3, 8], [7, 3, 4], [7, 3, 2]]) {
    const t = commonTangents(r1, r2, D);
    assert.equal(TANGENT_TABLE[t.index][2].split(' ')[0], String(t.count));
  }
});

test('circle-chord-theorems-calculator: common tangents of the default circles', () => {
  const o = out({ mode: 'tangents' });
  assert.equal(o.rows[0].label, 'Common tangents');
  assert.equal(o.rows[0].value, 4);
  assert.match(o.rows[0].hint, /Separate/);
  const r = rows({ mode: 'tangents' });
  near(r['Length of each direct common tangent'], 12.369316876852983);
  near(r['Length of each transverse common tangent'], 8.306623862918075);
  assert.equal(r['Sum of the radii r₁ + r₂'], 10);
  assert.equal(r['Difference of the radii |r₁ − r₂|'], 4);
  assert.equal(o.rows[1].hint, '√(D² − (r₁ − r₂)²) = √(13² − 4²) = √153');
  assert.equal(o.table.rows.length, 5);
  const touching = rows({ mode: 'tangents', D: '10' });
  assert.equal(touching['Common tangents'], 3);
  assert.equal('Length of each transverse common tangent' in touching, false);
  assert.equal(rows({ mode: 'tangents', D: '4' })['Common tangents'], 1);
  assert.equal('Length of each direct common tangent' in rows({ mode: 'tangents', D: '4' }), false);
  assert.equal(rows({ mode: 'tangents', D: '0' })['Common tangents'], 0);
  fails({ mode: 'tangents', r1: '5', r2: '5', D: '0' }, /infinitely many/);
  fails({ mode: 'tangents', r2: '0' }, /greater than 0/);
  fails({ mode: 'tangents', r1: '' }, /Enter both radii and the distance between the centres/);
  fails({ mode: 'tangents', D: '' }, /Enter both radii and the distance/);
  assert.equal(out({ r1: '', r2: '', D: '', ang: '' }).rows[0].value, 24, 'fields of other options may be left blank');
});

// ---- angles ----

test('lib circles: angle facts', () => {
  const central = angleFacts('central', 70);
  assert.deepEqual(central.rows.map((r) => r[1]), [35, 145]);
  assert.equal(central.working, 'Angle at the circumference = ½ × angle at the centre = ½ × 70° = 35°');
  assert.match(angleFacts('central', 180).rows[0][2], /semicircle/);
  assert.deepEqual(angleFacts('central', 300).rows.map((r) => r[1]), [150, 30], 'a reflex angle at the centre');
  const circ = angleFacts('circumference', 40);
  assert.deepEqual(circ.rows.map((r) => r[1]), [80, 140]);
  assert.match(angleFacts('circumference', 100).rows[0][2], /reflex/);
  assert.deepEqual(angleFacts('cyclic', 110).rows.map((r) => r[1]), [70, 110]);
  assert.deepEqual(angleFacts('tangent', 50).rows.map((r) => r[1]), [50, 100, 130]);
  for (const rel of ['circumference', 'cyclic', 'tangent']) assert.throws(() => angleFacts(rel, 180), /less than 180/, rel);
  assert.equal(CIRCLE_FACTS.length, 10);
  assert.equal(CIRCLE_FACTS[0][0], 'Angle in a semicircle');
});

test('circle-chord-theorems-calculator: angles mode shows the related angles, working and circle facts', () => {
  const o = out({ mode: 'angles' });
  assert.equal(o.rows[0].label, 'Angle at the circumference (same arc)');
  assert.equal(o.rows[0].value, 35);
  assert.equal(o.rows[0].unit, '°');
  assert.equal(o.rows.at(-1).label, 'Working');
  assert.equal(o.table.rows.length, 10);
  assert.equal(rows({ mode: 'angles', rel: 'circumference', ang: '40' })['Angle at the centre (same arc)'], 80);
  assert.equal(rows({ mode: 'angles', rel: 'cyclic', ang: '110' })['Opposite angle of the cyclic quadrilateral'], 70);
  assert.equal(rows({ mode: 'angles', rel: 'tangent', ang: '50' })['Angle in the alternate segment'], 50);
  fails({ mode: 'angles', rel: 'cyclic', ang: '180' }, /less than 180/);
  fails({ mode: 'angles', ang: '360' }, /less than 360/);
  fails({ mode: 'angles', ang: '0' }, /greater than 0/);
  fails({ mode: 'angles', ang: '' }, /Enter the angle/);
});
