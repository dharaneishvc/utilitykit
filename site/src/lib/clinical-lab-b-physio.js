// Physiotherapy outcome measures: 6-minute walk reference values, gait speed, Timed Up and Go, and the Oswestry and Neck Disability Indexes. Pure helpers, no DOM access.
import { fail, round } from '../core/kit.js';
import { fmt } from '../core/format.js';

export const PHYSIO_MODES = [
  ['6mwt', '6-minute walk test'],
  ['gait', 'Gait speed (10 m)'],
  ['tug', 'Timed up and go'],
  ['odi', 'Oswestry disability index'],
  ['ndi', 'Neck disability index'],
];

/** Enright and Sherrill (1998), healthy adults aged 40 to 80: predicted 6-minute walk distance and its lower limit of normal, in metres. */
export function walkReference({ sex, age, ht, wt }) {
  const male = sex === 'male';
  const predicted = male ? 7.57 * ht - 5.02 * age - 1.76 * wt - 309 : 2.11 * ht - 2.29 * wt - 5.78 * age + 667;
  const lln = predicted - (male ? 153 : 139);
  if (lln <= 0) fail('The reference equation gives no usable normal range for these measurements: check the age, height and weight');
  return { predicted, lln };
}

/** Gait speed in m/s over 10 m; classes after Perry (1995): below 0.4 household, 0.4 to 0.8 limited community, above 0.8 community. */
export const gaitSpeed = (seconds) => 10 / seconds;
export const gaitClass = (speed) => (speed < 0.4 ? 'Household ambulator' : speed <= 0.8 ? 'Limited community ambulator' : 'Community ambulator');

// Timed Up and Go bands by the first time (s) at which the next band starts.
const TUG_BANDS = [[10, 'Freely mobile (normal)'], [20, 'Mostly independent'], [30, 'Variable mobility'], [Infinity, 'Impaired mobility (often dependent)']];
export const FALL_CUTOFF = 13.5;
export const tugBand = (seconds) => TUG_BANDS.find(([limit]) => seconds < limit)[1];

// Oswestry bands by the largest whole percentage in each (Fairbank and Pynsent 2000) and what the manual says about them.
const ODI_BANDS = [
  [20, 'Minimal disability', '0–20%: copes with most living activities; usually only advice on lifting, sitting and exercise'],
  [40, 'Moderate disability', '21–40%: more pain and difficulty with sitting, lifting and standing; usually managed conservatively'],
  [60, 'Severe disability', '41–60%: pain is the main problem and daily activities are affected; needs detailed investigation'],
  [80, 'Crippled', '61–80%: back pain affects every part of life; positive intervention is required'],
  [Infinity, 'Bed-bound or exaggerating symptoms', '81–100%: these patients are either bed-bound or exaggerating their symptoms'],
];
// Neck Disability Index bands by the largest score out of 50 in each (Vernon and Mior 1991).
const NDI_BANDS = [
  [4, 'No disability', '0–4 points (0–8%)'],
  [14, 'Mild disability', '5–14 points (10–28%)'],
  [24, 'Moderate disability', '15–24 points (30–48%)'],
  [34, 'Severe disability', '25–34 points (50–68%)'],
  [Infinity, 'Complete disability', '35–50 points (70–100%)'],
];

/** Percentage of the highest possible score over the sections answered (each section scores 0 to 5). */
export function disabilityPercent(total, answered) {
  const highest = 5 * answered;
  if (total > highest) fail(`The total cannot be more than ${highest} (5 points for each of the ${answered} section${answered === 1 ? '' : 's'} answered)`);
  return (total / highest) * 100;
}
export const odiBand = (percent) => ODI_BANDS.find(([limit]) => Math.round(percent) <= limit);
export const ndiBand = (percent) => NDI_BANDS.find(([limit]) => Math.round(percent / 2) <= limit);

export function physioRows(mode, v) {
  switch (mode) {
    case 'gait': {
      const speed = gaitSpeed(v.secs);
      return [
        { label: 'Gait speed', value: round(speed, 2), unit: 'm/s', hint: `10 m ÷ ${fmt(v.secs)} s` },
        { label: 'Walking class', value: gaitClass(speed), hint: 'Below 0.4 m/s household, 0.4 to 0.8 limited community, above 0.8 community ambulator (derived in people after stroke)' },
        { label: 'Speed', value: round(speed * 3.6, 2), unit: 'km/h' },
      ];
    }
    case 'tug':
      return [
        { label: 'Timed Up and Go', value: v.secs, unit: 's', hint: 'Rise from a chair, walk 3 m, turn, walk back and sit' },
        { label: 'Mobility band', value: tugBand(v.secs), hint: 'Under 10 s freely mobile, 10 to 19 mostly independent, 20 to 29 variable mobility, 30 s or more impaired mobility' },
        {
          label: `Fall-risk screen (${FALL_CUTOFF} s)`,
          value: v.secs >= FALL_CUTOFF ? 'At or above the cut-off: higher fall risk' : 'Below the cut-off',
          hint: 'Cut-off for community-dwelling older adults; a screen that misses many fallers, so use it with a full falls assessment',
        },
      ];
    case 'odi': {
      const percent = disabilityPercent(v.total, v.answered);
      const [, name, meaning] = odiBand(percent);
      return [
        { label: 'Oswestry Disability Index', value: round(percent, 1), fmt: 'pct', hint: `${fmt(v.total)} ÷ (5 × ${fmt(v.answered)}) × 100` },
        { label: 'Category', value: name, hint: meaning },
      ];
    }
    case 'ndi': {
      const percent = disabilityPercent(v.total, v.answered);
      const [, name, range] = ndiBand(percent);
      return [
        { label: 'Neck Disability Index', value: round(percent, 1), fmt: 'pct', hint: `${fmt(v.total)} ÷ (5 × ${fmt(v.answered)}) × 100` },
        { label: 'Score out of 50', value: round(percent / 2, 1), hint: 'Points scaled to ten sections' },
        { label: 'Category', value: name, hint: range },
      ];
    }
    default: {
      const { predicted, lln } = walkReference(v);
      const male = v.sex === 'male';
      const working = male
        ? `7.57 × ${fmt(v.ht)} − 5.02 × ${fmt(v.age)} − 1.76 × ${fmt(v.wt)} − 309`
        : `2.11 × ${fmt(v.ht)} − 2.29 × ${fmt(v.wt)} − 5.78 × ${fmt(v.age)} + 667`;
      return [
        { label: 'Predicted 6-minute walk distance', value: round(predicted), unit: 'm', hint: `${working}${v.age < 40 || v.age > 80 ? '. The equation was built on adults aged 40 to 80, so this age is an extrapolation' : ''}` },
        { label: 'Lower limit of normal', value: round(lln), unit: 'm', hint: `Predicted − ${male ? 153 : 139} m` },
        { label: 'Distance walked as % of predicted', value: round((v.dist / predicted) * 100, 1), fmt: 'pct' },
        { label: 'Against the lower limit of normal', value: v.dist < lln ? 'Below the lower limit of normal' : 'Within the normal range' },
      ];
    }
  }
}
