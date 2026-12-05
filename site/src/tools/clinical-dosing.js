import { round } from '../core/kit.js';
import { N, I, S } from '../lib/inputs.js';
import { need, sig, hoursText, clockAfter, scaleMass, DOSE_UNITS, MAX_PUMP_RATE, MIN_PUMP_RATE, infusion, convertDrugUnit, desiredOverHave, reconstitution, ratioStrength } from '../lib/clinical-dosing-drugs.js';
import { maintenance, deficitPlan, newbornFluid, burns, ORS, NEWBORN_ML_PER_KG, CHILD_MAX_KG } from '../lib/clinical-dosing-fluids.js';
import { kinetics, ivBolus, ivInfusion, oralDose, multipleDose, regimen, doseDesign, niceStep, profile, STEADY_STATE_HALF_LIVES } from '../lib/clinical-dosing-pk.js';

const AMOUNT_UNITS = [['mg', 'mg'], ['mcg', 'mcg (µg)'], ['g', 'g'], ['units', 'units (IU)']];
const STOCK_UNITS = [...AMOUNT_UNITS, ['mEq', 'mEq']];
const DROP_FACTORS = [['60', '60 gtt/mL (micro-drip)'], ['20', '20 gtt/mL (macro-drip)'], ['15', '15 gtt/mL'], ['10', '10 gtt/mL (blood set)']];
const TITRATION = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const BAND_NAMES = ['First 10 kg', 'Next 10 kg', 'Above 20 kg'];
const PK_MODES = [['bolus', 'IV bolus'], ['infusion', 'IV infusion'], ['oral', 'Oral single dose'], ['multiple', 'Multiple dosing (steady state)'], ['design', 'Dose design (loading and maintenance)']];

/** Pumps are set to 0.1 mL/h; slower rates keep two significant digits. */
const setting = (mlh) => (mlh >= 0.1 ? round(mlh, 1) : sig(mlh, 2));

