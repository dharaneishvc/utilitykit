import { UserError, fail, round } from '../core/kit.js';
import { N, I, S } from '../lib/inputs.js';
import { SCORES, isTick, startSelection, evaluate, signed } from '../lib/clinical-lab-scores.js';
import { TESTS, TEST_BY_ID, convertLab, factorRows } from '../lib/clinical-lab-units.js';
import * as gas from '../lib/clinical-lab-gas.js';
import { frequencyRows } from '../lib/clinical-lab-epi.js';
import * as haem from '../lib/clinical-lab-haem.js';
import * as idx from '../lib/clinical-lab-indices.js';

const EDUCATIONAL = 'Educational estimate, not medical advice. It supports, and never replaces, clinical judgement.';
const have = (...values) => values.every((x) => x != null);
const optional = (id, label, value, unit, o = {}) => N(id, label, value, { unit, optional: true, ...o });

/** Form for one score at a time, built from the data in lib/clinical-lab-scores.js. */
function renderScores(root, { h, results }) {
  let score = SCORES[0];
  let selection = startSelection(score);
  let cuts = [];
  const out = h('div', { class: 'out', 'aria-live': 'polite' });
  const form = h('div', { class: 'form' });

  const update = () => {
    try {
      const r = evaluate(score, selection, cuts);
      results(out, {
        rows: [
          { label: 'Total score', value: r.total, unit: `of ${r.max}` },
          { label: 'Interpretation', value: r.band },
          ...r.flags.map((value) => ({ label: 'Also', value })),
          { label: 'Items scored', value: r.picked.join('; ') || 'None' },
          { label: 'Source', value: score.ref },
        ],
        note: EDUCATIONAL,
      });
    } catch (e) {
      if (!(e instanceof UserError)) throw e;
      out.replaceChildren(h('p', { class: 'error', role: 'alert' }, e.message));
    }
  };

  const field = (item, i) => (isTick(item)
    ? h('label', { class: 'field check' },
      h('input', { type: 'checkbox', checked: selection[i] === 1, onchange: (e) => { selection[i] = e.target.checked ? 1 : 0; update(); } }),
      h('span', { class: 'lbl' }, `${item.label} (${signed(item.options[0][1])})`))
    : h('label', { class: 'field' },
      h('span', { class: 'lbl' }, item.label),
      h('select', { value: String(selection[i]), onchange: (e) => { selection[i] = Number(e.target.value); update(); } },
        item.options.map(([text, pts], k) => h('option', { value: String(k) }, `${text} (${signed(pts)})`)))));

  const cutField = (label, j) => h('label', { class: 'field' },
    h('span', { class: 'lbl' }, label),
    h('input', { type: 'text', inputmode: 'numeric', value: String(score.bands[j + 1][0]), oninput: (e) => { cuts[j] = e.target.value; update(); } }));

  const picker = h('label', { class: 'field wide' },
    h('span', { class: 'lbl' }, 'Score'),
    h('select', { onchange: (e) => { score = SCORES.find((s) => s.id === e.target.value); selection = startSelection(score); cuts = []; build(); } },
      SCORES.map((s) => h('option', { value: s.id }, s.name))));
  const toolbar = h('div', { class: 'toolbar' },
    h('button', { type: 'button', class: 'btn', onclick: () => { selection = startSelection(score); cuts = []; build(); } }, 'Reset'));

  function build() {
    form.replaceChildren(picker, ...score.items.map(field), ...(score.editable ?? []).map(cutField), toolbar);
    update();
  }

  build();
  root.append(h('div', { class: 'tool-grid' },
    h('section', { class: 'panel', 'aria-label': 'Inputs' }, form),
    h('section', { class: 'panel results', 'aria-label': 'Results' }, out)));
}

