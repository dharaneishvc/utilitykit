// Agriculture, second pack: live weight, dairy calculations and grain moisture. The arithmetic lives in lib/agriculture-*.js.

import { round } from '../core/kit.js';
import { N, S } from '../lib/inputs.js';
import { LB_PER_KG, HEAVY_KG, GIRTH_CM, LENGTH_CM, centimetres, liveWeight, weightFormula, standardise, creamAndButter, cheeseYield, overrun } from '../lib/agriculture-livestock.js';
import { QUINTAL_OF, grainMoisture } from '../lib/agriculture-crop.js';

// Topics declared for the agriculture subject in categories.js.
const LIVESTOCK = 'Animal husbandry and fisheries';
const POST_HARVEST = 'Post-harvest handling';

const ANIMAL = { cattle: 'cattle or buffalo', small: 'a sheep or goat', pig: 'a pig' };

const kg = (label, value, hint) => ({ label, value: round(value, 2), unit: 'kg', fmt: 2, hint });
const percent = (id, label, value, o) => N(id, label, value, { unit: '%', min: 0, max: 100, ...o });

const livestock = [
  {
    id: 'livestock-body-weight-estimator', name: 'Livestock live weight from heart girth', type: 'calc', group: LIVESTOCK,
    desc: 'Live weight from heart girth and body length by the Schaeffer and Crevat formulas for cattle, buffalo, goat, sheep and pig.',
    keywords: ['livestock weight from heart girth', 'cattle weight calculator', 'buffalo weight estimation', 'goat weight chest girth', 'schaeffer formula', 'crevat formula', 'animal weight tape', 'pig weight calculator', 'body weight estimation cattle', 'pashu ka wajan', 'live weight', 'dosing weight'],
    inputs: [
      S('species', 'Animal', [['cattle', 'Cattle or buffalo'], ['small', 'Sheep or goat'], ['pig', 'Pig']]),
      S('unit', 'Unit of the measurements', [['cm', 'Centimetres'], ['in', 'Inches']]),
      N('girth', 'Heart girth', 160, { min: 15, max: GIRTH_CM[1], help: 'Around the chest, just behind the shoulders and elbows' }),
      N('length', 'Body length', 130, { min: 10, max: LENGTH_CM[1], help: 'Point of the shoulder to the pin bone; Crevat’s formula does not use it' }),
      S('method', 'Formula', [['schaeffer', 'Schaeffer'], ['crevat', 'Crevat (cattle only)'], ['custom', 'Custom divisor']]),
      N('divisor', 'Custom divisor', 10840, { min: 1000, max: 100000, help: 'Weight = girth² × length ÷ divisor, in cm and kg. Schaeffer’s ÷ 300 in inches and pounds is 10,840 here' }),
    ],
    compute(v) {
      const w = liveWeight({ ...v, girth: centimetres(v.girth, v.unit, 'Heart girth', GIRTH_CM), length: centimetres(v.length, v.unit, 'Body length', LENGTH_CM) });
      return [
        { label: 'Estimated live weight', value: round(w, 1), unit: 'kg', fmt: 1, hint: w > HEAVY_KG[v.species] ? `Unusually heavy for ${ANIMAL[v.species]}: check the animal and the unit of the measurements` : undefined },
        { label: 'In pounds', value: round(w * LB_PER_KG, 1), unit: 'lb', fmt: 1 },
        { label: 'Likely range (±10%)', value: `${round(w * 0.9, 1)} to ${round(w * 1.1, 1)} kg`, hint: `±5%: ${round(w * 0.95, 1)} to ${round(w * 1.05, 1)} kg` },
        { label: 'Formula used', value: weightFormula(v) },
      ];
    },
    formula: 'Schaeffer: weight (kg) = girth² × length ÷ 10,840 with girth and length in cm (the same as girth² × length ÷ 300 in inches and pounds); pigs use ÷ 14,400 (÷ 400 in inches and pounds)\nCrevat (cattle): weight (kg) = 80 × girth³ with the girth in m\nCustom: weight (kg) = girth² × length ÷ your divisor',
    note: 'A field estimate, good to about ±5–10% in an animal of normal shape: pregnancy, a full rumen and poor condition all change it. Weigh the animal on a scale before using the figure for drug doses.',
  },
];