// Pharmacokinetics: each mode gives its result rows plus the concentration curve for the 24-row table.
const PK = {
  bolus({ dose, vd, k, t, css }) {
    const b = ivBolus({ dose: need(dose, 'the dose'), vd, k });
    const ct = b.conc(need(t, 'the time'));
    return {
      rows: [
        { label: `Concentration at ${sig(t)} h`, value: sig(ct), unit: 'mg/L' },
        { label: 'Initial concentration C₀', value: sig(b.c0), unit: 'mg/L', hint: 'dose ÷ Vd' },
        { label: 'AUC from 0 to ∞', value: sig(b.auc), unit: 'mg·h/L', hint: 'dose ÷ CL' },
        { label: `Eliminated by ${sig(t)} h`, value: round(-100 * Math.expm1(-k * t), 1), fmt: 'pct' },
        css == null ? null : { label: `Time to fall to ${sig(css)} mg/L`, ...(css <= b.c0 ? { value: sig(Math.log(b.c0 / css) / k), unit: 'h' } : { value: 'Already below it at time 0' }) },
      ],
      conc: b.conc, step: niceStep(Math.LN2 / k / 4), extra: ['% of dose eliminated', (c) => round(100 * (1 - c / b.c0), 1)],
    };
  },
  infusion({ rate, vd, k, t }) {
    const inf = ivInfusion({ rate: need(rate, 'the infusion rate'), vd, k });
    return {
      rows: [
        { label: 'Steady-state concentration Css', value: sig(inf.css), unit: 'mg/L', hint: 'rate ÷ CL' },
        { label: `Concentration at ${sig(need(t, 'the time'))} h`, value: sig(inf.conc(t)), unit: 'mg/L' },
        { label: 'Time to 90% of Css', value: sig(inf.t90), unit: 'h', hint: '3.32 half-lives' },
      ],
      conc: inf.conc, step: niceStep(Math.LN2 / k / 4), extra: ['% of Css', (c) => round((100 * c) / inf.css, 1)],
    };
  },
  oral({ dose, f, vd, k, ka, t }) {
    const o = oralDose({ dose: need(dose, 'the dose'), f: need(f, 'the bioavailability F'), vd, k, ka: need(ka, 'the absorption rate constant ka') });
    return {
      rows: [
        { label: 'Peak concentration Cmax', value: sig(o.cmax), unit: 'mg/L' },
        { label: 'Time of the peak tmax', value: sig(o.tmax), unit: 'h', hint: ka < k ? 'absorption is slower than elimination (flip-flop): the terminal slope follows ka' : undefined },
        { label: `Concentration at ${sig(need(t, 'the time'))} h`, value: sig(o.conc(t)), unit: 'mg/L' },
        { label: 'AUC from 0 to ∞', value: sig(o.auc), unit: 'mg·h/L', hint: 'F × dose ÷ CL' },
      ],
      conc: o.conc, step: niceStep(Math.LN2 / Math.min(k, ka) / 4), extra: ['% of Cmax', (c) => round((100 * c) / o.cmax, 1)],
    };
  },
  multiple({ dose, f, vd, k, tau, t }) {
    const [d, F, interval] = [need(dose, 'the dose'), need(f, 'the bioavailability F'), need(tau, 'the dosing interval')];
    const s = multipleDose({ dose: d, f: F, vd, k, tau: interval });
    const conc = regimen({ vd, k, f: F, tau: interval, first: d, dose: d });
    const tss = STEADY_STATE_HALF_LIVES * (Math.LN2 / k);
    return {
      rows: [
        { label: 'Accumulation factor R', value: sig(s.r), hint: '1 ÷ (1 − e^(−kτ))' },
        { label: 'Peak at steady state Cmax,ss', value: sig(s.peak), unit: 'mg/L' },
        { label: 'Trough at steady state Cmin,ss', value: sig(s.trough), unit: 'mg/L' },
        { label: 'Average at steady state Cavg,ss', value: sig(s.avg), unit: 'mg/L', hint: 'F × dose ÷ (CL × τ)' },
        { label: 'Time to about 95% of steady state', value: sig(tss), unit: 'h', hint: `4.32 half-lives, about ${Math.ceil(tss / interval - 1e-9)} doses` },
        { label: `Concentration at ${sig(need(t, 'the time'))} h after the first dose`, value: sig(conc(t)), unit: 'mg/L' },
      ],
      conc, step: interval / 4, extra: ['Doses given', (c, x) => Math.floor(x / interval + 1e-9) + 1],
    };
  },
  design({ css, vd, k, f, tau }) {
    const [target, F, interval] = [need(css, 'the target concentration'), need(f, 'the bioavailability F'), need(tau, 'the dosing interval')];
    const d = doseDesign({ css: target, vd, k, f: F, tau: interval });
    const s = multipleDose({ dose: d.perInterval, f: F, vd, k, tau: interval });
    return {
      rows: [
        { label: 'Loading dose', value: sig(d.loading), unit: 'mg', hint: 'Css × Vd ÷ F' },
        { label: 'Maintenance dose', value: sig(d.perInterval), unit: `mg every ${sig(interval)} h` },
        { label: 'Maintenance rate', value: sig(d.rate), unit: 'mg/h', hint: 'CL × Css ÷ F' },
        { label: 'Maintenance per day', value: sig(d.perDay), unit: 'mg/day' },
        { label: 'Peak at steady state', value: sig(s.peak), unit: 'mg/L' },
        { label: 'Trough at steady state', value: sig(s.trough), unit: 'mg/L' },
      ],
      conc: regimen({ vd, k, f: F, tau: interval, first: d.loading, dose: d.perInterval }), step: interval / 4,
      extra: ['Doses given', (c, x) => Math.floor(x / interval + 1e-9) + 1],
    };
  },
};

