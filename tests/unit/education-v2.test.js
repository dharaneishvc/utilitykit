import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run } from '../../site/src/core/engine.js';
import { percentileFromRank, rankFromPercentile, spacedSchedule, studyDates, evenSplit } from '../../site/src/lib/education-plan.js';
import { parseDate, isoDate } from '../../site/src/core/kit.js';

const tools = await loadTools({ cats: ['education'], strict: true });
const tool = (id) => tools.find((t) => t.id === id);
const out = (id, v = {}) => {
  const r = run(tool(id), v);
  assert.ok(r.ok, `${id} failed: ${r.error}`);
  return r.out;
};
const val = (id, v, label) => {
  const o = out(id, v);
  const rs = (o.rows ?? o).filter(Boolean);
  const r = label ? rs.find((x) => x.label === label) : rs[0];
  assert.ok(r, `${id}: no row "${label}"`);
  return r.value;
};
const bad = (id, v) => assert.equal(run(tool(id), v).ok, false, `${id} should fail for ${JSON.stringify(v)}`);
const close = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`);

test('lib: percentile/rank, schedules and splits', () => {
  close(percentileFromRank(10000, 1200000), 99.16675, 1e-9);
  assert.equal(rankFromPercentile(99.16675, 1200000), 10000);
  assert.equal(percentileFromRank(1, 50), 100);
  assert.deepEqual(spacedSchedule(parseDate('2026-01-01'), [1, 2, 4], true).map((r) => r.offset), [1, 3, 7]);
  assert.deepEqual(studyDates(parseDate('2026-03-06'), { count: 3, off: [0] }).map(isoDate), ['2026-03-06', '2026-03-07', '2026-03-09']);
  assert.deepEqual(evenSplit(10, 4), [3, 3, 2, 2]);
});

test('rank ↔ percentile', () => {
  close(val('exam-rank-percentile', { mode: 'p', n: '1200000', rank: '10000' }), 99.16675, 1e-7);
  assert.equal(val('exam-rank-percentile', { mode: 'p', n: '1200000', rank: '10000' }, 'Candidates ahead of you'), 9999);
  assert.equal(val('exam-rank-percentile', { mode: 'p', n: '500', rank: '1' }), 100);
  assert.equal(val('exam-rank-percentile', { mode: 'r', n: '1200000', p: '99.16675' }), 10000);
  assert.equal(val('exam-rank-percentile', { mode: 'r', n: '1000', p: '0' }), 1000);
  bad('exam-rank-percentile', { mode: 'p', n: '100', rank: '101' });
});

test('negative marking', () => {
  const r = out('negative-marking-calculator', {});
  const o = r.rows ?? r;
  assert.equal(o[0].value, 190);
  assert.equal(o[0].unit, '/ 300');
  close(o[1].value, 63.33, 1e-9);
  assert.equal(val('negative-marking-calculator', {}, 'Unattempted'), 15);
  close(val('negative-marking-calculator', {}, 'Accuracy (of attempted)'), 83.33, 1e-9);
  close(val('negative-marking-calculator', {}, 'Break-even accuracy for attempting'), 20, 1e-9);
  assert.equal(val('negative-marking-calculator', {}, 'Blind guess (expected)'), '+0.25 marks: worth it');
  assert.match(val('negative-marking-calculator', { plus: '1', minus: '1', k: '4' }, 'Blind guess (expected)'), /avoid/);
  assert.match(val('negative-marking-calculator', { plus: '1', minus: '0.25', k: '5' }, 'Blind guess (expected)'), /neutral/);
  bad('negative-marking-calculator', { total: '10', c: '8', w: '3' });
});

test('exam pacing', () => {
  const o = out('exam-time-per-question', {});
  close(o.rows[0].value, 132, 1e-9);
  assert.equal(o.rows.find((r) => r.label === 'Start review by').value, '11:45');
  assert.deepEqual(o.table.rows[0], ['Physics', 25, 51.6, '124 s', '09:00', '09:52']);
  assert.equal(o.table.rows[2][2], 61.9);
  assert.equal(o.table.rows[2][5], '11:45');
  bad('exam-time-per-question', { dur: '60', buf: '60' });
  bad('exam-time-per-question', { list: 'Physics, 2.5' });
  bad('exam-time-per-question', { list: 'Physics' });
});

test('normalised score', () => {
  assert.equal(val('normalised-score-calculator', {}), 60);
  assert.equal(val('normalised-score-calculator', {}, 'z-score'), 1);
  close(val('normalised-score-calculator', {}, 'Percentile (if scores are normal)'), 84.13, 1e-9);
  assert.equal(val('normalised-score-calculator', { x: '40', m: '60', s: '20', tm: '500', ts: '100' }), 400);
});

test('CGPA ↔ 4.0 GPA', () => {
  assert.equal(val('cgpa-to-gpa-4-scale', {}), 3.28);
  assert.equal(val('cgpa-to-gpa-4-scale', {}, 'GPA (letter-band mapping)'), 3.7);
  assert.equal(val('cgpa-to-gpa-4-scale', { v: '9.2' }, 'GPA (letter-band mapping)'), 4);
  assert.equal(val('cgpa-to-gpa-4-scale', { dir: 'from4', v: '3.2' }), 8);
  assert.equal(out('cgpa-to-gpa-4-scale', { v: '4', max: '5' }).table, undefined);
  bad('cgpa-to-gpa-4-scale', { v: '11' });
  bad('cgpa-to-gpa-4-scale', { dir: 'from4', v: '4.5' });
});

test('best five subjects', () => {
  const o = out('best-five-grade-points', {});
  assert.equal(o.rows[0].value, 88.2);
  assert.equal(o.rows[1].value, 9.4);
  assert.equal(o.table.rows.find((r) => r[0] === 'Hindi')[5], '');
  const list = 'English, 50\nHindi, 78\nMaths, 92\nScience, 88\nSocial Science, 81\nIT, 95';
  assert.equal(val('best-five-grade-points', { list, lang: true }), 81.2);
  assert.equal(val('best-five-grade-points', { list, lang: false }), 86.8);
  assert.equal(val('best-five-grade-points', { list: 'A, 40, 50\nB, 45, 50\nC, 90\nD, 80\nE, 70', lang: false }), 82);
  bad('best-five-grade-points', { list: 'A, 50\nB, 60\nC, 70\nD, 80' });
  bad('best-five-grade-points', { list: 'A, 150\nB, 60\nC, 70\nD, 80\nE, 90' });
});

test('spaced repetition schedule', () => {
  const o = out('spaced-repetition-schedule', { start: '2026-01-01' });
  assert.deepEqual(o.table.rows.map((r) => r[1]), ['2026-01-02', '2026-01-04', '2026-01-08', '2026-01-15', '2026-01-31']);
  assert.equal(o.table.rows[0][2], 'Friday');
  assert.equal(o.rows[1].value, 'Saturday, 31 January 2026');
  const c = out('spaced-repetition-schedule', { start: '2026-01-01', gaps: '1 2 4', mode: 'prev' });
  assert.deepEqual(c.table.rows.map((r) => r[3]), [1, 3, 7]);
  bad('spaced-repetition-schedule', { gaps: '1, 7, 3' });
  bad('spaced-repetition-schedule', { gaps: '1, 2.5' });
  bad('spaced-repetition-schedule', { gaps: '3000, 3000', mode: 'prev' });
});

test('syllabus completion planner', () => {
  const base = { total: '24', done: '0', start: '2026-03-02', end: '2026-03-16', rev: '1', sun: true };
  const o = out('syllabus-completion-planner', { ...base, mode: 'date' });
  assert.equal(o.rows[0].value, 2);
  assert.equal(o.rows.find((r) => r.label === 'Study days used').value, 12);
  assert.equal(o.rows.find((r) => r.label === 'Syllabus finished on').value, 'Saturday, 14 March 2026');
  assert.ok(o.table.rows.every((r) => r[1] !== '2026-03-08'));
  assert.deepEqual(o.table.rows[11], [12, '2026-03-14', '23–24', 100]);
  const p = out('syllabus-completion-planner', { ...base, mode: 'pace', pace: '5' });
  assert.equal(p.rows[0].value, 'Friday, 6 March 2026');
  assert.equal(p.table.rows[4][2], '21–24');
  const half = out('syllabus-completion-planner', { ...base, total: '3', mode: 'pace', pace: '0.5' });
  assert.equal(half.rows[0].value, 'Friday, 6 March 2026');
  assert.equal(half.table.rows[1][2], '—');
  bad('syllabus-completion-planner', { ...base, done: '24' });
  bad('syllabus-completion-planner', { ...base, mode: 'date', end: '2026-03-02' });
  bad('syllabus-completion-planner', { ...base, total: '100000', mode: 'pace', pace: '0.1' });
});

test('revision hours by weightage', () => {
  const o = out('revision-hours-by-weightage', {});
  close(o.rows[0].value, 21.95, 1e-9);
  close(o.rows[1].value, 14.63, 1e-9);
  close(o.rows[2].value, 23.41, 1e-9);
  assert.equal(o.table.rows[0][4], '21 h 57 min');
  assert.equal(o.table.rows[0][5], 88);
  bad('revision-hours-by-weightage', { list: 'A, 0\nB, 0' });
  bad('revision-hours-by-weightage', { list: 'A, 10, 0' });
});

test('pages per day to finish a book', () => {
  const v = { pages: '320', read: '40', start: '2026-01-01', end: '2026-01-14', pph: '30' };
  const o = out('book-reading-pace', v);
  assert.equal(o.rows[0].value, 20);
  assert.equal(o.rows.find((r) => r.label === 'Reading time per day').value, 40);
  assert.deepEqual(o.table.rows[0], [1, '2026-01-01', '41–60', 18.8]);
  assert.equal(o.table.rows.length, 14);
  assert.equal(val('book-reading-pace', { ...v, end: '2026-01-01' }), 280);
  assert.equal(out('book-reading-pace', { ...v, end: '2027-01-01' }).table.rows.length, 200);
  bad('book-reading-pace', { ...v, end: '2025-12-31' });
  bad('book-reading-pace', { ...v, read: '320' });
});
