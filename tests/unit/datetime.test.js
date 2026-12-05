import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run } from '../../site/src/core/engine.js';
import * as C from '../../site/src/lib/datetime-cal.js';
import { sunAltitudeTime, moonPhase } from '../../site/src/lib/datetime-astro.js';
import { fmtElapsed, fmtRemaining, phaseAt, totalMs, pomodoroPhases, intervalPhases } from '../../site/src/lib/datetime-timer.js';

const tools = await loadTools({ cats: ['datetime'], strict: true });
const tool = (id) => tools.find((t) => t.id === id) ?? assert.fail(`missing tool ${id}`);
const out = (id, raw = {}) => {
  const r = run(tool(id), raw);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const val = (id, raw, label) => {
  const rows = out(id, raw).rows;
  const row = label == null ? rows[0] : rows.find((x) => x.label.startsWith(label));
  assert.ok(row, `${id}: no row "${label}"`);
  return row.value;
};
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`);
const err = (id, raw) => assert.equal(run(tool(id), raw).ok, false);

test('calendar conversions match reference dates', () => {
  const j2000 = C.gregToJdn(2000, 1, 1);
  assert.equal(j2000, 2451545);
  assert.deepEqual(C.jdnToGreg(j2000), [2000, 1, 1]);
  assert.deepEqual(C.jdnToJul(C.gregToJdn(1918, 2, 14)), [1918, 2, 1]);
  assert.deepEqual(C.jdnToHijri(j2000), [1420, 9, 24]);
  assert.deepEqual(C.jdnToHebrew(j2000), [5760, 10, 23]);
  assert.equal(C.hebrewToJdn(5786, 7, 1), C.gregToJdn(2025, 9, 23));
  assert.equal(C.persianToJdn(1403, 1, 1), C.gregToJdn(2024, 3, 20));
  assert.deepEqual(C.jdnToPersian(C.gregToJdn(2025, 3, 21)), [1404, 1, 1]);
  assert.deepEqual(C.jdnToSaka(C.gregToJdn(2026, 1, 26)), [1947, 11, 6]);
  for (const j of [2299161, 2415021, 2451545, 2460000, 2500000]) {
    assert.equal(C.hijriToJdn(...C.jdnToHijri(j)), j);
    assert.equal(C.hebrewToJdn(...C.jdnToHebrew(j)), j);
    assert.equal(C.persianToJdn(...C.jdnToPersian(j)), j);
  }
  assert.deepEqual(C.easterGregorian(2024), [3, 31]);
  assert.deepEqual(C.jdnToGreg(C.julToJdn(2024, ...C.easterJulian(2024))), [2024, 5, 5]);
  assert.deepEqual(C.isoWeek(C.utc(2021, 1, 3)), { year: 2020, week: 53, day: 7 });
  assert.equal(C.isoWeeksInYear(2026), 53);
  assert.equal(C.isoWeekToDate(2026, 1, 1).toISOString().slice(0, 10), '2025-12-29');
});

test('date tools', () => {
  assert.equal(val('age-calculator', { dob: '1995-08-15', asof: '2026-01-01' }), '30 years, 4 months, 17 days');
  assert.equal(val('age-calculator', { dob: '1995-08-15', asof: '2026-01-01' }, 'Next birthday weekday'), 'Saturday');
  assert.equal(val('age-calculator', { dob: '1995-08-15', asof: '2026-01-01' }, 'Next half-birthday'), 'Sunday, 15 February 2026');
  assert.equal(val('age-calculator', { dob: '1995-08-15', asof: '2026-08-16' }, 'Next half-birthday'), 'Monday, 15 February 2027');
  assert.equal(val('age-calculator', { dob: '2000-02-29', asof: '2001-02-28' }, 'Age in years'), 1);
  err('age-calculator', { dob: '2030-01-01', asof: '2026-01-01' });
  assert.equal(val('date-difference', { start: '2024-01-01', end: '2025-01-01' }), 366);
  assert.equal(val('date-difference', { start: '2024-01-01', end: '2024-01-01', incl: '1' }), 1);
  assert.equal(val('add-subtract-date', { date: '2024-01-31', op: 'add', y: 0, mo: 1, w: 0, d: 0 }, 'ISO'), '2024-02-29');
  assert.equal(val('add-subtract-date', { date: '2024-03-01', op: 'sub', y: 0, mo: 0, w: 0, d: 1 }, 'ISO'), '2024-02-29');
  const bd = { mode: 'count', start: '2026-03-02', end: '2026-03-31', weekend: '06', hol: '' };
  assert.equal(val('business-days-calculator', bd), 22);
  assert.equal(val('business-days-calculator', { ...bd, hol: '2026-03-04\n2026-03-21' }), 21);
  assert.equal(val('business-days-calculator', { mode: 'add', start: '2026-03-06', n: 1, weekend: '06', hol: '' }), 'Monday, 9 March 2026');
  err('business-days-calculator', { ...bd, hol: 'abc' });
  assert.equal(val('day-of-week-calculator', { date: '1947-08-15' }), 'Friday');
  assert.equal(val('day-of-year-calculator', { date: '2024-12-31' }), 366);
  assert.match(val('leap-year-checker', { y: 1900 }), /not a leap year/);
  assert.match(val('leap-year-checker', { y: 2000 }), /is a leap year/);
  assert.match(val('western-zodiac-sign', { date: '2024-12-22' }), /Capricorn/);
  assert.equal(val('chinese-zodiac-year', { y: 2024 }, 'Full sign'), 'Wood Dragon');
});

test('time tools and UTC offsets', () => {
  assert.equal(val('time-duration-calculator', { start: '22:00', end: '06:30' }, 'Decimal'), 8.5);
  assert.match(val('add-subtract-time', { t: '23:30', op: 'add', h: 1, m: 0, s: 0 }), /^00:30/);
  assert.equal(val('time-12h-24h-converter', { t: '12:05 AM' }), '00:05');
  assert.equal(val('time-12h-24h-converter', { t: '18:45' }, '12-hour'), '6:45 PM');
  err('time-12h-24h-converter', { t: '13:00 PM' });
  assert.equal(val('decimal-hours-converter', { mode: 'hm', hm: '7:45' }), 7.75);
  assert.equal(val('overtime-hours-calculator', { worked: 54, limit: 48, rate: 200, mult: 2 }, 'Total pay'), 12000);
  assert.equal(val('utc-offset-converter', { date: '2024-06-01', t: '18:00', from: '+05:30', to: '-04:00' }, 'ISO'), '2024-06-01T08:30:00-04:00');
  assert.equal(val('utc-offset-converter', { date: '2024-06-01', t: '18:00', from: 'UTC+0530', to: 'Z' }, 'ISO'), '2024-06-01T12:30:00Z');
  assert.equal(val('utc-offset-converter', { date: '2024-06-01', t: '18:00' }, 'ISO'), '2024-06-01T12:30:00Z');
  err('utc-offset-converter', { date: '2024-06-01', t: '18:00', from: '+15:00', to: '+00:00' });
  err('utc-offset-converter', { date: '2024-06-01', t: '18:00', from: 'IST', to: '+00:00' });
  err('meeting-planner', { locs: 'London', date: '2024-06-01', t: '10:00', dur: 60, ws: '09:00', we: '18:00' });
});

test('timestamps and calendar tools', () => {
  assert.equal(val('unix-timestamp-converter', { mode: 'ts', ts: 1700000000, unit: 'auto', off: '+00:00' }, 'ISO 8601 (UTC)'), '2023-11-14T22:13:20.000Z');
  assert.equal(val('unix-timestamp-converter', { mode: 'ts', ts: 1700000000000, unit: 'auto', off: '+00:00' }, 'ISO 8601 (UTC)'), '2023-11-14T22:13:20.000Z');
  assert.equal(val('julian-day-converter', { mode: 'date', date: '2000-01-01', t: '12:00' }), 2451545);
  assert.equal(val('iso-week-date-converter', { mode: 'date', date: '2021-01-03' }), '2020-W53-7');
  assert.equal(val('iso-week-date-converter', { mode: 'date', date: '2021-01-03' }, 'Week range'), 'Monday, 28 December 2020 – Sunday, 3 January 2021');
  assert.equal(val('iso-week-date-converter', { mode: 'week', y: 2020, w: 53, d: 7 }, 'Week range'), 'Monday, 28 December 2020 – Sunday, 3 January 2021');
  assert.equal(val('gregorian-julian-converter', { dir: 'to', y: 1918, m: 2, d: 14 }), '1 February 1918');
  assert.equal(val('hijri-calendar-converter', { dir: 'to', date: '2000-01-01' }), '24 Ramadan 1420');
  assert.equal(val('hebrew-calendar-converter', { dir: 'to', date: '2000-01-01' }), '23 Tevet 5760');
  assert.equal(val('persian-calendar-converter', { dir: 'to', date: '2024-03-20' }), '1 Farvardin 1403');
  err('hijri-calendar-converter', { dir: 'from', oy: 1445, om: 2, od: 30 });
  assert.match(val('easter-date-calculator', { y: 2025 }), /20 April 2025/);
  assert.match(val('easter-date-calculator', { y: 2024 }, 'Orthodox'), /5 May 2024/);
  assert.match(val('printable-year-calendar', { y: 2026, start: 'mon' }), /starts on Thursday · 53 ISO weeks/);
  assert.match(val('perpetual-calendar', { y: 1947, m: 8, start: 'mon' }), /Friday/);
});

test('astronomy', () => {
  const delhi = { date: '2024-06-21', lat: 28.6139, lon: 77.209, off: '+05:30' };
  assert.match(val('sunrise-sunset-calculator', delhi, 'Sunrise'), /^05:2[3-5]/);
  assert.match(val('sunrise-sunset-calculator', delhi, 'Sunset'), /^19:2[1-3]/);
  const london = C.gregToJdn(2024, 3, 20);
  near(sunAltitudeTime(london, 51.5074, -0.1278, -0.833, true), 6 * 60 + 2, 2);
  near(sunAltitudeTime(london, 51.5074, -0.1278, -0.833, false), 18 * 60 + 14, 2);
  assert.equal(sunAltitudeTime(C.gregToJdn(2024, 6, 21), 80, 0, -0.833, true), 'up');
  const m = moonPhase(C.gregToJdn(2024, 4, 8) + 0.25);
  assert.ok(m.illumination < 2, String(m.illumination));
  assert.match(m.name, /New/);
});

test('timer helpers', () => {
  assert.equal(fmtElapsed(0), '00:00.00');
  assert.equal(fmtElapsed(3723456), '1:02:03.45');
  assert.equal(fmtRemaining(59001), '01:00');
  assert.equal(fmtRemaining(-5), '00:00');
  const pomo = pomodoroPhases({ work: 25, short: 5, long: 15, every: 4 });
  assert.equal(pomo.length, 8);
  assert.equal(totalMs(pomo), (4 * 25 + 3 * 5 + 15) * 60000);
  assert.equal(pomo.at(-1).label, 'Long break');
  const hiit = intervalPhases({ prep: 0, work: 20, rest: 10, rounds: 8 });
  assert.equal(hiit.length, 15);
  assert.equal(totalMs(hiit), 230000);
  const p = phaseAt(hiit, 25000);
  assert.equal(p.index, 1);
  assert.equal(p.remaining, 5000);
  assert.equal(phaseAt(hiit, 230000).done, true);
  assert.equal(phaseAt([], 0).done, true);
});
