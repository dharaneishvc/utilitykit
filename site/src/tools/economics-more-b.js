import { fail, round, parseList } from '../core/kit.js';
import { fmt } from '../core/format.js';
import { N, I, S, T, TA } from '../lib/inputs.js';
import { parsePairs, baseRow, shiftBase, linkRelatives, chainIndex, averageGrowth, splice, deflate } from '../lib/economics-index.js';
import { hdi, hdiBand, mpi, fgt } from '../lib/economics-development.js';

// Topics declared for the economics category in categories.js.
const INFLATION = 'Inflation and unemployment';
const DEVELOPMENT = 'Growth and development';

const num = (x) => fmt(round(x, 4));
const last = (xs) => xs[xs.length - 1];
const rate = (x) => (x == null ? 'Not defined: needs a positive first and last value' : round(x, 2));

// ---------- Index numbers: base shifting, splicing, chain and deflating ----------

const SERIES = { what: 'Index series' };

function shiftOutput(v) {
  const rows = parsePairs(v.series, SERIES);
  const base = baseRow(rows, v.newBase);
  const s = shiftBase(rows, base);
  const end = last(s.rows);
  return {
    rows: [
      { label: `Index for ${end.label} with ${base.label} = 100`, value: round(end.converted, 2), hint: `${num(end.value)} ÷ ${num(base.value)} × 100` },
      { label: 'Factor used', value: round(s.factor, 6), hint: `100 ÷ ${num(base.value)}, the old index of ${base.label}: every year is multiplied by it` },
      { label: `Change from ${base.label} to ${end.label}`, value: round(end.converted - 100, 2), fmt: 'pct', hint: 'The new-base index minus 100' },
    ],
    table: {
      caption: 'Index on the new base',
      head: ['Year', 'Original index', `Index with ${base.label} = 100`],
      fmt: ['raw', 'num', 'num'],
      rows: s.rows.map((r) => [r.label, r.value, round(r.converted, 2)]),
    },
  };
}

function spliceOutput(v) {
  const toNew = v.direction === 'new';
  const s = splice(parsePairs(v.series, SERIES), parsePairs(v.series2, { what: 'New series' }), { link: v.link.trim(), toNew });
  const end = last(s.rows);
  return {
    rows: [
      { label: `Spliced index for ${end.label} on the ${toNew ? 'new' : 'old'} base`, value: round(end.value, 2), hint: `Old values up to ${s.at.label}, new values after it` },
      {
        label: 'Splicing factor', value: round(s.factor, 6),
        hint: toNew ? `New ÷ old in ${s.at.label} (${num(s.newValue)} ÷ ${num(s.oldValue)}), applied to the old series` : `Old ÷ new in ${s.at.label} (${num(s.oldValue)} ÷ ${num(s.newValue)}), applied to the new series`,
      },
      { label: 'Link year', value: s.at.label, hint: 'The year the two series are matched at' },
    ],
    table: {
      caption: 'The spliced series',
      head: ['Year', 'Old series', 'New series', 'Spliced series', 'Taken from'],
      fmt: ['raw', 'num', 'num', 'num', 'raw'],
      rows: s.rows.map((r) => [r.label, r.old ?? '', r.new ?? '', round(r.value, 2), r.from]),
    },
  };
}

function chainOutput(v) {
  const links = parsePairs(v.series, { what: 'Link relatives' });
  const base = baseRow(links, v.newBase);
  const c = chainIndex(links, base);
  const end = last(c);
  return {
    rows: [
      { label: `Chain index for ${end.label} with ${base.label} = 100`, value: round(end.chain, 2), hint: 'Each link relative × the previous chain index ÷ 100' },
      { label: 'Average growth per period', value: rate(averageGrowth(c[0].chain, end.chain, c.length - 1)), fmt: 'pct', hint: 'Compound growth of the chain index from the first to the last period' },
    ],
    table: {
      caption: 'Chain index',
      head: ['Year', 'Link relative', `Chain index (${base.label} = 100)`, 'Change on the period before (%)'],
      fmt: ['raw', 'num', 'num', 'num'],
      rows: c.map((r, k) => [r.label, k ? r.value : '', round(r.chain, 2), k ? round(r.value - 100, 2) : '']),
    },
    note: 'The first period’s link relative is not used: it would link to a period before the series.',
  };
}

