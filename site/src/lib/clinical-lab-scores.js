// Bedside scoring systems: data and pure scoring helpers for the clinical scoring tool. No DOM access.
import { fail, sum } from '../core/kit.js';

/** A tick box: unticked scores 0, ticked scores `pts`. */
const tick = (label, pts) => ({ label, options: [['Yes', pts]] });
/** A choice between options [text, points]; the first option is the default. */
const pick = (label, ...options) => ({ label, options });
const naranjo = (label, yes, no) => pick(label, ['Do not know', 0], ['Yes', yes], ['No', no]);

// Bands are [lowest total in the band, text], in ascending order. `bands` may also be a function (total, points) → text.
const FROM = -Infinity;
const FEMALE_ITEM = 6;

export const SCORES = [
  {
    id: 'curb-65', name: 'CURB-65 (pneumonia severity)',
    items: [
      tick('New confusion', 1),
      tick('Urea above 7 mmol/L (BUN above 19 mg/dL)', 1),
      tick('Respiratory rate 30 per minute or more', 1),
      tick('Systolic BP below 90 or diastolic BP 60 mmHg or less', 1),
      tick('Age 65 years or more', 1),
    ],
    bands: [
      [FROM, 'Low risk (0–1): outpatient treatment is usually suitable'],
      [2, 'Moderate risk (2): consider a short hospital stay or close supervision'],
      [3, 'High risk (3–5): severe pneumonia, admit to hospital; consider ICU at 4–5'],
    ],
    ref: 'Lim et al., Thorax 2003;58:377 (actions: BTS pneumonia guideline, 2009)',
  },
  {
    id: 'cha2ds2-vasc', name: 'CHA₂DS₂-VASc (stroke risk in atrial fibrillation)',
    items: [
      tick('Heart failure or left ventricular dysfunction', 1),
      tick('Hypertension', 1),
      pick('Age', ['Under 65', 0], ['65–74 years', 1], ['75 years or more', 2]),
      tick('Diabetes mellitus', 1),
      tick('Previous stroke, TIA or thromboembolism', 2),
      tick('Vascular disease (previous MI, peripheral artery disease, aortic plaque)', 1),
      tick('Female sex', 1),
    ],
    bands: (total, pts) => {
      const withoutSex = total - pts[FEMALE_ITEM];
      if (withoutSex >= 2) return 'Oral anticoagulation recommended (score 2 or more in men, 3 or more in women)';
      if (withoutSex === 1) return 'Consider oral anticoagulation (score 1 in men, 2 in women)';
      return 'Low risk: no antithrombotic therapy usually needed (score 0 in men, 1 in women)';
    },
    ref: 'Lip et al., Chest 2010;137:263; sex-specific thresholds from the ESC AF guideline, 2020',
  },
  {
    id: 'has-bled', name: 'HAS-BLED (bleeding risk on anticoagulation)',
    items: [
      tick('Uncontrolled hypertension (systolic above 160 mmHg)', 1),
      tick('Abnormal renal function (dialysis, transplant, creatinine above 2.26 mg/dL)', 1),
      tick('Abnormal liver function (cirrhosis, or bilirubin above 2× and AST/ALT/ALP above 3× normal)', 1),
      tick('Previous stroke', 1),
      tick('Bleeding history or predisposition (for example anaemia)', 1),
      tick('Labile INR (time in therapeutic range below 60%)', 1),
      tick('Age above 65 years', 1),
      tick('Drugs: antiplatelets or NSAIDs', 1),
      tick('Alcohol: 8 or more drinks a week', 1),
    ],
    bands: [
      [FROM, 'Low risk (0–1)'],
      [2, 'Moderate risk (2)'],
      [3, 'High risk (3 or more): review the modifiable factors; not a reason by itself to withhold anticoagulation'],
    ],
    ref: 'Pisters et al., Chest 2010;138:1093',
  },
  {
    id: 'qsofa', name: 'qSOFA (sepsis screen)',
    items: [
      tick('Respiratory rate 22 per minute or more', 1),
      tick('Altered mentation (GCS below 15)', 1),
      tick('Systolic BP 100 mmHg or less', 1),
    ],
    bands: [
      [FROM, 'Lower risk (0–1): does not exclude sepsis'],
      [2, 'Higher risk of poor outcome (2–3): look for organ dysfunction and sepsis'],
    ],
    ref: 'Singer et al. (Sepsis-3), JAMA 2016;315:801',
  },
  {
    id: 'wells-dvt', name: 'Wells score for deep vein thrombosis',
    items: [
      tick('Active cancer (treatment within 6 months, or palliative)', 1),
      tick('Paralysis, paresis or recent plaster cast of the leg', 1),
      tick('Bedridden 3 days or more, or major surgery within 12 weeks', 1),
      tick('Tenderness along the deep veins', 1),
      tick('Entire leg swollen', 1),
      tick('Calf swelling more than 3 cm larger than the other calf', 1),
      tick('Pitting oedema in the symptomatic leg only', 1),
      tick('Collateral superficial veins (not varicose)', 1),
      tick('Previously documented DVT', 1),
      tick('Alternative diagnosis at least as likely as DVT', -2),
    ],
    bands: [
      [FROM, 'Low probability (0 or less)'],
      [1, 'Moderate probability (1–2)'],
      [3, 'High probability (3 or more)'],
    ],
    flags: (total) => [total >= 2 ? 'Two-level Wells: DVT likely (2 or more)' : 'Two-level Wells: DVT unlikely (1 or less)'],
    ref: 'Wells et al., Lancet 1997;350:1795',
  },
  {
    id: 'wells-pe', name: 'Wells score for pulmonary embolism',
    items: [
      tick('Clinical signs and symptoms of DVT', 3),
      tick('PE is the most likely diagnosis, or equally likely', 3),
      tick('Heart rate above 100 per minute', 1.5),
      tick('Immobilisation for 3 days or more, or surgery in the previous 4 weeks', 1.5),
      tick('Previous PE or DVT', 1.5),
      tick('Haemoptysis', 1),
      tick('Malignancy (treatment within 6 months, or palliative)', 1),
    ],
    bands: [
      [FROM, 'PE unlikely (4 or less): a D-dimer is the usual first test'],
      [4.5, 'PE likely (more than 4): proceed to imaging'],
    ],
    flags: (total) => [`Three-level Wells: ${total < 2 ? 'low (below 2)' : total <= 6 ? 'moderate (2–6)' : 'high (above 6)'}`],
    ref: 'Wells et al., Thromb Haemost 2000;83:416',
  },
  {
    id: 'alvarado', name: 'Alvarado score (appendicitis)',
    items: [
      tick('Migration of pain to the right iliac fossa', 1),
      tick('Anorexia', 1),
      tick('Nausea or vomiting', 1),
      tick('Tenderness in the right iliac fossa', 2),
      tick('Rebound tenderness', 1),
      tick('Temperature above 37.3 °C (99.1 °F)', 1),
      tick('Leucocytosis (white cells above 10,000 per µL)', 2),
      tick('Shift to the left (neutrophils above 75%)', 1),
    ],
    bands: [
      [FROM, 'Appendicitis unlikely (0–4)'],
      [5, 'Possible (5–6): observe or image'],
      [7, 'Probable (7–8)'],
      [9, 'Very probable (9–10)'],
    ],
    ref: 'Alvarado, Ann Emerg Med 1986;15:557',
  },
  {
    id: 'centor', name: 'Modified Centor (McIsaac) score for sore throat',
    items: [
      tick('Tonsillar swelling or exudate', 1),
      tick('Tender or swollen anterior cervical nodes', 1),
      tick('Temperature above 38 °C', 1),
      tick('No cough', 1),
      pick('Age', ['15–44 years', 0], ['3–14 years', 1], ['45 years or more', -1]),
    ],
    bands: [
      [FROM, 'Low probability of group A streptococcus (1 or less): no test or antibiotic needed'],
      [2, 'Intermediate (2–3): rapid antigen test or culture'],
      [4, 'High probability (4 or more): test, or treat per local policy'],
    ],
    ref: 'Centor et al., Med Decis Making 1981;1:239; McIsaac et al., CMAJ 1998;158:75',
  },
  {
    id: 'child-pugh', name: 'Child-Pugh score (cirrhosis)',
    items: [
      pick('Bilirubin', ['Below 2 mg/dL (34 µmol/L)', 1], ['2–3 mg/dL (34–50 µmol/L)', 2], ['Above 3 mg/dL (50 µmol/L)', 3]),
      pick('Albumin', ['Above 3.5 g/dL', 1], ['2.8–3.5 g/dL', 2], ['Below 2.8 g/dL', 3]),
      pick('INR', ['Below 1.7', 1], ['1.7–2.3', 2], ['Above 2.3', 3]),
      pick('Ascites', ['None', 1], ['Mild, or controlled with diuretics', 2], ['Moderate to severe, or refractory', 3]),
      pick('Hepatic encephalopathy', ['None', 1], ['Grade 1–2, or suppressed with medication', 2], ['Grade 3–4, or refractory', 3]),
    ],
    bands: [
      [FROM, 'Class A (5–6): well-compensated disease'],
      [7, 'Class B (7–9): significant functional compromise'],
      [10, 'Class C (10–15): decompensated disease'],
    ],
    ref: 'Pugh et al., Br J Surg 1973;60:646 (modified from Child and Turcotte, 1964)',
  },
  {
    id: 'news2', name: 'NEWS2 (early warning score)',
    items: [
      pick('Respiration rate (breaths per minute)', ['12–20', 0], ['9–11', 1], ['21–24', 2], ['8 or less', 3], ['25 or more', 3]),
      pick('Oxygen saturation, scale 1', ['96% or more', 0], ['94–95%', 1], ['92–93%', 2], ['91% or less', 3]),
      pick('Air or oxygen', ['Room air', 0], ['Supplemental oxygen', 2]),
      pick('Systolic BP (mmHg)', ['111–219', 0], ['101–110', 1], ['91–100', 2], ['90 or less', 3], ['220 or more', 3]),
      pick('Pulse (beats per minute)', ['51–90', 0], ['41–50', 1], ['91–110', 1], ['111–130', 2], ['40 or less', 3], ['131 or more', 3]),
      pick('Consciousness', ['Alert', 0], ['New confusion, or responds only to voice or pain, or unresponsive', 3]),
      pick('Temperature (°C)', ['36.1–38.0', 0], ['35.1–36.0', 1], ['38.1–39.0', 1], ['39.1 or more', 2], ['35.0 or less', 3]),
    ],
    bands: [
      [FROM, 'Low clinical risk (0–4): ward-based monitoring'],
      [5, 'Medium clinical risk (5–6): urgent clinical review'],
      [7, 'High clinical risk (7 or more): emergency assessment by a critical-care team'],
    ],
    flags: (total, pts) => (total < 5 && pts.includes(3) ? ['A single parameter scored 3: urgent clinical review is needed even though the total is low'] : []),
    ref: 'Royal College of Physicians, NEWS2, 2017',
  },
  {
    id: 'bishop', name: 'Bishop score (cervical favourability)',
    items: [
      pick('Dilation', ['Closed', 0], ['1–2 cm', 1], ['3–4 cm', 2], ['5 cm or more', 3]),
      pick('Effacement', ['0–30%', 0], ['40–50%', 1], ['60–70%', 2], ['80% or more', 3]),
      pick('Station', ['−3', 0], ['−2', 1], ['−1 or 0', 2], ['+1 or +2', 3]),
      pick('Consistency', ['Firm', 0], ['Medium', 1], ['Soft', 2]),
      pick('Position', ['Posterior', 0], ['Mid-position', 1], ['Anterior', 2]),
    ],
    bands: [
      [FROM, 'Unfavourable (0–5): induction may fail; cervical ripening is usually considered'],
      [6, 'Intermediate (6–7): borderline; some guidelines call 6 or less unfavourable'],
      [8, 'Favourable (8 or more): the cervix is likely to respond to induction'],
    ],
    ref: 'Bishop, Obstet Gynecol 1964;24:266',
  },
  {
    id: 'braden', name: 'Braden scale (pressure injury risk)',
    items: [
      pick('Sensory perception', ['No impairment', 4], ['Slightly limited', 3], ['Very limited', 2], ['Completely limited', 1]),
      pick('Moisture', ['Rarely moist', 4], ['Occasionally moist', 3], ['Very moist', 2], ['Constantly moist', 1]),
      pick('Activity', ['Walks frequently', 4], ['Walks occasionally', 3], ['Chairfast', 2], ['Bedfast', 1]),
      pick('Mobility', ['No limitation', 4], ['Slightly limited', 3], ['Very limited', 2], ['Completely immobile', 1]),
      pick('Nutrition', ['Excellent', 4], ['Adequate', 3], ['Probably inadequate', 2], ['Very poor', 1]),
      pick('Friction and shear', ['No apparent problem', 3], ['Potential problem', 2], ['Problem', 1]),
    ],
    bands: [
      [FROM, 'Very high risk (9 or less)'],
      [10, 'High risk (10–12)'],
      [13, 'Moderate risk (13–14)'],
      [15, 'Mild risk (15–18)'],
      [19, 'No risk (19–23)'],
    ],
    ref: 'Bergstrom et al., Nurs Res 1987;36:205',
  },
  {
    id: 'morse-fall', name: 'Morse fall scale',
    items: [
      tick('History of falling (now or within 3 months)', 25),
      tick('Secondary diagnosis (more than one diagnosis in the chart)', 15),
      pick('Walking aid', ['None, bed rest or nurse assist', 0], ['Crutches, cane or walker', 15], ['Furniture', 30]),
      tick('IV therapy or heparin lock', 20),
      pick('Gait', ['Normal, bed rest or wheelchair', 0], ['Weak', 10], ['Impaired', 20]),
      pick('Mental status', ['Oriented to own ability', 0], ['Forgets limitations', 15]),
    ],
    bands: [
      [FROM, 'No risk: basic nursing care'],
      [25, 'Moderate risk: standard fall-prevention measures'],
      [45, 'High risk: high-risk fall-prevention measures'],
    ],
    editable: ['Moderate risk from', 'High risk from'],
    ref: 'Morse et al., Can J Aging 1989;8:366 (original cut-offs: 25 and 51; many wards use 25 and 45)',
  },
  {
    id: 'naranjo', name: 'Naranjo scale (adverse drug reaction)',
    items: [
      naranjo('Previous conclusive reports of this reaction?', 1, 0),
      naranjo('Did it appear after the suspected drug was given?', 2, -1),
      naranjo('Did it improve when the drug was stopped or an antagonist given?', 1, 0),
      naranjo('Did it reappear when the drug was given again?', 2, -1),
      naranjo('Could alternative causes alone have caused it?', -1, 2),
      naranjo('Did it reappear when a placebo was given?', -1, 1),
      naranjo('Was the drug found in blood or fluids at toxic levels?', 1, 0),
      naranjo('More severe with a higher dose, or less severe with a lower dose?', 1, 0),
      naranjo('Similar reaction to the same or similar drugs before?', 1, 0),
      naranjo('Confirmed by objective evidence?', 1, 0),
    ],
    bands: [
      [FROM, 'Doubtful (0 or less)'],
      [1, 'Possible (1–4)'],
      [5, 'Probable (5–8)'],
      [9, 'Definite (9 or more)'],
    ],
    ref: 'Naranjo et al., Clin Pharmacol Ther 1981;30:239',
  },
];