// The rows of each dairy calculation, by mode.
const DAIRY = {
  standardise({ milk, fm, target, fadd }) {
    const s = standardise({ milk, fm, target, fadd });
    return [
      s.stream
        ? kg(`${s.stream} to add`, s.add, `Pearson square: ${round(s.milkParts, 3)} parts of milk to ${round(s.addParts, 3)} parts of ${s.stream.toLowerCase()}`)
        : kg('Quantity to add', 0, 'The milk already has the target fat'),
      kg('Standardised milk', s.final),
      { label: 'Fat in the standardised milk', value: round(s.fat, 3), fmt: 'pct', hint: 'Check by fat balance: it equals the target' },
    ];
  },
  cream(v) {
    const c = creamAndButter(v);
    return [
      kg('Cream', c.cream, `${v.fc}% fat, separated from ${v.milk} kg of milk`),
      kg('Skim milk', c.skim, `${v.fs}% fat`),
      kg('Fat in the cream', c.fat),
      kg('Butter', c.butter, `${v.bf}% fat, after ${v.loss}% of the cream fat is lost in the buttermilk`),
      kg('Butter per 100 kg of milk', (c.butter * 100) / v.milk),
    ];
  },
  cheese(v) {
    const y = cheeseYield(v);
    return [
      { label: 'Yield', value: round(y, 2), fmt: 'pct', hint: 'kg per 100 kg of milk (Van Slyke)' },
      kg('Cheese or paneer from the milk', (v.milk * y) / 100),
      kg('Milk for 1 kg', 100 / y),
    ];
  },
  overrun({ mixw, icw }) {
    const o = overrun(mixw, icw);
    return [
      { label: 'Overrun', value: round(o.pct, 1), fmt: 'pct', hint: 'Extra volume from whipped-in air, as a % of the mix volume' },
      { label: 'Ice cream from 100 L of mix', value: round(o.litres, 1), unit: 'L', fmt: 1 },
      { label: 'Mix for 100 L of ice cream', value: round(o.mixFor100, 1), unit: 'L', fmt: 1 },
    ];
  },
};

const dairy = [
  {
    id: 'dairy-calculations', name: 'Dairy calculations: standardisation, butter, cheese and overrun', type: 'calc', group: LIVESTOCK,
    desc: 'Milk standardisation by fat balance, cream and butter yield, cheese or paneer yield (Van Slyke) and ice-cream overrun.',
    keywords: ['milk standardisation calculator', 'pearson square milk fat', 'cream separation calculation', 'butter yield from cream', 'paneer yield calculator', 'cheese yield van slyke', 'ice cream overrun calculator', 'dairy technology numericals', 'fat balance milk', 'ndri dairy calculations', 'doodh mishran', 'cream and skim milk'],
    inputs: [
      S('mode', 'Calculate', [['standardise', 'Standardise milk'], ['cream', 'Cream and butter yield'], ['cheese', 'Cheese or paneer yield'], ['overrun', 'Ice-cream overrun']]),
      N('milk', 'Quantity of milk', 1000, { unit: 'kg', gt: 0, max: 1e9 }),
      percent('fm', 'Fat in the milk', 6, { max: 30 }),
      percent('target', 'Standardise: target fat', 4.5, { max: 30 }),
      percent('fadd', 'Standardise: fat in the skim milk or cream added', 0.05, { max: 85, help: 'Skim milk to lower the fat, cream to raise it' }),
      percent('fc', 'Cream and butter: fat in the cream', 40, { max: 85 }),
      percent('fs', 'Cream and butter: fat in the skim milk', 0.05, { max: 5 }),
      percent('loss', 'Cream and butter: fat lost in the buttermilk', 1, { unit: '% of the cream fat' }),
      percent('bf', 'Cream and butter: fat in the butter', 80, { min: 1 }),
      percent('casein', 'Cheese or paneer: casein in the milk', 3.2, { max: 10, help: 'About 2.6–2.8% in cow milk and 3.2–3.5% in buffalo milk' }),
      percent('frec', 'Cheese or paneer: fat recovery', 93),
      percent('moist', 'Cheese or paneer: moisture in the product', 55, { max: 90 }),
      N('mixw', 'Overrun: weight of 1 L of mix', 1.08, { unit: 'kg/L', gt: 0, max: 5 }),
      N('icw', 'Overrun: weight of 1 L of ice cream', 0.55, { unit: 'kg/L', gt: 0, max: 5 }),
    ],
    compute(v) {
      return DAIRY[v.mode](v);
    },
    formula: 'Cream and skim milk (fat balance): cream = milk × (fm − fs) ÷ (fc − fs), skim milk = milk − cream\nStandardising: quantity to add = milk × (fm − target) ÷ (target − fadd), skim milk to lower the fat or cream to raise it; the Pearson square gives the same parts\nButter = cream fat × (1 − loss ÷ 100) ÷ (fat in the butter ÷ 100)\nVan Slyke: cheese or paneer yield % = (fat recovery ÷ 100 × fat % + casein % − 0.1) × 1.09 ÷ (1 − moisture ÷ 100), in kg per 100 kg of milk\nOverrun % = (weight of 1 L of mix − weight of 1 L of ice cream) ÷ weight of 1 L of ice cream × 100',
    note: 'Classroom formulas: real yields depend on the recoveries and losses you enter and on the plant. Fat, casein and the standards for milk products vary by milk and by rule, so check the figures for your own milk.',
  },
];

