import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run } from '../../site/src/core/engine.js';
import { countWords, typingStats, readingStats, rng, mulQuestion, mathQuestion, drillScore, allocate, timetable, PASSAGES } from '../../site/src/lib/education-practice.js';

const tools = await loadTools({ cats: ['education'], strict: true });
const T = (id) => tools.find((t) => t.id === id);
const go = (id, raw = {}) => {
  const r = run(T(id), raw);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const val = (out, label) => {
  const row = out.rows.find((r) => r.label === label);
  assert.ok(row, `row "${label}" missing`);
  return row.value;
};
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≉ ${b}`);
const bad = (id, raw) => assert.equal(run(T(id), raw).ok, false);

test('GPA on 10-point and 4-point scales', () => {
  near(val(go('gpa-calculator'), 'GPA'), 8.71); // (36 + 32 + 30 + 14 + 10) / 14
  near(val(go('gpa-calculator', { scale: '4', list: 'A, 3\nB, 3' }), 'GPA'), 3.5);
  near(val(go('gpa-calculator', { scale: '4', list: '3.7, 4\n2, 2' }), 'GPA'), 3.13);
  bad('gpa-calculator', { scale: '4', list: 'O, 3' });
  bad('gpa-calculator', { scale: '10', list: 'A, 0' });
});

test('CGPA ↔ percentage uses the chosen formula', () => {
  near(val(go('cgpa-to-percentage', { dir: 'c2p', v: '8.2', f: 'cbse' }), 'Percentage'), 77.9);
  near(val(go('cgpa-to-percentage', { dir: 'c2p', v: '8.2', f: 'sub' }), 'Percentage'), 74.5);
  near(val(go('cgpa-to-percentage', { dir: 'c2p', v: '8.2', f: 'x10' }), 'Percentage'), 82);
  near(val(go('cgpa-to-percentage', { dir: 'c2p', v: '8', f: 'custom', mult: '10', off: '-5' }), 'Percentage'), 75);
  near(val(go('cgpa-to-percentage', { dir: 'p2c', v: '95', f: 'cbse' }), 'CGPA'), 10);
  bad('cgpa-to-percentage', { dir: 'c2p', v: '11', f: 'cbse' });
  bad('cgpa-to-percentage', { dir: 'p2c', v: '100', f: 'cbse' });
});

test('SGPA → CGPA, grades and weighted grade', () => {
  near(val(go('sgpa-to-cgpa'), 'CGPA'), 8.2); // 737.9 / 90
  near(val(go('sgpa-to-cgpa', { list: '8\n9' }), 'CGPA'), 8.5);
  const g = go('grade-from-marks', { m: '78', max: '100', s: 'ugc' });
  assert.equal(val(g, 'Grade'), 'A (Very good)');
  assert.equal(val(g, 'Grade point'), 8);
  assert.equal(val(go('grade-from-marks', { m: '91', max: '100', s: 'cbse' }), 'Grade'), 'A1');
  assert.equal(val(go('grade-from-marks', { m: '90.5', max: '100', s: 'cbse' }), 'Grade'), 'A2');
  bad('grade-from-marks', { m: '101', max: '100' });
  const w = go('weighted-grade');
  near(val(w, 'Weighted grade (completed work)'), 80.33);
  near(val(w, 'Weight remaining'), 40);
  bad('weighted-grade', { list: 'a, 90, 60\nb, 80, 50' });
});

test('exams', () => {
  near(val(go('final-exam-score-needed', { cur: '72', w: '40', tgt: '75' }), 'Score needed in final'), 79.5);
  const m = go('marks-percentage');
  near(val(m, 'Percentage'), 86.5);
  near(val(m, 'Best five percentage'), 88.2);
  near(val(go('marks-percentage', { list: '40, 50\n30' }), 'Percentage'), 46.67);
  assert.equal(val(go('exam-countdown', { from: '2024-01-01', exam: '2024-03-01' }), 'Days left'), 60); // leap year
  bad('exam-countdown', { from: '2024-03-01', exam: '2024-03-01' });
});

test('attendance', () => {
  near(val(go('attendance-percentage', { a: '45', t: '60' }), 'Attendance'), 75);
  assert.equal(val(go('classes-can-skip', { a: '50', t: '60', r: '75' }), 'Classes you can skip'), 6);
  assert.equal(val(go('classes-can-skip', { a: '45', t: '60', r: '75' }), 'Classes you can skip'), 0);
  assert.equal(val(go('classes-can-skip', { a: '40', t: '60', r: '75' }), 'Classes to attend next'), 20);
  bad('attendance-percentage', { a: '70', t: '60' });
});

test('study helpers', () => {
  const tt = go('study-timetable', { days: '6', hpd: '4', slot: '60' });
  assert.equal(tt.table.rows.length, 24);
  near(val(tt, 'Maths'), 6);
  assert.equal(val(go('essay-length', { by: 'm', v: '60', hw: '15' }), 'Words'), 900);
  assert.equal(val(go('essay-length', { by: 'p', v: '2', lay: 's12' }), 'Words'), 1000);
  assert.equal(val(go('essay-length', { by: 'p', v: '2', lay: 'hand' }), 'Words'), 400);
});

test('reference tables', () => {
  const rows = T('math-formula-sheet').rows;
  assert.ok(rows.length >= 25);
  for (const id of ['math-formula-sheet', 'physics-formula-sheet', 'chemistry-formula-sheet']) assert.ok(T(id).rows.length >= 25);
});

test('practice library', () => {
  assert.equal(countWords('  one two\nthree  '), 3);
  const s = typingStats('hello world', 'hellx', 60);
  assert.deepEqual([s.chars, s.errors, s.gross, s.net, s.accuracy, s.done], [5, 1, 1, 0, 80, false]);
  near(typingStats('abcde', 'abcde', 6).gross, 10);
  const r = readingStats(250, 60, 2, 3);
  near(r.wpm, 250);
  near(r.effective, 166.6667, 1e-4);
  assert.deepEqual(allocate([3, 2, 2, 1, 2], 24, 1), [6, 5, 5, 3, 5]);
  assert.deepEqual(allocate([0, 0], 3), [2, 1]);
  const grid = timetable([2, 1], 2, 2);
  assert.deepEqual(grid, [[0, 1], [0, -1]]);
  const g = rng(42);
  for (let i = 0; i < 200; i++) {
    const q = mathQuestion(g, 1 + (i % 3));
    assert.ok(Number.isInteger(q.answer) && q.answer >= 0, q.text);
    const m = mulQuestion(g, 7, 7, 10);
    assert.match(m.text, /^7 × \d+$/);
  }
  assert.deepEqual(drillScore([true, false, true, true], 60), { right: 3, total: 4, pct: 75, perMin: 3 });
  for (const p of PASSAGES) assert.ok(countWords(p.text) > 150 && p.questions.every((q) => q[2] < q[1].length));
});
