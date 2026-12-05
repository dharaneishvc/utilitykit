import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/science-more.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { classifyKoppen, deMartonne, martonneBand, parseMonthly } from '../../site/src/lib/science-climate.js';
import { parseSeries, fertility, mortalityRates, standardise } from '../../site/src/lib/science-demography.js';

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
const list = (text) => text.split(',').map(Number);

test('every tool uses a topic of the science subject, and the two groups are the ones the spec names', () => {
  const topics = CATEGORY_BY_ID.science.topics;
  for (const t of tools) assert.ok(topics.includes(t.group), `${t.id}: "${t.group}" is not a science topic`);
  assert.equal(tool('koppen-climate-classifier').group, 'Geography');
  assert.equal(tool('demographic-rates-calculator').group, 'Population and demography');
});

// ---- Köppen climate classification ----

// [expected code, temperatures Jan–Dec (°C), rainfall Jan–Dec (mm)]. The first group is made up to hit one rule each; the last are approximate normals.
const STATIONS = [
  ['Af', '27, 27.5, 28, 28.3, 28.5, 28.3, 28, 28, 27.8, 27.6, 27, 26.7', '220, 110, 170, 150, 170, 150, 145, 155, 160, 165, 250, 300'],
  ['Am', '26, 27, 28, 29, 28, 27, 26, 26, 26, 26, 26, 26', '20, 30, 60, 120, 300, 600, 700, 600, 400, 250, 120, 40'],
  ['Aw', '24, 26, 29, 32, 33, 31, 28, 27, 27, 27, 25, 23', '5, 5, 10, 15, 60, 220, 330, 300, 200, 60, 15, 5'],
  ['BWh', '15, 17, 21, 26, 31, 34, 35, 35, 32, 27, 21, 16', '5, 5, 3, 1, 0, 0, 0, 0, 0, 1, 3, 7'],
  ['BWk', '-5, -1, 6, 13, 19, 24, 27, 25, 19, 12, 4, -3', '5, 5, 8, 10, 10, 5, 3, 3, 3, 5, 5, 5'],
  ['BSh', '18, 20, 24, 29, 33, 34, 31, 29, 29, 28, 24, 20', '15, 15, 12, 8, 12, 60, 190, 180, 100, 15, 4, 8'],
  ['BSk', '-3, 0, 5, 11, 16, 21, 24, 23, 17, 10, 3, -2', '25, 25, 25, 25, 25, 25, 25, 25, 25, 25, 25, 25'],
  ['Csa', '9, 10, 12, 15, 19, 23, 26, 26, 23, 18, 13, 10', '80, 70, 60, 40, 25, 10, 2, 5, 20, 55, 80, 90'],
  ['Csb', '8, 9, 10, 12, 15, 18, 20, 20, 18, 14, 11, 9', '100, 90, 80, 50, 40, 20, 8, 10, 30, 70, 100, 110'],
  ['Cwa', '14, 17, 22, 28, 32, 33, 30, 29, 29, 26, 21, 15', '20, 15, 15, 10, 15, 150, 300, 300, 200, 15, 5, 10'],
  ['Cfa', '4, 5.5, 9.5, 15.5, 20.5, 24.5, 28.5, 28.5, 24.5, 19.5, 13, 6.5', '60, 65, 90, 90, 100, 150, 150, 160, 120, 60, 55, 45'],
  ['Cfc', '1, 1, 2, 4, 7, 9.5, 11, 11, 9, 6, 3, 1.5', '110, 90, 90, 70, 60, 60, 70, 80, 110, 130, 130, 120'],
  ['Dfa', '-10, -8, -1, 8, 15, 21, 24, 23, 16, 9, 1, -7', '30, 30, 40, 60, 80, 90, 100, 90, 70, 60, 50, 40'],
  ['Dfb', '-6.5, -6, -0.5, 7, 14, 17.5, 19.5, 17.5, 11.5, 5, -1.5, -5.5', '52, 43, 38, 40, 57, 80, 85, 85, 65, 65, 50, 50'],
  ['Dfc', '-20, -17, -10, -1, 6, 13, 16, 13, 7, -1, -11, -17', '40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40, 40'],
  ['Dwd', '-46, -40, -30, -13, 2, 12, 16, 11, 3, -14, -34, -43', '5, 4, 3, 5, 15, 30, 45, 40, 25, 12, 8, 6'],
  ['ET', '-20, -20, -15, -8, -2, 3, 6, 4, -1, -8, -15, -20', '10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10'],
  ['EF', '-30, -30, -25, -20, -10, -5, -2, -3, -10, -20, -28, -30', '5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5'],
  ['Af', '26.8, 27.3, 27.9, 28.3, 28.6, 28.5, 28.2, 28.2, 28, 27.9, 27.3, 26.8', '220, 110, 170, 150, 170, 150, 145, 155, 160, 165, 250, 300'], // Singapore-like
  ['Aw', '24.2, 25.2, 27.5, 29.2, 30.3, 29.2, 27.9, 27.5, 27.6, 28.2, 27.2, 25.5', '0.5, 0.4, 0.1, 0.5, 11, 505, 830, 550, 340, 75, 14, 4'], // Mumbai-like
  ['BWh', '14, 15.2, 17.8, 21.4, 25.1, 27.7, 28.4, 28.4, 26.5, 23.4, 19.1, 15.6', '5.3, 3.6, 3.1, 1.1, 0.5, 0, 0, 0, 0, 0.8, 3.8, 5.9'], // Cairo-like
  ['Cfb', '5.2, 5.3, 7.6, 9.9, 13.3, 16.4, 18.7, 18.5, 15.5, 12, 8.2, 5.7', '55, 41, 41, 44, 49, 45, 45, 49, 49, 68, 59, 55'], // London-like
];

