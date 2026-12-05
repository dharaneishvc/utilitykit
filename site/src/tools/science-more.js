import { fail, round, sum, MONTH_NAMES } from '../core/kit.js';
import { N, I, T, S } from '../lib/inputs.js';
import { need } from '../lib/biology-lab.js';
import { ZONES, CLIMATES, parseMonthly, classifyKoppen, deMartonne, martonneBand } from '../lib/science-climate.js';
import { parseSeries, fertility, mortalityRates, standardise } from '../lib/science-demography.js';

/** A comma-separated list from a text input that only some modes use: blank is an error when the mode needs it. */
const series = (text, what, label, opts) => parseSeries(need(text.trim() || null, what), label, opts);

// ---------- Köppen climate ----------
const monthOf = (xs, pick) => {
  const i = xs.indexOf(pick(...xs));
  return `${MONTH_NAMES[i]} (${xs[i]} mm)`;
};
const marks = (temps, rain, i) => [
  temps[i] === Math.max(...temps) && 'hottest', temps[i] === Math.min(...temps) && 'coldest',
  rain[i] === Math.max(...rain) && 'wettest', rain[i] === Math.min(...rain) && 'driest',
].filter(Boolean).join(', ');

function koppen({ temps, rain, hemisphere, coldLimit }) {
  const t = parseMonthly(temps, 'Monthly temperatures', -90, 60);
  const p = parseMonthly(rain, 'Monthly rainfall', 0, 10000);
  const k = classifyKoppen(t, p, { south: hemisphere === 'south', coldLimit: Number(coldLimit) });
  const { mat, map, range, summerShare, pth, dryLimit, summerMonths } = k.stats;
  const index = deMartonne(map, mat);
  return {
    rows: [
      { label: 'Köppen climate type', value: `${k.code}: ${CLIMATES[k.code]}`, hint: `Main group ${k.zone}: ${ZONES[k.zone]}` },
      ...k.steps.map(([label, value, hint]) => ({ label, value, hint })),
      { label: 'Mean annual temperature', value: mat, unit: '°C', fmt: 1 },
      { label: 'Annual temperature range', value: range, unit: '°C', fmt: 1 },
      { label: 'Annual rainfall', value: round(map, 1), unit: 'mm' },
      { label: 'Driest month', value: monthOf(p, Math.min) },
      { label: 'Wettest month', value: monthOf(p, Math.max) },
      { label: 'Share of rain in the summer half-year', value: round(summerShare, 1), fmt: 'pct', hint: 'Decides which dryness threshold applies' },
      { label: 'Dryness limit 10 × Pth', value: dryLimit, unit: 'mm', fmt: 1, hint: `Pth = ${pth.toFixed(1)} mm; annual rain below the limit means a dry (B) climate` },
      index == null
        ? { label: 'de Martonne aridity index', value: 'Not defined: the mean annual temperature is −10 °C or lower' }
        : { label: 'de Martonne aridity index P/(T + 10)', value: index, fmt: 1, hint: martonneBand(index) },
    ],
    table: {
      head: ['Month', 'Mean temperature (°C)', 'Rainfall (mm)', 'Half-year', 'Marks'],
      rows: t.map((x, i) => [MONTH_NAMES[i], x, p[i], summerMonths.includes(i) ? 'Summer' : 'Winter', marks(t, p, i)]),
      fmt: ['num', 1, 1, 'num', 'num'],
      caption: 'Monthly data used',
    },
  };
}

// ---------- Demographic rates ----------
const MODES = [['fertility', 'Fertility: TFR, GRR and NRR'], ['mortality', 'Mortality: IMR, under-five and maternal'], ['sdr', 'Standardised death rates (direct and indirect)']];
const COUNTS = [['births', 'births', 'the live births'], ['infant', 'infantDeaths', 'the infant deaths'], ['neonatal', 'neonatalDeaths', 'the neonatal deaths'], ['under5', 'under5Deaths', 'the under-five deaths'], ['maternal', 'maternalDeaths', 'the maternal deaths']];

