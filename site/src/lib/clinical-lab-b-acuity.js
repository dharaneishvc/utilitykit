// Visual acuity scales: Snellen (metres and feet), decimal, logMAR and MAR, with letter size and WHO category. Pure helpers, no DOM access.
import { fail, round } from '../core/kit.js';
import { fmt } from '../core/format.js';

export const SCALES = [
  ['snellen6', 'Snellen 6/x (metres)'],
  ['snellen20', 'Snellen 20/x (feet)'],
  ['decimal', 'Decimal'],
  ['logmar', 'logMAR'],
  ['mar', 'MAR (arcmin)'],
];

const LOG_RANGE = [-0.7, 3];
// Lines of a traditional Snellen chart as denominators of 6/x and 20/x.
const CHART = { 6: [60, 36, 24, 18, 12, 9, 6, 5, 4, 3], 20: [200, 100, 70, 50, 40, 30, 25, 20, 15, 10] };
// WHO (ICD-11) categories by the largest MAR in each: 6/12, 6/18, 6/60 and 3/60.
const WHO = [
  [2, 'No vision impairment', '6/12 or better'],
  [3, 'Mild vision impairment', 'worse than 6/12 to 6/18'],
  [10, 'Moderate vision impairment', 'worse than 6/18 to 6/60'],
  [20, 'Severe vision impairment', 'worse than 6/60 to 3/60'],
  [Infinity, 'Blindness', 'worse than 3/60'],
];

/** Every scale for an acuity entered on `scale`; fails when it is not a measurable acuity. */
export function convertAcuity(scale, value) {
  if (scale !== 'logmar' && !(value > 0)) fail('Enter a value greater than 0 (only logMAR can be zero or negative)');
  const mar = { snellen6: value / 6, snellen20: value / 20, decimal: 1 / value, mar: value, logmar: 10 ** value }[scale];
  const logMar = Math.log10(mar);
  if (!(logMar >= LOG_RANGE[0] && logMar <= LOG_RANGE[1])) fail(`Outside the range handled here: logMAR ${LOG_RANGE[0]} to ${LOG_RANGE[1]}, about 6/1.2 to 6/6000`);
  return { mar, logMar, decimal: 1 / mar, snellen6: 6 * mar, snellen20: 20 * mar };
}

/** Height in mm of the letter that tests this acuity at `distance` metres: it spans 5 arcmin × MAR. */
export const letterHeightMm = (mar, distance) => 2000 * distance * Math.tan(((2.5 * mar) / 60) * (Math.PI / 180));

/** Closest traditional chart lines as denominators of 6/x and 20/x, or null when the acuity is beyond either end of the chart. */
export function chartLines(logMar) {
  const [top, bottom] = [CHART[6][0], CHART[6].at(-1)].map((d) => Math.log10(d / 6));
  if (logMar > top + 0.05 || logMar < bottom - 0.05) return null;
  const nearest = (base) => {
    const off = (d) => Math.abs(Math.log10(d / base) - logMar);
    return CHART[base].reduce((best, d) => (off(d) < off(best) ? d : best));
  };
  return { metric: nearest(6), feet: nearest(20) };
}

/** WHO category of the better eye from its MAR (a tiny tolerance keeps exact 6/12, 6/18, 6/60 and 3/60 on their line). */
export function whoCategory(mar) {
  const [, name, range] = WHO.find(([max]) => mar <= max * (1 + 1e-9));
  return { name, range };
}

/** Lines (0.1 logMAR) and letters (0.02 logMAR) behind 6/6; negative is better than 6/6. */
export const etdrsSteps = (logMar) => ({ lines: logMar / 0.1, letters: logMar / 0.02 });

const snellen = (base, x) => `${base}/${round(x, x >= 10 ? 0 : 1)}`;
const count = (n, word) => `${fmt(n)} ${word}${n === 1 ? '' : 's'}`;

export function acuityRows({ scale, value, dist }) {
  const a = convertAcuity(scale, value);
  const { lines, letters } = etdrsSteps(a.logMar);
  const who = whoCategory(a.mar);
  const height = letterHeightMm(a.mar, dist);
  const line = chartLines(a.logMar);
  return [
    { label: 'Snellen 6/x', value: snellen(6, a.snellen6), hint: 'Metric chart read at 6 m' },
    { label: 'Snellen 20/x', value: snellen(20, a.snellen20), hint: 'Feet chart read at 20 ft' },
    { label: 'Decimal', value: round(a.decimal, 3), fmt: 2, hint: '1 ÷ MAR; 1.0 is 6/6' },
    { label: 'logMAR', value: round(a.logMar, 3), fmt: 2, hint: 'log₁₀ of MAR; 0 is 6/6 and negative is better' },
    { label: 'MAR', value: round(a.mar, 3), unit: 'arcmin', fmt: 2, hint: 'Smallest gap the eye can resolve; 1 arcmin is 6/6' },
    { label: 'Nearest Snellen chart line', value: line ? `${snellen(6, line.metric)} · ${snellen(20, line.feet)}` : 'Beyond the lines of the chart (6/60 to 6/3)' },
    {
      label: 'ETDRS steps from 6/6',
      value: Math.abs(a.logMar) < 0.005 ? 'Same as 6/6' : `${count(round(Math.abs(lines), 1), 'line')} (${count(round(Math.abs(letters)), 'letter')}) ${a.logMar > 0 ? 'worse' : 'better'} than 6/6`,
      hint: 'Each ETDRS line is 0.1 logMAR and each of its 5 letters 0.02 logMAR',
    },
    { label: `Letter height at ${fmt(dist)} m`, value: round(height, 2), unit: 'mm', fmt: 2, hint: `Stroke width ${fmt(round(height / 5, 2))} mm (1 MAR); letter height = 5 × MAR` },
    { label: 'WHO category (better eye)', value: who.name, hint: `Presenting acuity ${who.range}` },
  ];
}