export const isTick = (item) => item.options.length === 1;

/** Points of an item: `choice` is 0 or 1 for a tick box, else the index of the chosen option. */
export const points = (item, choice) => (isTick(item) ? (choice ? item.options[0][1] : 0) : item.options[choice][1]);

/** The default selection: nothing ticked, first option chosen. */
export const startSelection = (score) => score.items.map(() => 0);

/** Lowest and highest possible totals. */
export function range(score) {
  const bounds = score.items.map((item) => {
    const pts = item.options.map(([, p]) => p);
    return isTick(item) ? [Math.min(0, ...pts), Math.max(0, ...pts)] : [Math.min(...pts), Math.max(...pts)];
  });
  return [sum(bounds.map((b) => b[0])), sum(bounds.map((b) => b[1]))];
}

export const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');

/** Lower bounds of the bands, with any user-edited cut-offs (blank = the default) applied. */
export function readCuts(score, texts = []) {
  if (typeof score.bands === 'function') return undefined;
  const from = score.bands.map(([lo]) => lo);
  if (!score.editable) return from;
  score.editable.forEach((label, j) => {
    const text = String(texts[j] ?? '').trim();
    const n = text === '' ? from[j + 1] : Number(text);
    if (!Number.isInteger(n) || n < 1 || n > 1000) fail(`${label}: enter a whole number between 1 and 1000`);
    from[j + 1] = n;
  });
  if (from.some((lo, i) => i > 0 && lo <= from[i - 1])) fail('Each cut-off must be higher than the one before it');
  return from;
}

/** The band text for a total. `from` holds the lower bounds (see readCuts). */
export function band(score, total, pts, from = readCuts(score)) {
  if (typeof score.bands === 'function') return score.bands(total, pts);
  return score.bands.reduce((text, [, t], i) => (total >= from[i] ? t : text), score.bands[0][1]);
}

/** Total, band, extra flags and the scored items for a selection (see startSelection). */
export function evaluate(score, selection, cutTexts) {
  const pts = score.items.map((item, i) => points(item, selection[i]));
  const total = sum(pts);
  const label = (item, i) => (isTick(item) ? item.label : `${item.label}: ${item.options[selection[i]][0]}`);
  return {
    total,
    max: range(score)[1],
    band: band(score, total, pts, readCuts(score, cutTexts)),
    flags: score.flags?.(total, pts) ?? [],
    picked: score.items.flatMap((item, i) => (pts[i] ? [`${label(item, i)} (${signed(pts[i])})`] : [])),
  };
}