function linkOutput(v) {
  const l = linkRelatives(parsePairs(v.series, SERIES));
  const end = last(l);
  return {
    rows: [
      { label: `Link relative for ${end.label}`, value: round(end.link, 2), hint: `${num(end.value)} ÷ ${num(l[l.length - 2].value)} × 100` },
      { label: 'Average growth per period', value: rate(averageGrowth(l[0].value, end.value, l.length - 1)), fmt: 'pct', hint: 'Compound growth of the index from the first to the last period' },
    ],
    table: {
      caption: 'Link relatives',
      head: ['Year', 'Index', 'Link relative', 'Change on the period before (%)'],
      fmt: ['raw', 'num', 'num', 'num'],
      rows: l.map((r) => [r.label, r.value, r.link == null ? '' : round(r.link, 2), r.link == null ? '' : round(r.link - 100, 2)]),
    },
  };
}

function deflateOutput(v) {
  const index = parsePairs(v.series, SERIES);
  const base = baseRow(index, v.newBase);
  const d = deflate(parsePairs(v.values, { what: 'Values', index: false }), index, base);
  const first = d[0];
  const end = last(d);
  const growth = (a, b) => (a > 0 ? round((b / a - 1) * 100, 2) : 'Not defined: the first value is zero');
  const average = (a, b) => averageGrowth(a, b, d.length - 1);
  const span = `${first.label} to ${end.label}`;
  return {
    rows: [
      { label: `Real value for ${end.label} at ${base.label} prices`, value: round(end.real, 2), fmt: 2, hint: `${num(end.nominal)} ÷ (${num(end.index)} ÷ 100)` },
      { label: `Nominal growth, ${span}`, value: growth(first.nominal, end.nominal), fmt: 'pct', hint: average(first.nominal, end.nominal) == null ? undefined : `${round(average(first.nominal, end.nominal), 2)}% a period on average` },
      { label: `Real growth, ${span}`, value: growth(first.real, end.real), fmt: 'pct', hint: average(first.real, end.real) == null ? undefined : `${round(average(first.real, end.real), 2)}% a period on average` },
      { label: `Price rise, ${span}`, value: round((end.index / first.index - 1) * 100, 2), fmt: 'pct', hint: 'The change in the index over the same years' },
    ],
    table: {
      caption: `Real values at ${base.label} prices`,
      head: ['Year', 'Nominal value', `Index (${base.label} = 100)`, 'Real value', 'Real growth on the period before (%)'],
      fmt: ['raw', 2, 'num', 2, 'num'],
      rows: d.map((r, k) => [r.label, r.nominal, round(r.index, 2), round(r.real, 2), k && d[k - 1].real > 0 ? round((r.real / d[k - 1].real - 1) * 100, 2) : '']),
    },
  };
}

const INDEX_MODES = { shift: shiftOutput, splice: spliceOutput, chain: chainOutput, link: linkOutput, deflate: deflateOutput };

// ---------- Human development index, MPI and poverty measures ----------

const MAX_INCOMES = 200;

const capHint = (cap, what, fallback) => (cap === 'high' ? `Capped at 1: ${what} is above its goalpost` : cap === 'low' ? `Set to 0: ${what} is below its goalpost` : fallback);

