import { test } from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/sports-b.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run, defaults } from '../../site/src/core/engine.js';
import { naismith, langmuir, toblerSpeed, toblerRoute, parseLegs, hike, hm, arrival } from '../../site/src/lib/sports-b-hiking.js';
import { harvard, harvardRating, queens, rockport, beepSpeed, beep, credible } from '../../site/src/lib/sports-b-fitness.js';
import { parseLog, workload, week, weekChange, acwrBand } from '../../site/src/lib/sports-b-load.js';

const tool = (id) => tools.find((t) => t.id === id) ?? assert.fail(`missing tool ${id}`);
const out = (id, raw = {}) => {
  const r = run(tool(id), raw);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const value = (id, raw, label) => {
  const found = out(id, raw).rows.find((r) => r.label.startsWith(label));
  assert.ok(found, `${id}: no row "${label}"`);
  return found.value;
};
const err = (id, raw, pattern) => {
  const r = run(tool(id), raw);
  assert.equal(r.ok, false, `${id} should reject ${JSON.stringify(raw)}`);
  assert.match(r.error, pattern);
};
const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b} (tolerance ${tol})`);

test('every tool of the pack sits in a topic of the sports subject', () => {
  const topics = CATEGORY_BY_ID.sports.topics;
  for (const t of tools) assert.ok(topics.includes(t.group), `${t.id}: "${t.group}" is not a sports topic`);
});

// ---- Hiking and trekking time ----

const HIKE = 'hiking-time-calculator';
const flat = { pace: 5, offPath: false };

test('Naismith: 12 km at 5 km/h with 800 m of ascent takes 2.4 + 1.333 h; Langmuir moves it by 10 min per 300 m of descent', () => {
  near(naismith(12, 800, 5), 2.4 + 800 / 600);
  near(langmuir(800, 'gentle'), -(800 / 300) * (10 / 60));
  near(langmuir(800, 'steep'), (800 / 300) * (10 / 60));
  assert.equal(langmuir(800, 'none'), 0);
  near(langmuir(300, 'steep') * 60, 10);
});

test('Tobler: 6 km/h on a 5% descent, 5.037 km/h on the flat, 3.55 km/h up a 10% slope, symmetric about −5%', () => {
  near(toblerSpeed(-0.05), 6);
  near(toblerSpeed(0), 6 * Math.exp(-0.175));
  near(toblerSpeed(0), 5.037, 5e-4);
  near(toblerSpeed(0.1), 6 * Math.exp(-0.525));
  near(toblerSpeed(0.1), 3.5495, 5e-4);
  near(toblerSpeed(0.02), toblerSpeed(-0.12));
});

test('a route given by totals is split into a climbing and a descending part at one gradient', () => {
  const g = 1600 / 12000;
  near(toblerRoute({ dist: 12, up: 800, down: 800 }, flat), 6 / (6 * Math.exp(-3.5 * (g + 0.05))) + 6 / (6 * Math.exp(-3.5 * Math.abs(-g + 0.05))));
  near(toblerRoute({ dist: 12, up: 0, down: 0 }, flat), 12 / toblerSpeed(0));
  near(toblerRoute({ dist: 10, up: 500, down: 0 }, flat), 10 / toblerSpeed(0.05));
  near(toblerRoute({ dist: 10, up: 0, down: 500 }, flat), 10 / toblerSpeed(-0.05));
});

test('your own pace scales the Tobler time (pace ÷ 5) and off the path the speed is 0.6 of the path speed', () => {
  const base = { dist: 12, up: 800, down: 800, pace: 5, descent: 'gentle', rest: 0, offPath: false, legs: [] };
  const t5 = hike(base).tobler;
  near(hike({ ...base, pace: 4 }).tobler, t5 * 1.25);
  near(hike({ ...base, offPath: true }).tobler, t5 / 0.6);
});

test('default trek: Naismith 3 h 44 min, with Langmuir 3 h 17 min, Tobler 3 h 14 min, 3 h 47 min with rests, arriving 10:47', () => {
  assert.equal(value(HIKE, {}, 'Naismith time'), '3 h 44 min');
  assert.equal(value(HIKE, {}, 'Walking time'), '3 h 17 min');
  assert.equal(value(HIKE, {}, 'Tobler time'), '3 h 14 min');
  near(value(HIKE, {}, 'Average speed'), 12 / (3.7333333333 - 0.4444444444), 1e-6);
  assert.equal(value(HIKE, {}, 'Time with rests'), '3 h 47 min');
  assert.equal(value(HIKE, {}, 'Arrival time'), '10:47');
  assert.equal(out(HIKE, {}).table, undefined);
});

test('steep descents add the Langmuir time, no correction leaves Naismith, the arrival time is optional and can pass midnight', () => {
  assert.equal(value(HIKE, { descent: 'steep' }, 'Walking time'), '4 h 11 min');
  assert.equal(value(HIKE, { descent: 'none' }, 'Walking time'), '3 h 44 min');
  assert.ok(!out(HIKE, { start: '' }).rows.some((r) => r.label === 'Arrival time'));
  assert.equal(value(HIKE, { start: '20:30' }, 'Arrival time'), '00:17 (1 day later)');
  assert.equal(arrival('23:59', 0.5), '00:29 (1 day later)');
  assert.equal(arrival('06:05', 2.25), '08:20');
});

test('legs: the totals replace the route fields and each leg is walked at the Tobler speed of its net slope', () => {
  const o = out(HIKE, { legs: '4, 350, 20\n3.5, 0, 300\n2, 100, 100' });
  assert.equal(o.rows.find((r) => r.label === 'Totals from your legs').value, '3 legs, 9.5 km');
  assert.equal(value(HIKE, { legs: '4, 350, 20\n3.5, 0, 300\n2, 100, 100' }, 'Naismith time'), '2 h 39 min');
  assert.equal(value(HIKE, { legs: '4, 350, 20\n3.5, 0, 300\n2, 100, 100' }, 'Walking time'), '2 h 25 min');
  const [first, second, third, total] = o.table.rows;
  near(first[4], 8.3);
  near(first[5], 6 * Math.exp(-3.5 * (0.0825 + 0.05)), 5e-3);
  assert.equal(first[6], '1 h 4 min');
  near(second[4], -8.6);
  near(third[4], 0);
  assert.equal(total[0], 'Total');
  assert.equal(total[6], '2 h 7 min');
  assert.equal(o.table.rows.length, 4);
});

test('legs may leave out the ascent and the descent, and blank lines are skipped', () => {
  assert.deepEqual(parseLegs('3\n\n  2.5 , 100 \n1;50;0'), [{ dist: 3, up: 0, down: 0 }, { dist: 2.5, up: 100, down: 0 }, { dist: 1, up: 50, down: 0 }]);
  assert.deepEqual(parseLegs(''), []);
  assert.deepEqual(parseLegs('   '), []);
});

test('leg totals are rounded, so decimal legs show no float noise', () => {
  const totals = out(HIKE, { legs: '1.1, 10.1, 0\n2.2, 20.2, 0' }).rows.find((r) => r.label === 'Totals from your legs');
  assert.equal(totals.value, '2 legs, 3.3 km');
  assert.equal(totals.hint, 'Ascent 30.3 m, descent 0 m');
});

test('bad legs and impossible combinations are rejected with a clear message', () => {
  err(HIKE, { legs: '3, 100, 0\nabc, 1, 1' }, /Leg 2: "abc" is not a number/);
  err(HIKE, { legs: '0, 10, 10' }, /Leg 1: the distance must be above 0/);
  err(HIKE, { legs: '-2, 10, 10' }, /Leg 1: the distance must be above 0/);
  err(HIKE, { legs: '1, -5, 0' }, /Leg 1: the ascent and the descent/);
  err(HIKE, { legs: '1, 2, 3, 4' }, /Leg 1: use "distance km/);
  err(HIKE, { legs: '1, 2000, 0' }, /Leg 1: .*over 100%/);
  err(HIKE, { legs: Array(31).fill('1, 10, 10').join('\n') }, /at most 30 legs/);
  err(HIKE, { dist: 0.5 }, /over 100%/);
  err(HIKE, { dist: 2, down: 800 }, /steeper than 12°/);
  assert.ok(run(tool(HIKE), { dist: 2, down: 800, descent: 'steep' }).ok);
});

test('formatting: hours to "h min", under an hour in minutes only', () => {
  assert.equal(hm(3.7333333), '3 h 44 min');
  assert.equal(hm(0.4166667), '25 min');
  assert.equal(hm(2), '2 h 0 min');
});

// ---- Step tests, Rockport walk and beep test ----

const FIT = 'step-test-aerobic-fitness';

test('Harvard step test: 300 s with pulses 90, 80 and 70 gives 62.5 (long) and 60.6 (short), low average', () => {
  assert.deepEqual(harvard({ dur: 300, p1: 90, p2: 80, p3: 70 }), { long: 62.5, short: 60.6, rating: 'Low average', shortRating: 'Low average' });
  assert.equal(value(FIT, { p1: 90, p2: 80, p3: 70 }, 'Physical fitness index'), 62.5);
  assert.equal(value(FIT, { p1: 90, p2: 80, p3: 70 }, 'Rating'), 'Low average');
});

test('Harvard step test defaults: 100 × 300 ÷ (2 × 162) = 92.6 and 100 × 300 ÷ (5.5 × 60) = 90.9, both excellent', () => {
  assert.equal(value(FIT, {}, 'Physical fitness index'), 92.6);
  assert.equal(value(FIT, {}, 'Short form index'), 90.9);
  assert.equal(value(FIT, {}, 'Rating'), 'Excellent');
  assert.match(out(FIT, {}).note, /30 times a minute/);
});

test('Harvard ratings change at 55, 65, 80 and 90, and stopping early lowers the index', () => {
  const rated = [[0, 'Poor'], [54.9, 'Poor'], [55, 'Low average'], [64.9, 'Low average'], [65, 'High average'], [79.9, 'High average'], [80, 'Good'], [89.9, 'Good'], [90, 'Excellent'], [150, 'Excellent']];
  for (const [index, rating] of rated) assert.equal(harvardRating(index), rating, `index ${index}`);
  assert.equal(harvard({ dur: 0, p1: 60, p2: 54, p3: 48 }).rating, 'Poor');
  assert.ok(harvard({ dur: 150, p1: 100, p2: 90, p3: 80 }).long < 55);
  assert.equal(harvard({ dur: 300, p1: 60, p2: 60, p3: 60 }).long, 83.3);
});

test('Queens College: a man at 120 bpm has 60.93 mL/kg/min, a woman at 150 bpm has 38.1', () => {
  near(queens('male', 120), 111.33 - 0.42 * 120);
  near(queens('male', 120), 60.93, 5e-3);
  near(queens('female', 150), 65.81 - 0.1847 * 150);
  near(value(FIT, { mode: 'queens', sex: 'male', hr: 120 }, 'VO₂max'), 60.93);
  near(value(FIT, { mode: 'queens', sex: 'female', hr: 150 }, 'VO₂max'), 38.11);
});

test('Rockport: a 40-year-old man of 180 lb walking the mile in 13 min at 140 bpm has 45.46 mL/kg/min', () => {
  const man = { sex: 'male', age: 40, wt: 180 / 2.2046226218, walk: 13, hr: 140 };
  near(rockport(man), 132.853 - 0.0769 * 180 - 0.3877 * 40 + 6.315 - 3.2649 * 13 - 0.1565 * 140);
  near(rockport(man), 45.4643, 1e-3);
  near(rockport({ ...man, sex: 'female' }), 45.4643 - 6.315, 1e-3);
  near(value(FIT, { mode: 'rockport' }, 'VO₂max'), 49.58, 5e-3);
  near(value(FIT, { mode: 'rockport' }, 'Walking speed'), (60 * 1.609344) / 14.5);
});

test('beep test: level 1 is 8.5 km/h and level 21 is 18.5 km/h; adults use 5.857 × speed − 19.458, ages 8–19 the age equation', () => {
  assert.equal(beepSpeed(1), 8.5);
  assert.equal(beepSpeed(21), 18.5);
  near(beep({ level: 9, age: 20 }), 5.857 * 12.5 - 19.458);
  near(beep({ level: 9, age: 20 }), 53.7545, 1e-4);
  near(beep({ level: 9, age: 14 }), 31.025 + 3.238 * 12.5 - 3.248 * 14 + 0.1536 * 14 * 12.5);
  near(beep({ level: 9, age: 14 }), 52.908, 1e-3);
  near(beep({ level: 9, age: 19 }), 31.025 + 3.238 * 12.5 - 3.248 * 19 + 0.1536 * 19 * 12.5);
  near(value(FIT, { mode: 'beep' }, 'VO₂max'), 53.75);
  near(value(FIT, { mode: 'beep', age: 14 }, 'VO₂max'), 52.91);
  assert.equal(value(FIT, { mode: 'beep', level: 15 }, 'Final speed'), 15.5);
});

test('implausible walk-test figures are rejected, as are values outside the input ranges', () => {
  assert.throws(() => credible(9.9), /below 10 mL\/kg\/min/);
  assert.equal(credible(10), 10);
  err(FIT, { mode: 'rockport', walk: 40, hr: 240, age: 90, wt: 200 }, /VO₂max below 10/);
  err(FIT, { mode: 'beep', age: 7 }, /at least 8/);
  err(FIT, { mode: 'beep', level: 22 }, /at most 21/);
  err(FIT, { mode: 'beep', level: 9.5 }, /whole number/);
  err(FIT, { dur: 301 }, /at most 300/);
});

// ---- Training load, monotony, strain and ACWR ----

const LOAD = 'training-load-monitoring';
const logOf = (loads) => loads.map((l, i) => `${i + 1}, 10, ${l / 10}`).join('\n');
const windows = { acute: 7, chronic: 28, method: 'rolling' };

test('session load is RPE × minutes, sessions on a day add up and rest days are 0', () => {
  assert.deepEqual(parseLog('1, 5, 60\n1, 3, 30\n3, 6.5, 45'), [390, 0, 292.5]);
  assert.deepEqual(parseLog('2, 0, 1'), [0, 0]);
  assert.deepEqual(parseLog(' 1 ; 7 ; 60 \n\n 2 7 60'), [420, 420]);
});

test('rolling ACWR: 21 days at 100 then 7 days at 200 give acute 200, chronic 125 and ACWR 1.6', () => {
  const loads = [...Array(21).fill(100), ...Array(7).fill(200)];
  const last = workload(loads, windows).at(-1);
  near(last.acute, 200);
  near(last.chronic, 125);
  near(last.acwr, 1.6);
  assert.equal(acwrBand(last.acwr), 'High (above 1.5)');
  const rows = workload(loads, windows);
  assert.equal(rows[5].acute, null);
  assert.equal(rows[26].chronic, null);
  assert.equal(rows[26].acwr, null);
  near(rows[27].acwr, 1.6);
});

test('EWMA ACWR follows E(t) = λ·load + (1 − λ)·E(t − 1) with λ = 2 ÷ (N + 1), and a constant load gives 1', () => {
  const loads = Array.from({ length: 40 }, (_, i) => (i % 7 === 6 ? 0 : 100 + 10 * (i % 5)));
  const expected = (n) => {
    const lambda = 2 / (n + 1);
    return loads.reduce((e, x, t) => (t ? lambda * x + (1 - lambda) * e : x), 0);
  };
  const last = workload(loads, { ...windows, method: 'ewma' }).at(-1);
  near(last.acute, expected(7));
  near(last.chronic, expected(28));
  near(last.acwr, expected(7) / expected(28));
  near(workload(Array(30).fill(250), { ...windows, method: 'ewma' }).at(-1).acwr, 1);
});

test('weekly load, monotony (mean ÷ sample SD) and strain', () => {
  const days = [100, 200, 300, 100, 200, 300, 0];
  const m = 1200 / 7;
  const sd = Math.sqrt(days.reduce((a, x) => a + (x - m) ** 2, 0) / 6);
  const w = week([999, ...days]);
  assert.equal(w.total, 1200);
  near(w.monotony, m / sd);
  near(w.monotony, 1.5406, 5e-4);
  near(w.strain, 1200 * (m / sd));
  assert.equal(week(Array(7).fill(100)).monotony, null);
  assert.equal(week(Array(7).fill(0)).strain, null);
});

test('week-on-week change needs 14 days and a non-zero earlier week', () => {
  near(weekChange([...Array(7).fill(100), ...Array(7).fill(150)]), 50);
  near(weekChange([...Array(7).fill(200), ...Array(7).fill(100)]), -50);
  assert.equal(weekChange(Array(13).fill(100)), null);
  assert.equal(weekChange([...Array(7).fill(0), ...Array(7).fill(100)]), null);
});

test('ACWR zones: below 0.8 low, 0.8–1.3 sweet spot, 1.3–1.5 caution, above 1.5 high, judged on the value shown', () => {
  const zone = [[0.79, 'Low'], [0.8, 'Sweet'], [1.3, 'Sweet'], [1.304, 'Sweet'], [1.31, 'Caution'], [1.5, 'Caution'], [1.51, 'High'], [3, 'High']];
  for (const [x, name] of zone) assert.ok(acwrBand(x).startsWith(name), `${x} → ${acwrBand(x)}`);
});

test('default log: ACWR 1.10 on day 34, 2150 AU in the last week, +12.3% on the week before', () => {
  const o = out(LOAD, {});
  const acwr = o.rows[0];
  assert.equal(acwr.label, 'ACWR (day 34)');
  near(acwr.value, 2150 / 7 / (7830 / 28), 5e-3);
  assert.match(acwr.hint, /^Sweet spot/);
  assert.equal(value(LOAD, {}, 'Load, days 28 to 34'), 2150);
  near(value(LOAD, {}, 'Change on the week before'), ((2150 - 1915) / 1915) * 100, 0.05);
  const m = 2150 / 7;
  const sd = Math.sqrt([360, 385, 0, 480, 225, 700, 0].reduce((a, x) => a + (x - m) ** 2, 0) / 6);
  near(value(LOAD, {}, 'Monotony'), m / sd, 5e-3);
  near(value(LOAD, {}, 'Strain'), 2150 * (m / sd), 0.5);
  assert.equal(o.table.rows.length, 34);
  assert.deepEqual(o.table.rows[33].slice(0, 2), [34, 700]);
  assert.equal(o.table.rows[0][4], '—');
});

test('the windows and the averaging method change the ratio; a rest-day line extends the log', () => {
  near(value(LOAD, { method: 'ewma' }, 'ACWR'), 1.25, 5e-3);
  near(value(LOAD, { chronic: 14 }, 'ACWR'), 2150 / 7 / ((1915 + 2150) / 14), 5e-3);
  const extended = out(LOAD, { log: `${defaults(tool(LOAD)).log}\n40, 0, 1` });
  assert.equal(extended.rows[0].label, 'ACWR (day 40)');
  assert.equal(extended.table.rows.length, 40);
  assert.deepEqual(extended.table.rows[39].slice(0, 3), [40, 0, 100]);
});

test('a short log gives the weekly figures but no ACWR, and an impossible log is rejected', () => {
  const short = out(LOAD, { log: '1, 5, 60\n7, 5, 60' });
  assert.equal(short.rows[0].value, 'Not available');
  assert.match(short.rows[0].hint, /needs 28/);
  assert.equal(short.rows[4].value, '—');
  assert.equal(out(LOAD, { log: '8, 5, 60\n14, 5, 60' }).rows[4].hint, 'The week before had no load');
  err(LOAD, { log: '1, 5, 60\n3, 5, 60' }, /at least 7 days, but its last day is day 3/);
  err(LOAD, { acute: 14, chronic: 14 }, /chronic window must be longer/);
  err(LOAD, { log: '1, 5' }, /Line 1: use "day, RPE, minutes"/);
  err(LOAD, { log: '1, 5, 60\n2, abc, 60' }, /Line 2: "abc" is not a number/);
  err(LOAD, { log: '0, 5, 60' }, /Line 1: the day must be a whole number from 1 to 200/);
  err(LOAD, { log: '201, 5, 60' }, /from 1 to 200/);
  err(LOAD, { log: '1.5, 5, 60' }, /whole number/);
  err(LOAD, { log: '1, 11, 60' }, /RPE must be between 0 and 10/);
  err(LOAD, { log: '1, 5, 0' }, /minutes must be above 0/);
  err(LOAD, { log: Array(121).fill('1, 5, 60').join('\n') }, /at most 120 sessions/);
  err(LOAD, { log: '' }, /required/);
});

test('a constant week has no monotony, and the table never lists more than 200 days', () => {
  assert.equal(value(LOAD, { log: logOf(Array(28).fill(300)) }, 'Monotony'), '—');
  assert.equal(out(LOAD, { log: '1, 5, 60\n200, 5, 60' }).table.rows.length, 200);
});
