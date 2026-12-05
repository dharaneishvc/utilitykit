import { test } from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/humanities.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { today } from '../../site/src/core/kit.js';
import { parseParties, apportion, gallagher, effectiveParties } from '../../site/src/lib/humanities-seats.js';
import { dayOf, isoOf, weekday, addMonths, parsePeriods, parseHolidays, chainDeadlines, deadlineOutput } from '../../site/src/lib/humanities-law.js';
import { MAXIM_AREAS } from '../../site/src/lib/humanities-maxims.js';
import { parseBallots, pairwise, plurality, runoff, irv, borda, copeland, approval } from '../../site/src/lib/humanities-voting.js';
import { mlaVote, mpVote, stvQuota, majorities } from '../../site/src/lib/humanities-polity.js';
import { toAstro, fromAstro, ordinal, blockSpan, decadeText, eraRows, ERAS } from '../../site/src/lib/humanities-history.js';
import { parseStatement, show, truthTable, recogniseForm, logicOutput } from '../../site/src/lib/humanities-logic.js';
import { LOGIC_TYPES } from '../../site/src/lib/humanities-fallacies.js';
import { parseCounts, authorIndices, bradford } from '../../site/src/lib/humanities-library.js';

const tool = (id) => tools.find((t) => t.id === id) ?? assert.fail(`missing tool ${id}`);
const out = (id, raw = {}) => {
  const r = run(tool(id), raw);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const row = (id, raw, label) => {
  const found = out(id, raw).rows.find((x) => x.label.startsWith(label));
  assert.ok(found, `${id}: no row "${label}"`);
  return found.value;
};
const err = (id, raw, pattern) => {
  const r = run(tool(id), raw);
  assert.equal(r.ok, false, `${id} should be rejected`);
  if (pattern) assert.match(r.error, pattern);
};
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b} (tolerance ${tol})`);
const tableRows = (id) => {
  const t = tool(id);
  return typeof t.rows === 'function' ? t.rows() : t.rows;
};

const GROUPS = {
  'seat-apportionment-calculator': 'Political science',
  'voting-methods-calculator': 'Political science',
  'indian-polity-numbers-calculator': 'Political science',
  'legal-maxims-table': 'Law',
  'legal-deadline-calculator': 'Law',
  'historical-year-calculator': 'History',
  'propositional-logic-checker': 'Logic and philosophy',
  'logic-forms-and-fallacies-table': 'Logic and philosophy',
  'bibliometrics-calculator': 'Library and research',
};

test('every humanities tool sits in a declared topic with clean metadata', () => {
  const topics = CATEGORY_BY_ID.humanities.topics;
  for (const t of tools) {
    assert.ok(topics.includes(t.group), `${t.id}: "${t.group}" is not a humanities topic`);
    assert.equal(t.group, GROUPS[t.id], t.id);
    assert.ok(t.desc.length <= 140, `${t.id}: desc is ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${t.id}: ${t.keywords.length} keywords`);
    assert.match(t.note ?? '', /\S/, `${t.id}: note`);
  }
  assert.deepEqual(tools.map((t) => t.id).sort(), Object.keys(GROUPS).sort());
});

// ---------- seat allocation ----------

const DEFAULT_PARTIES = 'A, 100000\nB, 80000\nC, 30000\nD, 20000';
const parties = (text = DEFAULT_PARTIES) => parseParties(text);
// Yellow, White, Red, Green, Blue, Pink: 100 000 votes, 10 seats (a standard largest-remainder worked example)
const SIX = 'Yellow, 47000\nWhite, 16000\nRed, 15800\nGreen, 12000\nBlue, 6100\nPink, 3100';

test('parseParties reads name, votes and optional actual seats', () => {
  assert.deepEqual(parties(), [{ name: 'A', votes: 100000, actual: null }, { name: 'B', votes: 80000, actual: null }, { name: 'C', votes: 30000, actual: null }, { name: 'D', votes: 20000, actual: null }]);
  assert.deepEqual(parseParties('BJP, 2.5e5, 12\n\nINC; 1k; 3'), [{ name: 'BJP', votes: 250000, actual: 12 }, { name: 'INC', votes: 1000, actual: 3 }]);
  assert.deepEqual(parseParties('500\nB, 2'), [{ name: 'Party 1', votes: 500, actual: null }, { name: 'B', votes: 2, actual: null }]);
});

test('parseParties rejects bad lines with a clear message', () => {
  const bad = (text, pattern) => assert.throws(() => parseParties(text), pattern);
  bad('', /one party per line/);
  bad('A, many', /Line 1: votes must be a number/);
  bad('A, -5', /Line 1: votes must be a number/);
  bad('A, 1, 2, 3', /Line 1: use "name, votes"/);
  bad('A, 10, 1.5', /actual seats must be a whole number/);
  bad('A, 10, 2\nB, 5', /actual seats for every party, or for none/);
  bad(Array.from({ length: 41 }, (_, i) => `P${i}, 1`).join('\n'), /at most 40 parties/);
});

test('highest averages: the default example under every method', () => {
  const seats = (m, n = 8, t = 0) => apportion(parties(), n, m, t);
  const dh = seats('dhondt');
  assert.deepEqual(dh.seats, [4, 3, 1, 0]);
  assert.equal(dh.lastWinning, 25000);
  assert.equal(dh.runnerUp.name, 'A');
  near(dh.runnerUp.q, 20000);
  assert.deepEqual(dh.order, ['A', 'B', 'A', 'B', 'A', 'C', 'B', 'A']);
  assert.deepEqual(dh.tied, []);
  const sl = seats('sainte-lague');
  assert.deepEqual(sl.seats, [3, 3, 1, 1]);
  near(sl.lastWinning, 16000);
  assert.deepEqual(seats('huntington-hill').seats, [3, 3, 1, 1]);
  near(seats('huntington-hill').lastWinning, 80000 / Math.sqrt(6));
  const mod = seats('modified-sl');
  assert.deepEqual(mod.seats, [4, 3, 1, 0]);
  assert.deepEqual(mod.tied, ['A', 'D']);
});

test('largest remainder: Hare and Droop quotas', () => {
  const hare = apportion(parties(), 8, 'hare');
  assert.deepEqual(hare.seats, [3, 3, 1, 1]);
  assert.equal(hare.quota, 28750);
  assert.equal(hare.full, 6);
  assert.deepEqual(hare.byRemainder, ['B', 'D']);
  near(hare.rem[1], 80000 - 2 * 28750);
  const droop = apportion(parties(), 8, 'droop');
  assert.equal(droop.quota, 25556);
  assert.deepEqual(droop.seats, [4, 3, 1, 0]);
  assert.deepEqual(droop.byRemainder, ['A']);
});

test('textbook example: 100 000 votes, 10 seats, six parties', () => {
  const six = parties(SIX);
  const got = (m) => apportion(six, 10, m).seats;
  assert.deepEqual(got('dhondt'), [5, 2, 2, 1, 0, 0]);
  assert.deepEqual(got('sainte-lague'), [4, 2, 2, 1, 1, 0]);
  assert.deepEqual(got('hare'), [5, 2, 1, 1, 1, 0]);
  assert.deepEqual(got('droop'), [5, 2, 2, 1, 0, 0]);
  for (const m of ['dhondt', 'sainte-lague', 'modified-sl', 'hare', 'droop', 'huntington-hill']) assert.equal(got(m).reduce((a, b) => a + b), 10, m);
});

test('a tie for the last seat is flagged and goes to the larger vote', () => {
  const r = apportion(parties(), 9, 'dhondt');
  assert.deepEqual(r.tied, ['A', 'B', 'D']);
  assert.deepEqual(r.seats, [5, 3, 1, 0]);
  const eq = apportion(parseParties('X, 100\nY, 100'), 3, 'dhondt');
  assert.deepEqual(eq.tied, ['X', 'Y']);
  assert.deepEqual(eq.seats, [2, 1]);
  const rem = apportion(parseParties('X, 55\nY, 55\nZ, 40'), 4, 'hare');
  assert.deepEqual(rem.tied, ['X', 'Y']);
});

test('threshold removes small parties before the count', () => {
  const r = apportion(parties(), 8, 'sainte-lague', 10);
  assert.deepEqual(r.seats, [4, 3, 1, 0]);
  assert.deepEqual(r.below, ['D']);
  assert.equal(r.qualifying, 210000);
  assert.throws(() => apportion(parties(), 8, 'dhondt', 50), /threshold/);
});

test('apportion edge cases', () => {
  assert.throws(() => apportion(parties(), 3, 'huntington-hill'), /at least 4 seats/);
  assert.throws(() => apportion(parseParties('A, 0\nB, 0'), 3, 'dhondt'), /greater than zero/);
  assert.throws(() => apportion(parseParties('A, 41.5\nB, 58.5'), 3, 'droop'), /whole-number votes/);
  assert.throws(() => apportion(parseParties('A, 1\nB, 1'), 10, 'droop'), /too few votes/);
  assert.deepEqual(apportion(parseParties('A, 41.3\nB, 35.2\nC, 23.5'), 5, 'hare').seats, [2, 2, 1]);
  assert.deepEqual(apportion(parseParties('Only, 7'), 5, 'dhondt').seats, [5]);
  assert.equal(apportion(parseParties('A, 1\nB, 1'), 10, 'hare').seats.reduce((a, b) => a + b), 10);
});

test('Gallagher index and effective number of parties', () => {
  near(gallagher([60, 40], [100, 0]), 40);
  near(gallagher([50, 50], [50, 50]), 0);
  near(effectiveParties([0.5, 0.5]), 2);
  near(effectiveParties([1]), 1);
  near(effectiveParties([0.25, 0.25, 0.25, 0.25]), 4);
  const votes = [100000, 80000, 30000, 20000].map((v) => (v / 230000) * 100);
  near(gallagher(votes, [50, 37.5, 12.5, 0]), 7.931, 1e-3);
  near(effectiveParties(votes.map((v) => v / 100)), 2.989, 1e-3);
  near(effectiveParties([0.5, 0.375, 0.125]), 2.4615, 1e-4);
});

test('seat-apportionment-calculator: default output', () => {
  const o = out('seat-apportionment-calculator');
  assert.equal(o.rows[0].value, 'A 4 · B 3 · C 1 · D 0');
  const label = (l) => o.rows.find((r) => r.label.startsWith(l));
  assert.equal(label('Total valid votes').value, 230000);
  assert.equal(label('Last winning quotient').value, 25000);
  assert.equal(label('Runner-up quotient').value, 20000);
  assert.equal(label('Order the seats were won').value, '1 A, 2 B, 3 A, 4 B, 5 A, 6 C, 7 B, 8 A');
  near(label('Gallagher index').value, 7.93, 0.005);
  near(label('Effective number of parties (votes)').value, 2.99, 0.005);
  near(label('Effective number of parties (seats)').value, 2.46, 0.005);
  assert.equal(label('Tie warning'), undefined);
  assert.equal(o.table.rows.length, 4);
  assert.deepEqual(o.table.head.slice(0, 3), ['Party', 'Votes', 'Vote %']);
  assert.deepEqual(o.table.rows[0], ['A', 100000, 43.48, 4, 50, 6.52, 25000]);
  assert.deepEqual(o.table.rows[3].slice(3, 4), [0]);
  assert.equal(o.table.rows[3][6], '—');
});

test('seat-apportionment-calculator: methods, actual seats and warnings', () => {
  const id = 'seat-apportionment-calculator';
  assert.equal(row(id, { method: 'sainte-lague' }, 'Seats won'), 'A 3 · B 3 · C 1 · D 1');
  assert.equal(row(id, { method: 'hare' }, 'Hare quota'), 28750);
  assert.equal(row(id, { method: 'droop' }, 'Droop quota'), 25556);
  assert.equal(row(id, { method: 'hare' }, 'Seats from whole quotas'), '6 + 2');
  assert.equal(row(id, { method: 'hare' }, 'Remainder seats went to'), 'B, D');
  assert.match(row(id, { seats: '9' }, 'Tie warning'), /A, B, D tie for the last seat at quotient 20000/);
  assert.match(row(id, { method: 'modified-sl' }, 'Tie warning'), /A, D tie/);
  const withActual = out(id, { parties: 'A, 100000, 4\nB, 80000, 3\nC, 30000, 1\nD, 20000, 0' });
  assert.ok(withActual.rows.some((r) => r.label === 'Gallagher index (actual seats)'));
  near(withActual.rows.find((r) => r.label === 'Gallagher index (actual seats)').value, 7.93, 0.005);
  assert.equal(withActual.table.head.at(-1), 'Actual seats');
  assert.equal(withActual.table.rows[0].at(-1), 4);
  const cut = out(id, { threshold: '10', method: 'sainte-lague' });
  assert.equal(cut.rows[0].value, 'A 4 · B 3 · C 1 · D 0');
  assert.match(cut.rows.find((r) => r.label === 'Votes of qualifying parties').hint, /D/);
  assert.equal(row(id, { seats: '1000' }, 'Seats won').split(' · ').length, 4);
});

test('seat-apportionment-calculator rejects impossible inputs', () => {
  const id = 'seat-apportionment-calculator';
  err(id, { method: 'huntington-hill', seats: '3' }, /at least 4 seats/);
  err(id, { threshold: '50' }, /No party reaches/);
  err(id, { parties: 'A, 5\nB' }, /Line 2/);
  err(id, { parties: 'A, 0\nB, 0' }, /greater than zero/);
  err(id, { parties: 'A, 5, 0\nB, 5, 0' }, /actual seats must add up/);
  err(id, { seats: '0' }, /at least 1/);
});

// ---------- legal deadlines ----------

const chain = (o) => chainDeadlines({ start: '2024-01-01', periods: parsePeriods('30 days'), include: false, offDays: [0, 6], roll: 'next', holidays: new Set(), ...o });
const lastIso = (steps) => steps.map((s) => isoOf(s.last));

test('day arithmetic helpers', () => {
  assert.equal(dayOf('1970-01-01'), 0);
  assert.equal(isoOf(dayOf('2024-02-29')), '2024-02-29');
  assert.equal(isoOf(dayOf('0004-02-29')), '0004-02-29');
  assert.equal(weekday(dayOf('2024-03-01')), 5);
  assert.equal(weekday(dayOf('1969-12-31')), 3);
  assert.equal(weekday(dayOf('2000-01-01')), 6);
  const month = (iso, n) => {
    const r = addMonths(dayOf(iso), n);
    return [isoOf(r.day), r.clamped];
  };
  assert.deepEqual(month('2024-01-31', 1), ['2024-02-29', true]);
  assert.deepEqual(month('2023-01-31', 1), ['2023-02-28', true]);
  assert.deepEqual(month('2024-01-15', 1), ['2024-02-15', false]);
  assert.deepEqual(month('2024-03-31', 1), ['2024-04-30', true]);
  assert.deepEqual(month('2024-02-29', 12), ['2025-02-28', true]);
  assert.deepEqual(month('2024-11-30', 3), ['2025-02-28', true]);
  assert.deepEqual(month('0004-01-31', 1), ['0004-02-29', true]);
  assert.throws(() => addMonths(dayOf('2024-01-01'), 120000), /outside the years/);
});

test('periods and holidays are parsed strictly', () => {
  assert.deepEqual(parsePeriods('30 days\n2 weeks\n3 Months\n1 year\n10 working days\n5 business days\n4wd'),
    [{ n: 30, unit: 'day' }, { n: 2, unit: 'week' }, { n: 3, unit: 'month' }, { n: 1, unit: 'year' }, { n: 10, unit: 'work' }, { n: 5, unit: 'work' }, { n: 4, unit: 'work' }]);
  for (const bad of ['', 'abc', '30', '0 days', '30 fortnights', '1.5 months', '-3 days', '200000 days']) assert.throws(() => parsePeriods(bad), /Enter at least one period|Period 1/, bad);
  assert.throws(() => parsePeriods(Array(9).fill('1 day').join('\n')), /at most 8/);
  assert.equal(parseHolidays('').size, 0);
  assert.equal(parseHolidays('2024-01-26\n2024-08-15, 2024-10-02').size, 3);
  assert.throws(() => parseHolidays('2024-02-30'), /not a real date/);
  assert.throws(() => parseHolidays('26 January'), /YYYY-MM-DD/);
  assert.throws(() => parseHolidays(Array.from({ length: 101 }, (_, i) => `2024-01-${String(1 + (i % 28)).padStart(2, '0')}`).join('\n')), /at most 100/);
});

test('counting days: first day excluded or included', () => {
  assert.deepEqual(lastIso(chain({})), ['2024-01-31']);
  assert.deepEqual(lastIso(chain({ include: true })), ['2024-01-30']);
  assert.deepEqual(lastIso(chain({ periods: parsePeriods('2 weeks') })), ['2024-01-15']);
  assert.deepEqual(lastIso(chain({ periods: parsePeriods('2 weeks'), include: true, roll: 'none' })), ['2024-01-14']);
  assert.deepEqual(lastIso(chain({ periods: parsePeriods('2 weeks'), include: true })), ['2024-01-15']);
});

test('counting months and years clamps to the month end', () => {
  const m = (start, text, o = {}) => lastIso(chain({ start, periods: parsePeriods(text), offDays: [], roll: 'none', ...o }));
  assert.deepEqual(m('2024-01-31', '1 month'), ['2024-02-29']);
  assert.deepEqual(m('2023-01-31', '1 month'), ['2023-02-28']);
  assert.deepEqual(m('2024-02-29', '1 year'), ['2025-02-28']);
  assert.deepEqual(m('2024-01-15', '6 months'), ['2024-07-15']);
  assert.deepEqual(m('2024-01-15', '6 months', { include: true }), ['2024-07-14']);
  assert.equal(chain({ start: '2024-01-31', periods: parsePeriods('1 month'), offDays: [], roll: 'none' })[0].clamped, true);
});

test('a last day on an off day or holiday rolls over', () => {
  const two = (o) => lastIso(chain({ start: '2024-03-01', periods: parsePeriods('2 days'), ...o }));
  assert.deepEqual(two({}), ['2024-03-04']);
  assert.deepEqual(two({ roll: 'previous' }), ['2024-03-01']);
  assert.deepEqual(two({ roll: 'none' }), ['2024-03-03']);
  assert.deepEqual(two({ offDays: [0] }), ['2024-03-04']);
  assert.deepEqual(two({ offDays: [5, 6] }), ['2024-03-03']);
  assert.deepEqual(two({ holidays: new Set([dayOf('2024-03-04')]) }), ['2024-03-05']);
  assert.deepEqual(two({ offDays: [], holidays: new Set([dayOf('2024-03-03')]) }), ['2024-03-04']);
});

test('working days skip off days and holidays', () => {
  const wd = (holidays = []) => lastIso(chain({ start: '2024-03-01', periods: parsePeriods('5 working days'), holidays: new Set(holidays.map((h) => dayOf(h))) }));
  assert.deepEqual(wd(), ['2024-03-08']);
  assert.deepEqual(wd(['2024-03-05']), ['2024-03-11']);
  assert.deepEqual(lastIso(chain({ start: '2024-03-02', periods: parsePeriods('1 working day') })), ['2024-03-04']);
  assert.deepEqual(lastIso(chain({ start: '2024-03-01', periods: parsePeriods('1 working day'), include: true })), ['2024-03-01']);
  assert.deepEqual(lastIso(chain({ start: '2024-03-02', periods: parsePeriods('1 working day'), include: true })), ['2024-03-04']);
});

test('periods are chained after the adjusted end of the previous one', () => {
  const steps = chain({ start: '2024-03-01', periods: parsePeriods('2 days\n3 days') });
  assert.deepEqual(steps.map((s) => isoOf(s.raw)), ['2024-03-03', '2024-03-07']);
  assert.deepEqual(lastIso(steps), ['2024-03-04', '2024-03-07']);
  assert.equal(isoOf(steps[1].from), '2024-03-04');
  const inclusive = chain({ start: '2024-03-01', periods: parsePeriods('2 days\n3 days'), include: true });
  assert.deepEqual(inclusive.map((s) => isoOf(s.raw)), ['2024-03-02', '2024-03-07']);
  assert.equal(isoOf(inclusive[1].from), '2024-03-05');
  assert.deepEqual(lastIso(chain({ periods: parsePeriods('30 days\n15 days') })), ['2024-01-31', '2024-02-15']);
});

test('legal-deadline-calculator: default and wording', () => {
  const id = 'legal-deadline-calculator';
  const o = out(id, { start: '2024-01-01' });
  assert.equal(o.rows[0].label, 'Final deadline');
  assert.equal(o.rows[0].value, 'Thursday, 15 February 2024');
  assert.equal(o.rows[2].value, 45);
  assert.equal(o.table.rows.length, 2);
  assert.deepEqual(o.table.rows[0], ['1', '30 days', '2024-01-01', '2024-01-31', '2024-01-31', 'Wednesday', '']);
  assert.deepEqual(o.table.rows[1], ['2', '15 days', '2024-01-31', '2024-02-15', '2024-02-15', 'Thursday', '']);
  const rolled = out(id, { start: '2024-03-01', periods: '2 days' });
  assert.deepEqual(rolled.table.rows[0].slice(3), ['2024-03-03', '2024-03-04', 'Monday', 'Sunday, moved to Monday']);
  const holiday = out(id, { start: '2024-03-01', periods: '2 days', holidays: '2024-03-04' });
  assert.equal(holiday.table.rows[0][6], 'Sunday, moved to Tuesday');
  const keep = out(id, { start: '2024-03-01', periods: '2 days', roll: 'none' });
  assert.equal(keep.table.rows[0][6], 'Sunday is a weekly off day, not moved');
  const clamp = out(id, { start: '2024-01-31', periods: '1 month', offdays: 'none' });
  assert.match(clamp.table.rows[0][6], /clamped/);
  assert.equal(clamp.rows[0].value, 'Thursday, 29 February 2024');
  assert.equal(row(id, { start: '2024-01-01', first: 'include', periods: '30 days', offdays: 'none' }, 'Final deadline'), 'Tuesday, 30 January 2024');
});

test('legal-deadline-calculator: days from today', () => {
  const id = 'legal-deadline-calculator';
  const fixed = (extra) => deadlineOutput({ start: '2024-01-01', periods: '10 days', first: 'exclude', offdays: 'none', roll: 'none', holidays: '', ...extra }, dayOf('2024-01-05')).rows[1].value;
  assert.equal(fixed({}), '6 days remaining');
  assert.equal(fixed({ periods: '4 days' }), 'Due today');
  assert.equal(fixed({ periods: '3 days' }), '1 day overdue');
  assert.equal(fixed({ periods: '1 day' }), '3 days overdue');
  const base = { start: today(), periods: '10 days', offdays: 'none', roll: 'none' };
  assert.equal(row(id, base, 'From today'), '10 days remaining');
  assert.equal(row(id, { ...base, periods: '1 day' }, 'From today'), '1 day remaining');
  assert.match(row(id, { ...base, start: '2000-01-01' }, 'From today'), /days overdue$/);
  assert.equal(row(id, { ...base, first: 'include', periods: '1 day' }, 'From today'), 'Due today');
});

test('legal-deadline-calculator rejects bad input', () => {
  const id = 'legal-deadline-calculator';
  err(id, { periods: '' }, /Periods is required/);
  err(id, { periods: 'soon' }, /Period 1/);
  err(id, { periods: '100000 years' }, /outside the years/);
  err(id, { holidays: '2024-02-30' }, /not a real date/);
  err(id, { periods: Array(9).fill('1 day').join('\n') }, /at most 8/);
});

// ---------- legal maxims ----------

test('legal-maxims-table: invariants and spot checks', () => {
  const rows = tableRows('legal-maxims-table');
  assert.ok(rows.length >= 150, `${rows.length} rows`);
  assert.deepEqual(tool('legal-maxims-table').head, ['Maxim', 'Meaning', 'Area', 'Plain example']);
  const names = rows.map((r) => r[0].toLowerCase());
  assert.equal(new Set(names).size, names.length, 'duplicate maxim');
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, 'en')));
  for (const r of rows) {
    assert.equal(r.length, 4, r[0]);
    for (const c of r) assert.ok(c.length > 2, `${r[0]}: empty cell`);
    assert.ok(MAXIM_AREAS.includes(r[2]), `${r[0]}: area "${r[2]}"`);
    assert.ok(r[3].endsWith('.'), `${r[0]}: example should be a sentence`);
    assert.ok(!/\bsections?\s+\d|\bs\.\s?\d|\bArt(?:icle|\.)\s?\d/i.test(r.join(' ')), `${r[0]}: no section or article numbers`);
  }
  for (const area of MAXIM_AREAS) assert.ok(rows.filter((r) => r[2] === area).length >= 8, `${area}: too few maxims`);
  const area = (m) => rows.find((r) => r[0] === m)?.[2];
  const wanted = {
    'ab initio': 'General', 'actus non facit reum nisi mens sit rea': 'Criminal', 'audi alteram partem': 'Constitutional', 'nemo judex in causa sua': 'Constitutional',
    'res ipsa loquitur': 'Tort', 'ubi jus ibi remedium': 'General', 'volenti non fit injuria': 'Tort', 'caveat emptor': 'Contract', 'ejusdem generis': 'Interpretation',
    'noscitur a sociis': 'Interpretation', 'expressio unius est exclusio alterius': 'Interpretation', 'stare decisis': 'Procedure', 'ratio decidendi': 'Procedure',
    'obiter dictum': 'Procedure', 'sub judice': 'Procedure', 'functus officio': 'Procedure', 'ultra vires': 'Constitutional', mandamus: 'Constitutional', 'habeas corpus': 'Constitutional',
    'res judicata': 'Procedure', 'mens rea': 'Criminal', 'ex parte': 'Procedure', 'onus probandi': 'Evidence', 'Equity acts in personam': 'Equity', 'nemo dat quod non habet': 'Property',
  };
  for (const [m, a] of Object.entries(wanted)) assert.equal(area(m), a, m);
});

// ---------- voting methods ----------

const DEFAULT_BALLOTS = '42: A > B > C > D\n26: B > C > D > A\n15: C > D > B > A\n17: D > C > B > A';
const ballotsOf = (text = DEFAULT_BALLOTS) => parseBallots(text);

test('parseBallots reads counts, partial rankings and rejects bad lines', () => {
  const { names, ballots } = ballotsOf();
  assert.deepEqual(names, ['A', 'B', 'C', 'D']);
  assert.deepEqual(ballots.map((b) => b.count), [42, 26, 15, 17]);
  assert.deepEqual(ballots[1].rank, [1, 2, 3, 0]);
  const partial = parseBallots('1,200: Ram Singh > Sita\nB');
  assert.deepEqual(partial.names, ['Ram Singh', 'Sita', 'B']);
  assert.deepEqual(partial.ballots.map((b) => b.count), [1200, 1]);
  const bad = (text, pattern) => assert.throws(() => parseBallots(text), pattern);
  bad('', /Enter the ballots/);
  bad('A', /at least two different candidates/);
  bad('5: A > B > A', /appears twice/);
  bad('5: A > > B', /name is missing/);
  bad('5: A, B, C', /write "voters: A > B > C"/);
  bad('0: A > B', /number of voters/);
  bad('2.5: A > B', /number of voters/);
  bad(Array.from({ length: 13 }, (_, i) => `1: C${i} > X`).join('\n'), /at most 12 candidates/);
  bad(Array(51).fill('1: A > B').join('\n'), /at most 50 ballot lines/);
});

test('every voting method on the default ballots', () => {
  const { ballots } = ballotsOf();
  const n = 4;
  const M = pairwise(ballots, n);
  assert.deepEqual(plurality(ballots, n), { counts: [42, 26, 15, 17], winners: [0] });
  assert.deepEqual([M[1][0], M[1][2], M[1][3]], [58, 68, 68]);
  assert.deepEqual(M[0], [0, 42, 42, 42]);
  const ro = runoff(ballots, n, M);
  assert.deepEqual([ro.outright, ro.winners, ro.duels.map((d) => d.votes)], [false, [1], [[42, 58]]]);
  const ir = irv(ballots, n);
  assert.deepEqual(ir.winners, [3]);
  assert.deepEqual(ir.rounds.map((r) => r.out), [2, 1, undefined]);
  assert.deepEqual(ir.final, [[0, 42], [3, 58]]);
  assert.deepEqual(borda(ballots, n).points, [126, 194, 173, 107]);
  const co = copeland(M);
  assert.deepEqual(co.scores, [-3, 3, 1, -1]);
  assert.equal(co.condorcet, 1);
  assert.deepEqual(approval(ballots, n, 2).counts, [42, 68, 58, 32]);
  assert.deepEqual(approval(ballots, n, 1).counts, [42, 26, 15, 17]);
});

test('partial ballots: unranked candidates sit below and share Borda points', () => {
  const { ballots } = parseBallots('60: A > B\n25: B\n15: C > B');
  const M = pairwise(ballots, 3);
  assert.equal(M[0][2], 60);
  assert.equal(M[2][0], 15);
  assert.equal(M[0][1], 60);
  assert.equal(M[1][0], 40);
  assert.deepEqual(borda(ballots, 3).points, [132.5, 125, 42.5]);
  const ro = runoff(ballots, 3, M);
  assert.deepEqual([ro.outright, ro.winners], [true, [0]]);
});

test('Condorcet cycle, runoff ties and IRV tie-breaks are reported', () => {
  const cycle = parseBallots('1: A > B > C\n1: B > C > A\n1: C > A > B');
  const co = copeland(pairwise(cycle.ballots, 3));
  assert.equal(co.condorcet, undefined);
  assert.deepEqual(co.scores, [0, 0, 0]);
  assert.deepEqual(irv(cycle.ballots, 3).winners, [0, 1, 2]);
  const second = parseBallots('40: A > B > C\n30: B > A > C\n30: C > A > B');
  const ro = runoff(second.ballots, 3, pairwise(second.ballots, 3));
  assert.equal(ro.duels.length, 2);
  assert.deepEqual(ro.winners, [0]);
  // D goes out first; B and C then tie on 30, and B had fewer first preferences (20 against 24)
  const tie = parseBallots('40: A\n20: B\n24: C\n10: D > B\n6: D > C');
  const ir = irv(tie.ballots, 4);
  assert.deepEqual(ir.ties, [{ round: 2, names: [1, 2], out: 1, byEarlierRound: true }]);
  assert.deepEqual(ir.winners, [0]);
  const flat = irv(parseBallots('30: A\n30: B\n20: C\n20: D').ballots, 4);
  assert.deepEqual(flat.ties[0], { round: 1, names: [2, 3], out: 3, byEarlierRound: false });
});

test('voting-methods-calculator: default output', () => {
  const o = out('voting-methods-calculator');
  const value = (label) => o.rows.find((r) => r.label.startsWith(label)).value;
  assert.equal(value('Winners under the rules'), '3 different winners: A, B and D');
  assert.equal(value('Plurality'), 'A (42)');
  assert.equal(value('Two-round runoff'), 'B (58–42 over A)');
  assert.equal(value('Instant runoff'), 'D (58–42 over A)');
  assert.equal(value('Borda'), 'B (194 points)');
  assert.equal(value('Condorcet'), 'B (beats A 58–42, C 68–32, D 68–32)');
  assert.equal(value('Copeland'), 'B (+3)');
  assert.equal(value('Approval'), 'B (68 approvals)');
  assert.equal(o.rows.find((r) => r.label.startsWith('Borda')).hint, 'B 194 · C 173 · A 126 · D 107');
  assert.match(o.rows.find((r) => r.label.startsWith('Instant')).hint, /^Round 1: A 42, B 26, C 15, D 17 → C out · Round 2: A 42, B 26, D 32 → B out · Round 3: A 42, D 58$/);
  assert.deepEqual(o.table.head, ['Candidate', 'B', 'C', 'D', 'A', 'Copeland score']);
  assert.deepEqual(o.table.rows[0], ['B', '—', 68, 68, 58, 3]);
  assert.deepEqual(o.table.rows.map((r) => r.at(-1)), [3, 1, -1, -3]);
});

test('voting-methods-calculator: other cases and errors', () => {
  const id = 'voting-methods-calculator';
  const val = (raw, label) => row(id, raw, label);
  assert.equal(val({ ballots: '60: A > B\n25: B\n15: C > B', approve: '1' }, 'Winners under the rules'), 'A wins under every rule');
  assert.equal(val({ ballots: '60: A > B\n25: B\n15: C > B', approve: '1' }, 'Two-round runoff'), 'A (first-round majority, no runoff needed)');
  assert.equal(val({ ballots: '1: A > B > C\n1: B > C > A\n1: C > A > B', approve: '1' }, 'Condorcet'), 'None: no candidate beats every rival');
  assert.match(val({ ballots: '1: A > B > C\n1: B > C > A\n1: C > A > B', approve: '1' }, 'Plurality'), /^Tie: A, B and C \(1\)$/);
  assert.match(val({ ballots: '40: A > B > C\n30: B > A > C\n30: C > A > B', approve: '1' }, 'Two-round runoff'), /tie for a runoff place/);
  assert.match(out(id, { ballots: '40: A\n20: B\n24: C\n10: D > B\n6: D > C', approve: '1' }).rows.find((r) => r.label.startsWith('Instant')).hint, /Round 2: A 40, B 30, C 30 → B out \(tied for fewest with C; fewer votes in an earlier round\)/);
  err(id, { approve: '4' }, /each voter can approve 1 to 3 of them/);
  err(id, { ballots: 'A' }, /at least two different candidates/);
  err(id, { approve: '0' }, /at least 1/);
});

// ---------- Indian polity numbers ----------

test('value of an MLA vote follows the Constitution’s thousand-multiples rule', () => {
  const value = (pop, members) => mlaVote(pop, members, 1000).value;
  assert.deepEqual(mlaVote(66500000, 200, 1000), { quotient: 332500, multiples: 332, remainder: 500, bump: true, value: 333 });
  // 1971 census populations used for the President's election: the official values are 7, 8, 152, 175 and 208
  assert.equal(value(209843, 32), 7);
  assert.equal(value(467511, 60), 8);
  assert.equal(value(21347375, 140), 152);
  assert.equal(value(50412235, 288), 175);
  assert.equal(value(83849905, 403), 208);
  assert.equal(mlaVote(66499900, 200, 1000).value, 332);
  assert.equal(mlaVote(1000, 1, 10).value, 100);
  assert.equal(mlaVote(1050, 1, 100).value, 11);
  assert.equal(mlaVote(1049, 1, 100).value, 10);
});

test('value of an MP vote, electoral college and majority needed', () => {
  assert.deepEqual(mpVote(540000, 776), { exact: 540000 / 776, bump: true, value: 696, mpTotal: 540096, college: 1080096, win: 540049 });
  // The 2017 electoral college: MLAs 549 495, MPs 776, each MP's vote worth 708, college total 1 098 903
  const r = mpVote(549495, 776);
  assert.deepEqual([r.value, r.mpTotal, r.college], [708, 549408, 1098903]);
  assert.equal(mpVote(1000, 4).value, 250);
  assert.equal(mpVote(10, 4).value, 2);
  assert.equal(mpVote(11, 4).value, 3);
  assert.equal(mpVote(13, 8).value, 2);
  assert.equal(mpVote(1, 2).value, 0);
});

test('STV quota is the Droop quota', () => {
  assert.deepEqual(stvQuota(200, 3, 100), { total: 20000, quota: 5001, votesNeeded: 51 });
  assert.deepEqual(stvQuota(403, 10, 100), { total: 40300, quota: 3664, votesNeeded: 37 });
  assert.equal(stvQuota(100, 1, 1).quota, 51);
  assert.equal(stvQuota(99, 2, 1).quota, 34);
});

test('majorities of a House', () => {
  const base = { strength: 543, vacant: 3, present: 460, abstain: 10, num: 2, den: 3, quorumDiv: 10 };
  assert.deepEqual(majorities(base), { voting: 450, simple: 226, absolute: 272, effective: 271, special: 300, twoThirds: 300, quorum: 55 });
  assert.equal(majorities({ ...base, present: 301, abstain: 1 }).special, 272);
  assert.equal(majorities({ ...base, present: 451, abstain: 0 }).twoThirds, 301);
  assert.equal(majorities({ ...base, num: 3, den: 4 }).special, 338);
  assert.equal(majorities({ ...base, strength: 245, vacant: 0, present: 245, abstain: 0 }).quorum, 25);
  assert.throws(() => majorities({ ...base, present: 541 }), /cannot be more than the strength less vacancies \(540\)/);
  assert.throws(() => majorities({ ...base, present: 10, abstain: 10 }), /At least one member must be present and voting/);
  assert.throws(() => majorities({ ...base, num: 3, den: 2 }), /cannot be more than 1/);
});

test('indian-polity-numbers-calculator: every mode', () => {
  const id = 'indian-polity-numbers-calculator';
  const o = out(id);
  assert.deepEqual(o.rows.map((r) => r.value), [333, 332500, 332, 500, 66600]);
  assert.equal(o.rows[0].label, 'Value of one MLA’s vote');
  assert.match(o.rows[0].hint, /332 multiples of 1,000, plus 1/);
  const mp = out(id, { mode: 'mp' }).rows;
  assert.deepEqual(mp.map((r) => r.value), [696, 540096, 1080096, 540049]);
  assert.match(mp[0].hint, /5,40,000 ÷ 776 = 695.88: a fraction above one-half counts as one/);
  const stv = out(id, { mode: 'stv' }).rows;
  assert.deepEqual(stv.map((r) => r.value), [5001, 20000, 51]);
  assert.equal(row(id, { mode: 'stv', voters: '403', seats: '10' }, 'Quota'), 3664);
  const maj = out(id, { mode: 'majority' }).rows;
  assert.deepEqual(maj.map((r) => [r.label, r.value]), [['Simple majority', 226], ['Absolute majority', 272], ['Effective majority', 271], ['Special majority', 300], ['Quorum', 55]]);
  assert.match(maj[3].hint, /At least 2\/3 of 450 present and voting \(300\), and at least an absolute majority \(272\)/);
  assert.equal(row(id, { mode: 'mla', pop: '66499900' }, 'Value of one MLA'), 332);
});

test('indian-polity-numbers-calculator rejects impossible House figures', () => {
  const id = 'indian-polity-numbers-calculator';
  err(id, { mode: 'majority', present: '541' }, /cannot be more than the strength less vacancies/);
  err(id, { mode: 'majority', abstain: '460' }, /At least one member must be present and voting/);
  err(id, { mode: 'majority', specialNum: '4' }, /cannot be more than 1/);
  err(id, { mode: 'mla', mlas: '0' }, /at least 1/);
});

// ---------- historical years ----------

test('astronomical numbering has no year zero in everyday dating', () => {
  assert.equal(toAstro(326, 'BCE'), -325);
  assert.equal(toAstro(1, 'BCE'), 0);
  assert.equal(toAstro(1, 'CE'), 1);
  assert.deepEqual(fromAstro(0), { year: 1, era: 'BCE' });
  assert.deepEqual(fromAstro(-325), { year: 326, era: 'BCE' });
  assert.deepEqual(fromAstro(175), { year: 175, era: 'CE' });
  for (const a of [-100000, -1, 0, 1, 99999]) assert.equal(toAstro(fromAstro(a).year, fromAstro(a).era), a);
});

test('centuries, millennia and decades', () => {
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111, 112, 1000].map(ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '101st', '111th', '112th', '1000th']);
  assert.equal(blockSpan(4, 100, 'BCE'), '400–301 BCE');
  assert.equal(blockSpan(20, 100, 'CE'), '1901–2000 CE');
  assert.equal(blockSpan(1, 100, 'CE'), '1–100 CE');
  assert.equal(blockSpan(1, 1000, 'BCE'), '1000–1 BCE');
  assert.equal(blockSpan(2, 1000, 'CE'), '1001–2000 CE');
  assert.equal(decadeText(326, 'BCE'), '320s BCE (329–320 BCE)');
  assert.equal(decadeText(1947, 'CE'), '1940s CE (1940–1949 CE)');
  assert.equal(decadeText(5, 'CE'), '0s CE (1–9 CE)');
  assert.equal(decadeText(5, 'BCE'), '0s BCE (9–1 BCE)');
});

test('years in other eras', () => {
  const rows = (a) => Object.fromEntries(eraRows(a).map((r) => [r[0], r[1]]));
  const bce = rows(-325);
  assert.equal(bce['Kali Yuga'], '2777 / 2776');
  assert.equal(bce['Vikram Samvat'], 'before the era');
  assert.equal(bce['Shaka (Saka)'], 'before the era');
  assert.equal(bce['Buddha Nirvana (Sri Lanka, Myanmar)'], '219 / 218');
  assert.equal(bce['Ab urbe condita (Rome)'], '428');
  assert.equal(bce.Holocene, '9675');
  const ce = rows(1947);
  assert.deepEqual([ce['Kali Yuga'], ce['Vikram Samvat'], ce['Shaka (Saka)'], ce['Bengali San (Bangabda)']], ['5049 / 5048', '2004 / 2003', '1869 / 1868', '1354 / 1353']);
  assert.deepEqual([ce['Thai Buddhist era'], ce['Japanese kōki'], ce['Minguo (Republic of China)'], ce['Juche (North Korea)'], ce.Holocene], ['2490', '2607', '36', '36', '11947']);
  // Well-known anchors: kōki 2600 = 1940, Buddha Jayanti 2500 = 1956, Holocene 12000 = 2000, Minguo 100 = 2011, Rome 2000 AUC = 1247
  assert.equal(rows(1940)['Japanese kōki'], '2600');
  assert.match(rows(1956)['Buddha Nirvana (Sri Lanka, Myanmar)'], /^2500 \//);
  assert.equal(rows(2000).Holocene, '12000');
  assert.equal(rows(2011)['Minguo (Republic of China)'], '100');
  assert.equal(rows(1247)['Ab urbe condita (Rome)'], '2000');
  assert.equal(rows(1912)['Minguo (Republic of China)'], '1');
  assert.equal(rows(1911)['Minguo (Republic of China)'], 'before the era');
  assert.equal(rows(-3101)['Kali Yuga'], '1 / before the era');
  assert.equal(ERAS.length, 17);
  for (const e of ERAS) assert.ok(e.after - e.before === 0 || e.after - e.before === 1, e.name);
});

test('historical-year-calculator: every mode', () => {
  const id = 'historical-year-calculator';
  const between = out(id).rows;
  assert.equal(between[0].value, 2272);
  assert.equal(between[0].unit, 'years');
  assert.equal(between[1].value, '−325 and 1947');
  assert.equal(between[2].value, '4th century BCE (400–301 BCE) and 20th century CE (1901–2000 CE)');
  assert.equal(row(id, { y1: '1', e1: 'BCE', y2: '1', e2: 'CE' }, 'Years between'), 1);
  assert.equal(row(id, { y1: '1947', e1: 'CE', y2: '326', e2: 'BCE' }, 'Years between'), 2272);
  assert.equal(row(id, { y1: '5', e1: 'CE', y2: '5', e2: 'CE' }, 'Years between'), 0);
  assert.equal(row(id, { mode: 'add' }, 'Result'), '175 CE');
  assert.equal(row(id, { mode: 'add', dir: 'earlier' }, 'Result'), '826 BCE');
  assert.equal(row(id, { mode: 'add', y1: '1', e1: 'CE', n: '1', dir: 'earlier' }, 'Result'), '1 BCE');
  assert.equal(row(id, { mode: 'add', y1: '1', e1: 'BCE', n: '1', dir: 'later' }, 'Result'), '1 CE');
  assert.equal(row(id, { mode: 'add' }, 'Astronomical'), '−325 + 500 = 175');
  const c = out(id, { mode: 'century', century: '3' }).rows;
  assert.equal(c[0].value, '4th century BCE (400–301 BCE)');
  assert.equal(c[1].value, '1st millennium BCE (1000–1 BCE)');
  assert.equal(c[2].value, '320s BCE (329–320 BCE)');
  assert.equal(c[3].value, '300–201 BCE');
  assert.equal(out(id, { mode: 'century', y1: '1947', e1: 'CE', century: '20' }).rows[0].value, '20th century CE (1901–2000 CE)');
  assert.equal(out(id, { mode: 'century' }).rows.length, 3);
  const era = out(id, { mode: 'era' });
  assert.equal(era.rows[0].value, '326 BCE');
  assert.equal(era.table.rows.length, 17);
  assert.equal(era.table.rows[0][1], '2777 / 2776');
});

// ---------- propositional logic ----------

const shape = (src) => show(parseStatement(src));

test('operator precedence and associativity', () => {
  assert.equal(shape('p | q & r'), '(p ∨ (q ∧ r))');
  assert.equal(shape('p & q | r'), '((p ∧ q) ∨ r)');
  assert.equal(shape('p -> q -> r'), '(p → (q → r))');
  assert.equal(shape('p <-> q -> r'), '(p ↔ (q → r))');
  assert.equal(shape('p -> q <-> r'), '((p → q) ↔ r)');
  assert.equal(shape('p ^ q | r'), '((p ⊕ q) ∨ r)');
  assert.equal(shape('p | q ^ r'), '(p ∨ (q ⊕ r))');
  assert.equal(shape('p & q ^ r'), '((p ∧ q) ⊕ r)');
  assert.equal(shape('~p & q'), '(¬p ∧ q)');
  assert.equal(shape('~(p & q)'), '¬(p ∧ q)');
  assert.equal(shape('!!p'), '¬¬p');
  assert.equal(shape('p | q | r'), '((p ∨ q) ∨ r)');
});

test('every notation of the connectives is accepted', () => {
  const same = '(((¬p ∧ q) ∨ r) → s)';
  assert.equal(shape('¬p ∧ q ∨ r → s'), same);
  assert.equal(shape('~p && q || r => s'), same);
  assert.equal(shape('not p and q or r implies s'), same);
  assert.equal(shape('NOT p AND q OR r IMPLIES s'), same);
  assert.equal(shape('p ⇔ q'), '(p ↔ q)');
  assert.equal(shape('p <=> q'), '(p ↔ q)');
  assert.equal(shape('p iff q'), '(p ↔ q)');
  assert.equal(shape('p ⊕ q'), '(p ⊕ q)');
  assert.equal(shape('p ⊃ q'), '(p → q)');
  assert.equal(shape('rain -> wet_road'), '(rain → wet_road)');
  assert.equal(shape('1 & 0 | true & false'), '((⊤ ∧ ⊥) ∨ (⊤ ∧ ⊥))');
  assert.equal(shape('⊤ -> ⊥'), '(⊤ → ⊥)');
});

test('statements with mistakes get a clear message', () => {
  const bad = (src, pattern) => assert.throws(() => parseStatement(src), pattern, src);
  bad('', /Nothing was entered/);
  bad('   ', /Nothing was entered/);
  bad('p &', /ends too soon/);
  bad('& p', /Unexpected "&"/);
  bad('(p & q', /closing "\)"/);
  bad('p & q)', /Unexpected "\)"/);
  bad('p q', /Unexpected "q"/);
  bad('p # q', /Unexpected "#" at position 3/);
  bad('p - q', /Unexpected "-" at position 3/);
  bad('p -> ', /ends too soon/);
  bad('😀', /Unexpected "😀"/);
  bad('12', /Unexpected "1"/);
  bad('x'.repeat(21), /too long/);
  bad(`${'('.repeat(100)}p${')'.repeat(100)}`, /nested too deeply/);
  bad(`${'~'.repeat(100)}p`, /nested too deeply/);
});

test('truth tables list all rows, first row all true', () => {
  const t = truthTable([parseStatement('p -> q'), parseStatement('r')]);
  assert.deepEqual(t.names, ['p', 'q', 'r']);
  assert.equal(t.rows.length, 8);
  assert.deepEqual(t.rows[0], { a: [true, true, true], v: [true, true] });
  assert.deepEqual(t.rows[7], { a: [false, false, false], v: [true, false] });
  assert.deepEqual(truthTable([parseStatement('1')]).rows, [{ a: [], v: [true] }]);
  assert.throws(() => truthTable([parseStatement('a & b & c & d & e & f & g')]), /at most 6 different letters/);
  assert.equal(truthTable([parseStatement('a & b & c & d & e & f')]).rows.length, 64);
});

const verdict = (premises, conclusion) => {
  const o = logicOutput({ mode: 'validity', premises, conclusion });
  return { verdict: o.rows[0].value, form: o.rows.find((r) => r.label === 'Recognised form').value, o };
};

test('argument validity and the named forms', () => {
  assert.deepEqual(['Valid', 'Hypothetical syllogism'], [verdict('p -> q\nq -> r', 'p -> r').verdict, verdict('p -> q\nq -> r', 'p -> r').form]);
  const forms = [
    ['p -> q\np', 'q', 'Valid', 'Modus ponens'],
    ['p\np -> q', 'q', 'Valid', 'Modus ponens'],
    ['p -> q\n~q', '~p', 'Valid', 'Modus tollens'],
    ['p | q\n~p', 'q', 'Valid', 'Disjunctive syllogism'],
    ['p | q\n~q', 'p', 'Valid', 'Disjunctive syllogism'],
    ['q -> r\np -> q', 'p -> r', 'Valid', 'Hypothetical syllogism'],
    ['p -> q\nq', 'p', 'Invalid', 'Affirming the consequent'],
    ['p -> q\n~p', '~q', 'Invalid', 'Denying the antecedent'],
    ['(a & b) -> (c | d)\na & b', 'c | d', 'Valid', 'Modus ponens'],
    ['p -> q\nr', 'q', 'Invalid', 'None of the six named forms'],
    ['p | q', 'p', 'Invalid', 'None of the six named forms'],
    ['p & q', 'p', 'Valid', 'None of the six named forms'],
  ];
  for (const [premises, conclusion, v, form] of forms) assert.deepEqual([verdict(premises, conclusion).verdict, verdict(premises, conclusion).form], [v, form], `${premises} ⊢ ${conclusion}`);
  assert.equal(recogniseForm([parseStatement('p -> q')], parseStatement('q')), undefined);
});

test('counterexamples, vacuous validity and table flags', () => {
  const { o } = verdict('p -> q', 'q -> p');
  assert.equal(o.rows[0].value, 'Invalid');
  assert.equal(o.rows.find((r) => r.label === 'Counterexample').value, 'p = F, q = T');
  assert.equal(o.rows.find((r) => r.label === 'Rows where every premise is true').value, '3 of 4');
  assert.deepEqual(o.table.head, ['p', 'q', 'p -> q', 'Conclusion: q -> p', 'Flag']);
  assert.deepEqual(o.table.rows.map((r) => r.at(-1)), ['premises all true', '', 'counterexample', 'premises all true']);
  const vacuous = verdict('p\n~p', 'q');
  assert.equal(vacuous.verdict, 'Valid');
  assert.match(vacuous.o.rows[0].hint, /premises can never all be true/);
  assert.equal(verdict('p', 'p | q').verdict, 'Valid');
  const noLetters = logicOutput({ mode: 'validity', premises: '1', conclusion: '0' });
  assert.equal(noLetters.rows[0].value, 'Invalid');
  assert.equal(noLetters.rows.find((r) => r.label === 'Counterexample').value, 'no letters');
  assert.equal(logicOutput({ mode: 'validity', premises: 'p', conclusion: 'p' }).rows.find((r) => r.label === 'Letters').hint, '2 rows');
});

test('equivalence and classification', () => {
  const eq = (a, b) => logicOutput({ mode: 'equivalence', expr: a, expr2: b });
  assert.equal(eq('p -> q', '~q -> ~p').rows[0].value, 'Equivalent');
  assert.equal(eq('~(p & q)', '~p | ~q').rows[0].value, 'Equivalent');
  assert.equal(eq('p -> q', '~p | q').rows[0].value, 'Equivalent');
  assert.equal(eq('p <-> q', '(p -> q) & (q -> p)').rows[0].value, 'Equivalent');
  assert.equal(eq('p ^ q', '~(p <-> q)').rows[0].value, 'Equivalent');
  assert.equal(eq('p -> (q -> r)', '(p & q) -> r').rows[0].value, 'Equivalent');
  const no = eq('p -> q', 'q -> p');
  assert.equal(no.rows[0].value, 'Not equivalent');
  assert.equal(no.rows[0].hint, 'They differ in 2 of 4 rows');
  assert.equal(no.rows.find((r) => r.label === 'First difference').value, 'p = T, q = F');
  assert.deepEqual(no.table.rows.map((r) => r.at(-1)), ['', 'differs', 'differs', '']);
  assert.equal(eq('(p -> q) -> r', 'p -> (q -> r)').rows[0].value, 'Not equivalent');
  const kind = (e) => logicOutput({ mode: 'classify', expr: e });
  assert.equal(kind('p | ~p').rows[0].value, 'Tautology');
  assert.equal(kind('(p -> q) & (q -> r) -> (p -> r)').rows[0].value, 'Tautology');
  assert.equal(kind('p & ~p').rows[0].value, 'Contradiction');
  assert.equal(kind('p -> q').rows[0].value, 'Contingency');
  assert.equal(kind('p -> q').rows[1].value, '3 of 4');
  assert.equal(kind('1').rows[0].value, 'Tautology');
  assert.equal(kind('0').rows[0].value, 'Contradiction');
});

test('propositional-logic-checker: defaults and errors', () => {
  const id = 'propositional-logic-checker';
  const o = out(id);
  assert.equal(o.rows[0].value, 'Valid');
  assert.equal(o.rows.find((r) => r.label === 'Recognised form').value, 'Hypothetical syllogism');
  assert.equal(o.table.rows.length, 8);
  assert.deepEqual(o.table.head, ['p', 'q', 'r', 'p -> q', 'q -> r', 'Conclusion: p -> r', 'Flag']);
  assert.equal(row(id, { mode: 'equivalence', expr: 'p -> q' }, 'Verdict'), 'Equivalent');
  assert.equal(row(id, { mode: 'equivalence' }, 'Verdict'), 'Not equivalent');
  assert.equal(row(id, { mode: 'classify' }, 'Verdict'), 'Tautology');
  err(id, { premises: '' }, /Enter at least one premise/);
  err(id, { conclusion: '' }, /Enter a conclusion/);
  err(id, { premises: 'p ->\nq' }, /Premise 1: .*ends too soon/);
  err(id, { conclusion: 'p &' }, /Conclusion: /);
  err(id, { mode: 'equivalence', expr2: 'p #' }, /Second statement: Unexpected "#"/);
  err(id, { mode: 'classify', expr: '' }, /Statement: Nothing was entered/);
  err(id, { premises: Array(9).fill('p').join('\n') }, /at most 8 premises/);
  err(id, { conclusion: 'a & b & c & d & e & f & g' }, /at most 6 different letters/);
});

// ---------- bibliometrics ----------

const CITES = '45, 32, 21, 18, 12, 9, 7, 5, 3, 2, 1, 0';

test('h, g, i10, m and e indices', () => {
  const r = authorIndices(parseCounts(CITES, { label: 'Citations', min: 0 }), 8, 10);
  assert.deepEqual([r.papers, r.total, r.h, r.g, r.iIndex, r.core], [12, 155, 7, 12, 5, 144]);
  near(r.m, 0.875);
  near(r.e, Math.sqrt(95));
  near(r.mean, 155 / 12);
  assert.deepEqual(r.cumulative.slice(0, 4), [45, 77, 98, 116]);
  const small = authorIndices([10, 8, 5, 4, 3], 5, 5);
  assert.deepEqual([small.h, small.g, small.iIndex], [4, 5, 3]);
  const one = authorIndices([100], 1, 10);
  assert.deepEqual([one.h, one.g], [1, 10]);
  assert.deepEqual([authorIndices([0, 0], 1, 1).h, authorIndices([0, 0], 1, 1).g, authorIndices([0, 0], 1, 1).e], [0, 0, 0]);
  assert.deepEqual([authorIndices([5], 1, 1).h, authorIndices([5], 1, 1).g], [1, 2]);
  assert.deepEqual([authorIndices([3, 3, 3], 1, 1).h, authorIndices([3, 3, 3], 1, 1).g], [3, 3]);
  assert.equal(authorIndices([7, 1, 100, 3], 1, 1).h, 3);
});

test('citation lists are parsed strictly', () => {
  assert.deepEqual(parseCounts('3, 2\n1; 0 5', { label: 'Citations', min: 0 }), [3, 2, 1, 0, 5]);
  const bad = (text, min, pattern) => assert.throws(() => parseCounts(text, { label: 'Citations', min }), pattern);
  bad('', 0, /enter at least 1 number/);
  bad('1.5', 0, /whole number/);
  bad('-1', 0, /whole number/);
  bad('abc', 0, /not a number/);
  bad('0, 1', 1, /from 1 to/);
  bad(Array(2001).fill('1').join(' '), 0, /at most 2000/);
  bad('1e10', 0, /whole number/);
});

test('Bradford zones', () => {
  const yields = parseCounts('25, 15, 10, 8, 7, 6, 5, 4, 3, 3, 3, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2', { label: 'Articles per journal', min: 1 });
  const b = bradford(yields, 3);
  assert.deepEqual(b.parts, [{ journals: 2, articles: 40 }, { journals: 6, articles: 40 }, { journals: 18, articles: 40 }]);
  assert.equal(b.multiplier, 3);
  assert.equal(b.total, 120);
  const two = bradford(yields, 2);
  assert.deepEqual(two.parts, [{ journals: 4, articles: 58 }, { journals: 22, articles: 62 }]);
  const sorted = bradford([1, 5, 3], 3);
  assert.deepEqual(sorted.sorted, [5, 3, 1]);
  assert.deepEqual(sorted.parts.map((p) => p.journals), [1, 1, 1]);
  assert.throws(() => bradford([5, 4], 3), /at least 3 journals/);
  const many = bradford(Array.from({ length: 40 }, (_, i) => 40 - i), 5);
  assert.equal(many.parts.reduce((a, p) => a + p.journals, 0), 40);
  assert.ok(many.parts.every((p) => p.journals >= 1));
});

test('bibliometrics-calculator: every mode', () => {
  const id = 'bibliometrics-calculator';
  const o = out(id);
  const val = (label) => o.rows.find((r) => r.label.startsWith(label)).value;
  assert.deepEqual([val('h-index'), val('g-index'), val('i10-index'), val('Papers'), val('Total citations'), val('h-core citations')], [7, 12, 5, 12, 155, 144]);
  near(val('m-quotient'), 0.875);
  near(val('e-index'), 9.7468, 1e-4);
  near(val('Mean citations'), 12.9167, 1e-4);
  assert.deepEqual(o.table.head, ['Rank', 'Citations', 'Cumulative citations', 'Rank²']);
  assert.deepEqual(o.table.rows[0], [1, 45, 45, 1]);
  assert.deepEqual(o.table.rows.at(-1), [12, 0, 155, 144]);
  assert.equal(row(id, { k: '20' }, 'i20-index'), 3);
  const big = out(id, { cites: Array.from({ length: 500 }, (_, i) => 500 - i).join(' ') });
  assert.equal(big.table.rows.length, 200);
  assert.match(big.table.caption, /200 most cited of 500/);
  const j = out(id, { mode: 'journal' }).rows;
  assert.equal(j[0].value, 3);
  assert.equal(j.length, 1);
  const js = out(id, { mode: 'journal', selfCites: '200' }).rows;
  assert.deepEqual(js.map((r) => r.value.toFixed(3)), ['3.000', '2.500', '16.667']);
  const bz = out(id, { mode: 'bradford' });
  assert.equal(bz.rows[0].value, '2 : 6 : 18');
  assert.equal(bz.rows[1].value, 3);
  assert.deepEqual(bz.table.rows.map((r) => r.slice(0, 3)), [['Zone 1', 2, 40], ['Zone 2', 6, 40], ['Zone 3', 18, 40]]);
  assert.equal(row(id, { mode: 'bradford', zones: '4' }, 'Ratios of successive zones').split(' : ').length, 3);
  err(id, { mode: 'journal', selfCites: '2000' }, /Self-citations cannot be more/);
  err(id, { cites: '' }, /enter at least 1 number/);
  err(id, { mode: 'bradford', yields: '3, 2' }, /at least 3 journals/);
  err(id, { mode: 'bradford', yields: '3, 0, 1' }, /from 1 to/);
  err(id, { years: '0' }, /greater than 0/);
});

// ---------- logic forms and fallacies ----------

const logicRows = () => tableRows('logic-forms-and-fallacies-table');

test('logic-forms-and-fallacies-table: invariants and the named items', () => {
  const rows = logicRows();
  assert.ok(rows.length >= 90, `${rows.length} rows`);
  assert.deepEqual(tool('logic-forms-and-fallacies-table').head, ['Type', 'Name', 'Pattern or definition', 'Example']);
  const names = rows.map((r) => r[1].toLowerCase());
  assert.equal(new Set(names).size, names.length, 'duplicate name');
  for (const r of rows) {
    assert.equal(r.length, 4, r[1]);
    for (const c of r) assert.ok(c.length > 3, `${r[1]}: empty cell`);
    assert.ok(LOGIC_TYPES.includes(r[0]), `${r[1]}: type "${r[0]}"`);
  }
  const count = (type) => rows.filter((r) => r[0] === type).length;
  assert.ok(count('Valid form') >= 18 && count('Equivalence') >= 14 && count('Formal fallacy') >= 12 && count('Informal fallacy') >= 40, LOGIC_TYPES.map(count).join());
  const has = (type, text) => assert.ok(rows.some((r) => r[0] === type && r[1].toLowerCase().includes(text.toLowerCase())), `${type}: ${text}`);
  for (const t of ['modus ponens', 'modus tollens', 'hypothetical syllogism', 'disjunctive syllogism', 'constructive dilemma', 'destructive dilemma', 'simplification', 'conjunction', 'addition', 'resolution']) has('Valid form', t);
  for (const t of ['de morgan', 'double negation', 'contraposition', 'material implication', 'exportation', 'distribution', 'commutation', 'association', 'biconditional']) has('Equivalence', t);
  for (const t of ['affirming the consequent', 'denying the antecedent', 'undistributed middle', 'illicit major', 'illicit minor', 'four terms', 'exclusive premises']) has('Formal fallacy', t);
  for (const t of ['ad hominem', 'appeal to authority', 'appeal to ignorance', 'appeal to emotion', 'appeal to tradition', 'appeal to popularity', 'begging the question', 'false dilemma', 'slippery slope', 'straw man', 'red herring', 'hasty generalisation', 'post hoc', 'composition', 'division', 'equivocation', 'loaded question', 'no true scotsman', 'genetic fallacy', 'burden of proof']) has('Informal fallacy', t);
});

test('logic table patterns agree with the truth-table checker', () => {
  const rows = logicRows();
  const checked = { 'Valid form': 0, 'Formal fallacy': 0, Equivalence: 0 };
  for (const [type, name, pattern] of rows) {
    const text = pattern.replace(/\s*\([^()]*[a-z]{3,}[^()]*\)$/, '');
    if ((type === 'Valid form' || type === 'Formal fallacy') && text.includes('∴') && /^[PQRS¬∧∨→↔()\s;∴]+$/.test(text)) {
      const [premises, conclusion] = text.split('∴').map((s) => s.trim());
      const o = logicOutput({ mode: 'validity', premises: premises.split(';').map((s) => s.trim()).filter(Boolean).join('\n'), conclusion });
      assert.equal(o.rows[0].value, type === 'Valid form' ? 'Valid' : 'Invalid', name);
      checked[type]++;
    }
    if (type === 'Equivalence') {
      for (const part of text.split(';').filter((s) => s.includes('≡'))) {
        const [a, b] = part.split('≡').map((s) => s.trim());
        assert.equal(logicOutput({ mode: 'equivalence', expr: a, expr2: b }).rows[0].value, 'Equivalent', `${name}: ${part}`);
        checked.Equivalence++;
      }
    }
  }
  assert.ok(checked['Valid form'] >= 10 && checked['Formal fallacy'] >= 3 && checked.Equivalence >= 14, JSON.stringify(checked));
});

test('syllogisms in the logic table hold or fail in every small model', () => {
  const holds = (statement, model) => {
    const [, q, x, neg, y] = /^(all|no|some) ([A-Z]) (?:are|is) (not )?([A-Z])$/i.exec(statement);
    const [X, Y] = [model[x], model[y]];
    const kind = q.toLowerCase() + (neg ? ' not' : '');
    return { all: (X & ~Y) === 0, no: (X & Y) === 0, some: (X & Y) !== 0, 'some not': (X & ~Y) !== 0 }[kind];
  };
  const valid = (premises, conclusion) => {
    for (let s = 0; s < 8; s++) for (let p = 0; p < 8; p++) for (let m = 0; m < 8; m++) {
      const model = { S: s, P: p, M: m, A: s, B: p };
      if (premises.every((x) => holds(x, model)) && !holds(conclusion, model)) return false;
    }
    return true;
  };
  const cases = [
    ['Barbara', ['All M are P', 'All S are M'], 'All S are P', true],
    ['Celarent', ['No M are P', 'All S are M'], 'No S are P', true],
    ['Darii', ['All M are P', 'Some S are M'], 'Some S are P', true],
    ['Ferio', ['No M are P', 'Some S are M'], 'Some S are not P', true],
    ['Undistributed middle', ['All P are M', 'All S are M'], 'All S are P', false],
    ['Illicit major', ['All M are P', 'No S are M'], 'No S are P', false],
    ['Illicit minor', ['All M are P', 'All M are S'], 'All S are P', false],
    ['Exclusive premises', ['No S are M', 'No M are P'], 'No S are P', false],
    ['Affirmative conclusion from a negative premise', ['No M are P', 'All S are M'], 'All S are P', false],
    ['Existential fallacy', ['All M are P', 'All S are M'], 'Some S are P', false],
    ['Illicit conversion', ['All A are B'], 'All B are A', false],
  ];
  const rows = logicRows();
  for (const [name, premises, conclusion, expected] of cases) {
    assert.equal(valid(premises, conclusion), expected, name);
    const row = rows.find((r) => r[1].startsWith(name));
    assert.ok(row, `${name} is in the table`);
    assert.equal(row[0], expected ? 'Valid form' : 'Formal fallacy', name);
  }
});
