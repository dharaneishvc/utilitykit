import { fail, round, parseDate, isoDate, longDate, today } from '../core/kit.js';
import { fastingStatus, eyeBreakPhase, breathPhase, BREATH_PATTERNS, clock } from '../lib/health-timers.js';

const MED = 'For information only, not medical advice. Consult a qualified doctor before acting on this result.';
const DAY = 864e5;
const addDays = (d, n) => new Date(d.getTime() + n * DAY);
const dayDiff = (a, b) => Math.round((b - a) / DAY);
const iso = (d) => isoDate(d);
const wd = (days) => `${Math.floor(days / 7)} weeks ${days % 7} days`;
const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const p2 = (n) => String(n).padStart(2, '0');
const hhmm = (m) => { const x = ((Math.round(m) % 1440) + 1440) % 1440; return `${p2(Math.floor(x / 60))}:${p2(x % 60)}`; };
/** First label whose upper limit is above x: band(22, [[18.5, 'Low'], [25, 'Normal'], [Infinity, 'High']]). */
const band = (x, cuts) => cuts.find(([lim]) => x < lim)[1];

/** Duration text: 'h:mm:ss', 'mm:ss' or plain minutes → seconds. */
function parseDur(s, label) {
  const t = String(s).trim();
  if (!/^\d+(\.\d+)?(:\d{1,2}(\.\d+)?){0,2}$/.test(t)) fail(`${label}: use h:mm:ss, mm:ss or minutes`);
  const parts = t.split(':').map(Number);
  if (parts.slice(1).some((p) => p >= 60)) fail(`${label}: minutes and seconds must be below 60`);
  const sec = parts.length === 1 ? parts[0] * 60 : parts.reduce((a, p) => a * 60 + p, 0);
  if (!(sec > 0)) fail(`${label} must be more than zero`);
  return sec;
}
function fmtDur(sec) {
  const s = Math.round(sec);
  const h = Math.floor(s / 3600);
  return h ? `${h}:${p2(Math.floor(s / 60) % 60)}:${p2(s % 60)}` : `${Math.floor(s / 60)}:${p2(s % 60)}`;
}

// Standard normal CDF (Abramowitz & Stegun 26.2.17, |error| < 7.5e-8).
function phi(z) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989422804014327 * Math.exp(-z * z / 2);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - p : p;
}

const sexIn = { id: 'sex', label: 'Sex', type: 'select', options: [['m', 'Male'], ['f', 'Female']], value: 'm' };
const ageIn = (value = 30, min = 18) => ({ id: 'age', label: 'Age', type: 'int', unit: 'years', value, min, max: 120 });
const wIn = (value = 70) => ({ id: 'w', label: 'Weight', type: 'number', unit: 'kg', value, min: 20, max: 400 });
const hIn = (value = 170) => ({ id: 'h', label: 'Height', type: 'number', unit: 'cm', value, min: 100, max: 250 });
const cmIn = (id, label, value) => ({ id, label, type: 'number', unit: 'cm', value, min: 10, max: 300 });
const dateIn = (id, label, value) => ({ id, label, type: 'date', value });
const timeIn = (id, label, value) => ({ id, label, type: 'time', value });
const sel = (id, label, options, value) => ({ id, label, type: 'select', options, value });
const num = (id, label, value, unit, o = {}) => ({ id, label, type: 'number', value, unit, ...o });

// ---------- Body ----------
const WHO_BMI = [[16, 'Severe thinness'], [17, 'Moderate thinness'], [18.5, 'Mild thinness (underweight)'], [25, 'Normal'],
  [30, 'Overweight (pre-obese)'], [35, 'Obese class I'], [40, 'Obese class II'], [Infinity, 'Obese class III']];
const ASIAN_BMI = [[18.5, 'Underweight'], [23, 'Normal (acceptable risk)'], [27.5, 'Overweight (increased risk)'], [Infinity, 'Obese (high risk)']];

// WHO 2007 growth reference, BMI-for-age 5–19 y: [L, M, S] at whole years 5, 6, …, 19 (from the WHO anthroplus tables).
const WHO_LMS = {
  m: [[-0.7151, 15.2679, 0.08366], [-0.9921, 15.3062, 0.08682], [-1.246, 15.4832, 0.09068], [-1.4629, 15.7368, 0.09526],
    [-1.6318, 16.049, 0.10038], [-1.7407, 16.4433, 0.10566], [-1.7862, 16.9392, 0.1107], [-1.7751, 17.5334, 0.11522],
    [-1.7168, 18.233, 0.11898], [-1.6211, 19.005, 0.12191], [-1.4961, 19.7744, 0.12412], [-1.3529, 20.4951, 0.12579],
    [-1.1962, 21.1423, 0.12715], [-1.026, 21.7077, 0.12836], [-0.8419, 22.1883, 0.12948]],
  f: [[-0.8702, 15.2453, 0.09646], [-1.0794, 15.2697, 0.10195], [-1.2565, 15.4036, 0.10746], [-1.388, 15.681, 0.11291],
    [-1.465, 16.0964, 0.11816], [-1.4864, 16.6133, 0.12307], [-1.4606, 17.2459, 0.12748], [-1.4006, 17.9966, 0.13129],
    [-1.3195, 18.8012, 0.13445], [-1.2266, 19.5647, 0.137], [-1.1311, 20.2125, 0.13904], [-1.0368, 20.7008, 0.1407],
    [-0.9423, 21.0367, 0.14208], [-0.8462, 21.2603, 0.1433], [-0.7496, 21.4269, 0.14441]],
};
function whoLms(sex, age) {
  const t = WHO_LMS[sex];
  const i = Math.min(Math.floor(age - 5), t.length - 2);
  const f = age - 5 - i;
  return t[i].map((v, k) => v + (t[i + 1][k] - v) * f);
}

function bmr(f, { sex, age, w, h, bf }) {
  if (f === 'katch') return 370 + 21.6 * w * (1 - bf / 100);
  if (f === 'harris') return sex === 'm' ? 88.362 + 13.397 * w + 4.799 * h - 5.677 * age : 447.593 + 9.247 * w + 3.098 * h - 4.33 * age;
  return 10 * w + 6.25 * h - 5 * age + (sex === 'm' ? 5 : -161);
}
const BMR_FORMULAS = [['mifflin', 'Mifflin–St Jeor'], ['harris', 'Harris–Benedict (revised 1984)'], ['katch', 'Katch–McArdle (needs body fat %)']];
const bfIn = num('bf', 'Body fat (for Katch–McArdle)', 20, '%', { min: 2, max: 70 });
const ACTIVITY = [['1.2', 'Sedentary (little or no exercise)'], ['1.375', 'Lightly active (1–3 days/week)'], ['1.55', 'Moderately active (3–5 days/week)'],
  ['1.725', 'Very active (6–7 days/week)'], ['1.9', 'Extra active (physical job + training)']];

function navyBodyFat({ sex, h, neck, waist, hip }) {
  const x = sex === 'm' ? waist - neck : waist + hip - neck;
  if (x <= 0) fail(sex === 'm' ? 'Waist must be larger than neck' : 'Waist + hip must be larger than neck');
  const bf = sex === 'm'
    ? 495 / (1.0324 - 0.19077 * Math.log10(x) + 0.15456 * Math.log10(h)) - 450
    : 495 / (1.29579 - 0.35004 * Math.log10(x) + 0.221 * Math.log10(h)) - 450;
  if (!(bf > 0 && bf < 75)) fail('These measurements give an implausible body fat; please re-measure');
  return bf;
}
const ACE_BF = { m: [[6, 'Essential fat'], [14, 'Athletes'], [18, 'Fitness'], [25, 'Average'], [Infinity, 'Obese']],
  f: [[14, 'Essential fat'], [21, 'Athletes'], [25, 'Fitness'], [32, 'Average'], [Infinity, 'Obese']] };

function lbmAll({ sex, w, h }) {
  const m = sex === 'm';
  return [
    ['Boer', m ? 0.407 * w + 0.267 * h - 19.2 : 0.252 * w + 0.473 * h - 48.3],
    ['James', m ? 1.1 * w - 128 * (w / h) ** 2 : 1.07 * w - 148 * (w / h) ** 2],
    ['Hume', m ? 0.3281 * w + 0.33929 * h - 29.5336 : 0.29569 * w + 0.41813 * h - 43.2933],
  ];
}

// Ideal body weight: base kg + kg per inch over 5 ft.
const IBW = [['Devine (1974)', [50, 2.3], [45.5, 2.3]], ['Robinson (1983)', [52, 1.9], [49, 1.7]], ['Miller (1983)', [56.2, 1.41], [53.1, 1.36]], ['Hamwi (1964)', [48, 2.7], [45.5, 2.2]]];