const KOPPEN = 'koppen-climate-classifier';
const koppen = (temps, rain, extra = {}) => value(KOPPEN, { temps, rain, ...extra }, 'Köppen climate type');

test('Köppen: every rule of Peel et al. (2007) is reached and gives the expected type', () => {
  for (const [code, temps, rain] of STATIONS) assert.equal(koppen(temps, rain).split(':')[0], code, `${code} station`);
});

test('Köppen: the default station is Cfb (temperate oceanic) with the worked statistics', () => {
  assert.equal(koppen(tool(KOPPEN).inputs[0].value, tool(KOPPEN).inputs[1].value), 'Cfb: Temperate oceanic');
  const v = (label) => value(KOPPEN, {}, label);
  near(v('Mean annual temperature'), 136.3 / 12);
  near(v('Annual temperature range'), 18.7 - 5.2);
  assert.equal(v('Annual rainfall'), 600);
  assert.equal(v('Driest month'), 'February (41 mm)');
  assert.equal(v('Wettest month'), 'October (68 mm)');
  assert.equal(v('Share of rain'), 46.8); // 281 of 600 mm fall from April to September
  near(v('Dryness limit'), 10 * (2 * (136.3 / 12) + 14)); // rain is spread through the year, so Pth = 2 × MAT + 14
  near(v('de Martonne'), 600 / (136.3 / 12 + 10));
  assert.match(calc(KOPPEN).rows.find((r) => r.label === 'Rainfall season').hint, /44 mm.*s needs below 40 mm/); // driest summer month 44 mm, so not s
});

test('Köppen: the table lists 12 months and marks the extremes', () => {
  const { table } = calc(KOPPEN);
  assert.equal(table.rows.length, 12);
  const marks = Object.fromEntries(table.rows.map((r) => [r[0], r[4]]));
  assert.equal(marks.July, 'hottest');
  assert.equal(marks.January, 'coldest');
  assert.equal(marks.October, 'wettest');
  assert.equal(marks.February, 'driest');
  assert.equal(marks.March, 'driest'); // tied at 41 mm
  assert.equal(marks.April, '');
  assert.equal(table.rows.filter((r) => r[3] === 'Summer').map((r) => r[0]).join(), 'April,May,June,July,August,September');
});

