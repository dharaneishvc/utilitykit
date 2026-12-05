import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { CATEGORIES } from '../../site/src/categories.js';
import { run, defaults, options } from '../../site/src/core/engine.js';
import { Frac } from '../../site/src/lib/math-num.js';
import {
  hms, clockAfter, ratioText, roadMeeting, circleMeeting, workRates, workPhases, solveTrade, raceMargin, raceWithStart,
  solveAges, chainRule, replacementRatio, replacementsNeeded,
} from '../../site/src/lib/math-aptitude.js';
import {
  egcd, mergeCongruence, firstConflict, linearCongruence, crt, diophantine, greatestDivisor, leastNumber, parseWhole, parsePowers, powerDigits, hcf, lcm,
} from '../../site/src/lib/math-aptitude-numbers.js';
import { parseSeries, findRules, findWrongTerm, showFrac } from '../../site/src/lib/math-aptitude-series.js';

const tools = await loadTools({ cats: ['math'], strict: true });
const byId = Object.fromEntries(tools.map((t) => [t.id, t]));

const MOTION = 'Time, work, distance and clocks';
const GROUPS = {
  'relative-speed-meeting-calculator': MOTION,
  'time-work-schedule-calculator': MOTION,
  'races-head-start-calculator': MOTION,
  'profit-discount-marked-price-solver': 'Fractions and percentages',
  'age-ratio-problem-solver': 'Ratio, proportion and averages',
  'chain-rule-calculator': 'Ratio, proportion and averages',
  'mixture-replacement-calculator': 'Ratio, proportion and averages',
  'hcf-lcm-word-problem-solver': 'Number theory',
  'unit-digit-cyclicity-calculator': 'Number theory',
  'linear-congruence-crt': 'Number theory',
  'number-series-solver': 'Sequences and series',
};
const IDS = Object.keys(GROUPS);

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
const rowsOf = (res) => {
  assert.ok(res.ok, `expected ok, got ${res.error}`);
  return Object.fromEntries(res.out.rows.map((r) => [r.label, r.value]));
};
const out = (id, over, label) => {
  const v = rowsOf(calc(id, over));
  assert.ok(label in v, `row "${label}" not in ${Object.keys(v)}`);
  return v[label];
};
const startsWith = (id, over, prefix) => {
  const [label, value] = Object.entries(rowsOf(calc(id, over))).find(([l]) => l.startsWith(prefix)) ?? [];
  assert.ok(label, `no row starting "${prefix}"`);
  return value;
};
const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} != ${b} (±${tol})`);
const fails = (id, over, pattern) => {
  const r = calc(id, over);
  assert.equal(r.ok, false, `${id} should fail for ${JSON.stringify(over)}`);
  assert.match(r.error, pattern);
};
const F = (x) => new Frac(x);
const frac = (...xs) => xs.map(F);

// ---- registration ----

test('pack: eleven calc tools in the math category, each in its declared topic, with crisp descriptions and keywords', () => {
  const topics = CATEGORIES.find((c) => c.id === 'math').topics;
  for (const [id, group] of Object.entries(GROUPS)) {
    const t = byId[id];
    assert.ok(t, `missing ${id}`);
    assert.equal(t.type, 'calc');
    assert.equal(t.group, group);
    assert.ok(topics.includes(t.group), `${id}: "${t.group}" is not a topic of math`);
    assert.ok(t.desc.length <= 140, `${id} desc is ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${id} has ${t.keywords.length} keywords`);
    assert.ok(t.formula, `${id} needs a formula`);
  }
});

// ---- lib: motion ----

test('lib: clock and ratio formatting', () => {
  assert.equal(hms(3725), '1:02:05');
  assert.equal(hms(0), '0:00:00');
  assert.equal(clockAfter('07:00', 3 * 3600), '10:00 AM');
  assert.equal(clockAfter('14:30', 2.5 * 3600), '5:00 PM');
  assert.equal(clockAfter('23:30', 3600), '12:30 AM (+1 day)');
  assert.equal(clockAfter('00:00', 90), '12:01:30 AM');
  assert.equal(clockAfter('09:00', 1e12), '');
  assert.equal(ratioText(1000, 960), '25 : 24');
  assert.equal(ratioText(22.5, 25), '9 : 10');
});

test('lib: road meetings put both movers at the same point', () => {
  for (const [va, vb, dist, delay] of [[20, 25, 110, 1], [60, 40, 200, 0], [3.5, 4.25, 99, 0.75], [7, 9, 1, 0]]) {
    const r = roadMeeting(false, va, vb, dist, delay);
    near(r.a + r.b, dist, 1e-9);
    assert.ok(r.t >= delay);
  }
  for (const [va, vb, dist, delay] of [[60, 75, 0, 0.5], [8, 10, 0.1, 0], [3, 8, 40, 2.5]]) {
    const r = roadMeeting(true, va, vb, dist, delay);
    near(r.b - r.a, dist, 1e-9);
  }
  assert.throws(() => roadMeeting(true, 10, 10, 5, 0), /faster/);
  assert.throws(() => roadMeeting(true, 5, 10, 0, 0), /lead distance/);
  assert.throws(() => roadMeeting(false, 5, 10, 0, 0), /greater than 0/);
  assert.throws(() => roadMeeting(false, 50, 10, 100, 3), /never meet/);
});

test('lib: circular tracks use exact arithmetic', () => {
  const c = circleMeeting(false, 0.1, 0.1, 0.04, 0.6); // 0.6 / 0.2 is 2.9999999999999996 in floating point
  assert.equal(c.meetings, 3);
  near(c.first, 0.2);
  const d = circleMeeting(true, 6, 4, 400, 1000);
  assert.deepEqual([d.first, d.start, d.lapsStart, d.meetings], [200, 200, [3, 2], 5]);
  const e = circleMeeting(false, 5, 7, 1200, null);
  assert.deepEqual([e.first, e.start, e.lapsStart, e.meetings], [100, 1200, [5, 7], null]);
  assert.throws(() => circleMeeting(true, 5, 5, 100), /never meet/);
  assert.throws(() => circleMeeting(false, 5, 5, 0), /track length/);
});

// ---- relative speed tool ----

test('relative speed: stations 110 km apart, trains leave at 7 and 8 a.m. (R.S. Aggarwal, Time and Distance)', () => {
  const v = rowsOf(calc('relative-speed-meeting-calculator', { va: 20, vb: 25, dist: 110, delay: 1, start: '07:00' }));
  near(v['Time to meet'], 3);
  assert.equal(v['As h:mm:ss'], '3:00:00');
  assert.equal(v['Clock time'], '10:00 AM');
  near(v['Relative speed'], 45);
  near(v['Relative speed in other units'], 12.5);
  near(v['A has covered (meeting point from A’s start)'], 60);
  near(v['B has covered'], 50);
  near(v['Time after B starts'], 2);
  assert.equal('Clock time' in rowsOf(calc('relative-speed-meeting-calculator')), false); // no start time, no clock row
  assert.equal(out('relative-speed-meeting-calculator', { start: '23:00', va: 20, vb: 25, dist: 90 }, 'Clock time'), '1:00 AM (+1 day)'); // 2 h later wraps past midnight
});

test('relative speed: the car thief (stolen 2:30 pm at 60 km/h, owner leaves 3 pm at 75 km/h) is caught at 5 pm', () => {
  const v = rowsOf(calc('relative-speed-meeting-calculator', { case: 'chase', va: 60, vb: 75, dist: 0, delay: 0.5, start: '14:30' }));
  near(v['Time to catch up'], 2.5);
  assert.equal(v['Clock time'], '5:00 PM');
  near(v['A has covered (meeting point from A’s start)'], 150);
  near(v['B has covered'], 150);
});

test('relative speed: policeman 100 m behind a thief; speeds 10 and 8 km/h; the thief runs 400 m', () => {
  const v = rowsOf(calc('relative-speed-meeting-calculator', { case: 'chase', va: 8, vb: 10, dist: 0.1 }));
  near(v['Time to catch up'], 0.05);
  assert.equal(v['As h:mm:ss'], '0:03:00');
  near(v['A has covered (meeting point from A’s start)'], 0.4);
});

test('relative speed: trains at 20 and 25 km/h that start 720 km apart; one has gone 80 km more than the other when they meet', () => {
  const v = rowsOf(calc('relative-speed-meeting-calculator', { va: 20, vb: 25, dist: 720 }));
  near(v['Time to meet'], 16);
  near(v['B has covered'] - v['A has covered (meeting point from A’s start)'], 80);
});

test('relative speed: circular tracks, opposite and same direction', () => {
  // A and B run 2 and 3 rounds an hour in opposite directions from 8:00: they cross 7 times before 9:30.
  const id = 'relative-speed-meeting-calculator';
  assert.equal(startsWith(id, { case: 'circle-opp', va: 2, vb: 3, dist: 1, window: 1.5 }, 'Meetings in'), 7);
  near(out(id, { case: 'circle-opp', va: 2, vb: 3, dist: 1, window: 1.5 }, 'First meeting after'), 0.2);
  near(out(id, { case: 'circle-opp', va: 2, vb: 3, dist: 1 }, 'Together again at the starting point after'), 1);
  const same = rowsOf(calc(id, { case: 'circle-same', units: 'ms', va: 6, vb: 4, dist: 400 }));
  near(same['First meeting after'], 200);
  assert.equal(same['Laps run by A and B at the first meeting'], '3 and 2');
  near(same['Relative speed in other units'], 7.2);
  const opp = rowsOf(calc(id, { case: 'circle-opp', units: 'ms', va: 5, vb: 7, dist: 1200, window: 3600 }));
  near(opp['First meeting after'], 100);
  near(opp['Together again at the starting point after'], 1200);
  assert.equal(opp['Laps run by A and B at that point'], '5 and 7');
  assert.equal(opp['Meetings in 3600 s'], 36);
});

test('relative speed: impossible situations explain themselves', () => {
  const id = 'relative-speed-meeting-calculator';
  fails(id, { case: 'chase', va: 70, vb: 60 }, /faster than A/);
  fails(id, { case: 'toward', va: 60, vb: 60, dist: 100, delay: 2 }, /never meet/);
  fails(id, { case: 'circle-same', va: 5, vb: 5, dist: 100 }, /Equal speeds/);
  fails(id, { case: 'circle-opp', dist: 0 }, /track length/);
  fails(id, { case: 'toward', dist: 0 }, /greater than 0/);
  fails(id, { case: 'chase', dist: 0, delay: 0, va: 1, vb: 2 }, /lead distance or B a delay/);
  fails(id, { va: 0 }, /greater than 0/);
});

// ---- lib and tool: time and work ----

const workDone = (alone, phases) => {
  const rates = workRates(alone);
  return phases.reduce((s, p) => s.add(p.done.reduce((t, d, i) => t.add(d.mul(rates[i])), F(0))), F(0));
};

test('lib: every scheduling case completes exactly one job', () => {
  const teams = [[10, 15], [12, 16], [6, 8, 24], [20, 30, 60], [7, 9, 11]];
  for (const alone of teams) {
    for (const scenario of ['leaves', 'joins', 'leaves-before', 'alternate']) {
      for (const who of alone.keys()) {
        for (const d of [0, 1, 2.5, 4, 1000]) {
          let phases;
          try {
            phases = workPhases(scenario, alone, who, d);
          } catch (e) {
            assert.match(e.message, /cannot leave/);
            continue;
          }
          assert.equal(workDone(alone, phases).toString(), '1', `${scenario} ${alone} who=${who} d=${d}`);
        }
      }
    }
  }
});

test('time and work: A and B alone take 12 and 16 days, both work 4 days and then A goes away', () => {
  const v = rowsOf(calc('time-work-schedule-calculator', { a: 12, b: 16, who: '0', d: 4, wages: 0 }));
  near(v['Total days'], 4 + 20 / 3);
  assert.equal(v['As a mixed number'], '10 2/3 days');
  assert.match(v['Step 2'], /^B alone, 6 2\/3 days: 5\/12 of the work \(finished\)$/);
});

test('time and work: wages follow work done (A 6 days, B 8 days, C joins to finish in 3 days, Rs 600)', () => {
  const r = calc('time-work-schedule-calculator', { a: 6, b: 8, c: 24, who: '0', d: 1000, wages: 600 });
  near(out('time-work-schedule-calculator', { a: 6, b: 8, c: 24, who: '0', d: 1000, wages: 600 }, 'Total days'), 3);
  assert.deepEqual(r.out.table.rows.map((x) => x.at(-1)), [300, 225, 75]);
  assert.deepEqual(r.out.table.rows.map((x) => x[4]), ['1/2', '3/8', '1/8']);
});

test('time and work: alternate days (A and B in 12 and 15 days; 20 and 30 days)', () => {
  const id = 'time-work-schedule-calculator';
  near(out(id, { scenario: 'alternate', a: 12, b: 15, who: '0' }, 'Total days'), 13.25);
  assert.equal(out(id, { scenario: 'alternate', a: 12, b: 15, who: '0' }, 'As a mixed number'), '13 1/4 days');
  near(out(id, { scenario: 'alternate', a: 20, b: 30, who: '0' }, 'Total days'), 24);
  near(out(id, { scenario: 'alternate', a: 20, b: 30, who: '1' }, 'Total days'), 24);
  near(out(id, { scenario: 'alternate', a: 10, b: 15, c: 30, who: '2' }, 'Total days'), 15);
  const table = calc(id, { scenario: 'alternate', a: 12, b: 15, who: '0', wages: 0 }).out.table;
  assert.deepEqual(table.rows.map((x) => x[3]), ['7', '6 1/4']); // days worked
  assert.equal(table.head.includes('Wage (₹)'), false);
});

test('time and work: A, B and C take 20, 30 and 60 days and A leaves 5 days before the end', () => {
  const id = 'time-work-schedule-calculator';
  near(out(id, { scenario: 'leaves-before', a: 20, b: 30, c: 60, who: '0', d: 5 }, 'Total days'), 12.5);
  assert.deepEqual(calc(id, { scenario: 'leaves-before', a: 20, b: 30, c: 60, who: '0', d: 5 }).out.table.rows.map((x) => x[3]), ['7 1/2', '12 1/2', '12 1/2']);
});

test('time and work: a late joiner, a default leaver and the cases where the work ends first', () => {
  const id = 'time-work-schedule-calculator';
  const def = calc(id);
  near(rowsOf(def)['Total days'], 12);
  assert.deepEqual(def.out.table.rows.map((x) => x.slice(3)), [['2', '1/5', 20, 600], ['12', '4/5', 80, 2400]]);
  near(out(id, { scenario: 'joins', a: 12, b: 18, who: '1', d: 3, wages: 0 }, 'Total days'), 8.4);
  near(out(id, { scenario: 'joins', a: 12, b: 18, who: '1', d: 100, wages: 0 }, 'Total days'), 12); // finished before B joins
  assert.equal(calc(id, { scenario: 'joins', a: 12, b: 18, who: '1', d: 100, wages: 100 }).out.table.rows[1].at(-1), 0);
});

test('time and work: invalid teams and impossible timings', () => {
  const id = 'time-work-schedule-calculator';
  fails(id, { who: '2', c: 0 }, /C is not in the team/);
  fails(id, { scenario: 'leaves-before', a: 10, b: 15, who: '0', d: 100 }, /cannot leave 100 days before/);
  fails(id, { a: 0 }, /greater than 0/);
});

// ---- lib and tool: marked price, discount and profit ----

test('lib: trade links fill in every value and reject contradictions', () => {
  const v = solveTrade({ CP: 500, MP: null, SP: undefined, M: 1.4, D: 0.75, P: null });
  near(v.MP, 700);
  near(v.SP, 525);
  near(v.P, 1.05);
  assert.throws(() => solveTrade({ CP: 100, M: 1.4, D: 0.75, P: 1.2 }), /contradict/);
  assert.equal(solveTrade({ M: 1.2 }).D, undefined);
});

test('marked price solver: textbook chains (R.S. Aggarwal style, Profit and Loss and Discount)', () => {
  const id = 'profit-discount-marked-price-solver';
  // Marked 40% above cost and 25% discount: profit 5%.
  const base = rowsOf(calc(id));
  near(base['Profit (+) or loss (−) %'], 5, 1e-9);
  near(base['Marked price'], 700);
  near(base['Discount amount'], 175);
  near(base['Selling price'], 525);
  near(base['Profit (+) or loss (−) amount'], 25);
  // Mark-up needed so that after a 25% discount the profit is 20%.
  near(out(id, { find: 'markup', cp: '', markup: '', disc: 25, profit: 20 }, 'Markup % needed (above cost)'), 60, 1e-9);
  // Discount that leaves 20% profit on goods marked 50% above cost.
  near(out(id, { find: 'disc', cp: '', markup: 50, disc: '', profit: 20 }, 'Discount % needed'), 20, 1e-9);
  // Marked price 1200, 15% discount, 12% profit: cost price.
  near(out(id, { find: 'cp', cp: '', mp: 1200, markup: '', disc: 15, profit: 12 }, 'Cost price'), 1020 / 1.12, 1e-9);
  near(out(id, { find: 'mp', cp: 500, markup: '', disc: 25, profit: 20 }, 'Marked price'), 800, 1e-9);
  // Cost 1500, marked 1800 (20% above), 10% discount.
  near(out(id, { find: 'profit', cp: 1500, mp: 1800, markup: '', disc: 10 }, 'Profit (+) or loss (−) %'), 8, 1e-9);
  // A 25% mark-up and 12% discount give 10%, shown per ₹100 when no price is given.
  const per100 = calc(id, { find: 'profit', cp: '', markup: 25, disc: 12 });
  near(rowsOf(per100)['Cost price'], 100);
  assert.match(per100.out.note, /₹100/);
});

test('marked price solver: false weights', () => {
  const id = 'profit-discount-marked-price-solver';
  near(out(id, { find: 'weight', profit: '', claimed: 1000, given: 960 }, 'Real gain (+) or loss (−)'), 25 / 6, 1e-9); // 4 1/6 %
  near(out(id, { find: 'weight', profit: '', claimed: 1000, given: 900 }, 'Real gain (+) or loss (−)'), 100 / 9, 1e-9); // 11 1/9 %
  near(out(id, { find: 'weight', profit: 10, claimed: 1000, given: 900 }, 'Real gain (+) or loss (−)'), 200 / 9, 1e-9);
  near(out(id, { find: 'weight', profit: -10, claimed: 100, given: 80 }, 'Real gain (+) or loss (−)'), 12.5, 1e-9);
  near(out(id, { find: 'weight', profit: -10, claimed: 100, given: 88 }, 'Real gain (+) or loss (−)'), 25 / 11, 1e-9); // 2 3/11 %
  near(out(id, { find: 'weight', profit: '', claimed: 1000, given: 1250 }, 'Real gain (+) or loss (−)'), -20, 1e-9);
});

test('marked price solver: not enough data, contradictions and impossible discounts', () => {
  const id = 'profit-discount-marked-price-solver';
  fails(id, { find: 'markup', cp: '', markup: '', disc: '', profit: 20 }, /Not enough information to find the markup/);
  fails(id, { find: 'cp', cp: '', mp: 1200, markup: 40, disc: 15, profit: 12 }, /contradict/);
  fails(id, { find: 'disc', cp: '', markup: 10, disc: '', profit: 20 }, /No discount can do this/);
  fails(id, { find: 'profit', disc: 100 }, /less than 100/);
  fails(id, { find: 'profit', markup: -100 }, /greater than -100/);
});

// ---- lib and tool: races ----

test('lib: races', () => {
  const t = raceMargin(true, 1000, 10, 190);
  assert.deepEqual([t.bRun, t.tB], [950, 200]);
  const d = raceMargin(false, 100, 10, null);
  assert.deepEqual([d.bRun, d.tB], [90, null]);
  assert.throws(() => raceMargin(true, 1000, 10, null), /finishing time/);
  assert.throws(() => raceMargin(false, 100, 100, null), /whole race length/);
  const s = raceWithStart(1000, 5, 5, 0);
  assert.equal(s.winner, 'Dead heat');
  assert.equal(raceWithStart(1000, 5, 4.5, 50).winner, 'A');
  assert.throws(() => raceWithStart(100, 5, 4, 100), /shorter than the race/);
});

test('races: B beats A in a kilometre race when A runs 22.5 m while B runs 25 m (R.S. Aggarwal, Races)', () => {
  const v = rowsOf(calc('races-head-start-calculator', { mode: 'start', va: 22.5, vb: 25, len: 1000, start: 0 }));
  assert.equal(v.Winner, 'B');
  near(v['Wins by (distance)'], 100, 1e-9);
  near(v['Wins by (time)'], 4.4444444444, 1e-9);
  assert.equal(v['Speed ratio A : B'], '9 : 10');
  near(v['Head start for a dead heat (B gives it)'], 100, 1e-9);
});

test('races: A runs 1 km in 3 min 10 s and B in 3 min 20 s, so A wins by 50 m or 10 s', () => {
  const id = 'races-head-start-calculator';
  const v = rowsOf(calc(id, { mode: 'time', len: 1000, tA: 190, gap: 10 }));
  assert.equal(v['Speed ratio A : B'], '20 : 19');
  near(v['B has run when A finishes'], 950);
  near(v['A beats B by (distance)'], 50);
  near(v['A beats B by (time)'], 10);
  near(v['Speed of B'], 5);
  near(out(id, { mode: 'time', len: 1000, tA: 294, gap: 6 }, 'A beats B by (distance)'), 20); // 4 min 54 s against 5 min
});

test('races: A beats B by 10 m in 100 m, and the default 40 m in 1 km', () => {
  const id = 'races-head-start-calculator';
  assert.equal(out(id, { mode: 'distance', len: 100, gap: 10, tA: '' }, 'Speed ratio A : B'), '10 : 9');
  const def = rowsOf(calc(id));
  assert.equal(def['Speed ratio A : B'], '25 : 24');
  near(def['A beats B by (time)'], 100 * (1000 / 960) - 100, 1e-9);
  near(def['Speed of B'], 9.6);
  const noTime = rowsOf(calc(id, { mode: 'distance', tA: '' }));
  assert.equal('Speed of A' in noTime, false);
  const head = rowsOf(calc(id, { mode: 'start' })); // 5 m/s against 4.5 m/s with a 50 m start
  assert.equal(head.Winner, 'A');
  near(head['Wins by (distance)'], 50);
  near(head['Head start for a dead heat (A gives it)'], 100);
  assert.equal(calc(id, { mode: 'start', va: 5, vb: 5, start: 0 }).out.rows.some((r) => r.label.startsWith('Wins by')), false);
});

test('races: missing time and impossible margins', () => {
  const id = 'races-head-start-calculator';
  fails(id, { mode: 'time', tA: '' }, /finishing time/);
  fails(id, { mode: 'distance', gap: 1000 }, /whole race length/);
  fails(id, { mode: 'start', start: 1000 }, /shorter than the race/);
});

// ---- lib and tool: ages ----

test('lib: age clues', () => {
  const two = solveAges('ratios', { a: 3, b: 4, t1: 0, c: 4, d: 5, t2: 6 });
  assert.deepEqual([two.A, two.B, two.times], [18, 24, [0, 6]]);
  assert.throws(() => solveAges('ratios', { a: 3, b: 4, t1: 5, c: 4, d: 5, t2: 5 }), /same moment/);
  assert.throws(() => solveAges('ratios', { a: 3, b: 4, t1: 0, c: 3, d: 4, t2: 6 }), /say the same thing/);
  assert.throws(() => solveAges('multiples', { m: 2, n: 2, t2: 5 }), /equal/);
  assert.throws(() => solveAges('multiples', { m: 3, n: 2, t2: -50 }), /impossible age/);
});

test('ages: Problems on Ages (R.S. Aggarwal style; Kamal and Kapil is the book’s own)', () => {
  const id = 'age-ratio-problem-solver';
  const at = (over) => [out(id, over, 'Present age of A'), out(id, over, 'Present age of B')];
  assert.deepEqual(at({}), [18, 24]);
  assert.deepEqual(at({ a: 7, b: 3, c: 2, d: 1, t2: 10 }), [70, 30]); // 7 : 3 now, 2 : 1 after 10 years
  assert.deepEqual(at({ a: 5, b: 3, c: 11, d: 7, t2: 6 }), [60, 36]);
  assert.deepEqual(at({ a: 6, b: 5, t1: -6, c: 11, d: 10, t2: 4 }), [18, 16]); // Kamal and Kapil
  assert.deepEqual(at({ kind: 'sum', a: 5, b: 1, t1: -6, total: 60 }), [46, 14]); // father 5 times son six years ago
  assert.deepEqual(at({ kind: 'multiples', m: 3, n: 2, t2: 12 }), [36, 12]);
  assert.deepEqual(at({ kind: 'multiples', m: 2, n: 3, t2: -10 }), [40, 20]); // twice as old now, three times ten years ago
  const table = calc(id, { a: 6, b: 5, t1: -6, c: 11, d: 10, t2: 4 }).out.table;
  assert.deepEqual(table.rows.map((r) => [r[0], r[3]]), [['6 years ago', '6 : 5'], ['Now', '9 : 8'], ['4 years later', '11 : 10']]);
  near(out(id, { a: 6, b: 5, t1: -6, c: 11, d: 10, t2: 4 }, 'Age difference'), 2);
});

test('ages: impossible and under-determined clues', () => {
  const id = 'age-ratio-problem-solver';
  fails(id, { a: 3, b: 4, c: 3, d: 4 }, /say the same thing/);
  fails(id, { a: 1, b: 5, c: 1, d: 10, t2: 5 }, /impossible age/);
  fails(id, { t1: 6, t2: 6 }, /same moment/);
  fails(id, { kind: 'multiples', m: 3, n: 3 }, /equal/);
  fails(id, { t2: 151 }, /at most 150/);
});

// ---- lib and tool: chain rule ----

test('lib: chain rule needs exactly one blank', () => {
  const c1 = { m: 15, d: 28, h: 8, w: 1, e: 1 };
  assert.deepEqual(chainRule(c1, { m: null, d: 20, h: 7, w: 1, e: 1 }), { key: 'm', value: 24 });
  assert.equal(chainRule(c1, { m: 24, d: 20, h: null, w: 1, e: 1 }).value, 8 * 15 * 28 / (24 * 20));
  assert.throws(() => chainRule(c1, { m: 24, d: 20, h: 7, w: 1, e: 1 }), /exactly one/);
  assert.throws(() => chainRule(c1, { m: null, d: null, h: 7, w: 1, e: 1 }), /exactly one/);
});

test('chain rule: men, days, hours and work (R.S. Aggarwal style, Chain Rule)', () => {
  const id = 'chain-rule-calculator';
  // 15 men working 8 hours a day reap a field in 28 days; men needed in 20 days of 7 hours.
  assert.equal(out(id, {}, 'Men or machines needed'), 24);
  // 36 men finish a job in 18 days: days for 27 men.
  near(out(id, { m1: 36, d1: 18, h1: 1, m2: 27, d2: '', h2: 1 }, 'Days needed'), 24);
  // 18 men dig 20 m in 6 days: days for 12 men to dig 30 m.
  near(out(id, { m1: 18, d1: 6, h1: 1, w1: 20, m2: 12, d2: '', h2: 1, w2: 30 }, 'Days needed'), 13.5);
  // The same men and hours do twice the work at twice the efficiency in the same time.
  near(out(id, { m1: 12, d1: 10, h1: 8, m2: 12, d2: 10, h2: 8, w2: '', e2: 2 }, 'Work that can be done'), 2);
  // 5 men are as good as 7 women: 7 women (efficiency 5) in 19 days equal 5 men (efficiency 7).
  near(out(id, { m1: 7, e1: 5, d1: 19, h1: 1, m2: 5, d2: '', h2: 1, e2: 7 }, 'Days needed'), 19);
  near(out(id, { m1: 12, d1: 10, h1: 8, m2: '' }, 'Men or machines needed'), 48 / 7, 1e-9);
  assert.equal(out(id, { m1: 12, d1: 10, h1: 8, m2: '' }, 'Whole men or machines needed'), 7);
  const table = calc(id).out.table;
  assert.deepEqual(table.rows.map((r) => r[3]), ['To find', 'Inverse', 'Inverse', 'Direct', 'Inverse']);
  near(out(id, { m2: 24, d2: 20, h2: 7, w2: '' }, 'Work that can be done'), 1); // blank work: the same job again
});

test('chain rule: all four case 2 boxes filled or two blank', () => {
  fails('chain-rule-calculator', { m2: 24 }, /exactly one/);
  fails('chain-rule-calculator', { m2: '', d2: '' }, /exactly one/);
  fails('chain-rule-calculator', { m1: 0 }, /greater than 0/);
});

// ---- lib and tool: repeated replacement ----

test('lib: replacement ratio and counts are exact', () => {
  assert.equal(replacementRatio(40, 4, 3), '729 : 271');
  assert.equal(replacementRatio(8, 4, 3), '1 : 7');
  assert.equal(replacementRatio(10, 10, 2), '0 : 1');
  assert.equal(replacementRatio(40, 4, 400), '');
  assert.equal(replacementsNeeded(100, 10, 0.5), 7);
  assert.equal(replacementsNeeded(8, 4, 0.125), 3); // exactly 12.5 % after 3 replacements
  assert.equal(replacementsNeeded(8, 4, 0.126), 3);
  assert.equal(replacementsNeeded(10, 10, 0.01), 1);
  assert.throws(() => replacementsNeeded(1e12, 1e-12, 0.5), /too many replacements/);
});

test('mixture replacement: 40 litres of milk, 4 litres replaced by water, three times (R.S. Aggarwal, Alligation)', () => {
  const id = 'mixture-replacement-calculator';
  const v = rowsOf(calc(id));
  near(v['Pure liquid left'], 29.16);
  near(v['Other liquid in the vessel'], 10.84);
  near(v['Pure fraction'], 72.9);
  assert.equal(v['Ratio pure : other'], '729 : 271');
  const table = calc(id).out.table;
  assert.equal(table.rows.length, 4);
  near(table.rows[1][1], 36);
  const needed = rowsOf(calc(id, { mode: 'needed', q: 100, x: 10, target: 50 }));
  assert.equal(needed['Replacements needed'], 7);
  near(needed['Pure fraction'], 47.82969, 1e-9);
  assert.equal(out(id, { mode: 'needed', q: 8, x: 4, target: 12.5 }, 'Replacements needed'), 3);
  assert.equal(out(id, { mode: 'needed', q: 10, x: 10, target: 1 }, 'Replacements needed'), 1);
  assert.equal(calc(id, { mode: 'needed', q: 1e6, x: 1, target: 50 }).out.table, undefined); // too many rows to list
  near(out(id, { n: 1000, q: 40, x: 39 }, 'Pure liquid left'), 0);
});

test('mixture replacement: more than the vessel holds', () => {
  fails('mixture-replacement-calculator', { x: 50 }, /more than the vessel/);
  fails('mixture-replacement-calculator', { mode: 'needed', target: 100 }, /less than 100/);
  fails('mixture-replacement-calculator', { n: 0 }, /at least 1/);
});

// ---- lib and tool: HCF and LCM word problems ----

test('lib: HCF, LCM and divisor problems match brute force', () => {
  assert.equal(hcf([48, 72, 120]), 24n);
  assert.equal(lcm([6, 8, 12]), 24n);
  assert.equal(lcm([2, 4, 6, 8, 10, 12]), 120n); // bells: 1800 s hold 15 further joint strokes
  for (const [nums, rems] of [[[1657, 2037], [6, 5]], [[100, 140, 230], [4, 6, 8]], [[60, 90], [0, 0]], [[7, 20], [7, 2]]]) {
    const g = greatestDivisor(nums, rems);
    let best = 0;
    for (let d = 1; d <= 3000; d++) if (nums.every((n, i) => n % d === rems[i] && rems[i] < d)) best = d;
    assert.equal(g.ok ? Number(g.g) : 0, best, `${nums} ${rems}`);
  }
  assert.equal(greatestDivisor([43, 91, 183], null).g, 4n);
  assert.equal(greatestDivisor([43, 91, 183], null).remainder, 3n);
  for (const [nums, rems] of [[[35, 45, 55], [18, 28, 38]], [[6, 9, 12], [4, 4, 4]], [[3, 5, 7], [2, 3, 2]], [[8, 4], [7, 3]], [[12, 5], [7, 2]], [[4, 6], [1, 2]]]) {
    const r = leastNumber(nums, rems);
    let n = Math.min(...nums);
    while (n < 20000 && !nums.every((a, i) => n % a === rems[i])) n++;
    assert.equal(r.ok ? Number(r.n) : 20000, n, `${nums} ${rems}`);
  }
  assert.deepEqual(leastNumber([4, 6], [1, 2]).conflict, [0, 1, 2n]);
  assert.throws(() => leastNumber([5, 7], [5, 1]), /smaller than its divisor/);
  assert.throws(() => greatestDivisor([5, 7], [6, 1]), /cannot be larger/);
  assert.equal(greatestDivisor([20, 30], [8, 9]).ok, false);
  assert.equal(greatestDivisor([10, 10], null).ok, false);
});

test('HCF/LCM word problems (R.S. Aggarwal, H.C.F. and L.C.M.)', () => {
  const id = 'hcf-lcm-word-problem-solver';
  assert.equal(out(id, {}, 'Greatest number'), 127); // divides 1657 and 2037 leaving 6 and 5
  assert.equal(out(id, { nums: '43, 91, 183', rems: '' }, 'Greatest number'), 4); // same remainder in each case
  assert.equal(out(id, { nums: '43, 91, 183', rems: '' }, 'Common remainder'), 3);
  assert.equal(out(id, { problem: 'least', nums: '35, 45, 55', rems: '18, 28, 38' }, 'Least number'), 3448);
  assert.match(out(id, { problem: 'least', nums: '35, 45, 55', rems: '18, 28, 38' }, 'Method'), /LCM − 17/);
  assert.equal(out(id, { problem: 'least', nums: '6, 9, 12, 15, 18', rems: '4' }, 'Least number'), 184);
  assert.match(out(id, { problem: 'least', nums: '6, 9, 12, 15, 18', rems: '4' }, 'Method'), /LCM \+ 4/);
  assert.equal(out(id, { problem: 'least', nums: '6, 9, 12, 15, 18', rems: '' }, 'Least number'), 180);
  assert.equal(out(id, { problem: 'events', nums: '2, 4, 6, 8, 10, 12' }, 'Next together after'), 120);
  // Courtyard 18 m 72 cm by 13 m 20 cm: square stones of side 24 cm, 4290 of them.
  const tile = rowsOf(calc(id, { problem: 'tile' }));
  assert.deepEqual([tile['Largest square tile (side)'], tile['Tiles along the length'], tile['Tiles along the breadth'], tile['Least number of tiles']], [24, 78, 55, 4290]);
  assert.equal(out(id, { problem: 'greatest', nums: '48, 72, 120', rems: '0' }, 'Greatest number'), 24);
  const table = calc(id).out.table;
  assert.deepEqual(table.rows[0], ['1657', '6', '1651', '13 × 127', '13 remainder 6']);
});

test('HCF/LCM word problems: no such number, and bad input', () => {
  const id = 'hcf-lcm-word-problem-solver';
  assert.equal(out(id, { problem: 'greatest', nums: '20, 30', rems: '8, 9' }, 'Answer'), 'No such number');
  assert.match(out(id, { problem: 'greatest', nums: '20, 30', rems: '8, 9' }, 'Why'), /not larger than the biggest remainder/);
  assert.match(out(id, { problem: 'least', nums: '4, 6', rems: '1, 2' }, 'Why'), /share the factor 2/);
  assert.equal(out(id, { problem: 'greatest', nums: '6, 20', rems: '6, 2' }, 'Greatest number'), 18);
  fails(id, { nums: '1657' }, /enter 2 to 6 whole numbers/);
  fails(id, { nums: '1, 2, 3, 4, 5, 6, 7' }, /enter 2 to 6/);
  fails(id, { nums: '12, x' }, /not a whole number/);
  fails(id, { nums: '12, 0' }, /between 1 and/);
  fails(id, { rems: '1, 2, 3' }, /one for all the numbers, or exactly 2/);
  fails(id, { problem: 'least', nums: '5, 7', rems: '5, 1' }, /smaller than its divisor/);
  fails(id, { floorL: 0, problem: 'tile' }, /at least 1/);
  assert.deepEqual(parseWhole('1,2 3;4', { label: 'x', min: 1, max: 6 }), [1, 2, 3, 4]);
});

// ---- lib and tool: unit digits ----

test('lib: power digits agree with BigInt arithmetic', () => {
  for (let base = 0n; base < 120n; base += 7n) {
    for (const exp of [1n, 2n, 3n, 4n, 5n, 17n, 100n, 123n]) {
      const p = base ** exp;
      const d = powerDigits(base, exp);
      assert.equal(BigInt(d.unit), p % 10n, `${base}^${exp}`);
      assert.equal(d.last2, p % 100n, `${base}^${exp}`);
    }
  }
  assert.deepEqual(powerDigits(7n, 123n).cycle, [7, 9, 3, 1]);
  assert.deepEqual(powerDigits(4n, 7n).cycle, [4, 6]);
  assert.equal(powerDigits(2n, 100n).last2, 76n);
  assert.equal(powerDigits(3n, 100n).last2, 1n);
  assert.equal(powerDigits(9n, 0n).unit, 1);
  assert.throws(() => powerDigits(0n, 0n), /undefined/);
  assert.deepEqual(parsePowers('7^123, 13 ** 45 * 8').map((t) => t.text), ['7^123', '13^45', '8']);
  assert.throws(() => parsePowers('7^123, abc'), /not a power/);
  assert.throws(() => parsePowers('2^1000000000000000001'), /at most 10\^18/);
  assert.throws(() => parsePowers('1,2,3,4,5,6,7'), /1 to 6 terms/);
});

test('unit digits (R.S. Aggarwal style, Unit Digit)', () => {
  const id = 'unit-digit-cyclicity-calculator';
  const digit = (terms, combine = 'product') => out(id, { terms, combine }, 'Unit digit');
  assert.equal(digit('4137^754'), 9);
  assert.equal(digit('2467^153, 341^72'), 7);
  assert.equal(digit('6374^1793, 625^317, 341^491'), 0);
  assert.equal(digit('795, 358, 1297, 2354'), 0);
  assert.equal(digit('7^123, 13^45, 8^22'), 6);
  assert.equal(digit('7^123, 13^45, 8^22', 'sum'), 0);
  assert.equal(digit('3^58, 4^73', 'sum'), 3);
  assert.equal(digit('999999999999999999999999999999^1000000000000000000'), 1);
  assert.equal(out(id, { terms: '7^123, 13^45, 8^22', combine: 'sum' }, 'Last two digits'), '00');
  assert.equal(out(id, { terms: '7^123' }, 'Last two digits'), '43');
  assert.equal(out(id, { terms: '2^100' }, 'Last two digits'), '76');
  assert.equal(out(id, { terms: '5^0, 0^5', combine: 'sum' }, 'Unit digit'), 1);
  const table = calc(id).out.table;
  assert.deepEqual(table.rows[0], ['7^123', '7', '7, 9, 3, 1', '4', '3', '3', '43']);
  assert.equal(out(id, { terms: '2 ** 10 * 3 ^ 5' }, 'Expression'), '2^10 × 3^5');
  fails(id, { terms: '0^0' }, /undefined/);
  fails(id, { terms: '7^x' }, /not a power/);
  fails(id, { terms: '' }, /required/);
});

// ---- lib and tool: congruences ----

test('lib: extended Euclid, merging and linear congruences match brute force', () => {
  for (const [a, b] of [[240n, 46n], [-35n, 15n], [0n, 7n], [9n, 0n], [17n, 31n]]) {
    const r = egcd(a, b);
    assert.equal(a * r.x + b * r.y, r.g);
    assert.ok(r.g >= 0n);
  }
  for (let a = -4; a <= 10; a++) {
    for (let b = 0; b <= 8; b++) {
      for (let m = 1; m <= 12; m++) {
        const r = linearCongruence(BigInt(a), BigInt(b), BigInt(m));
        const brute = [...Array(m).keys()].filter((x) => (((a * x - b) % m) + m) % m === 0);
        assert.equal(r.solvable, brute.length > 0, `${a}x = ${b} mod ${m}`);
        if (r.solvable) {
          assert.equal(Number(r.g), brute.length);
          assert.deepEqual(brute, brute.map((_, k) => Number(r.x0) + k * Number(r.step)));
        }
      }
    }
  }
  assert.deepEqual(mergeCongruence(2n, 3n, 3n, 5n), { r: 8n, m: 15n });
  assert.equal(mergeCongruence(1n, 4n, 2n, 6n), null);
  assert.deepEqual(firstConflict([[1n, 4n], [0n, 5n], [2n, 6n]]), [0, 2, 2n]);
  assert.equal(firstConflict([[2n, 3n], [3n, 5n]]), null);
});

test('lib: the Chinese remainder theorem for coprime and non-coprime moduli', () => {
  const solved = crt([[2n, 3n], [3n, 5n], [2n, 7n]]);
  assert.deepEqual([solved.ok, solved.r, solved.m], [true, 23n, 105n]);
  assert.deepEqual(solved.steps, [{ r: 2n, m: 3n }, { r: 8n, m: 15n }, { r: 23n, m: 105n }]);
  assert.deepEqual(crt([[3n, 4n], [5n, 6n]]), { ok: true, r: 11n, m: 12n, steps: [{ r: 3n, m: 4n }, { r: 11n, m: 12n }] });
  assert.equal(crt([[1n, 4n], [2n, 6n]]).ok, false);
  for (let x = 0n; x < 60n; x += 7n) {
    const moduli = [4n, 6n, 10n];
    const r = crt(moduli.map((m) => [x % m, m]));
    assert.ok(r.ok);
    assert.equal(r.m, 60n);
    assert.equal(r.r, x % 60n);
  }
});

test('lib: Diophantine solutions satisfy the equation and the count of non-negative solutions is exact', () => {
  for (const [a, b, c] of [[3n, 4n, 14n], [6n, 15n, 51n], [-7n, 5n, 3n], [0n, 5n, 15n], [8n, 0n, 24n], [12n, 18n, 7n]]) {
    const r = diophantine(a, b, c);
    assert.equal(r.solvable, c % egcd(a, b).g === 0n, `${a}x + ${b}y = ${c}`);
    if (!r.solvable) continue;
    for (const t of [-3n, 0n, 5n]) assert.equal(a * (r.x0 + r.dx * t) + b * (r.y0 + r.dy * t), c);
  }
  for (const [a, b, c] of [[3, 4, 100], [3, 4, 14], [5, 7, 0], [6, 9, 102], [2, 3, 7]]) {
    let count = 0;
    for (let x = 0; x * a <= c; x++) if ((c - a * x) % b === 0) count++;
    assert.equal(Number(diophantine(BigInt(a), BigInt(b), BigInt(c)).nonneg), count, `${a}x + ${b}y = ${c}`);
  }
  assert.equal(diophantine(6n, 9n, 100n).solvable, false);
  assert.equal(diophantine(3n, 4n, 14n).nonneg, 1n);
  assert.equal(diophantine(-3n, 4n, 14n).nonneg, null);
});

test('congruence tool: Chinese remainder theorem (Niven and Zuckerman; Sun Zi)', () => {
  const id = 'linear-congruence-crt';
  const v = rowsOf(calc(id));
  assert.equal(v.Solution, 'x ≡ 23 (mod 105)');
  assert.equal(v['Smallest non-negative x'], 23);
  assert.equal(v['Combined modulus (lcm)'], 105);
  assert.equal(v['Moduli pairwise coprime?'], 'Yes');
  assert.equal(v['General solution'], 'x = 23 + 105k, for any integer k');
  assert.equal(calc(id).out.table.rows.length, 3);
  assert.equal(out(id, { system: 'x ≡ 2 (mod 3)\nx ≡ 3 (mod 5)\nx ≡ 2 (mod 7)' }, 'Solution'), 'x ≡ 23 (mod 105)');
  assert.equal(out(id, { system: '1 2\n2 3\n3 5' }, 'Smallest non-negative x'), 23);
  assert.equal(out(id, { system: '3 4\n5 6' }, 'Solution'), 'x ≡ 11 (mod 12)');
  assert.match(out(id, { system: '3 4\n5 6' }, 'Moduli pairwise coprime?'), /generalised/);
  assert.equal(out(id, { system: '-1 5\n2 7' }, 'Solution'), 'x ≡ 9 (mod 35)');
  assert.match(out(id, { system: '1 4\n2 6' }, 'Why'), /share the factor 2/);
  assert.equal(out(id, { system: '1 4\n2 6' }, 'Answer'), 'No solution');
  assert.equal(out(id, { system: '5 1' }, 'Solution'), 'x ≡ 0 (mod 1)');
});

test('congruence tool: ax ≡ b (mod m) (Burton, Elementary Number Theory)', () => {
  const id = 'linear-congruence-crt';
  assert.equal(out(id, { mode: 'linear', a: 3, b: 4, m: 7 }, 'Solution'), 'x ≡ 6 (mod 7)');
  const six = rowsOf(calc(id, { mode: 'linear', a: 6, b: 9, m: 15 }));
  assert.equal(six.Solution, 'x ≡ 4 (mod 5)');
  assert.equal(six['Solutions modulo m'], 3);
  assert.equal(six['They are'], '4, 9, 14');
  assert.equal(out(id, { mode: 'linear', a: 12, b: 15, m: 9 }, 'They are'), '2, 5, 8');
  assert.equal(out(id, { mode: 'linear', a: 5, b: 1, m: 12 }, 'Solution'), 'x ≡ 5 (mod 12)'); // the inverse of 5 mod 12
  assert.equal(out(id, { mode: 'linear', a: -3, b: 4, m: 7 }, 'Solution'), 'x ≡ 1 (mod 7)');
  assert.equal(out(id, { mode: 'linear', a: 0, b: 0, m: 5 }, 'Solutions modulo m'), 5);
  assert.match(out(id, { mode: 'linear', a: 6, b: 7, m: 9 }, 'Why'), /gcd\(6, 9\) = 3 does not divide 7/);
  assert.equal(calc(id, { mode: 'linear', a: 6, b: 7, m: 9 }).out.table.head[0], 'Step');
  assert.equal(out(id, { mode: 'linear', a: 1e15, b: 999999999999999, m: 999999999999989 }, 'Solutions modulo m'), 1);
  fails(id, { mode: 'linear', m: 0 }, /at least 1/);
});

test('congruence tool: ax + by = c', () => {
  const id = 'linear-congruence-crt';
  const v = rowsOf(calc(id, { mode: 'diophantine' }));
  assert.equal(v['Particular solution'], 'x = 2, y = 2');
  assert.equal(v['General solution'], 'x = 2 + 4t, y = 2 − 3t (t any integer)');
  assert.equal(v['Solutions with x ≥ 0 and y ≥ 0'], 1);
  const table = calc(id, { mode: 'diophantine', tmax: 2 }).out.table;
  assert.deepEqual(table.rows.map((r) => r.join(' ')), ['-2 -6 8', '-1 -2 5', '0 2 2', '1 6 -1', '2 10 -4']);
  assert.equal(out(id, { mode: 'diophantine', a: 3, b: 4, c: 100 }, 'Solutions with x ≥ 0 and y ≥ 0'), 9);
  assert.equal(out(id, { mode: 'diophantine', a: 6, b: 15, c: 51 }, 'General solution'), 'x = 1 + 5t, y = 3 − 2t (t any integer)');
  assert.equal(out(id, { mode: 'diophantine', a: 0, b: 5, c: 15 }, 'General solution'), 'x = t, y = 3 (t any integer)');
  assert.equal(out(id, { mode: 'diophantine', a: -7, b: 5, c: 3 }, 'General solution'), 'x = 1 + 5t, y = 2 + 7t (t any integer)');
  assert.equal(out(id, { mode: 'diophantine', a: 12, b: 18, c: 7 }, 'Answer'), 'No integer solutions');
  assert.equal(calc(id, { mode: 'diophantine', tmax: 0 }).out.table.rows.length, 1);
  fails(id, { mode: 'diophantine', a: 0, b: 0, c: 0 }, /both be zero/);
});

test('congruence tool: malformed systems', () => {
  const id = 'linear-congruence-crt';
  fails(id, { system: '2' }, /write the remainder and the modulus/);
  fails(id, { system: '2 3 4' }, /write the remainder and the modulus/);
  fails(id, { system: '2 0' }, /at least 1/);
  fails(id, { system: Array(11).fill('1 2').join('\n') }, /1 to 10 congruences/);
  fails(id, { system: '' }, /required/);
});

// ---- lib and tool: number series ----

const nextOf = (text, count = 3) => rowsOf(calc('number-series-solver', { series: text, count }))['Next terms'];

test('lib: series parsing', () => {
  const nums = parseSeries('2, 1/2  -3.5;4');
  assert.deepEqual(nums.terms.map(showFrac), ['2', '0.5', '-3.5', '4']);
  assert.equal(nums.letters, false);
  const letters = parseSeries('ACF');
  assert.deepEqual(letters.terms.map((t) => t.toString()), ['1', '3', '6']);
  assert.equal(letters.letters, true);
  assert.deepEqual(parseSeries('X, Z, B, D').terms.map((t) => Number(t.n)), [24, 26, 28, 30]);
  assert.equal(showFrac(new Frac(1, 3)), '1/3');
  assert.throws(() => parseSeries('A, 1, 3'), /not both/);
  assert.throws(() => parseSeries('1, 2'), /3 to 20 terms/);
  assert.throws(() => parseSeries(Array(21).fill('1').join(',')), /3 to 20 terms/);
  assert.throws(() => parseSeries('1, 2, x3'), /not both|not a number/);
});

test('number series: textbook rules and next terms (R.S. Aggarwal style, Series)', () => {
  const id = 'number-series-solver';
  const v = rowsOf(calc(id));
  assert.equal(v['Rule found'], 'n² + n');
  assert.equal(v['Next terms'], '42, 56, 72');
  assert.match(v['Pattern family'], /degree 2.*= 2/);
  assert.equal(nextOf('1, 4, 9, 16, 25'), '36, 49, 64');
  assert.equal(out(id, { series: '1, 4, 9, 16, 25' }, 'Rule found'), 'n²');
  assert.equal(out(id, { series: '3, 8, 15, 24, 35' }, 'Rule found'), '(n + 1)² − 1');
  assert.equal(out(id, { series: '1, 8, 27, 64, 125' }, 'Rule found'), 'n³');
  assert.equal(out(id, { series: '2, 12, 36, 80, 150' }, 'Rule found'), 'n³ + n²');
  assert.equal(out(id, { series: '1, 3, 6, 10, 15' }, 'Rule found'), '(n² + n)/2');
  assert.equal(out(id, { series: '5, 11, 17, 23' }, 'Rule found'), '+6 each time');
  assert.equal(nextOf('2, 4, 8, 16'), '32, 64, 128');
  assert.equal(out(id, { series: '100, 50, 25, 12.5' }, 'Rule found'), '÷2 each time');
  assert.equal(out(id, { series: '1, -2, 4, -8' }, 'Rule found'), '×(−2) each time');
  assert.equal(out(id, { series: '3, 7, 15, 31, 63' }, 'Rule found'), '×2 + 1');
  assert.equal(nextOf('3, 7, 15, 31, 63'), '127, 255, 511');
  assert.equal(out(id, { series: '2, 3, 5, 9, 17' }, 'Rule found'), '×2 − 1');
  assert.equal(nextOf('1, 2, 6, 24, 120'), '720, 5040, 40320'); // multipliers 2, 3, 4, 5
  assert.match(out(id, { series: '1, 2, 6, 24, 120' }, 'Rule found'), /^×2, ×3, ×4/);
  assert.equal(nextOf('1, 1, 2, 3, 5, 8'), '13, 21, 34');
  assert.equal(nextOf('2, 3, 5, 7, 11, 13'), '17, 19, 23');
  assert.equal(nextOf('3, 6, 7, 14, 15, 30'), '31, 62, 63');
  assert.equal(out(id, { series: '3, 6, 7, 14, 15, 30' }, 'Rule found'), 'alternately ×2 and +1');
  assert.equal(nextOf('1, 2, 4, 7, 11, 16'), '22, 29, 37');
  assert.equal(out(id, { series: '1, 2, 4, 7, 11, 16' }, 'Rule found'), '(n² − n + 2)/2');
  assert.equal(nextOf('1/2, 1, 3/2, 2', 2), '2.5, 3');
  assert.equal(nextOf('10, 20, 15, 25, 20, 30'), '25, 35, 30'); // two interleaved series
  assert.equal(out(id, { series: '7, 3, 9, 1, 4' }, 'Rule found'), 'No simple rule found');
});

test('number series: letters count A = 1 … Z = 26 and wrap round', () => {
  const id = 'number-series-solver';
  assert.equal(nextOf('A, C, F, J, O'), 'U, B, J'); // steps +2, +3, +4, +5, +6, …
  assert.equal(out(id, { series: 'A, C, F, J, O' }, 'Rule found'), 'steps +2, +3, +4, … (the step changes by +1 each time)');
  assert.equal(nextOf('X, Z, B, D'), 'F, H, J');
  assert.equal(nextOf('Z, X, V, T', 2), 'R, P');
  assert.equal(nextOf('A, Z, B, Y, C, X'), 'D, W, E');
  assert.equal(nextOf('ABC', 1), 'D');
  assert.equal(nextOf('b, c, e, g, k', 1), 'M'); // consecutive primes 2, 3, 5, 7, 11, 13
  const table = calc(id, { series: 'A, C, F, J, O', count: 1 }).out.table;
  assert.deepEqual(table.head.slice(0, 3), ['No.', 'Letter', 'Position']);
  assert.deepEqual(table.rows.map((r) => r[1]), ['A', 'C', 'F', 'J', 'O', 'U']);
  assert.deepEqual(table.rows.map((r) => r[2]), ['1', '3', '6', '10', '15', '21']);
});

test('number series: differences table and ambiguity warning', () => {
  const id = 'number-series-solver';
  const table = calc(id, { count: 2 }).out.table;
  assert.deepEqual(table.head, ['No.', 'Term', '1st difference', '2nd difference', '3rd difference', 'Ratio']);
  assert.deepEqual(table.rows.map((r) => r[0]), ['1', '2', '3', '4', '5', '6 (next)', '7 (next)']);
  assert.deepEqual(table.rows[0], ['1', '2', '4', '2', '0', '3']);
  assert.deepEqual(table.rows.at(-1), ['7 (next)', '56', '', '', '', '']);
  const ambiguous = calc(id, { series: '3, 5, 7' });
  assert.equal(rowsOf(ambiguous)['Rule found'], '+2 each time');
  assert.match(rowsOf(ambiguous)['Other rules that also fit'], /the next prime each time → next 11/);
  assert.match(ambiguous.out.note, /different next terms/);
  assert.equal(calc(id, { series: '1, 4, 9, 16, 25' }).out.note, undefined);
});

test('number series: finding the wrong term', () => {
  const id = 'number-series-solver';
  const wrong = (series) => rowsOf(calc(id, { series, mode: 'wrong' }));
  const w = wrong('3, 8, 15, 24, 35, 50, 63');
  assert.deepEqual([w['Wrong term'], w.Position, w['It should be']], ['50', 6, '48']);
  assert.equal(w['Rule of the corrected series'], '(n + 1)² − 1');
  const affine = wrong('3, 7, 15, 39, 63, 127, 255');
  assert.deepEqual([affine['Wrong term'], affine['It should be'], affine['Rule of the corrected series']], ['39', '31', '×2 + 1']);
  assert.deepEqual([wrong('1, 2, 4, 8, 17, 32')['Wrong term'], wrong('1, 2, 4, 8, 17, 32')['It should be']], ['17', '16']);
  assert.deepEqual([wrong('5, 12, 17, 23, 29, 35').Position, wrong('5, 12, 17, 23, 29, 35')['It should be']], [2, '11']);
  assert.deepEqual([wrong('6, 5, 10, 17, 26, 37, 50, 65').Position, wrong('6, 5, 10, 17, 26, 37, 50, 65')['It should be']], [1, '2']);
  assert.deepEqual([wrong('2, 5, 10, 17, 26, 37, 50, 66').Position, wrong('2, 5, 10, 17, 26, 37, 50, 66')['It should be']], [8, '65']);
  assert.equal(wrong('1, 1, 2, 3, 5, 9, 13')['It should be'], '8');
  assert.equal(wrong('8, 27, 64, 100, 216, 343')['It should be'], '125');
  assert.equal(wrong('2, 3, 5, 7, 11, 15, 17, 19')['It should be'], '13');
  assert.equal(wrong('A, C, E, H, I, K')['It should be'], 'G');
  assert.equal(wrong('2, 4, 6, 8, 10')['Wrong term'], 'None: every term fits');
  assert.equal(wrong('7, 3, 9, 1, 4, 8')['Wrong term'], 'No single wrong term found');
  assert.equal(wrong('1, 2, 4, 8, 17, 32, 64, 129')['Wrong term'], 'No single wrong term found'); // two wrong terms
  const table = calc(id, { series: '3, 8, 15, 24, 35, 50, 63', mode: 'wrong' }).out.table;
  assert.equal(table.rows[5][1], '50 → 48');
  fails(id, { series: '1, 2, 3, 4', mode: 'wrong' }, /at least 5 terms/);
});

// Generators of the series each rule family describes (index 0 is the first term).
const FAMILIES = {
  ap: (i) => 7 - 3 * i,
  gp: (i) => 5 * 3 ** i,
  quadratic: (i) => 2 * (i + 1) ** 2 - 3 * (i + 1) + 4,
  cubic: (i) => (i + 1) ** 3 - 2 * (i + 1) ** 2 + 5,
  squares: (i) => (i + 4) ** 2 - 7,
  cubes: (i) => (i + 2) ** 3 + 3,
  affine: (i) => (1 + 3 ** (i + 1)) / 2, // ×3 − 1 from 2
  alternating: (i) => { let x = 4; for (let k = 0; k < i; k++) x = k % 2 ? x + 2 : x * 2; return x; },
  fibonacci: (i) => { let [a, b] = [3, 4]; for (let k = 0; k < i; k++) [a, b] = [b, a + b]; return a; },
  multipliers: (i) => { let x = 2; for (let k = 0; k < i; k++) x *= k + 3; return x; },
  interleaved: (i) => (i % 2 ? 100 - 5 * (i - 1) : 3 * i + 1),
};
const terms = (f, n) => frac(...Array.from({ length: n }, (_, i) => f(i)));

test('lib: every rule family continues its own series (generated cases)', () => {
  for (const [name, f] of Object.entries(FAMILIES)) {
    for (const len of [7, 8]) {
      const given = terms(f, len);
      const [rule] = findRules(given);
      assert.ok(rule, `${name}/${len}: no rule`);
      const history = [...given];
      for (let k = 0; k < 2; k++) history.push(rule.step(history));
      assert.deepEqual(history.slice(len).map(String), [f(len), f(len + 1)].map(String), `${name}/${len}: ${rule.text}`);
    }
  }
});

test('lib: a changed term is found and put right for every family', () => {
  for (const name of ['ap', 'gp', 'quadratic', 'squares', 'cubes', 'affine', 'alternating', 'fibonacci', 'multipliers']) {
    for (const pos of [1, 3, 7]) {
      const bad = terms(FAMILIES[name], 8);
      const right = bad[pos];
      bad[pos] = right.add(F(3));
      const hit = findWrongTerm(bad).find((h) => h.index === pos);
      assert.ok(hit, `${name} @${pos}`);
      assert.equal(hit.right.toString(), right.toString(), `${name} @${pos}`);
    }
  }
});

// ---- robustness ----

const BAD_NUMBERS = ['0', '1', '-1', '0.5', '2', '7', '100', '1e6', '-1e6', '1e9', '1e-9', '1e15', '', 'abc', '99.99', '-99.9'];
const BAD_TEXT = ['', ' ', 'abc', '0', '-1', '1, 2, 3', '😀', 'x'.repeat(300), '2 3\n4 6', '7^123', '1, 2, 4, 8, 16', 'A, C, F', '12, 18, 24', '0^0', '1,,2', '5 7\n3 4', '1/0, 2, 3'];

function sane(id, out, ctx) {
  for (const r of out.rows) {
    assert.ok(typeof r.label === 'string' && ['number', 'string'].includes(typeof r.value), `${id}: bad row ${JSON.stringify(r)} (${ctx})`);
    assert.ok(typeof r.value !== 'number' || Number.isFinite(r.value), `${id}: ${r.label} not finite (${ctx})`);
    assert.ok(typeof r.value !== 'string' || !/\b(NaN|undefined|null)\b|\[object|Infinity/.test(r.value), `${id}: ${r.label} = ${r.value} (${ctx})`);
  }
  for (const row of out.table?.rows ?? []) {
    assert.equal(row.length, out.table.head.length, `${id}: table width (${ctx})`);
    for (const c of row) assert.ok(typeof c === 'string' ? !/\b(NaN|undefined|null)\b|Infinity/.test(c) : Number.isFinite(c), `${id}: table cell ${c} (${ctx})`);
  }
}

test('robustness: every mode of every tool survives hostile values one input at a time', () => {
  for (const id of IDS) {
    const tool = byId[id];
    const modes = tool.inputs.filter((i) => i.type === 'select').reduce((all, s) => all.flatMap((c) => options(s).map((o) => ({ ...c, [s.id]: o.value }))), [{}]);
    for (const mode of modes) {
      for (const input of tool.inputs.filter((i) => i.type !== 'select')) {
        const values = input.type === 'number' || input.type === 'int'
          ? [...BAD_NUMBERS, ...['min', 'max', 'gt', 'lt'].filter((k) => input[k] != null).flatMap((k) => [input[k], input[k] + 1, input[k] - 1].map(String))]
          : input.type === 'time' ? ['', '12:30', '24:00'] : BAD_TEXT;
        for (const v of values) {
          const ctx = `${JSON.stringify(mode)} ${input.id}=${v.slice(0, 20)}`;
          const t0 = performance.now();
          const r = run(tool, { ...defaults(tool), ...mode, [input.id]: v });
          assert.ok(performance.now() - t0 < 500, `${id} too slow (${ctx})`);
          if (r.ok) sane(id, r.out, ctx);
          else assert.equal(typeof r.error, 'string');
        }
      }
    }
  }
});

test('robustness: random combinations of hostile values never throw or print NaN', () => {
  let seed = 20240607;
  const rnd = (n) => { seed = (seed * 1664525 + 1013904223) % 4294967296; return Math.floor((seed / 4294967296) * n); };
  for (const id of IDS) {
    const tool = byId[id];
    for (let n = 0; n < 400; n++) {
      const raw = { ...defaults(tool) };
      for (const input of tool.inputs) {
        if (rnd(3) > 0) continue;
        const pool = input.type === 'select' ? options(input).map((o) => o.value) : input.type === 'time' ? ['', '07:00'] : input.type === 'number' || input.type === 'int' ? BAD_NUMBERS : BAD_TEXT;
        raw[input.id] = pool[rnd(pool.length)];
      }
      const r = run(tool, raw);
      if (r.ok) sane(id, r.out, JSON.stringify(raw).slice(0, 160));
    }
  }
});
