import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { CATEGORIES } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import {
  parseMoves, walk, endDirection, bearing, handTimes, clockReading, paintedCubes, factorial, arrangements, wordRank, nthWord,
  pairs, knockout, gridCounts, seatingWays,
} from '../../site/src/lib/education-aptitude.js';
import { parseAnswers, parseResponses, parseQuestionList, scoreSheet, latestBirth, ageEligibility } from '../../site/src/lib/education-exams.js';
import { parseDate, isoDate } from '../../site/src/core/kit.js';

const tools = await loadTools({ cats: ['education'], strict: true });
const tool = (id) => tools.find((t) => t.id === id) ?? assert.fail(`missing tool ${id}`);
const out = (id, raw = {}) => {
  const r = run(tool(id), raw);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const val = (id, raw, label) => {
  const rows = out(id, raw).rows;
  const row = label == null ? rows[0] : rows.find((x) => x.label === label || x.label.startsWith(label));
  assert.ok(row, `${id}: no row "${label}" in ${rows.map((r) => r.label)}`);
  return row.value;
};
const fails = (id, raw, pattern) => {
  const r = run(tool(id), raw);
  assert.equal(r.ok, false, `${id} should fail for ${JSON.stringify(raw)}`);
  assert.match(r.error, pattern);
};
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`);
const d = (s) => parseDate(s);

// ---------- direction sense ----------

test('lib: direction moves are parsed in both modes and walked on a grid', () => {
  assert.deepEqual(parseMoves('F 10\nright 5\nl, 4\nB:2.5', false).map((m) => [m.text, m.code, m.dist]), [['F 10', 0, 10], ['RIGHT 5', 2, 5], ['L 4', 6, 4], ['B 2.5', 4, 2.5]]);
  assert.deepEqual(parseMoves('ne 5\nSW3; N 1;', true).map((m) => [m.code, m.dist]), [[1, 5], [5, 3], [0, 1]]);
  for (const bad of ['', 'F', 'F 5 m', 'X 5', 'NE 5', '5 F', 'F -5', 'F 1e3']) assert.throws(() => parseMoves(bad, false), (e) => /^(Enter at least|Move 1: write a turn \(F, L, R or B\))/.test(e.message), bad);
  assert.throws(() => parseMoves('F 5', true), /compass point/);
  assert.throws(() => parseMoves('F 5\n'.repeat(51), false), /at most 50/);
  assert.throws(() => parseMoves('F 2000000000', false), /too large/);
  const w = walk(parseMoves('F 10\nR 5\nR 4\nL 3', false), 0);
  assert.deepEqual([w.x, w.y, w.total, w.facing], [8, 6, 22, 'East']);
  assert.deepEqual(w.path.map((r) => r[4]), ['North', 'North', 'East', 'South', 'East']);
  assert.equal(walk(parseMoves('F 1', false), 6).facing, 'West'); // starting west
  assert.equal(endDirection(2, 10), 'North-East');
  assert.equal(endDirection(-3, -7), 'South-West');
  assert.equal(endDirection(0, -4), 'South');
  assert.equal(endDirection(5, 0), 'East');
  assert.equal(endDirection(0, 0), '');
  near(bearing(8, 6), 53.1301, 1e-4);
  near(bearing(0, -1), 180);
  near(bearing(-1, 0), 270);
  const noise = walk(parseMoves('NE 5\nE 3\nSW 5\nW 3', true), null);
  assert.deepEqual([noise.x, noise.y], [0, 0]); // no floating-point residue
});

test('direction sense calculator: textbook walks', () => {
  const id = 'direction-sense-calculator';
  const o = out(id, {});
  assert.deepEqual(o.rows.map((r) => r.value), [10, 'North-East', 'East', 8, 6, 22]); // 6-8-10 triangle
  assert.match(o.rows[1].hint, /53\.13°/);
  assert.deepEqual(o.table.rows[3], [3, 'R 4', 5, 6, 'South']);
  assert.equal(o.table.rows.length, 5);
  const west = out(id, { moves: 'F 10\nL 5\nL 10' });
  assert.deepEqual(west.rows.slice(0, 3).map((r) => r.value), [5, 'West', 'South']);
  const sw = out(id, { start: 'S', moves: 'F 5\nR 3\nL 2' }); // 5 km south, right (west) 3 km, left (south) 2 km
  near(sw.rows[0].value, Math.sqrt(58), 1e-4);
  assert.deepEqual([sw.rows[1].value, sw.rows[2].value, sw.rows[3].value, sw.rows[4].value], ['South-West', 'South', -3, -7]);
  near(val(id, { start: 'E', moves: 'F 10\nL 5' }), Math.sqrt(125), 1e-4);
  assert.equal(val(id, { moves: 'F 10\nR 2' }, 'Direction from the start'), 'North-East'); // both east and north, so North-East
  const back = out(id, { moves: 'F 5\nB 5' });
  assert.deepEqual(back.rows.slice(0, 3).map((r) => r.value), [0, 'Back at the starting point', 'South']);
  assert.equal(val(id, { moves: 'forward 3\nleft 4' }), 5);
  assert.equal(val(id, { mode: 'compass', moves: 'N 3\nE 4' }), 5);
  assert.equal(val(id, { mode: 'compass', moves: 'N 3\nE 4' }, 'Direction from the start'), 'North-East');
  near(val(id, { mode: 'compass', moves: 'NE 10' }, 'Net east (+) or west (−)'), 7.0711, 1e-4);
  assert.equal(val(id, { mode: 'compass', moves: 'NE 10\nSW 10' }), 0);
  assert.equal(out(id, { mode: 'compass', moves: 'N 3' }).table.rows[0][4], '—');
  fails(id, { moves: 'X 5' }, /Move 1: write a turn/);
  fails(id, { moves: 'F 10\nNE 5' }, /Move 2: write a turn/);
  fails(id, { mode: 'compass', moves: 'F 10' }, /compass point/);
  fails(id, { moves: 'F 5 m' }, /Move 1/);
  assert.equal(val(id, { moves: 'F 10; R 5; R 4; L 3' }), 10); // one line, ; between moves
});

// ---------- clock hands ----------

test('lib: clock-hand times match the textbook values', () => {
  const read = (deg) => handTimes(deg).map((n) => clockReading(n)).map((r) => `${r.hour || 12}:${r.minutes}`);
  assert.deepEqual(read(0), ['12:0', '1:5 5/11', '2:10 10/11', '3:16 4/11', '4:21 9/11', '5:27 3/11', '6:32 8/11', '7:38 2/11', '8:43 7/11', '9:49 1/11', '10:54 6/11']);
  const right = handTimes(90).map(clockReading);
  assert.equal(right.length, 22);
  assert.deepEqual(right.filter((r) => r.hour === 3).map((r) => r.minutes), ['0', '32 8/11']);
  assert.deepEqual(right.filter((r) => r.hour === 7).map((r) => r.minutes), ['21 9/11', '54 6/11']);
  assert.deepEqual(handTimes(180).filter((n) => n >= 6 * 660 && n < 7 * 660).map((n) => clockReading(n).minutes), ['0']);
  assert.equal(handTimes(180).length, 11);
  assert.equal(handTimes(30).length, 22);
  assert.equal(clockReading(3 * 660 + 180).time, '03:16:21.82');
  assert.equal(clockReading(180).time, '12:16:21.82');
  assert.equal(clockReading(11 * 660 + 659).time.slice(0, 5), '11:59');
  assert.equal(clockReading(37.3 * 2).minutes, '6.7818'); // a decimal angle gives decimal minutes
  // whatever the angle, the hands really are that far apart
  for (const deg of [0, 17.5, 30, 45, 90, 137.25, 180]) {
    for (const n of handTimes(deg)) {
      const t = n / 11; // minutes after 12:00
      const gap = (((6 * t - 0.5 * t) % 360) + 360) % 360;
      near(Math.min(gap, 360 - gap), deg, 1e-9);
    }
  }
});

test('clock hands time finder: counts, windows and rules', () => {
  const id = 'clock-hands-time-finder';
  const o = out(id, {});
  assert.deepEqual(o.rows.slice(0, 3).map((r) => r.value), [22, 22, 44]);
  assert.equal(o.table.rows.length, 22);
  assert.deepEqual(o.table.rows[0], ['12', '12:16:21.82', '16 4/11']);
  const between3and4 = out(id, { from: '3', to: '4' });
  assert.deepEqual(between3and4.table.rows, [['3', '03:00:00.00', '0'], ['3', '03:32:43.64', '32 8/11']]);
  assert.equal(between3and4.rows[0].value, 2);
  assert.deepEqual(out(id, { angle: '0', from: '4', to: '5' }).table.rows, [['4', '04:21:49.09', '21 9/11']]);
  assert.deepEqual(out(id, { angle: '0' }).rows.slice(0, 3).map((r) => r.value), [11, 11, 22]);
  assert.deepEqual(out(id, { angle: '180' }).rows.slice(0, 3).map((r) => r.value), [11, 11, 22]);
  assert.deepEqual(out(id, { angle: 'custom', custom: '30' }).rows.slice(0, 3).map((r) => r.value), [22, 22, 44]);
  assert.deepEqual(out(id, { angle: 'custom', custom: '30', from: '4', to: '5' }).table.rows.map((r) => r[2]), ['16 4/11', '27 3/11']); // 4:16 4/11 and 4:27 3/11
  assert.deepEqual(out(id, { angle: 'custom', custom: '0' }).rows.slice(0, 3).map((r) => r.value), [11, 11, 22]); // same as overlap
  assert.equal(out(id, { angle: 'custom', custom: '12.25' }).table.rows[0][2].includes('/'), false);
  const none = out(id, { angle: '180', from: '5', to: '6' }); // no straight-line time between 5 and 6
  assert.equal(none.rows[0].value, 0);
  assert.equal(none.table, undefined);
  fails(id, { from: '5', to: '5' }, /after/);
  fails(id, { from: '9', to: '3' }, /after/);
  fails(id, { from: '12' }, /at most 11/);
});

// ---------- painted cubes ----------

test('lib: painted cube counts agree with the closed forms', () => {
  const all = ['top', 'bottom', 'front', 'back', 'left', 'right'];
  for (let n = 2; n <= 8; n++) {
    const c = paintedCubes(n, n, n, all);
    assert.deepEqual([c[3], c[2], c[1], c[0]], [8, 12 * (n - 2), 6 * (n - 2) ** 2, (n - 2) ** 3], `n = ${n}`);
  }
  for (const [l, b, h] of [[4, 3, 2], [5, 6, 3], [2, 9, 4]]) {
    const c = paintedCubes(l, b, h, all);
    assert.deepEqual([c[3], c[2], c[1], c[0]], [
      8, 4 * (l - 2 + b - 2 + h - 2), 2 * ((l - 2) * (b - 2) + (b - 2) * (h - 2) + (h - 2) * (l - 2)), (l - 2) * (b - 2) * (h - 2),
    ]);
    assert.equal(c.reduce((a, x) => a + x, 0), l * b * h);
  }
  const top = paintedCubes(4, 4, 4, ['top']);
  assert.deepEqual([top[1], top[0]], [16, 48]);
  const ends = paintedCubes(3, 3, 3, ['top', 'bottom']);
  assert.deepEqual([ends[1], ends[0]], [18, 9]);
  assert.deepEqual(paintedCubes(2, 2, 2, []), [8, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(paintedCubes(1, 1, 1, all), [0, 0, 0, 0, 0, 0, 1]); // one cube with every face painted
  const slab = paintedCubes(1, 3, 3, all); // both big faces of every cube are painted
  assert.deepEqual([slab[2], slab[3], slab[4]], [1, 4, 4]);
  assert.deepEqual(paintedCubes(2, 1, 1, ['left', 'right']), [0, 2, 0, 0, 0, 0, 0]);
});

test('painted cube counts calculator', () => {
  const id = 'painted-cube-counts';
  const o = out(id, {});
  assert.deepEqual(o.rows.map((r) => [r.label, r.value]), [
    ['Cubes with 3 painted faces', 8], ['Cubes with 2 painted faces', 24], ['Cubes with 1 painted face', 24], ['Cubes with 0 painted faces', 8],
    ['Small cubes in all', 64], ['Cuts to separate every small cube', 9],
  ]);
  const five = out(id, { l: '5', b: '5', h: '5' }).rows.map((r) => r.value);
  assert.deepEqual(five.slice(0, 4), [8, 36, 54, 27]);
  const cuboid = out(id, { l: '4', b: '3', h: '2' }).rows.map((r) => r.value);
  assert.deepEqual(cuboid, [8, 12, 4, 0, 24, 6]);
  const topOnly = out(id, { bottom: '', front: '', back: '', left: '', right: '' }).rows.map((r) => r.value);
  assert.deepEqual(topOnly.slice(0, 4), [0, 0, 16, 48]);
  const slab = out(id, { l: '1', b: '3', h: '3' });
  assert.deepEqual(slab.rows.find((r) => r.label === 'Cubes with 4 or more painted faces').value, 4);
  assert.equal(val(id, { l: '20', b: '20', h: '20' }, 'Cubes with 1 painted face'), 6 * 18 * 18);
  assert.equal(val(id, { l: '20', b: '20', h: '20' }, 'Cuts to separate every small cube'), 57);
  assert.equal(val(id, { l: '1', b: '1', h: '1' }, 'Cuts to separate every small cube'), 0);
  fails(id, { l: '21' }, /at most 20/);
  fails(id, { h: '0' }, /at least 1/);
});

// ---------- word rank ----------

const sortedPerms = (s) => {
  const seen = new Set();
  const go = (rest, acc) => {
    if (!rest.length) seen.add(acc);
    for (let i = 0; i < rest.length; i++) go(rest.slice(0, i) + rest.slice(i + 1), acc + rest[i]);
  };
  go(s, '');
  return [...seen].sort();
};

test('lib: word rank and nth word agree with brute force', () => {
  assert.equal(wordRank('BANK').rank, 8n);
  assert.equal(wordRank('MOTHER').rank, 309n);
  assert.equal(wordRank('SACHIN').rank, 601n);
  assert.deepEqual(wordRank('BANK').steps.map((s) => [s.letter, s.smaller.join(''), s.count]), [['B', 'A', 6n], ['A', '', 0n], ['N', 'K', 1n], ['K', '', 0n]]);
  assert.equal(arrangements([2, 0, 2, 1].concat(Array(22).fill(0))), 30n);
  assert.equal(factorial(15), 1307674368000n);
  let seed = 7;
  const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const words = ['A', 'ZZ', 'LEVEL', 'INDIA', 'BOOKKEEPER'.slice(0, 7), 'AAAAAAA', 'ABCDEFG', 'CAT', 'TOOT'];
  for (let i = 0; i < 12; i++) words.push(Array.from({ length: 1 + Math.floor(next() * 7) }, () => 'ABCD'[Math.floor(next() * 4)]).join(''));
  for (const w of words) {
    const all = sortedPerms(w);
    assert.equal(wordRank(w).total, BigInt(all.length), w);
    for (const [i, p] of all.entries()) {
      if (i % 7 !== 0 && i !== all.length - 1) continue;
      assert.equal(wordRank(p).rank, BigInt(i + 1), `${p} in ${w}`);
      assert.equal(nthWord(w, BigInt(i + 1)).word, p, `${i + 1}th of ${w}`);
    }
  }
  assert.throws(() => nthWord('BANK', 25n), /only 24 different arrangements/);
  assert.throws(() => nthWord('BANK', 0n), /only 24/);
  assert.equal(wordRank('ABCDEFGHIJKLMNO').total, 1307674368000n);
});

test('dictionary rank calculator', () => {
  const id = 'dictionary-rank-of-word-calculator';
  const o = out(id, {});
  assert.deepEqual(o.rows.map((r) => [r.label, r.value]), [
    ['Rank of BANK', 8], ['Total distinct arrangements', 24], ['First word in dictionary order', 'ABKN'], ['Last word in dictionary order', 'NKBA'],
  ]);
  assert.equal(o.rows[1].hint, '4!');
  assert.deepEqual(o.table.rows, [[1, 'B', 'A', 6], [2, 'A', '—', 0], [3, 'N', 'K', 1], [4, 'K', '—', 0]]);
  assert.equal(val(id, { word: 'mother' }), 309);
  assert.equal(val(id, { word: ' Sachin ' }), 601);
  assert.equal(val(id, { word: 'LEVEL' }, 'Total distinct'), 30);
  assert.equal(out(id, { word: 'LEVEL' }).rows[1].hint, '5! ÷ (2! × 2!)');
  assert.equal(val(id, { word: 'A' }), 1);
  assert.equal(val(id, { word: 'ABCDEFGHIJKLMNO' }, 'Total distinct'), 1307674368000);
  assert.equal(val(id, { word: 'ONMLKJIHGFEDCBA' }), 1307674368000);
  const nth = out(id, { mode: 'nth', n: '8' });
  assert.equal(nth.rows[0].value, 'BANK');
  assert.equal(nth.rows[0].label, 'Word number 8');
  assert.equal(val(id, { mode: 'nth', n: '1' }), 'ABKN');
  assert.equal(val(id, { mode: 'nth', n: '24' }), 'NKBA');
  assert.equal(nth.table.rows[0].length, 4);
  fails(id, { mode: 'nth', n: '25' }, /only 24 different arrangements/);
  fails(id, { word: 'BA NK' }, /1 to 15 letters/);
  fails(id, { word: 'B4NK' }, /1 to 15 letters/);
  fails(id, { word: 'ÉCOLE' }, /1 to 15 letters/);
  fails(id, { word: 'ABCDEFGHIJKLMNOP' }, /too long/);
});

// ---------- counting puzzles ----------

test('lib: counting puzzle formulas', () => {
  assert.equal(pairs(10), 45);
  assert.equal(pairs(1), 0);
  assert.deepEqual(knockout(16), { matches: 15, rounds: 4, draw: 16, byes: 0, firstRound: 8 });
  assert.deepEqual(knockout(10), { matches: 9, rounds: 4, draw: 16, byes: 6, firstRound: 2 });
  assert.deepEqual(knockout(3), { matches: 2, rounds: 2, draw: 4, byes: 1, firstRound: 1 });
  assert.deepEqual(knockout(1), { matches: 0, rounds: 0, draw: 1, byes: 0, firstRound: 0 });
  assert.deepEqual(gridCounts(8, 8), { rectangles: 1296, squares: 204 }); // a chessboard
  assert.deepEqual(gridCounts(5, 10), { rectangles: 825, squares: 130 });
  assert.deepEqual(gridCounts(1, 1), { rectangles: 1, squares: 1 });
  const ways = (o) => seatingWays({ circle: false, cond: 'none', n: 10, k: 2, boys: 5, girls: 5, ...o }).ways;
  assert.equal(ways({}), 3628800n);
  assert.equal(ways({ circle: true }), 362880n);
  assert.equal(ways({ cond: 'together' }), 725760n); // 2! × 9!
  assert.equal(ways({ cond: 'apart' }), 2903040n);
  assert.equal(ways({ circle: true, n: 8, cond: 'together' }), 1440n); // 2! × 6!
  assert.equal(ways({ circle: true, n: 8, cond: 'apart' }), 5040n - 1440n);
  assert.equal(ways({ circle: true, n: 4, k: 4, cond: 'together' }), 6n); // everyone together is every arrangement
  assert.equal(ways({ circle: true, n: 4, k: 4, cond: 'apart' }), 0n);
  assert.equal(ways({ n: 3, k: 3, cond: 'apart' }), 0n);
  assert.equal(ways({ cond: 'alternate' }), 28800n); // 2 × 5! × 5!
  assert.equal(ways({ cond: 'alternate', boys: 5, girls: 4 }), 2880n);
  assert.equal(ways({ cond: 'alternate', boys: 5, girls: 3 }), 0n);
  assert.equal(ways({ circle: true, cond: 'alternate' }), 2880n); // 4! × 5!
  assert.equal(ways({ circle: true, cond: 'alternate', boys: 5, girls: 4 }), 0n);
  assert.equal(ways({ circle: true, cond: 'alternate', boys: 1, girls: 1 }), 1n);
  assert.equal(ways({ cond: 'alternate', boys: 1, girls: 0 }), 1n);
  assert.throws(() => ways({ cond: 'alternate', boys: 0, girls: 0 }), /at least one/);
  assert.throws(() => ways({ n: 101 }), /at most 100/);
  assert.throws(() => ways({ cond: 'alternate', boys: 101 }), /at most 100/);
  assert.throws(() => ways({ n: 3, k: 4, cond: 'together' }), /cannot be more/);
  assert.equal(ways({ n: 3, k: 4 }), 6n, 'k is ignored without a condition');
});

test('counting puzzles calculator', () => {
  const id = 'counting-puzzles-calculator';
  const rowsOf = (raw) => Object.fromEntries(out(id, raw).rows.map((r) => [r.label, r.value]));
  assert.equal(val(id, {}), 45);
  assert.equal(val(id, {}, 'Working'), 'n(n − 1) ÷ 2 = 10 × 9 ÷ 2');
  assert.deepEqual(Object.values(rowsOf({ puzzle: 'league' })).slice(0, 3), [45, 90, 9]);
  assert.equal(rowsOf({ puzzle: 'league', n: '7' })['Rounds in a round-robin schedule'], 7);
  assert.equal(rowsOf({ puzzle: 'league', n: '1' })['Rounds in a round-robin schedule'], 0);
  assert.deepEqual(Object.values(rowsOf({ puzzle: 'knockout', n: '16' })).slice(0, 5), [15, 4, 0, 8, 16]);
  assert.deepEqual(Object.values(rowsOf({ puzzle: 'knockout', n: '10' })).slice(0, 5), [9, 4, 6, 2, 16]);
  assert.deepEqual(Object.values(rowsOf({ puzzle: 'grid', m: '8', n: '8' })).slice(0, 3), [1296, 204, 1092]);
  assert.deepEqual(Object.values(rowsOf({ puzzle: 'grid' })).slice(0, 3), [825, 130, 695]); // 5 rows × 10 columns
  assert.equal(val(id, { puzzle: 'row' }), 3628800);
  assert.equal(val(id, { puzzle: 'circle' }), 362880);
  assert.equal(val(id, { puzzle: 'row', cond: 'together' }), 725760);
  assert.equal(val(id, { puzzle: 'row', cond: 'together' }, 'Working'), '2! × 9!');
  assert.equal(val(id, { puzzle: 'row', cond: 'apart' }), 2903040);
  assert.equal(val(id, { puzzle: 'row', cond: 'apart' }, 'Working'), '10! − 2! × 9!');
  assert.equal(val(id, { puzzle: 'circle', n: '8', cond: 'together' }), 1440);
  assert.equal(val(id, { puzzle: 'row', cond: 'alternate' }), 28800);
  assert.equal(val(id, { puzzle: 'circle', cond: 'alternate' }), 2880);
  assert.equal(val(id, { puzzle: 'circle', cond: 'alternate', boys: '5', girls: '4' }), 0);
  assert.match(val(id, { puzzle: 'circle', cond: 'alternate', boys: '5', girls: '4' }, 'Working'), /equal/);
  assert.match(out(id, { puzzle: 'row', cond: 'together' }).rows[0].label, /Ways to seat 10 people in a row with 2 particular people together/);
  const exact = String([...Array(30).keys()].reduce((a, i) => a * BigInt(i + 1), 1n));
  const big = out(id, { puzzle: 'row', n: '30' }).rows[0];
  assert.equal(big.value, exact);
  assert.equal(big.hint, '33 digits');
  assert.equal(typeof val(id, { puzzle: 'row', cond: 'alternate', boys: '100', girls: '100' }), 'string');
  fails(id, { puzzle: 'row', n: '101' }, /at most 100/);
  fails(id, { puzzle: 'row', n: '5', k: '6', cond: 'together' }, /cannot be more/);
  fails(id, { puzzle: 'row', cond: 'alternate', boys: '0', girls: '0' }, /at least one/);
  fails(id, { n: '10001' }, /at most 10000/);
  fails(id, { k: '1' }, /at least 2/);
  assert.equal(val(id, { n: '10000' }), 49995000);
  assert.equal(val(id, { puzzle: 'grid', m: '1000', n: '10000' }), 500500 * 50005000);
});

// ---------- GATE ----------

test('GATE score and normalised marks', () => {
  const id = 'gate-score-normalisation-calculator';
  const o = out(id, {});
  assert.equal(o.rows[0].value, 608); // 350 + 550 × 24.4 / 52 = 608.08
  near(o.rows[1].value, 608.1, 1e-9);
  assert.match(o.rows[2].value, /^Yes/);
  assert.equal(o.rows[3].value, '350 + (900 − 350) × (52.4 − 28) ÷ (80 − 28)');
  assert.equal(val(id, { m: '28' }), 350); // the qualifying marks earn S_q
  assert.equal(val(id, { m: '80' }), 900); // the top average earns S_t
  assert.match(val(id, { m: '28' }, 'Qualifies'), /^Yes/);
  const low = out(id, { m: '27.5' });
  assert.match(low.rows[2].value, /^No/);
  assert.match(low.note, /no GATE score is issued/);
  assert.equal(val(id, { sq: '300', st: '1000', m: '54' }), 300 + (700 * 26) / 52);
  const norm = out(id, { mode: 'norm' });
  assert.equal(norm.rows[0].label, 'Normalised marks');
  near(norm.rows[0].value, 50, 1e-9); // (80 − 32)/(78 − 30) × (48 − 30) + 32
  assert.equal(norm.rows[1].value, 583); // 350 + 550 × 22 / 52 = 582.69
  near(val(id, { mode: 'norm', mij: '60', mti: '70', miq: '30', mgt: '80', mgq: '32' }, 'Normalised marks'), 32 + (48 / 40) * 30);
  assert.equal(val(id, { mode: 'norm', mij: '30', miq: '30' }, 'Normalised marks'), 32); // the session's mean + SD maps to the overall one
  fails(id, { mt: '28' }, /top-0.1% average must be more than the qualifying marks/);
  fails(id, { sq: '900' }, /S_t must be more than S_q/);
  fails(id, { mode: 'norm', mti: '30' }, /session’s top-0.1% average/);
  assert.equal(val(id, { mti: '30' }), 608, 'session numbers are ignored when scoring marks directly');
  assert.match(tool(id).note, /Unofficial/);
});

// ---------- MCQ scorer ----------

test('lib: answer lists are read in every format', () => {
  assert.deepEqual(parseAnswers('a b c d').list, ['A', 'B', 'C', 'D']);
  assert.deepEqual(parseAnswers('ABCD').list, ['A', 'B', 'C', 'D']);
  assert.deepEqual(parseAnswers('1,3;2  4').list, ['1', '3', '2', '4']);
  assert.deepEqual(parseAnswers('A').list, ['A']);
  const numbered = parseAnswers('1A 2.C 3-B 5:D');
  assert.deepEqual(numbered, { list: ['A', 'C', 'B', null, 'D'], numbered: true });
  assert.deepEqual(parseAnswers('A - C D', { blank: '-' }).list, ['A', null, 'C', 'D']);
  assert.deepEqual(parseAnswers('A-CD', { blank: '-' }).list, ['A', null, 'C', 'D']);
  assert.deepEqual(parseAnswers('1A 2X 3C', { blank: 'X' }).list, ['A', null, 'C']);
  assert.throws(() => parseAnswers('A B -', { label: 'Key' }), /Key: "-" is not one answer/);
  assert.throws(() => parseAnswers('AB C'), /"AB" is not one answer/);
  assert.throws(() => parseAnswers('  '), /enter the answers/);
  assert.throws(() => parseAnswers('A'.repeat(201)), /at most 200 questions/);
  assert.throws(() => parseAnswers('201A'), /1 to 200/);
  assert.throws(() => parseAnswers('0A'), /1 to 200/);
  assert.deepEqual([...parseQuestionList('5, 9-11 ; 2', 12, 'Dropped')].sort((a, b) => a - b), [2, 5, 9, 10, 11]);
  assert.equal(parseQuestionList('', 12, 'Dropped').size, 0);
  for (const bad of ['0', '13', '3-2', 'x', '1-', '99999999999999999999']) assert.throws(() => parseQuestionList(bad, 12, 'Dropped'), /Dropped: ".*" is not a question number from 1 to 12/, bad);
  const rs = parseResponses('Asha Rao: A B C\nB B -\n1:A 3:C', 3, '-');
  assert.deepEqual(rs.map((r) => [r.name, r.answers]), [['Asha Rao', ['A', 'B', 'C']], ['Student 2', ['B', 'B', null]], ['Student 3', ['A', null, 'C']]]);
  assert.equal(parseResponses('A B C', 3, '-')[0].name, 'Your answers');
  assert.throws(() => parseResponses('Asha: A B', 3, '-'), /Responses \(Asha\): 2 answers but the key has 3/);
  assert.throws(() => parseResponses('A B C D', 3, '-'), /4 answers but the key has 3/);
  assert.throws(() => parseResponses('4A', 3, '-'), /4 answers but the key has 3/);
  assert.throws(() => parseResponses('\n \n', 3, '-'), /at least one line/);
  assert.throws(() => parseResponses('A B C\n'.repeat(201), 3, '-'), /at most 200 students/);
});

test('lib: scoring with negative marking and dropped questions', () => {
  const key = ['A', 'B', 'C', 'D', 'A'];
  const s = scoreSheet(key, ['A', 'B', 'C', 'A', null], { dropped: new Set(), plus: 4, minus: 1 });
  assert.deepEqual([s.correct, s.wrong, s.blank, s.marks], [3, [4], [5], 11]);
  near(s.percent, 55);
  near(s.accuracy, 75);
  const credited = scoreSheet(key, ['A', 'B', 'C', 'A', null], { dropped: new Set([4, 5]), plus: 4, minus: 1 });
  assert.deepEqual([credited.correct, credited.wrong, credited.blank, credited.marks], [5, [], [], 20]);
  const none = scoreSheet(key, [null, null, null, null, null], { dropped: new Set(), plus: 4, minus: 1 });
  assert.deepEqual([none.marks, none.accuracy], [0, null]);
  assert.equal(scoreSheet(key, ['B', 'A', 'D', 'B', 'B'], { dropped: new Set(), plus: 4, minus: 1 }).marks, -5);
  assert.equal(scoreSheet(key, ['A', 'B', 'C', 'D', 'B'], { dropped: new Set(), plus: 4, minus: 0.25 }).marks, 15.75); // no floating-point drift
});

test('MCQ answer key scorer: one student', () => {
  const id = 'mcq-answer-key-scorer';
  const one = { key: 'A B C D A', responses: 'A B C A -' };
  const o = out(id, one);
  assert.deepEqual(o.rows.map((r) => [r.label, r.value]), [
    ['Net marks', 11], ['Percentage', 55], ['Correct', 3], ['Wrong', 1], ['Unattempted', 1], ['Accuracy (of attempted)', 75],
    ['Wrong questions to review', '4'], ['Unattempted questions', '5'],
  ]);
  assert.equal(o.rows[0].unit, '/ 20');
  assert.deepEqual(o.table.rows, [[1, 'A', 'A', 'Correct'], [2, 'B', 'B', 'Correct'], [3, 'C', 'C', 'Correct'], [4, 'D', 'A', 'Wrong'], [5, 'A', '—', 'Unattempted']]);
  assert.equal(val(id, { ...one, dropped: '4' }, 'Net marks'), 16);
  assert.equal(out(id, { ...one, dropped: '4' }).table.rows[3][3], 'Credited (dropped)');
  assert.equal(val(id, { ...one, minus: '0' }, 'Net marks'), 12);
  assert.equal(val(id, { ...one, minus: '0.25' }, 'Net marks'), 11.75);
  assert.equal(val(id, { key: '1A 2B 3C 4D 5A', responses: '1A 2B 3C 4A' }, 'Net marks'), 11); // numbered responses leave 5 unattempted
  assert.equal(val(id, { key: 'ABCDA', responses: 'ABCA.', blank: '.' }, 'Net marks'), 11);
  assert.equal(val(id, { key: '1 3 2 4', responses: '1 3 4 -' }, 'Net marks'), 7); // numeric options
  assert.equal(val(id, { key: 'A B C', responses: 'C B A', minus: '2' }, 'Net marks'), 0); // 1 correct × 4 − 2 wrong × 2
  assert.equal(val(id, { key: 'A B', responses: '- -' }, 'Accuracy (of attempted)'), '—');
  assert.equal(val(id, { key: 'A B', responses: '- -' }, 'Wrong questions to review'), 'None');
  assert.equal(val(id, { key: 'A B C D', responses: 'Rahul: A B C D' }, 'Net marks'), 16);
  fails(id, { ...one, responses: 'A B C' }, /3 answers but the key has 5/);
  fails(id, { ...one, responses: 'A B C D E F' }, /6 answers but the key has 5/);
  fails(id, { ...one, dropped: '9' }, /Dropped questions: "9" is not a question number from 1 to 5/);
  fails(id, { ...one, blank: 'A' }, /"A" is also an answer in the key/);
  fails(id, { ...one, blank: ',' }, /one character/);
  fails(id, { ...one, key: '1A 3C' }, /question 2 has no answer/);
  fails(id, { ...one, key: 'AB C' }, /Answer key: "AB" is not one answer/);
  fails(id, { ...one, plus: '0' }, /greater than 0/);
  fails(id, { ...one, responses: '' }, /required/);
});

test('MCQ answer key scorer: random sheets match a plain re-count', () => {
  const id = 'mcq-answer-key-scorer';
  let seed = 9;
  const next = (n) => Math.floor(((seed = (seed * 48271) % 2147483647) / 2147483647) * n);
  const write = (answers) => {
    const kinds = [
      answers.map((a) => a ?? '-').join(' '),
      answers.map((a) => a ?? '-').join(''),
      answers.map((a, i) => (a == null ? '' : `${i + 1}${a}`)).filter(Boolean).join(' '),
    ];
    return kinds[answers.some((a) => a != null) ? next(3) : 0];
  };
  for (let c = 0; c < 60; c++) {
    const n = 1 + next(40);
    const key = Array.from({ length: n }, () => 'ABCD'[next(4)]);
    const students = Array.from({ length: 2 + next(5) }, () => key.map((k) => (next(4) === 0 ? null : next(5) < 2 ? k : 'ABCD'[next(4)])));
    const dropped = [...new Set(Array.from({ length: next(4) }, () => 1 + next(n)))];
    const plus = 1 + next(5);
    const minus = next(3) / 4;
    const o = out(id, {
      key: write(key), responses: students.map((a, i) => `S${i + 1}: ${write(a)}`).join('\n'), plus: String(plus), minus: String(minus), dropped: dropped.join(', '),
    });
    students.forEach((answers, i) => {
      let correct = 0;
      let wrong = 0;
      let blank = 0;
      answers.forEach((a, q) => {
        if (dropped.includes(q + 1) || a === key[q]) correct++;
        else if (a == null) blank++;
        else wrong++;
      });
      const marks = correct * plus - wrong * minus;
      const row = o.table.rows[i];
      assert.deepEqual([row[0], row[1], row[2], row[3]], [`S${i + 1}`, correct, wrong, blank], `case ${c}, student ${i + 1}`);
      near(row[4], marks, 1e-9);
      near(row[5], Math.round((marks / (n * plus)) * 1e4) / 100, 1e-9);
    });
  }
});

test('MCQ answer key scorer: a class', () => {
  const id = 'mcq-answer-key-scorer';
  const o = out(id, {});
  assert.deepEqual(o.rows.map((r) => r.value), [30.67, 76.67, 3, 'Asha (40)', 26]);
  assert.equal(o.rows[0].unit, '/ 40');
  assert.deepEqual(o.table.rows, [['Asha', 10, 0, 0, 40, 100, 'None'], ['Ravi', 7, 2, 1, 26, 65, '4, 9'], ['Meena', 7, 2, 1, 26, 65, '1, 5']]);
  const tied = out(id, { key: 'A B', responses: 'Ann: A B\nBob: A B\n- -' });
  assert.equal(tied.rows[3].value, 'Ann, Bob (8)');
  assert.equal(tied.table.rows[2][0], 'Student 3');
  assert.equal(val(id, { key: 'A B', responses: 'A B\nB A', plus: '1', minus: '1' }, 'Class average'), 0);
  const big = Array.from({ length: 200 }, (_, i) => `S${i + 1}: ${'A '.repeat(200)}`).join('\n');
  assert.equal(out(id, { key: 'A '.repeat(200), responses: big }).table.rows.length, 200);
});

// ---------- age eligibility ----------

const years = (s, n) => {
  const [y, m, day] = s.split('-').map(Number);
  const last = new Date(Date.UTC(y + n, m, 0)).getUTCDate();
  return isoDate(new Date(Date.UTC(y + n, m - 1, Math.min(day, last))));
};

test('lib: eligible birth dates are exactly those the age rule accepts', () => {
  assert.equal(isoDate(latestBirth(d('2024-01-01'), 18)), '2006-01-01');
  assert.equal(isoDate(latestBirth(d('2027-02-28'), 19)), '2008-02-29'); // a 29 February birthday is reached on 28 February
  assert.equal(isoDate(latestBirth(d('2028-02-29'), 21)), '2007-02-28');
  assert.equal(isoDate(latestBirth(d('2028-02-29'), 20)), '2008-02-29');
  for (const cutoff of ['2024-01-01', '2025-08-01', '2027-02-28', '2028-02-29', '2028-03-01', '2023-12-31']) {
    for (const strict of [true, false]) {
      const base = { cutoff: d(cutoff), minAge: 18, maxAge: 27, relax: 3, strict };
      const win = ageEligibility({ dob: d('2000-01-01'), ...base });
      const ok = (dob) => {
        const a = ageEligibility({ dob: d(dob), ...base });
        return !a.tooYoung && !a.tooOld;
      };
      const limit = 30 + (strict ? 0 : 1);
      for (const dob of [isoDate(win.earliestBirth), isoDate(win.latestBirth)]) assert.ok(ok(dob), `${dob} for cut-off ${cutoff}`);
      assert.equal(ok(isoDate(new Date(win.earliestBirth.getTime() - 864e5))), false);
      assert.equal(ok(isoDate(new Date(win.latestBirth.getTime() + 864e5))), false);
      // independent check of both edges with plain calendar arithmetic
      assert.ok(years(isoDate(win.latestBirth), 18) <= cutoff);
      assert.ok(years(isoDate(new Date(win.latestBirth.getTime() + 864e5)), 18) > cutoff);
      assert.ok(years(isoDate(win.earliestBirth), limit) > cutoff);
      assert.ok(years(isoDate(new Date(win.earliestBirth.getTime() - 864e5)), limit) <= cutoff);
    }
  }
  const a = ageEligibility({ dob: d('2001-03-15'), cutoff: d('2027-01-01'), minAge: 21, maxAge: 30, relax: 0, strict: true });
  assert.deepEqual(a.age, { y: 25, m: 9, d: 17, months: 309 });
  assert.equal(isoDate(a.crossesMax), '2031-03-15');
  assert.equal(isoDate(a.lastCutoff), '2031-03-14');
  assert.equal(isoDate(a.reachesMin), '2022-03-15');
});

test('exam age eligibility calculator: published notices', () => {
  const id = 'exam-age-eligibility-calculator';
  const row = (raw, label) => val(id, raw, label);
  assert.match(row({}, 'Eligible on the cut-off date?'), /^Yes/);
  assert.equal(row({}, 'Age on the cut-off date'), '25 years, 9 months, 17 days');
  assert.equal(row({}, 'Earliest eligible date of birth'), 'Thursday, 2 January 1997');
  assert.equal(row({}, 'Latest eligible date of birth'), 'Sunday, 1 January 2006');
  assert.equal(row({}, 'Last cut-off date you still qualify'), 'Friday, 14 March 2031');
  assert.equal(row({}, 'Time left before the upper limit'), '4 years, 2 months, 14 days');
  // "born not earlier than 2 August 1993 and not later than 1 August 2004" (age 21 to 32 on 1 August 2025)
  const upsc = { cutoff: '2025-08-01', minAge: '21', maxAge: '32', dob: '2000-01-01' };
  assert.equal(row(upsc, 'Earliest eligible date of birth'), 'Monday, 2 August 1993');
  assert.equal(row(upsc, 'Latest eligible date of birth'), 'Sunday, 1 August 2004');
  assert.equal(row({ ...upsc, relax: '3' }, 'Earliest eligible date of birth'), 'Thursday, 2 August 1990'); // OBC-style relaxation
  assert.equal(row({ ...upsc, relax: '5' }, 'Earliest eligible date of birth'), 'Tuesday, 2 August 1988');
  // "18 to 27 years as on 1 January": born between 2 January 1997 and 1 January 2006
  const ssc = { cutoff: '2024-01-01', minAge: '18', maxAge: '27', dob: '2000-01-01' };
  assert.equal(row(ssc, 'Earliest eligible date of birth'), 'Thursday, 2 January 1997');
  assert.equal(row(ssc, 'Latest eligible date of birth'), 'Sunday, 1 January 2006');
  assert.match(row({ ...ssc, dob: '1997-01-01' }, 'Eligible on the cut-off date?'), /^No: above the upper age limit/);
  assert.match(row({ ...ssc, dob: '1997-01-02' }, 'Eligible on the cut-off date?'), /^Yes/);
  assert.equal(row({ ...ssc, dob: '1997-01-01' }, 'Over the upper limit by'), '0 years, 0 months, 0 days'); // turned 27 on the cut-off
  assert.match(row({ ...ssc, dob: '2006-01-01' }, 'Eligible on the cut-off date?'), /^Yes/); // exactly 18
  assert.match(row({ ...ssc, dob: '2006-01-02' }, 'Eligible on the cut-off date?'), /^No: below the minimum age/);
  assert.equal(row({ ...ssc, dob: '2006-01-02' }, 'Time until the minimum age'), '0 years, 0 months, 1 day');
  // "must not be older than 27" lets in people up to 27 years 364 days
  const upto = { ...ssc, upper: 'upto' };
  assert.match(row({ ...upto, dob: '1997-01-01' }, 'Eligible on the cut-off date?'), /^Yes/);
  assert.match(row({ ...upto, dob: '1996-01-02' }, 'Eligible on the cut-off date?'), /^Yes/);
  assert.match(row({ ...upto, dob: '1996-01-01' }, 'Eligible on the cut-off date?'), /^No: above/);
  assert.equal(row(upto, 'Earliest eligible date of birth'), 'Tuesday, 2 January 1996');
  assert.equal(out(id, {}).rows[0].hint, 'at least 21 and not yet 30 years old');
  assert.equal(out(id, { upper: 'upto' }).rows[0].hint, 'at least 21 and at most 30 completed years');
  // leap-day birthdays reach each age on 28 February in common years
  assert.match(row({ dob: '2000-02-29', cutoff: '2021-02-28', minAge: '21', maxAge: '30' }, 'Eligible on the cut-off date?'), /^Yes/);
  assert.match(row({ dob: '2000-02-29', cutoff: '2021-02-27', minAge: '21', maxAge: '30' }, 'Eligible on the cut-off date?'), /^No: below/);
  fails(id, { dob: '2030-01-01' }, /on or before the cut-off date/);
  fails(id, { minAge: '30' }, /minimum age must be below/);
  fails(id, { minAge: '31', maxAge: '30', upper: 'upto' }, /minimum age must be below/);
  assert.match(row({ minAge: '30', upper: 'upto' }, 'Eligible on the cut-off date?'), /^No: below the minimum age/); // a minimum equal to the upper age is fine for "completed years"
  fails(id, { dob: '2023-02-29' }, /valid date/);
  fails(id, { maxAge: '0' }, /at least 1/);
  assert.match(tool(id).note, /official notice/);
});

test('every pack tool sits in a topic declared for its subject', () => {
  const topics = CATEGORIES.find((c) => c.id === 'education').topics;
  const groups = {
    'direction-sense-calculator': 'Aptitude and reasoning', 'clock-hands-time-finder': 'Aptitude and reasoning', 'painted-cube-counts': 'Aptitude and reasoning',
    'dictionary-rank-of-word-calculator': 'Aptitude and reasoning', 'counting-puzzles-calculator': 'Aptitude and reasoning',
    'gate-score-normalisation-calculator': 'Exam scoring', 'mcq-answer-key-scorer': 'Exam scoring', 'exam-age-eligibility-calculator': 'Exam scoring',
  };
  for (const [id, group] of Object.entries(groups)) {
    assert.equal(tool(id).group, group, id);
    assert.ok(topics.includes(group), `${group} is not declared in categories.js`);
  }
});