test('Köppen: the southern hemisphere uses October–March as summer, so shifting the months by six gives the same type', () => {
  const rotate = (text) => list(text).slice(6).concat(list(text).slice(0, 6)).join(', ');
  for (const [code, temps, rain] of STATIONS.filter(([c]) => ['Csa', 'Cwa', 'Dfb', 'BSh'].includes(c))) {
    assert.equal(koppen(rotate(temps), rotate(rain), { hemisphere: 'south' }).split(':')[0], code, code);
  }
  const south = calc(KOPPEN, { hemisphere: 'south' }).table.rows.filter((r) => r[3] === 'Summer').map((r) => r[0]);
  assert.equal(south.join(), 'January,February,March,October,November,December');
});

test('Köppen: the cold-month limit decides C or D for a station between −3 and 0 °C', () => {
  const temps = '-1, 0, 4, 9, 14, 18, 20, 19, 15, 9, 4, 0';
  const rain = '60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60, 60';
  assert.equal(koppen(temps, rain, { coldLimit: '-3' }).split(':')[0], 'Cfb');
  assert.equal(koppen(temps, rain, { coldLimit: '0' }).split(':')[0], 'Dfb');
});

test('Köppen: boundary values (exactly 10 °C, 18 °C, 60 mm and the 70% share)', () => {
  const cold = classifyKoppen([-5, -5, -3, 0, 5, 8, 10, 9, 6, 2, -2, -4], Array(12).fill(50));
  assert.equal(cold.code, 'Dfc'); // a hottest month of exactly 10 °C is not polar
  const hot18 = classifyKoppen([18, 18, 19, 20, 21, 22, 23, 23, 22, 21, 20, 19], Array(12).fill(100));
  assert.equal(hot18.code, 'Af'); // coldest month of exactly 18 °C is tropical, and exactly 60 mm is not below the Af limit
  assert.equal(classifyKoppen(Array(12).fill(20), [60, ...Array(11).fill(100)]).code, 'Af');
  assert.equal(classifyKoppen(Array(12).fill(20), [59.9, ...Array(11).fill(100)]).code, 'Am');
  const flat = Array(12).fill(10); // MAT 10 °C
  const pth = (rain) => classifyKoppen(flat, rain).stats.pth;
  near(pth([12, 11, 11, 5, 5, 5, 5, 5, 5, 12, 12, 12]), 20, 1e-12); // exactly 70% in October–March: Pth = 2 × MAT
  near(pth([12, 11, 11, 5, 5, 5, 5, 5, 6, 12, 12, 11]), 34, 1e-12); // 69%: spread through the year, 2 × MAT + 14
  near(pth([5, 5, 5, 12, 12, 12, 11, 11, 12, 5, 5, 5]), 48, 1e-12); // exactly 70% in April–September: 2 × MAT + 28
});

test('Köppen: a dry station with no rain at all is a hot or cold desert, and the aridity index is not defined below −10 °C', () => {
  assert.equal(koppen('20, 22, 25, 28, 30, 31, 31, 31, 30, 28, 24, 21', '0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0').split(':')[0], 'BWh');
  assert.match(value(KOPPEN, { temps: '-46, -40, -30, -13, 2, 12, 16, 11, 3, -14, -34, -43' }, 'de Martonne'), /Not defined/);
});

test('Köppen: invalid lists are rejected with a clear message', () => {
  fails(KOPPEN, { temps: '1, 2, 3' }, /exactly 12 monthly values.*not 3/);
  fails(KOPPEN, { rain: '1 2 3 4 5 6 7 8 9 10 11 12 13' }, /exactly 12/);
  fails(KOPPEN, { rain: '1, 2, x, 4, 5, 6, 7, 8, 9, 10, 11, 12' }, /"x" is not a number/);
  fails(KOPPEN, { temps: '100, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12' }, /between/);
  fails(KOPPEN, { rain: '-5, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12' }, /between/);
  assert.throws(() => parseMonthly('1, 2', 'Rain', 0, 10), /exactly 12/);
});

