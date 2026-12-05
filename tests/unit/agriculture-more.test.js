import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/agriculture-more.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { extraterrestrial, hargreaves, irrigationNeed, volumeM3, rootZoneWater, depletionMm } from '../../site/src/lib/agriculture-water.js';
import { costConcepts, incomes, breakEven } from '../../site/src/lib/agriculture-economics.js';
import { growthAnalysis, harvestIndex, parseWeather, degreeDays, accumulate, reachTarget } from '../../site/src/lib/agriculture-crop.js';
import { SPECIES, schedule } from '../../site/src/lib/agriculture-livestock.js';
import { textureClass, textureGroup, GROUPS, BEHAVIOUR } from '../../site/src/lib/agriculture-soil.js';
import { addDays, daysBetween, shortDate } from '../../site/src/lib/agriculture-dates.js';
import { parseDate, isoDate, today } from '../../site/src/core/kit.js';

const tool = (id) => {
  const found = tools.find((t) => t.id === id);
  assert.ok(found, `missing tool ${id}`);
  return found;
};
const calc = (id, values = {}) => {
  const r = run(tool(id), values);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const value = (id, values, label) => {
  const found = calc(id, values).rows.find((r) => r.label.startsWith(label));
  assert.ok(found, `${id}: no row starting "${label}"`);
  return found.value;
};
const fails = (id, values, pattern) => {
  const r = run(tool(id), values);
  assert.equal(r.ok, false, `${id} should reject ${JSON.stringify(values)}`);
  assert.match(r.error, pattern);
};
const near = (actual, expected, rel = 1e-9) => {
  assert.ok(Math.abs(actual - expected) <= rel * Math.max(Math.abs(expected), Number.MIN_VALUE), `${actual} ≉ ${expected}`);
};

test('every tool uses a topic of the agriculture subject', () => {
  const topics = CATEGORY_BY_ID.agriculture.topics;
  for (const t of tools) assert.ok(topics.includes(t.group), `${t.id}: "${t.group}" is not an agriculture topic`);
});

// ---- Crop water requirement ----

test('Ra: FAO-56 example 8 (3 September, 20° S) gives 32.2 MJ m⁻² day⁻¹', () => {
  const s = extraterrestrial(-20, 246);
  near(s.ra, 32.2, 2e-3);
  near(s.dr, 0.985, 1e-3);
  near(s.delta, 0.12, 5e-3);
  near(s.ws, 1.527, 1e-3);
});

test('Ra and Hargreaves ET₀ at 20° N on 15 May with 38/24 °C: 39.3 MJ and 6.7 mm/day', () => {
  const { ra } = extraterrestrial(20, 135);
  near(ra, 39.3, 1e-3);
  near(hargreaves(38, 24, ra), 6.73, 2e-3);
  near(hargreaves(32, 16, 15 * 2.45), 0.0023 * 41.8 * 4 * 15, 1e-12); // Ra of 15 mm/day, range 16 °C, mean 24 °C
});

test('Ra stays positive and the sunset angle is clamped at the poles', () => {
  for (const lat of [-60, -30, 0, 30, 60]) for (const day of [15, 135, 196, 349]) assert.ok(extraterrestrial(lat, day).ra > 0, `${lat}° day ${day}`);
  const polar = extraterrestrial(89, 349);
  assert.equal(polar.ws, 0);
  assert.ok(Math.abs(polar.ra) < 1e-9);
  near(extraterrestrial(0, 80).ra, 37.8, 2e-3); // equator near the March equinox
});

test('irrigation need: net is never negative, gross divides by efficiency, 1 mm on 1 ha is 10 m³', () => {
  assert.deepEqual(irrigationNeed({ etc: 5, days: 10, rain: 20, eff: 50 }), { crop: 50, net: 30, gross: 60 });
  assert.equal(irrigationNeed({ etc: 5, days: 2, rain: 30, eff: 70 }).gross, 0);
  assert.equal(volumeM3(60, 2.5), 1500);
});

test('crop water requirement: defaults reproduce the textbook check', () => {
  const out = calc('crop-water-requirement-et');
  assert.equal(out.rows[0].label, 'Crop water requirement ETc');
  near(out.rows[0].value, 8.08, 2e-3);
  near(value('crop-water-requirement-et', {}, 'Reference evapotranspiration'), 6.74, 2e-3);
  near(value('crop-water-requirement-et', {}, 'Extraterrestrial radiation'), 39.3, 1e-3);
  near(value('crop-water-requirement-et', {}, 'Crop water use'), 7 * 8.08, 3e-3);
  near(value('crop-water-requirement-et', {}, 'Gross irrigation'), (7 * 8.08) / 0.7, 3e-3);
  near(value('crop-water-requirement-et', {}, 'Water for 1 ha'), ((7 * 8.08) / 0.7) * 10, 3e-3);
  near(value('crop-water-requirement-et', {}, 'Same volume'), ((7 * 8.08) / 0.7) * 10000, 3e-3);
  assert.equal(out.table.rows.length, 9);
});

test('crop water requirement: rain, crop, custom Kc, area and hemisphere', () => {
  const base = { rain: '0', days: '10', eff: '100', area: '1' };
  const et0 = value('crop-water-requirement-et', base, 'Reference evapotranspiration');
  near(value('crop-water-requirement-et', { ...base, crop: 'sugarcane' }, 'Crop water requirement'), 1.25 * et0, 1e-9);
  near(value('crop-water-requirement-et', { ...base, crop: 'custom', kc: '0.5' }, 'Crop water requirement'), 0.5 * et0, 1e-9);
  near(value('crop-water-requirement-et', { ...base, crop: 'wheat', kc: '1.5' }, 'Crop water requirement'), 1.15 * et0, 1e-9); // Kc is ignored for a preset crop
  near(value('crop-water-requirement-et', { ...base, rain: '20' }, 'Net irrigation'), 10 * 1.2 * et0 - 20, 1e-9);
  assert.equal(value('crop-water-requirement-et', { ...base, rain: '500' }, 'Net irrigation'), 0);
  assert.equal(value('crop-water-requirement-et', { ...base, rain: '500' }, 'Water for 1 ha'), 0);
  near(value('crop-water-requirement-et', { ...base, area: '2.5' }, 'Water for 2.5 ha'), 2.5 * value('crop-water-requirement-et', base, 'Water for 1 ha'), 1e-9);
  const june = value('crop-water-requirement-et', { ...base, lat: '-20', month: '6' }, 'Extraterrestrial radiation');
  const december = value('crop-water-requirement-et', { ...base, lat: '-20', month: '12' }, 'Extraterrestrial radiation');
  assert.ok(december > june, 'summer in the southern hemisphere is December');
});

test('crop water requirement: the temperature range must be positive', () => {
  fails('crop-water-requirement-et', { tmax: '30', tmin: '30' }, /below the maximum/);
  fails('crop-water-requirement-et', { tmax: '25', tmin: '30' }, /below the maximum/);
  fails('crop-water-requirement-et', { lat: '75' }, /at most 60/);
  fails('crop-water-requirement-et', { eff: '10' }, /at least 20/);
});

// ---- Root-zone water ----

test('root-zone water: AWC, TAW, RAW and depletion by the Michael formulae', () => {
  const soil = { fc: 28, pwp: 14, bd: 1.4, root: 60, mad: 50 };
  const w = rootZoneWater(soil);
  near(w.awc, 196);
  near(w.taw, 117.6);
  near(w.raw, 58.8);
  near(depletionMm(soil, 20), 67.2);
  near(depletionMm(soil, 28), 0);
  assert.ok(depletionMm(soil, 30) < 0);
});

// ---- Cost of cultivation ----

const FARM = {
  hlab: 10000, blab: 0, mach: 0, seed: 0, fert: 0, manure: 0, pp: 0, irri: 0, dep: 0, tax: 0, misc: 0, wcr: 10, months: 12,
  rentp: 2000, fixcap: 20000, fcr: 10, rentv: 5000, famlab: 3000, mgr: 10, yield: 20, price: 1000, byprod: 1000,
};
const farmRaw = (o = {}) => Object.fromEntries(Object.entries({ ...FARM, ...o }).map(([k, v]) => [k, String(v)]));

test('cost concepts: A1 to C3 on a worked example', () => {
  const k = costConcepts(FARM);
  near(k.wcInterest, 500); // 10,000 × 10% × 12/12 × ½
  near(k.a1, 10500);
  near(k.a2, 12500);
  near(k.b1, 12500); // + 20,000 × 10%
  near(k.b2, 19500); // + 5,000 + 2,000
  near(k.c1, 15500);
  near(k.c2, 22500);
  near(k.c3, 24750);
  const inc = incomes(FARM, k);
  near(inc.gross, 21000);
  near(inc.fbi, 8500);
  near(inc.fli, 1500);
  near(inc.fii, 5500);
  const be = breakEven(FARM, k.c2);
  near(be.perQuintal, 1075);
  near(be.yield, 21.5);
  assert.equal(breakEven({ ...FARM, byprod: 99999 }, 100).yield, 0);
});

test('cost concepts: interest follows the crop duration', () => {
  const k = costConcepts({ ...FARM, months: 6 });
  near(k.wcInterest, 250);
  near(k.fcInterest, 1000);
});

test('farm cost tool: defaults and the worked example', () => {
  const d = calc('farm-cost-concepts-bc-ratio');
  assert.equal(d.rows[0].label, 'B:C ratio over Cost C2');
  near(d.rows[0].value, 92000 / 60556.25, 1e-6);
  near(value('farm-cost-concepts-bc-ratio', {}, 'Cost A1'), 38889.58333, 1e-7);
  near(value('farm-cost-concepts-bc-ratio', {}, 'Cost C3'), 66611.875, 1e-7);
  const id = 'farm-cost-concepts-bc-ratio';
  const raw = farmRaw();
  near(value(id, raw, 'Cost B2'), 19500);
  near(value(id, raw, 'Net returns over Cost C2'), -1500);
  near(value(id, raw, 'B:C ratio over Cost C2'), 21000 / 22500, 1e-12);
  near(value(id, raw, 'B:C ratio over Cost A2'), 1.68, 1e-12);
  near(value(id, raw, 'Farm investment income'), 5500);
  near(value(id, raw, 'Cost of production per quintal'), 1075);
  near(value(id, raw, 'Break-even yield'), 21.5);
  const table = calc(id, raw).table.rows;
  assert.deepEqual(table.filter((r) => r[0].startsWith('Cost ')).map((r) => [r[0], r[1]]), [
    ['Cost A1', 10500], ['Cost A2', 12500], ['Cost B1', 12500], ['Cost B2', 19500], ['Cost C1', 15500], ['Cost C2', 22500], ['Cost C3', 24750],
  ]);
});

test('farm cost tool: the cost items follow the inputs and all costs zero is rejected', () => {
  const id = 'farm-cost-concepts-bc-ratio';
  const zero = Object.fromEntries(['hlab', 'blab', 'mach', 'seed', 'fert', 'manure', 'pp', 'irri', 'dep', 'tax', 'misc', 'rentp'].map((k) => [k, '0']));
  fails(id, zero, /Cost A2 is zero/);
  near(value(id, { ...zero, rentp: '500' }, 'Cost A2'), 500);
  fails(id, { price: '0' }, /greater than 0/);
  fails(id, { yield: '0' }, /greater than 0/);
});

// ---- Irrigation scheduling ----

const SCHED = 'irrigation-scheduling-soil-water';

test('irrigation scheduling: defaults reproduce the hand calculation', () => {
  near(value(SCHED, {}, 'Irrigation interval'), 11.76); // RAW 58.8 mm ÷ 5 mm/day
  near(value(SCHED, {}, 'Readily available water'), 58.8);
  near(value(SCHED, {}, 'Total available water'), 117.6);
  near(value(SCHED, {}, 'Available water capacity'), 196);
  near(value(SCHED, {}, 'Depletion'), 57.1); // 67.2 of 117.6 mm
  near(value(SCHED, {}, 'Net depth'), 67.2);
  near(value(SCHED, {}, 'Gross depth'), 96);
  near(value(SCHED, {}, 'Water for 1 ha'), 960);
  assert.match(value(SCHED, {}, 'When to irrigate'), /^Irrigate now/);
  assert.equal(calc(SCHED).table.rows.length, 7);
});

test('irrigation scheduling: without a current moisture the depth is the RAW', () => {
  const v = { cur: '' };
  near(value(SCHED, v, 'Net depth per irrigation'), 58.8);
  near(value(SCHED, v, 'Gross depth'), 84);
  near(value(SCHED, v, 'Water for 1 ha'), 840);
  assert.ok(!calc(SCHED, v).rows.some((r) => r.label === 'When to irrigate'));
  assert.equal(calc(SCHED, v).table.rows.length, 6);
});

test('irrigation scheduling: status, area and the wilting-point warning', () => {
  near(value(SCHED, { cur: '24' }, 'Net depth'), 33.6);
  assert.equal(value(SCHED, { cur: '24' }, 'When to irrigate'), 'Irrigate in about 5 days'); // 25.2 mm of RAW left at 5 mm/day
  assert.match(value(SCHED, { cur: '30' }, 'When to irrigate'), /^No irrigation needed/);
  assert.equal(value(SCHED, { cur: '30' }, 'Net depth'), 0);
  assert.equal(value(SCHED, { cur: '30' }, 'Water for 1 ha'), 0);
  assert.match(calc(SCHED, { cur: '10' }).rows.find((r) => r.label.startsWith('Depletion')).hint, /below the wilting point/);
  near(value(SCHED, { area: '2.5' }, 'Water for 2.5 ha'), 2400);
  assert.match(calc(SCHED, { root: '10', etc: '30' }).rows[0].hint, /Under a day/);
});

test('irrigation scheduling: impossible soil constants are explained', () => {
  fails(SCHED, { fc: '14' }, /above the permanent wilting point/);
  fails(SCHED, { fc: '10' }, /above the permanent wilting point/);
  fails(SCHED, { bd: '2.5' }, /at most 1.9/);
  fails(SCHED, { root: '5' }, /at least 10/);
  fails(SCHED, { etc: '0' }, /greater than 0/);
  fails(SCHED, { eff: '10' }, /at least 20/);
});

// ---- Crop growth analysis ----

const GROWTH = 'crop-growth-analysis';

test('growth analysis: the 30 to 45 day worked example', () => {
  const g = growthAnalysis({ w1: 12, w2: 48, t1: 30, t2: 45, la1: 600, la2: 1800, sp: 900 });
  near(g.agr, 2.4);
  near(g.cgr, 80 / 3); // 2.4 g per plant per day on 0.09 m²
  near(g.rgr, Math.log(4) / 15);
  near(g.nar, (2.4 * Math.log(3)) / 1200);
  near(g.narM2, (2.4 * Math.log(3) * 1e4) / 1200);
  near(g.lai1, 2 / 3);
  near(g.lai2, 2);
  near(g.lad, 20);
  near(g.lar1, 50);
  near(g.lar2, 37.5);
  near(harvestIndex(3.2, 8.5), 37.647058823529);
});

test('growth analysis: NAR equals RGR ÷ LAR when the leaf area ratio is constant, and handles equal leaf areas', () => {
  const g = growthAnalysis({ w1: 12, w2: 36, t1: 0, t2: 15, la1: 600, la2: 1800, sp: 900 });
  near(g.lar1, g.lar2);
  near(g.nar, g.rgr / g.lar1);
  const flat = growthAnalysis({ w1: 10, w2: 20, t1: 0, t2: 10, la1: 500, la2: 500, sp: 900 });
  near(flat.nar, 1 / 500); // 1 g per day over 500 cm²
  near(growthAnalysis({ w1: 10, w2: 20, t1: 0, t2: 10, la1: 500, la2: 500 * (1 + 1e-9), sp: 900 }).nar, flat.nar, 1e-6);
});

test('growth analysis tool: rows follow the formulas and the harvest index is optional', () => {
  const d = calc(GROWTH);
  assert.equal(d.rows[0].label, 'Crop growth rate CGR');
  near(d.rows[0].value, 80 / 3);
  near(value(GROWTH, {}, 'Relative growth rate'), Math.log(4) / 15);
  near(value(GROWTH, {}, 'Net assimilation rate'), (2.4 * Math.log(3)) / 1200);
  near(value(GROWTH, {}, 'NAR per m²'), (2.4 * Math.log(3) * 1e4) / 1200);
  near(value(GROWTH, {}, 'Absolute growth rate'), 2.4);
  near(value(GROWTH, {}, 'Leaf area index at day 45'), 2);
  near(value(GROWTH, {}, 'Leaf area duration'), 20);
  near(value(GROWTH, {}, 'Leaf area ratio at day 30'), 50);
  near(value(GROWTH, {}, 'Harvest index'), 37.647058823529);
  assert.ok(!calc(GROWTH, { eyield: '', byield: '' }).rows.some((r) => r.label.startsWith('Harvest')));
  assert.equal(d.table.rows.length, 7);
});

test('growth analysis tool: invalid samplings and yields are explained', () => {
  fails(GROWTH, { t2: '30' }, /after the first/);
  fails(GROWTH, { t1: '50' }, /after the first/);
  fails(GROWTH, { byield: '' }, /both yields/);
  fails(GROWTH, { eyield: '9' }, /cannot be more than/);
  fails(GROWTH, { w1: '0' }, /greater than 0/);
  fails(GROWTH, { sp: '0' }, /greater than 0/);
});

// ---- Growing degree days ----

const GDD = 'growing-degree-days';
const wday = (tmax, tmin, sun = null) => ({ tmax, tmin, sun });

test('degree days: cut-offs at base 10 and upper 30 against the simple average', () => {
  near(degreeDays(wday(33, 15), 10, 30, true), 12.5); // Tmax held at 30
  near(degreeDays(wday(33, 15), 10, 30, false), 14);
  near(degreeDays(wday(28, 5), 10, 30, true), 9); // Tmin raised to the base
  near(degreeDays(wday(28, 5), 10, 30, false), 6.5);
  assert.equal(degreeDays(wday(8, 2), 10, 30, true), 0);
  assert.equal(degreeDays(wday(8, 2), 10, 30, false), 0);
  near(degreeDays(wday(40, 33), 10, null, true), 26.5); // no upper cut-off
  near(degreeDays(wday(40, 33), 10, 30, true), 20); // both held at 30
});

test('weather lines: separators, sunshine hours and clear errors', () => {
  assert.deepEqual(parseWeather('34, 22\n 35 21 \r\n\n36;20'), [wday(34, 22), wday(35, 21), wday(36, 20)]);
  assert.deepEqual(parseWeather('34, 22, 9.5'), [wday(34, 22, 9.5)]);
  assert.deepEqual(parseWeather('30, −2'), [wday(30, -2)]);
  for (const [text, pattern] of [['', /at least one day/], ['34', /Line 1/], ['34, x', /Line 1/], ['1,2,3,4', /Line 1/], ['34, 22\n20, 30', /Line 2: Tmax is below Tmin/],
    ['90, 20', /between −60 and 70/], ['34, 22, 30', /sunshine hours/], ['34, 22, 9\n30, 20', /every line or on none/]]) assert.throws(() => parseWeather(text), pattern, JSON.stringify(text));
  assert.equal(parseWeather('30, 20\n'.repeat(366)).length, 366);
  assert.throws(() => parseWeather('30, 20\n'.repeat(367)), /at most 366/);
});

test('degree day totals: running sums, heliothermal units, target day and its estimate', () => {
  const rows = accumulate([wday(30, 20, 10), wday(34, 18, 8), wday(10, 6, 6)], 10, 32, true);
  assert.deepEqual(rows.map((r) => r.gdd), [15, 15, 0]);
  assert.deepEqual(rows.map((r) => r.cum), [15, 30, 30]);
  assert.deepEqual(rows.map((r) => r.htu), [150, 120, 0]);
  assert.deepEqual(rows.map((r) => r.cumHtu), [150, 270, 270]);
  assert.deepEqual(reachTarget(rows, 15), { day: 1, estimated: false });
  assert.deepEqual(reachTarget(rows, 16), { day: 2, estimated: false });
  assert.deepEqual(reachTarget(rows, 60), { day: 6, estimated: true }); // 3 days + 30 more at 10 per day
  assert.equal(reachTarget(accumulate([wday(5, 2)], 10, null, true), 10), null);
  assert.equal(reachTarget(accumulate([wday(20.2, 10)], 10, null, true), 1e6), null); // more than ten years away
});

test('growing degree days tool: the default fortnight', () => {
  const d = calc(GDD);
  assert.equal(d.rows[0].label, 'Total growing degree days');
  near(d.rows[0].value, 241); // hand sum of 14 + 15 + 16 + 17 + 17.5 + 18 + 18.5 + 19 + 18 + 16.5 + 17 + 17.5 + 18 + 19
  near(value(GDD, {}, 'Mean per day'), 241 / 14);
  near(value(GDD, {}, 'Total heliothermal units'), 2301.65);
  assert.equal(value(GDD, {}, 'Day the target'), 'About day 88'); // 14 + ceil(1259 ÷ 17.21)
  assert.equal(d.table.rows.length, 14);
  assert.equal(d.table.head.length, 8);
  assert.deepEqual(d.table.rows[6].slice(0, 6), [7, 38, 22, 18.5, 116, 10.5]); // Tmax 38 is cut to 35
});

test('growing degree days tool: methods, dates and targets', () => {
  const simple = { method: 'simple', start: '2026-03-20', target: '200' };
  near(value(GDD, simple, 'Total growing degree days'), 247.5); // the cut-offs removed 6.5
  assert.equal(value(GDD, simple, 'Day the target'), 'Day 12 (Tuesday, 31 March 2026)');
  assert.equal(calc(GDD, simple).table.head[1], 'Date');
  assert.equal(calc(GDD, simple).table.rows[0][1], '20 Mar 2026');
  assert.equal(value(GDD, { start: '2026-03-20' }, 'Day the target'), 'About day 88 (Monday, 15 June 2026)');
  assert.equal(value(GDD, { target: '29' }, 'Day the target'), 'Day 2');
  assert.equal(value(GDD, { data: '8, 2\n9, 3', target: '100' }, 'Day the target'), 'Not reached');
  assert.equal(calc(GDD, { target: '' }).rows.length, 3);
  assert.equal(calc(GDD, { data: '30, 20\n32, 22' }).table.head.length, 5); // no sunshine hours
  near(value(GDD, { upper: '' }, 'Total growing degree days'), 247.5); // no upper cut-off
});

test('growing degree days tool: long records are summed in full but tabulated to 200 days', () => {
  const out = calc(GDD, { data: Array.from({ length: 250 }, () => '30, 20').join('\n'), target: '' });
  near(out.rows[0].value, 250 * 15);
  assert.equal(out.table.rows.length, 200);
  assert.match(out.table.caption, /First 200 of 250 days/);
});

test('growing degree days tool: invalid cut-offs and records are explained', () => {
  fails(GDD, { upper: '10' }, /above the base temperature/);
  fails(GDD, { upper: '5' }, /above the base temperature/);
  calc(GDD, { method: 'simple', upper: '5' }); // the simple average ignores the upper cut-off
  fails(GDD, { data: '34, 22\n30' }, /Line 2/);
  fails(GDD, { data: '34, 22, 9\n30, 20' }, /every line or on none/);
  fails(GDD, { start: '2026-02-30' }, /valid date/);
});

// ---- Gestation and incubation ----

const DUE = 'animal-gestation-due-date';

test('gestation dates: typical lengths added to the service date', () => {
  const cow = schedule('cow', parseDate('2026-01-01'));
  assert.equal(isoDate(cow.due), '2026-10-11'); // 283 days
  assert.deepEqual([isoDate(cow.range.from), isoDate(cow.range.to)], ['2026-10-07', '2026-10-18']); // 279 to 290 days
  assert.equal(isoDate(cow.dryOff), '2026-08-12'); // 60 days before calving
  assert.deepEqual([isoDate(cow.steamUp.from), isoDate(cow.steamUp.to)], ['2026-09-20', '2026-09-27']); // 21 to 14 days before
  assert.equal(isoDate(cow.check.date), '2026-02-15');
  assert.equal(cow.check.method, 'rectal palpation');
  assert.equal(isoDate(cow.check.confirm.date), '2026-03-02');
  assert.deepEqual([isoDate(cow.heat.from), isoDate(cow.heat.to)], ['2026-01-19', '2026-01-25']); // day 18 to 24
  assert.equal(cow.candling, null);
  assert.equal(isoDate(schedule('buffalo', parseDate('2026-01-15')).due), '2026-11-21'); // 310 days
  const first = parseDate('2026-01-01');
  assert.deepEqual(['goat', 'sheep', 'pig', 'mare'].map((id) => isoDate(schedule(id, first).due)), ['2026-05-31', '2026-05-28', '2026-04-25', '2026-12-07']);
  const dog = schedule('dog', parseDate('2026-02-01'));
  assert.deepEqual([dog.due, dog.range.from, dog.range.to].map(isoDate), ['2026-04-05', '2026-03-31', '2026-04-10']);
  assert.equal(dog.check.method, 'ultrasound');
  assert.equal(dog.heat, null);
});

test('incubation dates: hatching, candling and the day to stop turning', () => {
  const egg = schedule('chicken', parseDate('2026-03-01'));
  assert.equal(isoDate(egg.due), '2026-03-22'); // 21 days
  assert.deepEqual(egg.candling.map((c) => [c.day, isoDate(c.date)]), [[7, '2026-03-08'], [14, '2026-03-15']]);
  assert.equal(isoDate(egg.stopTurning), '2026-03-19'); // day 18
  assert.equal(egg.dryOff, null);
  assert.equal(egg.check, null);
  assert.equal(egg.heat, null);
  assert.deepEqual(['duck', 'muscovy', 'quail'].map((id) => isoDate(schedule(id, parseDate('2026-03-01')).due)), ['2026-03-29', '2026-04-05', '2026-03-19']);
});

test('gestation dates: your own length replaces the typical one and short lengths drop the late steps', () => {
  const own = schedule('cow', parseDate('2026-01-01'), 290);
  assert.equal(own.length, 290);
  assert.equal(own.range, null);
  assert.equal(isoDate(own.due), '2026-10-18');
  assert.equal(schedule('cow', parseDate('2026-01-01'), 50).dryOff, null);
  assert.equal(schedule('chicken', parseDate('2026-01-01'), 3).stopTurning, null);
  assert.deepEqual(schedule('chicken', parseDate('2026-01-01'), 5).candling, []);
});

test('date helpers: leap years, day counts, display and the supported years', () => {
  assert.equal(isoDate(addDays(parseDate('2024-02-28'), 2)), '2024-03-01');
  assert.equal(isoDate(addDays(parseDate('2025-02-28'), 2)), '2025-03-02');
  assert.equal(daysBetween(parseDate('2024-01-01'), parseDate('2025-01-01')), 366);
  assert.equal(daysBetween(parseDate('2026-03-01'), parseDate('2026-02-01')), -28);
  assert.equal(shortDate(parseDate('2026-01-05')), '5 Jan 2026');
  assert.throws(() => addDays(parseDate('9999-12-31'), 1), /outside the years/);
});

test('gestation tool: expected date, days to go and the lengths table', () => {
  const out = calc(DUE, { start: today() });
  assert.equal(out.rows[0].label, 'Expected calving date');
  assert.equal(value(DUE, { start: today() }, 'Days to go'), 310);
  assert.equal(out.table.rows.length, Object.keys(SPECIES).length);
  assert.deepEqual(out.table.rows.find((r) => r[0] === 'Buffalo'), ['Buffalo', 'calving', 310, '300–320']);
  const past = calc(DUE, { start: '2000-01-01' }); // a leap year
  assert.equal(past.rows[0].value, 'Monday, 6 November 2000');
  assert.ok(past.rows.some((r) => r.label === 'Days since the expected date'));
});

test('gestation tool: the follow-up rows depend on the species', () => {
  const labels = (species) => calc(DUE, { species, start: '2026-01-01' }).rows.map((r) => r.label);
  assert.ok(labels('cow').includes('Dry off') && labels('cow').includes('Steam-up feeding'));
  assert.ok(labels('goat').includes('Back in heat if not pregnant') && !labels('goat').includes('Dry off'));
  assert.ok(labels('dog').includes('Pregnancy check') && !labels('dog').includes('Back in heat if not pregnant'));
  assert.ok(labels('chicken').includes('Candling') && labels('chicken').includes('Stop turning the eggs') && !labels('chicken').includes('Pregnancy check'));
  for (const id of Object.keys(SPECIES)) assert.match(labels(id)[0], /^Expected \w+ date$/, id);
  assert.equal(value(DUE, { species: 'chicken', start: '2026-01-01' }, 'Expected hatching date'), 'Thursday, 22 January 2026');
  const own = calc(DUE, { species: 'cow', start: '2026-01-01', days: '300' });
  assert.match(own.rows[0].hint, /your length/);
  assert.ok(!own.rows.some((r) => r.label === 'Usual range'));
});

test('gestation tool: invalid dates and lengths are explained', () => {
  fails(DUE, { days: '0' }, /at least 1/);
  fails(DUE, { days: '701' }, /at most 700/);
  fails(DUE, { days: '2.5' }, /whole number/);
  fails(DUE, { start: '' }, /required/);
  fails(DUE, { start: '2026-02-30' }, /valid date/);
  fails(DUE, { start: '9999-12-31' }, /outside the years/);
});

// ---- Soil texture ----

const TEXTURE = 'soil-texture-class-finder';

test('soil texture: the USDA triangle for sample points and on the boundaries', () => {
  const points = [[90, 5, 5, 'Sand'], [80, 15, 5, 'Loamy sand'], [65, 25, 10, 'Sandy loam'], [40, 40, 20, 'Loam'], [20, 60, 20, 'Silt loam'], [5, 90, 5, 'Silt'],
    [60, 10, 30, 'Sandy clay loam'], [30, 35, 35, 'Clay loam'], [10, 55, 35, 'Silty clay loam'], [50, 10, 40, 'Sandy clay'], [10, 50, 40, 'Silty clay'], [30, 30, 40, 'Clay'],
    [86, 14, 0, 'Sand'], [85, 15, 0, 'Loamy sand'], // silt + 1.5 clay = 15
    [53, 40, 7, 'Sandy loam'], [52, 41, 7, 'Loam'], // sand 52
    [43, 50, 7, 'Silt loam'], [15, 80, 5, 'Silt'], [16, 79, 5, 'Silt loam'],
    [20, 45, 35, 'Silty clay loam'], [21, 44, 35, 'Clay loam'], // sand 20
    [45, 15, 40, 'Clay'], [46, 14, 40, 'Sandy clay']]; // sand 45
  for (const [sand, silt, clay, name] of points) assert.equal(textureClass(sand, silt, clay), name, `${sand}/${silt}/${clay}`);
});

test('soil texture: every point of the triangle falls inside the published limits of its class', () => {
  // [sand, silt, clay] % limits of each USDA class, read from the printed triangle
  const limits = {
    Sand: [[85, 100], [0, 15], [0, 10]], 'Loamy sand': [[70, 90], [0, 30], [0, 15]], 'Sandy loam': [[43, 85], [0, 50], [0, 20]], Loam: [[23, 52], [28, 50], [7, 27]],
    'Silt loam': [[0, 50], [50, 88], [0, 27]], Silt: [[0, 20], [80, 100], [0, 12]], 'Sandy clay loam': [[45, 80], [0, 28], [20, 35]], 'Clay loam': [[20, 45], [15, 53], [27, 40]],
    'Silty clay loam': [[0, 20], [40, 73], [27, 40]], 'Sandy clay': [[45, 65], [0, 20], [35, 55]], 'Silty clay': [[0, 20], [40, 60], [40, 60]], Clay: [[0, 45], [0, 40], [40, 100]],
  };
  const seen = new Set();
  for (let clay = 0; clay <= 100; clay++) {
    for (let silt = 0; silt <= 100 - clay; silt++) {
      const sand = 100 - clay - silt;
      const name = textureClass(sand, silt, clay);
      assert.ok(limits[name], `${sand}/${silt}/${clay}: unknown class ${name}`);
      [sand, silt, clay].forEach((x, i) => assert.ok(x >= limits[name][i][0] && x <= limits[name][i][1], `${sand}/${silt}/${clay} is outside the limits of ${name}`));
      seen.add(name);
    }
  }
  assert.equal(seen.size, 12);
  assert.deepEqual([...seen].sort(), Object.keys(limits).sort());
});

test('soil texture: textural groups and behaviour cover all twelve classes', () => {
  const classes = GROUPS.flatMap(([, members]) => members);
  assert.equal(classes.length, 12);
  assert.deepEqual(Object.keys(BEHAVIOUR).sort(), [...classes].sort());
  assert.deepEqual(textureGroup('Silt loam'), ['Medium', ['Loam', 'Silt loam', 'Silt']]);
  assert.equal(textureGroup('Clay')[0], 'Fine');
  assert.equal(textureGroup('Sandy loam')[0], 'Moderately coarse');
});

test('soil texture tool: defaults, scaling and a total that is off', () => {
  const d = calc(TEXTURE);
  assert.equal(d.rows[0].value, 'Loam');
  assert.equal(value(TEXTURE, {}, 'Textural group'), 'Medium');
  assert.equal(value(TEXTURE, {}, 'Drainage'), 'Moderate');
  assert.equal(value(TEXTURE, { sand: '90', silt: '5', clay: '5' }, 'Soil texture class'), 'Sand');
  assert.equal(value(TEXTURE, { sand: '90', silt: '5', clay: '5' }, 'Textural group'), 'Coarse');
  const scaled = { sand: '42', silt: '42', clay: '21' }; // 105 in all, scaled back to 40 / 40 / 20
  assert.equal(value(TEXTURE, scaled, 'Soil texture class'), 'Loam');
  assert.equal(value(TEXTURE, scaled, 'Sand, silt and clay used'), '40 / 40 / 20 %');
  assert.equal(value(TEXTURE, scaled, 'Total entered'), 105);
  fails(TEXTURE, { ...scaled, normalise: '' }, /must add up to 100/);
  fails(TEXTURE, { sand: '50', silt: '50', clay: '50' }, /add up to 150%/);
  fails(TEXTURE, { sand: '0', silt: '0', clay: '0' }, /add up to 0%/);
  fails(TEXTURE, { clay: '101' }, /at most 100/);
});