function fertilityOut({ asfr, srb, surv }) {
  const rates = series(asfr, 'the seven age-specific fertility rates', 'Fertility rates', { count: 7, max: 1000 });
  const ratios = surv.trim() ? parseSeries(surv, 'Survival ratios', { count: 7, max: 1 }) : null;
  const f = fertility(rates, need(srb, 'the sex ratio at birth'), ratios);
  const gap = f.tfr - 2.1;
  return {
    rows: [
      { label: 'Total fertility rate (TFR)', value: f.tfr, fmt: 2, hint: 'Children per woman if she follows these age-specific rates from 15 to 49' },
      { label: 'Gross reproduction rate (GRR)', value: f.grr, fmt: 2, hint: 'Daughters per woman, ignoring mortality' },
      f.nrr != null && { label: 'Net reproduction rate (NRR)', value: f.nrr, fmt: 2, hint: 'Daughters per woman allowing for mortality; 1 is exact replacement' },
      f.meanAge != null && { label: 'Mean age of childbearing', value: f.meanAge, unit: 'years', fmt: 1 },
      f.nrr > 0 && { label: 'TFR that gives replacement (NRR = 1) at these survival ratios', value: f.tfr / f.nrr, fmt: 2 },
      { label: 'TFR against the usual replacement level of 2.1', value: Math.abs(gap) < 0.005 ? 'At replacement level' : `${gap > 0 ? 'Above' : 'Below'} by ${Math.abs(gap).toFixed(2)} children per woman` },
    ],
    table: {
      head: ['Age group', 'Mid-age', 'ASFR (per 1000 women)', 'Births per woman in the group', 'Surviving daughters per woman'],
      rows: [...f.perGroup.map((g) => [g.group, g.mid, g.asfr, g.births, g.daughters ?? '–']), ['Total', '', sum(rates), f.tfr, f.nrr ?? '–']],
      fmt: ['num', 1, 1, 3, 3],
      caption: 'Age-wise working',
    },
    note: f.nrr == null ? 'Enter survival ratios to get the net reproduction rate.' : undefined,
  };
}

function mortalityOut(v) {
  const c = Object.fromEntries(COUNTS.map(([key, id, what]) => [key, need(v[id], what)]));
  const r = mortalityRates(c);
  const row = (measure, deaths, rate, per) => [measure, deaths, c.births, rate, per];
  return {
    rows: [
      { label: 'Infant mortality rate (IMR)', value: r.imr, unit: 'per 1000 live births', fmt: 1, hint: 'Deaths under 1 year of age' },
      { label: 'Neonatal mortality rate', value: r.nmr, unit: 'per 1000 live births', fmt: 1, hint: 'Deaths in the first 28 days' },
      { label: 'Post-neonatal mortality rate', value: r.pnmr, unit: 'per 1000 live births', fmt: 1, hint: 'Deaths from 28 days to under 1 year' },
      { label: 'Under-five mortality rate (U5MR)', value: r.u5mr, unit: 'per 1000 live births', fmt: 1 },
      { label: 'Maternal mortality ratio (MMR)', value: r.mmr, unit: 'per 100 000 live births', fmt: 1 },
    ],
    table: {
      head: ['Measure', 'Deaths', 'Live births', 'Rate', 'Per'],
      rows: [
        row('Infant mortality rate', c.infant, r.imr, '1000 live births'),
        row('Neonatal mortality rate', c.neonatal, r.nmr, '1000 live births'),
        row('Post-neonatal mortality rate', c.infant - c.neonatal, r.pnmr, '1000 live births'),
        row('Under-five mortality rate', c.under5, r.u5mr, '1000 live births'),
        row('Maternal mortality ratio', c.maternal, r.mmr, '100 000 live births'),
      ],
      fmt: ['num', 'int', 'int', 2, 'num'],
      caption: 'Rates from the counts',
    },
  };
}

