// Lab unit conversions between conventional and SI units. Pure data and helpers: no DOM access.

/**
 * `factor` is SI units per conventional unit (10 ÷ molar mass in g/mol for mg/dL → mmol/L).
 * `also` is [unit, factor from the conventional unit] for one more equivalent: mEq/L for electrolytes, BUN against urea.
 */
const lab = (id, name, conv, si, factor, extra = {}) => ({ id, name, conv, si, factor, ...extra });

export const TESTS = [
  lab('creatinine', 'Creatinine', 'mg/dL', 'µmol/L', 88.4),
  lab('urea', 'Urea', 'mg/dL', 'mmol/L', 0.1665, { also: ['mg/dL as urea nitrogen (BUN)', 0.4664] }),
  lab('bun', 'Urea nitrogen (BUN)', 'mg/dL', 'mmol/L', 0.357, { also: ['mg/dL as urea', 2.144], hint: 'SI value is mmol/L of urea' }),
  lab('bilirubin', 'Bilirubin (total or direct)', 'mg/dL', 'µmol/L', 17.1),
  lab('haemoglobin', 'Haemoglobin', 'g/dL', 'g/L', 10),
  lab('haemoglobin-mmol', 'Haemoglobin (as monomer)', 'g/dL', 'mmol/L', 0.6206, { hint: 'Per haemoglobin monomer (16,114 g/mol); per tetramer the figure is a quarter' }),
  lab('calcium', 'Calcium (total or ionised)', 'mg/dL', 'mmol/L', 0.2495, { also: ['mEq/L', 0.499] }),
  lab('magnesium', 'Magnesium', 'mg/dL', 'mmol/L', 0.4114, { also: ['mEq/L', 0.8229] }),
  lab('phosphate', 'Phosphate (as phosphorus)', 'mg/dL', 'mmol/L', 0.3229),
  lab('uric-acid', 'Uric acid', 'mg/dL', 'µmol/L', 59.48),
  lab('albumin', 'Albumin', 'g/dL', 'g/L', 10),
  lab('protein', 'Total protein', 'g/dL', 'g/L', 10),
  lab('glucose', 'Glucose', 'mg/dL', 'mmol/L', 0.0555),
  lab('cholesterol', 'Cholesterol (total, LDL or HDL)', 'mg/dL', 'mmol/L', 0.02586),
  lab('triglycerides', 'Triglycerides', 'mg/dL', 'mmol/L', 0.01129),
  lab('iron', 'Iron', 'µg/dL', 'µmol/L', 0.1791),
  lab('ferritin', 'Ferritin', 'ng/mL', 'pmol/L', 2.247, { also: ['µg/L', 1] }),
  lab('vitamin-d', 'Vitamin D (25-hydroxy)', 'ng/mL', 'nmol/L', 2.496),
  lab('vitamin-b12', 'Vitamin B12', 'pg/mL', 'pmol/L', 0.738),
  lab('folate', 'Folate', 'ng/mL', 'nmol/L', 2.266),
  lab('lactate', 'Lactate', 'mg/dL', 'mmol/L', 0.111),
  lab('ammonia', 'Ammonia', 'µg/dL', 'µmol/L', 0.5872),
  lab('cortisol', 'Cortisol', 'µg/dL', 'nmol/L', 27.59),
  lab('free-t4', 'Free thyroxine (free T4)', 'ng/dL', 'pmol/L', 12.87),
  lab('total-t3', 'Total triiodothyronine (T3)', 'ng/dL', 'nmol/L', 0.01536),
  lab('testosterone', 'Testosterone', 'ng/dL', 'nmol/L', 0.03467),
  lab('insulin', 'Insulin', 'µIU/mL', 'pmol/L', 6.945, { hint: 'Some assays use 6.0 pmol/L per µIU/mL: check the kit insert' }),
  lab('blood-gas-pressure', 'PaCO₂ or PaO₂', 'mmHg', 'kPa', 0.1333),
  lab('urine-acr', 'Urine albumin-creatinine ratio', 'mg/g', 'mg/mmol', 0.113),
  lab('sodium', 'Sodium', 'mg/dL', 'mmol/L', 0.435, { also: ['mEq/L', 0.435] }),
  lab('potassium', 'Potassium', 'mg/dL', 'mmol/L', 0.2558, { also: ['mEq/L', 0.2558] }),
  lab('chloride', 'Chloride', 'mg/dL', 'mmol/L', 0.282, { also: ['mEq/L', 0.282] }),
];

export const TEST_BY_ID = Object.fromEntries(TESTS.map((t) => [t.id, t]));

const sig = (x, digits = 4) => Number(x.toPrecision(digits));

/** Convert `value` of a test (`toSi` true: conventional → SI) and add the extra equivalent, if the test has one. */
export function convertLab(test, value, toSi) {
  const conventional = toSi ? value : value / test.factor;
  return {
    from: { value, unit: toSi ? test.conv : test.si },
    to: { value: sig(toSi ? value * test.factor : conventional), unit: toSi ? test.si : test.conv },
    also: test.also && { value: sig(conventional * test.also[1]), unit: test.also[0] },
  };
}

/** Rows of the factor table: one per test, with the factor in both directions. */
export const factorRows = () => TESTS.map((t) => [t.name, t.conv, t.si, t.factor, sig(1 / t.factor)]);
