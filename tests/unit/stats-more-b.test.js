import { test } from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/stats-more-b.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run, defaults } from '../../site/src/core/engine.js';
import { parsePairs, forecastMetrics, MAX_PERIODS as MAX_PAIRS } from '../../site/src/lib/stats-forecast.js';
import { parseSlices, pieSlices, fractionText, splitResponses, frequencyTable, crosstab, MAX_SLICES, MAX_RESPONSES, MAX_CROSS, MAX_CATEGORIES } from '../../site/src/lib/stats-tally.js';
import {
  oddsText, parseBag, parseBagEvent, bagOutcomes, bagBreakdown, CARD_EVENTS, RANKS, SUITS, DECK_SIZE, cardGrid, deckOutcomes, coinBreakdown, MAX_COLOURS, MAX_BALLS,
} from '../../site/src/lib/stats-draws.js';

const tool = (id) => tools.find((t) => t.id === id) ?? assert.fail(`missing tool ${id}`);
const out = (id, raw = {}) => {
  const t = tool(id), r = run(t, { ...defaults(t), ...raw });
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const row = (o, label) => (o.rows.find((x) => x.label.startsWith(label)) ?? assert.fail(`no row "${label}" in ${o.rows.map((x) => x.label).join(' | ')}`)).value;
const hint = (o, label) => (o.rows.find((x) => x.label.startsWith(label)) ?? assert.fail(`no row "${label}"`)).hint;
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b} (tolerance ${tol})`);
const err = (id, raw, pattern) => {
  const t = tool(id), r = run(t, { ...defaults(t), ...raw });
  assert.equal(r.ok, false, `${id} should be rejected`);
  if (pattern) assert.match(r.error, pattern);
};

test('stats-more-b tools sit in declared Statistics topics', () => {
  const topics = CATEGORY_BY_ID.stats.topics;
  for (const t of tools) assert.ok(topics.includes(t.group), `${t.id}: "${t.group}" is not a stats topic`);
  const groups = { 'forecast-error-metrics': 'Time series', 'pie-chart-angles-calculator': 'Descriptive statistics', 'categorical-frequency-crosstab': 'Descriptive statistics', 'bag-cards-probability-calculator': 'Probability and counting' };
  for (const [id, group] of Object.entries(groups)) assert.equal(tool(id).group, group, id);
});

// ---------- forecast-error-metrics ----------

const FORECAST = 'forecast-error-metrics';
// Heizer and Render, Operations Management: grain unloaded at a port, exponential smoothing forecasts with α = 0.10
const GRAIN = [[180, 175], [168, 175.5], [159, 174.75], [175, 173.18], [190, 173.36], [205, 175.02], [180, 178.02], [182, 178.22]];
const grainPairs = GRAIN.map(([actual, forecast], i) => ({ label: `Q${i + 1}`, actual, forecast }));
const pairText = (pairs) => pairs.map(([a, f]) => `${a}, ${f}`).join('\n');

test('forecast library: parsePairs reads actual and forecast with an optional period label', () => {
  assert.deepEqual(parsePairs('Jan, 120, 115\n130 126\nQ1 FY24; 140; 150'), [
    { label: 'Jan', actual: 120, forecast: 115 },
    { label: 'Period 2', actual: 130, forecast: 126 },
    { label: 'Q1 FY24', actual: 140, forecast: 150 },
  ]);
  assert.equal(parsePairs('2021, 5, 6\n2022, 7, 8\n2023, 9, 10')[0].label, '2021');
  assert.deepEqual(parsePairs('-5, 2.5\n1e2, 0\n0, 0').map((p) => [p.actual, p.forecast]), [[-5, 2.5], [100, 0], [0, 0]]);
  assert.throws(() => parsePairs('1, 2\n3, 4'), /at least 3 periods/);
  assert.throws(() => parsePairs('1, 2\n3, 4\n5'), /Line 3 \("5"\)/);
  assert.throws(() => parsePairs('1, 2\n3, x\n5, 6'), /Line 2/);
  assert.throws(() => parsePairs('Actual, Forecast\n1, 2\n3, 4'), /Line 1/);
  assert.equal(parsePairs(Array.from({ length: MAX_PAIRS }, () => '1, 2').join('\n')).length, 500);
  assert.throws(() => parsePairs(Array.from({ length: MAX_PAIRS + 1 }, () => '1, 2').join('\n')), /At most 500 periods/);
});

test('forecast library: the grain example gives MAD 10.31, MSE 190.8, RMSE 13.81 and MAPE 5.59%', () => {
  const m = forecastMetrics(grainPairs, 4);
  near(m.mad * 8, 82.45, 1e-9);
  near(m.mad, 10.31, 5e-3);
  near(m.mse, 190.8, 0.05);
  near(m.rmse, Math.sqrt(m.mse), 1e-12);
  near(m.rmse, 13.81, 5e-3);
  near(m.mape.value, 5.59, 5e-3);
  assert.equal(m.mape.used, 8);
  near(m.bias, 35.95 / 8, 1e-9);
  near(m.final.signal, 35.95 / (82.45 / 8), 1e-9);
  near(m.final.signal, 3.49, 5e-3);
  assert.equal(m.n, 8);
});

test('forecast library: running MAD and tracking signal follow ΣE ÷ MAD period by period', () => {
  const m = forecastMetrics([[10, 8], [14, 10], [9, 10], [20, 20]].map(([actual, forecast], i) => ({ label: `P${i + 1}`, actual, forecast })), 4);
  assert.deepEqual(m.rows.map((r) => r.error), [2, 4, -1, 0]);
  assert.deepEqual(m.rows.map((r) => r.cum), [2, 6, 5, 5]);
  [2, 3, 7 / 3, 7 / 4].forEach((mad, i) => near(m.rows[i].mad, mad, 1e-12));
  [1, 2, 5 / (7 / 3), 5 / (7 / 4)].forEach((ts, i) => near(m.rows[i].signal, ts, 1e-12));
  near(m.worst.signal, 5 / (7 / 4), 1e-12);
  assert.equal(m.worst.label, 'P4');
  assert.deepEqual(m.rows.map((r) => r.squared), [4, 16, 1, 0]);
});

test('forecast library: a steady bias drives the tracking signal up by one each period and the alarm is strict', () => {
  const biased = Array.from({ length: 6 }, (_, i) => ({ label: `P${i + 1}`, actual: 103 + i, forecast: 100 + i }));
  const m = forecastMetrics(biased, 4);
  m.rows.forEach((r, i) => near(r.signal, i + 1, 1e-12));
  assert.deepEqual(m.rows.map((r) => r.alarm), [false, false, false, false, true, true]);
  assert.equal(forecastMetrics(biased, 6).rows.some((r) => r.alarm), false, 'a signal equal to the limit is not an alarm');
  assert.equal(forecastMetrics(biased, 0).rows.every((r) => r.alarm), true);
});

test('forecast library: MASE scales MAD by the naive previous-actual error, sMAPE and MAPE follow their definitions', () => {
  const pairs = [[10, 9], [12, 13], [15, 14], [11, 12]].map(([actual, forecast], i) => ({ label: `P${i + 1}`, actual, forecast }));
  const m = forecastMetrics(pairs, 4);
  near(m.mase, 1 / ((2 + 3 + 4) / 3), 1e-12);
  near(m.smape.value, (100 / 4) * (2 / 19 + 2 / 25 + 2 / 29 + 2 / 23), 1e-9);
  near(m.mape.value, (100 / 4) * (1 / 10 + 1 / 12 + 1 / 15 + 1 / 11), 1e-9);
  assert.equal(forecastMetrics([100, 100, 100].map((actual) => ({ label: '', actual, forecast: 90 })), 4).mase, null);
  near(forecastMetrics([{ actual: 100, forecast: 110 }, { actual: 100, forecast: 100 }, { actual: 100, forecast: 90 }], 4).smape.value, (100 / 3) * (20 / 210 + 0 + 20 / 190), 1e-9);
});

test('forecast library: zero actuals leave MAPE out, double zeros leave sMAPE out, and perfect forecasts have no signal', () => {
  const zeros = forecastMetrics([[0, 3], [0, 0], [5, 4], [6, 6]].map(([actual, forecast]) => ({ label: '', actual, forecast })), 4);
  near(zeros.mape.value, 10, 1e-12);
  assert.equal(zeros.mape.used, 2);
  assert.equal(zeros.smape.used, 3);
  near(zeros.smape.value, (100 / 3) * (2 + 2 / 9 + 0), 1e-9);
  assert.equal(zeros.rows[0].pct, null);
  const none = forecastMetrics([[0, 1], [0, 2], [0, 3]].map(([actual, forecast]) => ({ label: '', actual, forecast })), 4);
  assert.equal(none.mape, null);
  const perfect = forecastMetrics([[5, 5], [6, 6], [8, 8]].map(([actual, forecast]) => ({ label: '', actual, forecast })), 4);
  assert.deepEqual([perfect.mad, perfect.mse, perfect.bias, perfect.final.signal, perfect.mase], [0, 0, 0, 0, 0]);
  assert.equal(perfect.mape.value, 0);
});

test('forecast-error-metrics: the default gives bias 1.4, MAD 5.0, RMSE 5.12, MAPE 3.50% and a final tracking signal of 2.8', () => {
  const o = out(FORECAST);
  assert.equal(o.rows[0].label, 'MAD (mean absolute deviation)');
  assert.equal(row(o, 'MAD'), 5);
  assert.equal(row(o, 'Mean error'), 1.4);
  assert.equal(row(o, 'MSE'), 26.2);
  near(row(o, 'RMSE'), 5.1186, 5e-5);
  near(row(o, 'MAPE'), 3.4997, 5e-5);
  near(row(o, 'sMAPE'), 3.5256, 5e-5);
  near(row(o, 'MASE'), 0.9, 1e-9);
  assert.equal(row(o, 'Final tracking signal'), 2.8);
  near(row(o, 'Largest absolute'), 2.9268, 5e-5);
  assert.equal(hint(o, 'Largest absolute'), 'In Aug; 0 of 10 periods outside ±4');
  assert.equal(hint(o, 'Final tracking signal'), 'Inside ±4');
  assert.equal(row(o, 'Periods'), 10);
  assert.match(hint(o, 'Mean error'), /forecasts too low/);
  assert.equal(o.rows.find((r) => r.label === 'MAPE').unit, '%');
});

test('forecast-error-metrics: the table has one row per period with the running measures', () => {
  const o = out(FORECAST);
  assert.equal(o.table.head.length, 11);
  assert.deepEqual(o.table.head.slice(0, 4), ['Period', 'Actual', 'Forecast', 'Error']);
  assert.equal(o.table.rows.length, 10);
  assert.deepEqual(o.table.rows[0].slice(0, 6), ['Jan', 120, 115, 5, 5, 25]);
  near(o.table.rows[0][6], 100 * 5 / 120, 1e-9);
  assert.deepEqual(o.table.rows[0].slice(7), [5, 5, 1, 'OK']);
  assert.deepEqual(o.table.rows[2].slice(0, 6), ['Mar', 134, 140, -6, 6, 36]);
  near(o.table.rows[2][8], 16 / 3, 1e-12);
  near(o.table.rows[2][9], 0.75, 1e-12);
  assert.equal(o.table.rows.at(-1)[7], 14);
  near(o.table.rows.at(-1)[9], 2.8, 1e-12);
  assert.equal(o.table.fmt.length, 11);
  const total = o.table.rows.reduce((a, r) => a + r[4], 0);
  assert.equal(total, 50);
});

test('forecast-error-metrics: a lower alarm limit flags the periods and the final signal', () => {
  const o = out(FORECAST, { limit: '2' });
  assert.deepEqual(o.table.rows.map((r) => r[10]), ['OK', 'OK', 'OK', 'OK', 'OK', 'Alarm', 'OK', 'Alarm', 'OK', 'Alarm']);
  assert.equal(hint(o, 'Final tracking signal'), 'Outside ±2: the forecast looks biased');
  assert.equal(hint(o, 'Largest absolute'), 'In Aug; 3 of 10 periods outside ±2');
  assert.equal(out(FORECAST, { limit: '0' }).table.rows.filter((r) => r[10] === 'Alarm').length, 10);
  err(FORECAST, { limit: '-1' }, /at least 0/);
});

test('forecast-error-metrics: zero actuals, constant actuals and negative bias are explained', () => {
  const zeros = out(FORECAST, { pairs: pairText([[0, 3], [0, 0], [5, 4], [6, 6]]) });
  assert.equal(row(zeros, 'MAPE'), 10);
  assert.equal(hint(zeros, 'MAPE'), '2 periods with an actual of 0 left out');
  assert.equal(hint(zeros, 'sMAPE'), '1 period with actual and forecast both 0 left out');
  assert.deepEqual(zeros.table.rows[0].slice(0, 7), ['Period 1', 0, 3, -3, 3, 9, '—']);
  assert.match(hint(zeros, 'Mean error'), /forecasts too high/);
  const flat = out(FORECAST, { pairs: pairText([[100, 90], [100, 95], [100, 110]]) });
  assert.equal(row(flat, 'MASE'), 'Not defined');
  const none = out(FORECAST, { pairs: pairText([[0, 1], [0, 2], [0, 3]]) });
  assert.equal(row(none, 'MAPE'), 'Not defined');
  assert.equal(hint(none, 'MAPE'), 'Every actual is 0');
  const perfect = out(FORECAST, { pairs: pairText([[5, 5], [6, 6], [8, 8]]) });
  assert.equal(row(perfect, 'MAD'), 0);
  assert.equal(hint(perfect, 'Mean error'), 'No bias');
  assert.equal(row(perfect, 'Final tracking signal'), 0);
});

test('forecast-error-metrics: bad input is rejected with the line number', () => {
  err(FORECAST, { pairs: '1, 2\n3, 4' }, /at least 3 periods/);
  err(FORECAST, { pairs: '1, 2\n3, 4\n5, six' }, /Line 3/);
  err(FORECAST, { pairs: 'abc' }, /at least 3 periods/);
});

// ---------- pie-chart-angles-calculator ----------

const PIE = 'pie-chart-angles-calculator';

test('pie library: parseSlices reads labels and non-negative values', () => {
  assert.deepEqual(parseSlices('Rent, 12000\nFood 8000\nSavings: 6,000'), [
    { label: 'Rent', value: 12000 }, { label: 'Food', value: 8000 }, { label: 'Savings', value: 6000 },
  ]);
  assert.deepEqual(parseSlices('Maths, 108°\n45 °'), [{ label: 'Maths', value: 108 }, { label: 'Category 2', value: 45 }]);
  assert.deepEqual(parseSlices('Other expenses, 5%\nTravel, 0'), [{ label: 'Other expenses', value: 5 }, { label: 'Travel', value: 0 }]);
  assert.throws(() => parseSlices('Rent, 12000'), /at least 2 categories/);
  assert.throws(() => parseSlices('Rent, 12000\nFood, -5'), /Line 2 \("Food, -5"\).*negative/);
  assert.throws(() => parseSlices('Category, Value\nRent, 5'), /Line 1/);
  assert.equal(parseSlices(Array.from({ length: MAX_SLICES }, (_, i) => `C${i}, 1`).join('\n')).length, 30);
  assert.throws(() => parseSlices(Array.from({ length: MAX_SLICES + 1 }, (_, i) => `C${i}, 1`).join('\n')), /At most 30 categories/);
});

test('pie library: fractions of the circle are reduced and cope with decimals', () => {
  assert.equal(fractionText(12000, 30000), '2/5');
  assert.equal(fractionText(8000, 30000), '4/15');
  assert.equal(fractionText(0, 5), '0');
  assert.equal(fractionText(5, 5), '1');
  assert.equal(fractionText(12.5, 50), '1/4');
  assert.equal(fractionText(0.1, 0.3), '1/3');
  assert.equal(fractionText(144, 360), '2/5');
  assert.equal(fractionText(7, 7.5), '14/15');
  assert.equal(fractionText(1e-7, 1), '—');
  assert.equal(fractionText(1e16, 3e16), '—');
});

test('pie library: angle = value ÷ total × 360 and 1% is 3.6°', () => {
  const p = pieSlices([20, 30, 10, 25, 15].map((value, i) => ({ label: `C${i}`, value })), 'values', 1);
  assert.deepEqual(p.rows.map((r) => r.angle), [72, 108, 36, 90, 54]);
  assert.deepEqual(p.rows.map((r) => r.pct), [20, 30, 10, 25, 15]);
  assert.equal(p.total, 100);
  assert.equal(p.listed, 360);
  const thirds = pieSlices([{ label: 'a', value: 1 }, { label: 'b', value: 1 }, { label: 'c', value: 1 }], 'values', 1);
  thirds.rows.forEach((r) => { near(r.angle, 120, 1e-12); near(r.pct, 100 / 3, 1e-12); assert.equal(r.fraction, '1/3'); });
  near(pieSlices([{ label: 'a', value: 1 }, { label: 'b', value: 99 }], 'values', 1).rows[0].angle, 3.6, 1e-12);
});

test('pie library: angles turn back into values of the total', () => {
  const p = pieSlices([108, 90, 72, 45].map((value, i) => ({ label: `C${i}`, value })), 'angles', 1200);
  assert.deepEqual(p.rows.map((r) => r.value), [360, 300, 240, 150]);
  assert.deepEqual(p.rows.map((r) => r.pct), [30, 25, 20, 12.5]);
  assert.deepEqual(p.rows.map((r) => r.fraction), ['3/10', '1/4', '1/5', '1/8']);
  assert.equal(p.total, 1200);
  assert.equal(p.listed, 315);
  assert.throws(() => pieSlices([{ label: 'a', value: 200 }, { label: 'b', value: 161 }], 'angles', 100), /add up to 361°/);
  assert.throws(() => pieSlices([{ label: 'a', value: 0 }, { label: 'b', value: 0 }], 'angles', 100), /more than 0/);
  assert.throws(() => pieSlices([{ label: 'a', value: 0 }, { label: 'b', value: 0 }], 'values', 100), /more than 0/);
  assert.equal(pieSlices([{ label: 'a', value: 180 }, { label: 'b', value: 180 }], 'angles', 10).listed, 360);
});

test('pie-chart-angles-calculator: the default budget gives 40%, 26.67%, 13.33%, 20% and 144°, 96°, 48°, 72°', () => {
  const o = out(PIE);
  assert.equal(row(o, 'Total'), 30000);
  assert.equal(row(o, 'Largest category'), 'Rent');
  assert.equal(hint(o, 'Largest category'), '40% of the total, central angle 144°');
  assert.deepEqual(o.table.head, ['Category', 'Value', '% of total', 'Central angle (°)', 'Fraction of the circle']);
  assert.deepEqual(o.table.rows.map((r) => r[0]), ['Rent', 'Food', 'Travel', 'Savings', 'Total']);
  [40, 100 * 8 / 30, 100 * 4 / 30, 20].forEach((pct, i) => near(o.table.rows[i][2], pct, 1e-9));
  [144, 96, 48, 72].forEach((angle, i) => near(o.table.rows[i][3], angle, 1e-9));
  assert.deepEqual(o.table.rows.map((r) => r[4]), ['2/5', '4/15', '2/15', '1/5', '1']);
  assert.deepEqual(o.table.rows.at(-1).slice(0, 2), ['Total', 30000]);
  near(o.table.rows.at(-1)[2], 100, 1e-9);
  assert.equal(o.table.rows.at(-1)[3], 360);
  assert.deepEqual(o.table.fmt, ['raw', 'num', 2, 2, 'raw']);
  assert.equal(out(PIE, { total: '5' }).table.rows[0][1], 12000, 'the total box is only used for angles → values');
});

test('pie-chart-angles-calculator: angles → values uses the total and says when the circle is not complete', () => {
  const data = 'Maths, 108\nScience, 90\nEnglish, 72\nHindi, 45';
  const o = out(PIE, { mode: 'angles', data, total: '1200' });
  assert.equal(row(o, 'Total'), 1200);
  assert.equal(row(o, 'Largest category'), 'Maths');
  assert.deepEqual(o.table.rows.slice(0, 4).map((r) => r[1]), [360, 300, 240, 150]);
  assert.deepEqual(o.table.rows.slice(0, 4).map((r) => r[3]), [108, 90, 72, 45]);
  assert.equal(o.table.rows.at(-1)[0], 'Listed total');
  assert.equal(o.table.rows.at(-1)[1], 1050);
  assert.equal(o.table.rows.at(-1)[4], '7/8');
  assert.match(o.note, /add up to 315°, so 45° of the circle is not listed/);
  const full = out(PIE, { mode: 'angles', data: 'A, 90\nB, 270', total: '400' });
  assert.equal(full.table.rows.at(-1)[0], 'Total');
  assert.doesNotMatch(full.note, /not listed/);
  assert.deepEqual(full.table.rows.slice(0, 2).map((r) => r[1]), [100, 300]);
  err(PIE, { mode: 'angles' }, /more than a full circle/);
  err(PIE, { mode: 'angles', data: 'A, 90\nB, 90', total: '0' }, /greater than 0/);
});

test('pie-chart-angles-calculator: ties, zero values, decimals and bad lines', () => {
  assert.equal(row(out(PIE, { data: 'A, 10\nB, 10\nC, 5' }), 'Largest category'), 'A and B');
  const zero = out(PIE, { data: 'A, 0\nB, 5' });
  assert.deepEqual(zero.table.rows[0].slice(1), [0, 0, 0, '0']);
  assert.deepEqual(zero.table.rows[1].slice(1), [5, 100, 360, '1']);
  const dec = out(PIE, { data: 'A, 12.5\nB, 25\nC, 12.5' });
  assert.deepEqual(dec.table.rows.map((r) => r[4]), ['1/4', '1/2', '1/4', '1']);
  assert.equal(dec.table.rows[1][3], 180);
  err(PIE, { data: 'A, 0\nB, 0' }, /more than 0/);
  err(PIE, { data: 'A, 5' }, /at least 2 categories/);
  err(PIE, { data: 'A, 5\nB, x' }, /Line 2/);
});

// ---------- categorical-frequency-crosstab ----------

const FREQ = 'categorical-frequency-crosstab';
const OPTS = { caseSensitive: false, sort: 'count' };
const grid = (cells) => cells.flatMap((r, i) => r.flatMap((count, j) => Array.from({ length: count }, () => [`r${i + 1}`, `c${j + 1}`])));
const lists = (cells) => [grid(cells).map((p) => p[0]), grid(cells).map((p) => p[1])];

test('tally library: responses are split at lines, tabs and commas and blanks keep their place', () => {
  assert.deepEqual(splitResponses('a, b\nc\td'), ['a', 'b', 'c', 'd']);
  assert.deepEqual(splitResponses('\n a ,, b \r\n c\n'), ['a', '', 'b', 'c']);
  assert.deepEqual(splitResponses('   '), []);
  assert.deepEqual(splitResponses('Strongly agree, Agree'), ['Strongly agree', 'Agree']);
  assert.equal(splitResponses(Array.from({ length: MAX_RESPONSES }, () => 'x').join(',')).length, 2000);
  assert.throws(() => splitResponses(Array.from({ length: MAX_RESPONSES + 1 }, () => 'x').join(',')), /At most 2000 responses/);
});

test('tally library: frequency table counts, percentages, cumulative percentages and pie angles', () => {
  const f = frequencyTable(splitResponses('Yes, No, Yes, Maybe, Yes, No, Yes, Yes, Maybe, No, Yes, Yes'), OPTS);
  assert.deepEqual(f.rows.map((r) => [r.label, r.count]), [['Yes', 7], ['No', 3], ['Maybe', 2]]);
  near(f.rows[0].pct, 58.3333, 5e-5);
  near(f.rows[0].angle, 210, 1e-9);
  assert.deepEqual(f.rows.map((r) => r.angle), [210, 90, 60]);
  near(f.rows[1].cumPct, 100 * 10 / 12, 1e-9);
  near(f.rows[2].cumPct, 100, 1e-9);
  assert.deepEqual([f.n, f.distinct, f.top, f.modes, f.blanks], [12, 3, 7, ['Yes'], 0]);
});

test('tally library: case folding keeps the first spelling and the three orders differ', () => {
  const answers = ['yes', 'No', 'Yes', 'no', 'YES', 'Maybe'];
  const folded = frequencyTable(answers, OPTS);
  assert.deepEqual(folded.rows.map((r) => [r.label, r.count]), [['yes', 3], ['No', 2], ['Maybe', 1]]);
  const exact = frequencyTable(answers, { caseSensitive: true, sort: 'first' });
  assert.deepEqual(exact.rows.map((r) => r.label), ['yes', 'No', 'Yes', 'no', 'YES', 'Maybe']);
  assert.deepEqual(frequencyTable(['b', 'a', 'c', 'a', 'c', 'c'], { caseSensitive: false, sort: 'count' }).rows.map((r) => r.label), ['c', 'a', 'b']);
  assert.deepEqual(frequencyTable(['b', 'a', 'c', 'a', 'c', 'c'], { caseSensitive: false, sort: 'first' }).rows.map((r) => r.label), ['b', 'a', 'c']);
  assert.deepEqual(frequencyTable(['b', 'a', 'c', 'a', 'c', 'c'], { caseSensitive: false, sort: 'alpha' }).rows.map((r) => r.label), ['a', 'b', 'c']);
  assert.deepEqual(frequencyTable(['10', '2', '1', '2'], { caseSensitive: false, sort: 'alpha' }).rows.map((r) => r.label), ['1', '2', '10']);
  assert.deepEqual(frequencyTable(['b', 'a', 'b', 'a', 'c'], OPTS).modes, ['b', 'a']);
});

test('tally library: blanks are skipped and impossible tables are refused', () => {
  const f = frequencyTable(['a', '', 'b', 'a', ''], OPTS);
  assert.deepEqual([f.n, f.blanks], [3, 2]);
  assert.throws(() => frequencyTable(['a', '', ''], OPTS), /at least 2 responses/);
  assert.throws(() => frequencyTable([], OPTS), /at least 2 responses/);
  assert.equal(frequencyTable(Array.from({ length: MAX_CATEGORIES }, (_, i) => `v${i}`), OPTS).distinct, 200);
  assert.throws(() => frequencyTable(Array.from({ length: MAX_CATEGORIES + 1 }, (_, i) => `v${i}`), OPTS), /201 different answers.*frequency distribution table/);
});

test('tally library: a 2 × 2 table [[7, 3], [3, 7]] has χ² = 3.2, p = 0.0736 and Cramér\'s V = 0.4', () => {
  const [a, b] = lists([[7, 3], [3, 7]]);
  const ct = crosstab(a, b, OPTS);
  assert.deepEqual(ct.counts, [[7, 3], [3, 7]]);
  assert.deepEqual([ct.rowTotals, ct.colTotals, ct.n, ct.df, ct.small, ct.dropped], [[10, 10], [10, 10], 20, 1, 0, 0]);
  assert.deepEqual(ct.expected, [[5, 5], [5, 5]]);
  near(ct.chi, 3.2, 1e-12);
  near(ct.p, 0.07364, 5e-6);
  near(ct.v, 0.4, 1e-12);
});

test('tally library: known χ² values, closed-form p-values and V = 1 for perfect association', () => {
  const [a, b] = lists([[30, 20, 10], [10, 20, 30]]);
  const ct = crosstab(a, b, OPTS);
  near(ct.chi, 20, 1e-12);
  assert.equal(ct.df, 2);
  near(ct.p, Math.exp(-10), 1e-12);
  near(ct.v, Math.sqrt(20 / 120), 1e-12);
  const [c, d] = lists([[20, 30], [30, 20]]);
  const even = crosstab(c, d, OPTS);
  near(even.chi, 4, 1e-12);
  near(even.p, 0.0455003, 1e-6);
  const [e, f] = lists([[2, 0, 0], [0, 2, 0], [0, 0, 2]]);
  const perfect = crosstab(e, f, OPTS);
  near(perfect.chi, 12, 1e-12);
  assert.equal(perfect.df, 4);
  near(perfect.v, 1, 1e-12);
  const [g, h] = lists([[1, 2], [3, 1]]);
  assert.equal(crosstab(g, h, OPTS).small, 4, 'every expected count is below 5');
});

test('tally library: cross-tabulation pairs answers by position, drops blanks and checks the shape', () => {
  const ct = crosstab(['a', 'b', '', 'a'], ['x', 'y', 'x', ''], OPTS);
  assert.deepEqual([ct.n, ct.dropped, ct.rows, ct.cols], [2, 2, ['a', 'b'], ['x', 'y']]);
  near(ct.chi, 2, 1e-12);
  near(ct.v, 1, 1e-12);
  const folded = crosstab(['Yes', 'yes', 'No', 'no'], ['A', 'a', 'B', 'b'], OPTS);
  assert.deepEqual([folded.rows, folded.cols, folded.counts], [['Yes', 'No'], ['A', 'B'], [[2, 0], [0, 2]]]);
  const sorted = crosstab(['b', 'a', 'a', 'b'], ['y', 'x', 'y', 'x'], { caseSensitive: false, sort: 'alpha' });
  assert.deepEqual([sorted.rows, sorted.cols], [['a', 'b'], ['x', 'y']]);
  assert.throws(() => crosstab(['a', 'b'], ['x'], OPTS), /same number of responses \(2 and 1\)/);
  assert.throws(() => crosstab(['a', 'a', 'b'], ['x', 'y', 'x'].map(() => 'x'), OPTS), /at least 2 different answers/);
  assert.throws(() => crosstab(['a', ''], ['', 'x'], OPTS), /At least 2 complete pairs/);
  const many = Array.from({ length: MAX_CROSS + 1 }, (_, i) => `k${i}`);
  assert.throws(() => crosstab(many, many.map((_, i) => (i % 2 ? 'x' : 'y')), OPTS), /at most 12 categories/);
  assert.equal(crosstab(many.slice(0, MAX_CROSS), many.slice(0, MAX_CROSS).map((_, i) => (i % 2 ? 'x' : 'y')), OPTS).rows.length, 12);
});

test('categorical-frequency-crosstab: the default responses give Yes 7 (58.3%, 210°), No 3, Maybe 2', () => {
  const o = out(FREQ);
  assert.equal(row(o, 'Mode'), 'Yes');
  assert.equal(hint(o, 'Mode'), '7 of 12 responses (58.33%)');
  assert.equal(row(o, 'Distinct values'), 3);
  assert.equal(row(o, 'Responses counted'), 12);
  assert.deepEqual(o.table.head, ['Category', 'Count', '%', 'Cumulative %', 'Pie angle (°)']);
  assert.deepEqual(o.table.rows.map((r) => r.slice(0, 2)), [['Yes', 7], ['No', 3], ['Maybe', 2], ['Total', 12]]);
  assert.deepEqual(o.table.rows.map((r) => r[4]), [210, 90, 60, 360]);
  near(o.table.rows[0][2], 58.3333, 5e-5);
  near(o.table.rows[1][3], 83.3333, 5e-5);
  assert.deepEqual(o.table.rows.at(-1), ['Total', 12, 100, 100, 360]);
  assert.deepEqual(o.table.fmt, ['raw', 'int', 2, 2, 2]);
  assert.match(o.note, /frequency-distribution-table/);
});

test('categorical-frequency-crosstab: case, order, blanks and ties follow the options', () => {
  const data = 'Yes, yes, YES, No, no';
  assert.deepEqual(out(FREQ, { data }).table.rows.slice(0, 2).map((r) => r.slice(0, 2)), [['Yes', 3], ['No', 2]]);
  const exact = out(FREQ, { data, caseSensitive: '1' });
  assert.equal(row(exact, 'Distinct values'), 5);
  assert.equal(row(exact, 'Modes'), 'Yes, yes, YES, No, no');
  assert.equal(row(out(FREQ, { data: 'b, a, c, a, c, c', sort: 'alpha' }), 'Mode'), 'c');
  assert.deepEqual(out(FREQ, { data: 'b\na\nc\na', sort: 'first' }).table.rows.map((r) => r[0]), ['b', 'a', 'c', 'Total']);
  const tie = out(FREQ, { data: 'a, b, a, b, c' });
  assert.equal(tie.rows[0].label, 'Modes (tied)');
  assert.equal(tie.rows[0].value, 'a, b');
  assert.equal(tie.rows[0].hint, '2 of 5 responses each');
  const blank = out(FREQ, { data: 'a,,b,a' });
  assert.equal(row(blank, 'Responses counted'), 3);
  assert.equal(hint(blank, 'Responses counted'), '1 blank entry skipped');
  assert.deepEqual(out(FREQ, { data: '3\n1\n2\n3\n3', sort: 'alpha' }).table.rows.map((r) => r[0]), ['1', '2', '3', 'Total']);
  err(FREQ, { data: 'only' }, /at least 2 responses/);
});

test('categorical-frequency-crosstab: a second list gives the contingency table, χ², p-value and Cramér\'s V', () => {
  const [a, b] = lists([[7, 3], [3, 7]]);
  const o = out(FREQ, { data: a.join(','), data2: b.join('\n') });
  assert.equal(o.rows[0].label, 'Chi-square (χ²)');
  assert.equal(o.rows[0].value, 3.2);
  assert.equal(row(o, 'Degrees of freedom'), 1);
  near(row(o, 'p-value'), 0.07364, 5e-6);
  near(row(o, 'Cramér'), 0.4, 1e-9);
  assert.equal(row(o, 'Paired responses'), 20);
  assert.equal(row(o, 'Cells with an expected count below 5'), '0 of 4');
  assert.deepEqual(o.table.head, ['Row', 'Column', 'Count', 'Expected', 'Row %', 'Column %', '% of total']);
  assert.equal(o.table.rows.length, 9, '(2 + 1) × (2 + 1) cells with the totals');
  assert.deepEqual(o.table.rows[0].slice(0, 4), ['r1', 'c1', 7, 5]);
  near(o.table.rows[0][4], 70, 1e-9);
  near(o.table.rows[0][5], 70, 1e-9);
  near(o.table.rows[0][6], 35, 1e-9);
  assert.deepEqual(o.table.rows[2], ['r1', 'Total', 10, '—', 100, 50, 50]);
  assert.deepEqual(o.table.rows[6], ['Total', 'c1', 10, '—', 50, 100, 50]);
  assert.deepEqual(o.table.rows.at(-1), ['Total', 'Total', 20, '—', 100, 100, 100]);
  assert.doesNotMatch(o.note, /below 5/);
});

test('categorical-frequency-crosstab: small expected counts are warned about and bad lists are explained', () => {
  const [a, b] = lists([[1, 2], [3, 1]]);
  const small = out(FREQ, { data: a.join(','), data2: b.join(',') });
  assert.equal(row(small, 'Cells with an expected count below 5'), '4 of 4');
  assert.match(small.note, /4 of 4 cells \(100%\) have an expected count below 5/);
  assert.match(small.note, /fisher-exact-test/);
  const dropped = out(FREQ, { data: 'a, b, , a, b', data2: 'x, y, x, , y' });
  assert.equal(row(dropped, 'Paired responses'), 3);
  assert.equal(hint(dropped, 'Paired responses'), '2 pairs with a blank answer left out');
  err(FREQ, { data2: 'a, b' }, /same number of responses \(12 and 2\)/);
  err(FREQ, { data: 'a, a, a', data2: 'x, y, x' }, /at least 2 different answers/);
  const big = Array.from({ length: 13 }, (_, i) => `k${i}`).join(',');
  err(FREQ, { data: big, data2: Array.from({ length: 13 }, (_, i) => (i % 2 ? 'x' : 'y')).join(',') }, /at most 12 categories/);
  assert.equal(out(FREQ, { data: 'a, b', data2: ' ' }).table.head[0], 'Category', 'a blank second box means a plain frequency table');
});

// ---------- bag-cards-probability-calculator ----------

const DRAWS = 'bag-cards-probability-calculator';
const NCERT_BAG = 'blue 3, white 2, red 4';
const bagOf = (text) => parseBag(text);
const outcomesOf = (bagText, eventText, draws = 1, withReplacement = false) => {
  const bag = bagOf(bagText);
  return bagOutcomes(bag, parseBagEvent(eventText, bag, draws), withReplacement);
};

test('draws library: odds are in lowest terms', () => {
  assert.equal(oddsText(8, 10), '4 : 1');
  assert.equal(oddsText(1, 52), '1 : 51');
  assert.equal(oddsText(12, 52), '3 : 10');
  assert.equal(oddsText(0, 5), '0 : 1');
  assert.equal(oddsText(5, 5), '1 : 0');
});

test('draws library: parseBag reads colours and counts in several spellings', () => {
  assert.deepEqual(bagOf('red 5, blue 3, green 2').map((b) => [b.name, b.key, b.count]), [['red', 'red', 5], ['blue', 'blue', 3], ['green', 'green', 2]]);
  assert.deepEqual(bagOf('Dark  Blue: 4; red=2\nwhite7').map((b) => [b.name, b.count]), [['Dark Blue', 4], ['red', 2], ['white', 7]]);
  assert.equal(bagOf('red 5, purple 0').at(-1).count, 0);
  assert.equal(bagOf('Red 1').at(0).key, 'red');
  assert.throws(() => bagOf(''), /Enter the balls in the bag/);
  assert.throws(() => bagOf('red 5, red 2'), /"red" appears twice/);
  assert.throws(() => bagOf('red 5, blue'), /"blue" is not a colour with a number of balls/);
  assert.throws(() => bagOf('red 5, 7'), /"7" is not a colour/);
  assert.throws(() => bagOf('red 0, blue 0'), /bag is empty/);
  assert.throws(() => bagOf(`red ${MAX_BALLS + 1}`), /At most 1000000 balls/);
  assert.equal(bagOf(`red ${MAX_BALLS}`)[0].count, MAX_BALLS);
  assert.equal(bagOf(Array.from({ length: MAX_COLOURS }, (_, i) => `c${i} 1`).join(',')).length, MAX_COLOURS);
  assert.throws(() => bagOf(Array.from({ length: MAX_COLOURS + 1 }, (_, i) => `c${i} 1`).join(',')), /At most 12 colours/);
});

test('draws library: events combine colours with "or", invert with "not" and sequence draws with "then"', () => {
  const bag = bagOf('red 5, blue 3, green 2');
  assert.deepEqual([...parseBagEvent('red or blue', bag, 1)[0]].sort(), ['blue', 'red']);
  assert.deepEqual([...parseBagEvent('not green', bag, 1)[0]].sort(), ['blue', 'red']);
  assert.deepEqual([...parseBagEvent('NOT Red or Blue', bag, 1)[0]], ['green']);
  assert.deepEqual(parseBagEvent('red then not red', bag, 2).map((s) => [...s].sort()), [['red'], ['blue', 'green']]);
  assert.deepEqual([...parseBagEvent('  Red  ', bag, 1)[0]], ['red']);
  assert.throws(() => parseBagEvent('purple', bag, 1), /"purple" is not in the bag \(colours: red, blue, green\)/);
  assert.throws(() => parseBagEvent('red and blue', bag, 1), /not in the bag/);
  assert.throws(() => parseBagEvent('red then blue', bag, 1), /set the number of draws to 2/);
  assert.throws(() => parseBagEvent('red', bag, 2), /joined by "then"/);
  assert.throws(() => parseBagEvent('  ', bag, 1), /Type the event/);
  assert.deepEqual([...parseBagEvent('purple', bagOf('red 5, purple 0'), 1)[0]], ['purple']);
});

test('draws library: NCERT box of 3 blue, 2 white and 4 red marbles', () => {
  assert.deepEqual(outcomesOf(NCERT_BAG, 'white'), { favourable: 2, total: 9 });
  assert.deepEqual(outcomesOf(NCERT_BAG, 'blue'), { favourable: 3, total: 9 });
  assert.deepEqual(outcomesOf(NCERT_BAG, 'red'), { favourable: 4, total: 9 });
  assert.deepEqual(outcomesOf(NCERT_BAG, 'not white'), { favourable: 7, total: 9 });
  assert.deepEqual(outcomesOf(NCERT_BAG, 'red or blue'), { favourable: 7, total: 9 });
});

test('draws library: two draws with and without replacement', () => {
  assert.deepEqual(outcomesOf(NCERT_BAG, 'red then red', 2, false), { favourable: 12, total: 72 });
  assert.deepEqual(outcomesOf(NCERT_BAG, 'red then red', 2, true), { favourable: 16, total: 81 });
  assert.deepEqual(outcomesOf(NCERT_BAG, 'red or blue then white', 2, false), { favourable: 14, total: 72 });
  assert.deepEqual(outcomesOf(NCERT_BAG, 'not red then not red', 2, false), { favourable: 20, total: 72 });
  assert.deepEqual(outcomesOf(NCERT_BAG, 'not red then not red', 2, true), { favourable: 25, total: 81 });
  assert.deepEqual(outcomesOf('red 5, blue 3, green 2', 'red then blue', 2, false), { favourable: 15, total: 90 });
  assert.deepEqual(outcomesOf('red 5, blue 3, green 2', 'red then blue', 2, true), { favourable: 15, total: 100 });
  assert.deepEqual(outcomesOf('red 1, blue 2', 'red then red', 2, false), { favourable: 0, total: 6 });
  assert.throws(() => outcomesOf('red 1', 'red then red', 2, false), /at least 2 balls/);
  assert.deepEqual(outcomesOf('red 1', 'red then red', 2, true), { favourable: 1, total: 1 });
});

test('draws library: the breakdown adds up to every outcome', () => {
  const bag = bagOf(NCERT_BAG);
  const one = bagBreakdown(bag, parseBagEvent('red', bag, 1), false);
  assert.deepEqual(one.map((r) => [r.label, r.ways, r.hit]), [['blue', 3, false], ['white', 2, false], ['red', 4, true]]);
  for (const back of [false, true]) {
    const two = bagBreakdown(bag, parseBagEvent('red then white', bag, 2), back);
    assert.equal(two.length, 9);
    assert.equal(two.reduce((a, r) => a + r.ways, 0), back ? 81 : 72);
    assert.equal(two.filter((r) => r.hit).reduce((a, r) => a + r.ways, 0), bagOutcomes(bag, parseBagEvent('red then white', bag, 2), back).favourable);
  }
  const zero = bagBreakdown(bagOf('red 0, blue 2'), parseBagEvent('red then red', bagOf('red 0, blue 2'), 2), false);
  assert.ok(zero.every((r) => r.ways >= 0 && !Object.is(r.ways, -0)));
});

test('draws library: the deck has 52 cards and the standard counts', () => {
  assert.equal(DECK_SIZE, 52);
  assert.equal(RANKS.length * SUITS.length, 52);
  const count = (id) => cardGrid(CARD_EVENTS.find((e) => e[0] === id)[2]).flat().reduce((a, b) => a + b, 0);
  const expected = {
    face: 12, king: 4, queen: 4, jack: 4, ace: 4, red: 26, black: 26, heart: 13, diamond: 13, club: 13, spade: 13,
    redking: 2, blackking: 2, redface: 6, jackhearts: 1, queendiamonds: 1, number: 36, prime: 16, seven: 4,
  };
  assert.deepEqual(CARD_EVENTS.map((e) => e[0]), Object.keys(expected));
  for (const [id, n] of Object.entries(expected)) assert.equal(count(id), n, id);
  assert.equal(new Set(CARD_EVENTS.map((e) => e[1])).size, CARD_EVENTS.length, 'labels are unique');
  const grid = cardGrid(CARD_EVENTS.find((e) => e[0] === 'number')[2]);
  assert.deepEqual(grid.map((r) => r.reduce((a, b) => a + b, 0)), [0, 4, 4, 4, 4, 4, 4, 4, 4, 4, 0, 0, 0], 'ace and the face cards are not number cards');
  assert.deepEqual(cardGrid(CARD_EVENTS.find((e) => e[0] === 'redking')[2])[12], [1, 1, 0, 0]);
  assert.deepEqual(cardGrid(CARD_EVENTS.find((e) => e[0] === 'prime')[2]).map((r) => r[0]), [0, 1, 1, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0]);
});

test('draws library: two cards from the deck and the coin breakdown', () => {
  assert.deepEqual(deckOutcomes(4, 1, false), { favourable: 4, total: 52 });
  assert.deepEqual(deckOutcomes(4, 2, true), { favourable: 16, total: 2704 });
  assert.deepEqual(deckOutcomes(4, 2, false), { favourable: 12, total: 2652 });
  assert.deepEqual(deckOutcomes(0, 2, false), { favourable: 0, total: 2652 });
  assert.deepEqual(coinBreakdown(3, 2, 'exactly').map((r) => r.ways), [1, 3, 3, 1]);
  assert.deepEqual(coinBreakdown(3, 2, 'exactly').map((r) => r.hit), [false, false, true, false]);
  assert.deepEqual(coinBreakdown(3, 2, 'atleast').map((r) => r.hit), [false, false, true, true]);
  assert.deepEqual(coinBreakdown(3, 2, 'atmost').map((r) => r.hit), [true, true, true, false]);
  assert.equal(coinBreakdown(10, 5, 'exactly')[5].ways, 252);
  for (let n = 1; n <= 10; n++) assert.equal(coinBreakdown(n, 0, 'atleast').reduce((a, r) => a + r.ways, 0), 2 ** n);
});

test('bag-cards-probability-calculator: the default bag gives P(red or blue) = 4/5', () => {
  const o = out(DRAWS);
  assert.equal(o.rows[0].label, 'Probability');
  assert.equal(row(o, 'Probability'), '4/5');
  assert.equal(hint(o, 'Probability'), 'P(red or blue)');
  assert.equal(row(o, 'Favourable outcomes'), 8);
  assert.equal(row(o, 'Total outcomes'), 10);
  assert.equal(row(o, 'Decimal'), 0.8);
  assert.equal(row(o, 'Percent'), 80);
  assert.equal(row(o, 'Probability of the complement'), '1/5');
  assert.equal(hint(o, 'Probability of the complement'), '0.2 = 20%');
  assert.equal(row(o, 'Odds in favour'), '4 : 1');
  assert.deepEqual(o.table.head, ['Outcome', 'Ways', 'Probability', 'Decimal', 'In the event']);
  assert.deepEqual(o.table.rows, [['red', 5, '1/2', 0.5, 'Yes'], ['blue', 3, '3/10', 0.3, 'Yes'], ['green', 2, '1/5', 0.2, 'No'], ['Total', 10, '1', 1, '—']]);
  assert.match(o.note, /equally likely/);
});

test('bag-cards-probability-calculator: NCERT marbles give 2/9, 1/3 and 4/9, and "not" gives the complement', () => {
  const p = (event) => row(out(DRAWS, { bag: NCERT_BAG, event }), 'Probability');
  assert.equal(p('white'), '2/9');
  assert.equal(p('blue'), '1/3');
  assert.equal(p('red'), '4/9');
  assert.equal(p('not white'), '7/9');
  assert.equal(p('not red or blue'), '2/9');
  const white = out(DRAWS, { bag: NCERT_BAG, event: 'white' });
  assert.equal(row(white, 'Probability of the complement'), '7/9');
  assert.equal(row(white, 'Odds in favour'), '2 : 7');
  near(row(white, 'Percent'), 22.2222, 5e-5);
  const impossible = out(DRAWS, { bag: 'red 5, blue 3, purple 0', event: 'purple' });
  assert.equal(row(impossible, 'Probability'), '0');
  assert.equal(row(impossible, 'Probability of the complement'), '1');
  assert.equal(row(impossible, 'Odds in favour'), '0 : 1');
  const certain = out(DRAWS, { bag: 'red 5', event: 'red' });
  assert.equal(row(certain, 'Probability'), '1');
  assert.equal(row(certain, 'Odds in favour'), '1 : 0');
});

test('bag-cards-probability-calculator: two draws, with and without replacement', () => {
  const two = { draws: '2', event: 'red then blue' };
  const without = out(DRAWS, two);
  assert.equal(row(without, 'Probability'), '1/6');
  assert.equal(row(without, 'Total outcomes'), 90);
  assert.equal(hint(without, 'Probability'), 'P(red then blue), without replacement');
  assert.equal(without.table.rows.length, 10, '3 × 3 ordered pairs and the total');
  assert.deepEqual(without.table.rows[0], ['red then red', 20, '2/9', 20 / 90, 'No']);
  assert.deepEqual(without.table.rows[1].slice(0, 2), ['red then blue', 15]);
  assert.equal(without.table.rows[1][4], 'Yes');
  const withBack = out(DRAWS, { ...two, replace: 'with' });
  assert.equal(row(withBack, 'Probability'), '3/20');
  assert.equal(row(withBack, 'Total outcomes'), 100);
  assert.equal(hint(withBack, 'Probability'), 'P(red then blue), with replacement');
  assert.equal(row(out(DRAWS, { draws: '2', event: 'red then red' }), 'Probability'), '2/9');
  assert.equal(row(out(DRAWS, { draws: '2', event: 'red then red', replace: 'with' }), 'Probability'), '1/4');
  assert.equal(row(out(DRAWS, { draws: '2', event: 'green then green' }), 'Probability'), '1/45');
  assert.equal(row(out(DRAWS, { draws: '2', event: 'not green then not green' }), 'Probability'), '28/45');
  assert.equal(without.table.fmt.length, 5);
});

test('bag-cards-probability-calculator: bad bags and events are explained', () => {
  err(DRAWS, { event: 'purple' }, /"purple" is not in the bag \(colours: red, blue, green\)/);
  err(DRAWS, { event: 'red then blue' }, /set the number of draws to 2/);
  err(DRAWS, { draws: '2' }, /joined by "then"/);
  err(DRAWS, { event: '' }, /Type the event/);
  err(DRAWS, { bag: '' }, /Enter the balls in the bag/);
  err(DRAWS, { bag: 'red 5, red 3' }, /appears twice/);
  err(DRAWS, { bag: 'red 1', event: 'red then red', draws: '2' }, /at least 2 balls/);
  err(DRAWS, { draws: '3' }, /at most 2/);
});

test('bag-cards-probability-calculator: the deck gives the NCERT card probabilities', () => {
  const p = (card, raw = {}) => row(out(DRAWS, { mode: 'deck', card, ...raw }), 'Probability');
  assert.equal(p('face'), '3/13');
  assert.equal(p('king'), '1/13');
  assert.equal(p('ace'), '1/13');
  assert.equal(p('redface'), '3/26');
  assert.equal(p('redking'), '1/26');
  assert.equal(p('heart'), '1/4');
  assert.equal(p('red'), '1/2');
  assert.equal(p('jackhearts'), '1/52');
  assert.equal(p('queendiamonds'), '1/52');
  assert.equal(p('number'), '9/13');
  assert.equal(p('prime'), '4/13');
  assert.equal(p('seven'), '1/13');
  assert.equal(p('king', { draws: '2', replace: 'with' }), '1/169');
  assert.equal(p('king', { draws: '2' }), '1/221');
  assert.equal(p('face', { draws: '2' }), '11/221');
  const o = out(DRAWS, { mode: 'deck', card: 'king', draws: '2' });
  assert.equal(row(o, 'Favourable outcomes'), 12);
  assert.equal(row(o, 'Total outcomes'), 2652);
  assert.match(hint(o, 'Probability'), /Two cards from the 52, without replacement, both in the event: King/);
  const face = out(DRAWS, { mode: 'deck' });
  assert.equal(hint(face, 'Probability'), 'One card from the 52: Face card (J, Q, K)');
  assert.equal(row(face, 'Probability of the complement'), '10/13');
  assert.equal(row(face, 'Odds in favour'), '3 : 10');
});

test('bag-cards-probability-calculator: the deck table is a rank-by-suit grid of the cards in the event', () => {
  const o = out(DRAWS, { mode: 'deck', card: 'redking' });
  assert.deepEqual(o.table.head, ['Rank', '♥ Hearts', '♦ Diamonds', '♣ Clubs', '♠ Spades', 'Total']);
  assert.equal(o.table.rows.length, 14);
  assert.deepEqual(o.table.rows[12], ['K', 1, 1, 0, 0, 2]);
  assert.deepEqual(o.table.rows[0], ['A', 0, 0, 0, 0, 0]);
  assert.deepEqual(o.table.rows.at(-1), ['Total', 1, 1, 0, 0, 2]);
  assert.deepEqual(out(DRAWS, { mode: 'deck', card: 'face' }).table.rows.at(-1), ['Total', 3, 3, 3, 3, 12]);
  assert.deepEqual(out(DRAWS, { mode: 'deck', card: 'number' }).table.rows.at(-1), ['Total', 9, 9, 9, 9, 36]);
});

test('bag-cards-probability-calculator: coins give C(n, k) ÷ 2ⁿ for exactly, at least and at most', () => {
  const coins = (raw) => out(DRAWS, { mode: 'coins', ...raw });
  const three = coins({});
  assert.equal(row(three, 'Probability'), '3/8');
  assert.equal(hint(three, 'Probability'), 'P(exactly 2 heads in 3 coins)');
  assert.equal(row(three, 'Total outcomes'), 8);
  assert.equal(row(three, 'Decimal'), 0.375);
  assert.equal(row(three, 'Percent'), 37.5);
  assert.equal(row(three, 'Odds in favour'), '3 : 5');
  assert.deepEqual(three.table.rows.map((r) => r.slice(0, 3)), [['0 heads', 1, '1/8'], ['1 head', 3, '3/8'], ['2 heads', 3, '3/8'], ['3 heads', 1, '1/8'], ['Total', 8, '1']]);
  assert.deepEqual(three.table.rows.map((r) => r[4]), ['No', 'No', 'Yes', 'No', '—']);
  assert.equal(row(coins({ cmp: 'atleast' }), 'Probability'), '1/2');
  assert.equal(row(coins({ cmp: 'atmost', heads: '1' }), 'Probability'), '1/2');
  assert.equal(row(coins({ heads: '0' }), 'Probability'), '1/8');
  assert.equal(row(coins({ heads: '3' }), 'Probability'), '1/8');
  assert.equal(row(coins({ coins: '2', heads: '1', cmp: 'atleast' }), 'Probability'), '3/4');
  assert.equal(row(coins({ coins: '2', heads: '2' }), 'Probability'), '1/4');
  assert.equal(row(coins({ coins: '10', heads: '5' }), 'Probability'), '63/256');
  assert.equal(row(coins({ coins: '1', heads: '1' }), 'Probability'), '1/2');
  assert.equal(hint(coins({ coins: '1', heads: '1' }), 'Probability'), 'P(exactly 1 head in 1 coin)');
  assert.equal(row(coins({ coins: '4', heads: '0', cmp: 'atleast' }), 'Probability'), '1');
  assert.equal(row(coins({ coins: '4', heads: '4', cmp: 'atmost' }), 'Probability'), '1');
  err(DRAWS, { mode: 'coins', coins: '3', heads: '4' }, /cannot be more than the number of coins \(3\)/);
});