function sdrOut({ pop, deaths, stdPop, stdDeaths }) {
  const p = series(pop, 'the study population by age group', 'Study population', { gt: true });
  const d = series(deaths, 'the study deaths by age group', 'Study deaths');
  const sp = series(stdPop, 'the standard population by age group', 'Standard population', { gt: true });
  const sd = series(stdDeaths, 'the standard deaths by age group', 'Standard deaths');
  if (p.length < 2 || p.length > 30) fail('Enter 2 to 30 age groups');
  if ([d, sp, sd].some((xs) => xs.length !== p.length)) fail('Give the same number of age groups in all four lists');
  const s = standardise(p, d, sp, sd);
  const atStudyRates = s.rates.map((m, i) => (m * sp[i]) / 1000);
  return {
    rows: [
      { label: 'Direct standardised death rate', value: s.direct, unit: 'per 1000', fmt: 2, hint: 'Study age-specific rates applied to the standard population' },
      { label: 'Crude death rate', value: s.crude, unit: 'per 1000', fmt: 2 },
      { label: 'Observed deaths', value: sum(d) },
      { label: 'Expected deaths at the standard rates', value: s.expected, fmt: 1 },
      { label: 'Standardised mortality ratio (SMR)', value: s.smr, fmt: 1, hint: '100 means the same mortality as the standard population' },
      { label: 'Indirect standardised death rate', value: s.indirect, unit: 'per 1000', fmt: 2, hint: 'SMR × crude death rate of the standard population' },
      { label: 'Crude death rate of the standard population', value: s.stdCrude, unit: 'per 1000', fmt: 2 },
    ],
    table: {
      head: ['Age group', 'Population', 'Deaths', 'Death rate (per 1000)', 'Standard population', 'Standard rate (per 1000)', 'Deaths in standard population at study rates', 'Expected deaths at standard rates'],
      rows: [
        ...p.map((x, i) => [`Group ${i + 1}`, x, d[i], s.rates[i], sp[i], s.stdRates[i], atStudyRates[i], s.expectedByGroup[i]]),
        ['Total', sum(p), sum(d), s.crude, sum(sp), s.stdCrude, sum(atStudyRates), s.expected],
      ],
      fmt: ['num', 'int', 'num', 2, 'int', 2, 1, 1],
      caption: 'Age-wise working',
    },
  };
}

