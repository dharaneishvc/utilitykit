import { fail, round } from '../core/kit.js';

const MED = 'For information only, not medical advice. Consult a qualified doctor before acting on this result.';
/** First label whose upper limit is above x: band(22, [[18.5, 'Low'], [25, 'Normal'], [Infinity, 'High']]). */
const band = (x, cuts) => cuts.find(([lim]) => x < lim)[1];

const sexIn = { id: 'sex', label: 'Sex', type: 'select', options: [['m', 'Male'], ['f', 'Female']], value: 'm' };
const ageIn = (value = 30, min = 18) => ({ id: 'age', label: 'Age', type: 'int', unit: 'years', value, min, max: 120 });
const wIn = (value = 70) => ({ id: 'w', label: 'Weight', type: 'number', unit: 'kg', value, min: 20, max: 400 });
const sel = (id, label, options, value) => ({ id, label, type: 'select', options, value });
const num = (id, label, value, unit, o = {}) => ({ id, label, type: 'number', value, unit, ...o });

const creatIn = [num('scr', 'Serum creatinine', 1, null, { gt: 0, max: 3000 }), sel('cu', 'Creatinine unit', [['mg', 'mg/dL'], ['umol', 'µmol/L']], 'mg')];
const toMgdl = (scr, cu) => (cu === 'umol' ? scr / 88.42 : scr);
// mg/dL per mmol/L: cholesterol (386.65 g/mol) and triglycerides (as triolein, 885.7 g/mol).
const LIPIDS = { tc: ['Total cholesterol', 38.67, [[200, 'Desirable'], [240, 'Borderline high'], [Infinity, 'High']]],
  ldl: ['LDL cholesterol', 38.67, [[100, 'Optimal'], [130, 'Near optimal'], [160, 'Borderline high'], [190, 'High'], [Infinity, 'Very high']]],
  hdl: ['HDL cholesterol', 38.67, [[40, 'Low (higher risk)'], [60, 'Normal'], [Infinity, 'High (protective)']]],
  tg: ['Triglycerides', 88.57, [[150, 'Normal'], [200, 'Borderline high'], [500, 'High'], [Infinity, 'Very high']]] };
// micrograms per IU.
const IU = { d: ['Vitamin D (D2/D3)', 0.025], a: ['Vitamin A (retinol)', 0.3], bc: ['Beta-carotene (supplement)', 0.6],
  en: ['Vitamin E, natural (d-alpha-tocopherol)', 670], es: ['Vitamin E, synthetic (dl-alpha-tocopherol)', 450], ins: ['Insulin (human)', 34.7] };
const APGAR = [['Appearance (skin colour)', ['Blue or pale all over', 'Blue extremities, pink body', 'Pink all over']],
  ['Pulse (heart rate)', ['Absent', 'Below 100 bpm', '100 bpm or more']], ['Grimace (reflex irritability)', ['No response', 'Grimace', 'Cry, cough or sneeze']],
  ['Activity (muscle tone)', ['Limp', 'Some flexion', 'Active movement']], ['Respiration', ['Absent', 'Slow or irregular, weak cry', 'Good, strong cry']]];
const GCS = [['e', 'Eye opening', ['None', 'To pain', 'To voice', 'Spontaneous']],
  ['v', 'Verbal response', ['None', 'Incomprehensible sounds', 'Inappropriate words', 'Confused', 'Oriented']],
  ['m', 'Motor response', ['None', 'Extension (decerebrate)', 'Abnormal flexion (decorticate)', 'Withdraws from pain', 'Localises pain', 'Obeys commands']]];
const scoreSel = (id, label, opts, first = 0) => sel(id, label, opts.map((t, i) => [String(i + first), `${i + first} – ${t}`]), String(opts.length - 1 + first));

// Per guideline: [systolic from, diastolic from, label], lowest category first. A reading takes the highest category that either number reaches.
const BP_SCHEMES = {
  acc: ['ACC/AHA 2017 (hypertension from 130/80)', [[0, 0, 'Normal'], [120, Infinity, 'Elevated'], [130, 80, 'Stage 1 hypertension'], [140, 90, 'Stage 2 hypertension']]],
  esc: ['ESC/ESH 2018 (hypertension from 140/90)', [[0, 0, 'Optimal'], [120, 80, 'Normal'], [130, 85, 'High-normal'], [140, 90, 'Grade 1 hypertension'], [160, 100, 'Grade 2 hypertension'], [180, 110, 'Grade 3 hypertension']]],
  jnc: ['JNC 7 (hypertension from 140/90)', [[0, 0, 'Normal'], [120, 80, 'Prehypertension'], [140, 90, 'Stage 1 hypertension'], [160, 100, 'Stage 2 hypertension']]],
};