function hdiOutput(v) {
  if (!(v.medium > 0 && v.medium < v.high && v.high < v.veryHigh && v.veryHigh <= 1)) fail('The band limits must rise: medium < high < very high, between 0 and 1');
  const h = hdi(v);
  const up = (lo, hi) => `${fmt(lo)} to ${fmt(hi)}`;
  const schoolCaps = [h.caps.eys && 'expected years', h.caps.mys && 'mean years'].filter(Boolean).join(' and ');
  return {
    rows: [
      { label: 'Human Development Index (HDI)', value: round(h.value, 3), fmt: 3, hint: 'The geometric mean of the health, education and income indices' },
      { label: 'Human development band', value: hdiBand(h.value, [v.medium, v.high, v.veryHigh]), hint: `Low below ${v.medium}, medium from ${v.medium}, high from ${v.high}, very high from ${v.veryHigh}, judged on the HDI to three decimals` },
      { label: 'Health index', value: round(h.health, 3), fmt: 3, hint: capHint(h.caps.health, 'life expectancy', `(${v.le} − ${v.leMin}) ÷ (${v.leMax} − ${v.leMin})`) },
      { label: 'Education index', value: round(h.education, 3), fmt: 3, hint: `Mean of ${round(h.eysIndex, 3)} (expected years) and ${round(h.mysIndex, 3)} (mean years)${schoolCaps ? `; ${schoolCaps} capped at the goalpost` : ''}` },
      { label: 'Income index', value: round(h.income, 3), fmt: 3, hint: capHint(h.caps.income, 'GNI per person', 'Logarithm of GNI between its goalposts') },
    ],
    table: {
      caption: 'How the index is built',
      head: ['Step', 'Value', 'Goalposts', 'Index'],
      fmt: ['raw', 'num', 'raw', 'num'],
      rows: [
        ['Life expectancy at birth (years)', v.le, up(v.leMin, v.leMax), round(h.health, 4)],
        ['Expected years of schooling', v.eys, up(0, v.eysMax), round(h.eysIndex, 4)],
        ['Mean years of schooling', v.mys, up(0, v.mysMax), round(h.mysIndex, 4)],
        ['Education index (mean of the two schooling indices)', '', '', round(h.education, 4)],
        ['GNI per person (PPP $)', v.gni, `${up(v.gniMin, v.gniMax)}, on a log scale`, round(h.income, 4)],
        ['HDI (geometric mean of the three indices)', '', '', round(h.value, 4)],
      ],
    },
  };
}

function mpiOutput(v) {
  const m = mpi(v);
  return {
    rows: [
      { label: 'Multidimensional Poverty Index (MPI)', value: round(m.value, 4), hint: 'Headcount ratio H × intensity A' },
      { label: 'Headcount ratio (H)', value: round(m.h, 4), hint: `${fmt(v.poor, 'int')} of ${fmt(v.people, 'int')} people are multidimensionally poor (${round(m.h * 100, 2)}%)` },
      { label: 'Intensity of poverty (A)', value: round(m.a, 4), hint: v.poor ? `The poor are deprived in ${v.intensity}% of the weighted indicators on average` : 'No one is poor, so the intensity is not used' },
    ],
    note: v.poor > 0 && v.intensity < 100 / 3 ? 'In the global MPI a person counts as poor only when deprived in at least one third of the weighted indicators, so an intensity below 33.3% cannot occur there. National indices may use another cut-off.' : undefined,
  };
}

function fgtOutput(v) {
  const incomes = parseList(v.incomes, { min: 1, label: 'Incomes' });
  if (incomes.length > MAX_INCOMES) fail(`Incomes: enter at most ${MAX_INCOMES} values`);
  if (incomes.some((y) => y < 0 || y > 1e12)) fail('Incomes: every value must be between 0 and 1,000,000,000,000');
  const f = fgt(incomes, v.line);
  return {
    rows: [
      { label: 'Headcount ratio (FGT0)', value: round(f.headcount, 4), hint: `${f.poor} of ${f.n} people are below the poverty line (${round(f.headcount * 100, 2)}%)` },
      { label: 'Poverty gap index (FGT1)', value: round(f.gap, 4), hint: 'Mean shortfall below the line as a share of the line, counting 0 for those above it' },
      { label: 'Squared poverty gap (FGT2)', value: round(f.squared, 4), hint: 'Gives more weight to the poorest of the poor' },
      { label: 'Income-gap ratio', value: round(f.incomeGap, 4), hint: 'FGT1 ÷ FGT0: the mean shortfall of the poor as a share of the line' },
      f.poor > 0 && { label: 'Mean shortfall of a poor person', value: round(f.incomeGap * v.line, 4), hint: 'Income-gap ratio × poverty line, in the units of the incomes' },
    ],
    table: {
      caption: 'Working for each person',
      head: ['Person', 'Income', 'Below the line?', 'Gap (z − y) ÷ z', 'Squared gap'],
      fmt: ['int', 'num', 'raw', 'num', 'num'],
      rows: incomes.map((y, k) => [k + 1, y, y < v.line ? 'Yes' : 'No', round(f.gaps[k], 4), round(f.gaps[k] ** 2, 4)]),
    },
  };
}