const body = [
  { id: 'bmi', name: 'BMI calculator', type: 'calc', group: 'Body composition',
    desc: 'Body mass index with WHO and Asian (South Asian/Indian) categories and your healthy weight range.',
    keywords: ['bmi', 'body mass index', 'obesity', 'overweight', 'healthy weight', 'asian bmi', 'indian bmi', 'motapa', 'wajan'],
    inputs: [
      num('w', 'Weight', 70, null, { gt: 0, max: 1000 }),
      sel('wu', 'Weight unit', [['kg', 'kg'], ['lb', 'lb']], 'kg'),
      num('h', 'Height', 170, null, { gt: 0, max: 1000 }),
      sel('hu', 'Height unit', [['cm', 'cm'], ['m', 'm'], ['in', 'inches']], 'cm'),
    ],
    compute({ w, wu, h, hu }) {
      const kg = wu === 'lb' ? w * 0.45359237 : w;
      const m = hu === 'cm' ? h / 100 : hu === 'in' ? h * 0.0254 : h;
      if (m < 0.5 || m > 2.6) fail('Height must be between 50 and 260 cm');
      if (kg < 10 || kg > 400) fail('Weight must be between 10 and 400 kg');
      const bmi = kg / m ** 2;
      return { rows: [
        { label: 'BMI', value: round(bmi, 1), unit: 'kg/m²' },
        { label: 'WHO category', value: band(bmi, WHO_BMI) },
        { label: 'Asian category (WHO 2004)', value: band(bmi, ASIAN_BMI) },
        { label: 'Healthy weight (WHO 18.5–24.9)', value: `${round(18.5 * m * m, 1)}–${round(24.9 * m * m, 1)} kg` },
        { label: 'Healthy weight (Asian 18.5–22.9)', value: `${round(18.5 * m * m, 1)}–${round(22.9 * m * m, 1)} kg` },
        { label: 'BMI Prime (BMI ÷ 25)', value: round(bmi / 25, 2) },
      ], note: 'Adult cut-offs (18+). BMI does not distinguish muscle from fat. ' + MED };
    },
    formula: 'BMI = weight (kg) ÷ height (m)²\nWHO: <18.5 underweight, 18.5–24.9 normal, 25–29.9 overweight, ≥30 obese\nAsian (WHO expert consultation 2004): 23 = increased risk, 27.5 = high risk' },

  { id: 'child-bmi-percentile', name: 'Child BMI percentile', type: 'calc', group: 'Reproductive and child health',
    desc: 'BMI-for-age z-score and percentile for children and teens aged 5–19 using the WHO 2007 growth reference.',
    keywords: ['child bmi', 'bmi for age', 'kids bmi', 'teen bmi', 'percentile', 'z-score', 'who growth reference', 'bachche'],
    inputs: [sexIn, num('age', 'Age', 10, 'years', { min: 5, max: 19, help: 'Decimals allowed, e.g. 10.5' }), wIn(32), hIn(140)],
    compute({ sex, age, w, h }) {
      const bmi = w / (h / 100) ** 2;
      const [L, M, S] = whoLms(sex, age);
      const z = ((bmi / M) ** L - 1) / (L * S);
      const pct = phi(z) * 100;
      const at = (zz) => M * (1 + L * S * zz) ** (1 / L);
      return { rows: [
        { label: 'Percentile', value: round(pct, 1), fmt: 'pct' },
        { label: 'BMI-for-age z-score', value: round(z, 2) },
        { label: 'BMI', value: round(bmi, 1), unit: 'kg/m²' },
        { label: 'WHO classification', value: band(z, [[-3, 'Severe thinness'], [-2, 'Thinness'], [1, 'Normal'], [2, 'Overweight'], [Infinity, 'Obesity']]) },
      ], table: { head: ['Cut-off', 'z-score', 'BMI at this age'], rows: [
        ['Severe thinness', -3, round(at(-3), 1)], ['Thinness', -2, round(at(-2), 1)], ['Median', 0, round(M, 1)],
        ['Overweight', 1, round(at(1), 1)], ['Obesity', 2, round(at(2), 1)]] },
      note: 'WHO LMS values are interpolated linearly between whole years. ' + MED };
    },
    formula: 'z = ((BMI ÷ M)^L − 1) ÷ (L·S), percentile = Φ(z)\nL, M, S from the WHO 2007 BMI-for-age reference (5–19 y), interpolated between yearly values.\nWHO: z > +1 overweight, z > +2 obesity, z < −2 thinness, z < −3 severe thinness' },

  { id: 'bmr', name: 'BMR calculator', type: 'calc', group: 'Nutrition',
    desc: 'Basal metabolic rate with the Mifflin–St Jeor, revised Harris–Benedict and Katch–McArdle equations.',
    keywords: ['bmr', 'basal metabolic rate', 'rmr', 'resting metabolism', 'mifflin', 'harris benedict', 'katch mcardle', 'calories at rest'],
    inputs: [sel('f', 'Formula', BMR_FORMULAS, 'mifflin'), sexIn, ageIn(), wIn(), hIn(), bfIn],
    compute(v) {
      return { rows: [{ label: 'BMR', value: round(bmr(v.f, v)), unit: 'kcal/day', fmt: 'int' }],
        table: { head: ['Formula', 'BMR (kcal/day)'], rows: BMR_FORMULAS.map(([k, n]) => [n, round(bmr(k, v))]) }, note: MED };
    },
    formula: 'Mifflin–St Jeor: 10W + 6.25H − 5A + 5 (men) / − 161 (women)\nHarris–Benedict (Roza & Shizgal 1984): men 88.362 + 13.397W + 4.799H − 5.677A; women 447.593 + 9.247W + 3.098H − 4.330A\nKatch–McArdle: 370 + 21.6 × lean mass (kg)\nW kg, H cm, A years' },

  { id: 'tdee', name: 'TDEE calculator', type: 'calc', group: 'Nutrition',
    desc: 'Total daily energy expenditure (maintenance calories) from BMR and your activity level.',
    keywords: ['tdee', 'maintenance calories', 'daily calories', 'calorie needs', 'activity factor', 'kitni calorie'],
    inputs: [sel('act', 'Activity level', ACTIVITY, '1.55'), sel('f', 'BMR formula', BMR_FORMULAS, 'mifflin'), sexIn, ageIn(), wIn(), hIn(), bfIn],
    compute(v) {
      const b = bmr(v.f, v);
      return { rows: [
        { label: 'TDEE (maintenance)', value: round(b * +v.act), unit: 'kcal/day', fmt: 'int' },
        { label: 'BMR', value: round(b), unit: 'kcal/day', fmt: 'int' },
        { label: 'Mild weight loss (−250)', value: round(b * +v.act - 250), unit: 'kcal/day', fmt: 'int' },
        { label: 'Weight loss (−500)', value: round(b * +v.act - 500), unit: 'kcal/day', fmt: 'int' },
      ], table: { head: ['Activity level', 'Factor', 'kcal/day'], rows: ACTIVITY.map(([f, n]) => [n, +f, round(b * +f)]) }, note: MED };
    },
    formula: 'TDEE = BMR × activity factor (1.2, 1.375, 1.55, 1.725, 1.9)' },

  { id: 'body-fat-navy', name: 'Body fat calculator (US Navy)', type: 'calc', group: 'Body composition',
    desc: 'Estimate body fat percentage from tape measurements with the US Navy circumference method.',
    keywords: ['body fat', 'body fat percentage', 'us navy', 'fat percent', 'tape measure', 'charbi'],
    inputs: [sexIn, wIn(), hIn(178), cmIn('neck', 'Neck', 38), cmIn('waist', 'Waist (at navel)', 86), cmIn('hip', 'Hip (women only)', 98)],
    compute(v) {
      const bf = navyBodyFat(v);
      return { rows: [
        { label: 'Body fat', value: round(bf, 1), fmt: 'pct' },
        { label: 'Category (ACE)', value: band(bf, ACE_BF[v.sex]) },
        { label: 'Fat mass', value: round(v.w * bf / 100, 1), unit: 'kg' },
        { label: 'Lean mass', value: round(v.w * (1 - bf / 100), 1), unit: 'kg' },
      ], note: 'Typical accuracy is ±3–4 percentage points. ' + MED };
    },
    formula: 'Men: %BF = 495 ÷ (1.0324 − 0.19077·log₁₀(waist − neck) + 0.15456·log₁₀(height)) − 450\nWomen: %BF = 495 ÷ (1.29579 − 0.35004·log₁₀(waist + hip − neck) + 0.22100·log₁₀(height)) − 450 (cm)' },

  { id: 'lean-body-mass', name: 'Lean body mass calculator', type: 'calc', group: 'Body composition',
    desc: 'Lean body mass from height and weight using the Boer, James and Hume formulas.',
    keywords: ['lean body mass', 'lbm', 'fat free mass', 'boer', 'james', 'hume', 'muscle mass'],
    inputs: [sexIn, wIn(), hIn()],
    compute(v) {
      const all = lbmAll(v);
      const boer = all[0][1];
      if (!(boer > 0 && boer < v.w)) fail('These measurements are outside the range of the formulas');
      return { rows: [
        { label: 'Lean body mass (Boer)', value: round(boer, 1), unit: 'kg' },
        { label: 'Body fat (implied)', value: round((1 - boer / v.w) * 100, 1), fmt: 'pct' },
      ], table: { head: ['Formula', 'LBM (kg)', 'Body fat %'], rows: all.map(([n, x]) => [n, round(x, 1), round((1 - x / v.w) * 100, 1)]) } };
    },
    formula: 'Boer: men 0.407W + 0.267H − 19.2; women 0.252W + 0.473H − 48.3\nJames: men 1.1W − 128(W/H)²; women 1.07W − 148(W/H)²\nHume: men 0.32810W + 0.33929H − 29.5336; women 0.29569W + 0.41813H − 43.2933 (W kg, H cm)' },

  { id: 'ideal-body-weight', name: 'Ideal weight calculator', type: 'calc', group: 'Body composition',
    desc: 'Ideal body weight by the Devine, Robinson, Miller and Hamwi formulas, plus the BMI-based healthy range.',
    keywords: ['ideal weight', 'ibw', 'devine', 'robinson', 'miller', 'hamwi', 'healthy weight for height', 'sahi wajan'],
    inputs: [sexIn, { ...hIn(), min: 130, max: 230 }],
    compute({ sex, h }) {
      const over = h / 2.54 - 60;
      const rows = IBW.map(([n, m, f]) => { const [a, b] = sex === 'm' ? m : f; return [n, round(a + b * over, 1)]; });
      const m2 = (h / 100) ** 2;
      return { rows: [
        { label: 'Ideal weight (Devine)', value: rows[0][1], unit: 'kg' },
        { label: 'Healthy BMI range (18.5–24.9)', value: `${round(18.5 * m2, 1)}–${round(24.9 * m2, 1)} kg` },
        { label: 'Asian healthy range (18.5–22.9)', value: `${round(18.5 * m2, 1)}–${round(22.9 * m2, 1)} kg` },
      ], table: { head: ['Formula', 'Ideal weight (kg)'], rows },
      note: h < 152.4 ? 'These formulas were designed for heights of 5 ft (152.4 cm) and above.' : undefined };
    },
    formula: 'IBW = base + k × (inches over 5 ft)\nDevine: men 50 + 2.3, women 45.5 + 2.3\nRobinson: men 52 + 1.9, women 49 + 1.7\nMiller: men 56.2 + 1.41, women 53.1 + 1.36\nHamwi: men 48 + 2.7, women 45.5 + 2.2' },

  { id: 'body-surface-area', name: 'Body surface area calculator', type: 'calc', group: 'Body composition',
    desc: 'Body surface area (BSA) by the Mosteller, DuBois, Haycock and Gehan–George formulas.',
    keywords: ['bsa', 'body surface area', 'mosteller', 'dubois', 'haycock', 'm2', 'chemotherapy dose'],
    inputs: [{ ...wIn(), min: 1 }, { ...hIn(), min: 30 }],
    compute({ w, h }) {
      const rows = [
        ['Mosteller', Math.sqrt(w * h / 3600)],
        ['DuBois & DuBois', 0.007184 * w ** 0.425 * h ** 0.725],
        ['Haycock', 0.024265 * w ** 0.5378 * h ** 0.3964],
        ['Gehan & George', 0.0235 * w ** 0.51456 * h ** 0.42246],
      ].map(([n, x]) => [n, round(x, 3)]);
      return { rows: [{ label: 'BSA (Mosteller)', value: rows[0][1], unit: 'm²' }], table: { head: ['Formula', 'BSA (m²)'], rows }, note: MED };
    },
    formula: 'Mosteller: √(H × W ÷ 3600)\nDuBois: 0.007184 × W^0.425 × H^0.725\nHaycock: 0.024265 × W^0.5378 × H^0.3964\nGehan–George: 0.0235 × W^0.51456 × H^0.42246 (W kg, H cm)' },

  { id: 'waist-to-height-ratio', name: 'Waist-to-height ratio', type: 'calc', group: 'Body composition',
    desc: 'Waist-to-height ratio (WHtR), a simple marker of central obesity: keep your waist under half your height.',
    keywords: ['whtr', 'waist to height', 'waist height ratio', 'belly fat', 'central obesity', 'pet ki charbi'],
    inputs: [cmIn('waist', 'Waist', 84), cmIn('h', 'Height', 170)],
    compute({ waist, h }) {
      const r = waist / h;
      return { rows: [
        { label: 'Waist-to-height ratio', value: round(r, 3) },
        { label: 'Category', value: band(r, [[0.4, 'Low (check you are not underweight)'], [0.5, 'Healthy'], [0.6, 'Increased risk'], [Infinity, 'High risk']]) },
        { label: 'Waist limit (0.5 × height)', value: round(h / 2, 1), unit: 'cm' },
      ], note: MED };
    },
    formula: 'WHtR = waist ÷ height. Boundaries (Ashwell): 0.4, 0.5, 0.6' },

  { id: 'waist-to-hip-ratio', name: 'Waist-to-hip ratio', type: 'calc', group: 'Body composition',
    desc: 'Waist-to-hip ratio (WHR) with the WHO abdominal obesity cut-offs for men and women.',
    keywords: ['whr', 'waist to hip', 'waist hip ratio', 'apple shape', 'abdominal obesity'],
    inputs: [sexIn, cmIn('waist', 'Waist', 84), cmIn('hip', 'Hip', 98)],
    compute({ sex, waist, hip }) {
      const r = waist / hip;
      const cut = sex === 'm' ? 0.9 : 0.85;
      return { rows: [
        { label: 'Waist-to-hip ratio', value: round(r, 3) },
        { label: 'WHO assessment', value: r < cut ? 'Below abdominal obesity cut-off' : 'Abdominal obesity (substantially increased risk)' },
        { label: 'WHO cut-off', value: cut },
      ], note: MED };
    },
    formula: 'WHR = waist ÷ hip. WHO (2008): ≥ 0.90 men, ≥ 0.85 women indicates abdominal obesity' },

  { id: 'body-shape', name: 'Body shape calculator', type: 'calc', group: 'Body composition',
    desc: 'Classify body shape (hourglass, pear, apple, rectangle, inverted triangle) from bust, waist and hip.',
    keywords: ['body shape', 'body type', 'figure type', 'hourglass', 'pear', 'apple', 'rectangle', 'inverted triangle', 'dress size'],
    inputs: [cmIn('bust', 'Bust / chest', 92), cmIn('waist', 'Waist', 72), cmIn('hip', 'Hip', 97)],
    compute({ bust, waist, hip }) {
      const big = Math.max(bust, hip);
      const shape = waist >= 0.95 * big ? 'Apple (round)'
        : Math.abs(bust - hip) <= 0.05 * big && waist <= 0.75 * big ? 'Hourglass'
          : hip - bust > 0.05 * bust ? 'Pear (triangle)'
            : bust - hip > 0.05 * hip ? 'Inverted triangle'
              : 'Rectangle';
      return [
        { label: 'Body shape', value: shape },
        { label: 'Waist-to-hip', value: round(waist / hip, 2) },
        { label: 'Waist-to-bust', value: round(waist / bust, 2) },
        { label: 'Bust − hip', value: round(bust - hip, 1), unit: 'cm' },
      ];
    },
    note: 'Heuristic: bust and hip within 5% = balanced; waist ≤ 75% of the larger = defined waist; waist ≥ 95% = apple.',
    formula: 'Apple: waist ≥ 0.95 × max(bust, hip)\nHourglass: |bust − hip| ≤ 5% and waist ≤ 0.75 × max\nPear: hip > bust by 5%+; Inverted triangle: bust > hip by 5%+; otherwise Rectangle' },
];