test('de Martonne index P/(T + 10) and its bands', () => {
  near(deMartonne(600, 11.4), 600 / 21.4);
  assert.equal(deMartonne(600, -10), null);
  assert.equal(deMartonne(600, -25), null);
  for (const [index, band] of [[4.9, /^Desert/], [5, /^Semi-desert/], [10, /^Semi-arid/], [20, /^Sub-humid/], [30, /^Humid/], [60, /^Perhumid/], [250, /^Perhumid/]]) {
    assert.match(martonneBand(index), band, `index ${index}`);
  }
});

// ---- Demography ----

const DEMOGRAPHY = 'demographic-rates-calculator';

test('fertility: the default rates give TFR 2.24, GRR 1.09, NRR 1.03 and a mean age of 28.0', () => {
  const v = (label) => value(DEMOGRAPHY, {}, label);
  near(v('Total fertility rate'), 2.24); // 5 × (35 + 120 + 140 + 90 + 45 + 15 + 3) / 1000
  near(v('Gross reproduction rate'), 2.24 / 2.05);
  near(v('Net reproduction rate'), (5 * 422.49) / 1000 / 2.05);
  near(v('Mean age of childbearing'), 12555 / 448); // Σ f · midpoint / Σ f
  near(v('TFR that gives replacement'), 2.24 / ((5 * 422.49) / 1000 / 2.05));
  assert.equal(v('TFR against'), 'Above by 0.14 children per woman');
  const { table } = calc(DEMOGRAPHY);
  assert.equal(table.rows.length, 8);
  assert.equal(table.rows[0][0], '15–19');
  near(table.rows[7][3], 2.24);
});

test('fertility: with no mortality the NRR equals the GRR, and a missing survival list leaves the NRR out', () => {
  const noDeaths = { surv: '1, 1, 1, 1, 1, 1, 1' };
  near(value(DEMOGRAPHY, noDeaths, 'Net reproduction rate'), value(DEMOGRAPHY, noDeaths, 'Gross reproduction rate'));
  const out = calc(DEMOGRAPHY, { surv: '' });
  assert.ok(!out.rows.some((r) => r.label.startsWith('Net reproduction')));
  assert.match(out.note, /survival ratios/);
  assert.equal(value(DEMOGRAPHY, { asfr: '0, 0, 0, 0, 0, 0, 0', surv: '' }, 'Total fertility rate'), 0);
  assert.equal(value(DEMOGRAPHY, { asfr: '30, 110, 130, 80, 40, 12, 2', surv: '' }, 'TFR against'), 'Below by 0.08 children per woman'); // TFR 2.02
  assert.equal(value(DEMOGRAPHY, { asfr: '30, 120, 130, 80, 40, 18, 2', surv: '' }, 'TFR against'), 'At replacement level'); // TFR 2.10
});

test('fertility: wrong list length, impossible rates and a missing sex ratio are rejected', () => {
  fails(DEMOGRAPHY, { asfr: '35, 120, 140' }, /exactly 7 values/);
  fails(DEMOGRAPHY, { asfr: '35, 120, 140, 90, 45, 15, 1500' }, /at most 1000/);
  fails(DEMOGRAPHY, { asfr: '35, 120, -140, 90, 45, 15, 3' }, /at least 0/);
  fails(DEMOGRAPHY, { asfr: '' }, /Enter the seven age-specific/);
  fails(DEMOGRAPHY, { srb: '' }, /sex ratio at birth/);
  fails(DEMOGRAPHY, { surv: '0.95, 0.95, 1.2, 0.94, 0.94, 0.93, 0.93' }, /at most 1/);
  fails(DEMOGRAPHY, { surv: '0.95, 0.95' }, /exactly 7 values/);
  const f = fertility([100, 100, 100, 100, 100, 100, 100], 1.05, null);
  near(f.tfr, 3.5);
  assert.equal(f.nrr, null);
});

test('mortality: 700 infant, 450 neonatal, 900 under-five and 40 maternal deaths in 25 000 births', () => {
  const v = (label) => value(DEMOGRAPHY, { mode: 'mortality' }, label);
  near(v('Infant mortality rate'), 28);
  near(v('Neonatal mortality rate'), 18);
  near(v('Post-neonatal mortality rate'), 10);
  near(v('Under-five mortality rate'), 36);
  near(v('Maternal mortality ratio'), 160);
  const { table } = calc(DEMOGRAPHY, { mode: 'mortality' });
  assert.equal(table.rows.length, 5);
  assert.deepEqual(table.rows[2], ['Post-neonatal mortality rate', 250, 25000, 10, '1000 live births']);
  near(mortalityRates({ births: 1000, infant: 10, neonatal: 4, under5: 12, maternal: 1 }).mmr, 100);
});

