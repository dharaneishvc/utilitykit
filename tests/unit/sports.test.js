import { test } from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/sports.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { UserError } from '../../site/src/core/kit.js';
import { parseOvers, oversText, runRate, runsAtRate, verdict, batting, runsForAverage, bowling } from '../../site/src/lib/sports-cricket.js';
import { parseMatches, totals, nrrOf, nrrRows, signed, maxConceded, maxChaseBalls } from '../../site/src/lib/sports-nrr.js';
import { teamList, shuffled, leagueMatches, knockoutPlan, knockoutPairs, roundRobin, dealGroups, combinationPlan } from '../../site/src/lib/sports-fixtures.js';
import { GROUND_HEAD, GROUND_ROWS } from '../../site/src/lib/sports-grounds.js';
import { parseResults, standings, expectedScore, parseGames, performanceRating } from '../../site/src/lib/sports-rankings.js';
import { oxygenCost, vdot, equivalentSeconds, paceSecondsPerKm, parseClock, formatClock } from '../../site/src/lib/sports-vdot.js';

const tool = (id) => tools.find((t) => t.id === id) ?? assert.fail(`missing tool ${id}`);
const out = (id, raw = {}) => {
  const r = run(tool(id), raw);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const row = (id, raw, label) => {
  const found = out(id, raw).rows.find((r) => r.label.startsWith(label));
  assert.ok(found, `${id}: no row "${label}"`);
  return found;
};
const val = (id, raw, label) => row(id, raw, label).value;
const near = (a, b, tol = 1e-6, note = '') => assert.ok(Math.abs(a - b) <= tol, `${note} ${a} ≉ ${b} (tolerance ${tol})`.trim());
const err = (id, raw, pattern) => {
  const r = run(tool(id), raw);
  assert.equal(r.ok, false, `${id} should be rejected`);
  assert.match(r.error, pattern);
};
const throwsUser = (fn, pattern) => assert.throws(fn, (e) => e instanceof UserError && pattern.test(e.message));

test('every sports tool sits in a declared topic of the sports category', () => {
  const topics = CATEGORY_BY_ID.sports.topics;
  for (const t of tools) assert.ok(topics.includes(t.group), `${t.id}: "${t.group}" is not a sports topic`);
});

// ---- Cricket: overs, run rates, chases ----

test('overs notation: 9.2 is 9 overs and 2 balls, the ball part is 0 to 5', () => {
  assert.equal(parseOvers('9.2'), 56);
  assert.equal(parseOvers('10'), 60);
  assert.equal(parseOvers(' 0.5 '), 5);
  assert.equal(parseOvers('19.0'), 114);
  assert.equal(parseOvers('१९.३'), 117);
  assert.equal(oversText(56), '9.2');
  assert.equal(oversText(120), '20.0');
  for (const bad of ['9.6', '9.10', '9.20', 'abc', '', '-1', '9.2.1', '.5', '9.']) {
    throwsUser(() => parseOvers(bad, 'Overs bowled'), /^Overs bowled: /);
  }
});

test('run rate helpers and chase verdicts', () => {
  near(runRate(78, 56), 8.357142857, 1e-9);
  assert.equal(runsAtRate(8, 64), 85); // 85.33 runs, rounded down
  assert.equal(runsAtRate(10, 64), 106);
  assert.equal(verdict(165, 165), 'Win');
  assert.equal(verdict(164, 165), 'Tie');
  assert.equal(verdict(163, 165), 'Lose by 1 run');
  assert.equal(verdict(150, 165), 'Lose by 14 runs');
});

test('run rate: 78 after 9.2 overs of a T20 chasing 165', () => {
  const id = 'cricket-run-rate-calculator';
  near(val(id, {}, 'Current run rate'), (78 * 6) / 56, 1e-9);
  near(val(id, {}, 'Required run rate'), (87 * 6) / 64, 1e-9);
  assert.equal(val(id, {}, 'Runs needed'), 87);
  assert.equal(val(id, {}, 'Balls bowled'), 56);
  assert.equal(val(id, {}, 'Balls left'), 64);
  assert.equal(val(id, {}, 'Overs left'), '10.4');
  assert.equal(val(id, {}, 'Wickets in hand'), 7);
  assert.equal(val(id, {}, 'Projected total'), 167);
  near(val(id, {}, 'Required minus current'), 8.15625 - 8.357142857, 1e-6);
  near(val(id, {}, 'Runs needed per ball'), 87 / 64, 1e-9);
  assert.equal(val(id, {}, 'Boundaries needed'), '22 fours or 15 sixes');
});

test('run rate: textbook chase, 120 for 3 after 12 overs needing 180', () => {
  const id = 'cricket-run-rate-calculator';
  const raw = { runs: '120', overs: '12', target: '180', wkts: '3' };
  near(val(id, raw, 'Current run rate'), 10, 1e-12);
  near(val(id, raw, 'Required run rate'), 7.5, 1e-12); // 60 runs from 8 overs
  assert.equal(val(id, raw, 'Projected total'), 200);
  const table = out(id, raw).table;
  assert.deepEqual(table.head, ['Runs per over from now', 'Runs added', 'Final total', 'Result']);
  assert.deepEqual(table.rows.map((r) => r[0]), [6, 8, 10, 12, 14]);
  assert.deepEqual(table.rows[0], [6, 48, 168, 'Lose by 11 runs']);
  assert.deepEqual(table.rows[1], [8, 64, 184, 'Win']);
});

test('run rate: table totals and results at each steady rate', () => {
  const { table } = out('cricket-run-rate-calculator', {});
  assert.deepEqual(table.rows.map((r) => r[1]), [64, 85, 106, 128, 149]);
  assert.deepEqual(table.rows.map((r) => r[2]), [142, 163, 184, 206, 227]);
  assert.deepEqual(table.rows.map((r) => r[3]), ['Lose by 22 runs', 'Lose by 1 run', 'Win', 'Win', 'Win']);
  assert.deepEqual(out('cricket-run-rate-calculator', { target: '' }).table.head, ['Runs per over from now', 'Runs added', 'Final total']);
});

test('run rate: no target, target reached, completed and all-out innings', () => {
  const id = 'cricket-run-rate-calculator';
  const plain = out(id, { target: '' });
  assert.ok(!plain.rows.some((r) => /Required|Runs needed/.test(r.label)));
  assert.equal(val(id, { runs: '170' }, 'Against the target'), 'Target reached');
  assert.ok(!out(id, { runs: '170' }).rows.some((r) => r.label === 'Required run rate'));
  const full = out(id, { runs: '160', overs: '20.0' });
  assert.equal(full.table, undefined);
  assert.equal(val(id, { runs: '160', overs: '20.0' }, 'Innings'), 'Completed');
  assert.equal(val(id, { runs: '160', overs: '20.0' }, 'Against the target'), 'Lose by 4 runs');
  assert.equal(val(id, { runs: '164', overs: '20' }, 'Against the target'), 'Tie');
  const allOut = out(id, { runs: '90', overs: '14.3', wkts: '10' });
  assert.equal(allOut.table, undefined);
  assert.equal(val(id, { runs: '90', overs: '14.3', wkts: '10' }, 'Innings'), 'All out');
  assert.equal(val(id, { runs: '90', overs: '14.3', wkts: '10' }, 'Wickets in hand'), 0);
});

test('run rate: invalid overs are rejected with a clear message', () => {
  const id = 'cricket-run-rate-calculator';
  err(id, { overs: '9.6' }, /^Overs bowled: .*0 to 5/);
  err(id, { overs: '21' }, /more than the 20 overs/);
  err(id, { overs: '0' }, /at least one ball/);
  err(id, { overs: '50.1', total: '50' }, /more than the 50 overs/);
  err(id, { total: '101' }, /at most 100/);
});

// ---- Cricket: net run rate ----

test('NRR parsing: all-out innings are credited with the full quota', () => {
  const ms = parseMatches('176, 20, 170, 19.2\n120, 16.3ao, 125, 20\n198, 20, 150, 18 ao', 20);
  assert.deepEqual(ms, [
    { rf: 176, bf: 120, ra: 170, bb: 116 },
    { rf: 120, bf: 120, ra: 125, bb: 120 },
    { rf: 198, bf: 120, ra: 150, bb: 120 },
  ]);
  assert.deepEqual(parseMatches('120/10, 15.2, 125/4, 20', 20)[0], { rf: 120, bf: 120, ra: 125, bb: 120 });
  assert.deepEqual(parseMatches('120, ao, 125, 20.0', 20)[0].bf, 120);
  assert.deepEqual(parseMatches('120 all out, 15, 125, 20', 20)[0].bf, 120);
  assert.equal(parseMatches('150 20 140 20', 20)[0].rf, 150);
});

test('NRR: two-match textbook example and the all-out rule', () => {
  // 150 off 20 v 140 off 20; then all out for 120 in 15 overs v 125 off 20: both sides' overs are 40
  const ms = parseMatches('150, 20, 140, 20\n120, 15ao, 125, 20', 20);
  near(nrrOf(totals(ms)), 270 / 40 - 265 / 40, 1e-12);
  near(nrrOf(totals(ms)), 0.125, 1e-12);
  const without = parseMatches('150, 20, 140, 20\n120, 15, 125, 20', 20); // 15 overs actually used, no all-out credit
  near(nrrOf(totals(without)), 270 / 35 - 265 / 40, 1e-12);
  // 19.3 overs are 19.5 overs, not 19.3
  near(nrrOf(totals(parseMatches('150, 19.3, 140, 20', 20))), 150 / 19.5 - 7, 1e-12);
});

test('NRR: cumulative table and signed text', () => {
  const rows = nrrRows(parseMatches('176, 20, 170, 19.2\n120, 16.3ao, 125, 20\n198, 20, 150, 18ao', 20));
  assert.equal(rows.length, 3);
  near(rows[0][1], 8.8, 1e-12);
  near(rows[0][2], 170 / (116 / 6), 1e-12);
  near(rows[1][3], 6 - 6.25, 1e-12);
  near(rows[2][4], 494 / 60 - 445 / (356 / 6), 1e-12); // the last cumulative figure is the overall NRR
  assert.equal(signed(0.73333), '+0.733');
  assert.equal(signed(-1.25), '−1.250');
  assert.equal(signed(0.0001), '0.000');
  assert.equal(signed(-0.0001), '0.000');
});

test('NRR tool: default matches, sign and run rates', () => {
  const id = 'net-run-rate-calculator';
  assert.equal(val(id, {}, 'Net run rate'), '+0.733');
  near(val(id, {}, 'Run rate for'), 494 / 60, 1e-12);
  near(val(id, {}, 'Run rate against'), 7.5, 1e-12);
  assert.equal(row(id, {}, 'Run rate against').hint, '445 runs in 59.2 overs');
  assert.equal(val(id, {}, 'Matches counted'), 3);
  assert.equal(val(id, { matches: '100, 20, 150, 20' }, 'Net run rate'), '−2.500');
  assert.equal(out(id, {}).table.rows.length, 3);
});

test('NRR scenarios agree with recomputing the NRR directly', () => {
  const ms = parseMatches('176, 20, 170, 19.2\n120, 16.3ao, 125, 20\n198, 20, 150, 18ao', 20);
  const t = totals(ms);
  const batFirst = (s, x) => nrrOf({ rf: t.rf + s, bf: t.bf + 120, ra: t.ra + x, bb: t.bb + 120 });
  const most = maxConceded(t, 20, 180, 1);
  assert.equal(most, 144);
  assert.ok(batFirst(180, most) >= 1 && batFirst(180, most + 1) < 1);
  const chased = (target, balls) => nrrOf({ rf: t.rf + target, bf: t.bf + balls, ra: t.ra + target - 1, bb: t.bb + 120 });
  const balls = maxChaseBalls(t, 20, 165, 1);
  assert.equal(balls, 95); // 15.5 overs
  assert.ok(chased(165, balls) >= 1 && chased(165, balls + 1) < 1);
  assert.equal(maxChaseBalls(t, 20, 165, -10), Infinity);
  const id = 'net-run-rate-calculator';
  assert.equal(val(id, {}, 'Bat first and score 180'), 'Restrict them to 144 runs or fewer');
  assert.equal(row(id, {}, 'Bat first and score 180').hint, 'A win by 36 runs or more');
  assert.equal(val(id, {}, 'Chase 165'), 'Finish within 15.5 overs');
  assert.equal(row(id, {}, 'Chase 165').hint, '95 balls or fewer');
});

test('NRR scenarios: easy, impossible and optional cases', () => {
  const id = 'net-run-rate-calculator';
  assert.equal(val(id, { target: '0' }, 'Bat first and score 180'), 'Any win is enough');
  assert.equal(val(id, { target: '0' }, 'Chase 165'), 'Any chase inside the quota is enough');
  assert.equal(val(id, { target: '9', s: '120' }, 'Bat first and score 120'), 'Not possible');
  assert.equal(val(id, { target: '9' }, 'Chase 165'), 'Not possible');
  assert.equal(row(id, { target: '9' }, 'Chase 165').hint, 'Not even a six off every ball is quick enough');
  const none = out(id, { target: '', s: '', chase: '' });
  assert.ok(!none.rows.some((r) => /Target|Bat first|Chase/.test(r.label)));
  const noScenario = out(id, { s: '', chase: '' });
  assert.ok(noScenario.rows.some((r) => r.label === 'Target NRR') && !noScenario.rows.some((r) => /Bat first|Chase/.test(r.label)));
});

test('NRR: bad lines are rejected with the line number', () => {
  const id = 'net-run-rate-calculator';
  err(id, { matches: '176, 20, 170' }, /^Matches: line 1 needs 4 values/);
  err(id, { matches: '150, 20, 140, 20\n150, 21, 140, 20' }, /line 2: 21 overs is more than the quota of 20/);
  err(id, { matches: '150, 19.7, 140, 20' }, /^Matches: line 1: the digit after the point/);
  err(id, { matches: 'abc, 20, 140, 20' }, /"abc" is not a score/);
  err(id, { matches: '150, 0, 140, 20' }, /overs must be above 0/);
  err(id, { matches: '' }, /Matches is required/);
  err(id, { matches: Array(41).fill('150, 20, 140, 20').join('\n') }, /at most 40 matches/);
  err(id, { matches: '150, 20, 140, 20', target: '11' }, /at most 10/);
});

// ---- Cricket: batting and bowling statistics ----

test('batting figures: Tendulkar ODI career (452 innings, 41 not outs, 18426 runs, 21367 balls)', () => {
  const b = batting({ inns: 452, notouts: 41, runs: 18426, balls: 21367, fours: 2016, sixes: 195 });
  near(b.average, 44.83, 0.01);
  near(b.strikeRate, 86.23, 0.01);
  assert.equal(b.outs, 411);
  assert.equal(b.boundaryRuns, 4 * 2016 + 6 * 195);
});

test('batting figures: Tendulkar Test career average 53.78', () => {
  near(batting({ inns: 329, notouts: 33, runs: 15921, balls: null, fours: null, sixes: null }).average, 53.78, 0.01);
});

test('batting: runs needed to reach a target average', () => {
  assert.deepEqual(runsForAverage({ runs: 1250, outs: 26 }, 50), [100, 50]);
  assert.deepEqual(runsForAverage({ runs: 1250, outs: 26 }, 40), [0, 0]); // already above
  assert.deepEqual(runsForAverage({ runs: 100, outs: 0 }, 50), [0, null]); // never dismissed: no average
  assert.deepEqual(runsForAverage({ runs: 1000, outs: 20 }, 50.5), [Math.ceil(50.5 * 21 - 1000), 10]);
  const id = 'cricket-stats-calculator';
  assert.equal(val(id, {}, 'Next innings if dismissed'), 100);
  assert.equal(val(id, {}, 'Next innings if not out'), 50);
  assert.equal(row(id, { tavg: '40' }, 'Next innings if dismissed').hint, 'Already at or above the target');
  // after scoring exactly the needed runs the average meets the target
  near((1250 + 100) / 27, 50, 1e-12);
  near((1250 + 50) / 26, 50, 1e-12);
});

test('batting tool: defaults', () => {
  const id = 'cricket-stats-calculator';
  near(val(id, {}, 'Batting average'), 1250 / 26, 1e-9);
  near(val(id, {}, 'Strike rate'), (1250 / 1480) * 100, 1e-9);
  near(val(id, {}, 'Runs per innings'), 1250 / 30, 1e-9);
  assert.equal(val(id, {}, 'Runs from boundaries'), 50.4);
  near(val(id, {}, 'Balls per boundary'), 1480 / 145, 1e-9);
});

test('batting tool: never dismissed, missing optional figures and invalid combinations', () => {
  const id = 'cricket-stats-calculator';
  assert.equal(val(id, { inns: '5', notouts: '5', runs: '200', fours: '', sixes: '' }, 'Batting average'), 'Not defined (never dismissed)');
  const bare = out(id, { balls: '', fours: '', sixes: '', tavg: '' }).rows.map((r) => r.label);
  assert.deepEqual(bare, ['Batting average', 'Runs per innings']);
  assert.equal(out(id, { runs: '0', balls: '10', fours: '', sixes: '' }).rows.some((r) => r.label === 'Runs from boundaries'), false);
  assert.equal(out(id, { runs: '0', balls: '10', fours: '0', sixes: '0' }).rows.some((r) => r.label === 'Runs from boundaries'), false);
  err(id, { inns: '10', notouts: '11' }, /Not outs cannot be more than the innings/);
  err(id, { runs: '100', fours: '20', sixes: '5' }, /more runs than the total/);
  err(id, { balls: '10', fours: '8', sixes: '5' }, /cannot be more than the balls faced/);
});

test('bowling figures: economy, average, strike rate and maidens', () => {
  const b = bowling({ balls: 1263, conc: 1050, wkts: 42, mdns: 18 });
  near(b.economy, (1050 * 6) / 1263, 1e-12);
  near(b.average, 25, 1e-12);
  near(b.strikeRate, 1263 / 42, 1e-12);
  near(b.maidenShare, 18 / 210.5, 1e-12);
  near(b.average, (b.economy * b.strikeRate) / 6, 1e-12);
  // Muralitharan, Tests: 800 wickets, 18180 runs, 44039 balls (7339.5 overs)
  const m = bowling({ balls: parseOvers('7339.5'), conc: 18180, wkts: 800, mdns: null });
  near(m.average, 22.72, 0.01);
  near(m.strikeRate, 55.05, 0.01);
  near(m.economy, 2.477, 0.001);
  assert.equal(m.maidenShare, null);
});

test('bowling tool: defaults, no wickets and invalid maidens', () => {
  const id = 'cricket-stats-calculator';
  const raw = { mode: 'bowl' };
  near(val(id, raw, 'Economy rate'), 4.98812, 1e-5);
  near(val(id, raw, 'Bowling average'), 25, 1e-12);
  near(val(id, raw, 'Bowling strike rate'), 30.0714, 1e-4);
  assert.equal(val(id, raw, 'Balls bowled'), 1263);
  assert.equal(val(id, raw, 'Maidens'), 8.55);
  assert.equal(val(id, { ...raw, wkts: '0' }, 'Bowling average'), 'Not defined (no wickets)');
  err(id, { ...raw, overs: '' }, /^Overs bowled: /);
  err(id, { ...raw, overs: '0' }, /at least one ball/);
  err(id, { ...raw, overs: '10.2', mdns: '11' }, /Maidens cannot be more than the completed overs/);
  err(id, { ...raw, overs: '10.9' }, /0 to 5/);
  assert.equal(run(tool(id), { overs: '' }).ok, true); // the bowling box may stay empty when batting
});

// ---- Ground, court and equipment dimensions ----

const ground = (sport, item) => (GROUND_ROWS.find((r) => r[0] === sport && r[1] === item) ?? assert.fail(`no row ${sport} / ${item}`))[2];
const numbers = (text) => [...text.matchAll(/\d+(?:\.\d+)?/g)].map((m) => Number(m[0]));

test('ground table: shape, size and uniqueness', () => {
  assert.deepEqual(GROUND_HEAD, ['Sport', 'Item', 'Standard dimension', 'Governing body and note']);
  assert.ok(GROUND_ROWS.length >= 100 && GROUND_ROWS.length <= 150, `${GROUND_ROWS.length} rows`);
  for (const r of GROUND_ROWS) {
    assert.equal(r.length, 4, r.join(' | '));
    for (const cell of r) assert.ok(typeof cell === 'string' && cell.trim() === cell && cell.length > 1 && !/undefined|NaN/.test(cell), r.join(' | '));
  }
  assert.equal(new Set(GROUND_ROWS.map((r) => `${r[0]}|${r[1]}`)).size, GROUND_ROWS.length, 'duplicate sport and item');
  const sports = new Set(GROUND_ROWS.map((r) => r[0]));
  assert.equal(sports.size, 20);
  for (const s of sports) assert.ok(GROUND_ROWS.filter((r) => r[0] === s).length >= 3, `${s} has too few rows`);
  const t = tool('sports-ground-dimensions-table');
  assert.equal(t.type, 'table');
  assert.equal(t.rows, GROUND_ROWS);
  assert.ok(t.desc.includes(`${sports.size} sports`));
  assert.ok(/checked in \d{4}/.test(t.note));
});

test('ground table: well-known standard sizes', () => {
  assert.match(ground('Cricket', 'Pitch length'), /^20\.12 m \(22 yd\)/);
  assert.match(ground('Cricket', 'Pitch width'), /^3\.05 m \(10 ft\)/);
  assert.match(ground('Cricket', 'Stumps'), /^71\.12 cm \(28 in\)/);
  assert.match(ground('Cricket', 'Ball (men)'), /^155\.9–163 g/);
  assert.match(ground('Football', 'Goal'), /^7\.32 m .* 2\.44 m/);
  assert.match(ground('Football', 'Pitch (international matches)'), /100–110 m.*64–75 m/);
  assert.match(ground('Football', 'Ball (size 5)'), /68–70 cm.*410–450 g/);
  assert.match(ground('Hockey', 'Pitch'), /^91\.40 m .* 55\.00 m/);
  assert.match(ground('Hockey', 'Goal'), /^3\.66 m wide × 2\.14 m high/);
  assert.equal(ground('Kabaddi', 'Court (men)'), '13 m × 10 m');
  assert.equal(ground('Kabaddi', 'Court (women)'), '12 m × 8 m');
  assert.equal(ground('Kho-kho', 'Field'), '27 m × 16 m');
  assert.equal(ground('Volleyball', 'Court'), '18 m × 9 m');
  assert.equal(ground('Volleyball', 'Net height (men)'), '2.43 m');
  assert.equal(ground('Volleyball', 'Net height (women)'), '2.24 m');
  assert.equal(ground('Basketball', 'Court'), '28 m × 15 m');
  assert.match(ground('Basketball', 'Ring'), /^3\.05 m/);
  assert.equal(ground('Handball', 'Court'), '40 m × 20 m');
  assert.equal(ground('Badminton', 'Court (doubles)'), '13.40 m × 6.10 m');
  assert.match(ground('Badminton', 'Net height'), /^1\.55 m .* 1\.524 m/);
  assert.match(ground('Tennis', 'Court'), /^23\.77 m .* 10\.97 m/);
  assert.match(ground('Table tennis', 'Table'), /^2\.74 m × 1\.525 m; 76 cm/);
  assert.equal(ground('Squash', 'Court'), '9.75 m × 6.40 m');
  assert.equal(ground('Athletics', 'Lane width'), '1.22 m');
  assert.equal(ground('Athletics', 'Shot put circle'), 'Diameter 2.135 m');
  assert.equal(ground('Athletics', 'Discus circle'), 'Diameter 2.50 m');
  assert.equal(ground('Athletics', 'Shot'), 'Men 7.260 kg; women 4.000 kg');
  assert.equal(ground('Athletics', 'Discus'), 'Men 2 kg; women 1 kg');
  assert.match(ground('Athletics', 'Javelin'), /^Men 800 g .* women 600 g/);
  assert.match(ground('Athletics', '110 m hurdles (men)'), /1\.067 m high/);
  assert.match(ground('Athletics', '100 m hurdles (women)'), /0\.838 m high/);
  assert.match(ground('Athletics', '400 m hurdles (men)'), /0\.914 m high/);
  assert.match(ground('Athletics', '400 m hurdles (women)'), /0\.762 m high/);
  assert.equal(ground('Athletics', 'Marathon distance'), '42.195 km');
  assert.equal(ground('Swimming', 'Pool (long course)'), '50 m × 25 m');
  assert.equal(ground('Archery', 'Outdoor recurve'), 'Target at 70 m; 122 cm face');
  assert.equal(ground('Netball', 'Court'), '30.5 m × 15.25 m, in three equal thirds');
});

test('ground table: every metric and imperial pair agrees (22 yd = 20.12 m, 28 in = 71.12 cm, 5.5 oz = 155.9 g …)', () => {
  const factor = { mm: 0.001, cm: 0.01, m: 1, in: 0.0254, ft: 0.3048, yd: 0.9144, g: 1, kg: 1000, oz: 28.349523125 };
  const qty = '(?:\\d+ ft \\d+ in|\\d+(?:\\.\\d+)?(?:–\\d+(?:\\.\\d+)?)? (?:mm|cm|m|g|kg|oz|in|ft|yd))';
  const pair = new RegExp(`(${qty}) \\((${qty})\\)`, 'g');
  const measure = (text) => {
    const feet = /^(\d+) ft (\d+) in$/.exec(text);
    if (feet) return Array(2).fill(Number(feet[1]) * factor.ft + Number(feet[2]) * factor.in);
    const [, lo, hi, unit] = /^(\d+(?:\.\d+)?)(?:–(\d+(?:\.\d+)?))? (\w+)$/.exec(text);
    return [Number(lo) * factor[unit], Number(hi ?? lo) * factor[unit]];
  };
  let checked = 0;
  for (const row of GROUND_ROWS) {
    for (const [, a, b] of `${row[2]}; ${row[3]}`.matchAll(pair)) {
      const [x, y] = [measure(a), measure(b)];
      for (const k of [0, 1]) assert.ok(Math.abs(x[k] - y[k]) <= 0.006 * y[k], `${row[0]} ${row[1]}: ${a} vs ${b}`);
      checked++;
    }
  }
  assert.ok(checked >= 28, `only ${checked} pairs were checked`);
});

test('ground table: the figures add up', () => {
  // goal and penalty areas are the goal width plus the distance from each post
  const [goal] = numbers(ground('Football', 'Goal'));
  assert.deepEqual(numbers(ground('Football', 'Goal area')).slice(0, 2), [Number((goal + 2 * 5.5).toFixed(2)), 5.5]);
  assert.deepEqual(numbers(ground('Football', 'Penalty area')).slice(0, 2), [Number((goal + 2 * 16.5).toFixed(2)), 16.5]);
  // hurdle races: run-up + 9 gaps + run-in = race distance
  for (const row of GROUND_ROWS.filter((r) => /^\d+ m hurdles/.test(r[1]))) {
    const [, first, between, last] = /: ([\d.]+) m to the first, ([\d.]+) m between, ([\d.]+) m to the finish/.exec(row[2]);
    near(Number(first) + 9 * Number(between) + Number(last), Number.parseInt(row[1], 10), 1e-9);
  }
  // kho-kho: 2.55 m + 7 gaps of 2.3 m + 8 lanes of 35 cm + 2.55 m between the poles, plus a 1.5 m free zone behind each
  const poles = numbers(ground('Kho-kho', 'Poles')).at(-1);
  near(2 * 2.55 + 7 * 2.3 + 8 * 0.35, poles, 1e-9);
  near(poles + 2 * numbers(ground('Kho-kho', 'Free zone'))[0], numbers(ground('Kho-kho', 'Field'))[0], 1e-9);
  // swimming: eight racing lanes plus a lane-width space outside each outer lane fill the width
  const lane = numbers(ground('Swimming', 'Lane width'))[0];
  near(10 * lane, numbers(ground('Swimming', 'Pool (long course)'))[1], 1e-9);
  // archery: ten rings across a 122 cm face
  near(10 * 6.1 * 2, 122, 1e-9);
  // the court-sports lengths and widths keep their usual order
  for (const [sport, item] of [['Volleyball', 'Court'], ['Handball', 'Court'], ['Basketball', 'Court'], ['Kho-kho', 'Field'], ['Kabaddi', 'Court (men)']]) {
    const [length, width] = numbers(ground(sport, item));
    assert.ok(length > width, `${sport}: length before width`);
  }
});

// ---- Tournament fixtures ----

const names = (n) => Array.from({ length: n }, (_, i) => `T${i + 1}`);

test('knockout plan: 13 teams have 3 byes, one in the upper half and two in the lower half (CBSE example)', () => {
  const p = knockoutPlan(13);
  assert.deepEqual([p.rounds, p.size, p.byes, p.matches], [4, 16, 3, 12]);
  assert.deepEqual(p.upper, { teams: 7, byes: 1 });
  assert.deepEqual(p.lower, { teams: 6, byes: 2 });
  assert.deepEqual(p.perRound, [5, 4, 2, 1]);
  assert.deepEqual(knockoutPlan(8).perRound, [4, 2, 1]);
  assert.equal(knockoutPlan(8).byes, 0);
  assert.deepEqual(knockoutPlan(2).perRound, [1]);
  assert.deepEqual(knockoutPlan(3), { rounds: 2, size: 4, byes: 1, matches: 2, upper: { teams: 2, byes: 0 }, lower: { teams: 1, byes: 1 }, perRound: [1, 1] });
  assert.equal(knockoutPlan(64).rounds, 6);
  assert.equal(knockoutPlan(31).byes, 1); // one short of a full bracket of 32
  assert.equal(knockoutPlan(17).byes, 15);
});

test('knockout pairs: invariants hold for every field from 2 to 64 teams', () => {
  for (let n = 2; n <= 64; n++) {
    const p = knockoutPlan(n);
    const teams = names(n);
    const pairs = knockoutPairs(teams);
    assert.equal(p.perRound.reduce((a, b) => a + b, 0), n - 1, `n=${n}: matches by round add up to n − 1`);
    assert.equal(p.upper.teams + p.lower.teams, n);
    assert.equal(p.upper.byes + p.lower.byes, p.byes);
    assert.equal(pairs.length, p.size / 2, `n=${n}: one slot per first-round pair`);
    assert.deepEqual(pairs.flat().filter(Boolean), teams, `n=${n}: every team appears once, in order`);
    assert.equal(pairs.filter(([, b]) => b === null).length, p.byes, `n=${n}: bye count`);
    assert.equal(pairs.filter(([, b]) => b !== null).length, p.perRound[0], `n=${n}: round 1 matches`);
    if (n > 2) {
      const half = pairs.length / 2;
      const byeSlots = (list) => list.map(([, b], i) => (b === null ? i : -1)).filter((i) => i >= 0);
      assert.equal(byeSlots(pairs.slice(0, half)).length, p.upper.byes);
      assert.deepEqual(byeSlots(pairs.slice(0, half)), Array.from({ length: p.upper.byes }, (_, i) => half - p.upper.byes + i), `n=${n}: upper byes at the foot`);
      assert.deepEqual(byeSlots(pairs.slice(half)), Array.from({ length: p.lower.byes }, (_, i) => i), `n=${n}: lower byes at the head`);
    }
  }
  assert.deepEqual(knockoutPairs(names(13)).map(([a, b]) => `${a}${b ? `-${b}` : ''}`), ['T1-T2', 'T3-T4', 'T5-T6', 'T7', 'T8', 'T9', 'T10-T11', 'T12-T13']);
});

test('round robin: every pair meets once, nobody plays twice in a round, odd fields rest one team a round', () => {
  for (let n = 2; n <= 21; n++) {
    const teams = names(n);
    const rounds = roundRobin(teams);
    assert.equal(rounds.length, n % 2 ? n : n - 1, `n=${n}: rounds`);
    const met = new Set();
    for (const { pairs, rest } of rounds) {
      const playing = pairs.flat();
      assert.equal(new Set(playing).size, playing.length, `n=${n}: a team plays twice in a round`);
      assert.equal(pairs.length, Math.floor(n / 2));
      assert.equal(rest === null, n % 2 === 0);
      if (rest !== null) assert.ok(!playing.includes(rest));
      for (const [a, b] of pairs) met.add([a, b].sort().join('|'));
    }
    assert.equal(met.size, leagueMatches(n), `n=${n}: matches`);
    if (n % 2) assert.deepEqual(rounds.map((r) => r.rest).sort(), [...teams].sort(), `n=${n}: each team rests once`);
  }
  assert.deepEqual(roundRobin(['A', 'B', 'C', 'D']).map((r) => r.pairs), [[['A', 'D'], ['B', 'C']], [['A', 'C'], ['D', 'B']], [['A', 'B'], ['C', 'D']]]);
  assert.equal(leagueMatches(10), 45);
  assert.equal(leagueMatches(10, true), 90);
});

test('double round robin: every ordered pair is played once, at home and away', () => {
  const rounds = roundRobin(names(6), true);
  assert.equal(rounds.length, 10);
  const ordered = rounds.flatMap((r) => r.pairs.map(([a, b]) => `${a}>${b}`));
  assert.equal(ordered.length, 30);
  assert.equal(new Set(ordered).size, 30);
});

test('shuffle, team list and group dealing', () => {
  const calls = [0.9, 0.1, 0.5];
  const fixed = shuffled(['a', 'b', 'c', 'd'], () => calls.shift());
  assert.deepEqual(fixed.slice().sort(), ['a', 'b', 'c', 'd']);
  assert.deepEqual(shuffled(['a', 'b', 'c'], () => 0), ['b', 'c', 'a']);
  const list = ['a', 'b', 'c'];
  shuffled(list);
  assert.deepEqual(list, ['a', 'b', 'c']);
  assert.deepEqual(teamList('', 3), ['Team 1', 'Team 2', 'Team 3']);
  assert.deepEqual(teamList(' Lions \n\n  Tigers  FC \n', 13), ['Lions', 'Tigers FC']);
  throwsUser(() => teamList('Lions', 5), /^Team names: /);
  throwsUser(() => teamList('Lions\nlions', 5), /"lions" is listed twice/);
  throwsUser(() => teamList(names(65).join('\n'), 5), /between 2 and 64/);
  assert.deepEqual(dealGroups(names(7), 3), [['T1', 'T4', 'T7'], ['T2', 'T5'], ['T3', 'T6']]);
});

test('league cum knockout counts', () => {
  const p = combinationPlan(13, 3, 2, false);
  assert.deepEqual(p.sizes, [5, 4, 4]);
  assert.deepEqual(p.perGroup, [10, 6, 6]);
  assert.equal(p.groupMatches, 22);
  assert.equal(p.qualifiers, 6);
  assert.equal(p.knockout.matches, 5);
  assert.equal(p.total, 27);
  assert.equal(combinationPlan(12, 4, 2, false).total, 12 + 7); // four groups of 3 and 8 qualifiers
  assert.equal(combinationPlan(12, 4, 2, true).groupMatches, 24);
  throwsUser(() => combinationPlan(5, 3, 1, false), /at least 6 teams/);
  throwsUser(() => combinationPlan(8, 4, 2, false), /fewer than 2 can qualify/);
});

test('fixture tool: default knockout of 13 teams', () => {
  const id = 'tournament-fixture-generator';
  assert.equal(val(id, {}, 'Matches'), 12);
  assert.equal(val(id, {}, 'Byes'), 3);
  assert.equal(val(id, {}, 'Rounds'), 4);
  assert.equal(val(id, {}, 'Matches by round'), '5, 4, 2, 1');
  assert.equal(val(id, {}, 'Matches in round 1'), 5);
  assert.equal(row(id, {}, 'Matches in round 1').hint, '13 − 8');
  assert.equal(val(id, {}, 'Upper half'), '7 teams, 1 bye');
  assert.equal(val(id, {}, 'Lower half'), '6 teams, 2 byes');
  const { table } = out(id, {});
  assert.equal(table.rows.length, 8);
  assert.deepEqual(table.rows[0], ['Upper', 1, 'Team 1', 'Team 2']);
  assert.deepEqual(table.rows[3], ['Upper', 4, 'Team 7', 'Bye: straight to round 2']);
  assert.deepEqual(table.rows[4], ['Lower', 5, 'Team 8', 'Bye: straight to round 2']);
  assert.deepEqual(table.rows[7], ['Lower', 8, 'Team 12', 'Team 13']);
  assert.equal(val(id, { n: '2' }, 'Matches'), 1);
  assert.equal(out(id, { n: '2' }).table.rows[0][0], 'Final');
  assert.ok(!out(id, { n: '2' }).rows.some((r) => r.label === 'Upper half'));
});

test('fixture tool: names override the team count and a random draw is a permutation of the teams', () => {
  const id = 'tournament-fixture-generator';
  const list = 'Lions\nTigers\nEagles\nHawks\nBears\nWolves';
  assert.equal(val(id, { names: list, n: '13' }, 'Matches'), 5);
  const listed = out(id, { names: list }).table.rows.flatMap((r) => [r[2], r[3]]).filter((x) => !x.startsWith('Bye'));
  assert.deepEqual(listed, list.split('\n'));
  for (let i = 0; i < 5; i++) {
    const drawn = out(id, { names: list, draw: 'random' }).table.rows.flatMap((r) => [r[2], r[3]]).filter((x) => !x.startsWith('Bye'));
    assert.deepEqual(drawn.slice().sort(), list.split('\n').sort());
  }
  assert.equal(tool(id).live, false);
  err(id, { names: 'Solo' }, /^Team names: /);
});

test('fixture tool: league and league cum knockout', () => {
  const id = 'tournament-fixture-generator';
  assert.equal(val(id, { mode: 'league', n: '8' }, 'Matches'), 28);
  assert.equal(val(id, { mode: 'league', n: '8' }, 'Rounds'), 7);
  assert.equal(val(id, { mode: 'league', n: '8', double: '1' }, 'Matches'), 56);
  assert.equal(val(id, { mode: 'league', n: '8', double: '1' }, 'Rounds'), 14);
  assert.equal(val(id, { mode: 'league', n: '8' }, 'Matches for each team'), 7);
  const odd = out(id, { mode: 'league', n: '5' });
  assert.equal(val(id, { mode: 'league', n: '5' }, 'Rounds'), 5);
  assert.deepEqual(odd.table.head, ['Round', 'Matches', 'Rests']);
  assert.equal(odd.table.rows.length, 5);
  assert.equal(out(id, { mode: 'league', n: '64', double: '1' }).table.rows.length, 126);
  const combo = out(id, { mode: 'combo' });
  assert.equal(combo.rows[0].value, 27);
  assert.equal(val(id, { mode: 'combo' }, 'League matches in each group'), '10, 6, 6');
  assert.equal(val(id, { mode: 'combo' }, 'Knockout matches'), 5);
  assert.deepEqual(combo.table.rows.map((r) => r[0]), ['Group A', 'Group B', 'Group C']);
  assert.equal(combo.table.rows[0][1], 'Team 1, Team 4, Team 7, Team 10, Team 13');
  err(id, { mode: 'combo', n: '5' }, /at least 6 teams/);
});

// ---- League table ----

const DEFAULT_RESULTS = 'Lions 2-1 Tigers\nEagles 0-0 Lions\nTigers 3-1 Eagles\nLions 1-0 Hawks\nHawks 2-2 Tigers';
const league = (text, scheme = {}) => standings(parseResults(text), { win: 3, draw: 1, loss: 0, tie: 'gd', ...scheme });
const teamOrder = (r) => r.rows.map((t) => t.name);

test('results parsing: dash, en dash, colon, comma form, digits and names', () => {
  const expected = { home: 'Lions', hg: 2, ag: 1, away: 'Tigers' };
  for (const line of ['Lions 2-1 Tigers', 'Lions 2–1 Tigers', 'Lions 2:1 Tigers', 'Lions 2 - 1 Tigers', 'Lions, 2, 1, Tigers', '  Lions   2-1   Tigers  ']) {
    assert.deepEqual(parseResults(line)[0], expected, line);
  }
  assert.deepEqual(parseResults('Team-A 2-1 Team-B')[0], { home: 'Team-A', hg: 2, ag: 1, away: 'Team-B' });
  assert.deepEqual(parseResults('Royal FC 3-3 St. Mary 2')[0], { home: 'Royal FC', hg: 3, ag: 3, away: 'St. Mary 2' });
  assert.deepEqual(parseResults('शेर २-१ बाघ')[0], { home: 'शेर', hg: 2, ag: 1, away: 'बाघ' });
  assert.equal(parseResults('A 1-0 B\n\n  \nB 0-0 C').length, 2);
  throwsUser(() => parseResults('Lions v Tigers'), /^Results: line 1: write "Home 2-1 Away"/);
  throwsUser(() => parseResults('A 1-0 B\nLions 2-1'), /^Results: line 2:/);
  throwsUser(() => parseResults('Lions 1-1 lions'), /Lions cannot play itself/);
  throwsUser(() => parseResults(' \n'), /enter one match per line/);
  throwsUser(() => parseResults(Array(401).fill('A 1-0 B').join('\n')), /at most 400 matches/);
});

test('standings: the default example, points and goal difference', () => {
  const r = league(DEFAULT_RESULTS);
  assert.deepEqual(r.rows.map((t) => [t.name, t.p, t.w, t.d, t.l, t.gf, t.ga, t.gd, t.pts]), [
    ['Lions', 3, 2, 1, 0, 3, 1, 2, 7],
    ['Tigers', 3, 1, 1, 1, 6, 5, 1, 4],
    ['Hawks', 2, 0, 1, 1, 2, 3, -1, 1],
    ['Eagles', 2, 0, 1, 1, 1, 3, -2, 1],
  ]);
  assert.deepEqual(r.level, []);
  assert.deepEqual(r.leaders, ['Lions']);
  assert.equal(league(DEFAULT_RESULTS, { win: 2 }).rows[0].pts, 5); // the older 2-1-0 scheme
  assert.equal(league(DEFAULT_RESULTS, { win: 5, draw: 3, loss: 1 }).rows[0].pts, 5 * 2 + 3 + 0);
});

test('standings: each tie-break order, then name, and level teams', () => {
  // A and B both win; A by a bigger margin, B with more goals
  assert.deepEqual(teamOrder(league('A 3-0 X\nB 5-3 Y')).slice(0, 2), ['A', 'B']);
  assert.deepEqual(teamOrder(league('A 3-0 X\nB 5-3 Y', { tie: 'gf' })).slice(0, 2), ['B', 'A']);
  // P draws three times (no wins); Q has one win and two heavy defeats; both end on 3 points
  const text = 'P 1-1 R1\nP 1-1 R2\nP 1-1 R3\nQ 1-0 R4\nQ 0-3 R5\nQ 0-3 R6';
  const order = (tie) => teamOrder(league(text, { tie }));
  assert.ok(order('gd').indexOf('P') < order('gd').indexOf('Q'));
  assert.ok(order('gf').indexOf('P') < order('gf').indexOf('Q'));
  assert.ok(order('wins').indexOf('Q') < order('wins').indexOf('P'));
  const level = league('A 1-0 C\nB 1-0 D');
  assert.deepEqual(teamOrder(level), ['A', 'B', 'C', 'D']);
  assert.deepEqual(level.level, [['A', 'B'], ['C', 'D']]);
  assert.deepEqual(level.leaders, ['A', 'B']);
});

test('standings: team names merge ignoring case and spaces, and the team count is limited', () => {
  const r = league('Lions 2-1 Tigers\nlions   0-0  TIGERS\n Tigers 1-0  LIONS');
  assert.deepEqual(teamOrder(r), ['Lions', 'Tigers']); // level on everything, so by name
  assert.deepEqual(r.level, [['Lions', 'Tigers']]);
  assert.deepEqual(r.rows.map((t) => [t.p, t.w, t.d, t.l, t.gf, t.ga]), [[3, 1, 1, 1, 2, 2], [3, 1, 1, 1, 2, 2]]);
  const forty = Array.from({ length: 20 }, (_, i) => `T${2 * i + 1} 1-0 T${2 * i + 2}`).join('\n');
  assert.equal(league(forty).rows.length, 40);
  throwsUser(() => league(`${forty}\nT41 1-0 T1`), /at most 40 teams/);
});

test('league table tool: default output', () => {
  const id = 'league-table-maker';
  const o = out(id, {});
  assert.equal(o.rows[0].label, 'Leader');
  assert.equal(o.rows[0].value, 'Lions');
  assert.equal(o.rows[0].hint, '7 points from 3 played');
  assert.equal(val(id, {}, 'Teams'), 4);
  assert.equal(val(id, {}, 'Matches'), 5);
  assert.equal(val(id, {}, 'Total goals'), 12);
  near(val(id, {}, 'Goals per match'), 2.4, 1e-12);
  assert.deepEqual(o.table.head, ['Pos', 'Team', 'P', 'W', 'D', 'L', 'GF', 'GA', 'GD', 'Pts']);
  assert.deepEqual(o.table.rows[0], [1, 'Lions', 3, 2, 1, 0, 3, 1, 2, 7]);
  assert.deepEqual(o.table.rows[3], [4, 'Eagles', 2, 0, 1, 1, 1, 3, -2, 1]);
  assert.equal(o.note, undefined);
});

test('league table tool: points scheme, tie-break, level teams and errors', () => {
  const id = 'league-table-maker';
  assert.equal(out(id, { win: '2' }).table.rows[0][9], 5);
  const level = out(id, { results: 'A 1-0 C\nB 1-0 D' });
  assert.match(level.note, /level on every criterion \(listed alphabetically\): A, B; C, D/);
  assert.equal(level.rows[0].value, 'A, B');
  assert.match(level.rows[0].hint, /level on every criterion/);
  assert.equal(out(id, { results: 'A 3-0 X\nB 5-3 Y', tie: 'gf' }).table.rows[0][1], 'B');
  assert.equal(out(id, { results: 'A 3-0 X\nB 5-3 Y' }).table.rows[0][1], 'A');
  err(id, { results: 'nonsense' }, /^Results: line 1/);
  err(id, { results: 'A 1-1 a' }, /cannot play itself/);
  err(id, { win: '11' }, /at most 10/);
});

// ---- Elo ratings ----

test('Elo expected score: equal ratings, 400 points apart, and the two sides add up to 1', () => {
  near(expectedScore(1500, 1500), 0.5, 1e-15);
  near(expectedScore(1900, 1500), 1 / (1 + 0.1), 1e-12); // 400 points higher: 10 to 1 odds, 0.909
  near(expectedScore(1500, 1600), 0.359935, 1e-6);
  for (const [a, b] of [[1500, 1600], [800, 2800], [2700, 2650]]) near(expectedScore(a, b) + expectedScore(b, a), 1, 1e-12);
});

test('Elo: Wikipedia tournament example, 1613 with K = 32 scoring 2.5 from five games', () => {
  const id = 'elo-rating-calculator';
  const raw = { mode: 'tournament', ra: '1613', k: '32', games: '1609, 0\n1477, 0.5\n1388, 1\n1586, 1\n1720, 0' };
  const o = out(id, raw);
  const expected = o.table.rows.map((r) => r[3]);
  [0.506, 0.686, 0.785, 0.538, 0.351].forEach((e, i) => near(expected[i], e, 0.001));
  near(val(id, raw, 'Expected score'), 2.866, 0.001);
  near(val(id, raw, 'New rating'), 1601.3, 0.05);
  assert.equal(val(id, raw, 'Rating change'), '−11.7');
  assert.equal(val(id, raw, 'Games'), 5);
  assert.equal(val(id, raw, 'Score'), 2.5);
  near(o.table.rows.reduce((sum, r) => sum + r[4], 0), 32 * (2.5 - 2.866), 0.05); // the game changes add up to the total
});

test('Elo: one game, with the three possible results', () => {
  const id = 'elo-rating-calculator';
  near(val(id, {}, 'Your new rating'), 1500 + 20 * (1 - 0.359935), 1e-3); // a win over a rating 100 points higher
  assert.equal(val(id, {}, 'Rating change'), '+12.8');
  near(val(id, {}, 'Your expected score'), 0.359935, 1e-6);
  near(val(id, {}, 'Opponent’s expected score'), 0.640065, 1e-6);
  assert.equal(row(id, {}, 'Your expected score').hint, '36% to win if draws are ignored');
  near(val(id, {}, 'Opponent’s new rating'), 1600 - 12.801, 1e-3);
  const t = out(id, {}).table;
  assert.deepEqual(t.rows.map((r) => r[0]), ['Win', 'Draw', 'Loss']);
  near(t.rows[0][2], 12.801, 1e-3);
  near(t.rows[1][2], 2.801, 1e-3);
  near(t.rows[2][2], -7.199, 1e-3);
  near(t.rows[2][3], 1492.801, 1e-3);
  assert.equal(val(id, { result: 'loss' }, 'Rating change'), '−7.2');
  assert.equal(val(id, { rb: '1500', result: 'draw' }, 'Rating change'), '0.0');
  near(val(id, { k: '40', rb: '1500' }, 'Your new rating'), 1520, 1e-9); // K = 40, equal ratings, a win: +20
});

test('Elo performance rating: the logistic approximation', () => {
  near(performanceRating(1610, 2.5, 4), 1610 + 400 * Math.log10(0.625 / 0.375), 1e-9);
  near(performanceRating(1500, 0.75 * 8, 8), 1500 + 400 * Math.log10(3), 1e-9); // 75% is about +191
  near(performanceRating(1500, 3, 6), 1500, 1e-9);
  near(performanceRating(1500, 5, 5), 1500 + 400 * Math.log10(99), 1e-9); // a perfect score is capped at 99%
  near(performanceRating(1500, 0, 5), 1500 - 400 * Math.log10(99), 1e-9);
  const id = 'elo-rating-calculator';
  assert.equal(val(id, { mode: 'tournament' }, 'Performance rating'), 1699);
  near(val(id, { mode: 'tournament' }, 'Average opponent rating'), 1610, 1e-12);
});

test('Elo game list parsing and errors', () => {
  assert.deepEqual(parseGames('1650, 1\n1580 0.5\n1720;0\n1490, ½\n1500, W\n1500, d\n1500, loss\n1500, 1.0\n1500, 1/2'), [
    { rating: 1650, score: 1 }, { rating: 1580, score: 0.5 }, { rating: 1720, score: 0 }, { rating: 1490, score: 0.5 },
    { rating: 1500, score: 1 }, { rating: 1500, score: 0.5 }, { rating: 1500, score: 0 }, { rating: 1500, score: 1 }, { rating: 1500, score: 0.5 },
  ]);
  throwsUser(() => parseGames('1650'), /^Games: line 1 needs 2 values/);
  throwsUser(() => parseGames('1650, 2'), /the score must be 1, 0.5 or 0/);
  throwsUser(() => parseGames('1650, 0x1'), /the score must be/);
  throwsUser(() => parseGames('99, 1'), /from 100 to 3500/);
  throwsUser(() => parseGames('abc, 1'), /from 100 to 3500/);
  throwsUser(() => parseGames(Array(61).fill('1500, 1').join('\n')), /at most 60 games/);
  const id = 'elo-rating-calculator';
  err(id, { mode: 'tournament', games: '' }, /enter one game per line/);
  err(id, { ra: '99' }, /at least 100/);
  err(id, { k: '0' }, /at least 1/);
  assert.equal(run(tool(id), { mode: 'game', games: '' }).ok, true); // the games box may stay empty for a single game
});

// ---- VDOT ----

test('VDOT: 5 km in 25:00 gives 38.3 and the oxygen-cost curve is the Daniels–Gilbert one', () => {
  near(vdot(5000, 25 * 60), 38.3, 0.05);
  near(oxygenCost(200), -4.6 + 0.182258 * 200 + 0.000104 * 200 ** 2, 1e-12);
  near(vdot(5000, 25 * 60), (-4.6 + 36.4516 + 4.16) / (0.8 + 0.1894393 * Math.exp(-0.012778 * 25) + 0.2989558 * Math.exp(-0.1932605 * 25)), 1e-9);
  assert.ok(vdot(5000, 1200) > vdot(5000, 1260)); // a faster time is a higher score
  assert.ok(vdot(10000, 2400) > vdot(5000, 1260)); // 10 km in 40:00 beats 5 km in 21:00
});

test('VDOT: equivalent times match published computed tables for VDOT 30, 40, 50 and 60', () => {
  const metres = [1500, 3000, 5000, 10000, 21097.5, 42195];
  const published = {
    30: ['8:30', '17:56', '30:41', '1:03:49', '2:21:17', '4:49:49'],
    40: ['6:35', '14:02', '24:06', '50:01', '1:50:54', '3:49:37'],
    50: ['5:24', '11:33', '19:56', '41:20', '1:31:31', '3:10:40'],
    60: ['4:35', '9:50', '17:03', '35:22', '1:18:09', '2:43:22'],
  };
  for (const [score, times] of Object.entries(published)) {
    times.forEach((t, i) => near(equivalentSeconds(Number(score), metres[i]), parseClock(t), 1, `VDOT ${score}, ${metres[i]} m`));
  }
});

test('VDOT: equivalent time inverts the score, for any distance', () => {
  for (const score of [20, 38.3, 55, 85, 100]) {
    for (const d of [800, 1500, 5000, 21097.5, 42195, 100000]) near(vdot(d, equivalentSeconds(score, d)), score, 1e-9);
  }
});

test('VDOT: training paces match published values (easy 62–70 %, threshold 88 %, interval 98 %, repetition 105 %)', () => {
  const secs = parseClock;
  for (const [score, easyFast, easySlow, marathon, threshold, interval, rep400] of [
    [40, '6:07', '6:44', '5:27', '5:06', '4:41', '1:47'],
    [50, '5:07', '5:38', '4:31', '4:15', '3:55', '1:28'], // threshold near 4:15 per km at VDOT 50
    [60, '4:25', '4:52', '3:52', '3:40', '3:23', '1:15'],
  ]) {
    near(paceSecondsPerKm(score, 0.7), secs(easyFast), 1);
    near(paceSecondsPerKm(score, 0.62), secs(easySlow), 1);
    near(equivalentSeconds(score, 42195) / 42.195, secs(marathon), 1);
    near(paceSecondsPerKm(score, 0.88), secs(threshold), 1);
    near(paceSecondsPerKm(score, 0.98), secs(interval), 2);
    near(paceSecondsPerKm(score, 1.05) * 0.4, secs(rep400), 2);
  }
  for (const f of [0.62, 0.88, 1.05]) near(oxygenCost(60000 / paceSecondsPerKm(45, f)), f * 45, 1e-9); // the pace gives that share of VDOT
});

test('VDOT clock helpers', () => {
  assert.equal(parseClock('25:00'), 1500);
  assert.equal(parseClock('1:45:30'), 6330);
  assert.equal(parseClock(' 24:59.4 '), 1499.4);
  assert.equal(parseClock('125:30'), 7530);
  assert.equal(parseClock('२५:००'), 1500);
  for (const bad of ['', 'abc', '25', '25:60', '1:75:00', ':30', '25:', '1:2:3:4', '-5:00', '25:00 min']) throwsUser(() => parseClock(bad, 'Race time'), /^Race time: /);
  throwsUser(() => parseClock('0:00'), /more than zero/);
  throwsUser(() => parseClock('25:00:00'), /at most 24 hours/);
  assert.equal(formatClock(255), '4:15');
  assert.equal(formatClock(59.6), '1:00');
  assert.equal(formatClock(3599.6), '1:00:00');
  assert.equal(formatClock(3661), '1:01:01');
  assert.equal(formatClock(11440), '3:10:40');
});

test('VDOT tool: defaults', () => {
  const id = 'vdot-training-paces-calculator';
  const o = out(id, {});
  near(o.rows[0].value, 38.3, 0.05);
  assert.equal(o.rows[0].label, 'VDOT');
  assert.equal(o.rows[0].hint, '5 km in 25:00, 5:00 per km');
  assert.equal(val(id, {}, 'Equivalent 5 km'), '25:00');
  assert.deepEqual(o.rows.slice(1).map((r) => r.label), ['Equivalent 1500 m', 'Equivalent 1 mile', 'Equivalent 3 km', 'Equivalent 5 km', 'Equivalent 10 km', 'Equivalent Half marathon', 'Equivalent Marathon']);
  const secs = (label) => parseClock(val(id, {}, label));
  assert.ok(secs('Equivalent 10 km') > 2 * 1500 && secs('Equivalent 10 km') < 2.2 * 1500); // a little over twice the 5 km time
  assert.ok(secs('Equivalent 1500 m') < secs('Equivalent 1 mile') && secs('Equivalent 1 mile') < secs('Equivalent 3 km'));
  assert.ok(secs('Equivalent Half marathon') > 2 * secs('Equivalent 10 km') && secs('Equivalent Marathon') > 2 * secs('Equivalent Half marathon'));
  assert.deepEqual(o.table.head, ['Training pace', 'Intensity (% of VDOT)', 'Per km', 'Per mile', 'Speed (km/h)', '400 m']);
  assert.deepEqual(o.table.rows.map((r) => r[0]), ['Easy', 'Marathon', 'Threshold', 'Interval', 'Repetition']);
  assert.equal(o.table.rows[0][1], '62–70%');
  assert.equal(o.table.rows[2][1], '88%');
  assert.match(o.table.rows[1][1], /^about (7\d|8\d)%$/);
  assert.equal(o.note, undefined);
});

test('VDOT tool: paces are ordered and consistent between per km, per mile and speed', () => {
  const id = 'vdot-training-paces-calculator';
  const { table } = out(id, { time: '19:57' }); // VDOT 50: threshold about 4:15 per km
  const firstPace = (cell) => parseClock(cell.split('–')[0]);
  const perKm = table.rows.map((r) => firstPace(r[2]));
  assert.ok(perKm[0] > perKm[1] && perKm[1] > perKm[2] && perKm[2] > perKm[3] && perKm[3] > perKm[4], 'easy is slowest, repetition fastest');
  near(perKm[2], 255, 2);
  assert.match(table.rows[0][2], /^5:0\d–5:3\d$/);
  assert.match(table.rows[0][3], /^\d:\d\d–\d+:\d\d$/);
  table.rows.forEach((r) => {
    near(firstPace(r[3]) / 1.609344, firstPace(r[2]), 1);
    near(3600 / Number(r[4].split('–').at(-1)), firstPace(r[2]), 2);
    near(parseClock(r[5].split('–')[0]), firstPace(r[2]) * 0.4, 1);
  });
  assert.match(table.rows[0][4], /^\d+\.\d–\d+\.\d$/); // the speed range runs from slow to fast
});

test('VDOT tool: other distances, custom distance, editable intensities and the model range', () => {
  const id = 'vdot-training-paces-calculator';
  assert.equal(row(id, { dist: '10000', time: '50:00' }, 'VDOT').hint, '10 km in 50:00, 5:00 per km');
  assert.equal(val(id, { dist: '10000', time: '50:00' }, 'Equivalent 10 km'), '50:00');
  assert.equal(val(id, { dist: '42195', time: '3:30:00' }, 'Equivalent Marathon'), '3:30:00');
  assert.equal(val(id, { dist: '1609.344', time: '6:30' }, 'Equivalent 1 mile'), '6:30');
  assert.equal(row(id, { dist: 'custom', custom: '8', time: '40:00' }, 'VDOT').hint, '8 km in 40:00, 5:00 per km');
  near(val(id, { dist: 'custom', custom: '5', time: '25:00' }, 'VDOT'), 38.3, 0.05);
  const hard = out(id, { pt: '90' }).table.rows[2][2];
  assert.ok(parseClock(hard) < parseClock(out(id, {}).table.rows[2][2])); // a higher threshold intensity is a faster pace
  assert.equal(out(id, { pel: '60', peh: '75' }).table.rows[0][1], '60–75%');
  assert.equal(out(id, { dist: 'custom', custom: '0.8', time: '2:30' }).note?.startsWith('A race of 2:30'), true); // under 3.5 minutes
  assert.match(out(id, { dist: '42195', time: '5:30:00' }).note, /^A race of 5:30:00 is outside/);
});

test('VDOT tool: invalid input is rejected with a clear message', () => {
  const id = 'vdot-training-paces-calculator';
  err(id, { time: 'abc' }, /^Race time: write the time as 25:00/);
  err(id, { time: '25:75' }, /^Race time: minutes and seconds must be below 60/);
  err(id, { time: '0:00' }, /^Race time: the time must be more than zero/);
  err(id, { time: '5:00' }, /^Race time: this result gives a VDOT of \d+(\.\d)?, outside 15 to 100/); // 5 km in 5 minutes
  err(id, { time: '5:00:00' }, /^Race time: this result gives a VDOT of -?\d+(\.\d)?, outside 15 to 100/);
  err(id, { dist: 'custom', custom: '' }, /^Custom distance: enter the distance in km/);
  err(id, { custom: '0.5' }, /^Custom distance must be at least 0\.8/);
  err(id, { pel: '70', peh: '62' }, /^Easy pace, fast end: it must not be below the slow end/);
  err(id, { pt: '200' }, /at most 110/);
  assert.equal(run(tool(id), { custom: '' }).ok, true); // the custom distance may stay empty for a standard race
});
