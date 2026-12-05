// Vital and health indicators: child and maternal mortality, fertility, and hospital statistics. Pure helpers, no DOM access.
import { fail, round, sum } from '../core/kit.js';
import { fmt } from '../core/format.js';

export const INDICATOR_MODES = [
  ['mortality', 'Child and maternal mortality'],
  ['fertility', 'Fertility (GFR, TFR, GRR)'],
  ['hospital', 'Hospital indicators'],
];

export const AGE_GROUPS = ['15–19', '20–24', '25–29', '30–34', '35–39', '40–44', '45–49'];

/** Row for num ÷ den × k, showing the working with the numbers put in; `digits` is a fixed number of decimals or 'pct'. */
const ratio = (label, unit, how, num, den, k, digits) => ({
  label,
  value: round((num / den) * k, digits === 'pct' ? 2 : 6),
  ...(unit && { unit }),
  fmt: digits,
  hint: `${how}: ${fmt(num)} ÷ ${fmt(den)}${k === 1 ? '' : ` × ${fmt(k)}`}`,
});

export function mortalityRows({ lb, infdeaths, neodeaths, u5deaths, stillb, earlyneo, matdeaths }) {
  if (neodeaths > infdeaths) fail('Neonatal deaths cannot be more than infant deaths');
  if (infdeaths > u5deaths) fail('Infant deaths cannot be more than under-5 deaths');
  if (earlyneo > neodeaths) fail('Early neonatal deaths (first 7 days) cannot be more than neonatal deaths (first 28 days)');
  if (u5deaths > lb) fail('Under-5 deaths cannot be more than live births');
  if (matdeaths > lb) fail('Maternal deaths cannot be more than live births');
  const births = lb + stillb;
  const perLive = 'per 1,000 live births';
  const perBirth = 'per 1,000 total births';
  return [
    ratio('Infant mortality rate (IMR)', perLive, 'Deaths under 1 year ÷ live births × 1,000', infdeaths, lb, 1000, 1),
    ratio('Neonatal mortality rate (NMR)', perLive, 'Deaths in the first 28 days ÷ live births × 1,000', neodeaths, lb, 1000, 1),
    ratio('Post-neonatal mortality rate', perLive, 'Deaths from 28 days to under 1 year ÷ live births × 1,000 (IMR − NMR)', infdeaths - neodeaths, lb, 1000, 1),
    ratio('Under-5 mortality rate (U5MR)', perLive, 'Deaths under 5 years ÷ live births × 1,000', u5deaths, lb, 1000, 1),
    ratio('Maternal mortality ratio (MMR)', 'per 100,000 live births', 'Maternal deaths ÷ live births × 100,000', matdeaths, lb, 1e5, 1),
    ratio('Stillbirth rate', perBirth, 'Stillbirths ÷ (live births + stillbirths) × 1,000', stillb, births, 1000, 1),
    ratio('Perinatal mortality rate', perBirth, '(Stillbirths + early neonatal deaths) ÷ (live births + stillbirths) × 1,000', stillb + earlyneo, births, 1000, 1),
  ];
}

/** The seven age-specific fertility rates (births per 1,000 women) from lines such as "15-19, 13" or just "13". */
export function parseAsfr(text) {
  const lines = text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  if (lines.length !== AGE_GROUPS.length) fail(`Enter ${AGE_GROUPS.length} lines, one for each age group from 15–19 to 45–49 (found ${lines.length})`);
  return lines.map((line, i) => {
    const rate = Number(line.split(/[\s,;:=]+/).filter(Boolean).at(-1));
    if (!(rate >= 0 && rate <= 1000)) fail(`Line ${i + 1} (${AGE_GROUPS[i]}) must end with the births per 1,000 women, a number from 0 to 1,000`);
    return rate;
  });
}

/** Total fertility rate: each 5-year group contributes 5 × its rate per 1,000 women. */
export const totalFertility = (rates) => (5 * sum(rates)) / 1000;

export function fertilityRows({ lb, women, asfr, fem }) {
  const rates = parseAsfr(asfr);
  if (lb > women) fail('Live births cannot be more than the number of women aged 15–49');
  const tfr = totalFertility(rates);
  return {
    rows: [
      ratio('General fertility rate (GFR)', 'per 1,000 women aged 15–49', 'Live births ÷ women aged 15–49 × 1,000', lb, women, 1000, 1),
      { label: 'Total fertility rate (TFR)', value: round(tfr, 4), unit: 'children per woman', fmt: 2, hint: `5 × sum of the age-specific rates ÷ 1,000: 5 × ${fmt(sum(rates))} ÷ 1,000` },
      { label: 'Gross reproduction rate (GRR)', value: round((tfr * fem) / 100, 4), unit: 'daughters per woman', fmt: 2, hint: `TFR × female share of births: ${fmt(round(tfr, 2))} × ${fmt(fem)}%` },
    ],
    table: {
      head: ['Age group', 'ASFR (births per 1,000 women)', 'Births per woman in the group'],
      rows: [...AGE_GROUPS.map((group, i) => [group, rates[i], round((5 * rates[i]) / 1000, 4)]), ['15–49', sum(rates), round(tfr, 4)]],
      fmt: ['num', 'num', 3],
      caption: 'Each 5-year group contributes 5 × ASFR ÷ 1,000 births per woman',
    },
  };
}

export function hospitalRows({ beds, days, ipdays, disch, hdeaths, deaths48 }) {
  const bedDays = beds * days;
  if (ipdays > bedDays) fail(`Inpatient days cannot be more than the bed-days available (${fmt(beds)} beds × ${fmt(days)} days = ${fmt(bedDays)})`);
  if (hdeaths > disch) fail('Deaths cannot be more than discharges, which include deaths');
  if (deaths48 > hdeaths) fail('Deaths within 48 hours cannot be more than all deaths');
  const netBase = disch - deaths48;
  return [
    ratio('Bed occupancy rate (BOR)', '', 'Inpatient days ÷ (beds × days) × 100', ipdays, bedDays, 100, 'pct'),
    ratio('Average length of stay (ALOS)', 'days', 'Inpatient days ÷ discharges', ipdays, disch, 1, 2),
    ratio('Bed turnover rate', 'discharges per bed', 'Discharges ÷ beds', disch, beds, 1, 2),
    ratio('Turnover interval', 'days', '(Bed-days available − inpatient days) ÷ discharges', bedDays - ipdays, disch, 1, 2),
    ratio('Gross death rate', '', 'Deaths ÷ discharges × 100', hdeaths, disch, 100, 'pct'),
    netBase > 0
      ? ratio('Net death rate', '', '(Deaths − deaths within 48 hours) ÷ (discharges − deaths within 48 hours) × 100', hdeaths - deaths48, netBase, 100, 'pct')
      : { label: 'Net death rate', value: 'Not defined', hint: 'Every discharge was a death within 48 hours' },
  ];
}

export function indicatorRows(mode, values) {
  if (mode === 'fertility') return fertilityRows(values);
  return mode === 'hospital' ? hospitalRows(values) : mortalityRows(values);
}