// ---------- Nutrition ----------
const KCAL_PER_KG = 7700; // widely used approximation for 1 kg of body fat
const MACRO_SPLITS = { balanced: [50, 20, 30], highprotein: [30, 40, 30], lowcarb: [25, 35, 40], keto: [5, 20, 75] };

const nutrition = [
  { id: 'calorie-deficit', name: 'Calorie deficit / surplus calculator', type: 'calc', group: 'Nutrition',
    desc: 'Daily calories to eat to lose or gain weight at a chosen weekly rate, and how long it will take.',
    keywords: ['calorie deficit', 'calorie surplus', 'weight loss calories', 'weight gain', 'bulking', 'cutting', 'vajan kam'],
    inputs: [num('tdee', 'Maintenance calories (TDEE)', 2300, 'kcal/day', { min: 800, max: 10000 }), wIn(80),
      num('target', 'Target weight', 72, 'kg', { min: 20, max: 400 }), num('rate', 'Rate of change', 0.5, 'kg/week', { gt: 0, max: 1.5 })],
    compute({ tdee, w, target, rate }) {
      const diff = target - w;
      if (diff === 0) return [{ label: 'Daily calories (maintain)', value: tdee, unit: 'kcal/day', fmt: 'int' }];
      const daily = rate * KCAL_PER_KG / 7;
      const intake = tdee + Math.sign(diff) * daily;
      const weeks = Math.abs(diff) / rate;
      return { rows: [
        { label: diff < 0 ? 'Daily calories to lose weight' : 'Daily calories to gain weight', value: round(intake), unit: 'kcal/day', fmt: 'int' },
        { label: diff < 0 ? 'Daily deficit' : 'Daily surplus', value: round(daily), unit: 'kcal', fmt: 'int' },
        { label: 'Time to target', value: round(weeks, 1), unit: 'weeks' },
        { label: 'Total change', value: round(Math.abs(diff), 1), unit: 'kg' },
      ], note: intake < 1200 ? 'Intake below about 1,200 kcal/day should only be followed under medical supervision. ' + MED : MED };
    },
    formula: 'Daily deficit/surplus = rate (kg/week) × 7700 kcal ÷ 7. Time = |target − current| ÷ rate' },

  { id: 'weight-loss-date', name: 'Weight loss target date', type: 'calc', group: 'Nutrition',
    desc: 'Estimate the date you will reach your goal weight from a steady daily calorie deficit.',
    keywords: ['weight loss date', 'goal date', 'target date', 'when will i reach my goal', 'deficit timeline'],
    inputs: [dateIn('start', 'Start date', 'today'), wIn(85), num('goal', 'Goal weight', 75, 'kg', { min: 20, max: 400 }),
      num('deficit', 'Daily calorie deficit', 500, 'kcal', { min: 100, max: 2000 })],
    compute({ start, w, goal, deficit }) {
      if (goal >= w) fail('Goal weight must be below current weight');
      const d0 = parseDate(start, 'Start date');
      const days = Math.ceil((w - goal) * KCAL_PER_KG / deficit);
      const perWeek = deficit * 7 / KCAL_PER_KG;
      const rows = [];
      for (let kg = w - 1, i = 0; kg > goal && i < 60; kg -= 1, i++) rows.push([round(kg, 1), iso(addDays(d0, Math.ceil((w - kg) * KCAL_PER_KG / deficit)))]);
      rows.push([goal, iso(addDays(d0, days))]);
      return { rows: [
        { label: 'Goal date', value: longDate(addDays(d0, days)) },
        { label: 'Days', value: days, fmt: 'int' },
        { label: 'Weekly loss', value: round(perWeek, 2), unit: 'kg/week' },
      ], table: { head: ['Weight (kg)', 'Date'], rows }, note: 'Real progress is rarely linear; water weight and metabolic adaptation shift it. ' + MED };
    },
    formula: 'Days = (current − goal) × 7700 ÷ daily deficit' },

  { id: 'macro-calculator', name: 'Macro calculator', type: 'calc', group: 'Nutrition',
    desc: 'Split daily calories into grams of protein, carbs and fat for balanced, high-protein, low-carb or keto diets.',
    keywords: ['macros', 'macronutrients', 'keto', 'high protein', 'low carb', 'protein carbs fat', 'iifym'],
    inputs: [num('kcal', 'Daily calories', 2000, 'kcal', { min: 500, max: 10000 }),
      sel('diet', 'Diet', [['balanced', 'Balanced (50/20/30)'], ['highprotein', 'High protein (30/40/30)'], ['lowcarb', 'Low carb (25/35/40)'], ['keto', 'Keto (5/20/75)'], ['custom', 'Custom %']], 'balanced'),
      { id: 'meals', label: 'Meals per day', type: 'int', value: 3, min: 1, max: 10 },
      num('cp', 'Custom carbs', 45, '%', { min: 0, max: 100 }), num('pp', 'Custom protein', 25, '%', { min: 0, max: 100 }), num('fp', 'Custom fat', 30, '%', { min: 0, max: 100 })],
    compute({ kcal, diet, meals, cp, pp, fp }) {
      const [c, p, f] = diet === 'custom' ? [cp, pp, fp] : MACRO_SPLITS[diet];
      if (Math.abs(c + p + f - 100) > 0.01) fail('Custom percentages must add up to 100');
      const g = [kcal * c / 400, kcal * p / 400, kcal * f / 900];
      return { rows: [
        { label: 'Protein', value: round(g[1]), unit: 'g/day', fmt: 'int' },
        { label: 'Carbohydrates', value: round(g[0]), unit: 'g/day', fmt: 'int' },
        { label: 'Fat', value: round(g[2]), unit: 'g/day', fmt: 'int' },
      ], table: { head: ['Macro', '% calories', 'kcal', 'g/day', 'g/meal'], rows: [['Carbs', c, g[0] * 4, g[0], g[0] / meals], ['Protein', p, g[1] * 4, g[1], g[1] / meals], ['Fat', f, g[2] * 9, g[2], g[2] / meals]].map((r) => [r[0], ...r.slice(1).map((x) => round(x))]) } };
    },
    formula: 'grams = calories × share ÷ (4 kcal/g carbs & protein, 9 kcal/g fat)' },

  { id: 'protein-intake', name: 'Protein intake calculator', type: 'calc', group: 'Nutrition',
    desc: 'Daily protein requirement in grams for your body weight and activity or goal.',
    keywords: ['protein', 'protein intake', 'protein per day', 'grams of protein', 'muscle gain', 'icmr rda'],
    inputs: [wIn(), sel('goal', 'Activity / goal', [['0.83-0.83', 'Sedentary adult (ICMR-NIN RDA)'], ['1.0-1.2', 'Older adult (65+)'], ['1.2-1.6', 'Endurance training'], ['1.6-2.2', 'Strength training / muscle gain'], ['1.6-2.4', 'Fat loss while preserving muscle'], ['1.1-1.1', 'Pregnancy (approx.)']], '0.83-0.83'),
      { id: 'meals', label: 'Meals per day', type: 'int', value: 3, min: 1, max: 10 }],
    compute({ w, goal, meals }) {
      const [lo, hi] = goal.split('-').map(Number);
      const mid = (lo + hi) / 2;
      return [
        { label: 'Daily protein', value: lo === hi ? `${round(w * lo)} g` : `${round(w * lo)}–${round(w * hi)} g` },
        { label: 'Per kg body weight', value: lo === hi ? `${lo} g/kg` : `${lo}–${hi} g/kg` },
        { label: 'Per meal (mid-point)', value: round(w * mid / meals), unit: 'g', fmt: 'int' },
      ];
    },
    note: 'RDA 0.83 g/kg (ICMR-NIN 2020); sports ranges from the ISSN position stand. People with kidney disease should ask their doctor.',
    formula: 'Protein (g/day) = body weight (kg) × g/kg for your goal' },

  { id: 'water-intake', name: 'Water intake calculator', type: 'calc', group: 'Nutrition',
    desc: 'Estimate how much water to drink per day from body weight, exercise and climate.',
    keywords: ['water intake', 'hydration', 'how much water', 'litres per day', 'glasses of water', 'paani'],
    inputs: [wIn(), { id: 'ex', label: 'Exercise', type: 'int', unit: 'min/day', value: 30, min: 0, max: 600 },
      sel('climate', 'Climate', [['0', 'Temperate / air-conditioned'], ['0.5', 'Hot or humid']], '0')],
    compute({ w, ex, climate }) {
      const l = w * 0.035 + ex / 60 * 0.5 + +climate;
      return [
        { label: 'Daily water', value: round(l, 1), unit: 'litres' },
        { label: 'Glasses (250 mL)', value: Math.ceil(l / 0.25), fmt: 'int' },
        { label: 'Base (35 mL/kg)', value: round(w * 0.035, 1), unit: 'litres' },
      ];
    },
    note: 'A rule of thumb for fluids from drinks. EFSA adequate total water intake (incl. food) is 2.5 L/day for men and 2.0 L/day for women.',
    formula: 'Water (L) = 0.035 × weight (kg) + 0.5 L per hour of exercise + 0.5 L in hot climates' },

  { id: 'fibre-intake', name: 'Fibre intake calculator', type: 'calc', group: 'Nutrition',
    desc: 'Recommended daily dietary fibre from your calorie intake, age and sex.',
    keywords: ['fibre', 'fiber', 'dietary fibre', 'roughage', 'fiber per day', 'constipation'],
    inputs: [num('kcal', 'Daily calories', 2000, 'kcal', { min: 500, max: 10000 }), sexIn, ageIn(30, 1)],
    compute({ kcal, sex, age }) {
      const ai = age < 4 ? 19 : age < 9 ? 25 : age < 14 ? (sex === 'm' ? 31 : 26) : age < 19 ? (sex === 'm' ? 38 : 26) : age < 51 ? (sex === 'm' ? 38 : 25) : (sex === 'm' ? 30 : 21);
      return [
        { label: 'Fibre for your calories', value: round(kcal * 14 / 1000), unit: 'g/day', fmt: 'int' },
        { label: 'Adequate intake for age/sex', value: ai, unit: 'g/day', fmt: 'int' },
      ];
    },
    note: 'Increase fibre gradually and drink enough water.',
    formula: 'Fibre = 14 g per 1,000 kcal (US Institute of Medicine). Adequate intake by age/sex from the IOM DRI tables' },

  { id: 'carb-cycling', name: 'Carb cycling calculator', type: 'calc', group: 'Nutrition',
    desc: 'Plan high, moderate and low carb days with protein and fat targets and weekly average calories.',
    keywords: ['carb cycling', 'high carb day', 'low carb day', 'refeed', 'carb cycle plan'],
    inputs: [wIn(75), { id: 'hi', label: 'High-carb days per week', type: 'int', value: 2, min: 0, max: 7 },
      { id: 'lo', label: 'Low-carb days per week', type: 'int', value: 3, min: 0, max: 7 },
      num('prot', 'Protein', 2, 'g/kg', { min: 0.5, max: 4 })],
    compute({ w, hi, lo, prot }) {
      const mid = 7 - hi - lo;
      if (mid < 0) fail('High + low days cannot exceed 7');
      const types = [['High', hi, 4, 0.6], ['Moderate', mid, 2.5, 0.9], ['Low', lo, 1, 1.2]];
      const rows = types.map(([n, d, c, f]) => [n, d, round(w * c), round(w * prot), round(w * f), round(w * (4 * c + 4 * prot + 9 * f))]);
      const avg = rows.reduce((a, r) => a + r[1] * r[5], 0) / 7;
      return { rows: [
        { label: 'Weekly average', value: round(avg), unit: 'kcal/day', fmt: 'int' },
        { label: 'Moderate days', value: mid, fmt: 'int' },
      ], table: { head: ['Day type', 'Days', 'Carbs (g)', 'Protein (g)', 'Fat (g)', 'kcal'], rows } };
    },
    note: 'Template: carbs 4 / 2.5 / 1 g/kg and fat 0.6 / 0.9 / 1.2 g/kg on high / moderate / low days. Adjust to your TDEE.',
    formula: 'grams = body weight × g/kg for the day type; kcal = 4·carbs + 4·protein + 9·fat' },

  { id: 'fasting-timer', name: 'Intermittent fasting timer', type: 'custom', group: 'Nutrition',
    desc: 'Live intermittent fasting countdown (16:8, 18:6, 20:4, OMAD) with your eating window times.',
    keywords: ['intermittent fasting', 'fasting timer', '16:8', '18:6', '20:4', 'omad', 'upvas', 'roza', 'eating window'],
    render(root, { h }) {
      const now = new Date();
      const local = new Date(now.getTime() - now.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
      const start = h('input', { type: 'datetime-local', value: local });
      const proto = h('select', {}, [[16, '16:8'], [14, '14:10'], [18, '18:6'], [20, '20:4'], [23, 'OMAD (23:1)'], [24, '24 h'], [36, '36 h']].map(([v, l]) => h('option', { value: String(v) }, l)));
      const big = h('div', { class: 'big' }, '0:00:00');
      const info = h('div', { class: 'muted' });
      const bar = h('progress', { max: '100', value: '0', 'aria-label': 'Fasting progress', style: 'width:100%' });
      const tick = () => {
        const s = Date.parse(start.value);
        if (Number.isNaN(s)) { info.textContent = 'Choose when your fast started.'; return; }
        const st = fastingStatus(s, +proto.value, Date.now());
        big.textContent = st.done ? 'Fast complete' : clock(st.remaining);
        bar.value = st.pct;
        const end = new Date(st.end);
        const win = new Date(st.end + (24 - (+proto.value % 24 || 24)) * 3600e3);
        info.textContent = `Elapsed ${clock(st.elapsed)} · fast ends ${end.toLocaleString()}` + (+proto.value < 24 ? ` · eating window closes ${win.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : '');
      };
      const id = setInterval(tick, 1000);
      start.oninput = tick;
      proto.onchange = tick;
      root.append(h('div', { class: 'grid-auto' },
        h('label', { class: 'field' }, h('span', {}, 'Fast started'), start),
        h('label', { class: 'field' }, h('span', {}, 'Protocol (fast:eat hours)'), proto)),
      h('div', { class: 'card' }, h('div', { class: 'muted' }, 'Time remaining'), big, bar, info));
      tick();
      return () => clearInterval(id);
    },
    note: MED },
];

// ---------- Training ----------
// MET values from the 2011 Compendium of Physical Activities (Ainsworth et al.).
const METS = [
  ['Walking, 4 km/h (slow)', 3.0], ['Walking, 5 km/h (moderate)', 3.5], ['Walking, 5.6 km/h (brisk)', 4.3], ['Walking, 6.4 km/h (very brisk)', 5.0],
  ['Running, 8 km/h', 8.3], ['Running, 9.7 km/h', 9.8], ['Running, 11.3 km/h', 11.0], ['Running, 12.9 km/h', 11.8],
  ['Cycling, leisure < 16 km/h', 4.0], ['Cycling, 19–22 km/h', 8.0], ['Stationary bike, moderate', 6.8],
  ['Swimming, freestyle light/moderate', 5.8], ['Swimming, freestyle vigorous', 9.8], ['Swimming, breaststroke', 5.3],
  ['Yoga (Hatha)', 2.5], ['Weight training, moderate', 3.5], ['Weight training, vigorous', 6.0], ['Skipping rope, moderate', 11.8],
  ['Aerobic dance', 7.3], ['Cricket (batting, bowling)', 4.8], ['Badminton, social', 5.5], ['Badminton, competitive', 7.0],
  ['Football (soccer), casual', 7.0], ['Basketball, game', 8.0], ['Tennis, singles', 8.0], ['Table tennis', 4.0],
  ['Hiking', 6.0], ['Stair climbing, slow', 4.0], ['Stair climbing, fast', 8.8], ['Elliptical trainer, moderate', 5.0],
  ['Rowing machine, moderate', 7.0], ['Household cleaning', 3.3], ['Gardening', 3.8], ['Sitting quietly', 1.3], ['Sleeping', 0.95],
];

const WILKS = { m: [-216.0475144, 16.2606339, -0.002388645, -0.00113732, 7.01863e-6, -1.291e-8], f: [594.31747775582, -27.23842536447, 0.82112226871, -0.00930733913, 4.731582e-5, -9.054e-8] };
const DOTS = { m: [-307.75076, 24.0900756, -0.1918759221, 0.0007391293, -0.000001093], f: [-57.96288, 13.6175032, -0.1126655495, 0.0005158568, -0.0000010706] };
const poly = (c, x) => c.reduce((a, k, i) => a + k * x ** i, 0);

const oneRm = (w, r) => [
  ['Epley', r === 1 ? w : w * (1 + r / 30)],
  ['Brzycki', w * 36 / (37 - r)],
  ['Lombardi', w * r ** 0.1],
  ["O'Conner", w * (1 + 0.025 * r)],
];

const STD_RACES = [['5 km', 5], ['10 km', 10], ['Half marathon', 21.0975], ['Marathon', 42.195]];
const G = 9.80665;

function cyclingPower(v, { mass, grade, cda, crr, rho, eff }) {
  const th = Math.atan(grade / 100);
  return (crr * mass * G * Math.cos(th) + mass * G * Math.sin(th) + 0.5 * rho * cda * v * v) * v / (eff / 100);
}

const PLATES = { kg: [25, 20, 15, 10, 5, 2.5, 1.25, 0.5], lb: [45, 35, 25, 10, 5, 2.5] };

const training = [
  { id: 'heart-rate-zones', name: 'Heart rate zones (Karvonen)', type: 'calc', group: 'Exercise and training',
    desc: 'Five training heart-rate zones from your age, resting heart rate and max heart rate using the Karvonen method.',
    keywords: ['heart rate zones', 'karvonen', 'target heart rate', 'thr', 'fat burning zone', 'cardio zone', 'hrr' , 'Max heart rate calculator', 'max heart rate', 'mhr', 'hrmax', '220 minus age', 'tanaka', 'maximum pulse'],
    inputs: [ageIn(30, 5),
      sel('formula', 'Max heart rate formula', [
        ['fox', 'Fox (220 − age)'], ['tanaka', 'Tanaka (208 − 0.7 × age)'], ['gellish', 'Gellish (207 − 0.7 × age)'],
        ['nes', 'Nes (211 − 0.64 × age)'], ['gulati', 'Gulati (206 − 0.88 × age; women)'],
      ], 'fox'),
      { id: 'rest', label: 'Resting heart rate', type: 'int', unit: 'bpm', value: 65, min: 30, max: 120 },
      { id: 'max', label: 'Max heart rate (blank = selected formula)', type: 'int', unit: 'bpm', value: '', optional: true, min: 100, max: 230 }],
    compute({ age, rest, max, formula }) {
      const formulas = { fox: ['Fox', 220 - age], tanaka: ['Tanaka', 208 - 0.7 * age], gellish: ['Gellish', 207 - 0.7 * age], nes: ['Nes', 211 - 0.64 * age], gulati: ['Gulati (women)', 206 - 0.88 * age] };
      const [formulaName, estimate] = formulas[formula];
      const mx = max ?? estimate;
      if (mx <= rest) fail('Max heart rate must be above resting heart rate');
      const hrr = mx - rest;
      const z = (p) => Math.round(rest + hrr * p);
      const names = ['Zone 1 – recovery', 'Zone 2 – endurance (fat burn)', 'Zone 3 – aerobic / tempo', 'Zone 4 – threshold', 'Zone 5 – maximum'];
      return { rows: [
        { label: 'Max heart rate', value: mx, unit: 'bpm', fmt: 'int' },
        { label: 'Max heart rate estimate', value: max == null ? `${formulaName}: ${estimate.toFixed(1)} bpm` : 'Manual override' },
        { label: 'Heart rate reserve', value: hrr, unit: 'bpm', fmt: 'int' },
        { label: 'Zone 2 (60–70%)', value: `${z(0.6)}–${z(0.7)} bpm` },
      ], table: { head: ['Zone', '% HRR', 'Heart rate (bpm)'], rows: names.map((n, i) => [n, `${50 + i * 10}–${60 + i * 10}%`, `${z(0.5 + i * 0.1)}–${z(0.6 + i * 0.1)}`]) } };
    },
    formula: 'Estimated max HR uses the selected age-based formula unless you enter a manual value. Target HR = resting + (max − resting) × intensity',
    note: 'Age-based maximum-heart-rate equations are population estimates, not individual measurements. Gulati’s equation was developed for women; stop exercise if you feel unwell.' },

  

  { id: 'vo2max-estimate', name: 'VO₂max estimator', type: 'calc', group: 'Exercise and training',
    desc: 'Estimate VO₂max from the Cooper 12-minute run, a 1.5-mile run time, or the heart-rate ratio method.',
    keywords: ['vo2max', 'vo2 max', 'aerobic capacity', 'cooper test', '12 minute run', 'cardio fitness'],
    inputs: [sel('m', 'Method', [['cooper', 'Cooper 12-minute run'], ['run15', '1.5-mile (2.414 km) run'], ['uth', 'Heart-rate ratio (Uth)']], 'cooper'),
      num('dist', 'Distance in 12 min', 2400, 'm', { min: 500, max: 6000 }),
      num('t', '1.5-mile time', 12, 'min', { min: 5, max: 40 }),
      { id: 'mx', label: 'Max heart rate', type: 'int', unit: 'bpm', value: 190, min: 100, max: 230 },
      { id: 'rest', label: 'Resting heart rate', type: 'int', unit: 'bpm', value: 60, min: 30, max: 120 }],
    compute({ m, dist, t, mx, rest }) {
      const v = m === 'cooper' ? (dist - 504.9) / 44.73 : m === 'run15' ? 483 / t + 3.5 : 15.3 * mx / rest;
      if (v <= 0) fail('Result is out of range; check your inputs');
      return [{ label: 'VO₂max', value: round(v, 1), unit: 'mL/kg/min' }, { label: 'METs at max', value: round(v / 3.5, 1) }];
    },
    formula: 'Cooper: (distance m − 504.9) ÷ 44.73\n1.5-mile run: 483 ÷ time (min) + 3.5\nUth: 15.3 × HRmax ÷ HRrest' },

  { id: 'one-rep-max', name: 'One-rep max calculator', type: 'calc', group: 'Exercise and training',
    desc: 'Estimate your 1RM from a weight lifted for several reps using the Epley, Brzycki, Lombardi and O\'Conner formulas.',
    keywords: ['1rm', 'one rep max', 'max lift', 'bench press max', 'squat max', 'deadlift max', 'epley', 'brzycki'],
    inputs: [num('w', 'Weight lifted', 80, 'kg', { gt: 0, max: 1000 }), { id: 'r', label: 'Reps', type: 'int', value: 5, min: 1, max: 20 }],
    compute({ w, r }) {
      const all = oneRm(w, r);
      const avg = all.reduce((a, x) => a + x[1], 0) / all.length;
      return { rows: [
        { label: '1RM (Epley)', value: round(all[0][1], 1), unit: 'kg' },
        { label: 'Average of formulas', value: round(avg, 1), unit: 'kg' },
      ], table: { head: ['Formula', '1RM (kg)'], rows: all.map(([n, x]) => [n, round(x, 1)]) }, note: 'Most accurate for sets of 10 reps or fewer.' };
    },
    formula: 'Epley: w(1 + r/30)  Brzycki: w × 36/(37 − r)  Lombardi: w × r^0.1  O\'Conner: w(1 + 0.025r)' },

  { id: 'rep-max-table', name: 'Rep max table', type: 'calc', group: 'Exercise and training',
    desc: 'Training weights for 1–15 reps and percentage-of-1RM loads from your one-rep max.',
    keywords: ['rep max', 'percentage of 1rm', 'training percentages', '5rm', '10rm', 'rm chart'],
    inputs: [num('orm', 'One-rep max', 100, 'kg', { gt: 0, max: 1000 })],
    compute({ orm }) {
      const rows = Array.from({ length: 15 }, (_, i) => {
        const r = i + 1;
        const ep = r === 1 ? orm : orm / (1 + r / 30);
        return [r, round(ep / orm * 100, 1), round(ep, 1), round(orm * (37 - r) / 36, 1)];
      });
      return { rows: [{ label: '5-rep max (Epley)', value: rows[4][2], unit: 'kg' }, { label: '10-rep max (Epley)', value: rows[9][2], unit: 'kg' }],
        table: { head: ['Reps', '% of 1RM (Epley)', 'Weight Epley (kg)', 'Weight Brzycki (kg)'], rows } };
    },
    formula: 'Epley: weight = 1RM ÷ (1 + reps/30); Brzycki: weight = 1RM × (37 − reps)/36' },

  { id: 'wilks-dots-score', name: 'Wilks and DOTS score', type: 'calc', group: 'Exercise and training',
    desc: 'Powerlifting Wilks and DOTS scores to compare strength across body weights.',
    keywords: ['wilks', 'dots', 'powerlifting score', 'relative strength', 'ipf', 'total'],
    inputs: [sexIn, num('bw', 'Body weight', 80, 'kg', { min: 30, max: 250 }), num('total', 'Total lifted (squat + bench + deadlift)', 500, 'kg', { gt: 0, max: 2000 })],
    compute({ sex, bw, total }) {
      const wb = sex === 'm' ? Math.min(Math.max(bw, 40), 201.9) : Math.min(Math.max(bw, 26.51), 154.53);
      const db = sex === 'm' ? Math.min(Math.max(bw, 40), 210) : Math.min(Math.max(bw, 40), 150);
      const wc = 500 / poly(WILKS[sex], wb);
      const dc = 500 / poly(DOTS[sex], db);
      return [
        { label: 'DOTS score', value: round(total * dc, 2) },
        { label: 'Wilks score', value: round(total * wc, 2) },
        { label: 'DOTS coefficient', value: round(dc, 5) },
        { label: 'Wilks coefficient', value: round(wc, 5) },
      ];
    },
    formula: 'Score = total × 500 ÷ polynomial(body weight). Wilks uses a 5th-degree, DOTS a 4th-degree polynomial with sex-specific coefficients' },

  { id: 'calories-burned', name: 'Calories burned calculator', type: 'calc', group: 'Exercise and training',
    desc: 'Calories burned for walking, running, cycling, yoga, cricket and more, using MET values.',
    keywords: ['calories burned', 'met', 'exercise calories', 'walking calories', 'running calories', 'kcal burned'],
    inputs: [sel('act', 'Activity', METS.map(([n], i) => [String(i), n]), '2'), wIn(), { id: 'min', label: 'Duration', type: 'int', unit: 'minutes', value: 30, min: 1, max: 1440 }],
    compute({ act, w, min }) {
      const met = METS[+act][1];
      const kcal = met * 3.5 * w / 200 * min;
      return [{ label: 'Calories burned', value: round(kcal), unit: 'kcal', fmt: 'int' }, { label: 'MET value', value: met }, { label: 'Per hour', value: round(kcal / min * 60), unit: 'kcal/h', fmt: 'int' }];
    },
    note: 'MET values from the 2011 Compendium of Physical Activities; individual burn varies with fitness and terrain.',
    formula: 'kcal = MET × 3.5 × weight (kg) ÷ 200 × minutes' },

  { id: 'pace-calculator', name: 'Pace, speed and finish time', type: 'calc', group: 'Exercise and training',
    desc: 'Convert between running pace, speed and finish time for any distance, with per-km splits.',
    keywords: ['pace calculator', 'running pace', 'min per km', 'finish time', 'speed', 'marathon pace', 'splits'],
    inputs: [sel('mode', 'Find', [['pace', 'Pace from distance and time'], ['time', 'Finish time from distance and pace'], ['dist', 'Distance from time and pace']], 'pace'),
      num('d', 'Distance', 10, 'km', { gt: 0, max: 1000 }),
      { id: 't', label: 'Time (h:mm:ss)', type: 'text', value: '0:55:00' },
      { id: 'p', label: 'Pace per km (m:ss)', type: 'text', value: '5:30' }],
    compute({ mode, d, t, p }) {
      let dist = d; let sec; let pace;
      if (mode === 'pace') { sec = parseDur(t, 'Time'); pace = sec / dist; }
      else if (mode === 'time') { pace = parseDur(p, 'Pace'); sec = pace * dist; }
      else { sec = parseDur(t, 'Time'); pace = parseDur(p, 'Pace'); dist = sec / pace; }
      const kmh = dist / (sec / 3600);
      const rows = [
        mode === 'pace' ? { label: 'Pace', value: `${fmtDur(pace)} /km` } : mode === 'time' ? { label: 'Finish time', value: fmtDur(sec) } : { label: 'Distance', value: round(dist, 3), unit: 'km' },
        { label: 'Pace per km', value: fmtDur(pace) },
        { label: 'Pace per mile', value: fmtDur(pace * 1.609344) },
        { label: 'Speed', value: round(kmh, 2), unit: 'km/h' },
        { label: 'Speed', value: round(kmh / 1.609344, 2), unit: 'mph' },
        { label: 'Time', value: fmtDur(sec) },
      ];
      const splits = dist <= 100 ? Array.from({ length: Math.ceil(dist) }, (_, i) => [Math.min(i + 1, round(dist, 3)), fmtDur(pace * Math.min(i + 1, dist))]) : [];
      return { rows, table: splits.length ? { head: ['km', 'Elapsed'], rows: splits } : undefined };
    },
    formula: 'pace = time ÷ distance; speed = distance ÷ time; 1 mile = 1.609344 km' },

  { id: 'race-time-predictor', name: 'Race time predictor (Riegel)', type: 'calc', group: 'Exercise and training',
    desc: 'Predict 5K, 10K, half marathon and marathon times from a recent race with Riegel\'s formula.',
    keywords: ['race predictor', 'riegel', 'marathon time', 'half marathon', '10k time', '5k time', 'predict finish'],
    inputs: [num('d1', 'Recent race distance', 10, 'km', { gt: 0, max: 400 }), { id: 't1', label: 'Recent race time (h:mm:ss)', type: 'text', value: '0:50:00' },
      num('d2', 'Target distance', 21.0975, 'km', { gt: 0, max: 400 })],
    compute({ d1, t1, d2 }) {
      const s1 = parseDur(t1, 'Race time');
      const pred = (d) => s1 * (d / d1) ** 1.06;
      return { rows: [{ label: 'Predicted time', value: fmtDur(pred(d2)) }, { label: 'Predicted pace', value: `${fmtDur(pred(d2) / d2)} /km` }],
        table: { head: ['Race', 'Predicted time', 'Pace /km'], rows: STD_RACES.map(([n, d]) => [n, fmtDur(pred(d)), fmtDur(pred(d) / d)]) },
        note: 'Riegel works best for races between about 1.5 km and the marathon, with similar training.' };
    },
    formula: 'T₂ = T₁ × (D₂ ÷ D₁)^1.06 (Riegel, 1977)' },

  { id: 'steps-to-km', name: 'Steps to km converter', type: 'calc', group: 'Exercise and training',
    desc: 'Convert steps to kilometres (or km to steps) using a stride length estimated from your height.',
    keywords: ['steps to km', 'km to steps', 'step counter', 'pedometer', '10000 steps', 'kadam', 'stride length'],
    inputs: [sel('dir', 'Convert', [['s2k', 'Steps → km'], ['k2s', 'km → steps']], 's2k'), num('v', 'Value', 10000, null, { gt: 0, max: 1e7 }),
      sexIn, hIn(), num('stride', 'Stride length (blank = from height)', '', 'cm', { optional: true, min: 20, max: 200 })],
    compute({ dir, v, sex, h, stride }) {
      const sl = (stride ?? h * (sex === 'm' ? 0.415 : 0.413)) / 100;
      return [
        dir === 's2k' ? { label: 'Distance', value: round(v * sl / 1000, 2), unit: 'km' } : { label: 'Steps', value: Math.round(v * 1000 / sl), fmt: 'int' },
        { label: 'Stride length', value: round(sl * 100, 1), unit: 'cm' },
        { label: 'Steps per km', value: Math.round(1000 / sl), fmt: 'int' },
      ];
    },
    formula: 'Stride ≈ height × 0.415 (men) or 0.413 (women). km = steps × stride ÷ 1000' },

  { id: 'swim-pace', name: 'Swim pace calculator', type: 'calc', group: 'Exercise and training',
    desc: 'Swim pace per 100 m and per 100 yards, speed, and projected 1500 m time from distance and time.',
    keywords: ['swim pace', 'swimming pace', 'per 100m', 'swim speed', 'triathlon'],
    inputs: [num('d', 'Distance', 400, 'm', { gt: 0, max: 100000 }), { id: 't', label: 'Time (h:mm:ss or mm:ss)', type: 'text', value: '8:00' }],
    compute({ d, t }) {
      const s = parseDur(t, 'Time');
      const p = s / d * 100;
      return [
        { label: 'Pace per 100 m', value: fmtDur(p) },
        { label: 'Pace per 100 yd', value: fmtDur(p * 0.9144) },
        { label: 'Speed', value: round(d / s, 2), unit: 'm/s' },
        { label: 'Speed', value: round(d / s * 3.6, 2), unit: 'km/h' },
        { label: '1500 m at this pace', value: fmtDur(p * 15) },
      ];
    },
    formula: 'pace/100 m = time × 100 ÷ distance; 100 yd = 91.44 m' },

  { id: 'cycling-power-speed', name: 'Cycling power and speed', type: 'calc', group: 'Exercise and training',
    desc: 'Power needed for a cycling speed, or speed from power, including drag, rolling resistance and gradient.',
    keywords: ['cycling power', 'watts', 'bike speed', 'w/kg', 'cda', 'climbing power', 'ftp'],
    inputs: [sel('mode', 'Find', [['p', 'Power from speed'], ['v', 'Speed from power']], 'p'),
      num('speed', 'Speed', 30, 'km/h', { gt: 0, max: 120 }), num('pow', 'Power', 200, 'W', { gt: 0, max: 3000 }),
      num('mass', 'Rider + bike mass', 80, 'kg', { min: 20, max: 300 }), num('grade', 'Gradient', 0, '%', { min: -30, max: 30 }),
      num('cda', 'CdA (drag area)', 0.32, 'm²', { gt: 0, max: 2 }), num('crr', 'Rolling resistance Crr', 0.005, null, { min: 0, max: 0.05 }),
      num('rho', 'Air density', 1.225, 'kg/m³', { gt: 0, max: 2 }), num('eff', 'Drivetrain efficiency', 97, '%', { gt: 50, max: 100 })],
    compute(v) {
      if (v.mode === 'p') {
        const ms = v.speed / 3.6;
        const p = cyclingPower(ms, v);
        return [{ label: 'Power', value: round(p), unit: 'W', fmt: 'int' }, { label: 'Power-to-weight', value: round(p / v.mass, 2), unit: 'W/kg' },
          { label: 'Aerodynamic share', value: round(0.5 * v.rho * v.cda * ms ** 3 / (v.eff / 100) / p * 100, 1), fmt: 'pct' }];
      }
      let lo = 0; let hi = 100;
      if (cyclingPower(hi, v) < v.pow) fail('Power is too high for a realistic speed');
      for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (cyclingPower(m, v) < v.pow) lo = m; else hi = m; }
      return [{ label: 'Speed', value: round(hi * 3.6, 1), unit: 'km/h' }, { label: 'Power-to-weight', value: round(v.pow / v.mass, 2), unit: 'W/kg' }];
    },
    note: 'Still air, steady speed. Typical CdA: 0.4 upright, 0.32 hoods, 0.25 drops/aero.',
    formula: 'P = (Crr·m·g·cos θ + m·g·sin θ + ½·ρ·CdA·v²) × v ÷ efficiency' },

  { id: 'barbell-plate-loader', name: 'Barbell plate loader', type: 'calc', group: 'Exercise and training',
    desc: 'Which plates to load on each side of the bar to reach a target weight in kg or lb.',
    keywords: ['plate calculator', 'barbell', 'plates per side', 'gym plates', 'olympic bar', 'weight plates'],
    inputs: [num('target', 'Target weight', 100, null, { gt: 0, max: 1000 }), sel('u', 'Unit', [['kg', 'kg'], ['lb', 'lb']], 'kg'), num('bar', 'Bar weight', 20, null, { min: 0, max: 100 })],
    compute({ target, u, bar }) {
      if (target < bar) fail('Target must be at least the bar weight');
      let side = (target - bar) / 2;
      const rows = [];
      for (const p of PLATES[u]) {
        const n = Math.floor(side / p + 1e-9);
        if (n) { rows.push([`${p} ${u}`, n]); side -= n * p; }
      }
      const loaded = target - side * 2;
      return { rows: [
        { label: 'Per side', value: rows.length ? rows.map(([p, n]) => `${n} × ${p}`).join(' + ') : 'Empty bar' },
        { label: 'Loaded weight', value: round(loaded, 2), unit: u },
        side > 1e-9 ? { label: 'Not loadable', value: round(side * 2, 2), unit: u } : null,
      ], table: rows.length ? { head: ['Plate', 'Per side'], rows } : undefined };
    },
    formula: 'Per side = (target − bar) ÷ 2, filled greedily from the largest plate' },
];

// ---------- Pregnancy and children ----------
const cycleIn = { id: 'cycle', label: 'Cycle length', type: 'int', unit: 'days', value: 28, min: 20, max: 45 };
const lmpIn = dateIn('lmp', 'First day of last period (LMP)', '2026-03-01');
const trimester = (days) => (days < 98 ? 'First' : days < 196 ? 'Second' : 'Third');

// IOM 2009: [total low, total high, weekly low, weekly high] (kg) after the first trimester; twins totals.
const IOM_GAIN = [[18.5, 'Underweight', [12.5, 18, 0.44, 0.58], null], [25, 'Normal weight', [11.5, 16, 0.35, 0.5], [17, 25]],
  [30, 'Overweight', [7, 11.5, 0.23, 0.33], [14, 23]], [Infinity, 'Obese', [5, 9, 0.17, 0.27], [11, 19]]];

const pregnancy = [
  { id: 'pregnancy-due-date', name: 'Pregnancy due date calculator', type: 'calc', group: 'Reproductive and child health',
    desc: 'Estimated due date (EDD), conception date and trimester dates from the last menstrual period.',
    keywords: ['due date', 'edd', 'pregnancy calculator', 'naegele', 'delivery date', 'lmp', 'garbhavastha', 'prasav tithi'],
    inputs: [lmpIn, cycleIn],
    compute({ lmp, cycle }) {
      const l = addDays(parseDate(lmp, 'LMP'), cycle - 28);
      const edd = addDays(l, 280);
      return { rows: [
        { label: 'Estimated due date', value: longDate(edd) },
        { label: 'Estimated conception', value: longDate(addDays(l, 14)) },
        { label: 'Second trimester starts', value: longDate(addDays(l, 98)) },
        { label: 'Third trimester starts', value: longDate(addDays(l, 196)) },
      ], table: { head: ['Milestone', 'Week', 'Date'], rows: [
        ['Heartbeat usually visible on scan', '6–7', iso(addDays(l, 42))], ['NT scan window', '11–13+6', iso(addDays(l, 77))],
        ['Anomaly scan', '18–22', iso(addDays(l, 126))], ['Glucose tolerance test', '24–28', iso(addDays(l, 168))],
        ['Full term', '37', iso(addDays(l, 259))], ['Due date', '40', iso(edd)], ['42 weeks', '42', iso(addDays(l, 294))]] },
      note: 'Only about 4% of babies arrive on the due date; an early ultrasound dating is more accurate. ' + MED };
    },
    formula: "Naegele's rule: EDD = LMP + 280 days, adjusted by (cycle length − 28) days" },

  { id: 'pregnancy-week', name: 'Pregnancy week calculator', type: 'calc', group: 'Reproductive and child health',
    desc: 'How many weeks and days pregnant you are on a given date, your trimester and days to the due date.',
    keywords: ['pregnancy week', 'weeks pregnant', 'gestational age', 'trimester', 'how far along', 'mahina'],
    inputs: [{ ...lmpIn, value: isoDate(addDays(parseDate(today()), -140)) }, dateIn('on', 'On date', 'today'), cycleIn],
    compute({ lmp, on, cycle }) {
      const l = addDays(parseDate(lmp, 'LMP'), cycle - 28);
      const ga = dayDiff(l, parseDate(on, 'On date'));
      if (ga < 0) fail('The date must be after the start of the pregnancy');
      if (ga > 44 * 7) fail('More than 44 weeks after LMP; please check the dates');
      return [
        { label: 'Gestational age', value: wd(ga) },
        { label: 'Trimester', value: trimester(ga) },
        { label: 'Month of pregnancy', value: Math.min(10, Math.floor(ga / 30.4375) + 1), fmt: 'int' },
        { label: 'Due date', value: longDate(addDays(l, 280)) },
        { label: 'Days to due date', value: 280 - ga, fmt: 'int' },
        { label: 'Progress', value: round(ga / 280 * 100, 1), fmt: 'pct' },
      ];
    },
    note: MED, formula: 'Gestational age = date − LMP (adjusted for cycle length). Trimesters: 0–13+6, 14–27+6, 28+ weeks' },

  { id: 'conception-date', name: 'Conception date calculator', type: 'calc', group: 'Reproductive and child health',
    desc: 'Estimate the conception date and likely intercourse window from a known due date.',
    keywords: ['conception date', 'when did i conceive', 'date of conception', 'fertilisation date', 'due date reverse'],
    inputs: [dateIn('edd', 'Due date', '2026-12-06')],
    compute({ edd }) {
      const e = parseDate(edd, 'Due date');
      const c = addDays(e, -266);
      return [
        { label: 'Estimated conception', value: longDate(c) },
        { label: 'Likely intercourse window', value: `${iso(addDays(c, -5))} to ${iso(addDays(c, 1))}` },
        { label: 'Implied LMP', value: longDate(addDays(e, -280)) },
      ];
    },
    note: 'Assumes a 28-day cycle with ovulation on day 14. ' + MED, formula: 'Conception ≈ due date − 266 days; sperm survive up to 5 days' },

  { id: 'ovulation-calculator', name: 'Ovulation and fertile window calculator', type: 'calc', group: 'Reproductive and child health',
    desc: 'Predicted ovulation day and fertile window for your next cycles from your last period and cycle length.',
    keywords: ['ovulation', 'fertile window', 'fertile days', 'ovulation calculator', 'trying to conceive', 'ttc'],
    inputs: [dateIn('lmp', 'First day of last period', '2026-03-01'), cycleIn, { id: 'n', label: 'Cycles to show', type: 'int', value: 3, min: 1, max: 12 }],
    compute({ lmp, cycle, n }) {
      const l = parseDate(lmp, 'Last period');
      const rows = Array.from({ length: n }, (_, i) => {
        const s = addDays(l, i * cycle); const ov = addDays(s, cycle - 14);
        return [iso(s), `${iso(addDays(ov, -5))} – ${iso(addDays(ov, 1))}`, iso(ov), iso(addDays(s, cycle))];
      });
      const ov = addDays(l, cycle - 14);
      return { rows: [
        { label: 'Next ovulation (estimated)', value: longDate(ov) },
        { label: 'Fertile window', value: `${iso(addDays(ov, -5))} to ${iso(addDays(ov, 1))}` },
        { label: 'Next period', value: longDate(addDays(l, cycle)) },
      ], table: { head: ['Period starts', 'Fertile window', 'Ovulation', 'Next period'], rows }, note: 'Calendar estimates only; not a contraception method. ' + MED };
    },
    formula: 'Ovulation ≈ next period − 14 days; fertile window = ovulation − 5 to ovulation + 1' },

  { id: 'period-predictor', name: 'Period cycle predictor', type: 'calc', group: 'Reproductive and child health',
    desc: 'Predict your next period dates for the coming months from your cycle and period length.',
    keywords: ['period tracker', 'next period', 'menstrual cycle', 'period calculator', 'mc date', 'masik dharm'],
    inputs: [dateIn('lmp', 'First day of last period', '2026-03-01'), cycleIn, { id: 'len', label: 'Period length', type: 'int', unit: 'days', value: 5, min: 1, max: 10 },
      { id: 'n', label: 'Cycles to show', type: 'int', value: 6, min: 1, max: 24 }],
    compute({ lmp, cycle, len, n }) {
      const l = parseDate(lmp, 'Last period');
      const rows = Array.from({ length: n }, (_, i) => { const s = addDays(l, (i + 1) * cycle); return [i + 1, iso(s), iso(addDays(s, len - 1)), iso(addDays(s, -14))]; });
      return { rows: [{ label: 'Next period', value: longDate(addDays(l, cycle)) }, { label: 'Expected to end', value: longDate(addDays(l, cycle + len - 1)) }],
        table: { head: ['#', 'Starts', 'Ends', 'Ovulation (est.)'], rows } };
    },
    note: 'Assumes a regular cycle.', formula: 'Next start = last start + n × cycle length' },

  { id: 'ivf-due-date', name: 'IVF due date calculator', type: 'calc', group: 'Reproductive and child health',
    desc: 'Due date for IVF pregnancies from the embryo transfer date (day 3, 5 or 6) or egg retrieval date.',
    keywords: ['ivf due date', 'embryo transfer', 'blastocyst', 'day 5 transfer', 'fet', 'ivf pregnancy'],
    inputs: [dateIn('d', 'Transfer / retrieval date', '2026-03-10'),
      sel('type', 'Date type', [['5', 'Day-5 blastocyst transfer'], ['3', 'Day-3 embryo transfer'], ['6', 'Day-6 blastocyst transfer'], ['0', 'Egg retrieval / insemination']], '5')],
    compute({ d, type }) {
      const edd = addDays(parseDate(d, 'Date'), 266 - +type);
      return [{ label: 'Estimated due date', value: longDate(edd) }, { label: 'Equivalent LMP', value: longDate(addDays(edd, -280)) },
        { label: 'Conception equivalent', value: longDate(addDays(edd, -266)) }];
    },
    note: MED, formula: 'EDD = transfer date + 266 − embryo age (days); retrieval date + 266' },

  { id: 'pregnancy-weight-gain', name: 'Pregnancy weight gain calculator', type: 'calc', group: 'Reproductive and child health',
    desc: 'Recommended total and week-by-week pregnancy weight gain from pre-pregnancy BMI (IOM 2009).',
    keywords: ['pregnancy weight gain', 'how much weight in pregnancy', 'iom', 'twins weight gain', 'garbhavastha wajan'],
    inputs: [num('w', 'Pre-pregnancy weight', 58, 'kg', { min: 30, max: 250 }), { ...hIn(158), min: 120, max: 220 },
      { id: 'wk', label: 'Current week', type: 'int', value: 20, min: 0, max: 42 }, { id: 'twins', label: 'Twins', type: 'checkbox', value: false }],
    compute({ w, h, wk, twins }) {
      const bmi = w / (h / 100) ** 2;
      const [, cat, [tl, th, rl, rh], tw] = IOM_GAIN.find(([lim]) => bmi < lim);
      const so = wk <= 13 ? [0.5 * wk / 13, 2 * wk / 13] : [0.5 + rl * (wk - 13), 2 + rh * (wk - 13)];
      const total = twins ? (tw ? `${tw[0]}–${tw[1]} kg` : 'No IOM guideline (insufficient data)') : `${tl}–${th} kg`;
      return { rows: [
        { label: 'Recommended total gain', value: total },
        { label: 'Pre-pregnancy BMI', value: round(bmi, 1) },
        { label: 'BMI category', value: cat },
        twins ? null : { label: `Expected gain by week ${wk}`, value: `${round(Math.min(so[0], tl), 1)}–${round(Math.min(so[1], th), 1)} kg` },
        twins ? null : { label: 'Weekly rate (2nd/3rd trimester)', value: `${rl}–${rh} kg/week` },
      ], note: MED };
    },
    formula: 'IOM 2009 totals: underweight 12.5–18, normal 11.5–16, overweight 7–11.5, obese 5–9 kg; first trimester 0.5–2 kg' },

  

  { id: 'child-height-prediction', name: 'Child height predictor', type: 'calc', group: 'Reproductive and child health',
    desc: 'Predict adult height from parents\' heights with the mid-parental (Tanner) method.',
    keywords: ['height predictor', 'adult height', 'mid parental height', 'how tall will my child be', 'target height', 'lambai'],
    inputs: [sexIn, cmIn('father', 'Father\'s height', 175), cmIn('mother', 'Mother\'s height', 160)],
    compute({ sex, father, mother }) {
      const t = (father + mother + (sex === 'm' ? 13 : -13)) / 2;
      return [
        { label: 'Predicted adult height', value: round(t, 1), unit: 'cm' },
        { label: 'Likely range (±8.5 cm)', value: `${round(t - 8.5, 1)}–${round(t + 8.5, 1)} cm` },
        { label: 'In feet/inches', value: `${Math.floor(t / 30.48)} ft ${round((t / 2.54) % 12, 1)} in` },
      ];
    },
    note: 'Nutrition, health and timing of puberty also matter. ' + MED,
    formula: 'Boys: (father + mother + 13) ÷ 2; girls: (father + mother − 13) ÷ 2 (cm), ±8.5 cm' },

  { id: 'sleep-needs-by-age', name: 'Sleep needs by age', type: 'table', group: 'Sleep and wellbeing',
    desc: 'Recommended hours of sleep per day for newborns, children, teens and adults (National Sleep Foundation).',
    keywords: ['sleep needs', 'hours of sleep', 'how much sleep', 'baby sleep', 'child sleep', 'neend'],
    head: ['Age group', 'Age', 'Recommended (h/day)', 'May be appropriate (h/day)'],
    rows: [['Newborn', '0–3 months', '14–17', '11–19'], ['Infant', '4–11 months', '12–15', '10–18'], ['Toddler', '1–2 years', '11–14', '9–16'],
      ['Preschool', '3–5 years', '10–13', '8–14'], ['School age', '6–13 years', '9–11', '7–12'], ['Teen', '14–17 years', '8–10', '7–11'],
      ['Young adult', '18–25 years', '7–9', '6–11'], ['Adult', '26–64 years', '7–9', '6–10'], ['Older adult', '65+ years', '7–8', '5–9']],
    note: 'National Sleep Foundation recommendations (Hirshkowitz et al., 2015).' },
];

// ---------- Alcohol and tobacco ----------
const substances = [
  { id: 'bac-estimate', name: 'Blood alcohol (BAC) estimator', type: 'calc', group: 'Alcohol and tobacco',
    desc: 'Estimate blood alcohol concentration with the Widmark formula and time until it falls to zero.',
    keywords: ['bac', 'blood alcohol', 'drink and drive', 'widmark', 'alcohol level', 'sharab', 'breathalyser'],
    inputs: [sexIn, wIn(), { id: 'n', label: 'Number of drinks', type: 'number', value: 2, min: 0, max: 50 }, num('ml', 'Volume per drink', 330, 'mL', { gt: 0, max: 2000 }),
      num('abv', 'Alcohol strength (ABV)', 5, '%', { gt: 0, max: 96 }), num('hrs', 'Hours since first drink', 1, 'h', { min: 0, max: 48 }),
      num('limit', 'Legal driving limit', 30, 'mg/100 mL', { min: 0, max: 400, help: 'Default is the Indian limit; limits differ by country and change, so check the current rule.' })],
    compute({ sex, w, n, ml, abv, hrs, limit }) {
      const g = n * ml * abv / 100 * 0.789;
      const peak = g / (w * 1000 * (sex === 'm' ? 0.68 : 0.55)) * 100;
      const bac = Math.max(0, peak - 0.015 * hrs);
      return [{ label: 'Estimated BAC', value: round(bac * 1000, 1), unit: 'mg/100 mL' }, { label: 'BAC %', value: round(bac, 3), fmt: 'pct' },
        { label: 'Alcohol consumed', value: round(g, 1), unit: 'g' }, { label: 'Hours until ~zero', value: round(bac / 0.015, 1), unit: 'h' },
        { label: 'Against the driving limit', value: bac * 1000 > limit ? `Over the ${limit} mg/100 mL limit` : `Below the ${limit} mg/100 mL limit (still unsafe to drive)` }];
    },
    note: 'A rough estimate; food, health and metabolism change real BAC. Never drink and drive. Check the current legal limit where you drive. ' + MED,
    formula: 'Widmark: BAC % = alcohol (g) ÷ (body weight g × r) × 100 − 0.015 × hours; r = 0.68 men, 0.55 women; ethanol density 0.789 g/mL' },

  { id: 'pack-years', name: 'Pack-years calculator', type: 'calc', group: 'Alcohol and tobacco',
    desc: 'Smoking exposure in pack-years from cigarettes per day and years smoked.',
    keywords: ['pack years', 'smoking history', 'cigarettes', 'lung cancer screening', 'beedi'],
    inputs: [num('cpd', 'Cigarettes per day', 10, null, { gt: 0, max: 200 }), num('yrs', 'Years smoked', 15, 'years', { gt: 0, max: 100 }),
      num('threshold', 'Screening threshold', 20, 'pack-years', { gt: 0, max: 200, help: 'A guideline value that changes over time; check the current lung cancer screening rule.' })],
    compute({ cpd, yrs, threshold }) {
      const py = cpd / 20 * yrs;
      return [{ label: 'Pack-years', value: round(py, 1) }, { label: 'Total cigarettes', value: Math.round(cpd * 365.25 * yrs), fmt: 'int' },
        { label: 'Against the screening threshold', value: py >= threshold ? `Meets ${threshold} pack-years` : `Below ${threshold} pack-years` }];
    },
    note: 'Screening eligibility also depends on age and years since quitting, and the rules are revised over time; check the current guideline. ' + MED,
    formula: 'Pack-years = (cigarettes per day ÷ 20) × years' },

  { id: 'alcohol-units', name: 'Alcohol units calculator', type: 'calc', group: 'Alcohol and tobacco',
    desc: 'Alcohol units, grams of alcohol and standard drinks for beer, wine or spirits.',
    keywords: ['alcohol units', 'standard drink', 'units of alcohol', 'peg', 'beer', 'whisky', 'wine'],
    inputs: [num('ml', 'Volume per drink', 60, 'mL', { gt: 0, max: 5000, help: '1 large peg = 60 mL' }), num('abv', 'ABV', 42.8, '%', { gt: 0, max: 96 }), num('n', 'Number of drinks', 1, null, { gt: 0, max: 100 })],
    compute({ ml, abv, n }) {
      const pure = ml * abv / 100 * n; const g = pure * 0.789;
      return [{ label: 'UK units', value: round(pure / 10, 2) }, { label: 'Pure alcohol', value: round(g, 1), unit: 'g' },
        { label: 'WHO standard drinks (10 g)', value: round(g / 10, 2) }, { label: 'US standard drinks (14 g)', value: round(g / 14, 2) }];
    },
    formula: '1 UK unit = 10 mL pure alcohol; grams = mL × ABV × 0.789' },
];

// ---------- Wellbeing ----------
const wellbeing = [
  { id: 'sleep-calculator', name: 'Sleep cycle calculator', type: 'calc', group: 'Sleep and wellbeing',
    desc: 'Estimate bedtimes or wake times using a typical 90-minute sleep cycle, with an adjustable cycle length.',
    keywords: ['sleep calculator', 'bedtime', 'wake up time', 'sleep cycle', '90 minutes', 'neend' , 'Sleep cycle calculator', 'when to sleep', 'when to wake up', 'bedtime calculator', 'rem cycle', '90 minute cycle'],
    inputs: [sel('mode', 'I want to', [['wake', 'Wake up at…'], ['bed', 'Go to bed at…']], 'wake'), timeIn('t', 'Time', '06:30'),
      { id: 'fall', label: 'Time to fall asleep', type: 'int', unit: 'min', value: 15, min: 0, max: 120 },
      num('cycle', 'Cycle length', 90, 'min', { min: 70, max: 120, help: 'Sleep cycles vary; 90 minutes is a common estimate.' })],
    compute({ mode, t, fall, cycle }) {
      const m = toMin(t);
      const rows = [6, 5, 4, 3].map((c) => [c, `${round(c * cycle / 60, 1).toFixed(1)} h`, hhmm(mode === 'wake' ? m - c * cycle - fall : m + fall + c * cycle)]);
      return { rows: [{ label: mode === 'wake' ? 'Go to bed at' : 'Wake up at', value: `${rows[0][2]} or ${rows[1][2]}` }],
        table: { head: ['Cycles', 'Sleep', mode === 'wake' ? 'Bedtime' : 'Wake time'], rows } };
    },
    note: 'Cycles average ~90 minutes but vary between 70 and 120 minutes. This is an estimate, not a medical recommendation.',
    formula: 'Bedtime = wake time − cycles × cycle length − time to fall asleep' },

  { id: 'caffeine-half-life', name: 'Caffeine half-life calculator', type: 'calc', group: 'Sleep and wellbeing',
    desc: 'How much caffeine is still in your body at bedtime, with an hourly decay table.',
    keywords: ['caffeine', 'half life', 'coffee', 'tea', 'chai', 'sleep', 'caffeine in body'],
    inputs: [num('mg', 'Caffeine dose', 95, 'mg', { gt: 0, max: 2000, help: 'Coffee ~95 mg, tea ~47 mg, espresso ~63 mg' }), timeIn('at', 'Time taken', '16:00'),
      timeIn('bed', 'Bedtime', '23:00'), num('hl', 'Half-life', 5, 'h', { min: 1, max: 15 })],
    compute({ mg, at, bed, hl }) {
      let dt = (toMin(bed) - toMin(at)) / 60;
      if (dt < 0) dt += 24;
      const left = (t) => mg * 0.5 ** (t / hl);
      return { rows: [{ label: 'Caffeine at bedtime', value: round(left(dt), 1), unit: 'mg' }, { label: 'Hours until bedtime', value: round(dt, 2), unit: 'h' },
        { label: 'Below 25 mg after', value: mg > 25 ? round(hl * Math.log2(mg / 25), 1) : 0, unit: 'h' }],
      table: { head: ['Clock time', 'Hours after', 'Remaining (mg)'], rows: Array.from({ length: 13 }, (_, i) => [hhmm(toMin(at) + i * 120), i * 2, round(left(i * 2), 1)]) } };
    },
    note: 'Half-life averages ~5 h in healthy adults (range ~2–10 h); FDA suggests up to 400 mg/day for most adults.', formula: 'Remaining = dose × 0.5^(hours ÷ half-life)' },

  { id: 'eye-break-timer', name: '20-20-20 eye break timer', type: 'custom', group: 'Sleep and wellbeing',
    desc: 'Every 20 minutes, look at something 20 feet away for 20 seconds: a timer for screen eye strain.',
    keywords: ['20-20-20', 'eye strain', 'screen break', 'eye timer', 'computer vision syndrome', 'aankh'],
    render(root, { h }) {
      const big = h('div', { class: 'big' }, '20:00');
      const label = h('div', { class: 'muted' }, 'Press start, then keep working.');
      let t0 = null; let id = null; let last = 'work';
      const tick = () => {
        const st = eyeBreakPhase((Date.now() - t0) / 1000);
        big.textContent = clock(st.left * 1000).replace(/^0:/, '');
        label.textContent = st.phase === 'work' ? `Round ${st.round}: keep working` : 'Look at something 20 feet (6 m) away';
        if (st.phase !== last && typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(200);
        last = st.phase;
      };
      const btn = h('button', { class: 'btn primary', onclick: () => {
        if (id) { clearInterval(id); id = null; btn.textContent = 'Start'; label.textContent = 'Paused.'; return; }
        t0 = Date.now(); id = setInterval(tick, 250); btn.textContent = 'Stop'; tick();
      } }, 'Start');
      root.append(h('div', { class: 'card' }, big, label, h('div', { class: 'toolbar' }, btn)));
      return () => clearInterval(id);
    } },

  { id: 'breathing-exercise', name: 'Box and 4-7-8 breathing', type: 'custom', group: 'Sleep and wellbeing', keepAwake: true,
    desc: 'Guided box breathing (4-4-4-4), 4-7-8 relaxing breath and coherent breathing with a visual pacer.',
    keywords: ['breathing', 'box breathing', '4-7-8', 'pranayama', 'relax', 'anxiety', 'meditation', 'saans'],
    render(root, { h }) {
      const pat = h('select', {}, h('option', { value: 'box' }, 'Box (4-4-4-4)'), h('option', { value: '478' }, '4-7-8'), h('option', { value: 'coherent' }, 'Coherent (5.5-5.5)'));
      const big = h('div', { class: 'big' }, 'Ready');
      const sub = h('div', { class: 'muted' });
      const bar = h('progress', { max: '1', value: '0', 'aria-label': 'Breathing phase progress', style: 'width:100%' });
      let t0 = null; let id = null;
      const tick = () => {
        const st = breathPhase(BREATH_PATTERNS[pat.value], (Date.now() - t0) / 1000);
        big.textContent = st.label;
        bar.value = st.progress;
        sub.textContent = `${Math.ceil(st.left)} s · cycle ${st.round}`;
      };
      const btn = h('button', { class: 'btn primary', onclick: () => {
        if (id) { clearInterval(id); id = null; btn.textContent = 'Start'; big.textContent = 'Paused'; return; }
        t0 = Date.now(); id = setInterval(tick, 100); btn.textContent = 'Stop'; tick();
      } }, 'Start');
      pat.onchange = () => { t0 = Date.now(); };
      root.append(h('label', { class: 'field' }, h('span', {}, 'Pattern'), pat), h('div', { class: 'card' }, big, bar, sub, h('div', { class: 'toolbar' }, btn)));
      return () => clearInterval(id);
    } },
];

export default [...body, ...nutrition, ...training, ...pregnancy, ...substances, ...wellbeing];