export default [
  {
    id: 'clinical-scoring-systems', name: 'Clinical scoring systems', type: 'custom', group: 'Clinical scores',
    desc: 'Bedside scores: CURB-65, CHA₂DS₂-VASc, HAS-BLED, qSOFA, Wells, Alvarado, Centor, Child-Pugh, NEWS2, Bishop, Braden, Morse, Naranjo.',
    keywords: ['curb 65 calculator', 'cha2ds2 vasc score', 'has bled score', 'qsofa score', 'wells score dvt pe', 'alvarado score appendicitis',
      'child pugh score', 'news2 score', 'bishop score', 'braden scale', 'morse fall scale', 'naranjo scale'],
    render: renderScores,
    formula: 'Total = sum of the points of the ticked items or chosen options; the band comes from the published cut-offs.\nSources: CURB-65 Lim, Thorax 2003 · CHA₂DS₂-VASc Lip, Chest 2010 · HAS-BLED Pisters, Chest 2010 · qSOFA Singer, JAMA 2016 · Wells DVT Lancet 1997, PE Thromb Haemost 2000 · Alvarado, Ann Emerg Med 1986 · Centor 1981, McIsaac 1998 · Child-Pugh, Br J Surg 1973 · NEWS2, Royal College of Physicians 2017 · Bishop 1964 · Braden, Nurs Res 1987 · Morse, Can J Aging 1989 · Naranjo, Clin Pharmacol Ther 1981.',
    note: `${EDUCATIONAL} Cut-offs and recommendations change with guidelines: check the current version. Morse cut-offs are editable because wards differ (original paper: 25 and 51; many wards use 25 and 45).`,
  },
  {
    id: 'lab-unit-converter', name: 'Lab unit converter (conventional ↔ SI)', type: 'calc', group: 'Lab values and reports',
    desc: 'Convert lab results between conventional and SI units for 30+ tests: creatinine, urea, bilirubin, Hb, calcium, vitamin D, T4, insulin.',
    keywords: ['creatinine mg/dl to umol/l', 'urea to bun', 'bilirubin conversion', 'haemoglobin g/dl to g/l', 'vitamin d ng/ml to nmol/l', 'lab unit converter',
      'si units clinical', 'calcium mg/dl to mmol/l', 'uric acid conversion', 'ferritin units', 't4 pmol/l to ng/dl', 'insulin uiu to pmol'],
    inputs: [
      S('test', 'Test', TESTS.map((t) => [t.id, `${t.name} (${t.conv} ↔ ${t.si})`])),
      N('value', 'Value', 1, { gt: 0, max: 1e9 }),
      S('dir', 'Direction', [['toSi', 'Conventional → SI'], ['toConv', 'SI → conventional']]),
    ],
    compute({ test, value, dir }) {
      const t = TEST_BY_ID[test];
      const toSi = dir === 'toSi';
      const { from, to, also } = convertLab(t, value, toSi);
      return {
        rows: [
          { label: 'Converted value', value: to.value, unit: to.unit },
          { label: 'You entered', value: from.value, unit: from.unit },
          { label: 'Factor used', value: `${toSi ? '×' : '÷'} ${t.factor}`, hint: t.hint },
          also && { label: 'Same value in', value: also.value, unit: also.unit },
        ],
        table: {
          head: ['Test', 'Conventional unit', 'SI unit', 'Conventional × factor = SI', 'SI × factor = conventional'],
          rows: factorRows(),
          caption: 'Conversion factors for every test',
        },
      };
    },
    formula: 'SI value = conventional value × factor; conventional = SI ÷ factor\nFactor = unit scaling ÷ molar mass, for example creatinine mg/dL → µmol/L: 10 ÷ 113.12 × 1000 = 88.4\nmEq/L = mmol/L × valence (sodium, potassium, chloride 1; calcium, magnesium 2)\nUrea (mg/dL) = BUN (mg/dL) × 2.14\nSources: SI conversion tables in the Tietz Textbook of Clinical Chemistry and the NEJM reference-values appendix; molar masses from IUPAC',
    note: `Educational conversion aid: use the units printed on your report. Assay-specific units (troponin, tumour markers, hormones reported in IU) are not converted, and reference intervals differ between laboratories and methods. ${EDUCATIONAL}`,
  },
  {
    id: 'haematology-calculator', name: 'Haematology calculator: MCV, retics, ANC, cell counts', type: 'calc', group: 'Lab values and reports',
    desc: 'MCV, MCH, MCHC, Mentzer index, reticulocyte index, ANC, corrected WBC and Neubauer counts for WBC, RBC and platelets.',
    keywords: ['mcv mch mchc calculator', 'mentzer index', 'reticulocyte index', 'absolute neutrophil count', 'anc calculator', 'corrected wbc nrbc',
      'neubauer chamber wbc count', 'rbc count formula', 'platelet count manual', 'cbc indices', 'hematology calculator', 'rpi'],
    inputs: [
      optional('hb', 'Haemoglobin', 13.5, 'g/dL', { min: 1, max: 30, help: 'Fill in what you have: each result needs only its own values' }),
      optional('hct', 'Haematocrit (PCV)', 40.5, '%', { min: 3, max: 80 }),
      optional('rbc', 'RBC count', 4.5, '×10⁶/µL', { min: 0.1, max: 12 }),
      optional('retic', 'Reticulocytes', 1.5, '%', { min: 0, max: 100 }),
      N('normhct', 'Normal haematocrit', 45, { unit: '%', min: 20, max: 60, help: 'About 45 for men and 40 for women: used for the reticulocyte correction' }),
      optional('wbc', 'WBC count', 7.5, '×10³/µL', { min: 0, max: 1500 }),
      optional('seg', 'Segmented neutrophils', 55, '%', { min: 0, max: 100 }),
      optional('band', 'Band neutrophils', 3, '%', { min: 0, max: 100 }),
      optional('lymph', 'Lymphocytes', 32, '%', { min: 0, max: 100 }),
      optional('nrbc', 'Nucleated RBCs', 0, 'per 100 WBC', { min: 0, max: 10000 }),
      I('count', 'Cells counted in the chamber', 150, { min: 0, max: 1e6, optional: true }),
      S('cell', 'Chamber count type', [['wbc', 'WBC (4 corner squares, 1:20)'], ['rbc', 'RBC (5 small squares, 1:200)'], ['plt', 'Platelets (central 1 mm², 1:20)'], ['custom', 'Custom area and dilution']]),
      optional('area', 'Area counted (custom)', null, 'mm²', { gt: 0, max: 100 }),
      optional('df', 'Dilution factor (custom)', null, '×', { gt: 0, max: 1e6 }),
      N('depth', 'Chamber depth', 0.1, { unit: 'mm', gt: 0, max: 1 }),
    ],
    compute({ hb, hct, rbc, retic, normhct, wbc, seg, band, lymph, nrbc, count, cell, area, df, depth }) {
      if ((seg ?? 0) + (band ?? 0) + (lymph ?? 0) > 100) fail('The differential percentages add up to more than 100%');
      const mcv = have(hct, rbc) ? round(haem.mcv(hct, rbc), 1) : null;
      const mch = have(hb, rbc) ? round(haem.mch(hb, rbc), 1) : null;
      const mchc = have(hb, hct) ? round(haem.mchc(hb, hct), 1) : null;
      const mentzer = mcv != null ? round(haem.mentzer(mcv, rbc), 1) : null;
      const three = have(hb, hct) ? haem.ruleOfThree(hb, hct) : null;
      const rows = [
        mcv != null && { label: 'MCV', value: mcv, unit: 'fL', hint: haem.mcvClass(mcv) },
        mch != null && { label: 'MCH', value: mch, unit: 'pg', hint: haem.mchClass(mch) },
        mchc != null && { label: 'MCHC', value: mchc, unit: 'g/dL', hint: haem.mchcClass(mchc) },
        mentzer != null && { label: 'Mentzer index (MCV ÷ RBC)', value: mentzer, hint: haem.mentzerClass(mentzer, mcv) },
        three && { label: 'Rule of three (3 × Hb)', value: round(three.expected, 1), hint: `Hct ${hct}% ${three.agrees ? 'agrees with it (within 3)' : 'is more than 3 away: check the sample or the indices'}` },
      ];
      if (have(retic, hct)) {
        const corrected = haem.correctedRetic(retic, hct, normhct);
        const days = haem.maturationDays(hct);
        rows.push(
          { label: 'Corrected reticulocyte count', value: round(corrected, 2), unit: '%', hint: `${retic}% × Hct ${hct} ÷ normal Hct ${normhct}` },
          { label: 'Reticulocyte production index', value: round(corrected / days, 2), hint: `Corrected count ÷ maturation time of ${days} ${days === 1 ? 'day' : 'days'}. In anaemia, below 2 suggests an inadequate marrow response` },
          rbc != null && { label: 'Absolute reticulocyte count', value: round(haem.absoluteRetic(retic, rbc), 1), unit: '×10⁹/L', hint: 'Usual range about 25–75' },
        );
      }
      if (wbc != null) {
        const adjusted = nrbc ? haem.correctedWbc(wbc, nrbc) : wbc;
        const anc = round(haem.absoluteCount(adjusted, (seg ?? 0) + (band ?? 0)), 3);
        rows.push(
          nrbc != null && { label: 'WBC corrected for nucleated RBCs', value: round(adjusted, 2), unit: '×10³/µL' },
          (seg != null || band != null) && { label: 'Absolute neutrophil count (ANC)', value: anc, unit: '×10³/µL', hint: haem.neutropeniaGrade(anc) },
          lymph != null && { label: 'Absolute lymphocyte count', value: round(haem.absoluteCount(adjusted, lymph), 3), unit: '×10³/µL' },
        );
      }
      if (count != null) {
        const preset = haem.CHAMBERS[cell];
        const [counted, dilution] = preset ? [preset.area, preset.dilution] : [area, df];
        if (!have(counted, dilution)) fail('For a custom count, enter the area counted and the dilution factor');
        const { name, unit, per } = preset ?? haem.CUSTOM_CHAMBER;
        const perMicrolitre = haem.chamberCount(count, dilution, counted, depth);
        rows.push(
          { label: `${name} chamber count`, value: round(perMicrolitre), unit: 'cells/µL', fmt: 'int', hint: `${count} counted × ${dilution} ÷ (${counted} mm² × ${depth} mm)` },
          { label: `${name} count in usual units`, value: round(perMicrolitre / per, 2), unit },
        );
      }
      if (!rows.some(Boolean)) fail('Enter the values for at least one calculation, such as Hb, Hct and RBC for the red-cell indices');
      return rows;
    },
    formula: 'MCV (fL) = Hct × 10 ÷ RBC; MCH (pg) = Hb × 10 ÷ RBC; MCHC (g/dL) = Hb × 100 ÷ Hct; Mentzer index = MCV ÷ RBC\nCorrected retic % = retic % × Hct ÷ normal Hct; RPI = corrected % ÷ maturation days (Hct above 35%: 1.0; 26–35%: 1.5; 16–25%: 2.0; 15% or less: 2.5)\nANC = WBC × (segmented + band %) ÷ 100; WBC corrected for NRBC = WBC × 100 ÷ (100 + NRBC per 100 WBC); ANC uses the corrected WBC\nNeubauer count (cells/µL) = cells counted × dilution ÷ (area counted in mm² × depth in mm): WBC 4 mm², 1:20 (× 50); RBC 0.2 mm², 1:200 (× 10,000); platelets 1 mm², 1:20 (× 200)\nSources: Dacie and Lewis, Practical Haematology; Mentzer, Lancet 1973; Hoffbrand, Essential Haematology',
    note: `Cut-offs: MCV 80–100 fL, MCH 27–32 pg, MCHC 32–36 g/dL; neutropenia mild 1.0–1.5, moderate 0.5–1.0, severe below 0.5 ×10³/µL. Reference limits depend on the laboratory, age and sex. The Mentzer index only screens microcytic samples and does not replace iron studies or haemoglobin electrophoresis. ${EDUCATIONAL}`,
  },
  {
    id: 'lab-derived-indices', name: 'Derived lab indices: LDL, HOMA-IR, FIB-4, INR', type: 'calc', group: 'Lab values and reports',
    desc: 'LDL by Friedewald and Sampson, non-HDL, HOMA-IR, QUICKI, FIB-4, APRI, De Ritis ratio, INR from PT, transferrin saturation.',
    keywords: ['ldl calculator friedewald', 'ldl cholesterol calculation', 'non hdl cholesterol', 'homa ir calculator', 'quicki index', 'fib 4 index', 'apri score',
      'inr calculation', 'de ritis ratio', 'transferrin saturation', 'lipid profile calculator', 'insulin resistance calculator'],
    inputs: [
      optional('tc', 'Total cholesterol', 200, 'mg/dL', { min: 20, max: 1500, help: 'Fill in what you have: each index needs only its own values' }),
      optional('hdl', 'HDL cholesterol', 45, 'mg/dL', { min: 5, max: 300 }),
      optional('tg', 'Triglycerides', 160, 'mg/dL', { min: 10, max: 10000 }),
      optional('glu', 'Fasting glucose', 95, 'mg/dL', { min: 20, max: 1000 }),
      optional('ins', 'Fasting insulin', 10, 'µIU/mL', { min: 0.5, max: 1000 }),
      I('age', 'Age', 45, { unit: 'years', min: 1, max: 120, optional: true }),
      optional('ast', 'AST (SGOT)', 35, 'U/L', { gt: 0, max: 20000 }),
      optional('alt', 'ALT (SGPT)', 40, 'U/L', { gt: 0, max: 20000 }),
      optional('plt', 'Platelet count', 220, '×10⁹/L', { gt: 0, max: 3000 }),
      optional('uln', 'AST upper limit of normal', 40, 'U/L', { gt: 0, max: 1000 }),
      optional('pt', 'Patient prothrombin time', 14, 's', { gt: 0, max: 300 }),
      optional('mnpt', 'Mean normal prothrombin time', 12, 's', { gt: 0, max: 100 }),
      N('isi', 'ISI of the thromboplastin', 1, { gt: 0, max: 5, help: 'International sensitivity index printed on the reagent; 1 gives the plain ratio' }),
      optional('iron', 'Serum iron', 90, 'µg/dL', { min: 0, max: 1000 }),
      optional('tibc', 'Total iron-binding capacity (TIBC)', 330, 'µg/dL', { gt: 0, max: 2000 }),
    ],
    compute({ tc, hdl, tg, glu, ins, age, ast, alt, plt, uln, pt, mnpt, isi, iron, tibc }) {
      const rows = [];
      const missing = [];
      const section = (name, ready, build) => (ready ? rows.push(...build()) : missing.push(name));
      section('lipid indices', have(tc, hdl, tg), () => {
        const [friedewald, sampson] = [idx.friedewald(tc, hdl, tg), idx.sampson(tc, hdl, tg)].map((x) => round(x, 1));
        const aip = round(idx.aip(tg, hdl), 2);
        return [
          { label: 'LDL cholesterol (Friedewald)', value: friedewald, unit: 'mg/dL', hint: idx.ldlNote(friedewald, tg, 400) },
          { label: 'LDL cholesterol (Sampson)', value: sampson, unit: 'mg/dL', hint: idx.ldlNote(sampson, tg, 800) },
          { label: 'VLDL cholesterol', value: round(tg / 5, 1), unit: 'mg/dL' },
          { label: 'Non-HDL cholesterol', value: round(tc - hdl, 1), unit: 'mg/dL' },
          { label: 'Total cholesterol : HDL', value: round(tc / hdl, 2), hint: 'Desirable below 5' },
          { label: 'Triglycerides : HDL (mg/dL ratio)', value: round(tg / hdl, 2) },
          { label: 'Atherogenic index of plasma', value: aip, hint: idx.aipClass(aip) },
        ];
      });
      section('HOMA-IR, HOMA-β and QUICKI', have(glu, ins), () => [
        { label: 'HOMA-IR', value: round(idx.homaIr(glu, ins), 2), hint: 'Above about 2.5 suggests insulin resistance; cut-offs vary with the population and assay' },
        glu > 63
          ? { label: 'HOMA-β', value: round(idx.homaBeta(glu, ins), 1), unit: '%', hint: '100% is the reference for a healthy young adult' }
          : { label: 'HOMA-β', value: 'Not defined', hint: 'It needs a fasting glucose above 63 mg/dL' },
        { label: 'QUICKI', value: round(idx.quicki(glu, ins), 3), hint: 'Lower values mean more insulin resistance; a research index with no clinical cut-off' },
      ]);
      section('FIB-4', have(age, ast, alt, plt), () => {
        const fib4 = round(idx.fib4(age, ast, alt, plt), 2);
        return [{ label: 'FIB-4', value: fib4, hint: idx.fib4Class(fib4, age) }];
      });
      section('APRI', have(ast, uln, plt), () => {
        const apri = round(idx.apri(ast, uln, plt), 2);
        return [{ label: 'APRI', value: apri, hint: idx.apriClass(apri) }];
      });
      section('De Ritis ratio', have(ast, alt), () => {
        const ratio = round(ast / alt, 2);
        return [{ label: 'De Ritis ratio (AST ÷ ALT)', value: ratio, hint: idx.deRitisClass(ratio) }];
      });
      section('INR', have(pt, mnpt), () => [
        { label: 'INR', value: round(idx.inr(pt, mnpt, isi), 2), hint: 'About 0.8–1.2 when not on anticoagulants' },
      ]);
      section('transferrin saturation', have(iron, tibc), () => {
        const tsat = round(idx.transferrinSaturation(iron, tibc), 1);
        return [{ label: 'Transferrin saturation', value: tsat, unit: '%', hint: idx.tsatClass(tsat) }];
      });
      if (!rows.length) fail('Enter the values for at least one index, for example total cholesterol, HDL and triglycerides');
      return { rows, note: missing.length ? `Not calculated, because values are missing: ${missing.join(', ')}.` : undefined };
    },
    formula: 'LDL (Friedewald) = TC − HDL − TG ÷ 5, not valid above TG 400 mg/dL\nLDL (Sampson) = TC ÷ 0.948 − HDL ÷ 0.971 − (TG ÷ 8.56 + TG × non-HDL ÷ 2140 − TG² ÷ 16100) − 9.44, validated up to TG 800 mg/dL\nVLDL = TG ÷ 5; non-HDL = TC − HDL; AIP = log₁₀(TG ÷ HDL) with both in mmol/L (mg/dL ÷ 88.57 for TG, ÷ 38.67 for HDL)\nHOMA-IR = glucose (mg/dL) × insulin (µIU/mL) ÷ 405; HOMA-β = 360 × insulin ÷ (glucose − 63); QUICKI = 1 ÷ (log₁₀ insulin + log₁₀ glucose)\nFIB-4 = age × AST ÷ (platelets × √ALT); APRI = (AST ÷ ULN) ÷ platelets × 100; De Ritis = AST ÷ ALT\nINR = (PT ÷ mean normal PT)^ISI; transferrin saturation = iron ÷ TIBC × 100\nSources: Friedewald, Clin Chem 1972; Sampson, JAMA Cardiol 2020; Dobiásová, Clin Biochem 2001; Matthews, Diabetologia 1985; Katz, JCEM 2000; Sterling, Hepatology 2006; Wai, Hepatology 2003',
    note: `Lipids are in mg/dL (use the lab unit converter for mmol/L). Friedewald fails above triglycerides of 400 mg/dL, and reference limits are lab-specific. FIB-4 is validated in chronic liver disease, not acute illness. ${EDUCATIONAL}`,
  },
  {
    id: 'abg-interpreter', name: 'Blood gas (ABG) interpreter', type: 'calc', group: 'Blood gases and respiration',
    desc: 'Interpret a blood gas: acid–base disorder, expected compensation, anion gap, delta ratio, A–a gradient and PaO₂/FiO₂.',
    keywords: ['abg interpretation', 'arterial blood gas calculator', 'acid base calculator', 'winters formula', 'delta ratio', 'a-a gradient', 'p/f ratio',
      'metabolic acidosis compensation', 'henderson hasselbalch', 'respiratory acidosis', 'anion gap abg'],
    inputs: [
      N('ph', 'pH', 7.28, { min: 6.8, max: 7.8 }),
      N('paco2', 'PaCO₂', 30, { unit: 'mmHg', min: 5, max: 150 }),
      N('hco3', 'HCO₃⁻', 14, { unit: 'mmol/L', min: 2, max: 60 }),
      optional('pao2', 'PaO₂', 100, 'mmHg', { min: 20, max: 600 }),
      N('fio2', 'FiO₂', 21, { unit: '%', min: 21, max: 100, help: '21% is room air' }),
      optional('na', 'Sodium', 140, 'mmol/L', { min: 90, max: 190 }),
      optional('cl', 'Chloride', 104, 'mmol/L', { min: 50, max: 150 }),
      optional('alb', 'Albumin', 4, 'g/dL', { min: 0.5, max: 6 }),
      I('age', 'Age', 40, { unit: 'years', min: 1, max: 110 }),
      N('patm', 'Barometric pressure', 760, { unit: 'mmHg', min: 400, max: 800, help: '760 at sea level' }),
      optional('hb', 'Haemoglobin', 12, 'g/dL', { min: 1, max: 25 }),
      optional('sao2', 'SaO₂', 97, '%', { min: 1, max: 100 }),
    ],
    compute({ ph, paco2, hco3, pao2, fio2, na, cl, alb, age, patm, hb, sao2 }) {
      const { kinds, label } = gas.classify(ph, paco2, hco3);
      const calculated = gas.hendersonHasselbalch(hco3, paco2);
      const off = round(Math.abs(calculated - ph), 2);
      const comp = kinds.length === 1 ? gas.compensation(kinds[0], paco2, hco3) : null;
      const gap = have(na, cl) ? round(na - cl - hco3, 1) : null;
      const corrected = gap != null && alb != null ? round(gas.correctedGap(gap, alb), 1) : null;
      const delta = gap != null ? gas.deltaRatio(corrected ?? gap, hco3) : null;
      const rows = [
        { label: 'Acid–base disorder', value: label, hint: `pH ${ph}, PaCO₂ ${paco2} mmHg, HCO₃ ${hco3} mmol/L` },
        { label: 'pH class', value: gas.phClass(ph), hint: 'Normal range 7.35–7.45' },
        { label: 'pH from Henderson–Hasselbalch', value: round(calculated, 2), fmt: 2, hint: off <= 0.03 ? 'Agrees with the measured pH (within 0.03)' : `Differs from the measured pH by ${off}: re-check the values or the sample` },
      ];
      if (comp) rows.push({ label: 'Expected compensation', value: comp.expected, unit: comp.unit, hint: comp.rule }, { label: 'Compensation', value: comp.verdict });
      else if (kinds.length > 1) rows.push({ label: 'Compensation', value: 'Not assessed: more than one primary disorder' });
      if (gap != null) {
        rows.push({ label: 'Anion gap', value: gap, unit: 'mmol/L', hint: gas.gapClass(gap) });
        if (corrected != null) rows.push({ label: 'Albumin-corrected anion gap', value: corrected, unit: 'mmol/L', hint: gas.gapClass(corrected) });
        rows.push(delta != null
          ? { label: 'Delta ratio', value: delta, hint: gas.deltaMeaning(delta) }
          : { label: 'Delta ratio', value: 'Not applicable', hint: 'It needs a raised anion gap (above 12) and an HCO₃ below 24' });
      }
      if (pao2 != null) {
        const alveolar = gas.alveolarO2(fio2, patm, paco2);
        const limit = round(gas.expectedAaGradient(age), 1);
        const aa = round(alveolar - pao2, 1);
        if (alveolar > 0) {
          const hint = aa < 0 ? 'Negative: check PaO₂, FiO₂ and PaCO₂'
            : fio2 > 21 ? `The age-based limit (${limit} mmHg) applies on room air only`
              : aa > limit ? `Above the expected ${limit} mmHg for age ${age}` : `Within the expected ${limit} mmHg (age ÷ 4 + 4)`;
          rows.push({ label: 'Alveolar PAO₂', value: round(alveolar, 1), unit: 'mmHg' }, { label: 'A–a gradient', value: aa, unit: 'mmHg', hint });
        } else rows.push({ label: 'A–a gradient', value: 'Not calculable', hint: 'PaCO₂ is too high for this FiO₂ and pressure' });
        const pf = gas.pfRatio(pao2, fio2);
        rows.push({ label: 'PaO₂/FiO₂ ratio', value: pf, fmt: 'int', hint: gas.berlinClass(pf) });
      }
      if (have(hb, sao2)) {
        rows.push({ label: 'Arterial oxygen content (CaO₂)', value: round(gas.oxygenContent(hb, sao2, pao2 ?? 0), 1), unit: 'mL O₂/dL', hint: pao2 != null ? 'Haemoglobin-bound plus dissolved oxygen' : 'Haemoglobin-bound only: PaO₂ not entered' });
      }
      return rows;
    },
    formula: 'pH = 6.1 + log₁₀(HCO₃ ÷ (0.03 × PaCO₂))\nMetabolic acidosis: expected PaCO₂ = 1.5 × HCO₃ + 8 (± 2), Winter\'s formula; metabolic alkalosis: PaCO₂ rises about 0.7 mmHg per 1 mmol/L rise in HCO₃\nRespiratory acidosis: HCO₃ rises 1 (acute) or 3.5 (chronic) per 10 mmHg rise in PaCO₂; respiratory alkalosis: HCO₃ falls 2 (acute) or 4–5 (chronic) per 10 mmHg fall\nAnion gap = Na − Cl − HCO₃; corrected gap = gap + 2.5 × (4 − albumin g/dL); delta ratio = (gap − 12) ÷ (24 − HCO₃)\nPAO₂ = FiO₂ × (Patm − 47) − PaCO₂ ÷ 0.8; A–a gradient = PAO₂ − PaO₂; expected on room air = age ÷ 4 + 4; P/F = PaO₂ ÷ FiO₂\nCaO₂ = 1.34 × Hb × SaO₂ + 0.003 × PaO₂\nSources: Harrison\'s Principles of Internal Medicine; Marino, The ICU Book; ARDS Definition Task Force, JAMA 2012',
    note: `Cut-offs used: pH 7.35–7.45, PaCO₂ 35–45 mmHg, HCO₃ 22–26 mmol/L. The compensation rules are averages with tolerances (± 2 mmHg or mmol/L; ± 5 mmHg in metabolic alkalosis); the expected A–a gradient is for adults on room air. Berlin P/F classes also need acute onset, bilateral opacities and PEEP of 5 cmH₂O or more. Interpret with the clinical picture, trends and a validated analyser report. ${EDUCATIONAL}`,
  },
  {
    id: 'disease-frequency-measures', name: 'Disease frequency and mortality measures', type: 'calc', group: 'Public health and epidemiology',
    desc: 'Prevalence, incidence proportion and rate, attack rate, secondary attack rate, case fatality and proportional mortality, with 95% CI.',
    keywords: ['prevalence calculator', 'incidence rate', 'attack rate', 'secondary attack rate', 'case fatality rate', 'proportional mortality', 'person years',
      'epidemiology formulas', 'psm calculator', 'cumulative incidence', 'prevalence incidence duration', 'community medicine'],
    inputs: [
      S('mode', 'Measure', [['prevalence', 'Prevalence'], ['risk', 'Cumulative incidence (risk)'], ['rate', 'Incidence rate'], ['attack', 'Attack rate and secondary attack rate'],
        ['fatality', 'Case fatality and proportional mortality'], ['duration', 'Prevalence from incidence × duration']]),
      I('cases', 'Cases', 45, { min: 0, max: 1e9, help: 'Existing cases (prevalence), new cases (risk, rate), ill persons (attack rate) or cases of the disease (case fatality)' }),
      I('pop', 'Population or persons at risk', 1500, { gt: 0, max: 1e12, help: 'Prevalence, risk and attack rate' }),
      N('persontime', 'Person-time', 12000, { unit: 'person-years', gt: 0, max: 1e12, help: 'Incidence rate and prevalence from incidence × duration' }),
      I('deaths', 'Deaths from the disease', 5, { min: 0, max: 1e9, help: 'Case fatality and proportional mortality' }),
      I('total', 'Deaths from all causes', 100, { gt: 0, max: 1e9, help: 'Denominator of proportional mortality' }),
      I('contacts', 'Susceptible contacts', 40, { gt: 0, max: 1e9, help: 'Secondary attack rate' }),
      I('secondary', 'Secondary cases', 6, { min: 0, max: 1e9, help: 'Secondary attack rate' }),
      N('duration', 'Mean duration of the disease', 4, { unit: 'years', gt: 0, max: 1000, help: 'Prevalence from incidence × duration' }),
      S('scale', 'Per', [['100', '100'], ['1000', '1,000'], ['10000', '10,000'], ['100000', '100,000']], '1000'),
    ],
    compute: ({ mode, ...values }) => frequencyRows(mode, values),
    formula: 'Prevalence = existing cases ÷ population; cumulative incidence (risk) = new cases ÷ persons at risk at the start; incidence rate = new cases ÷ person-time\nAttack rate = ill ÷ exposed × 100; secondary attack rate = secondary cases ÷ susceptible contacts × 100\nCase fatality = deaths ÷ cases × 100; proportional mortality = deaths from a cause ÷ all deaths × 100\nP ≈ I × D when the disease is rare; exactly P ÷ (1 − P) = I × D\n95% CI: Wilson score interval for proportions; rate × exp(± 1.96 ÷ √cases) for rates (exact Poisson upper limit when there are no cases)\nSources: Park\'s Textbook of Preventive and Social Medicine; Gordis, Epidemiology; WHO, Principles of Epidemiology',
    note: `Attack rates, case fatality and proportional mortality are always shown as %, whatever "Per" says. Real surveillance needs case definitions, time and place, and age adjustment. ${EDUCATIONAL}`,
  },
];