export default [
  { id: 'blood-sugar-converter', name: 'Blood sugar converter (mg/dL ↔ mmol/L)', type: 'units', group: 'Lab values and reports',
    desc: 'Convert blood glucose between mg/dL (used in India and the US) and mmol/L.',
    keywords: ['blood sugar', 'glucose', 'mg/dl to mmol/l', 'mmol to mg', 'diabetes', 'sugar level', 'shugar'],
    from: 'mgdl', to: 'mmol', value: 100,
    // Glucose molar mass 180.156 g/mol → 1 mmol/L = 18.0156 mg/dL.
    units: [['mgdl', 'mg/dL', 1, ['mg/dl', 'mg per dl', 'mgdl', 'mg%']], ['mmol', 'mmol/L', 18.0156, ['mmol/l', 'mmol', 'mmol per litre']]],
    note: MED },

  { id: 'hba1c-eag', name: 'HbA1c to average glucose (eAG)', type: 'calc', group: 'Lab values and reports',
    desc: 'Convert HbA1c (%) to estimated average glucose (mg/dL, mmol/L) and IFCC mmol/mol, or the reverse.',
    keywords: ['hba1c', 'a1c', 'eag', 'average blood sugar', 'glycated haemoglobin', 'ifcc', 'diabetes test'],
    inputs: [sel('dir', 'Convert from', [['a1c', 'HbA1c %'], ['eag', 'Average glucose mg/dL'], ['ifcc', 'HbA1c mmol/mol (IFCC)']], 'a1c'), num('v', 'Value', 7, null, { gt: 0, max: 1000 })],
    compute({ dir, v }) {
      const a1c = dir === 'a1c' ? v : dir === 'eag' ? (v + 46.7) / 28.7 : v / 10.929 + 2.15;
      if (a1c < 3 || a1c > 20) fail('HbA1c must be between 3% and 20%');
      const eag = 28.7 * a1c - 46.7;
      return [
        { label: 'HbA1c', value: round(a1c, 1), fmt: 'pct' },
        { label: 'Average glucose', value: round(eag), unit: 'mg/dL', fmt: 'int' },
        { label: 'Average glucose', value: round(eag / 18.0156, 1), unit: 'mmol/L' },
        { label: 'IFCC HbA1c', value: round((a1c - 2.15) * 10.929), unit: 'mmol/mol', fmt: 'int' },
        { label: 'ADA category', value: band(a1c, [[5.7, 'Normal'], [6.5, 'Prediabetes'], [Infinity, 'Diabetes range']]) },
      ];
    },
    note: MED, formula: 'eAG (mg/dL) = 28.7 × A1c − 46.7 (ADAG study)\nIFCC (mmol/mol) = (A1c − 2.15) × 10.929' },

  { id: 'cholesterol-converter', name: 'Cholesterol unit converter', type: 'calc', group: 'Lab values and reports',
    desc: 'Convert cholesterol and triglycerides between mg/dL and mmol/L, with NCEP ATP III categories.',
    keywords: ['cholesterol', 'ldl', 'hdl', 'triglycerides', 'lipid profile', 'mg/dl to mmol/l'],
    inputs: [sel('an', 'Test', Object.entries(LIPIDS).map(([k, [n]]) => [k, n]), 'tc'), num('v', 'Value', 200, null, { gt: 0, max: 10000 }),
      sel('u', 'Unit', [['mg', 'mg/dL'], ['mmol', 'mmol/L']], 'mg')],
    compute({ an, v, u }) {
      const [, f, cats] = LIPIDS[an];
      const mg = u === 'mg' ? v : v * f;
      return [
        u === 'mg' ? { label: 'In mmol/L', value: round(mg / f, 2), unit: 'mmol/L' } : { label: 'In mg/dL', value: round(mg, 1), unit: 'mg/dL' },
        { label: 'Category (NCEP ATP III)', value: band(mg, cats) },
      ];
    },
    note: MED, formula: 'Cholesterol: mg/dL = mmol/L × 38.67; triglycerides: mg/dL = mmol/L × 88.57' },

  { id: 'egfr-ckd-epi', name: 'eGFR calculator (CKD-EPI 2021)', type: 'calc', group: 'Lab values and reports',
    desc: 'Estimated glomerular filtration rate from serum creatinine with the race-free CKD-EPI 2021 equation, with CKD stage.',
    keywords: ['egfr', 'ckd-epi', 'kidney function', 'gfr', 'creatinine', 'ckd stage', 'kidney test'],
    inputs: [sexIn, ageIn(50), ...creatIn],
    compute({ sex, age, scr, cu }) {
      const s = toMgdl(scr, cu);
      const [k, a] = sex === 'f' ? [0.7, -0.241] : [0.9, -0.302];
      const g = 142 * Math.min(s / k, 1) ** a * Math.max(s / k, 1) ** -1.2 * 0.9938 ** age * (sex === 'f' ? 1.012 : 1);
      return [{ label: 'eGFR', value: round(g), unit: 'mL/min/1.73 m²', fmt: 'int' },
        { label: 'CKD stage (by GFR)', value: band(-g, [[-90, 'G1 – normal or high'], [-60, 'G2 – mildly decreased'], [-45, 'G3a – mild to moderate'], [-30, 'G3b – moderate to severe'], [-15, 'G4 – severely decreased'], [Infinity, 'G5 – kidney failure']]) },
        { label: 'Creatinine', value: round(s, 2), unit: 'mg/dL' }];
    },
    note: 'Adults 18+. Staging also needs albuminuria and repeat tests over 3 months. ' + MED,
    formula: 'eGFR = 142 × min(Scr/κ, 1)^α × max(Scr/κ, 1)^−1.200 × 0.9938^age × 1.012 (female)\nκ = 0.7 (F) / 0.9 (M); α = −0.241 (F) / −0.302 (M)' },

  { id: 'creatinine-clearance', name: 'Creatinine clearance (Cockcroft–Gault)', type: 'calc', group: 'Lab values and reports',
    desc: 'Estimate creatinine clearance for drug dosing with the Cockcroft–Gault equation.',
    keywords: ['creatinine clearance', 'crcl', 'cockcroft gault', 'renal dosing', 'kidney function'],
    inputs: [sexIn, ageIn(60), wIn(), ...creatIn],
    compute({ sex, age, w, scr, cu }) {
      if (age >= 140) fail('Age must be below 140');
      const c = (140 - age) * w / (72 * toMgdl(scr, cu)) * (sex === 'f' ? 0.85 : 1);
      return [{ label: 'Creatinine clearance', value: round(c, 1), unit: 'mL/min' }];
    },
    note: 'Uses actual body weight; some guidelines use ideal or adjusted weight in obesity. ' + MED,
    formula: 'CrCl = (140 − age) × weight (kg) ÷ (72 × Scr mg/dL) × 0.85 if female' },

  { id: 'anion-gap', name: 'Anion gap calculator', type: 'calc', group: 'Lab values and reports',
    desc: 'Serum anion gap from sodium, chloride and bicarbonate, with optional potassium and albumin correction.',
    keywords: ['anion gap', 'acidosis', 'electrolytes', 'sodium chloride bicarbonate', 'hagma'],
    inputs: [num('na', 'Sodium (Na⁺)', 140, 'mmol/L', { min: 50, max: 250 }), num('cl', 'Chloride (Cl⁻)', 104, 'mmol/L', { min: 30, max: 200 }),
      num('hco3', 'Bicarbonate (HCO₃⁻)', 24, 'mmol/L', { min: 0, max: 80 }), num('k', 'Potassium (optional)', '', 'mmol/L', { optional: true, min: 0, max: 15 }),
      num('alb', 'Albumin (optional)', '', 'g/dL', { optional: true, min: 0, max: 10 })],
    compute({ na, cl, hco3, k, alb }) {
      const ag = na - cl - hco3;
      return [{ label: 'Anion gap', value: round(ag, 1), unit: 'mmol/L' },
        k != null ? { label: 'Anion gap with K⁺', value: round(ag + k, 1), unit: 'mmol/L' } : null,
        alb != null ? { label: 'Albumin-corrected gap', value: round(ag + 2.5 * (4 - alb), 1), unit: 'mmol/L' } : null,
        { label: 'Interpretation', value: ag > 12 ? 'High (reference ~8–12 without K⁺)' : ag < 3 ? 'Low' : 'Within the usual range' }];
    },
    note: 'Reference ranges depend on the lab. ' + MED, formula: 'AG = Na⁺ − (Cl⁻ + HCO₃⁻); corrected AG = AG + 2.5 × (4 − albumin g/dL)' },

  { id: 'corrected-calcium', name: 'Corrected calcium calculator', type: 'calc', group: 'Lab values and reports',
    desc: 'Albumin-corrected serum calcium (Payne formula) in mg/dL or mmol/L.',
    keywords: ['corrected calcium', 'calcium albumin', 'payne formula', 'hypocalcaemia', 'hypercalcaemia'],
    inputs: [sel('u', 'Units', [['conv', 'Ca mg/dL, albumin g/dL'], ['si', 'Ca mmol/L, albumin g/L']], 'conv'), num('ca', 'Total calcium', 8.4, null, { gt: 0, max: 30 }), num('alb', 'Albumin', 3, null, { gt: 0, max: 100 })],
    compute({ u, ca, alb }) {
      const c = u === 'conv' ? ca + 0.8 * (4 - alb) : ca + 0.02 * (40 - alb);
      return [{ label: 'Corrected calcium', value: round(c, 2), unit: u === 'conv' ? 'mg/dL' : 'mmol/L' },
        { label: u === 'conv' ? 'In mmol/L' : 'In mg/dL', value: round(u === 'conv' ? c / 4.008 : c * 4.008, 2) }];
    },
    note: MED, formula: 'mg/dL: Ca + 0.8 × (4 − albumin g/dL); mmol/L: Ca + 0.02 × (40 − albumin g/L); 1 mmol/L Ca = 4.008 mg/dL' },

  { id: 'blood-pressure-category', name: 'Blood pressure category', type: 'calc', group: 'Cardiovascular and vital signs',
    desc: 'Classify a blood pressure reading by ACC/AHA 2017, ESC/ESH 2018 or JNC 7, with mean arterial and pulse pressure.',
    keywords: ['blood pressure', 'bp', 'hypertension', 'high bp', 'systolic', 'diastolic', 'bp chart', 'bp range', 'acc aha', 'esc esh', 'jnc 7'],
    inputs: [{ id: 'sys', label: 'Systolic (top)', type: 'int', unit: 'mmHg', value: 128, min: 50, max: 300 }, { id: 'dia', label: 'Diastolic (bottom)', type: 'int', unit: 'mmHg', value: 82, min: 20, max: 200 },
      sel('scheme', 'Guideline', Object.entries(BP_SCHEMES).map(([k, [n]]) => [k, n]), 'acc')],
    compute({ sys, dia, scheme }) {
      if (dia >= sys) fail('Systolic must be higher than diastolic');
      const [name, cuts] = BP_SCHEMES[scheme];
      const cat = sys > 180 || dia > 120 ? 'Hypertensive crisis – seek care now' : cuts.filter(([s, d]) => sys >= s || dia >= d).pop()[2];
      return [{ label: 'Category', value: cat }, { label: 'Guideline', value: name.replace(/ \(.*/, '') }, { label: 'Mean arterial pressure', value: round(dia + (sys - dia) / 3), unit: 'mmHg', fmt: 'int' },
        { label: 'Pulse pressure', value: sys - dia, unit: 'mmHg', fmt: 'int' }];
    },
    note: 'Based on the average of several readings. The cut-offs differ between guidelines and are revised over time; check the one your protocol follows. ' + MED,
    formula: 'ACC/AHA 2017: normal <120 and <80; elevated 120–129 and <80; stage 1 130–139 or 80–89; stage 2 ≥140 or ≥90\nESC/ESH 2018: optimal <120 and <80; normal 120–129 or 80–84; high-normal 130–139 or 85–89; grade 1 140–159 or 90–99; grade 2 160–179 or 100–109; grade 3 ≥180 or ≥110\nJNC 7: normal <120 and <80; prehypertension 120–139 or 80–89; stage 1 140–159 or 90–99; stage 2 ≥160 or ≥100\nCrisis (all): >180 and/or >120. The higher of the two categories applies.' },

  { id: 'qtc-calculator', name: 'QTc calculator', type: 'calc', group: 'Cardiovascular and vital signs',
    desc: 'Corrected QT interval with the Bazett, Fridericia, Framingham and Hodges formulas.',
    keywords: ['qtc', 'qt interval', 'bazett', 'fridericia', 'ecg', 'long qt'],
    inputs: [sexIn, { id: 'qt', label: 'QT interval', type: 'int', unit: 'ms', value: 400, min: 100, max: 800 }, { id: 'hr', label: 'Heart rate', type: 'int', unit: 'bpm', value: 75, min: 20, max: 300 }],
    compute({ sex, qt, hr }) {
      const rr = 60 / hr;
      const all = [['Bazett', qt / Math.sqrt(rr)], ['Fridericia', qt / Math.cbrt(rr)], ['Framingham', qt + 154 * (1 - rr)], ['Hodges', qt + 1.75 * (hr - 60)]].map(([n, x]) => [n, round(x)]);
      const lim = sex === 'm' ? 450 : 460;
      return { rows: [{ label: 'QTc (Bazett)', value: all[0][1], unit: 'ms', fmt: 'int' }, { label: 'QTc (Fridericia)', value: all[1][1], unit: 'ms', fmt: 'int' },
        { label: 'Assessment (Bazett)', value: all[0][1] > 500 ? 'Markedly prolonged (> 500 ms)' : all[0][1] > lim ? `Prolonged (> ${lim} ms)` : 'Normal' }, { label: 'RR interval', value: round(rr, 3), unit: 's' }],
      table: { head: ['Formula', 'QTc (ms)'], rows: all }, note: MED };
    },
    formula: 'RR = 60 ÷ HR. Bazett: QT/√RR; Fridericia: QT/∛RR; Framingham: QT + 154(1 − RR); Hodges: QT + 1.75(HR − 60)' },

  { id: 'mean-arterial-pressure', name: 'Mean arterial pressure (MAP)', type: 'calc', group: 'Cardiovascular and vital signs',
    desc: 'Mean arterial pressure and pulse pressure from systolic and diastolic blood pressure.',
    keywords: ['map', 'mean arterial pressure', 'perfusion pressure', 'pulse pressure'],
    inputs: [{ id: 'sys', label: 'Systolic', type: 'int', unit: 'mmHg', value: 120, min: 40, max: 300 }, { id: 'dia', label: 'Diastolic', type: 'int', unit: 'mmHg', value: 80, min: 20, max: 200 }],
    compute({ sys, dia }) {
      if (dia >= sys) fail('Systolic must be higher than diastolic');
      const map = dia + (sys - dia) / 3;
      return [{ label: 'MAP', value: round(map, 1), unit: 'mmHg' }, { label: 'Pulse pressure', value: sys - dia, unit: 'mmHg', fmt: 'int' },
        { label: 'Note', value: map < 65 ? 'Below 65 mmHg (possible hypoperfusion)' : 'At or above 65 mmHg' }];
    },
    note: MED, formula: 'MAP = DBP + (SBP − DBP) ÷ 3' },

  { id: 'glasgow-coma-scale', name: 'Glasgow Coma Scale', type: 'calc', group: 'Clinical scores',
    desc: 'Glasgow Coma Scale (GCS) total from eye, verbal and motor responses, with severity.',
    keywords: ['gcs', 'glasgow coma scale', 'consciousness', 'head injury', 'coma score'],
    inputs: GCS.map(([id, n, o]) => scoreSel(id, n, o, 1)),
    compute({ e, v, m }) {
      const s = +e + +v + +m;
      return [{ label: 'GCS', value: s, unit: '/ 15', fmt: 'int' }, { label: 'Breakdown', value: `E${e} V${v} M${m}` },
        { label: 'Severity', value: s >= 13 ? 'Mild (13–15)' : s >= 9 ? 'Moderate (9–12)' : 'Severe (3–8)' }];
    },
    note: MED, formula: 'GCS = E (1–4) + V (1–5) + M (1–6)' },

  { id: 'apgar-score', name: 'APGAR score calculator', type: 'calc', group: 'Clinical scores',
    desc: 'Newborn APGAR score from appearance, pulse, grimace, activity and respiration.',
    keywords: ['apgar', 'newborn score', 'baby score', 'neonatal assessment'],
    inputs: APGAR.map(([n, o], i) => scoreSel(`a${i}`, n, o)),
    compute(v) {
      const s = APGAR.reduce((a, _, i) => a + +v[`a${i}`], 0);
      return [{ label: 'APGAR score', value: s, unit: '/ 10', fmt: 'int' }, { label: 'Interpretation', value: s >= 7 ? 'Reassuring (7–10)' : s >= 4 ? 'Moderately abnormal (4–6)' : 'Low (0–3)' }];
    },
    note: MED, formula: 'Sum of five signs scored 0–2, usually at 1 and 5 minutes after birth' },

  { id: 'dose-by-weight', name: 'Dose by weight calculator', type: 'calc', group: 'Dosing and infusion',
    desc: 'Medicine dose from body weight and mg/kg, with volume from the syrup concentration and a maximum cap.',
    keywords: ['dose calculator', 'mg/kg', 'paediatric dose', 'syrup dose', 'ml dose', 'dawai ki matra'],
    inputs: [num('w', 'Weight', 15, 'kg', { gt: 0, max: 400 }), num('dose', 'Dose', 15, 'mg/kg per dose', { gt: 0, max: 1000 }),
      { id: 'freq', label: 'Doses per day', type: 'int', value: 3, min: 1, max: 24 },
      num('conc', 'Concentration (optional)', 50, 'mg/mL', { optional: true, gt: 0, max: 10000, help: 'e.g. 250 mg/5 mL = 50 mg/mL' }),
      num('cap', 'Max single dose (optional)', '', 'mg', { optional: true, gt: 0, max: 1e6 })],
    compute({ w, dose, freq, conc, cap }) {
      const raw = w * dose;
      const d = cap != null ? Math.min(raw, cap) : raw;
      return [{ label: 'Dose', value: round(d, 2), unit: 'mg' },
        conc != null ? { label: 'Volume per dose', value: round(d / conc, 2), unit: 'mL' } : null,
        { label: 'Daily total', value: round(d * freq, 2), unit: 'mg/day' },
        cap != null && raw > cap ? { label: 'Capped', value: `Weight-based dose ${round(raw, 1)} mg exceeds the maximum` } : null];
    },
    note: 'Always confirm doses with a doctor or pharmacist. ' + MED, formula: 'Dose (mg) = weight × mg/kg; volume = dose ÷ concentration' },

  { id: 'iv-drip-rate', name: 'IV drip rate calculator', type: 'calc', group: 'Dosing and infusion',
    desc: 'IV infusion rate in drops per minute and mL per hour from volume, time and drop factor.',
    keywords: ['iv drip rate', 'drops per minute', 'gtt/min', 'infusion rate', 'ml/hr', 'drip factor', 'nursing'],
    inputs: [num('vol', 'Volume', 500, 'mL', { gt: 0, max: 10000 }), num('hrs', 'Time', 4, 'hours', { gt: 0, max: 72 }),
      sel('df', 'Drop factor', [['10', '10 gtt/mL (blood set)'], ['15', '15 gtt/mL'], ['20', '20 gtt/mL (standard macro)'], ['60', '60 gtt/mL (micro drip)']], '20')],
    compute({ vol, hrs, df }) {
      const mlh = vol / hrs; const gtt = mlh * +df / 60;
      return [{ label: 'Drip rate', value: round(gtt), unit: 'drops/min', fmt: 'int' }, { label: 'Exact', value: round(gtt, 2), unit: 'drops/min' },
        { label: 'Infusion rate', value: round(mlh, 1), unit: 'mL/h' }, { label: 'Drops per 15 s', value: round(gtt / 4, 1) }];
    },
    note: MED, formula: 'drops/min = volume (mL) × drop factor ÷ time (min)' },

  { id: 'iu-to-mg', name: 'IU to mg converter', type: 'calc', group: 'Dosing and infusion',
    desc: 'Convert international units (IU) to mg or µg for vitamin D, vitamin A, vitamin E and insulin.',
    keywords: ['iu to mg', 'iu to mcg', 'units to mg', 'vitamin d iu', 'vitamin e iu', 'insulin units', '60000 iu'],
    inputs: [sel('s', 'Substance', Object.entries(IU).map(([k, [n]]) => [k, n]), 'd'), sel('dir', 'Convert', [['iu', 'IU → mass'], ['mass', 'µg → IU']], 'iu'), num('v', 'Amount', 1000, null, { gt: 0, max: 1e9 })],
    compute({ s, dir, v }) {
      const f = IU[s][1];
      const ug = dir === 'iu' ? v * f : v;
      return [dir === 'iu' ? { label: 'Mass', value: round(ug, 4), unit: 'µg' } : { label: 'International units', value: round(v / f, 2), unit: 'IU' },
        { label: 'In mg', value: round(ug / 1000, 6), unit: 'mg' }, { label: 'Factor', value: `1 IU = ${f} µg` }];
    },
    note: 'IU definitions are substance-specific. ' + MED, formula: 'Vitamin D: 1 µg = 40 IU; vitamin A: 1 IU = 0.3 µg retinol; vitamin E: 1 IU = 0.67 mg (natural) / 0.45 mg (synthetic); insulin: 1 IU = 0.0347 mg' },
];
