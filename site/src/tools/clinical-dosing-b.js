import { fail, round, parseList } from '../core/kit.js';
import { N, I, S, TA } from '../lib/inputs.js';
import { need, sig, ANAESTHETICS, localAnaesthetic } from '../lib/clinical-dosing-drugs.js';
import { KATZ, HILLIER, WATER, NORMAL_SALINE, HYPERTONIC_SALINE, UREA_PER_BUN, correctedSodium, osmolality, deficit, sodiumChangePerLitre, fena } from '../lib/clinical-dosing-electrolytes.js';
import { FLOW_CLASSES, flowIndex, flowTable, carrIndex, hausnerRatio, reposeAngle, porosity, WEIGHT_LIMITS, weightVariation, friability, friabilityPasses } from '../lib/clinical-dosing-qc.js';
import { estimateWeight, airway, hypotension, medianSystolic, doseFractions, bsa, ADULT_BSA } from '../lib/clinical-dosing-paeds.js';

const WATER_GROUPS = [['man', 'Adult man (0.6)'], ['woman', 'Adult woman (0.5)'], ['oldman', 'Older man (0.5)'], ['oldwoman', 'Older woman (0.45)'], ['child', 'Child (0.6)']];
const DEFICIT_BASIS = [['katz', 'Sodium corrected for glucose (Katz)'], ['hillier', 'Sodium corrected for glucose (Hillier)'], ['measured', 'Measured sodium']];
const SAMPLE_WEIGHTS = '598, 604, 611, 590, 607, 595, 602, 636, 593, 606, 599, 612, 587, 603, 597, 615, 594, 608, 600, 601';
const EPINEPHRINE = [['auto', 'As in the drug chosen'], ['none', 'No epinephrine'], ['50000', '1 : 50,000'], ['80000', '1 : 80,000'], ['100000', '1 : 100,000'], ['200000', '1 : 200,000']];

const verdict = (pass) => (pass ? 'PASS' : 'FAIL');