// Parkland schedule rows; `first` is null once the first 8 hours have passed.
const burnTable = (b) => [
  ...(b.first ? [[b.first.late ? `${round(8 - b.first.hours, 2)} to 8 h (catch-up)` : '0 to 8 h', round(b.half), round(b.first.rate, 1)]] : []),
  ['8 to 24 h', round(b.half), round(b.second, 1)],
];

export default [
  {
    id: 'infusion-rate-calculator', name: 'Infusion pump rate calculator', type: 'calc', group: 'Dosing and infusion',
    desc: 'Pump rate in mL/h from a drug dose (mcg/kg/min, mg/h, units/h), bag strength and weight, or the dose from a set rate.',
    keywords: ['infusion pump rate', 'mcg/kg/min to ml/hr', 'dopamine dose calculator', 'noradrenaline infusion', 'ml per hour calculator', 'syringe pump rate', 'iv drug infusion', 'titration chart', 'heparin units per hour', 'drip rate with drug', 'nursing dosage calculation', 'infusion rate calculater'],
    inputs: [
      S('mode', 'Calculate', [['rate', 'Dose → pump rate'], ['dose', 'Pump rate → dose'], ['last', 'How long the bag lasts']]),
      N('amount', 'Drug in the bag', 400, { gt: 0, max: 1e7 }),
      S('aunit', 'Drug amount unit', AMOUNT_UNITS),
      N('vol', 'Bag or syringe volume', 250, { unit: 'mL', gt: 0, max: 10000 }),
      N('wt', 'Patient weight', 70, { unit: 'kg', optional: true, gt: 0, max: 400, help: 'Needed only for doses per kg' }),
      N('dose', 'Ordered dose', 5, { optional: true, gt: 0, max: 1e6, help: 'Used by "Dose → pump rate"' }),
      S('dunit', 'Dose unit', Object.keys(DOSE_UNITS)),
      N('rate', 'Pump rate', 13, { unit: 'mL/h', optional: true, min: MIN_PUMP_RATE, max: MAX_PUMP_RATE, help: 'Used by the other two modes' }),
      S('df', 'Drop factor (gravity set)', DROP_FACTORS),
      { id: 'start', label: 'Bag hung at (optional)', type: 'time', value: '08:00', optional: true },
    ],
    compute({ mode, amount, aunit, vol, wt, dose, dunit, rate, df, start }) {
      const r = infusion({ mode, amount, aunit, vol, wt, dose, dunit, rate });
      const mass = r.kind === 'mass';
      const scaled = (x, per) => { const [value, unit] = mass ? scaleMass(x) : [sig(x), 'units']; return { value, unit: `${unit}/${per}` }; };
      const pump = { label: 'Pump rate', value: setting(r.mlh), unit: 'mL/h', hint: setting(r.mlh) === sig(r.mlh) ? undefined : `${sig(r.mlh)} mL/h before rounding to the pump step` };
      const given = { label: 'Dose delivered', value: sig(r.dose), unit: dunit };
      const lasts = { label: 'Bag lasts', value: hoursText(r.hours), hint: `${sig(r.hours)} h for ${sig(vol)} mL` };
      const change = start ? { label: 'Change the bag at', value: clockAfter(start, r.hours) } : null;
      const conc = { label: 'Concentration', ...scaled(r.conc, 'mL'), hint: mass ? `${sig(r.conc)} mcg/mL` : undefined };
      const perHour = { label: 'Drug per hour', ...scaled(r.perHour, 'h') };
      const perMin = { label: 'Drug per minute', ...scaled(r.perHour / 60, 'min') };
      const drops = { label: 'Drops per minute', value: round((r.mlh * Number(df)) / 60, 1), unit: `at ${df} gtt/mL` };
      const rows = {
        rate: [pump, conc, perHour, perMin, drops, lasts, change],
        dose: [given, pump, conc, perHour, perMin, drops, lasts, change],
        last: [lasts, change, given, conc, perHour, perMin, drops],
      }[mode];
      return {
        rows,
        table: {
          caption: 'Titration chart for this bag (50% to 200% of this dose)',
          head: [`Dose (${dunit})`, 'Pump rate (mL/h)', 'Bag lasts'],
          rows: TITRATION.filter((x) => r.mlh * x >= MIN_PUMP_RATE && r.mlh * x <= MAX_PUMP_RATE).map((x) => [sig(r.dose * x), setting(r.mlh * x), hoursText(r.hours / x)]),
        },
      };
    },
    formula: 'Concentration c = drug in the bag ÷ bag volume (1 g = 1000 mg = 1,000,000 mcg)\nDose per hour (mcg/h): mcg/kg/min × kg × 60; mcg/min × 60; mcg/kg/h × kg; mg/kg/h × kg × 1000\nPump rate (mL/h) = dose per hour ÷ c. Reverse: dose per hour = pump rate × c, then ÷ kg and ÷ 60 for the chosen unit\nBag lasts = volume ÷ pump rate; drops/min = mL/h × drop factor ÷ 60\nWorked check: dopamine 400 mg in 250 mL = 1,600 mcg/mL; 5 mcg/kg/min at 70 kg = 21,000 mcg/h → 13.1 mL/h',
    note: 'Educational estimate, not for patient care. High-alert drugs need an independent double check and the hospital protocol. The dose unit and the amount unit must be of the same kind (mass or units).',
  },
  {
    id: 'drug-dose-volume-calculator', name: 'Drug dose, volume and reconstitution calculator', type: 'calc', group: 'Dosing and infusion',
    desc: 'Tablets or mL to give from the ordered and available strength, vial reconstitution volumes, and ratio strength to % and mg/mL.',
    keywords: ['dose calculation formula', 'desired over have', 'tablets to give', 'ml to give', 'reconstitution calculator', 'powder vial dilution', 'adrenaline 1 in 1000', 'ratio strength to percent', 'mg per ml', 'injection dose', 'nursing drug calculation', 'd/h x q'],
    inputs: [
      S('mode', 'Calculate', [['dh', 'Ordered vs available (D/H × Q)'], ['vial', 'Reconstituted vial'], ['ratio', 'Ratio strength']]),
      N('ordered', 'Ordered dose', 250, { optional: true, gt: 0, max: 1e9, help: 'Ordered vs available and vial modes' }),
      S('ounit', 'Ordered dose unit', STOCK_UNITS),
      N('have', 'Strength on hand', 125, { optional: true, gt: 0, max: 1e9, help: 'Ordered vs available: the amount on the label' }),
      S('hunit', 'Stock unit (strength and vial)', STOCK_UNITS),
      N('per', 'Quantity that holds it', 5, { optional: true, gt: 0, max: 1e6, help: 'The mL, or tablets, that contain the strength on hand' }),
      S('form', 'Stock comes as', [['ml', 'Liquid or injection (mL)'], ['tab', 'Tablets or capsules']]),
      N('pack', 'Whole container (optional)', 60, { optional: true, gt: 0, max: 1e6, help: 'mL in the bottle or tablets in the strip, to count the doses' }),
      N('vial', 'Powder in the vial', 1000, { optional: true, gt: 0, max: 1e9, help: 'Vial mode, in the stock unit' }),
      N('added', 'Diluent added', 9.6, { unit: 'mL', optional: true, min: 0, max: 1e6, help: 'Vial mode' }),
      N('final', 'Final volume (optional)', 10, { unit: 'mL', optional: true, gt: 0, max: 1e6, help: 'From the label. Blank means the diluent added' }),
      N('ratio', 'Ratio strength 1 : x, with x =', 1000, { optional: true, min: 1, max: 1e9, help: 'Ratio mode: 1 g in x mL' }),
    ],
    compute({ mode, ordered, ounit, have, hunit, per, form, pack, vial, added, final, ratio }) {
      if (mode === 'ratio') {
        const r = ratioStrength(need(ratio, 'the ratio'));
        return [
          { label: 'Percentage strength (w/v)', value: sig(r.pct), fmt: 'pct' },
          { label: 'Milligrams per mL', value: sig(r.mgPerMl), unit: 'mg/mL' },
          { label: 'Micrograms per mL', value: sig(r.mcgPerMl), unit: 'mcg/mL' },
          { label: 'In a 1 mL ampoule', value: sig(r.mgPerMl), unit: 'mg' },
          { label: 'In a 10 mL ampoule', value: sig(10 * r.mgPerMl), unit: 'mg' },
        ];
      }
      need(ordered, 'the ordered dose');
      if (mode === 'vial') {
        const v = reconstitution({ vial: need(vial, 'the powder in the vial'), vunit: hunit, added: added ?? 0, final, ordered, ounit });
        return [
          { label: 'Volume to draw up', value: sig(v.draw), unit: 'mL' },
          { label: 'Concentration', value: sig(v.conc), unit: `${hunit}/mL` },
          { label: 'Doses per vial', value: sig(v.doses), hint: `${Math.floor(v.doses + 1e-9)} full dose${Math.floor(v.doses + 1e-9) === 1 ? '' : 's'}` },
          { label: 'Powder displacement', value: sig(v.displacement), unit: 'mL', hint: v.assumed ? 'the final volume was taken as the diluent added' : 'final volume − diluent added' },
        ];
      }
      const tablets = form === 'tab';
      const give = desiredOverHave({ ordered, ounit, have: need(have, 'the strength on hand'), hunit, per: need(per, 'the quantity that holds it') });
      const halves = give * 2;
      return [
        { label: 'Amount to give', value: sig(give), unit: tablets ? 'tablets' : 'mL', hint: tablets && Math.abs(halves - Math.round(halves)) > 1e-6 ? 'tablets are usually split only in halves: check the order and the strength' : undefined },
        ounit === hunit ? null : { label: 'Ordered dose in the stock unit', value: sig(convertDrugUnit(ordered, ounit, hunit)), unit: hunit },
        { label: 'Stock strength', value: `${sig(have)} ${hunit} in ${sig(per)} ${tablets ? (per === 1 ? 'tablet' : 'tablets') : 'mL'}` },
        pack == null ? null : { label: 'Doses in the container', value: Math.floor(pack / give + 1e-9), hint: `${sig(pack / give)} exactly` },
      ];
    },
    formula: 'D/H × Q: amount = (ordered ÷ strength on hand) × quantity that holds it, both in one unit (1 g = 1000 mg = 1,000,000 mcg)\nReconstituted vial: concentration = powder ÷ final volume; volume to draw = ordered ÷ concentration; displacement = final volume − diluent added\nRatio strength 1 : x means 1 g in x mL: % w/v = 100 ÷ x, mg/mL = 1000 ÷ x (1 : 1000 = 0.1% = 1 mg/mL; 1 : 10,000 = 0.1 mg/mL)',
    note: 'Educational estimate. Check the order, the label and local protocol, and round only to what the syringe can measure. The ordered dose and the stock must use the same kind of unit (mg, mcg and g interconvert; units and mEq do not).',
  },
  {
    id: 'iv-fluid-therapy-calculator', name: 'IV fluid therapy calculator', type: 'calc', group: 'Fluids and electrolytes',
    desc: 'Maintenance fluids (Holliday–Segar 4-2-1), dehydration deficit, newborn fluids by day of life, and the Parkland burns formula.',
    keywords: ['maintenance iv fluid', 'holliday segar', '4-2-1 rule', 'fluid deficit calculator', 'dehydration fluid', 'parkland formula', 'burns fluid calculator', 'newborn fluid requirement', 'ors plan b', 'ml per kg per day', 'paediatric fluids', 'ringer lactate burns'],
    inputs: [
      S('mode', 'Calculate', [['maintenance', 'Maintenance'], ['deficit', 'Dehydration deficit'], ['newborn', 'Newborn by day of life'], ['burns', 'Burns (Parkland)']]),
      N('wt', 'Body weight', 20, { unit: 'kg', gt: 0, max: 300 }),
      N('dehyd', 'Dehydration', 5, { unit: '%', optional: true, min: 0, max: 15, help: 'Deficit mode. 1% of body weight = 10 mL/kg' }),
      N('tbsa', 'Burn area', 30, { unit: '% TBSA', optional: true, min: 1, max: 100, help: 'Burns mode: partial and full thickness only' }),
      N('hrs', 'Time since the burn', 0, { unit: 'hours', optional: true, min: 0, max: 24, help: 'Burns mode: the schedule runs from the time of injury' }),
      I('dol', 'Day of life', 3, { optional: true, min: 1, max: 28, help: 'Newborn mode' }),
      N('factor', 'Burn fluid factor', 4, { unit: 'mL/kg/%TBSA', optional: true, min: 2, max: 4, help: 'Parkland 4; modified Brooke 2; some protocols use 3 for children' }),
      N('cap', 'Maintenance ceiling (optional)', 2400, { unit: 'mL/day', optional: true, gt: 0, max: 1e5, help: 'Adult limit on maintenance; blank for none' }),
    ],
    compute({ mode, wt, dehyd, tbsa, hrs, dol, factor, cap }) {
      const m = maintenance(wt, cap);
      if (mode === 'maintenance') {
        return {
          rows: [
            { label: 'Maintenance rate (4-2-1)', value: round(m.hour, 1), unit: 'mL/h' },
            { label: 'Maintenance per day (100-50-20)', value: round(m.day), unit: 'mL/day', fmt: 'int' },
            { label: 'Per kg per day', value: round(m.day / wt, 1), unit: 'mL/kg/day' },
            m.capped ? { label: 'Adult ceiling applied', value: `${sig(cap)} mL/day (${round(cap / 24, 1)} mL/h)` } : null,
          ],
          table: {
            caption: 'Holliday–Segar working',
            head: ['Weight band', 'kg', 'mL/day (100-50-20)', 'mL/h (4-2-1)'],
            rows: [...m.bands.map((b, i) => [BAND_NAMES[i], round(b.kg, 2), round(b.day, 1), round(b.hour, 1)]), ['Total', round(wt, 2), round(m.rawDay, 1), round(m.rawHour, 1)]],
          },
        };
      }
      if (mode === 'deficit') {
        const p = deficitPlan(wt, need(dehyd, 'the dehydration percentage'), m.day);
        const [first, next] = p.phases;
        return {
          rows: [
            { label: 'Fluid deficit', value: round(p.deficit), unit: 'mL', fmt: 'int', hint: `${sig(dehyd)}% of ${sig(wt)} kg` },
            { label: 'Deficit plus 24 h maintenance', value: round(p.total), unit: 'mL', fmt: 'int' },
            { label: 'First 8 h', value: round(first.rate, 1), unit: 'mL/h', hint: 'half the deficit plus maintenance' },
            { label: 'Next 16 h', value: round(next.rate, 1), unit: 'mL/h', hint: 'the other half plus maintenance' },
            { label: 'ORS if only some dehydration (WHO plan B)', value: round(p.ors), unit: 'mL', fmt: 'int', hint: `${ORS.perKg} mL/kg over ${ORS.hours} h, ${round(p.ors / ORS.hours)} mL/h` },
          ],
          table: {
            caption: 'Deficit replacement over 24 hours',
            head: ['Period', 'Deficit share (mL)', 'Maintenance (mL)', 'Total (mL)', 'Rate (mL/h)'],
            rows: [...p.phases.map((x) => [`${x.hours === 8 ? 'First' : 'Next'} ${x.hours} h`, round(x.deficit), round(x.maint), round(x.vol), round(x.rate, 1)]), ['24 h', round(p.deficit), round(m.day), round(p.total), round(p.total / 24, 1)]],
          },
        };
      }
      if (mode === 'newborn') {
        const day = need(dol, 'the day of life');
        const n = newbornFluid(wt, day);
        return {
          rows: [
            { label: `Fluid for day ${day}`, value: n.perKg, unit: 'mL/kg/day' },
            { label: 'Per day', value: round(n.day), unit: 'mL/day', fmt: 'int' },
            { label: 'Per hour', value: round(n.hour, 1), unit: 'mL/h' },
            wt > 8 ? { label: 'Check the weight', value: 'Newborn weights are usually 0.5 to 6 kg; enter the baby’s weight' } : null,
          ],
          table: {
            caption: 'Usual term-baby schedule at this weight',
            head: ['Day of life', 'mL/kg/day', 'mL/day', 'mL/h'],
            rows: NEWBORN_ML_PER_KG.map((perKg, i) => [`${i === NEWBORN_ML_PER_KG.length - 1 ? `${i + 1} onwards` : i + 1}${Math.min(day, NEWBORN_ML_PER_KG.length) === i + 1 ? ' (selected)' : ''}`, perKg, round(perKg * wt), round((perKg * wt) / 24, 1)]),
          },
        };
      }
      const b = burns({ wt, tbsa: need(tbsa, 'the burn area'), factor: need(factor, 'the burn fluid factor'), hrs: hrs ?? 0 });
      return {
        rows: [
          { label: '24-hour total (Ringer’s lactate)', value: round(b.total), unit: 'mL', fmt: 'int', hint: `${sig(factor)} mL × ${sig(wt)} kg × ${sig(tbsa)}% TBSA` },
          b.first ? { label: b.first.late ? 'Catch-up rate for the rest of the first 8 h' : 'First 8 h from the burn', value: round(b.first.rate, 1), unit: 'mL/h', hint: b.first.late ? 'adjust to urine output; do not chase the volume' : undefined }
            : { label: 'First 8 h', value: 'Over: continue the schedule and discuss any shortfall with the burns team' },
          { label: 'Next 16 h (8 to 24 h from the burn)', value: round(b.second, 1), unit: 'mL/h' },
          { label: 'Urine output target', value: round(b.urine, 1), unit: 'mL/h', hint: b.child ? `1 mL/kg/h for a child of ${CHILD_MAX_KG} kg or less` : '0.5 mL/kg/h for an adult' },
          b.child ? { label: 'Plus maintenance (child)', value: round(m.hour, 1), unit: 'mL/h', hint: '4-2-1 rule, with dextrose' } : null,
        ],
        table: { caption: 'Parkland schedule, timed from the burn', head: ['Period', 'Volume (mL)', 'Rate (mL/h)'], rows: burnTable(b) },
      };
    },
    formula: 'Holliday–Segar: 100 mL/kg/day for the first 10 kg + 50 mL/kg for the next 10 kg + 20 mL/kg beyond; hourly 4, 2 and 1 mL/kg/h (4-2-1)\nDeficit (mL) = weight × % dehydration × 10; half over 8 h and half over 16 h, plus maintenance (mL/day ÷ 24 per hour)\nNewborn (term): 60, 80, 100, 120 then 150 mL/kg/day from day 5\nParkland: factor × kg × %TBSA mL of Ringer’s lactate in 24 h from the burn, half in the first 8 h and half in the next 16 h; adjust to urine output',
    note: 'Educational estimate. Real fluid orders depend on reassessment, electrolytes and unit protocols; preterm babies and those under phototherapy or radiant warmers need different volumes. Not for patient care.',
  },
  {
    id: 'pk-one-compartment-calculator', name: 'One-compartment pharmacokinetics calculator', type: 'calc', group: 'Pharmacy and pharmacokinetics',
    desc: 'One-compartment pharmacokinetics: IV bolus, infusion, oral dose, multiple dosing, loading and maintenance doses.',
    keywords: ['pharmacokinetics calculator', 'half life vd clearance', 'iv bolus equation', 'steady state concentration', 'loading dose calculator', 'maintenance dose', 'accumulation factor', 'auc calculator', 'first order elimination', 'gpat biopharmaceutics', 'tmax cmax oral', 'dosing interval'],
    inputs: [
      S('mode', 'Calculate', PK_MODES),
      N('dose', 'Dose', 500, { unit: 'mg', optional: true, gt: 0, max: 1e6, help: 'IV bolus, oral and multiple dosing' }),
      N('vd', 'Volume of distribution Vd', 40, { unit: 'L', gt: 0, max: 1e6 }),
      N('thalf', 'Half-life t½', 6, { unit: 'h', optional: true, min: 0.001, max: 1e5 }),
      N('cl', 'Clearance CL (optional)', null, { unit: 'L/h', optional: true, gt: 0, max: 1e6, help: 'If given, it replaces the half-life (k = CL ÷ Vd)' }),
      N('f', 'Bioavailability F', 1, { optional: true, min: 0.01, max: 1, help: 'Oral, multiple dosing and dose design (an IV dose has F = 1)' }),
      N('ka', 'Absorption rate constant ka', 1.5, { unit: '1/h', optional: true, gt: 0, max: 1e4, help: 'Oral single dose' }),
      N('tau', 'Dosing interval τ', 8, { unit: 'h', optional: true, gt: 0, max: 1e4, help: 'Multiple dosing and dose design' }),
      N('rate', 'Infusion rate', 50, { unit: 'mg/h', optional: true, gt: 0, max: 1e6, help: 'IV infusion' }),
      N('t', 'Time t', 4, { unit: 'h', optional: true, min: 0, max: 1e5, help: 'After the dose, or from the start of the infusion' }),
      N('css', 'Target concentration', 10, { unit: 'mg/L', optional: true, gt: 0, max: 1e6, help: 'Dose design: the average at steady state. IV bolus: the level to fall to' }),
    ],
    compute({ mode, dose, vd, thalf, cl, f, ka, tau, rate, t, css }) {
      const kin = kinetics({ vd, thalf, cl });
      const { k } = kin;
      const m = PK[mode]({ dose, vd, k, f, ka, tau, rate, t, css });
      const [head, fn] = m.extra;
      return {
        rows: [
          ...m.rows,
          { label: 'Elimination rate constant k', value: sig(k), unit: '1/h' },
          { label: 'Half-life t½', value: sig(kin.thalf), unit: 'h', hint: cl == null ? undefined : 'from Vd ÷ CL (the clearance replaces the half-life entered)' },
          { label: 'Clearance CL', value: sig(kin.cl), unit: 'L/h' },
          { label: 'Volume of distribution Vd', value: sig(vd), unit: 'L' },
        ],
        table: {
          caption: 'Concentration against time',
          head: ['Time (h)', 'Concentration (mg/L)', head],
          rows: profile(m.conc, m.step).map(([x, c]) => [sig(x), sig(c), fn(c, x)]),
        },
      };
    },
    formula: 'k = 0.693 ÷ t½ = CL ÷ Vd; CL = k × Vd\nIV bolus: C = (dose ÷ Vd) e^(−kt); AUC = dose ÷ CL\nIV infusion: C = (rate ÷ CL)(1 − e^(−kt)); Css = rate ÷ CL; 90% of Css at 3.32 t½\nOral: C = F·dose·ka ÷ (Vd (ka − k)) × (e^(−kt) − e^(−ka·t)); tmax = ln(ka ÷ k) ÷ (ka − k); AUC = F·dose ÷ CL\nMultiple dosing (rapid absorption): R = 1 ÷ (1 − e^(−kτ)); Cmax,ss = (F·dose ÷ Vd) R; Cmin,ss = Cmax,ss e^(−kτ); Cavg,ss = F·dose ÷ (CL·τ)\nDose design: loading dose = Css × Vd ÷ F; maintenance rate = CL × Css ÷ F',
    note: 'Educational one-compartment model with first-order elimination; real dosing needs patient factors, measured levels and the drug monograph. Use one consistent set of units (mg, L, h). Multiple-dose peaks and troughs assume each dose is absorbed rapidly, like an IV bolus.',
  },
];
