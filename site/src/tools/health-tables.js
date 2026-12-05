// Health reference tables: BMI by height, MET values, vitamins and minerals.

import { NUTRIENTS } from '../lib/reference-tables-nutrition.js';

const fixed = (x, dp) => x.toFixed(dp);
const split = (text) => text.trim().split('\n').map((line) => line.split('|').map((c) => c.trim()));
const MET = `Sleeping|0.95
Sitting quietly, watching TV|1.3
Office work, typing at a desk|1.5
Standing, light work|2.0
Cooking, food preparation|2.0
Walking, slow (3.2 km/h)|2.8
Walking, moderate (4.8 km/h)|3.5
Walking, brisk (5.6 km/h)|4.3
Walking, very brisk (6.4 km/h)|5.0
Hiking, cross-country|6.0
Climbing stairs, slow|4.0
Climbing stairs, fast|8.8
Running, 8 km/h|8.3
Running, 9.7 km/h|9.8
Running, 11.3 km/h|11.0
Running, 12.9 km/h|11.8
Running, 16 km/h|14.5
Cycling, leisure (< 16 km/h)|4.0
Cycling, moderate (19–22 km/h)|8.0
Cycling, fast (22–25 km/h)|10.0
Stationary cycling, moderate|6.8
Swimming, freestyle light/moderate|5.8
Swimming, freestyle vigorous|9.8
Yoga, Hatha|2.5
Stretching|2.3
Weight lifting, moderate|3.5
Weight lifting, vigorous|6.0
Circuit training|8.0
Rope skipping, moderate|11.8
Aerobic dance|7.3
Dancing, ballroom slow|3.0
Badminton, social|5.5
Tennis, general|7.3
Football (soccer), casual|7.0
Basketball, game|8.0
Cricket, batting/bowling|4.8
Gardening, general|3.8
Mowing lawn, power mower|5.5
House cleaning, general|3.5
Driving a car|2.5`;

const table = (id, name, group, desc, keywords, head, rows, extra) => ({ id, name, type: 'table', group, desc, keywords, head, rows, ...extra });

export default [
  {
    id: 'bmi-chart', name: 'BMI chart by height', type: 'table', group: 'Body composition',
    desc: 'Weight ranges in kg for underweight, normal, overweight and obese BMI categories at heights from 140 to 200 cm.',
    keywords: ['bmi chart', 'bmi table', 'ideal weight chart', 'height weight chart', 'healthy weight', 'obesity'],
    head: ['Height (cm)', 'Height (ft in)', 'Underweight (< 18.5)', 'Normal (18.5–24.9)', 'Overweight (25–29.9)', 'Obese (≥ 30)'],
    rows: () => Array.from({ length: 13 }, (_, i) => {
      const cm = 140 + i * 5;
      const m2 = (cm / 100) ** 2;
      const inches = cm / 2.54;
      let ft = Math.floor(inches / 12);
      let inch = Math.round(inches - ft * 12);
      if (inch === 12) { ft += 1; inch = 0; }
      const k = (b) => fixed(Math.round(b * m2 * 10 + 1e-9) / 10, 1);
      return [cm, `${ft}′ ${inch}″`, `< ${k(18.5)} kg`, `${k(18.5)}–${k(25)} kg`, `${k(25)}–${k(30)} kg`, `≥ ${k(30)} kg`];
    }),
    note: 'WHO adult cut-offs. For Asian Indians, ICMR/WHO suggest 23 as the overweight and 27.5 (or 25) as the obese threshold.',
  },

  {
    id: 'met-table', name: 'MET values of activities', type: 'table', group: 'Exercise and training',
    desc: 'Metabolic equivalent (MET) of common activities with calories burned per hour for a 70 kg adult.',
    keywords: ['met table', 'met values', 'metabolic equivalent', 'calories burned', 'exercise calories', 'activity intensity'],
    head: ['Activity', 'MET', 'kcal per hour (70 kg)', 'Intensity'],
    rows: () => split(MET).map(([a, m]) => {
      const met = Number(m);
      return [a, met, Math.round(met * 70), met < 3 ? 'Light' : met < 6 ? 'Moderate' : 'Vigorous'];
    }),
    note: 'Values follow the 2011 Compendium of Physical Activities. kcal/hour ≈ MET × body weight in kg.',
  },

  table('vitamins-minerals-deficiency-table', 'Vitamins and minerals: sources, functions, deficiency', 'Nutrition',
    'Vitamins A, B-complex, C, D, E, K and key minerals with good sources, functions, deficiency disease and excess signs.',
    ['vitamins and deficiency diseases', 'vitamin sources', 'scurvy rickets beriberi pellagra', 'minerals and deficiency diseases', 'fat soluble vitamins', 'water soluble vitamins', 'vitamin chart', 'class 6 components of food', 'neet biology', 'vitamin b12 deficiency', 'iodine goitre', 'vitamin ki kami se rog'],
    ['Nutrient', 'Type', 'Chemical name', 'Good sources (Indian foods)', 'Main functions', 'Deficiency disease or sign', 'Excess or toxicity'], NUTRIENTS,
    { note: 'Educational reference, not dietary or medical advice. Recommended daily amounts change with guideline revisions, so none are listed; see the current ICMR–NIN values. Toxicity comes mostly from supplements or contaminated water, rarely from ordinary food.' }),
];