const DEVELOPMENT_MODES = { hdi: hdiOutput, mpi: mpiOutput, fgt: fgtOutput };

export default [
  {
    id: 'index-number-conversion', name: 'Index numbers: base shifting, splicing, chain and deflating', type: 'calc', group: INFLATION,
    desc: 'Shift the base year, splice index series, build a chain index from link relatives and deflate values.',
    keywords: ['base shifting index numbers', 'splicing index numbers', 'chain base index', 'link relatives', 'deflating time series', 'cpi rebasing', 'shifting the base year', 'index number conversion', 'real value from nominal', 'class 11 statistics for economics', 'wpi base year change'],
    inputs: [
      S('mode', 'Convert', [['shift', 'Shift the base year'], ['splice', 'Splice two series'], ['chain', 'Chain index from link relatives'], ['link', 'Link relatives from a fixed-base series'], ['deflate', 'Deflate a value series']]),
      TA('series', 'Index series: year, index', '2018, 100\n2019, 106\n2020, 112\n2021, 121\n2022, 128\n2023, 138', { maxLength: 4000, help: '2 to 60 lines in time order, a year or a label such as 2019-20 first. For the chain index enter link relatives (106 means 6% above the period before)' }),
      TA('series2', 'New series to splice: year, index', '2022, 100\n2023, 108\n2024, 115', { required: false, maxLength: 4000, help: 'The series on the new base: it must share a year with the series above' }),
      T('newBase', 'Base year (becomes 100)', '2021', { required: false, maxLength: 30, help: 'Used to shift, to chain and to deflate (real values are at this year’s prices). Must be one of the years above' }),
      S('direction', 'Splice onto', [['old', 'The old base'], ['new', 'The new base']]),
      T('link', 'Splice at year (optional)', '', { required: false, maxLength: 30, help: 'Blank uses the first year both series share' }),
      TA('values', 'Values to deflate: year, nominal value', '2018, 52000\n2019, 55000\n2020, 56500\n2021, 61000\n2022, 66000\n2023, 70500', { required: false, maxLength: 4000, help: 'Each year must also be in the index series' }),
    ],
    compute: (v) => INDEX_MODES[v.mode](v),
    formula: 'Base shift: new index = index ÷ index of the new base year × 100.\nSplicing at a year both series share: onto the old base the new series is multiplied by old ÷ new in that year; onto the new base the old series is multiplied by new ÷ old; the result uses the old values up to that year and the new values after it.\nLink relative = index ÷ index of the period before × 100. Chain index = link relative × previous chain index ÷ 100, with 100 in the base year (an earlier year is the next chain index × 100 ÷ the next link relative).\nDeflating: real value = nominal value ÷ (index ÷ 100), with the index shifted so the base year is 100: the real values are at that year’s prices.',
    note: 'Splicing at one shared year assumes the old and new series move together: where the agency publishes a linking factor for a rebased series, use that. Index numbers from different baskets are only roughly comparable.',
  },
  {
    id: 'human-development-index-calculator', name: 'Human Development Index, MPI and poverty measures', type: 'calc', group: DEVELOPMENT,
    desc: 'HDI from life expectancy, schooling and income with editable goalposts, plus the MPI (H × A) and FGT poverty measures.',
    keywords: ['HDI calculator', 'human development index', 'UNDP HDI formula', 'multidimensional poverty index', 'MPI', 'poverty gap index', 'headcount ratio', 'FGT index', 'geometric mean', 'life expectancy index', 'class 12 economics human development', 'manav vikas suchkank'],
    inputs: [
      S('mode', 'Measure', [['hdi', 'Human Development Index (HDI)'], ['mpi', 'Multidimensional poverty (MPI)'], ['fgt', 'FGT poverty measures']]),
      N('le', 'HDI: life expectancy at birth', 70, { unit: 'years', min: 20, max: 90 }),
      N('eys', 'HDI: expected years of schooling', 12, { unit: 'years', min: 0, max: 40, help: 'A value above its goalpost counts as the goalpost (UNDP caps it at 18)' }),
      N('mys', 'HDI: mean years of schooling', 7, { unit: 'years', min: 0, max: 30 }),
      N('gni', 'HDI: GNI per person', 6500, { unit: 'PPP $', gt: 0, max: 1e7, help: 'Gross national income per head, in purchasing power parity dollars' }),
      N('leMin', 'HDI goalpost: life expectancy, minimum', 20, { unit: 'years', min: 0, max: 200 }),
      N('leMax', 'HDI goalpost: life expectancy, maximum', 85, { unit: 'years', gt: 0, max: 200 }),
      N('eysMax', 'HDI goalpost: expected schooling, maximum', 18, { unit: 'years', gt: 0, max: 100 }),
      N('mysMax', 'HDI goalpost: mean schooling, maximum', 15, { unit: 'years', gt: 0, max: 100 }),
      N('gniMin', 'HDI goalpost: GNI, minimum', 100, { unit: 'PPP $', gt: 0, max: 1e9 }),
      N('gniMax', 'HDI goalpost: GNI, maximum', 75000, { unit: 'PPP $', gt: 0, max: 1e9 }),
      N('medium', 'HDI band: medium starts at', 0.55, { min: 0, max: 1, help: 'Below this is low human development' }),
      N('high', 'HDI band: high starts at', 0.7, { min: 0, max: 1 }),
      N('veryHigh', 'HDI band: very high starts at', 0.8, { min: 0, max: 1 }),
      I('people', 'MPI: people in the population or survey', 1000, { min: 1, max: 1e10 }),
      I('poor', 'MPI: multidimensionally poor people', 300, { min: 0, max: 1e10 }),
      N('intensity', 'MPI: average deprivation of the poor', 45, { unit: '%', min: 0, max: 100, help: 'The share of weighted indicators in which a poor person is deprived, averaged over the poor' }),
      TA('incomes', 'FGT: income or consumption of each person', '40, 55, 70, 80, 95, 110, 130, 160, 200, 300', { required: false, maxLength: 5000, help: 'Up to 200 values per person (or household member), separated by commas, spaces or new lines' }),
      N('line', 'FGT: poverty line', 100, { gt: 0, max: 1e12, help: 'In the same units as the incomes' }),
    ],
    compute: (v) => DEVELOPMENT_MODES[v.mode](v),
    formula: 'HDI (UNDP method since 2010): health index = (life expectancy − minimum) ÷ (maximum − minimum). Education index = the mean of expected years of schooling ÷ its maximum and mean years of schooling ÷ its maximum, each at most 1. Income index = (ln GNI − ln minimum) ÷ (ln maximum − ln minimum). Every index is kept between 0 and 1, and HDI = (health × education × income)^(1/3), the geometric mean.\nMPI = H × A (Alkire and Foster): H = poor people ÷ all people, A = the average share of weighted deprivations among the poor.\nFGT index = (1 ÷ N) × Σ ((z − yᵢ) ÷ z)^α over the people below the poverty line z: α = 0 is the headcount ratio, α = 1 the poverty gap index and α = 2 the squared poverty gap. Income-gap ratio = FGT1 ÷ FGT0.',
    note: 'Goalposts, band limits and poverty lines are revised from report to report and differ between countries, so they are typed: the defaults are UNDP’s recent published values, and a poverty line is yours to choose. Educational calculation, not an official statistic.',
  },
];
