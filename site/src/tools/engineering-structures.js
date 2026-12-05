import { round, sum, fail } from '../core/kit.js';
import { N, I, S, C, TA } from '../lib/inputs.js';
import { GRADES, STEELS, analyseBeam, barOptions, bestBars, development, bendAnchorage } from '../lib/engineering-structures-rcc.js';
import { GRADES as MIX_GRADES, MAX_CEMENT, EXPOSURES, SHAPES, mixDesign } from '../lib/engineering-structures-mix.js';
import { parseParts, sectionProps, SHAPE_NAMES } from '../lib/engineering-structures-section.js';
import { principalStresses, theories } from '../lib/engineering-structures-failure.js';
import { parseBars, barSchedule, SHAPES as BAR_SHAPES } from '../lib/engineering-structures-bars.js';
import { plotPlan, SQFT_PER_SQM, SQYD_PER_SQM } from '../lib/engineering-structures-plan.js';

const GRADE_OPTS = GRADES.map((g) => [String(g), `M${g}`]);
const STEEL_OPTS = STEELS.map((f) => [String(f), `Fe${f}`]);
const barText = (o) => (o ? `${o.n}-${o.dia} mm = ${round(o.area)} mm²` : 'More than 10 bars of 32 mm are needed');
const warn = (value) => ({ label: 'Warning', value });

// Concrete mix rows: the proportions first, then each step of IS 10262.
function mixRows(v, m) {
  const expo = EXPOSURES.find(([id]) => id === v.exposure)[1].toLowerCase();
  const ratio = (x) => round(x / m.cement, 2).toFixed(2);
  let wcHint = `IS 456 limit for ${expo} exposure: ${m.limit.wc}`;
  if (v.wc != null && v.wc > m.limit.wc) wcHint = `Your ${v.wc} is above the IS 456 limit of ${m.limit.wc} for ${expo} exposure, so the limit is used`;
  if (m.cement > m.cementCalc) wcHint = `The cement was raised to the minimum, so the ratio fell from ${round(m.wcAdopted, 3)}`;
  const waterHint = `Table 2: ${m.waterTable} kg${m.shapeCut ? `, less ${m.shapeCut} kg for the aggregate shape` : ''}${m.slumpUp > 1 ? `, plus ${round((m.slumpUp - 1) * 100, 1)} % for the slump` : ''}${v.spPct > 0 ? `, less ${v.spRed} % for the admixture` : ''}`;
  const rows = [
    { label: 'Proportions by mass (cement : fine : coarse)', value: `1 : ${ratio(m.fine)} : ${ratio(m.coarse)}`, hint: `Water-cement ratio ${round(m.wc, 3)}, aggregates saturated surface-dry` },
    { label: 'Target mean strength f′ck', value: m.target, unit: 'N/mm²', fmt: 2, hint: `fck + 1.65 × ${m.sd} N/mm² (${m.assumedSd ? 'standard deviation from IS 10262 Table 1' : 'your standard deviation'})` },
    { label: 'Free water-cement ratio', value: m.wc, fmt: 3, hint: wcHint },
    { label: 'Water', value: m.water, unit: 'kg/m³', fmt: 1, hint: waterHint },
    { label: 'Cement', value: m.cement, unit: 'kg/m³', fmt: 1, hint: `Minimum ${m.limit.cement} kg/m³ for ${expo} exposure (IS 456 Tables 5 and 6), maximum ${MAX_CEMENT}${m.cement > m.cementCalc ? `; the w/c ratio alone gives ${round(m.cementCalc, 1)}` : ''}` },
    { label: 'Superplasticiser', value: m.sp, unit: 'kg/m³', fmt: 2, hint: v.spPct > 0 ? `${v.spPct} % of the cement` : 'None used' },
    { label: 'Coarse aggregate fraction of the total aggregate', value: m.fraction, fmt: 2, hint: `Table 3 gives ${m.base} at w/c 0.5; ±0.01 for each 0.05 below or above${v.pump ? '; 10 % less for pumping' : ''}` },
    { label: 'Fine aggregate (saturated surface-dry)', value: m.fine, unit: 'kg/m³', fmt: 1 },
    { label: 'Coarse aggregate (saturated surface-dry)', value: m.coarse, unit: 'kg/m³', fmt: 1 },
    { label: 'Cement bags (50 kg) per m³', value: m.cement / 50, fmt: 1 },
    { label: 'Calculated fresh density', value: m.density, unit: 'kg/m³', fmt: 0, hint: 'Normal-weight concrete is about 2,300 to 2,600' },
  ];
  if (m.cement > MAX_CEMENT) rows.push(warn(`Cement is above ${MAX_CEMENT} kg/m³ (IS 456 cl. 8.2.4.2): lower the water, use a water-reducing admixture or a mineral admixture`));
  if (+v.grade < m.limit.grade) rows.push(warn(`IS 456 Table 5 asks for at least M${m.limit.grade} in ${expo} exposure`));
  return rows;
}