test('mortality: counts that cannot be nested are rejected', () => {
  const m = { mode: 'mortality' };
  fails(DEMOGRAPHY, { ...m, neonatalDeaths: '800' }, /Neonatal deaths.*cannot exceed infant deaths/);
  fails(DEMOGRAPHY, { ...m, under5Deaths: '600' }, /Infant deaths cannot exceed under-five/);
  fails(DEMOGRAPHY, { ...m, births: '500' }, /cannot exceed live births/);
  fails(DEMOGRAPHY, { ...m, maternalDeaths: '30000' }, /cannot exceed live births/);
  fails(DEMOGRAPHY, { ...m, births: '' }, /live births/);
  fails(DEMOGRAPHY, { ...m, births: '0' }, /at least 1/);
});

test('standardised death rates: crude 10.3, direct 9.35, expected deaths 1016.9, SMR 101.3', () => {
  const v = (label) => value(DEMOGRAPHY, { mode: 'sdr' }, label);
  near(v('Crude death rate'), 10.3);
  near(v('Direct standardised death rate'), 9.35);
  near(v('Observed deaths'), 1030);
  near(v('Expected deaths'), 60 + 130 + 250 + (500 / 13000) * 15000, 1e-12);
  near(v('Standardised mortality ratio'), (1030 / 1016.923077) * 100, 1e-7);
  near(v('Indirect standardised death rate'), (1030 / 1016.923077) * 9.25, 1e-7);
  near(v('Crude death rate of the standard population'), 9.25);
  const { table } = calc(DEMOGRAPHY, { mode: 'sdr' });
  assert.equal(table.rows.length, 5);
  assert.deepEqual(table.rows[4].slice(0, 3), ['Total', 100000, 1030]);
});

test('standardised death rates: the same population and deaths give an SMR of 100 and equal crude, direct and indirect rates', () => {
  const same = { mode: 'sdr', pop: '30000, 50000, 20000', deaths: '90, 150, 400', stdPop: '30000, 50000, 20000', stdDeaths: '90, 150, 400' };
  near(value(DEMOGRAPHY, same, 'Standardised mortality ratio'), 100);
  const crude = value(DEMOGRAPHY, same, 'Crude death rate');
  near(crude, 6.4);
  near(value(DEMOGRAPHY, same, 'Direct standardised death rate'), crude);
  near(value(DEMOGRAPHY, same, 'Indirect standardised death rate'), crude);
  const s = standardise([10, 20], [1, 4], [20, 10], [1, 3]);
  near(s.direct, ((1 / 10) * 20 + (4 / 20) * 10) / 30 * 1000);
  near(s.expected, (1 / 20) * 10 + (3 / 10) * 20);
});

test('standardised death rates: mismatched or impossible lists are rejected', () => {
  const sdr = { mode: 'sdr' };
  fails(DEMOGRAPHY, { ...sdr, deaths: '60, 120, 250' }, /same number of age groups/);
  fails(DEMOGRAPHY, { ...sdr, pop: '100000' , deaths: '5', stdPop: '1000', stdDeaths: '5' }, /2 to 30 age groups/);
  fails(DEMOGRAPHY, { ...sdr, deaths: '60, 120, 250, 60000' }, /cannot exceed the population/);
  fails(DEMOGRAPHY, { ...sdr, stdDeaths: '0, 0, 0, 0' }, /no deaths/);
  fails(DEMOGRAPHY, { ...sdr, pop: '20000, 0, 25000, 15000' }, /greater than 0/);
  fails(DEMOGRAPHY, { ...sdr, stdPop: '' }, /standard population/);
  assert.throws(() => parseSeries('1, 2', 'Rates', { count: 3 }), /exactly 3 values/);
});
