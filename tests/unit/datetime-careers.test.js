import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { CATEGORIES } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { phaseAt, totalMs } from '../../site/src/lib/datetime-timer.js';
import {
  addMonths, ymd, ymdText, parseStints, experience, parseSections, sectionPhases, planRows, nextStart, createClock,
} from '../../site/src/lib/datetime-careers.js';
import { parseDate, isoDate } from '../../site/src/core/kit.js';

const tools = await loadTools({ cats: ['datetime'], strict: true });
const tool = (id) => tools.find((t) => t.id === id) ?? assert.fail(`missing tool ${id}`);
const out = (id, raw = {}) => {
  const r = run(tool(id), raw);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const val = (id, raw, label) => {
  const rows = out(id, raw).rows;
  const row = label == null ? rows[0] : rows.find((x) => x.label === label);
  assert.ok(row, `${id}: no row "${label}"`);
  return row.value;
};
const fails = (id, raw, pattern) => {
  const r = run(tool(id), raw);
  assert.equal(r.ok, false, `${id} should fail for ${JSON.stringify(raw)}`);
  assert.match(r.error, pattern);
};
const d = (s) => parseDate(s);
const days = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5;

test('lib: month arithmetic clamps to the month end and counts whole months', () => {
  assert.equal(isoDate(addMonths(d('2024-01-31'), 1)), '2024-02-29');
  assert.equal(isoDate(addMonths(d('2023-01-31'), 1)), '2023-02-28');
  assert.equal(isoDate(addMonths(d('2020-02-29'), -12)), '2019-02-28');
  assert.equal(isoDate(addMonths(d('2020-01-15'), -14)), '2018-11-15');
  assert.throws(() => addMonths(d('9999-12-01'), 1), /1–9999/);
  assert.deepEqual(ymd(d('1995-08-15'), d('2026-01-01')), { y: 30, m: 4, d: 17, months: 364 });
  assert.equal(ymdText(ymd(d('2024-01-31'), d('2024-03-01'))), '0 years, 1 month, 1 day');
  assert.deepEqual(ymd(d('2020-05-05'), d('2020-05-05')), { y: 0, m: 0, d: 0, months: 0 });
});

test('lib: parseStints reads ISO and day-first dates, labels and "today"', () => {
  const jobs = parseStints('TCS: 2019-07-01 to 2022-03-31\nInfosys - 01/04/2022 - today\n5-6-2023, 2023-12-31', '2026-02-03');
  assert.deepEqual(jobs.map((j) => j.label), ['TCS', 'Infosys', 'Job 3']);
  assert.deepEqual(jobs.map((j) => [isoDate(j.start), isoDate(j.end)]), [
    ['2019-07-01', '2022-03-31'], ['2022-04-01', '2026-02-03'], ['2023-06-05', '2023-12-31'],
  ]);
  assert.equal(isoDate(parseStints('2020-01-01, Present', '2021-05-06')[0].end), '2021-05-06');
  assert.throws(() => parseStints(''), /at least one job/);
  assert.throws(() => parseStints('2020-01-01'), /Line 1: write a start date and an end date/);
  assert.throws(() => parseStints('2020-01-01, 2020-02-02, 2020-03-03'), /Line 1/);
  assert.throws(() => parseStints('2020-02-31, 2020-03-01'), /not a real date/);
  assert.throws(() => parseStints('2021-01-01, 2020-01-01'), /end date is before the start date/);
  assert.throws(() => parseStints('2020-01-01, 2020-02-02\n'.repeat(31)), /at most 30/);
});

test('lib: experience merges overlaps, tracks gaps and carries 30 days into a month', () => {
  const jobs = (...pairs) => pairs.map(([s, e], i) => ({ label: `J${i + 1}`, start: d(s), end: d(e) }));
  const overlap = jobs(['2020-01-01', '2020-06-30'], ['2020-04-01', '2020-12-31']);
  const merged = experience(overlap);
  assert.deepEqual(merged.total, { y: 1, m: 0, d: 0 });
  assert.equal(merged.totalDays, 366);
  assert.equal(merged.overlapDays, 91);
  assert.equal(merged.jobs[1].gap, -91);
  const separate = experience(overlap, { merge: false });
  assert.deepEqual(separate.total, { y: 1, m: 3, d: 0 }); // 6 + 9 months
  assert.equal(separate.totalDays, 182 + 275);
  assert.equal(separate.overlapDays, 91);
  const nested = experience(jobs(['2020-03-01', '2020-03-31'], ['2020-01-01', '2020-12-31']));
  assert.deepEqual(nested.jobs.map((j) => [j.label, j.gap]), [['J2', null], ['J1', -31]]);
  assert.equal(nested.totalDays, 366);
  const touching = experience(jobs(['2020-01-01', '2020-06-30'], ['2020-07-01', '2020-12-31']));
  assert.equal(touching.jobs[1].gap, 0);
  assert.deepEqual(touching.total, { y: 1, m: 0, d: 0 });
  const short = experience(jobs(['2020-01-01', '2020-01-20'], ['2020-03-01', '2020-03-20']));
  assert.deepEqual(short.total, { y: 0, m: 1, d: 10 }); // 20 + 20 days
  assert.equal(short.totalDays, 40);
  assert.equal(short.jobs[1].gap, 40); // 21 Jan – 29 Feb
  const open = experience(jobs(['2020-01-01', '2020-12-31']), { inclusive: false });
  assert.equal(open.totalDays, 365);
  assert.deepEqual(open.jobs[0].span, { y: 0, m: 11, d: 30, months: 11 });
});

test('lib: experience day counts match a day-by-day reckoning', () => {
  let seed = 11;
  const next = (n) => Math.floor(((seed = (seed * 48271) % 2147483647) / 2147483647) * n);
  const origin = Date.UTC(2020, 0, 1);
  const day = (n) => new Date(origin + n * 864e5);
  for (let c = 0; c < 200; c++) {
    const jobs = Array.from({ length: 1 + next(5) }, (_, i) => {
      const a = next(400);
      return { label: `J${i}`, start: day(a), end: day(a + next(200)) };
    });
    for (const inclusive of [true, false]) {
      const covered = new Set();
      let all = 0;
      for (const j of jobs) {
        const from = (j.start - origin) / 864e5;
        const to = (j.end - origin) / 864e5 + (inclusive ? 1 : 0);
        for (let x = from; x < to; x++) covered.add(x);
        all += to - from;
      }
      const merged = experience(jobs, { inclusive });
      assert.equal(merged.totalDays, covered.size);
      assert.equal(merged.overlapDays, all - covered.size);
      assert.equal(experience(jobs, { merge: false, inclusive }).totalDays, all);
    }
  }
});

test('work experience calculator: default jobs', () => {
  const id = 'work-experience-calculator';
  assert.equal(val(id, {}), '5 years, 3 months, 17 days');
  const total = days('2019-07-01', '2022-04-01') + days('2022-06-15', '2025-01-01');
  assert.equal(val(id, {}, 'Total days'), total);
  assert.equal(total, 1936);
  assert.equal(val(id, {}, 'Overlapping days removed'), 0);
  assert.equal(val(id, {}, 'Total in years'), 5.3);
  const { table } = out(id, {});
  assert.deepEqual(table.rows, [
    ['Job 1', '2019-07-01', '2022-03-31', '2y 9m 0d', '—'],
    ['Job 2', '2022-06-15', '2024-12-31', '2y 6m 17d', '75 days'],
  ]);
});

test('work experience calculator: overlaps, options and mistakes', () => {
  const id = 'work-experience-calculator';
  const stints = '2020-01-01, 2020-06-30\n2020-04-01, 2020-12-31';
  assert.equal(val(id, { stints }), '1 year, 0 months, 0 days');
  assert.equal(val(id, { stints }, 'Overlapping days removed'), 91);
  assert.equal(val(id, { stints, merge: '' }, 'Total days'), 457);
  assert.equal(val(id, { stints, merge: '' }, 'Overlapping days counted twice'), 91);
  assert.equal(out(id, { stints }).table.rows[1][4], 'Overlaps 91 days');
  assert.equal(val(id, { stints: '2020-01-01, 2020-12-31', inclusive: '' }, 'Total days'), 365);
  assert.equal(val(id, { stints: '2020-01-01, 2020-12-31' }, 'Total days'), 366);
  assert.equal(val(id, { stints: '2020-03-01, 2020-03-01' }, 'Total days'), 1); // a single day, inclusive
  assert.equal(val(id, { stints: '2020-03-01, 2020-03-01', inclusive: '' }, 'Total days'), 0);
  assert.equal(out(id, { stints: '2022-06-15, 2024-12-31\n2019-07-01, 2022-03-31' }).table.rows[0][0], 'Job 2'); // sorted by start date
  fails(id, { stints: '2020-12-31, 2020-01-01' }, /end date is before the start date/);
  fails(id, { stints: 'worked at a company' }, /start date and an end date/);
  fails(id, { stints: '2019-02-29, 2020-01-01' }, /Line 1 start date/);
});

test('lib: section lines give names, minutes and a stopwatch schedule', () => {
  assert.deepEqual(parseSections('Verbal, 40\nLogic and DI: 35.5\n20 min\nQuant 40m'), [
    { label: 'Verbal', minutes: 40 }, { label: 'Logic and DI', minutes: 35.5 }, { label: 'Section 3', minutes: 20 }, { label: 'Quant', minutes: 40 },
  ]);
  assert.throws(() => parseSections(''), /at least one section/);
  assert.throws(() => parseSections('Quant'), /Line 1: write the section name and its minutes/);
  assert.throws(() => parseSections('Quant, 0'), /more than 0/);
  assert.throws(() => parseSections('Quant, 301'), /at most 300/);
  assert.throws(() => parseSections('x, 5\n'.repeat(13)), /at most 12/);
  assert.throws(() => parseSections(`${'a'.repeat(200)}, 5`), /Line 1/);
  const sections = parseSections('A, 40\nB, 40\nC, 45');
  assert.deepEqual(planRows(sections), [['A', 40, '40:00'], ['B', 40, '1:20:00'], ['C', 45, '2:05:00']]);
  const phases = sectionPhases(sections);
  assert.equal(totalMs(phases), 125 * 60000);
  assert.equal(phaseAt(phases, 40 * 60000).index, 1);
  assert.equal(nextStart(phases, 0), 40 * 60000);
  assert.equal(nextStart(phases, 40 * 60000 - 1), 40 * 60000);
  assert.equal(nextStart(phases, 41 * 60000), 80 * 60000);
  assert.equal(nextStart(phases, 100 * 60000), 125 * 60000);
  assert.equal(nextStart(phases, 125 * 60000), null);
});

test('lib: the stopwatch clock pauses, resumes and seeks', () => {
  let t = 1000;
  const c = createClock(() => t);
  assert.equal(c.elapsed(), 0);
  c.start();
  t += 500;
  assert.equal(c.elapsed(), 500);
  c.pause();
  t += 9999;
  assert.equal(c.elapsed(), 500);
  assert.equal(c.running, false);
  c.start();
  c.start(); // a second start changes nothing
  t += 250;
  assert.equal(c.elapsed(), 750);
  c.seek(5000);
  t += 100;
  assert.equal(c.elapsed(), 5100);
  c.reset();
  assert.equal(c.elapsed(), 0);
  assert.equal(c.running, false);
});

// ----- the timer's screen code, on a minimal fake DOM -----

function fakeDom() {
  const el = (tag, props = {}, ...kids) => ({
    tag, props, kids: kids.flat(Infinity), attrs: {}, disabled: false, textContent: '', value: props.value ?? '', checked: Boolean(props.checked),
    append(...k) { this.kids.push(...k); },
    replaceChildren(...k) { this.kids = k; },
    setAttribute(k, v) { this.attrs[k] = v; },
  });
  const all = (n) => (typeof n === 'string' ? [] : [n, ...n.kids.flatMap(all)]);
  return { h: el, all };
}

test('sectional timer screen: starts, skips, finishes, validates and cleans up', (t) => {
  const real = { setInterval: globalThis.setInterval, clearInterval: globalThis.clearInterval, document: globalThis.document, AudioContext: globalThis.AudioContext };
  const intervals = new Set();
  const audio = { made: 0, closed: 0, beeps: 0 };
  globalThis.setInterval = () => { const id = intervals.size + 1000; intervals.add(id); return id; };
  globalThis.clearInterval = (id) => intervals.delete(id);
  globalThis.document = { title: 'Mock timer' };
  globalThis.AudioContext = class {
    constructor() { audio.made++; this.currentTime = 0; this.destination = {}; this.state = 'running'; }
    createOscillator() { audio.beeps++; return { frequency: {}, connect: () => ({ connect() {} }), start() {}, stop() {} }; }
    createGain() { return { gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } }; }
    close() { audio.closed++; }
  };
  t.after(() => {
    for (const [k, v] of Object.entries(real)) {
      if (v === undefined) delete globalThis[k];
      else globalThis[k] = v;
    }
  });

  const { h, all } = fakeDom();
  const root = h('div');
  const cleanup = tool('mock-test-sectional-timer').render(root, { h });
  const nodes = all(root);
  const button = (text) => nodes.find((n) => n.tag === 'button' && n.kids.includes(text));
  const big = nodes.find((n) => n.props.role === 'timer');
  const status = nodes.find((n) => n.props.role === 'status');
  const box = nodes.find((n) => n.tag === 'textarea');
  const start = button('Start');
  assert.equal(intervals.size, 1);
  assert.equal(big.textContent, '40:00');
  assert.equal(status.textContent, 'Verbal · section 1 of 3');
  assert.equal(nodes.filter((n) => n.tag === 'tr').length, 4); // header + 3 sections

  start.props.onclick();
  assert.equal(audio.made, 1);
  assert.equal(start.textContent, 'Pause');
  assert.equal(box.disabled, true);
  button('Skip section').props.onclick();
  assert.equal(status.textContent, 'Logic and DI · section 2 of 3');
  assert.equal(audio.beeps, 1);
  button('Skip section').props.onclick();
  button('Skip section').props.onclick();
  assert.equal(status.textContent, 'Time’s up!');
  assert.equal(audio.beeps, 1 + 1 + 3);
  assert.equal(start.textContent, 'Start');
  assert.equal(globalThis.document.title, 'Time’s up!');
  assert.equal(box.disabled, false);

  box.value = 'abc';
  box.props.oninput();
  assert.match(status.textContent, /^Line 1: write the section name/);
  assert.equal(box.attrs['aria-invalid'], 'true');
  assert.equal(globalThis.document.title, 'Mock timer');
  box.value = 'Quant, 10';
  box.props.oninput();
  assert.equal(big.textContent, '10:00');
  assert.equal(box.attrs['aria-invalid'], 'false');

  cleanup();
  assert.equal(intervals.size, 0, 'the interval is cleared');
  assert.equal(audio.closed, 1, 'the audio context is closed');
  assert.equal(globalThis.document.title, 'Mock timer');
});

test('timer and experience tools sit in topics declared for the date and time subject', () => {
  const topics = CATEGORIES.find((c) => c.id === 'datetime').topics;
  const t = tool('mock-test-sectional-timer');
  assert.deepEqual([t.type, t.group, t.keepAwake], ['custom', 'Timers and stopwatches', true]);
  assert.equal(tool('work-experience-calculator').group, 'Date arithmetic');
  for (const id of ['mock-test-sectional-timer', 'work-experience-calculator']) assert.ok(topics.includes(tool(id).group), `${tool(id).group} is not declared in categories.js`);
});