// RCC beam rows: design (steel for Mu) or check (capacity of given steel), then limits and shear.
function beamRows(v, a) {
  const sh = a.shear;
  const warnings = [];
  const flexure = a.check
    ? [
      { label: 'Moment capacity Mu', value: a.capacity, unit: 'kN·m', fmt: 1, hint: v.mu > 0 ? `${a.capacity >= v.mu ? 'Safe' : 'Not safe'} against Mu = ${v.mu} kN·m (capacity / demand = ${round(a.capacity / v.mu, 2)})` : 'Enter Mu to compare it with the capacity' },
      { label: 'Section type', value: a.over ? 'Over-reinforced' : a.asc > 0 ? 'Doubly reinforced' : 'Under-reinforced', hint: a.over ? 'The steel does not yield; the capacity is capped at Mu,lim' : `xu = ${round(a.xu, 1)} mm, xu/d = ${round(a.xu / v.d, 3)}` },
      a.asc > 0 && { label: 'Stress in compression steel fsc', value: a.fsc, unit: 'N/mm²', fmt: 1 },
    ]
    : [
      { label: 'Tension steel Ast required', value: a.ast, unit: 'mm²', fmt: 0, hint: `pt = ${round(a.pt, 2)} %; calculated ${round(a.astCalc)} mm²${a.astCalc < a.astMin ? ', so the minimum steel governs' : ''}` },
      { label: 'Section type', value: a.doubly ? 'Doubly reinforced' : 'Singly reinforced', hint: a.doubly ? 'Mu is more than Mu,lim, so compression steel is added' : 'Mu does not exceed Mu,lim' },
      { label: 'Bars for Ast', value: barText(bestBars(barOptions(a.ast))), hint: 'Least excess area; other sizes are in the table' },
      a.doubly && { label: 'Compression steel Asc', value: a.asc, unit: 'mm²', fmt: 0, hint: `fsc = ${round(a.fsc, 1)} N/mm² at d′ = ${v.dc} mm` },
      a.doubly && { label: 'Bars for Asc', value: barText(bestBars(barOptions(a.asc))) },
    ];
  if (a.check) {
    if (a.over) warnings.push('Over-reinforced: xu would exceed xu,max, so IS 456 asks for a redesign (a deeper section or compression steel)');
    if (a.capacity < v.mu) warnings.push(`Mu = ${v.mu} kN·m is more than the capacity of ${round(a.capacity, 1)} kN·m`);
    if (a.ast < a.astMin) warnings.push(`Ast is below the minimum 0.85bd/fy = ${round(a.astMin)} mm²`);
  }
  if (a.ast > a.astMax) warnings.push(`Ast is more than the maximum 0.04bD = ${round(a.astMax)} mm²: use a larger section`);
  if (a.asc > a.astMax) warnings.push(`Asc is more than the maximum 0.04bD = ${round(a.astMax)} mm²: use a larger section`);
  const limits = [
    { label: 'Limiting depth of neutral axis xu,max/d', value: a.xuMax / v.d, fmt: 3, hint: `xu,max = ${round(a.xuMax, 1)} mm (IS 456 rounds it to 0.53, 0.48 and 0.46 for Fe250, Fe415 and Fe500)` },
    { label: 'Limiting moment Mu,lim', value: a.muLim, unit: 'kN·m', fmt: 1, hint: v.bf != null ? 'T-beam section (Annex G-2)' : 'Rectangular section (Annex G-1)' },
    { label: 'Steel limits', value: `${round(a.astMin)} to ${round(a.astMax)} mm²`, hint: 'Minimum 0.85bd/fy and maximum 0.04bD, with D = d + 50 mm (cl. 26.5.1.1)' },
  ];
  const shear = [
    { label: 'Nominal shear stress τv', value: sh.tv, unit: 'N/mm²', fmt: 2, hint: 'Vu / (b·d)' },
    { label: 'Design shear strength τc', value: sh.tc, unit: 'N/mm²', fmt: 2, hint: `Table 19 at pt = ${round(a.pt, 2)} %; the largest allowed is τc,max = ${sh.tmax} N/mm² (Table 20)` },
  ];
  if (sh.over) {
    warnings.push(`τv = ${round(sh.tv, 2)} N/mm² is more than τc,max = ${sh.tmax} N/mm²: increase the beam width or depth`);
  } else {
    const stir = `${v.legs}L-${v.stirDia} mm`;
    shear.push(
      { label: 'Shear taken by the stirrups Vus', value: sh.vus / 1000, unit: 'kN', fmt: 1 },
      { label: 'Stirrup spacing needed for strength', value: sh.needed ?? 'Minimum shear steel governs', unit: sh.needed ? 'mm' : undefined, fmt: 0 },
      { label: 'Maximum stirrup spacing', value: sh.max, unit: 'mm', fmt: 0, hint: 'Least of 0.75d, 300 mm and 0.87fy·Asv/(0.4b) (cl. 26.5.1.5 and 26.5.1.6)' },
      { label: 'Stirrups to adopt', value: `${stir} @ ${sh.adopted} mm c/c`, hint: +v.fyStir > 415 ? 'fy of stirrups is limited to 415 N/mm² (cl. 40.4)' : `Asv = ${round(a.asv, 1)} mm²` },
    );
    if (sh.needed != null && sh.needed < 50) warnings.push('The spacing needed is below 50 mm: use thicker stirrups, more legs or a wider beam');
  }
  return [...flexure, ...limits, ...shear, ...warnings.map(warn)];
}

const need = (x, what) => {
  if (x == null) fail(`Enter ${what}`);
  return x;
};

// Factor of safety by each theory of failure for the stress state and material chosen.
function failureRows(v) {
  const sigma = v.state === 'plane'
    ? principalStresses({ state: 'plane', sx: need(v.sx, 'σx'), sy: need(v.sy, 'σy'), txy: need(v.txy, 'τxy') })
    : principalStresses({ state: 'principal', p1: need(v.p1, 'σ1'), p2: need(v.p2, 'σ2'), p3: need(v.p3, 'σ3') });
  const m = v.material === 'ductile'
    ? { material: 'ductile', sy: need(v.sy0, 'the yield strength Sy'), nu: need(v.nu, 'Poisson’s ratio') }
    : { material: 'brittle', sut: need(v.sut, 'the ultimate tensile strength Sut'), suc: need(v.suc, 'the ultimate compressive strength Suc') };
  const list = theories(sigma, m);
  const finite = list.filter((r) => Number.isFinite(r.n));
  const gov = finite.length ? finite.reduce((a, b) => (b.n < a.n ? b : a)) : null;
  const failing = list.filter((r) => r.n < 1).map((r) => r.name);
  const [s1, , s3] = sigma;
  return {
    rows: [
      gov
        ? { label: 'Governing factor of safety', value: gov.n, fmt: 2, hint: gov.name }
        : { label: 'Governing factor of safety', value: 'No limit', hint: 'The equivalent stress is zero in every theory' },
      { label: 'Result', value: failing.length ? 'Fails' : 'Safe', hint: failing.length ? `Factor of safety below 1 by ${failing.join('; ')}` : 'A factor of safety of 1 or more by every theory' },
      { label: 'Principal stress σ1', value: sigma[0], unit: 'MPa', fmt: 2 },
      { label: 'Principal stress σ2', value: sigma[1], unit: 'MPa', fmt: 2 },
      { label: 'Principal stress σ3', value: sigma[2], unit: 'MPa', fmt: 2, hint: v.state === 'plane' ? 'The out-of-plane stress is zero in plane stress' : undefined },
      { label: 'Maximum shear stress τmax', value: (s1 - s3) / 2, unit: 'MPa', fmt: 2, hint: '(σ1 − σ3) / 2' },
    ],
    table: {
      head: ['Theory', 'Equivalent stress (MPa)', 'Strength used (MPa)', 'Factor of safety', 'Verdict'],
      rows: list.map((r) => [r.name, round(r.eq, 2), round(r.limit, 2), Number.isFinite(r.n) ? round(r.n, 2) : '∞', r.n >= 1 ? 'Safe' : 'Fails']),
      caption: v.material === 'ductile' ? 'Ductile material: strength is the yield strength' : 'Brittle material: strength is the ultimate strength',
    },
  };
}