const postHarvest = [
  {
    id: 'grain-moisture-adjustment-calculator', name: 'Grain moisture and weight adjustment', type: 'calc', group: POST_HARVEST,
    desc: 'Weight of grain after drying or wetting to a standard moisture, the water to remove, dry matter and the shrinkage percentage.',
    keywords: ['grain moisture calculator', 'moisture shrink calculator', 'weight loss on drying grain', 'paddy moisture 14 percent', 'wheat moisture 12 percent', 'wet to dry weight', 'dry matter calculator', 'grain drying shrinkage', 'mandi moisture deduction', 'water to remove from grain', 'anaj ki nami', 'geela anaj sukhne par vajan'],
    inputs: [
      N('wt', 'Weight of grain', 1000, { gt: 0, max: 1e12 }),
      S('unit', 'Unit of weight', ['kg', 'quintal', 'tonne']),
      percent('m1', 'Current moisture', 20, { max: 60, help: 'Wet basis, as a grain moisture meter reads' }),
      percent('m2', 'Target moisture', 14, { max: 60 }),
      N('price', 'Price at the target moisture (optional)', null, { unit: '₹ per quintal', optional: true, min: 0, max: 1e7, help: 'One quintal is 100 kg' }),
    ],
    compute({ wt, unit, m1, m2, price }) {
      const g = grainMoisture(wt, m1, m2);
      const drying = m2 <= m1;
      const lost = Math.abs(g.water);
      const worth = (x) => round(x * QUINTAL_OF[unit] * price, 2);
      return [
        { label: `Weight at ${m2}% moisture`, value: round(g.w2, 3), unit, hint: `${wt} ${unit} × (100 − ${m1}) ÷ (100 − ${m2})` },
        { label: drying ? 'Water to remove (weight lost)' : 'Water to add (weight gained)', value: round(lost, 3), unit },
        { label: drying ? 'Shrinkage' : 'Gain in weight', value: round(Math.abs(g.shrink), 2), fmt: 'pct', hint: `Of the weight at ${m1}% moisture` },
        { label: 'Dry matter', value: round(g.dry, 3), unit, hint: 'The same before and after' },
        price == null ? null : { label: `Value at ${m2}% moisture`, value: worth(g.w2), unit: '₹', fmt: 'money' },
        price == null ? null : { label: drying ? 'Value of the weight lost in drying' : 'Value of the weight gained', value: worth(lost), unit: '₹', fmt: 'money', hint: 'At the same price per quintal' },
      ];
    },
    formula: 'The dry matter stays constant: W₂ = W₁ × (100 − M₁) ÷ (100 − M₂), with the moisture M on the wet basis, as a meter reads it\nShrinkage % = (W₁ − W₂) ÷ W₁ × 100; water removed = W₁ − W₂; dry matter = W₁ × (100 − M₁) ÷ 100\nValue = weight in quintals × price per quintal (1 quintal = 100 kg)',
    note: 'Mandi and buyer standards and deductions are set by the buyer, not by this formula. Safe storage moisture is usually about 12–14% for cereals and 7–9% for oilseeds such as groundnut, mustard and sunflower: check the standard for your crop.',
  },
];

export default [...livestock, ...dairy, ...postHarvest];