export default [
  {
    id: 'koppen-climate-classifier', name: 'Köppen climate classifier', type: 'calc', group: 'Geography',
    desc: 'Köppen–Geiger climate type (Af, Aw, BWh, Cfb, Dfc, ET) from 12 monthly temperatures and rainfall, with aridity index and ranges.',
    keywords: ['koppen climate classification', 'koeppen climate', 'climate type finder', 'Af Am Aw BWh Cfb', 'climate zones', 'climatograph', 'aridity index', 'de martonne', 'tropical monsoon climate', 'jalvayu vargikaran', 'ncert geography climate', 'class 11 geography'],
    inputs: [
      T('temps', 'Monthly mean temperatures, January to December (°C)', '5.2, 5.3, 7.6, 9.9, 13.3, 16.4, 18.7, 18.5, 15.5, 12.0, 8.2, 5.7', { maxLength: 300, help: '12 values separated by commas' }),
      T('rain', 'Monthly rainfall totals, January to December (mm)', '55, 41, 41, 44, 49, 45, 45, 49, 49, 68, 59, 55', { maxLength: 300, help: '12 values separated by commas' }),
      S('hemisphere', 'Hemisphere', [['north', 'Northern (summer half-year April–September)'], ['south', 'Southern (summer half-year October–March)']]),
      S('coldLimit', 'Coldest-month limit between C and D', [['-3', '−3 °C (Köppen original, NCERT)'], ['0', '0 °C (Peel et al. 2007)']]),
    ],
    compute: koppen,
    formula: 'Peel, Finlayson and McMahon (2007), Hydrol. Earth Syst. Sci. 11:1633. MAT = mean annual temperature, MAP = annual rain\nE: hottest month below 10 °C (ET if above 0 °C, else EF)\nB: MAP < 10·Pth, with Pth = 2·MAT (at least 70% of the rain in the winter half-year), 2·MAT + 28 (at least 70% in the summer half-year) or 2·MAT + 14; BW if MAP < 5·Pth, else BS; h if MAT ≥ 18 °C, else k\nA: coldest month ≥ 18 °C; f if the driest month has ≥ 60 mm, m if ≥ 100 − MAP/25, else w\nC: coldest month between the limit and 18 °C; D: at or below the limit\nSecond letter (C, D): s if the driest summer-half month < 40 mm and < ⅓ of the wettest winter-half month; w if the driest winter-half month < ⅒ of the wettest summer-half month; else f\nThird letter: a if the hottest month ≥ 22 °C; b if at least 4 months are ≥ 10 °C; d if the coldest month < −38 °C (D only); else c\nde Martonne index I = P/(T + 10)',
    note: 'A station near a limit changes type with the threshold version chosen. Use 30-year averages for a real place: the default is an illustrative temperate station, not a claim about any city. de Martonne band limits differ slightly between textbooks.',
  },
  {
    id: 'demographic-rates-calculator', name: 'Fertility, mortality and standardised rates', type: 'calc', group: 'Population and demography',
    desc: 'TFR, GRR and NRR from age-specific fertility; IMR, U5MR and MMR from counts; direct and indirect standardised death rates.',
    keywords: ['total fertility rate', 'tfr calculator', 'net reproduction rate', 'gross reproduction rate', 'infant mortality rate', 'maternal mortality ratio', 'under five mortality', 'standardised death rate', 'smr', 'replacement level fertility', 'demography', 'janan dar'],
    inputs: [
      S('mode', 'Calculate', MODES),
      T('asfr', 'Age-specific fertility rates, ages 15–19 to 45–49', '35, 120, 140, 90, 45, 15, 3', { required: false, maxLength: 200, help: 'Fertility: births per 1000 women a year, 7 values for the 5-year age groups' }),
      N('srb', 'Sex ratio at birth', 1.05, { optional: true, min: 0.9, max: 1.3, help: 'Fertility: male births per female birth' }),
      T('surv', 'Survival ratios to each age group', '0.95, 0.95, 0.94, 0.94, 0.94, 0.93, 0.93', { required: false, maxLength: 200, help: 'Fertility, optional (for the NRR): share of newborn girls alive in each of the 7 groups, L/l₀ per year of age' }),
      I('births', 'Live births', 25000, { optional: true, min: 1, max: 1e10, help: 'Mortality' }),
      I('infantDeaths', 'Infant deaths (under 1 year)', 700, { optional: true, min: 0, max: 1e10, help: 'Mortality' }),
      I('neonatalDeaths', 'Neonatal deaths (first 28 days)', 450, { optional: true, min: 0, max: 1e10, help: 'Mortality' }),
      I('under5Deaths', 'Under-five deaths', 900, { optional: true, min: 0, max: 1e10, help: 'Mortality' }),
      I('maternalDeaths', 'Maternal deaths', 40, { optional: true, min: 0, max: 1e10, help: 'Mortality' }),
      T('pop', 'Study population by age group', '20000, 40000, 25000, 15000', { required: false, maxLength: 400, help: 'Standardised rates: 2 to 30 age groups, the same groups in all four lists' }),
      T('deaths', 'Study deaths by age group', '60, 120, 250, 600', { required: false, maxLength: 400 }),
      T('stdPop', 'Standard population by age group', '25000, 40000, 22000, 13000', { required: false, maxLength: 400 }),
      T('stdDeaths', 'Standard deaths by age group', '75, 130, 220, 500', { required: false, maxLength: 400 }),
    ],
    compute(v) {
      return v.mode === 'mortality' ? mortalityOut(v) : v.mode === 'sdr' ? sdrOut(v) : fertilityOut(v);
    },
    formula: 'TFR = 5 × Σ ASFR / 1000 over the seven 5-year groups of ages 15–49\nGRR = TFR / (1 + SRB), SRB = male births per female birth\nNRR = 5 × Σ (ASFR × L/l₀) / 1000 / (1 + SRB), L/l₀ = share of newborn girls alive in the age group\nIMR = infant deaths / live births × 1000;  U5MR = under-five deaths / live births × 1000\nMMR = maternal deaths / live births × 100 000 (live births stand in for all pregnancies)\nDirect SDR = Σ(mᵢ × standard populationᵢ) / Σ standard populationᵢ\nSMR = observed deaths / Σ(standard rateᵢ × populationᵢ) × 100;  indirect SDR = SMR × standard crude rate',
    note: 'Educational calculation: official statistics use registration or survey data and adjusted life tables. Enter survival ratios as the share of newborn girls alive in each age group (about 0.9 or more in low-mortality countries), not as 5-year person-years. Replacement level is about 2.1 children per woman where mortality is low.',
  },
];