// Bar bending schedule: totals by diameter, then the schedule itself as the table.
function barRows(v) {
  const s = barSchedule(parseBars(v.bars), v);
  const gross = s.net * (1 + v.wastage / 100);
  return {
    rows: [
      { label: 'Total steel before wastage', value: s.net, unit: 'kg', fmt: 2, hint: `${round(s.net / 1000, 4)} tonne` },
      { label: 'Total steel with wastage', value: gross, unit: 'kg', fmt: 2, hint: `${v.wastage} % added: ${round(gross / 1000, 4)} tonne` },
      ...s.byDia.map(([d, t]) => ({ label: `${d} mm bars`, value: t.kg, unit: 'kg', fmt: 2, hint: `${round(t.metres, 2)} m of bar` })),
      v.concVol != null && { label: 'Steel per m³ of concrete', value: s.net / v.concVol, unit: 'kg/m³', fmt: 1, hint: 'Net weight ÷ the volume of concrete' },
    ],
    table: {
      head: ['Mark', 'Shape', 'Dia (mm)', 'Total nos', 'Cutting length (mm)', 'Total length (m)', 'Weight (kg/m)', 'Weight (kg)'],
      rows: s.rows.map((r) => [r.mark, r.shape, r.d, r.count, round(r.len, 1), round(r.metres, 3), round(r.uw, 4), round(r.kg, 2)]),
      caption: 'Bar bending schedule',
    },
  };
}

// Plot planning rows in the unit chosen, with the other usual area units in the hints.
function planRows(v) {
  const p = plotPlan(v);
  const feet = v.unit === 'ft';
  const sq = feet ? 'sq ft' : 'm²';
  const others = (a) => (feet ? `${round(a / SQFT_PER_SQM, 2)} m² · ${round(a / SQFT_PER_SQM * SQYD_PER_SQM, 2)} sq yd (gaj)` : `${round(a * SQFT_PER_SQM, 1)} sq ft · ${round(a * SQYD_PER_SQM, 1)} sq yd (gaj)`);
  const floors = p.full === 0
    ? `Less than one full floor: ${round(p.partial, 1)} ${sq} on the footprint`
    : `${p.full} full floor${p.full === 1 ? '' : 's'}${p.partial ? ` plus a partial floor of ${round(p.partial, 1)} ${sq}` : ''}`;
  return [
    { label: 'Permissible built-up area', value: p.limit, unit: sq, fmt: 2, hint: `FAR ${v.far} × plot area${v.exempt ? ` ÷ (1 − ${v.exempt} %)` : ''} = ${others(p.limit)}` },
    { label: 'Plot area', value: p.plot, unit: sq, fmt: 2, hint: others(p.plot) },
    { label: 'Footprint allowed by ground coverage', value: p.byCoverage, unit: sq, fmt: 2, hint: `${v.cov} % of the plot` },
    { label: 'Envelope inside the setbacks', value: p.envelope, unit: sq, fmt: 2, hint: `${round(p.depth, 2)} × ${round(p.width, 2)} ${feet ? 'ft' : 'm'}` },
    { label: 'Footprint to build', value: p.footprint, unit: sq, fmt: 2, hint: p.governs === 'coverage' ? 'Set by the ground-coverage limit' : 'Set by the setbacks, which are tighter than the coverage limit' },
    { label: 'Floors possible', value: floors, hint: `${round(p.floors, 2)} × the footprint` },
    { label: 'Ground coverage used', value: p.coverageUsed, fmt: 'pct' },
    { label: 'Open space left', value: p.open, fmt: 'pct' },
    p.used != null && { label: 'FAR used', value: p.used, fmt: 3, hint: `of ${v.far} allowed` },
    p.used != null && { label: 'Balance built-up area under FAR', value: p.balance, unit: sq, fmt: 2, hint: p.balance < 0 ? 'The built-up area counted is above the FAR limit' : others(p.balance) },
  ];
}

