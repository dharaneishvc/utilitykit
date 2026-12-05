import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/economics-more-b.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { parsePairs, baseRow, shiftBase, linkRelatives, chainIndex, averageGrowth, splice, deflate } from '../../site/src/lib/economics-index.js';
import { hdi, hdiBand, mpi, fgt } from '../../site/src/lib/economics-development.js';

const tool = (id) => tools.find((t) => t.id === id) ?? assert.fail(`missing tool ${id}`);
const calc = (id, values = {}) => {
  const r = run(tool(id), values);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const val = (id, values, label) => {
  const row = calc(id, values).rows.find((r) => r.label.startsWith(label));
  assert.ok(row, `${id}: no row starting "${label}"`);
  return row.value;
};
const fails = (id, values, pattern) => {
  const r = run(tool(id), values);
  assert.equal(r.ok, false, `${id} should reject ${JSON.stringify(values)}`);
  assert.match(r.error, pattern);
};
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b} (tolerance ${tol})`);

test('every tool sits in a declared Economics topic', () => {
  const groups = {
    'index-number-conversion': 'Inflation and unemployment',
    'human-development-index-calculator': 'Growth and development',
  };
  for (const [id, group] of Object.entries(groups)) {
    assert.equal(tool(id).group, group, id);
    assert.ok(CATEGORY_BY_ID.economics.topics.includes(group), `${group} is not an economics topic`);
  }
  for (const t of tools) assert.ok(CATEGORY_BY_ID.economics.topics.includes(t.group), `${t.id}: ${t.group}`);
});

// ---------- Index numbers: base shifting, splicing, chain and deflating ----------

const INDEX = 'index-number-conversion';
const column = (v, k) => calc(INDEX, v).table.rows.map((r) => r[k]);

test('base shifting: the defaults move the base to 2021, so 2023 becomes 114.05', () => {
  near(val(INDEX, {}, 'Index for 2023 with 2021 = 100'), 114.05, 0.005);
  near(val(INDEX, {}, 'Factor used'), 100 / 121, 5e-7);
  near(val(INDEX, {}, 'Change from 2021 to 2023'), 14.05, 0.005);
  assert.deepEqual(column({}, 0), ['2018', '2019', '2020', '2021', '2022', '2023']);
  assert.deepEqual(column({}, 2), [82.64, 87.6, 92.56, 100, 105.79, 114.05]);
});

test('base shifting: 100, 150, 200 re-based on the middle year is 66.67, 100, 133.33, and ratios between years are kept', () => {
  const v = { series: '1990, 100\n1995, 150\n2000, 200', newBase: '1995' };
  assert.deepEqual(column(v, 2), [66.67, 100, 133.33]);
  const s = shiftBase(parsePairs('a, 120\nb, 150\nc, 180', { what: 'x' }), { label: 'b', value: 150 });
  assert.deepEqual(s.rows.map((r) => r.converted), [80, 100, 120]);
  near(s.rows[2].converted / s.rows[0].converted, 180 / 120, 1e-12);
});

test('base shifting: fiscal-year labels, spaces instead of commas and a base typed in any case work', () => {
  const v = { series: '2019-20 100\n2020-21 110\n2021-22 121', newBase: '2020-21' };
  assert.deepEqual(column(v, 2), [90.91, 100, 110]);
  assert.deepEqual(column({ series: 'Q1 2020\t105\nQ2 2020;110\nQ3 2020 | 120', newBase: 'q2 2020' }, 0), ['Q1 2020', 'Q2 2020', 'Q3 2020']);
  near(val(INDEX, { ...v, newBase: '2021-22' }, 'Index for 2021-22 with 2021-22 = 100'), 100, 1e-9);
});

test('splicing: the defaults join at 2022 (old 128 ÷ new 100 = 1.28), so 2023 becomes 138.24 and 2024 becomes 147.2', () => {
  const v = { mode: 'splice' };
  near(val(INDEX, v, 'Splicing factor'), 1.28, 1e-9);
  assert.equal(val(INDEX, v, 'Link year'), '2022');
  near(val(INDEX, v, 'Spliced index for 2024 on the old base'), 147.2, 0.005);
  assert.deepEqual(column(v, 3), [100, 106, 112, 121, 128, 138.24, 147.2]);
  assert.deepEqual(column(v, 4), ['Old series', 'Old series', 'Old series', 'Old series', 'Link year', 'New series', 'New series']);
  assert.deepEqual(calc(INDEX, v).table.rows[6].slice(0, 3), ['2024', '', 115]);
});

test('splicing onto the new base multiplies the old series by new ÷ old (100 ÷ 128) and keeps the new values', () => {
  const v = { mode: 'splice', direction: 'new' };
  near(val(INDEX, v, 'Splicing factor'), 100 / 128, 1e-9);
  assert.deepEqual(column(v, 3), [78.13, 82.81, 87.5, 94.53, 100, 108, 115]);
  near(val(INDEX, v, 'Spliced index for 2024 on the new base'), 115, 1e-9);
});

test('splicing: movements within each series are preserved and the link year can be chosen', () => {
  const oldRows = parsePairs('2018, 100\n2019, 110\n2020, 130', { what: 'old' });
  const newRows = parsePairs('2019, 100\n2020, 120\n2021, 150', { what: 'new' });
  const toOld = splice(oldRows, newRows, { link: '', toNew: false });
  assert.deepEqual(toOld.rows.map((r) => [r.label, r.value]), [['2018', 100], ['2019', 110], ['2020', 132], ['2021', 165]]);
  near(toOld.rows[3].value / toOld.rows[2].value, 150 / 120, 1e-12);
  const toNew = splice(oldRows, newRows, { link: '2020', toNew: true });
  near(toNew.factor, 120 / 130, 1e-12);
  near(toNew.rows[0].value, 100 * (120 / 130), 1e-12);
  assert.deepEqual(toNew.rows.map((r) => r.from), ['Old series', 'Old series', 'Link year', 'New series']);
  near(val(INDEX, { mode: 'splice', link: '2023' }, 'Splicing factor'), 138 / 108, 5e-7);
  assert.deepEqual(column({ mode: 'splice', link: '2023' }, 3), [100, 106, 112, 121, 128, 138, 146.94]);
});

test('splicing: series with no common year, a bad link year and a short series are rejected', () => {
  fails(INDEX, { mode: 'splice', series2: '2030, 100\n2031, 105' }, /no year in common/);
  fails(INDEX, { mode: 'splice', link: '2018' }, /link year "2018" is not in both series/);
  fails(INDEX, { mode: 'splice', series2: '2022, 100' }, /New series: enter at least 2 lines/);
});

test('link relatives: the default index series gives 106, 105.66, 108.04, 105.79 and 107.81, averaging 6.65% a year', () => {
  const v = { mode: 'link' };
  assert.deepEqual(column(v, 2), ['', 106, 105.66, 108.04, 105.79, 107.81]);
  near(val(INDEX, v, 'Link relative for 2023'), 107.81, 0.005);
  near(val(INDEX, v, 'Average growth per period'), (138 / 100) ** (1 / 5) * 100 - 100, 0.005);
  near(val(INDEX, v, 'Average growth per period'), 6.65, 0.005);
});

test('chain index: link relatives 110, 105 and 120 on a 2015 base give 110, 115.5 and 138.6, growing 11.5% a year', () => {
  const v = { mode: 'chain', series: '2015, 100\n2016, 110\n2017, 105\n2018, 120', newBase: '2015' };
  assert.deepEqual(column(v, 2), [100, 110, 115.5, 138.6]);
  near(val(INDEX, v, 'Chain index for 2018 with 2015 = 100'), 138.6, 1e-9);
  near(val(INDEX, v, 'Average growth per period'), 1.386 ** (1 / 3) * 100 - 100, 0.005);
  assert.deepEqual(column(v, 1), ['', 110, 105, 120]);
});

test('chain index: a later base year works backwards (2017 = 100 gives 2016 = 95.24 and 2015 = 86.58)', () => {
  const v = { mode: 'chain', series: '2015, 100\n2016, 110\n2017, 105\n2018, 120', newBase: '2017' };
  assert.deepEqual(column(v, 2), [86.58, 95.24, 100, 120]);
});

test('chain index and link relatives are inverses: chaining the links of a series reproduces the base-shifted series', () => {
  const rows = parsePairs('2018, 100\n2019, 106\n2020, 112\n2021, 121\n2022, 128\n2023, 138', { what: 'x' });
  const links = linkRelatives(rows).map((r) => ({ label: r.label, value: r.link ?? 100 }));
  for (const base of rows) {
    const chained = chainIndex(links, base).map((r) => r.chain);
    shiftBase(rows, base).rows.forEach((r, k) => near(chained[k], r.converted, 1e-9));
  }
  assert.equal(linkRelatives(rows)[0].link, null);
  near(linkRelatives(rows)[2].link, (112 / 106) * 100, 1e-12);
});

test('deflating: the defaults give real values at 2021 prices, with nominal growth of 35.58% and real growth of −1.76%', () => {
  const v = { mode: 'deflate' };
  near(val(INDEX, v, 'Real value for 2023 at 2021 prices'), (70500 * 121) / 138, 0.005);
  near(val(INDEX, v, 'Nominal growth'), 35.58, 0.005);
  near(val(INDEX, v, 'Real growth'), -1.76, 0.005);
  near(val(INDEX, v, 'Price rise'), 38, 1e-9);
  assert.equal(column(v, 3)[3], 61000);
  near(column(v, 3)[0], 62920, 1e-9);
  assert.equal(column(v, 4)[0], '');
  assert.match(calc(INDEX, v).rows[1].hint, /6\.28% a period on average/);
});

test('deflating: ₹1,250 at an index of 125 is ₹1,000 of base-year money, and a later base year restates both in its prices', () => {
  const v = { mode: 'deflate', series: '2020, 100\n2021, 125', values: '2020, 1000\n2021, 1250', newBase: '2020' };
  assert.deepEqual(column(v, 3), [1000, 1000]);
  near(val(INDEX, v, 'Real growth'), 0, 1e-9);
  near(val(INDEX, v, 'Nominal growth'), 25, 1e-9);
  assert.deepEqual(column({ ...v, newBase: '2021' }, 3), [1250, 1250]);
  const d = deflate(parsePairs(v.values, { what: 'v', index: false }), parsePairs(v.series, { what: 'i' }), { label: '2020', value: 100 });
  assert.equal(d[1].real, 1000);
});

test('deflating: a missing year, too few values and a zero first value are handled', () => {
  fails(INDEX, { mode: 'deflate', values: '2018, 100\n2030, 120' }, /no index for 2030/);
  fails(INDEX, { mode: 'deflate', values: '' }, /Values: enter at least 2 lines/);
  const zero = calc(INDEX, { mode: 'deflate', values: '2018, 0\n2019, 10' });
  assert.match(zero.rows.find((r) => r.label.startsWith('Nominal growth')).value, /^Not defined/);
});

test('average growth per period compounds the change and is undefined for non-positive values', () => {
  near(averageGrowth(100, 200, 1), 100, 1e-12);
  near(averageGrowth(100, 121, 2), 10, 1e-9);
  assert.equal(averageGrowth(100, 121, 0), null);
  assert.equal(averageGrowth(0, 121, 2), null);
});

test('series input: every separator works and bad lines are explained', () => {
  const ok = parsePairs('2018,100\n2019;105\n2020\t110\n# comment\n2021 | 115\n2022 120', { what: 'S' });
  assert.deepEqual(ok.map((r) => r.value), [100, 105, 110, 115, 120]);
  assert.equal(parsePairs('Jan 2020 105\nFeb 2020 106', { what: 'S' })[0].label, 'Jan 2020');
  fails(INDEX, { series: '2018, 100\n2018, 105' }, /Index series: 2018 appears twice/);
  fails(INDEX, { series: '2018, 100\n2019, abc' }, /Index series, line 2: "abc" is not a number/);
  fails(INDEX, { series: '2018, 100\n2019, 0' }, /Index series, line 2: the index must be more than zero/);
  fails(INDEX, { series: '2018, 100, 5\n2019, 110' }, /Index series, line 1: expected "year, value"/);
  fails(INDEX, { series: '2018' + '\n2019, 100' }, /expected "year, value"/);
  fails(INDEX, { series: '2018, 100' }, /enter at least 2 lines/);
  fails(INDEX, { series: Array.from({ length: 61 }, (_, k) => `${2000 + k}, 100`).join('\n') }, /at most 60 lines/);
  fails(INDEX, { series: '2018, 1e13\n2019, 100' }, /too large/);
  fails(INDEX, { newBase: '2030' }, /base year "2030" is not in the series. Years given: 2018, 2019, 2020, 2021, 2022, 2023/);
  fails(INDEX, { newBase: '' }, /Enter the base year/);
  assert.equal(baseRow(ok, '2020').value, 110);
});

// ---------- Human development index, MPI and poverty measures ----------

const HDI = 'human-development-index-calculator';
const UNDP = { le: 70, eys: 12, mys: 7, gni: 6500, leMin: 20, leMax: 85, eysMax: 18, mysMax: 15, gniMin: 100, gniMax: 75000 };
const CUTS = [0.55, 0.7, 0.8];

test('HDI: the defaults give health 0.769, education 0.567, income 0.631 and HDI 0.650, a medium band', () => {
  near(val(HDI, {}, 'Health index'), 0.769, 5e-4);
  near(val(HDI, {}, 'Education index'), 0.567, 5e-4);
  near(val(HDI, {}, 'Income index'), 0.631, 5e-4);
  near(val(HDI, {}, 'Human Development Index'), 0.65, 5e-4);
  assert.equal(val(HDI, {}, 'Human development band'), 'Medium');
  const lei = 50 / 65;
  const ei = (12 / 18 + 7 / 15) / 2;
  const ii = Math.log(65) / Math.log(750);
  near(hdi(UNDP).value, Math.cbrt(lei * ei * ii), 1e-12);
  near(hdi(UNDP).value, 0.6502, 5e-5);
  assert.deepEqual(calc(HDI).table.rows.map((r) => r[3]), [0.7692, 0.6667, 0.4667, 0.5667, 0.6306, 0.6502]);
});

test('HDI: the goalposts give 1 at the top and 0 at the bottom, and values beyond them are capped', () => {
  assert.equal(hdi({ ...UNDP, le: 85, eys: 18, mys: 15, gni: 75000 }).value, 1);
  assert.equal(hdi({ ...UNDP, le: 20, eys: 0, mys: 0, gni: 100 }).value, 0);
  const over = hdi({ ...UNDP, le: 90, eys: 25, mys: 20, gni: 200000 });
  assert.equal(over.value, 1);
  assert.deepEqual(over.caps, { health: 'high', eys: 'high', mys: 'high', income: 'high' });
  const under = hdi({ ...UNDP, le: 19, gni: 50 });
  assert.equal(under.health, 0);
  assert.equal(under.income, 0);
  assert.equal(under.value, 0);
  assert.equal(under.caps.income, 'low');
  near(hdi({ ...UNDP, eys: 25, mys: 7.5 }).education, 0.75, 1e-12);
  assert.match(calc(HDI, { le: '90', eys: '25' }).rows.find((r) => r.label === 'Health index').hint, /^Capped at 1: life expectancy/);
  assert.match(calc(HDI, { eys: '25' }).rows.find((r) => r.label === 'Education index').hint, /expected years capped at the goalpost/);
});

test('HDI: the geometric mean punishes a weak dimension (indices 0.8, 0.5 and 0.5 give 0.585, not 0.6)', () => {
  const h = hdi({ le: 80, eys: 10, mys: 5, gni: Math.E ** 5, leMin: 0, leMax: 100, eysMax: 20, mysMax: 10, gniMin: 1, gniMax: Math.E ** 10 });
  near(h.health, 0.8, 1e-12);
  near(h.education, 0.5, 1e-12);
  near(h.income, 0.5, 1e-12);
  near(h.value, Math.cbrt(0.2), 1e-12);
  assert.ok(h.value < (0.8 + 0.5 + 0.5) / 3);
});

test('HDI: typed goalposts change the indices, and impossible goalposts or band limits are rejected', () => {
  near(val(HDI, { leMax: '90' }, 'Health index'), 50 / 70, 5e-4);
  near(val(HDI, { mysMax: '10' }, 'Education index'), (12 / 18 + 0.7) / 2, 5e-4);
  near(val(HDI, { gniMin: '500' }, 'Income index'), Math.log(13) / Math.log(150), 5e-4);
  fails(HDI, { leMax: '20' }, /life expectancy maximum must be above its minimum/);
  fails(HDI, { gniMax: '100' }, /GNI maximum must be above its minimum/);
  fails(HDI, { medium: '0.8' }, /band limits must rise/);
  fails(HDI, { veryHigh: '1.5' }, /at most 1/);
  fails(HDI, { le: '19' }, /at least 20/);
  fails(HDI, { gni: '0' }, /greater than 0/);
  fails(HDI, { eys: '41' }, /at most 40/);
});

test('HDI: bands use the HDI to three decimals, with limits at 0.550, 0.700 and 0.800', () => {
  const band = (x) => hdiBand(x, CUTS);
  assert.deepEqual([0.549, 0.5496, 0.55, 0.699, 0.6996, 0.7, 0.799, 0.7996, 0.8, 1].map(band), ['Low', 'Medium', 'Medium', 'Medium', 'High', 'High', 'High', 'Very high', 'Very high', 'Very high']);
  assert.equal(val(HDI, { high: '0.65' }, 'Human development band'), 'High');
  assert.equal(val(HDI, { high: '0.66' }, 'Human development band'), 'Medium');
  assert.equal(val(HDI, { medium: '0.7', high: '0.8', veryHigh: '0.9' }, 'Human development band'), 'Low');
});

test('MPI: H 0.30 × A 0.45 gives 0.135, and 40 poor out of 100 at an intensity of 50% gives 0.2', () => {
  const v = { mode: 'mpi' };
  near(val(HDI, v, 'Multidimensional Poverty Index'), 0.135, 1e-12);
  near(val(HDI, v, 'Headcount ratio (H)'), 0.3, 1e-12);
  near(val(HDI, v, 'Intensity of poverty (A)'), 0.45, 1e-12);
  assert.equal(calc(HDI, v).note, undefined);
  near(mpi({ people: 100, poor: 40, intensity: 50 }).value, 0.2, 1e-12);
  near(val(HDI, { ...v, people: '100', poor: '40', intensity: '50' }, 'Multidimensional'), 0.2, 1e-12);
});

test('MPI: nobody poor gives 0, the poor cannot outnumber the people, and a low intensity carries a note', () => {
  const v = { mode: 'mpi', poor: '0' };
  assert.equal(val(HDI, v, 'Multidimensional'), 0);
  assert.match(calc(HDI, v).rows[2].hint, /No one is poor/);
  assert.equal(calc(HDI, v).note, undefined);
  fails(HDI, { mode: 'mpi', poor: '1001' }, /cannot be more than the number of people/);
  fails(HDI, { mode: 'mpi', people: '0' }, /at least 1/);
  fails(HDI, { mode: 'mpi', intensity: '101' }, /at most 100/);
  assert.match(calc(HDI, { mode: 'mpi', intensity: '20' }).note, /at least one third of the weighted indicators/);
});

test('FGT: the defaults give headcount 0.5, poverty gap 0.16, squared gap 0.0695 and an income-gap ratio of 0.32', () => {
  const v = { mode: 'fgt' };
  near(val(HDI, v, 'Headcount ratio'), 0.5, 1e-12);
  near(val(HDI, v, 'Poverty gap index'), 0.16, 1e-12);
  near(val(HDI, v, 'Squared poverty gap'), 0.0695, 1e-12);
  near(val(HDI, v, 'Income-gap ratio'), 0.32, 1e-12);
  near(val(HDI, v, 'Mean shortfall'), 32, 1e-9);
  const t = calc(HDI, v).table.rows;
  assert.equal(t.length, 10);
  assert.deepEqual(t.map((r) => r[2]), ['Yes', 'Yes', 'Yes', 'Yes', 'Yes', 'No', 'No', 'No', 'No', 'No']);
  assert.deepEqual(t[0], [1, 40, 'Yes', 0.6, 0.36]);
});

test('FGT: a person exactly on the line is not poor, and the extremes are 0 and 1', () => {
  const v = { mode: 'fgt', line: '100' };
  const edge = calc(HDI, { ...v, incomes: '100, 50' });
  assert.equal(edge.rows[0].value, 0.5);
  assert.equal(edge.rows[1].value, 0.25);
  assert.equal(edge.rows[3].value, 0.5);
  const none = calc(HDI, { ...v, incomes: '150 200\n300' });
  assert.deepEqual(none.rows.map((r) => r.value), [0, 0, 0, 0]);
  const all = fgt([0, 0, 0], 100);
  assert.deepEqual([all.headcount, all.gap, all.squared, all.incomeGap], [1, 1, 1, 1]);
});

test('FGT: 0 ≤ FGT2 ≤ FGT1 ≤ FGT0 ≤ 1, FGT1 = FGT0 × income-gap ratio, and the indices ignore the units', () => {
  let seed = 99;
  const next = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let k = 0; k < 200; k++) {
    const incomes = Array.from({ length: 1 + Math.floor(next() * 40) }, () => Math.round(next() * 300));
    const line = 20 + Math.floor(next() * 200);
    const f = fgt(incomes, line);
    assert.ok(f.squared >= 0 && f.squared <= f.gap + 1e-12 && f.gap <= f.headcount + 1e-12 && f.headcount <= 1);
    near(f.gap, f.headcount * f.incomeGap, 1e-12);
    if (f.poor) assert.ok(f.squared >= (f.gap * f.gap) / f.headcount - 1e-12);
    const scaled = fgt(incomes.map((y) => y * 7), line * 7);
    near(scaled.gap, f.gap, 1e-12);
    near(scaled.squared, f.squared, 1e-12);
  }
});

test('FGT: separators vary and bad incomes are explained', () => {
  const same = (incomes) => val(HDI, { mode: 'fgt', incomes }, 'Headcount ratio');
  assert.equal(same('40, 55, 70, 80, 95, 110, 130, 160, 200, 300'), same('40 55 70 80 95 110 130 160 200 300'));
  assert.equal(same('40;55\n70\t80,95,110,130,160,200,300'), 0.5);
  fails(HDI, { mode: 'fgt', incomes: '40, -5' }, /every value must be between 0 and/);
  fails(HDI, { mode: 'fgt', incomes: '40, abc' }, /Incomes: "abc" is not a number/);
  fails(HDI, { mode: 'fgt', incomes: '' }, /Incomes: enter at least 1 number/);
  fails(HDI, { mode: 'fgt', incomes: Array.from({ length: 201 }, () => '50').join(' ') }, /at most 200 values/);
  fails(HDI, { mode: 'fgt', line: '0' }, /greater than 0/);
  fails(HDI, { mode: 'fgt', incomes: '5e12' }, /every value must be between 0 and/);
});
