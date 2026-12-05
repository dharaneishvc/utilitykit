import { fail, round, sum } from '../core/kit.js';
import { N, S } from '../lib/inputs.js';
import { KJ_PER_KCAL, FACTOR_SETS, foodEnergy, energyShares } from '../lib/health-more-energy.js';

const per100 = (id, label, value) => N(id, label, value, { unit: 'g per 100 g', min: 0, max: 100 });
const customFactor = (id, label, value) => N(id, `${label} factor (custom)`, value, { unit: 'kcal/g', min: 0, max: 20 });

export default [
  {
    id: 'food-energy-calculator', name: 'Food energy (Atwater) and nutrient label calculator', type: 'calc', group: 'Nutrition',
    desc: 'Energy (kcal, kJ) from protein, fat, carbohydrate, fibre and alcohol, with % of energy and per-serving values.',
    keywords: ['calories from protein fat carbs', 'atwater factors', 'energy value of food', 'kcal calculator food label', 'nutrition label calculator', 'calories per 100g',
      'energy from macros', 'kj to kcal food', 'home science practical', 'percent calories from fat', 'fibre calories'],
    inputs: [
      per100('protein', 'Protein', 7.2),
      per100('fat', 'Fat', 1),
      per100('carb', 'Carbohydrate (available, including polyols)', 78.2),
      per100('fibre', 'Dietary fibre', 1.3),
      per100('alcohol', 'Alcohol', 0),
      per100('acids', 'Organic acids', 0),
      per100('polyols', 'Polyols (part of the carbohydrate)', 0),
      N('serving', 'Serving size', 100, { unit: 'g', gt: 0, max: 100000 }),
      S('factors', 'Conversion factors', [['atwater', 'General Atwater (4-4-9, alcohol 7)'], ['eu', 'EU style (fibre 2, polyols 2.4, acids 3)'], ['custom', 'Custom (set below)']], 'eu'),
      customFactor('kp', 'Protein', 4),
      customFactor('kc', 'Carbohydrate', 4),
      customFactor('kf', 'Fat', 9),
      customFactor('ka', 'Alcohol', 7),
      customFactor('kfib', 'Fibre', 2),
      customFactor('kpol', 'Polyol', 2.4),
      customFactor('kacid', 'Organic acid', 3),
      N('daily', 'Reference daily energy', 2000, { unit: 'kcal', gt: 0, max: 20000 }),
    ],
    compute({ protein, fat, carb, fibre, alcohol, acids, polyols, serving, factors, kp, kc, kf, ka, kfib, kpol, kacid, daily }) {
      if (polyols > carb) fail('Polyols are part of the carbohydrate, so they cannot be more than it');
      if (protein + fat + carb + fibre + alcohol + acids > 100 + 1e-9) fail('The nutrients add up to more than 100 g per 100 g of food');
      const set = factors === 'custom' ? { protein: kp, fat: kf, carb: kc, polyols: kpol, fibre: kfib, acids: kacid, alcohol: ka } : FACTOR_SETS[factors];
      const { parts, kcal } = foodEnergy({ protein, fat, carb, polyols, fibre, acids, alcohol }, set);
      const perServing = (kcal * serving) / 100;
      const shares = kcal > 0 ? energyShares(parts, kcal).filter(([name, percent]) => percent > 0 || name !== 'fibre and organic acids') : [];
      return {
        rows: [
          { label: 'Energy per 100 g', value: round(kcal, 1), unit: 'kcal' },
          { label: 'Energy per 100 g in kJ', value: round(kcal * KJ_PER_KCAL), unit: 'kJ', fmt: 'int' },
          { label: `Energy per serving of ${serving} g`, value: round(perServing, 1), unit: 'kcal' },
          { label: `Energy per serving of ${serving} g in kJ`, value: round(perServing * KJ_PER_KCAL), unit: 'kJ', fmt: 'int' },
          ...shares.map(([name, percent]) => ({ label: `Energy from ${name}`, value: round(percent, 1), unit: '%' })),
          { label: 'Energy density', value: round(kcal / 100, 2), unit: 'kcal/g' },
          kcal > 0 && { label: 'Food that gives 100 kcal', value: round(10000 / kcal, 1), unit: 'g' },
          { label: 'Share of the reference day', value: round((perServing / daily) * 100, 1), unit: '%', hint: `of ${daily} kcal` },
        ],
        table: {
          head: ['Nutrient', 'g per 100 g', 'kcal per g', 'kcal per 100 g', '% of energy'],
          rows: [
            ...parts.map((p) => [p.name, round(p.grams, 2), p.factor, round(p.kcal, 2), kcal > 0 ? round((p.kcal / kcal) * 100, 1) : 0]),
            ['Total', round(sum(parts.map((p) => p.grams)), 2), '', round(kcal, 2), kcal > 0 ? 100 : 0],
          ],
          caption: 'Energy by nutrient, per 100 g',
        },
      };
    },
    formula: 'Energy (kcal) = Σ grams × kcal per gram; kJ = kcal × 4.184; % of energy = nutrient kcal ÷ total kcal × 100\nGeneral Atwater: protein 4, carbohydrate 4, fat 9, alcohol 7 kcal/g (fibre, polyols and acids add nothing beyond the carbohydrate figure)\nEU style (Regulation 1169/2011, Annex XIV): carbohydrate excluding polyols 4, polyols 2.4, protein 4, fat 9, alcohol 7, organic acids 3, fibre 2 kcal/g\nCarbohydrate here is the label figure, which includes polyols; every factor can be edited under "Custom"\nSources: FAO Food and Nutrition Paper 77 (2003); Atwater and Bryant (1900); Merrill and Watt, USDA Agriculture Handbook 74 (1973)',
    note: 'Estimate from conversion factors, not a laboratory measurement: the true energy depends on the food and on digestibility. EU labels derive kJ from their own kJ factors (17 kJ/g for protein and carbohydrate, 37 for fat), so a label can differ by 1–2% from kcal × 4.184. Check the rules of your country before printing a label. For information only, not dietary advice.',
  },
];