export default [
  // ---------- Reinforced concrete design ----------
  {
    id: 'rcc-beam-design-is456', name: 'RCC beam design (IS 456 limit state)', type: 'calc', group: 'Reinforced concrete design',
    desc: 'Ast, Asc and stirrup spacing for an RCC beam by IS 456 limit state method, or the moment capacity of a given section.',
    keywords: ['rcc beam design', 'singly reinforced beam', 'doubly reinforced beam', 'limit state method', 'IS 456', 'ast calculation', 'moment of resistance', 'stirrup spacing', 'T beam', 'beam reinforcement calculator', 'shear design', 'civil engineering'],
    inputs: [
      S('mode', 'What to find', [['design', 'Design the steel for Mu and Vu'], ['check', 'Check the moment capacity of given steel']]),
      N('b', 'Beam width (web width) b', 230, { unit: 'mm', gt: 0, max: 2000 }),
      N('d', 'Effective depth d', 450, { unit: 'mm', gt: 0, max: 5000, help: 'Overall depth less the cover to the centre of the tension steel' }),
      N('dc', 'Cover to compression steel d′', 50, { unit: 'mm', min: 0, max: 500, help: 'Used only when compression steel is needed or given' }),
      S('fck', 'Concrete grade', GRADE_OPTS, '25'),
      S('fy', 'Main steel grade', STEEL_OPTS, '500'),
      N('mu', 'Factored bending moment Mu', 150, { unit: 'kN·m', min: 0, max: 1e6, help: 'In check mode it is only compared with the capacity' }),
      N('vu', 'Factored shear force Vu', 100, { unit: 'kN', min: 0, max: 1e6 }),
      N('ast', 'Tension steel provided Ast (check mode)', 942, { unit: 'mm²', gt: 0, max: 1e6, optional: true }),
      N('asc', 'Compression steel provided Asc (check mode)', 0, { unit: 'mm²', min: 0, max: 1e6, optional: true }),
      N('bf', 'Flange width bf (T-beam)', null, { unit: 'mm', gt: 0, max: 20000, optional: true, help: 'Leave bf and Df blank for a rectangular beam' }),
      N('df', 'Flange thickness Df (T-beam)', null, { unit: 'mm', gt: 0, max: 5000, optional: true }),
      S('stirDia', 'Stirrup diameter', [['6', '6 mm'], ['8', '8 mm'], ['10', '10 mm'], ['12', '12 mm']], '8'),
      I('legs', 'Stirrup legs', 2, { min: 2, max: 6 }),
      S('fyStir', 'Stirrup steel grade', STEEL_OPTS, '415'),
    ],
    compute(v) {
      const a = analyseBeam({ ...v, fck: +v.fck, fy: +v.fy, dia: +v.stirDia, fyStir: +v.fyStir });
      const out = { rows: beamRows(v, a) };
      if (!a.check) {
        out.table = {
          head: ['Bar size (mm)', 'Bars', 'Area provided (mm²)', 'Excess over Ast (%)'],
          rows: barOptions(a.ast).map((o) => [o.dia, o.n, round(o.area, 1), round(((o.area - a.ast) / a.ast) * 100, 1)]),
          fmt: ['int', 'int', 1, 1],
          caption: `Ways to provide Ast = ${round(a.ast)} mm² (2 to 10 bars)`,
        };
      }
      return out;
    },
    formula: 'xu,max/d = 0.0035 / (0.0055 + 0.87fy/Es), Es = 2×10⁵ N/mm²; Mu,lim = 0.36(xu,max/d)(1 − 0.42xu,max/d)·fck·b·d²\nSingly reinforced: Ast = (0.5fck/fy)[1 − √(1 − 4.6Mu/(fck·b·d²))]·b·d\nDoubly reinforced: Asc = (Mu − Mu,lim) / ((fsc − 0.446fck)(d − d′)); Ast = Ast,lim + Asc(fsc − 0.446fck)/(0.87fy); fsc from the Fig. 23 stress-strain curve at εsc = 0.0035(1 − d′/xu,max)\nCheck: xu = 0.87fy·Ast/(0.36fck·b); Mu = 0.87fy·Ast·d(1 − Ast·fy/(b·d·fck)) while xu ≤ xu,max, otherwise Mu,lim\nT-beam: Annex G-2 (flange force 0.45fck(bf − b)·yf, yf = Df or 0.15xu + 0.65Df)\nShear: τv = Vu/(b·d); τc from Table 19; Vus = Vu − τc·b·d; sv = 0.87fy·Asv·d/Vus, at most min(0.75d, 300 mm, 0.87fy·Asv/(0.4b))',
    note: 'Educational aid for IS 456:2000 limit state design. It does not check deflection, crack width, detailing, curtailment or anchorage, and it takes Asc with the displaced concrete deducted, as in SP 16. A licensed structural engineer must verify real designs.',
  },
  {
    id: 'development-length-lap-is456', name: 'Development length and lap length (IS 456)', type: 'calc', group: 'Reinforced concrete design',
    desc: 'Development length, lap splice length and hook anchorage of reinforcement bars by IS 456 for any grade and bar size.',
    keywords: ['development length calculator', 'lap length calculator', 'anchorage length', 'ld 47 phi', 'bond stress', 'hook length', 'lap splice', 'rebar overlap length', 'tmt bar', 'IS 456 26.2', 'civil engineering', 'steel lap'],
    inputs: [
      N('phi', 'Bar diameter φ', 16, { unit: 'mm', gt: 0, max: 50 }),
      S('fck', 'Concrete grade', GRADE_OPTS, '25'),
      S('fy', 'Steel grade', STEEL_OPTS, '500'),
      S('barType', 'Bar surface', [['deformed', 'Deformed (TMT or HYSD)'], ['plain', 'Plain']]),
      N('stressRatio', 'Bar stress as a fraction of 0.87fy', 1, { min: 0.1, max: 1, help: '1 for the full design stress; a lower stress shortens Ld' }),
      S('bend', 'End bend or hook', [['0', 'None'], ['45', '45° bend'], ['90', '90° bend'], ['135', '135° bend'], ['180', '180° hook (U-type)']], '90'),
      S('lapFactor', 'Lap condition (cl. 26.2.5.1 c)', [['1', 'Normal'], ['1.4', 'Top bar with cover under 2φ, or a corner or laps closer than 75 mm or 6φ (× 1.4)'], ['2', 'Both conditions (× 2)']]),
    ],
    compute({ phi, fck, fy, barType, stressRatio, bend, lapFactor }) {
      const deformed = barType === 'deformed';
      const k = +lapFactor;
      const r = development({ phi, fck: +fck, fy: +fy, deformed, ratio: stressRatio });
      const times = (len) => `${round(len / phi, 1)}φ`;
      const anchor = bendAnchorage(+bend, phi);
      const rows = [
        { label: 'Development length Ld (tension)', value: r.ld, unit: 'mm', fmt: 0, hint: `${times(r.ld)} for σs = ${round(r.stress, 1)} N/mm²` },
        { label: 'Design bond stress τbd in tension', value: r.tension, unit: 'N/mm²', fmt: 2, hint: `${deformed ? 'Plain-bar value × 1.6 for deformed bars' : 'Plain bars'} (cl. 26.2.1.1)` },
        { label: 'Design bond stress τbd in compression', value: r.compression, unit: 'N/mm²', fmt: 2, hint: 'Tension value × 1.25' },
        { label: 'Development length in compression Ldc', value: r.ldc, unit: 'mm', fmt: 0, hint: times(r.ldc) },
        { label: 'Lap length in flexural tension', value: r.lapFlexure * k, unit: 'mm', fmt: 0, hint: `${times(r.lapFlexure * k)}: the larger of Ld and 30φ${k > 1 ? `, × ${k}` : ''}` },
        { label: 'Lap length in direct tension', value: r.lapDirect * k, unit: 'mm', fmt: 0, hint: `${times(r.lapDirect * k)}: the larger of 2Ld and 30φ${k > 1 ? `, × ${k}` : ''}` },
        { label: 'Lap length in compression', value: r.lapCompression, unit: 'mm', fmt: 0, hint: `${times(r.lapCompression)}: the larger of Ldc and 24φ` },
        { label: 'Least straight length of a lap', value: r.straightLap, unit: 'mm', fmt: 0, hint: 'The larger of 15φ and 200 mm' },
        +bend > 0 && { label: 'Anchorage value of the bend or hook', value: anchor, unit: 'mm', fmt: 0, hint: `${times(anchor)}: 4φ for each 45° turn, at most 16φ` },
        +bend > 0 && { label: 'Straight length still needed beyond it', value: Math.max(0, r.ld - anchor), unit: 'mm', fmt: 0, hint: 'Ld less the anchorage value of the bend' },
      ];
      if (phi > 36) rows.push({ label: 'Warning', value: 'Bars over 36 mm should not be lapped (cl. 26.2.5.1 a): use welding or mechanical couplers' });
      if (!deformed && !(+bend > 0)) rows.push({ label: 'Warning', value: 'Plain bars in tension should normally have end hooks (cl. 26.2.2.1)' });
      return {
        rows,
        table: {
          head: ['Concrete grade', ...STEELS.map((f) => `Fe${f}`)],
          rows: GRADES.map((g) => [`M${g}`, ...STEELS.map((f) => round(development({ phi: 1, fck: g, fy: f, deformed, ratio: stressRatio }).ld, 1))]),
          fmt: ['num', 1, 1, 1],
          caption: `Ld/φ in tension for ${deformed ? 'deformed' : 'plain'} bars at ${stressRatio} × 0.87fy`,
        },
      };
    },
    formula: 'Ld = φ·σs / (4·τbd), with σs = 0.87fy × stress ratio\nτbd for plain bars in tension: M20 1.2, M25 1.4, M30 1.5, M35 1.7, M40 and above 1.9 N/mm²; × 1.6 for deformed bars; × 1.25 in compression\nLap length: flexural tension max(Ld, 30φ); direct tension max(2Ld, 30φ); compression max(Ldc, 24φ); × 1.4 or × 2 for the cover and spacing conditions of cl. 26.2.5.1 (c)\nAnchorage value of a bend: 4φ for each 45° turn, at most 16φ (a standard U-hook is 16φ)',
    note: 'Educational aid for IS 456:2000 cl. 26.2. Bundled bars (Ld + 10 %, 20 % or 33 %), top-cast bars of deep members and special exposure need extra checks. Follow the structural drawing for real detailing.',
  },

  // ---------- Building materials ----------
  {
    id: 'concrete-mix-design-is10262', name: 'Concrete mix design (IS 10262 and IS 456)', type: 'calc', group: 'Building materials',
    desc: 'Trial concrete mix per IS 10262 and IS 456: water, cement, sand and aggregate per m³ and 1:x:y proportions.',
    keywords: ['concrete mix design', 'IS 10262', 'm25 mix design', 'm30 mix design', 'mix proportion', 'target mean strength', 'water cement ratio', 'absolute volume method', 'trial mix', 'cement sand aggregate per cubic metre', 'concrete technology', 'nominal vs design mix'],
    inputs: [
      S('grade', 'Concrete grade', MIX_GRADES.map((g) => [String(g), `M${g}`]), '30'),
      N('sd', 'Standard deviation', null, { unit: 'N/mm²', min: 2, max: 8, optional: true, help: 'Leave blank for IS 10262 Table 1: 4.0 for M20 and M25, 5.0 for M30 and above' }),
      S('exposure', 'Exposure condition', EXPOSURES, 'moderate'),
      S('member', 'Concrete type', [['rc', 'Reinforced concrete'], ['pcc', 'Plain concrete']]),
      S('maxSize', 'Nominal maximum size of aggregate', [['10', '10 mm'], ['20', '20 mm'], ['40', '40 mm']], '20'),
      N('slump', 'Slump', 100, { unit: 'mm', min: 25, max: 200 }),
      S('shape', 'Coarse aggregate shape', SHAPES, 'angular'),
      S('zone', 'Fine aggregate grading (IS 383)', [['I', 'Zone I (coarse)'], ['II', 'Zone II'], ['III', 'Zone III'], ['IV', 'Zone IV (fine)']], 'II'),
      N('wc', 'Water-cement ratio from your strength curve', 0.45, { min: 0.25, max: 0.7, optional: true, help: 'The lower of this and the IS 456 limit is used; leave blank to start from the limit' }),
      N('spPct', 'Superplasticiser dose', 1, { unit: '% of cement', min: 0, max: 3 }),
      N('spRed', 'Water reduction at that dose', 20, { unit: '%', min: 0, max: 35, help: 'From trials; IS 10262 says 20 % and above for superplasticisers' }),
      C('pump', 'Pumped concrete (coarse aggregate 10 % less)'),
      N('sgCement', 'Specific gravity of cement', 3.15, { min: 2.5, max: 3.5 }),
      N('sgFa', 'Specific gravity of fine aggregate', 2.64, { min: 2, max: 3.2 }),
      N('sgCa', 'Specific gravity of coarse aggregate', 2.74, { min: 2, max: 3.2 }),
      N('sgSp', 'Specific gravity of superplasticiser', 1.145, { min: 1, max: 1.4 }),
      N('freeFa', 'Free moisture in fine aggregate', 0, { unit: '%', min: -5, max: 20, help: 'Surface moisture on the sand; negative when dry sand will absorb water' }),
      N('freeCa', 'Free moisture in coarse aggregate', 0, { unit: '%', min: -5, max: 10, help: 'Negative when dry aggregate will absorb water' }),
    ],
    compute(v) {
      const m = mixDesign({ ...v, grade: +v.grade, size: +v.maxSize });
      return {
        rows: mixRows(v, m),
        table: {
          head: ['Material', 'Mass per m³, saturated surface-dry (kg)', 'Absolute volume (m³)', 'Batch mass for the field (kg per m³)'],
          rows: [
            ['Cement', m.cement, m.vCement, m.cement],
            ['Water', m.water, m.vWater, m.waterField],
            ['Superplasticiser', m.sp, m.vSp, m.sp],
            ['Fine aggregate', m.fine, m.vFine, m.fineField],
            ['Coarse aggregate', m.coarse, m.vCoarse, m.coarseField],
            ['Total', m.density, m.vCement + m.vWater + m.vSp + m.vFine + m.vCoarse, m.cement + m.waterField + m.sp + m.fineField + m.coarseField],
          ],
          fmt: ['num', 1, 4, 1],
          caption: 'Mix per cubic metre of compacted concrete',
        },
      };
    },
    formula: 'Target strength f′ck = fck + 1.65s (s from Table 1 if not given)\nWater = Table 2 value (208, 186, 165 kg/m³ for 10, 20, 40 mm at 25 to 50 mm slump, angular aggregate) − 0, 10, 20, 25 kg for the aggregate shape, + 3 % for every 25 mm of slump above 50, × (1 − water reduction of the admixture)\nw/c = the lower of your value and the IS 456 Table 5 limit; cement = water / (w/c), but not below the Table 5 minimum (changed by Table 6 for 10 and 40 mm aggregate) and at most 450 kg/m³\nCoarse fraction = Table 3 value at w/c 0.5, ± 0.01 for each 0.05 the w/c is below or above 0.5, rounded to 0.01, × 0.9 for pumped concrete\nAll-in aggregate volume = 1 − (C/(SGc × 1000) + W/1000 + Sp/(SGsp × 1000)); coarse = fraction × volume × SG × 1000; fine = (1 − fraction) × volume × SG × 1000\nField batch: aggregate × (1 + free moisture); water − the moisture the aggregates carry',
    note: 'A trial mix only, as in IS 10262:2009 (the 2019 revision changes some values, so check the edition your specification calls for). Confirm it with laboratory trial batches and cube tests, adjusting the water and the admixture for the slump. IS 10262 ignores entrapped air in the volume balance.',
  },

  // ---------- Strength of materials ----------
  {
    id: 'composite-section-properties', name: 'Composite section properties (centroid and moment of inertia)', type: 'calc', group: 'Strength of materials',
    desc: 'Centroid, second moment of area and section moduli of a built-up section from rectangles, circles and cut-outs.',
    keywords: ['centroid of composite section', 'moment of inertia of T section', 'L section', 'channel section', 'parallel axis theorem', 'built-up section', 'section modulus', 'radius of gyration', 'second moment of area', 'composite area', 'centre of gravity of section', 'I section'],
    inputs: [
      TA('parts', 'Parts: type, b, h, x, y (one per line)', 'R, 1000, 120, 0, 380\nR, 230, 380, 385, 0', { rows: 6, maxLength: 5000, help: 'R rectangle (width b, height h), C circle (diameter b; the h column may be left out), T isosceles triangle (base b, height h, apex up). x, y is the lower-left corner of the part\'s bounding box in one common frame. Put a minus before the type (-C) for a hole.' }),
      S('unit', 'Unit of length', ['mm', 'cm', 'm', 'in']),
    ],
    compute({ parts, unit }) {
      const s = sectionProps(parseParts(parts));
      const [l2, l3, l4] = [`${unit}²`, `${unit}³`, `${unit}⁴`];
      const body = s.rows.map((r, i) => [
        `${i + 1}. ${r.hole ? 'Hole: ' : ''}${SHAPE_NAMES[r.type]} ${r.type === 'C' ? `⌀${r.b}` : `${r.b} × ${r.h}`}`,
        r.sign * r.area, r.xc, r.yc, r.sign * r.ix, r.sign * r.ady2, r.sign * r.iy, r.sign * r.adx2,
      ]);
      const rows = [
        { label: 'Total area A', value: s.area, unit: l2 },
        { label: 'Centroid x̄ from the origin', value: s.xc, unit },
        { label: 'Centroid ȳ from the origin', value: s.yc, unit },
        { label: 'Second moment of area Ixx', value: s.ixx, unit: l4, hint: 'About the centroidal x-axis' },
        { label: 'Second moment of area Iyy', value: s.iyy, unit: l4, hint: 'About the centroidal y-axis' },
        { label: 'Product of inertia Ixy', value: s.symmetric ? 0 : s.ixy, unit: l4, hint: s.symmetric ? 'Zero: the section is symmetric about a centroidal axis' : 'The principal axes are tilted' },
        { label: 'Section modulus Zt (top fibre)', value: s.ixx / s.top, unit: l3, hint: `Ixx / ${round(s.top, 3)} ${unit}, the top fibre above the centroid` },
        { label: 'Section modulus Zb (bottom fibre)', value: s.ixx / s.bottom, unit: l3, hint: `Ixx / ${round(s.bottom, 3)} ${unit}, the bottom fibre below the centroid` },
        { label: 'Section modulus Zl (left fibre)', value: s.iyy / s.left, unit: l3, hint: `Iyy / ${round(s.left, 3)} ${unit}` },
        { label: 'Section modulus Zr (right fibre)', value: s.iyy / s.right, unit: l3, hint: `Iyy / ${round(s.right, 3)} ${unit}` },
        { label: 'Radius of gyration rx', value: s.rx, unit },
        { label: 'Radius of gyration ry', value: s.ry, unit },
        !s.symmetric && { label: 'Principal moment I1 (maximum)', value: s.i1, unit: l4 },
        !s.symmetric && { label: 'Principal moment I2 (minimum)', value: s.i2, unit: l4 },
        !s.symmetric && { label: 'Angle of the I1 axis from the x-axis', value: s.angle, unit: '° counter-clockwise', fmt: 2 },
      ];
      return {
        rows,
        table: {
          head: ['Part', `Area (${l2})`, `Own x̄ (${unit})`, `Own ȳ (${unit})`, `Own Ixx (${l4})`, `A·dy² (${l4})`, `Own Iyy (${l4})`, `A·dx² (${l4})`],
          rows: [...body, ['Total', s.area, s.xc, s.yc, ...[4, 5, 6, 7].map((c) => sum(body.map((r) => r[c])))]],
          caption: 'Parts about the centroid of the whole section (holes are negative)',
        },
      };
    },
    formula: 'A = ΣAᵢ (holes negative); x̄ = ΣAᵢxᵢ / A; ȳ = ΣAᵢyᵢ / A\nIxx = Σ(Iᵢ + Aᵢ(yᵢ − ȳ)²); Iyy = Σ(Iᵢ + Aᵢ(xᵢ − x̄)²) (parallel axis theorem)\nIxy = ΣAᵢ(xᵢ − x̄)(yᵢ − ȳ), since each part is symmetric about its own axes\nRectangle bh³/12 and hb³/12; circle πd⁴/64; isosceles triangle bh³/36 and hb³/48 with its centroid h/3 above the base\nI1, I2 = (Ixx + Iyy)/2 ± √(((Ixx − Iyy)/2)² + Ixy²); tan 2θ = −2Ixy / (Ixx − Iyy)\nZ = I / distance to the extreme fibre; r = √(I / A)',
    note: 'Draw every part in one frame and one unit, and keep holes inside the solid parts. Triangles are isosceles with the apex up; a hole must not stick out of the solid parts.',
  },
      {
        id: 'failure-theories-fos', name: 'Factor of safety by failure theories', type: 'calc', group: 'Strength of materials',
        desc: 'Factor of safety by maximum principal stress, Tresca, von Mises and Mohr–Coulomb theories from a 2D or 3D stress state.',
        keywords: ['theories of failure', 'von mises stress', 'tresca', 'maximum shear stress theory', 'maximum principal stress theory', 'distortion energy theory', 'factor of safety', 'rankine theory', 'mohr coulomb', 'equivalent stress', 'machine design'],
        inputs: [
          S('state', 'Stress state', [['plane', 'Plane stress: σx, σy, τxy'], ['principal', 'Principal stresses: σ1, σ2, σ3']]),
          N('sx', 'Normal stress σx', 80, { unit: 'MPa', optional: true, min: -1e6, max: 1e6, help: 'Plane stress; tension is positive' }),
          N('sy', 'Normal stress σy', -40, { unit: 'MPa', optional: true, min: -1e6, max: 1e6 }),
          N('txy', 'Shear stress τxy', 30, { unit: 'MPa', optional: true, min: -1e6, max: 1e6 }),
          N('p1', 'Principal stress σ1', 120, { unit: 'MPa', optional: true, min: -1e6, max: 1e6, help: 'Principal stresses, in any order' }),
          N('p2', 'Principal stress σ2', 40, { unit: 'MPa', optional: true, min: -1e6, max: 1e6 }),
          N('p3', 'Principal stress σ3', 0, { unit: 'MPa', optional: true, min: -1e6, max: 1e6 }),
          S('material', 'Material', [['ductile', 'Ductile: it yields'], ['brittle', 'Brittle: it fractures']]),
          N('sy0', 'Yield strength Sy', 250, { unit: 'MPa', optional: true, gt: 0, max: 1e6, help: 'Ductile materials' }),
          N('nu', 'Poisson’s ratio ν', 0.3, { optional: true, min: 0, max: 0.5, help: 'Ductile materials: used by the strain theories' }),
          N('sut', 'Ultimate tensile strength Sut', 400, { unit: 'MPa', optional: true, gt: 0, max: 1e6, help: 'Brittle materials' }),
          N('suc', 'Ultimate compressive strength Suc', 600, { unit: 'MPa', optional: true, gt: 0, max: 1e6, help: 'Brittle materials; enter it as a positive number' }),
        ],
        compute: failureRows,
        formula: 'Plane stress: σ1, σ2 = (σx + σy)/2 ± √(((σx − σy)/2)² + τxy²), with σ3 = 0\nDuctile (strength Sy): maximum principal stress n = Sy / max|σi|; Tresca n = Sy / (σ1 − σ3)\nvon Mises σ′ = √(½[(σ1 − σ2)² + (σ2 − σ3)² + (σ3 − σ1)²]) (plane stress √(σx² − σxσy + σy² + 3τxy²)), n = Sy / σ′\nSt Venant n = Sy / largest |σi − ν(σj + σk)|; Haigh (strain energy): σ1² + σ2² + σ3² − 2ν(σ1σ2 + σ2σ3 + σ3σ1) = (Sy / n)²\nBrittle: Coulomb–Mohr n = 1 / (σ1/Sut − σ3/Suc) when σ1 ≥ 0 ≥ σ3, Sut/σ1 when both are tensile, Suc/|σ3| when both are compressive; maximum normal stress n = Sut/σ1 or Suc/|σ3|',
        note: 'For static loading of isotropic materials, with every stress in one consistent unit (MPa shown). Von Mises fits ductile metals best and Tresca is slightly more conservative; Coulomb–Mohr suits brittle ones. Fatigue, notches and temperature are not included.',
      },

      // ---------- Quantity estimating ----------
      {
        id: 'bar-bending-schedule', name: 'Bar bending schedule (cutting length and steel weight)', type: 'calc', group: 'Quantity estimating',
        desc: 'Cutting length and weight of straight, hooked, bent, cranked and stirrup bars, with a bar bending schedule and steel totals by diameter.',
        keywords: ['bar bending schedule', 'bbs', 'cutting length of stirrup', 'crank bar length', 'bent up bar', 'steel quantity', 'rebar weight', 'hook length 9d', 'bend deduction', 'reinforcement schedule', 'steel per cubic metre', 'sariya cutting length'],
        inputs: [
          TA('bars', 'Bars: mark, shape, diameter, nos, members, A, B (one per line)', 'B1, S, 16, 2, 1, 6000\nB2, C, 16, 2, 1, 6000, 400\nB3, S, 12, 2, 1, 3000\nB4, ST, 8, 40, 1, 180, 400', {
            rows: 6, maxLength: 5000,
            help: `Lengths in mm; nos is bars per member and members is how many members. Shapes: ${Object.entries(BAR_SHAPES).map(([k, n]) => `${k} ${n.toLowerCase()}`).join('; ')}. A is the length (stirrup: outer width; ring: outer diameter) and B is the second dimension (cranked: crank depth; stirrup: outer depth), needed for L, U, C and ST only.`,
          }),
          N('hookAllow', 'Hook allowance per 180° hook', 9, { unit: '× d', min: 0, max: 20 }),
          N('stirHook', 'Extension of each 135° stirrup hook', 10, { unit: '× d', min: 0, max: 20 }),
          N('bend90', 'Deduction at each 90° bend', 2, { unit: '× d', min: 0, max: 4, help: 'Standard deductions: 45° = 1d, 90° = 2d, 135° = 3d, 180° = 4d' }),
          N('crankK', 'Extra length added by each crank', 0.42, { unit: '× crank depth', min: 0, max: 2, help: '0.42 for a 45° crank (exactly 0.414); about 0.27 for 30° and 0.58 for 60°' }),
          N('wastage', 'Wastage and laps allowance', 3, { unit: '%', min: 0, max: 15 }),
          N('concVol', 'Volume of concrete', null, { optional: true, gt: 0, max: 1e7, unit: 'm³', help: 'Optional: gives the steel per cubic metre' }),
        ],
        compute: barRows,
        formula: 'Unit weight = d² / 162.2 kg/m (d in mm, steel 7850 kg/m³); weight = cutting length × number of bars × unit weight\nS straight = A; H = A + 2 × hook allowance × d; L = A + B − 90° deduction × d; U = A + 2B − 2 × 90° deduction × d\nC cranked = A + 2 × crank factor × B (two cranks)\nST stirrup = 2(A + B) + 2 × hook extension × d − 4 × 90° deduction × d (= 2(A + B) + 12d with the defaults)\nR ring = π(A − d) + 2 × hook extension × d',
        note: 'Hook and bend conventions differ slightly between SP 34, IS 2502 and site practice, so the allowances are editable. Follow the drawing notes for billing.',
      },

      // ---------- Architecture and planning ----------
      {
        id: 'far-fsi-plot-calculator', name: 'FAR / FSI, plot coverage and buildable area calculator', type: 'calc', group: 'Architecture and planning',
        desc: 'Permissible built-up area, floors and buildable footprint from plot size, FAR or FSI, ground coverage and setbacks.',
        keywords: ['FSI calculator', 'FAR calculator', 'floor area ratio', 'floor space index', 'plot coverage', 'ground coverage', 'setback calculator', 'buildable area', 'permissible built up area', 'number of floors', 'building bylaws', 'TDR'],
        inputs: [
          S('unit', 'Unit of length', [['m', 'Metres'], ['ft', 'Feet']]),
          N('plotL', 'Plot length (depth)', 30, { gt: 0, max: 1e5, help: 'Front setback and rear setback are taken along this side' }),
          N('plotW', 'Plot width (frontage)', 20, { gt: 0, max: 1e5, help: 'The two side setbacks are taken along this side' }),
          N('far', 'FAR or FSI', 1.5, { min: 0.1, max: 20, help: 'Floor area ratio allowed by the local rules' }),
          N('cov', 'Maximum ground coverage', 60, { unit: '%', min: 1, max: 100 }),
          N('front', 'Front setback', 3, { min: 0, max: 1e4 }),
          N('rear', 'Rear setback', 3, { min: 0, max: 1e4 }),
          N('side1', 'Left side setback', 1.5, { min: 0, max: 1e4 }),
          N('side2', 'Right side setback', 1.5, { min: 0, max: 1e4 }),
          N('exempt', 'Share of built-up area not counted in FAR', 0, { unit: '%', min: 0, max: 50, help: 'Such as stairs, lifts or parking, where the local rules leave them out' }),
          N('built', 'Built-up area already counted', null, { optional: true, min: 0, max: 1e9, help: 'Optional: gives the FAR used and the balance' }),
        ],
        compute: planRows,
        formula: 'FAR (FSI) = total floor area of all storeys ÷ plot area; ground coverage = footprint ÷ plot area\nEnvelope = (length − front − rear) × (width − left − right); footprint = the smaller of the coverage footprint and the envelope\nBuilt-up limit = FAR × plot area ÷ (1 − share not counted); floors = limit ÷ footprint',
        note: 'FAR, coverage and setbacks are set by the local authority and change over time: enter the values from its current rules. Definitions follow the National Building Code of India, Part 3. Educational estimate only.',
      },
];