export default [
  {
    id: 'electrolyte-osmolality-calculator', name: 'Sodium, osmolality and fluid deficit calculator', type: 'calc', group: 'Fluids and electrolytes',
    desc: 'Corrected sodium for glucose, calculated osmolality and gap, free-water deficit, sodium deficit, FENa and BUN:creatinine ratio.',
    keywords: ['corrected sodium calculator', 'osmolality calculator', 'osmolar gap', 'free water deficit', 'sodium deficit', 'fena calculator', 'hyponatremia correction', 'hypernatremia', 'serum osmolality formula', 'bun creatinine ratio', 'hyperglycemia sodium', 'sodium correction for glucose'],
    inputs: [
      N('na', 'Serum sodium', 128, { unit: 'mmol/L', min: 80, max: 200 }),
      N('glucose', 'Blood glucose', 500, { unit: 'mg/dL', min: 20, max: 2000 }),
      N('bun', 'Blood urea nitrogen (BUN) or blood urea', 28, { unit: 'mg/dL', min: 1, max: 650, help: 'Indian labs usually report blood urea: choose that below and it is divided by 2.14' }),
      S('bunu', 'The value above is', [['bun', 'BUN'], ['urea', 'Blood urea']]),
      N('cr', 'Serum creatinine', 1.2, { unit: 'mg/dL', min: 0.1, max: 25 }),
      N('measured', 'Measured osmolality (optional)', null, { unit: 'mOsm/kg', optional: true, min: 100, max: 1500, help: 'Gives the osmolar gap' }),
      N('ethanol', 'Blood ethanol (optional)', null, { unit: 'mg/dL', optional: true, min: 0, max: 1000 }),
      N('wt', 'Body weight', 60, { unit: 'kg', min: 1, max: 300 }),
      S('tbw', 'Total body water as a fraction of weight', WATER_GROUPS),
      N('target', 'Target sodium', 140, { unit: 'mmol/L', min: 100, max: 160 }),
      S('basis', 'Deficits are worked out from', DEFICIT_BASIS),
      N('una', 'Urine sodium (optional)', null, { unit: 'mmol/L', optional: true, min: 0, max: 400, help: 'FENa needs the urine sodium and creatinine' }),
      N('ucr', 'Urine creatinine (optional)', null, { unit: 'mg/dL', optional: true, gt: 0, max: 1000 }),
    ],
    compute({ na, glucose, bun, bunu, cr, measured, ethanol, wt, tbw, target, basis, una, ucr }) {
      if ((una == null) !== (ucr == null)) fail('For FENa enter both the urine sodium and the urine creatinine, or leave both blank');
      const urea = bunu === 'urea' ? bun / UREA_PER_BUN : bun;
      const [katz, hillier] = [KATZ, HILLIER].map((factor) => correctedSodium(na, glucose, factor));
      const osm = osmolality({ na, glucose, bun: urea, ethanol: ethanol ?? 0 });
      const water = wt * WATER[tbw];
      const used = { katz, hillier, measured: na }[basis];
      const d = deficit({ na: used, target, tbw: water });
      const perLitre = (infusate) => `raises sodium by about ${round(sodiumChangePerLitre(infusate, used, water), 1)} mmol/L per litre`;
      const gap = measured == null ? null : measured - osm.calculated;
      const excretion = una == null ? null : fena({ una, ucr, na, cr });
      const ratio = urea / cr;
      const deficitRows = {
        water: () => [{ label: 'Free-water deficit', value: round(d.litres, 1), unit: 'L', hint: `TBW × (${round(used, 1)} ÷ ${target} − 1); lower sodium by no more than about 10 mmol/L a day` }],
        sodium: () => [
          { label: 'Sodium deficit', value: round(d.mmol), unit: 'mmol', fmt: 'int', hint: `TBW × (${target} − ${round(used, 1)}); never given at once: raise sodium by no more than 8 to 10 mmol/L in 24 h` },
          { label: 'The deficit as 0.9% saline', value: round(d.normalMl), unit: 'mL', fmt: 'int', hint: `${NORMAL_SALINE} mmol/L; ${perLitre(NORMAL_SALINE)}` },
          { label: 'The deficit as 3% saline', value: round(d.hypertonicMl), unit: 'mL', fmt: 'int', hint: `${HYPERTONIC_SALINE} mmol/L; ${perLitre(HYPERTONIC_SALINE)}` },
        ],
        none: () => [{ label: 'Sodium or water deficit', value: 'None: sodium is at the target' }],
      }[d.kind]();
      return [
        { label: 'Corrected sodium (Katz)', value: round(katz, 1), unit: 'mmol/L', hint: glucose > 100 ? '1.6 per 100 mg/dL of glucose above 100' : 'glucose is 100 mg/dL or less: nothing to correct' },
        { label: 'Corrected sodium (Hillier)', value: round(hillier, 1), unit: 'mmol/L', hint: '2.4 per 100 mg/dL; often preferred when glucose is above 400 mg/dL' },
        { label: 'Calculated osmolality', value: round(osm.calculated, 1), unit: 'mOsm/kg', hint: `usually 275 to 295${ethanol ? '; includes the ethanol' : ''}` },
        { label: 'Effective osmolality (tonicity)', value: round(osm.tonicity, 1), unit: 'mOsm/kg', hint: osm.tonicity < 275 ? 'low: hypotonic' : osm.tonicity > 295 ? 'high: hypertonic' : 'within the usual 275 to 295' },
        gap == null ? null : { label: 'Osmolar gap', value: round(gap, 1), unit: 'mOsm/kg', hint: gap > 10 ? 'raised (above 10): look for unmeasured osmoles such as methanol, ethylene glycol, isopropanol or mannitol' : 'not raised (10 or less)' },
        { label: 'Total body water', value: round(water, 1), unit: 'L', hint: `${round(wt, 1)} kg × ${WATER[tbw]}` },
        ...deficitRows,
        { label: 'BUN : creatinine ratio', value: round(ratio, 1), hint: ratio > 20 ? 'above 20 suggests a prerenal cause (dehydration, upper GI bleed)' : 'not above 20' },
        excretion == null ? null : { label: 'FENa', value: round(excretion, 2), fmt: 'pct', hint: excretion < 1 ? 'below 1% suggests a prerenal cause' : excretion > 2 ? 'above 2% suggests intrinsic renal injury such as ATN' : '1 to 2% is indeterminate' },
      ];
    },
    formula: 'Corrected Na = Na + factor × (glucose − 100) ÷ 100, with factor 1.6 (Katz) or 2.4 (Hillier); nothing is added at 100 mg/dL or less\nCalculated osmolality = 2 × Na + glucose ÷ 18 + BUN ÷ 2.8 (+ ethanol ÷ 3.7); effective osmolality (tonicity) = 2 × Na + glucose ÷ 18; osmolar gap = measured − calculated; BUN = blood urea ÷ 2.14\nTotal body water = weight × 0.6 (man or child), 0.5 (woman or older man) or 0.45 (older woman)\nFree-water deficit = TBW × (Na ÷ target − 1); sodium deficit = TBW × (target − Na)\nChange in sodium per litre = (infusate sodium − Na) ÷ (TBW + 1), with 154 mmol/L in 0.9% saline and 513 mmol/L in 3% saline\nFENa = (urine Na × plasma creatinine) ÷ (plasma Na × urine creatinine) × 100',
    note: 'Educational, not for patient care. Correction rates and fluid choice are clinical decisions: in chronic hyponatraemia a rise of more than 8 to 10 mmol/L in 24 h is unsafe. High glucose lowers the measured sodium, so the deficits use the corrected value unless you choose the measured one. FENa is unreliable on diuretics.',
  },
  {
    id: 'pharmaceutical-qc-calculator', name: 'Pharmaceutical QC: powder flow, weight variation, friability', type: 'calc', group: 'Pharmacy and pharmacokinetics',
    desc: 'Powder flow (Carr, Hausner, angle of repose), tablet weight-variation limits and friability with pass or fail verdicts.',
    keywords: ['carr index calculator', 'hausner ratio', 'angle of repose', 'powder flow properties', 'tablet weight variation', 'friability test calculator', 'tablet friability', 'bulk density tapped density', 'porosity of powder', 'ip usp weight variation limits', 'pharmaceutics practical', 'tablet qc'],
    inputs: [
      S('mode', 'Test', [['flow', 'Powder flow'], ['weight', 'Tablet weight variation'], ['friability', 'Friability']]),
      N('bulk', 'Bulk density', 0.52, { unit: 'g/mL', optional: true, gt: 0, max: 25, help: 'Powder flow' }),
      N('tapped', 'Tapped density', 0.64, { unit: 'g/mL', optional: true, gt: 0, max: 25, help: 'Powder flow: never below the bulk density' }),
      N('ttrue', 'True density (optional)', 1.45, { unit: 'g/mL', optional: true, gt: 0, max: 25, help: 'Powder flow: gives the porosity' }),
      N('height', 'Height of the powder cone (optional)', 3.2, { unit: 'cm', optional: true, gt: 0, max: 100, help: 'Powder flow: with the radius, gives the angle of repose' }),
      N('radius', 'Radius of the cone base (optional)', 4.5, { unit: 'cm', optional: true, gt: 0, max: 100 }),
      TA('weights', 'Tablet weights', SAMPLE_WEIGHTS, { required: false, maxLength: 1000, help: 'Weight variation: in mg, 20 tablets, separated by commas, spaces or new lines' }),
      S('pharm', 'Weight-variation limits', [['ip', 'IP / BP: 80 mg and 250 mg'], ['usp', 'USP classic table: 130 mg and 324 mg'], ['custom', 'Custom limit']]),
      N('custom', 'Custom limit (±)', 5, { unit: '%', optional: true, gt: 0, max: 50, help: 'Weight variation with the custom limit' }),
      N('w0', 'Weight before the test', 6.5, { unit: 'g', optional: true, gt: 0, max: 1e5, help: 'Friability' }),
      N('w1', 'Weight after the test', 6.46, { unit: 'g', optional: true, gt: 0, max: 1e5, help: 'Friability: tablets dusted off after 100 revolutions' }),
      N('flimit', 'Friability limit', 1, { unit: '%', gt: 0, max: 100, help: 'Friability: usually not more than 1%' }),
    ],
    compute({ mode, bulk, tapped, ttrue, height, radius, weights, pharm, custom, w0, w1, flimit }) {
      if (mode === 'weight') {
        const w = parseList(weights, { min: 2, label: 'Tablet weights' });
        if (w.length > 100) fail('Enter at most 100 tablet weights');
        if (w.some((x) => x <= 0)) fail('Tablet weights must be greater than 0');
        const r = weightVariation(w, pharm === 'custom' ? () => need(custom, 'the custom limit') : WEIGHT_LIMITS[pharm]);
        const status = (d) => (Math.abs(d) > 2 * r.limit + 1e-9 ? 'Beyond twice the limit' : Math.abs(d) > r.limit + 1e-9 ? 'Outside the limit' : 'Within the limit');
        return {
          rows: [
            { label: 'Result', value: verdict(r.pass), hint: `${r.outside} of ${r.n} outside ±${r.limit}%, ${r.beyond} beyond ±${2 * r.limit}%${r.n === 20 ? '' : `; the pharmacopoeial test uses 20 tablets, not ${r.n}`}` },
            { label: 'Average weight', value: round(r.mean, 2), unit: 'mg' },
            { label: 'Allowed deviation', value: `±${r.limit}%`, hint: 'chosen from the average weight' },
            { label: 'Standard deviation', value: round(r.sd, 2), unit: 'mg', hint: `RSD ${round((100 * r.sd) / r.mean, 2)}%` },
            { label: 'Tablets outside the limit', value: r.outside },
            { label: 'Tablets beyond twice the limit', value: r.beyond },
          ],
          table: { caption: 'Each tablet against the average', head: ['Tablet', 'Weight (mg)', 'Deviation (%)', 'Verdict'], rows: w.map((x, i) => [i + 1, x, round(r.dev[i], 2), status(r.dev[i])]) },
        };
      }
      if (mode === 'friability') {
        const [before, after] = [need(w0, 'the weight before the test'), need(w1, 'the weight after the test')];
        if (after > before) fail('The weight after the test cannot be more than the weight before it');
        const loss = friability(before, after);
        const pass = friabilityPasses(loss, flimit);
        return [
          { label: 'Weight loss (friability)', value: round(loss, 2), fmt: 'pct', hint: `${verdict(pass)}: ${pass ? 'within' : 'above'} the ${sig(flimit)}% limit` },
          { label: 'Result', value: verdict(pass), hint: 'also fail the batch if any tablet is cracked, split or broken' },
          { label: 'Weight lost', value: round(before - after, 4), unit: 'g' },
        ];
      }
      const [rb, rt] = [need(bulk, 'the bulk density'), need(tapped, 'the tapped density')];
      if (rt < rb) fail('The tapped density cannot be less than the bulk density');
      if (ttrue != null && ttrue < rb) fail('The true density cannot be less than the bulk density');
      if ((height == null) !== (radius == null)) fail('For the angle of repose enter both the height and the radius of the cone, or leave both blank');
      const [carr, hausner] = [carrIndex(rb, rt), hausnerRatio(rb, rt)];
      const angle = height == null ? null : reposeAngle(height, radius);
      const cls = [flowIndex('carr', carr), flowIndex('hausner', hausner), angle == null ? -1 : flowIndex('angle', angle)];
      return {
        rows: [
          { label: 'Carr’s compressibility index', value: round(carr, 1), fmt: 'pct', hint: `${FLOW_CLASSES[cls[0]]} flow` },
          { label: 'Hausner ratio', value: round(hausner, 2), hint: `${FLOW_CLASSES[cls[1]]} flow` },
          angle == null ? null : { label: 'Angle of repose', value: round(angle, 1), unit: '°', hint: `${FLOW_CLASSES[cls[2]]} flow` },
          ttrue == null ? null : { label: 'Porosity', value: round(porosity(rb, ttrue), 1), fmt: 'pct', hint: '(1 − bulk ÷ true density) × 100' },
        ],
        table: {
          caption: 'Flow scale (USP <1174>): upper limit of each class',
          head: ['Flow', 'Carr’s index (%)', 'Hausner ratio', 'Angle of repose (°)', 'Your powder'],
          rows: flowTable().map((r, i) => [...r, ['Carr', 'Hausner', 'Angle'].filter((_, j) => cls[j] === i).join(', ')]),
        },
      };
    },
    formula: 'Carr’s index = (tapped − bulk density) ÷ tapped density × 100; Hausner ratio = tapped ÷ bulk density; angle of repose = tan⁻¹(height ÷ radius); porosity = (1 − bulk ÷ true density) × 100\nFlow (USP <1174>): excellent Carr ≤ 10, Hausner 1.00–1.11, angle 25–30°; good 11–15, 1.12–1.18, 31–35; fair 16–20, 1.19–1.25, 36–40; passable 21–25, 1.26–1.34, 41–45; poor 26–31, 1.35–1.45, 46–55; very poor 32–37, 1.46–1.59, 56–65; very, very poor above these\nWeight variation of 20 tablets: pass if at most 2 differ from the average by more than the limit and none by more than twice it. IP and BP: 10% up to 80 mg, 7.5% above 80 and below 250 mg, 5% from 250 mg; classic USP table: 10% up to 130 mg, 7.5% up to 324 mg, 5% above\nFriability = (W₀ − W₁) ÷ W₀ × 100, after 100 revolutions (25 rpm for 4 min); usually not more than 1%',
    note: 'Educational. The limits are editable defaults: use the current pharmacopoeia and a validated SOP for real release testing.',
  },
  {
    id: 'paediatric-calculators', name: 'Paediatric estimates and dose rules', type: 'calc', group: 'Paediatrics and obstetrics',
    desc: 'Weight, ETT size and depth, minimum systolic BP by age, and Young, Clark, Fried, Cowling and BSA child-dose rules.',
    keywords: ['paediatric weight estimate', 'apls weight formula', 'ett size calculator', 'endotracheal tube size child', 'young’s rule', 'clark’s rule', 'fried’s rule', 'cowling’s rule', 'child dose from adult dose', 'bsa dose', 'weech formula', 'pals calculations'],
    inputs: [
      S('mode', 'Calculate', [['quick', 'Quick estimates from the age'], ['rules', 'Child dose from the adult dose']]),
      I('ageyr', 'Age', 5, { unit: 'years', min: 0, max: 16 }),
      I('agemo', 'and months', 0, { unit: 'months', min: 0, max: 11 }),
      S('formula', 'Weight formula', [['apls', 'APLS (UK)'], ['weech', 'Weech (Indian textbooks)']], 'weech'),
      N('wt', 'Weight', 18, { unit: 'kg', optional: true, min: 1, max: 150, help: 'Dose rules (Clark and BSA)' }),
      N('ht', 'Height', 108, { unit: 'cm', optional: true, min: 40, max: 200, help: 'Dose rules (BSA)' }),
      N('adult', 'Adult dose', 500, { unit: 'mg', optional: true, gt: 0, max: 1e6, help: 'Dose rules' }),
    ],
    compute({ mode, ageyr, agemo, formula, wt, ht, adult }) {
      const age = ageyr + agemo / 12;
      if (mode === 'quick') {
        const w = estimateWeight(formula, ageyr, agemo);
        const tube = airway(age);
        const infant = ageyr === 0;
        return [
          { label: 'Estimated weight', value: round(w, 1), unit: 'kg', hint: `${formula === 'apls' ? 'APLS' : 'Weech'} formula; weigh the child whenever possible` },
          infant ? { label: 'Endotracheal tube', value: 'Use an infant size chart', hint: 'the age formulas apply from 1 year' }
            : { label: 'Uncuffed tube (internal diameter)', value: round(tube.uncuffed, 2), unit: 'mm', hint: 'age ÷ 4 + 4; have a size above and below ready' },
          infant ? null : { label: 'Cuffed tube (internal diameter)', value: round(tube.cuffed, 2), unit: 'mm', hint: 'age ÷ 4 + 3.5' },
          infant ? null : { label: 'Oral tube depth at the lips', value: round(tube.depth, 1), unit: 'cm', hint: 'age ÷ 2 + 12, about 3 × the tube size' },
          { label: 'Hypotension: systolic below', value: hypotension(ageyr, agemo), unit: 'mmHg', hint: ageyr >= 1 && age < 10 ? '70 + 2 × age' : 'PALS: 60 in the first month, 70 to 1 year, 90 from 10 years' },
          infant ? null : { label: 'Median systolic pressure', value: round(medianSystolic(age), 1), unit: 'mmHg', hint: '90 + 2 × age' },
          { label: 'Fluid bolus (20 mL/kg)', value: round(20 * w), unit: 'mL', fmt: 'int', hint: `at ${round(w, 1)} kg` },
        ];
      }
      if (age === 0) fail('Enter the child’s age (at least 1 month)');
      const [weight, height, dose] = [need(wt, 'the weight'), need(ht, 'the height'), need(adult, 'the adult dose')];
      const rules = doseFractions({ years: ageyr, months: agemo, wt: weight, ht: height });
      return {
        rows: [
          { label: 'Dose by the BSA rule', value: sig(dose * rules[0].fraction), unit: 'mg', hint: `adult dose × BSA ÷ ${ADULT_BSA} m²` },
          { label: 'Body surface area', value: round(bsa(height, weight), 3), unit: 'm²', hint: 'Mosteller: √(height × weight ÷ 3600)' },
        ],
        table: {
          caption: `Child dose from an adult dose of ${sig(dose)} mg`,
          head: ['Rule', 'Basis', 'Fraction of the adult dose', 'Dose (mg)'],
          rows: rules.map((r) => [r.rule, r.basis, round(r.fraction, 3), sig(dose * r.fraction)]),
        },
      };
    },
    formula: 'Weight, APLS: birth 3.5 kg; 1–11 months 0.5 × months + 4; 1–5 years 2 × (age + 4); 6–12 years 3 × age + 7\nWeight, Weech: 3–11 months (months + 9) ÷ 2; 1–6 years 2 × age + 8; 7–12 years (7 × age − 5) ÷ 2\nTube (1 year or more): uncuffed age ÷ 4 + 4; cuffed age ÷ 4 + 3.5; oral depth age ÷ 2 + 12 cm\nSystolic pressure: hypotension below 60 (first month), 70 (to 1 year), 70 + 2 × age (1 to 10 years), 90 (from 10 years); median 90 + 2 × age\nDoses: Young adult × age ÷ (age + 12); Clark adult × weight ÷ 70; Fried adult × months ÷ 150 (under 2 years); Cowling adult × age at next birthday ÷ 24; BSA adult × BSA ÷ 1.73, BSA = √(height × weight ÷ 3600)',
    note: 'Age and weight rules are teaching tools and outdated for prescribing: use weight- or BSA-based formulary doses. Estimates never replace a measured weight; the weight formulas cover 0 to 12 years.',
  },
  {
    id: 'local-anaesthetic-max-dose', name: 'Local anaesthetic maximum dose and cartridge calculator', type: 'calc', group: 'Dental and oral health',
    desc: 'Maximum local anaesthetic dose by weight: mg per cartridge, number of cartridges and the epinephrine limit.',
    keywords: ['local anaesthetic max dose', 'lignocaine max dose', 'lidocaine maximum dose cartridges', 'articaine max dose', 'dental cartridge calculator', 'how many cartridges', 'epinephrine max dose dental', 'mg per cartridge', 'local anesthetic toxicity dose', '2% lignocaine adrenaline', 'anaesthesia dose', 'mrd'],
    inputs: [
      S('drug', 'Local anaesthetic', [...Object.entries(ANAESTHETICS).map(([id, a]) => [id, a.name]), ['custom', 'Custom (enter the strength and limits below)']]),
      N('wt', 'Patient weight', 60, { unit: 'kg', min: 5, max: 200 }),
      N('cart', 'Cartridge volume', 1.8, { unit: 'mL', gt: 0, max: 50 }),
      N('pct', 'Strength (optional)', null, { unit: '%', optional: true, gt: 0, max: 100, help: 'Blank takes the drug chosen; a custom drug needs it' }),
      N('mgkg', 'Maximum dose per kg (optional)', null, { unit: 'mg/kg', optional: true, gt: 0, max: 100, help: 'Blank takes the drug chosen; a custom drug needs it' }),
      N('cap', 'Absolute ceiling (optional)', null, { unit: 'mg', optional: true, gt: 0, max: 5000, help: 'Blank takes the drug chosen; for a custom drug, none' }),
      S('epi', 'Epinephrine (adrenaline) dilution', EPINEPHRINE),
      N('epimax', 'Epinephrine ceiling', 0.2, { unit: 'mg', gt: 0, max: 5, help: '0.2 mg for a healthy adult; 0.04 mg for a patient with heart disease' }),
    ],
    compute({ drug, wt, cart, pct, mgkg, cap, epi, epimax }) {
      const preset = ANAESTHETICS[drug] ?? {};
      const dilution = epi === 'auto' ? preset.epi ?? 0 : epi === 'none' ? 0 : Number(epi);
      const r = localAnaesthetic({
        pct: need(pct ?? preset.pct, 'the strength (%) of the solution'),
        mgkg: need(mgkg ?? preset.mgkg, 'the maximum dose in mg/kg'),
        cap: cap ?? preset.cap ?? Infinity,
        wt, cart, epi: dilution, epimax,
      });
      return [
        { label: 'Whole cartridges allowed', value: r.whole, hint: `${round(r.carts, 2)} before rounding down; limited by: ${r.limit.toLowerCase()}` },
        { label: 'Maximum dose', value: round(r.maxMg, 1), unit: 'mg', hint: `${round(r.byWeight, 1)} mg by weight${cap ?? preset.cap ? `, ceiling ${sig(cap ?? preset.cap)} mg` : ''}` },
        { label: 'Maximum volume', value: round(r.maxMl, 1), unit: 'mL' },
        { label: 'Concentration', value: sig(r.mgPerMl), unit: 'mg/mL' },
        { label: 'Drug per cartridge', value: round(r.mgPerCart, 2), unit: 'mg', hint: `${sig(cart)} mL cartridge` },
        dilution ? { label: 'Epinephrine per cartridge', value: round(r.epiPerCart, 4), unit: 'mg', hint: `1 : ${dilution.toLocaleString('en-US')} is ${sig(1000 / dilution)} mg/mL` } : null,
        dilution ? { label: 'Cartridges allowed by the epinephrine ceiling', value: round(r.cartsByEpi, 1), hint: `${sig(epimax)} mg ÷ ${round(r.epiPerCart, 4)} mg` } : null,
      ];
    },
    formula: 'Concentration (mg/mL) = % × 10, so 2% is 20 mg/mL; drug per cartridge = mg/mL × cartridge volume\nMaximum dose = the smaller of (mg/kg × weight) and the absolute ceiling; cartridges = maximum dose ÷ drug per cartridge, rounded down\nEpinephrine per mL = 1000 ÷ dilution, so 1 : 100,000 is 0.01 mg/mL and a 1.8 mL cartridge holds 0.018 mg; cartridges by the ceiling = ceiling ÷ epinephrine per cartridge\nDefault limits (editable): lidocaine with epinephrine 7 mg/kg to 500 mg, plain 4.4 mg/kg to 300 mg; articaine 7 mg/kg to 500 mg; mepivacaine 6.6 mg/kg to 400 mg; prilocaine 8 mg/kg to 600 mg; bupivacaine 1.3 mg/kg to 90 mg',
    note: 'Educational estimate. Maximum doses differ between sources and are lower for children, older and medically compromised patients: follow the drug monograph. The epinephrine ceiling is usually 0.2 mg, and 0.04 mg for a patient with heart disease.',
  },
];
