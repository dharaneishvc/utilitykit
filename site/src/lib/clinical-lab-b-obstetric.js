// Obstetric dating and fetal weight: CRL dating, Hadlock fetal weight, fundal height, amniotic fluid index and the due date from a scan. Pure helpers, no DOM access.
import { fail, round, parseDate, longDate } from '../core/kit.js';
import { fmt } from '../core/format.js';

export const OB_MODES = [
  ['crl', 'GA from CRL'],
  ['efw', 'Estimated fetal weight'],
  ['fh', 'Fundal height'],
  ['afi', 'AFI'],
  ['edd', 'EDD from a scan'],
];

const TERM_DAYS = 280;

/** Gestational age in days from a CRL in mm: Robinson and Fleming (1975) with their 3.7% calibration factor. */
export const robinsonDays = (crl) => 8.052 * Math.sqrt(crl * 1.037) + 23.73;

/** Gestational age in days from a CRL in mm: Hadlock (1992) fourth-degree polynomial in cm, giving weeks. */
export function hadlockCrlDays(crl) {
  const c = crl / 10;
  return 7 * Math.exp(1.684969 + 0.315646 * c - 0.049306 * c ** 2 + 0.004057 * c ** 3 - 0.000120456 * c ** 4);
}

/** Fetal weight in g from BPD, HC, AC and FL in cm: Hadlock (1985), four-parameter. */
export const hadlock4 = ({ bpd, hc, ac, fl }) => 10 ** (1.3596 - 0.00386 * ac * fl + 0.0064 * hc + 0.00061 * bpd * ac + 0.0424 * ac + 0.174 * fl);

/** Fetal weight in g from HC, AC and FL in cm: Hadlock (1985), three-parameter. */
export const hadlock3 = ({ hc, ac, fl }) => 10 ** (1.326 - 0.00326 * ac * fl + 0.0107 * hc + 0.0438 * ac + 0.158 * fl);

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Completed weeks and days of a gestational age given in days. */
export function weeksDays(days) {
  const whole = Math.floor(days + 1e-9);
  return `${plural(Math.floor(whole / 7), 'week')} ${plural(whole % 7, 'day')}`;
}

/** Date `n` days after an ISO date, as a UTC Date. */
function addDays(iso, n) {
  const d = parseDate(iso, 'Scan date');
  d.setUTCDate(d.getUTCDate() + n);
  return d;
}

/** Due date: the scan date plus the days left of 280 once the gestational age on that day is known. */
export const dueDate = (scanDate, gaDays) => addDays(scanDate, TERM_DAYS - gaDays);

export const afiClass = (afi) => (afi < 5 ? 'Oligohydramnios' : afi > 25 ? 'Polyhydramnios' : 'Normal');

/** Fundal height against the gestation in weeks (20 to 36 weeks): 'within', 'above' or 'below' the ± 2 cm band, or null outside those weeks. */
export function fundalFit(fh, weeks) {
  if (weeks < 20 || weeks > 36) return null;
  const gap = fh - weeks;
  return Math.abs(gap) <= 2 ? 'within' : gap > 0 ? 'above' : 'below';
}

const FUNDAL_MEANING = {
  within: ['Within ± 2 cm of the gestation', 'Growth consistent with the dates'],
  above: ['More than 2 cm above the gestation: large for dates', 'Consider wrong dates, a large baby, polyhydramnios, twins or fibroids; confirm with an ultrasound'],
  below: ['More than 2 cm below the gestation: small for dates', 'Consider wrong dates, growth restriction, oligohydramnios or an unusual lie; confirm with an ultrasound'],
};

const scanDays = ({ gaw, gad }) => {
  if (gaw === 42 && gad > 0) fail('The gestation cannot be more than 42 weeks 0 days');
  return gaw * 7 + gad;
};

export function obstetricRows(mode, v) {
  switch (mode) {
    case 'efw': {
      const g4 = hadlock4(v);
      const g3 = hadlock3(v);
      const outside = g4 < 400 || g4 > 5000;
      const ounces = Math.round(g4 / 28.349523125);
      return [
        {
          label: 'Estimated fetal weight (Hadlock, 4 parameters)', value: Math.round(g4), unit: 'g', fmt: 'int',
          hint: `BPD, HC, AC and FL. Usual error ±10–15%, about ${fmt(Math.round(g4 * 0.85))} to ${fmt(Math.round(g4 * 1.15))} g${outside ? '. Outside the roughly 400–5,000 g range the formulas were built on' : ''}`,
        },
        { label: 'Hadlock, 3 parameters (HC, AC, FL)', value: Math.round(g3), unit: 'g', fmt: 'int' },
        { label: 'In kilograms', value: round(g4 / 1000, 2), unit: 'kg', fmt: 2 },
        { label: 'In pounds', value: round(g4 / 453.59237, 2), unit: 'lb', fmt: 2, hint: `${Math.floor(ounces / 16)} lb ${ounces % 16} oz` },
      ];
    }
    case 'fh': {
      const dating = v.gaw + v.gad / 7;
      const fit = fundalFit(v.fh, dating);
      const [verdict, advice] = fit ? FUNDAL_MEANING[fit] : ['Not applicable', `The ± 2 cm rule is for 20 to 36 weeks; the dating gestation entered is ${plural(v.gaw, 'week')} ${plural(v.gad, 'day')}`];
      return [
        { label: "Gestation by McDonald's rule", value: weeksDays(v.fh * 8), hint: `FH × 8 ÷ 7 = ${fmt(v.fh)} × 8 ÷ 7 = ${fmt(round((v.fh * 8) / 7, 2))} weeks; the rule is meant for 20 to 36 weeks` },
        { label: 'In lunar months', value: round((v.fh * 2) / 7, 1), hint: 'FH × 2 ÷ 7' },
        { label: 'Fundal height against the dating gestation', value: verdict, hint: advice },
      ];
    }
    case 'afi': {
      const band = afiClass(v.afi);
      return [
        { label: 'Amniotic fluid', value: band, hint: 'Below 5 cm oligohydramnios, 5 to 25 cm normal, above 25 cm polyhydramnios' },
        { label: 'Amniotic fluid index', value: v.afi, unit: 'cm', hint: 'Sum of the deepest vertical pocket in each of the four quadrants' },
      ];
    }
    case 'edd': {
      const days = scanDays(v);
      const left = TERM_DAYS - days;
      return [
        { label: 'Estimated date of delivery', value: longDate(dueDate(v.scandate, days)), hint: `Scan date + (280 − ${days}) days` },
        { label: 'Gestation at the scan', value: weeksDays(days) },
        left >= 0 ? { label: 'Left to 40 weeks at the scan', value: weeksDays(left) } : { label: 'Past 40 weeks at the scan by', value: weeksDays(-left) },
        { label: 'Equivalent first day of the last period', value: longDate(addDays(v.scandate, -days)), hint: 'The scan date minus the gestation: the date the scan dating treats as day 0' },
      ];
    }
    default: {
      const rows = [['Robinson', robinsonDays(v.crl)], ['Hadlock', hadlockCrlDays(v.crl)]];
      return [
        ...rows.map(([name, days]) => ({ label: `Gestational age (${name})`, value: weeksDays(days), hint: `${fmt(round(days, 1))} days from a CRL of ${fmt(v.crl)} mm` })),
        ...rows.map(([name, days]) => ({ label: `EDD (${name})`, value: longDate(dueDate(v.scandate, Math.floor(days + 1e-9))), hint: `Scan date + (280 − ${Math.floor(days + 1e-9)}) days` })),
      ];
    }
  }
}
