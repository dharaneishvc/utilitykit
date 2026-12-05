import { fail, round } from '../core/kit.js';
import { N, I, S, TA } from '../lib/inputs.js';
import { parseStations, earthwork, roofSheets, CAP_LAP } from '../lib/engineering-structures-b-estimate.js';
import { roomAcoustics } from '../lib/engineering-structures-b-acoustics.js';
import { SCALE_LABELS, SHEET_NAMES, MM, scaleN, scaleName, ratioText, feetInches, printable, fitScales, tightestN } from '../lib/engineering-structures-b-scale.js';
import { columnDesign, SLENDER, MIN_PERCENT, MAX_PERCENT } from '../lib/engineering-structures-b-column.js';
import { JOINTS, TOLERANCE, parseSpans, analyse, distribution, maxSagging, momentAt, shearAt } from '../lib/engineering-structures-b-beam.js';
import { HEAD as DIMENSION_HEAD, ROWS as DIMENSION_ROWS } from '../lib/engineering-structures-b-dimensions.js';

const SQFT = 10.763910416709722; // square feet in one square metre

const sizeText = (w, h) => `${+w.toFixed(1)} × ${+h.toFixed(1)} mm`;
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function fitRows({ sheet, margin, objW, objH }) {
  const area = printable(sheet, margin);
  const all = fitScales(objW * 1000, objH * 1000, area);
  const [best, ...otherMetric] = all.filter((s) => !s.imperial && s.fit);
  if (!best) fail(`A ${objW} × ${objH} m object does not fit on an ${sheet} sheet even at 1:1000: use a bigger sheet or draw it in parts`);
  const [bestImperial, ...otherImperial] = all.filter((s) => s.imperial && s.fit);
  const names = (list) => list.map((s) => s.label).join(', ') || 'None';
  return {
    rows: [
      { label: 'Largest standard metric scale that fits', value: best.label, hint: `Drawing ${sizeText(best.w, best.h)} on a ${best.fit} ${sheet} sheet` },
      { label: `Printable area on ${sheet}`, value: `${area[0]} × ${area[1]}`, unit: 'mm', hint: `Landscape, ${margin} mm margin on every edge` },
      { label: 'Largest imperial scale that fits', value: bestImperial ? scaleName(bestImperial.label, bestImperial.n) : 'None fits', hint: bestImperial && `Drawing ${sizeText(bestImperial.w, bestImperial.h)}, ${bestImperial.fit}` },
      { label: 'Tightest scale that fits (any ratio)', value: ratioText(tightestN(objW * 1000, objH * 1000, area)), hint: 'Type it as a custom scale' },
      { label: 'Smaller metric scales that also fit', value: names(otherMetric) },
      { label: 'Smaller imperial scales that also fit', value: names(otherImperial) },
    ],
    table: {
      head: ['Scale', 'Ratio', 'Drawing width (mm)', 'Drawing height (mm)', 'Fits the sheet?'],
      rows: all.map((s) => [s.label, ratioText(s.n), round(s.w, 1), round(s.h, 1), s.fit ? `Yes, ${s.fit}` : 'No']),
      fmt: ['num', 'num', 1, 1, 'num'],
      caption: `${objW} × ${objH} m object on ${sheet}, largest scale first`,
    },
  };
}

const pct = (x) => `${round(x, 2)}%`;
const chartRatio = (x) => Math.min(0.2, Math.max(0.05, Math.round(x * 20) / 20)).toFixed(2); // SP 16 charts exist for d'/D = 0.05, 0.10, 0.15 and 0.20

function columnRows(v, d) {
  const { dd: D, b, bar, height: L } = v;
  const verdict = (r) => (r > SLENDER ? `slender, above ${SLENDER}` : `short, ${SLENDER} or less`);
  const ecc = (label, name, e, dim) => ({
    label, value: round(e, 1), unit: 'mm',
    hint: `L/500 + ${name}/30 = ${round(L / 500 + dim / 30, 1)} mm, at least 20 mm; 0.05 ${name} = ${round(dim / 20, 1)} mm, so it is ${e <= dim / 20 ? 'within' : 'above'} the limit`,
  });
  const moment = (label, value, mu, e, add, dRatio) => ({
    label, value: round(value, 4),
    hint: `Mu = ${round(mu, 1)} kN·m = Pu × ${round(e, 1)} mm${add ? ` + ${round(add, 1)} kN·m additional moment` : ''}; d'/dimension = ${round(dRatio, 2)}, use the chart for ${chartRatio(dRatio)}`,
  });
  const common = [
    { label: 'Lateral ties', value: `${d.tie.dia} mm at ${d.tie.pitch} mm c/c`, hint: `Diameter at least ${bar}/4 and 6 mm; pitch at most the least of ${Math.min(b, D)} mm (least dimension), 16 × ${bar} = ${16 * bar} mm and 300 mm, rounded down to 25 mm` },
    { label: 'Slenderness lex/D', value: round(d.rx, 2), hint: `${verdict(d.rx)}: lex = ${v.kx} × ${L} = ${round(v.kx * L, 1)} mm, D = ${D} mm` },
    { label: 'Slenderness ley/b', value: round(d.ry, 2), hint: `${verdict(d.ry)}: ley = ${v.ky} × ${L} = ${round(v.ky * L, 1)} mm, b = ${b} mm` },
    ecc('Minimum eccentricity ex, along D', 'D', d.ex, D),
    ecc('Minimum eccentricity ey, along b', 'b', d.ey, b),
    d.addX > 0 && { label: 'Additional moment Max', value: round(d.addX, 2), unit: 'kN·m', hint: 'Pu·D/2000 × (lex/D)², for the slender direction' },
    d.addY > 0 && { label: 'Additional moment May', value: round(d.addY, 2), unit: 'kN·m', hint: 'Pu·b/2000 × (ley/b)², for the slender direction' },
  ];
  if (!d.axial) {
    const why = d.rx > SLENDER || d.ry > SLENDER ? 'The column is slender' : 'The minimum eccentricity is above 0.05 of the dimension';
    return [
      { label: 'Design route', value: 'Axial load with moment: SP 16 chart', hint: `${why}, so Cl. 39.3 does not apply. Read p/fck from the chart for fy and d'/D, then Asc = p·b·D/100 (${MIN_PERCENT}% to ${MAX_PERCENT}%)` },
      { label: 'Pu ÷ (fck·b·D)', value: round(d.chart.p, 4) },
      moment('Mux ÷ (fck·b·D²), moment in the plane of D', d.chart.mx, d.mux, d.ex, d.addX, d.chart.dx),
      moment('Muy ÷ (fck·D·b²), moment in the plane of b', d.chart.my, d.muy, d.ey, d.addY, d.chart.dy),
      ...common,
    ];
  }
  return [
    { label: 'Steel required, Asc', value: round(d.asc), unit: 'mm²', fmt: 'int', hint: d.asc > 0 ? 'Asc = (Pu − 0.4·fck·Ag) ÷ (0.67·fy − 0.4·fck)' : 'The concrete alone carries the load (0.4·fck·Ag is at least Pu), so the minimum steel governs' },
    { label: 'Steel percentage required', value: round((d.asc / d.ag) * 100, 2), fmt: 'pct', hint: `Minimum ${MIN_PERCENT}% = ${round(d.min)} mm², maximum ${MAX_PERCENT}% = ${round(d.max)} mm² of the gross area ${d.ag} mm²` },
    { label: 'Bars adopted', value: `${d.n} bars of ${bar} mm`, hint: `${round(d.provided)} mm² = ${pct((d.provided / d.ag) * 100)} of the gross area; at least 4 bars, usually under 4% where bars lap` },
    { label: 'Bar layout', value: `${d.kw + 1} on each ${b} mm face, ${d.kh + 1} on each ${D} mm face`, hint: `Corner bars are shared; centres at most ${round(Math.max(d.gapW, d.gapH))} mm apart (limit 300 mm), clear spacing ${round(d.clear)} mm` },
    { label: 'Capacity with these bars', value: round(d.capacity, 1), unit: 'kN', hint: `Pu = 0.4·fck·Ac + 0.67·fy·Asc against the load of ${v.pu} kN` },
    ...common,
  ];
}

const num2 = (x) => round(x, 2) + 0; // + 0 turns -0 into 0
const numList = (xs) => xs.map(num2).join(', ');
const QUARTERS = [0, 0.25, 0.5, 0.75, 1];

function beamRows(b, hc, fixedEnds) {
  const reach = (i) => `${JOINTS[i]}–${JOINTS[i + 1]}`;
  const sag = b.spans.map(maxSagging);
  const topSag = sag.reduce((best, s, i) => (s.m > best.m ? { ...s, i } : best), { m: -1 });
  const topHog = b.supports.reduce((best, s, j) => (s.moment > best.m ? { m: s.moment, j } : best), { m: -1 });
  const largest = topHog.m > topSag.m
    ? { m: topHog.m, where: `Hogging at support ${JOINTS[topHog.j]}` }
    : { m: topSag.m, where: `Sagging in span ${topSag.i + 1} (${reach(topSag.i)}), ${num2(topSag.x)} m from ${JOINTS[topSag.i]}` };
  const gap = Math.max(...hc.final.map((x, i) => Math.abs(x - b.ends[i])));
  return [
    { label: 'Largest bending moment', value: num2(largest.m), unit: 'kN·m', fmt: 2, hint: largest.where },
    ...b.supports.map((s, j) => ({
      label: `Moment at support ${JOINTS[j]} (hogging)`, value: num2(s.moment), unit: 'kN·m', fmt: 2,
      hint: fixedEnds[j] ? 'Fixed end: no rotation' : `Rotation EI·θ = ${num2(s.theta)} kN·m², clockwise positive; divide by EI in kN·m² for radians`,
    })),
    ...b.supports.map((s, j) => ({
      label: `Reaction at support ${JOINTS[j]}`, value: num2(s.reaction), unit: 'kN', fmt: 2,
      hint: `Shear ${[s.left !== null && `just left ${num2(s.left)} kN`, s.right !== null && `just right ${num2(s.right)} kN`].filter(Boolean).join(', ')}`,
    })),
    ...sag.map((s, i) => ({
      label: `Maximum sagging moment, span ${i + 1} (${reach(i)})`, value: num2(s.m), unit: 'kN·m', fmt: 2,
      hint: s.m > 0 ? `${num2(s.x)} m from ${JOINTS[i]}` : 'The span is hogging along its whole length',
    })),
    ...b.spans.map((s, i) => ({
      label: `Span ${i + 1} (${reach(i)}): M at 0, L/4, L/2, 3L/4, L`, value: numList(QUARTERS.map((q) => momentAt(s, q * s.L))), unit: 'kN·m',
      hint: `At x = ${numList(QUARTERS.map((q) => q * s.L))} m. Shear V = ${numList(QUARTERS.map((q) => shearAt(s, q * s.L)))} kN (a point load counts from its own section onwards)`,
    })),
    {
      label: 'Balancing rounds in the moment-distribution table', value: hc.rounds,
      hint: hc.converged
        ? `Every joint is within ${TOLERANCE} kN·m of balance; the table's final moments differ from the exact values by at most ${round(gap, 3)} kN·m`
        : `Stopped with ${round(hc.unbalanced, 3)} kN·m still unbalanced: use the exact values`,
    },
  ];
}

function distributionTable(hc, exact) {
  const dash = '—';
  const step = (x) => (x === 0 ? dash : num2(x));
  return {
    head: ['Step', ...hc.names],
    rows: [
      ['Distribution factors', ...hc.df.map((d) => (d === null ? dash : d.toFixed(3)))],
      ...hc.steps.map((s) => [s.label, ...s.values.map(step)]),
      ['Final end moments', ...hc.final.map(num2)],
      ['Exact (slope-deflection)', ...exact.map(num2)],
    ],
    fmt: ['num', ...hc.names.map(() => 2)],
    caption: 'Moment distribution: clockwise end moments on the members (kN·m)',
  };
}

export default [
  // ---------- Quantity estimating ----------
  {
    id: 'earthwork-volume-sections', name: 'Earthwork volume from cross-sections', type: 'calc', group: 'Quantity estimating',
    desc: 'Cross-section areas and earthwork volumes of cuttings or embankments by the end-area and prismoidal methods from station data.',
    keywords: ['earthwork calculation', 'cutting and filling volume', 'end area method', 'prismoidal formula', 'mean sectional area', 'embankment quantity', 'road earthwork', 'cross section area', 'highway estimating', 'canal earthwork', 'mitti ka kaam', 'cutting and banking'],
    inputs: [
      S('type', 'Earthwork', [['fill', 'Embankment (fill)'], ['cut', 'Cutting']]),
      N('width', 'Formation width', 10, { unit: 'm', gt: 0, max: 1000, help: 'Width of the road or canal at formation level' }),
      N('side', 'Side slope', 2, { unit: 'H per 1 V', min: 0, max: 20, help: '2 means 2 horizontal to 1 vertical; 0 for vertical sides' }),
      TA('stations', 'Stations: chainage (m), height or depth at the centre line (m)', '0, 0.8\n20, 1.2\n40, 1.5\n60, 1.1\n80, 0.6', { rows: 7, maxLength: 10000, help: 'One station per line, 2 to 200 stations, in any order' }),
    ],
    compute({ type, width, side, stations }) {
      const e = earthwork(parseStations(stations), width, side);
      const work = type === 'cut' ? 'cut' : 'fill';
      const rows = e.sections.map((s, i) => {
        const v = e.intervals[i];
        return [s.ch, s.h, round(s.area, 3), v ? v.length : '—', v ? round(v.endArea, 2) : '—', v ? round(v.prismoidal, 2) : '—'];
      });
      rows.push(['Total', '—', '—', e.length, round(e.endArea, 2), round(e.prismoidal, 2)]);
      return {
        rows: [
          { label: `Total ${work} volume, prismoidal method`, value: e.prismoidal, unit: 'm³', fmt: 2, hint: 'Exact when the ground changes steadily between stations' },
          { label: `Total ${work} volume, mean end-area method`, value: e.endArea, unit: 'm³', fmt: 2 },
          { label: 'Prismoidal correction', value: e.correction, unit: 'm³', fmt: 2, hint: 'Subtract it from the end-area volume: the end-area rule over-estimates' },
          { label: 'Length of the run', value: e.length, unit: 'm', hint: `Chainage ${e.sections[0].ch} to ${e.sections.at(-1).ch} m, ${plural(e.sections.length, 'section')}` },
          { label: 'Prismoidal volume per 100 m', value: (e.prismoidal / e.length) * 100, unit: 'm³', fmt: 2 },
        ],
        table: {
          head: ['Chainage (m)', 'Height h (m)', 'Section area (m²)', 'Interval to next (m)', 'End-area volume (m³)', 'Prismoidal volume (m³)'],
          rows,
          fmt: ['num', 'num', 3, 'num', 2, 2],
          caption: `Sections and interval volumes (${work})`,
        },
      };
    },
    formula: 'Level section: A = h(b + s·h), b = formation width, s = side slope (H per 1 V)\nMean end-area volume of an interval: V = L(A₁ + A₂)/2\nPrismoidal volume (height changing steadily between stations): V = L(A₁ + A₂)/2 − s·L(h₁ − h₂)²/6\nThe totals add the intervals between consecutive stations',
    note: 'Level cross-sections only: sections on cross-slopes need the two-level formula, and a run that changes from cut to fill needs separate zero-points. A quantity estimate: check it against the measured sections before billing.',
  },

  // ---------- Building materials ----------
  {
    id: 'roofing-sheet-calculator', name: 'Roofing sheet calculator', type: 'calc', group: 'Building materials',
    desc: 'Number of corrugated or profile roof sheets, rows, ridge caps and fasteners for a shed or house roof, with laps and wastage.',
    keywords: ['roofing sheet calculator', 'how many roof sheets', 'corrugated sheet calculator', 'gi sheet roof calculator', 'shed roof sheet quantity', 'tin shed sheet count', 'asbestos cement sheet', 'roof sheet overlap', 'ridge cap length', 'profile sheet calculator', 'chadar kitni lagegi', 'roof sheet ka hisab'],
    inputs: [
      S('kind', 'Roof type', [['gable', 'Gable (two slopes)'], ['mono', 'Mono-pitch (one slope)']]),
      N('l', 'Building length along the ridge', 12, { unit: 'm', gt: 0, max: 500 }),
      N('span', 'Building width (span)', 6, { unit: 'm', gt: 0, max: 100 }),
      N('slope', 'Roof slope', 20, { unit: '°', min: 3, max: 60 }),
      N('eave', 'Eaves overhang', 0.4, { unit: 'm', min: 0, max: 5, help: 'Beyond the wall on each side; a mono roof uses it at both the low and the high edge' }),
      N('gab', 'Gable overhang at each end', 0.3, { unit: 'm', min: 0, max: 5 }),
      N('sl', 'Sheet length', 3.05, { unit: 'm', min: 0.5, max: 12, help: '3.05 m is a 10 ft sheet' }),
      N('sw', 'Sheet overall width', 0.762, { unit: 'm', min: 0.3, max: 3, help: '0.762 m is a 30 in corrugated sheet' }),
      N('side', 'Side lap', 0.1, { unit: 'm', min: 0, max: 1 }),
      N('end', 'End lap', 0.15, { unit: 'm', min: 0, max: 1 }),
      N('waste', 'Wastage', 5, { unit: '%', min: 0, max: 50 }),
      I('fix', 'Fasteners per sheet', 6, { min: 0, max: 100 }),
      N('cap', 'Ridge cap length (gable only)', 1.8, { unit: 'm', min: 0.5, max: 6 }),
    ],
    compute({ kind, l, span, slope, eave, gab, sl, sw, side, end, waste, fix, cap }) {
      const gable = kind === 'gable';
      const r = roofSheets({ gable, l, span, slope, eave, gab, sl, sw, side, end, waste, fix, cap });
      return [
        { label: 'Roof sheets to buy', value: r.sheets, fmt: 'int', hint: `${r.across} across × ${plural(r.rows, 'row')} × ${plural(r.sides, 'slope')} = ${r.net}, plus ${waste}% wastage` },
        { label: 'Slope length per side', value: r.slopeLength, unit: 'm', fmt: 2, hint: `Run ${round(r.run, 2)} m at ${slope}°` },
        { label: 'Roof area', value: r.area, unit: 'm²', fmt: 2 },
        { label: 'Roof area in square feet', value: r.area * SQFT, unit: 'sq ft', fmt: 1 },
        { label: 'Effective cover width of one sheet', value: r.cover, unit: 'm', fmt: 3, hint: `${sw} m sheet less ${side} m side lap` },
        { label: 'Sheets across the length', value: r.across, fmt: 'int', hint: `To cover ${round(r.ridge, 2)} m` },
        { label: 'Rows of sheets up the slope', value: r.rows, fmt: 'int', hint: r.rows > 1 ? `${sl} m sheets with a ${end} m end lap` : `One ${sl} m sheet spans the slope` },
        { label: 'Sheets before wastage', value: r.net, fmt: 'int' },
        gable && { label: 'Ridge length', value: r.ridge, unit: 'm', fmt: 2 },
        gable && { label: 'Ridge caps', value: r.caps, fmt: 'int', hint: `${cap} m caps lapped ${CAP_LAP} m` },
        { label: 'Fasteners', value: r.fasteners, fmt: 'int', hint: `${fix} per sheet` },
      ];
    },
    formula: 'Run: gable = span/2 + eaves overhang; mono = span + 2 × eaves overhang\nSlope length = run / cos(slope);  ridge length = building length + 2 × gable overhang\nPieces to cover a length = ⌈(length − lap) / (piece size − lap)⌉, or 1 when one piece is long enough\nAcross = pieces of the sheet width with the side lap;  rows = pieces of the sheet length with the end lap\nSheets = ⌈across × rows × slopes × (1 + wastage)⌉;  ridge caps lap 0.15 m;  fasteners = sheets × per sheet',
    note: 'Follow the sheet maker’s laps, purlin spacing and fixing rules, and check the purlin spacing against the maker’s maximum span for the sheet thickness; high-wind areas need closer fixings. Add flashing, washers and a few spare sheets.',
  },

  // ---------- Building services ----------
  {
    id: 'reverberation-time-calculator', name: 'Room reverberation time (Sabine and Eyring)', type: 'calc', group: 'Building services',
    desc: 'RT60 of a room from its size and surface absorption using the Sabine and Eyring formulas, with the absorption still needed.',
    keywords: ['reverberation time', 'rt60 calculator', 'sabine formula', 'eyring formula', 'room acoustics', 'sound absorption coefficient', 'classroom acoustics', 'auditorium acoustics', 'echo in room', 'acoustic design', 'sabins', 'building physics'],
    inputs: [
      N('length', 'Room length', 10, { unit: 'm', gt: 0, max: 500 }),
      N('width', 'Room width', 8, { unit: 'm', gt: 0, max: 500 }),
      N('height', 'Room height', 3.5, { unit: 'm', gt: 0, max: 100 }),
      N('aFloor', 'Floor absorption coefficient', 0.05, { min: 0, max: 1, help: 'At about 500 Hz. Typical: concrete or plaster 0.02–0.05, timber floor 0.10, heavy carpet 0.30, acoustic tile 0.5–0.8, heavy curtains 0.5, glass 0.04' }),
      N('aWalls', 'Wall absorption coefficient', 0.05, { min: 0, max: 1, help: 'The same coefficient for all four walls' }),
      N('aCeiling', 'Ceiling absorption coefficient', 0.6, { min: 0, max: 1, help: 'An acoustic tile ceiling is about 0.6' }),
      I('people', 'Occupants', 30, { min: 0, max: 100000 }),
      N('perPerson', 'Absorption per occupant', 0.45, { unit: 'm² sabins', min: 0, max: 5, help: 'About 0.4–0.5 for a seated person at 500 Hz' }),
      N('extra', 'Other absorption', 0, { unit: 'm² sabins', min: 0, max: 1e6, help: 'Curtains, panels, furniture: area × coefficient' }),
      N('target', 'Target reverberation time', 0.6, { unit: 's', min: 0.1, max: 10 }),
    ],
    compute(v) {
      const r = roomAcoustics(v);
      return [
        { label: 'Reverberation time RT60 (Sabine)', value: r.sabine, unit: 's', fmt: 2, hint: r.mean > 0.2 ? 'The room is fairly absorbent: Eyring is the better estimate' : 'Reliable while the mean coefficient is below about 0.2' },
        { label: 'Reverberation time RT60 (Eyring)', value: r.eyring ?? 'Not defined: the mean absorption is 1 or more', unit: r.eyring == null ? undefined : 's', fmt: 2 },
        { label: 'Extra absorption needed for the target', value: r.needed, unit: 'm² sabins', fmt: 2, hint: r.needed > 0 ? `To bring Sabine RT60 from ${round(r.sabine, 2)} s down to ${v.target} s` : 'Sabine RT60 is already at or below the target' },
        { label: 'Room volume', value: r.volume, unit: 'm³' },
        { label: 'Total surface area', value: r.surface, unit: 'm²', hint: `Floor and ceiling ${round(r.floor, 2)} m² each, walls ${round(r.walls, 2)} m²` },
        { label: 'Total absorption', value: r.absorption, unit: 'm² sabins', fmt: 2, hint: `Surfaces ${round(r.absorption - v.people * v.perPerson - v.extra, 2)} + occupants ${round(v.people * v.perPerson, 2)} + other ${round(v.extra, 2)}` },
        { label: 'Mean absorption coefficient', value: r.mean, fmt: 3 },
      ];
    },
    formula: 'A = Σ (coefficient × surface area) + occupants × absorption each + other absorption   (m² sabins)\nSabine: T = 0.161·V / A\nEyring: T = 0.161·V / (−S·ln(1 − ᾱ)), mean coefficient ᾱ = A / S\nAbsorption needed for a target time: A_target = 0.161·V / T_target, so extra = A_target − A',
    note: 'Speech rooms usually aim for about 0.5–1.0 s and music rooms for 1.5–2.5 s. A diffuse-field estimate at one frequency (about 500 Hz): rooms with strong absorbers or odd shapes differ, and the coefficients are typed from your own data. Not a substitute for an acoustic consultant.',
  },

  // ---------- Architecture and planning ----------
  {
    id: 'drawing-scale-calculator', name: 'Drawing scale calculator', type: 'calc', group: 'Architecture and planning',
    desc: 'Convert drawing and real lengths for scales like 1:100 or 1/4" = 1\'-0", and find the largest standard scale that fits a sheet.',
    keywords: ['drawing scale calculator', 'architectural scale', '1:100 scale', 'scale ruler', 'scale conversion', '1/4 inch scale', 'engineering drawing scale', 'model scale', 'scale factor', 'sheet size fit', 'is 696', 'naksha scale'],
    inputs: [
      S('mode', 'Calculation', [['d2r', 'Drawing to real'], ['r2d', 'Real to drawing'], ['fit', 'Fit to sheet'], ['av', 'Area and volume scale']]),
      S('scale', 'Scale', [...SCALE_LABELS, ['custom', 'Custom 1 : n']], '1:100'),
      N('custom', 'Custom scale 1 : n', 75, { gt: 0, max: 100000, help: 'Used when the scale is Custom' }),
      N('length', 'Length', 40, { gt: 0, max: 1e7, help: 'A drawing length in "Drawing to real" and "Area and volume"; a real length in "Real to drawing"' }),
      S('unit', 'Length unit', ['mm', 'cm', 'm', 'in', 'ft']),
      S('sheet', 'Sheet (fit mode)', SHEET_NAMES, 'A1'),
      N('margin', 'Margin on every edge (fit mode)', 20, { unit: 'mm', min: 0, max: 500 }),
      N('objW', 'Real width of the object (fit mode)', 30, { unit: 'm', gt: 0, max: 100000 }),
      N('objH', 'Real height of the object (fit mode)', 18, { unit: 'm', gt: 0, max: 100000 }),
    ],
    compute({ mode, scale, custom, length, unit, sheet, margin, objW, objH }) {
      if (mode === 'fit') return fitRows({ sheet, margin, objW, objH });
      const n = scaleN(scale, custom);
      const name = scaleName(scale, n);
      const mm = length * MM[unit];
      if (mode === 'r2d') {
        const paper = mm / n;
        return [
          { label: 'Length on the drawing', value: paper, unit: 'mm', hint: `${length} ${unit} in reality at ${name}` },
          { label: 'Length on the drawing in centimetres', value: paper / 10, unit: 'cm' },
          { label: 'Length on the drawing in inches', value: paper / MM.in, unit: 'in' },
          { label: 'Scale ratio', value: ratioText(n) },
        ];
      }
      const real = mm * n;
      if (mode === 'av') {
        return [
          { label: 'Area scale', value: ratioText(n ** 2), hint: 'Areas change with the square of the linear scale' },
          { label: 'Volume scale', value: ratioText(n ** 3), hint: 'Volumes change with the cube of the linear scale' },
          { label: 'Linear scale', value: ratioText(n), hint: name },
          { label: 'Real length for the length entered', value: real / 1000, unit: 'm', hint: `${length} ${unit} drawn at ${name}` },
          { label: 'Real area of a square with that side', value: (real / 1000) ** 2, unit: 'm²' },
          { label: 'Real volume of a cube with that side', value: (real / 1000) ** 3, unit: 'm³' },
          { label: '1 cm² on the drawing stands for', value: n ** 2 / 1e4, unit: 'm²' },
          { label: '1 m² of real floor is drawn as', value: 1e4 / n ** 2, unit: 'cm²' },
        ];
      }
      return [
        { label: 'Real length', value: real / 1000, unit: 'm', hint: `${length} ${unit} on the drawing at ${name}` },
        { label: 'Real length in millimetres', value: real, unit: 'mm' },
        { label: 'Real length in feet', value: real / MM.ft, unit: 'ft' },
        { label: 'Real length in feet and inches', value: feetInches(real) },
        { label: 'Scale ratio', value: ratioText(n) },
      ];
    },
    formula: `Scale 1 : n means drawing length = real length ÷ n, so real length = drawing length × n\nImperial scales: n = (feet × 12) ÷ paper inches, so 1/4" = 1'-0" is 12 ÷ 0.25 = 1 : 48 and 1" = 20' is 240 ÷ 1 = 1 : 240\nArea scale 1 : n², volume scale 1 : n³\nFit to sheet: printable area = ISO 216 sheet (A1 is 841 × 594 mm) less the margin on every edge; the drawing is tried both ways round`,
    note: 'Preferred metric scales follow IS 696 and ISO 5455; use the scale your institution or authority asks for. A printed scale is true only when the sheet is printed at 100%, never "fit to page".',
  },

  // ---------- Reinforced concrete design ----------
  {
    id: 'rcc-column-design-is456', name: 'RCC column design (axial load, IS 456)', type: 'calc', group: 'Reinforced concrete design',
    desc: 'Steel, ties and capacity of a short RCC column under axial load by IS 456, with the eccentricity check and slender-column moments.',
    keywords: ['rcc column design', 'column reinforcement calculator', 'short column', 'slender column', 'is 456 column', 'minimum eccentricity', 'axial load capacity of column', 'lateral ties spacing', 'pu 0.4 fck ac 0.67 fy asc', 'column steel percentage', 'design of rc structures', 'gate ce'],
    inputs: [
      N('pu', 'Factored axial load Pu', 3500, { unit: 'kN', gt: 0, max: 1e5, help: 'Design load: 1.5 × the working load' }),
      N('b', 'Column width b', 400, { unit: 'mm', min: 150, max: 3000 }),
      N('dd', 'Column depth D', 600, { unit: 'mm', min: 150, max: 3000, help: 'Along the major axis x-x; the larger dimension in a normal column' }),
      S('fck', 'Concrete grade', [['20', 'M20'], ['25', 'M25'], ['30', 'M30'], ['35', 'M35'], ['40', 'M40']], '25'),
      S('fy', 'Steel grade', [['415', 'Fe415'], ['500', 'Fe500']], '500'),
      N('height', 'Unsupported length L', 3200, { unit: 'mm', min: 300, max: 30000, help: 'Clear height between floor and the beam soffit above' }),
      N('kx', 'Effective length factor, direction of D', 0.8, { min: 0.5, max: 3, help: 'IS 456 Table 28 (braced): 0.65 fixed at both ends, 0.80 fixed at one end and hinged at the other, 1.0 hinged at both ends, 2.0 fixed at the base and free at the top' }),
      N('ky', 'Effective length factor, direction of b', 0.8, { min: 0.5, max: 3, help: 'The same factor for the direction of the width' }),
      S('bar', 'Main bar diameter', [['16', '16 mm'], ['20', '20 mm'], ['25', '25 mm'], ['32', '32 mm']], '25'),
      N('cover', 'Clear cover to the ties', 40, { unit: 'mm', min: 15, max: 100, help: 'IS 456 Cl. 26.4: 40 mm for columns, or the bar diameter if more' }),
    ],
    compute: (v) => columnRows(v, columnDesign({ pu: v.pu, b: v.b, D: v.dd, fck: +v.fck, fy: +v.fy, L: v.height, kx: v.kx, ky: v.ky, bar: +v.bar, cover: v.cover })),
    formula: 'Slenderness: lex = kx·L, ley = ky·L; short when lex/D and ley/b are 12 or less (Cl. 25.1.2)\nMinimum eccentricity: e = L/500 + (D or b)/30, at least 20 mm (Cl. 25.4)\nShort column with e at most 0.05 of the dimension in both directions (Cl. 39.3): Pu = 0.4·fck·Ac + 0.67·fy·Asc with Ac = Ag − Asc, so Asc = (Pu − 0.4·fck·Ag) ÷ (0.67·fy − 0.4·fck)\nLongitudinal steel 0.8% to 6% of Ag, at least 4 bars of 12 mm or more, at most 300 mm apart round the perimeter (Cl. 26.5.3.1)\nLateral ties: diameter at least a quarter of the main bar and 6 mm; pitch at most the least of the least lateral dimension, 16 main-bar diameters and 300 mm (Cl. 26.5.3.2)\nOtherwise design for Pu with the moment Mu = Pu·e from the SP 16 charts using Pu/(fck·b·D) and Mu/(fck·b·D²); a slender column adds Ma = Pu·D/2000 × (le/D)² (Cl. 39.7.1)',
    note: 'Educational estimate to IS 456:2000 for a braced rectangular column under axial load at the minimum eccentricity: real designs need an engineer\'s check. Columns with significant moments or biaxial bending need the SP 16 interaction charts or a full analysis. The reduction factor k of Cl. 39.7.1.1 is taken as 1. The minimum steel is taken on the gross area (Cl. 26.5.3.1(b) allows less in an oversize column). Check seismic detailing (IS 13920), durability and cover separately.',
  },

  // ---------- Structural analysis ----------
  {
    id: 'continuous-beam-moment-distribution', name: 'Continuous beam analysis (moment distribution)', type: 'calc', group: 'Structural analysis',
    desc: 'Support moments, reactions and bending moment diagram of a continuous beam by moment distribution (stiffness) for UDL and point loads.',
    keywords: ['continuous beam calculator', 'moment distribution method', 'hardy cross', 'slope deflection', 'support moment', 'bending moment diagram', 'three moment equation', 'indeterminate beam', 'structural analysis', 'fixed end moment', 'continuous beam reactions', 'gate ce'],
    inputs: [
      TA('spans', 'Spans: L (m), EI (relative), w (kN/m), P (kN), a (m)', '6, 1, 20, 0, 0\n6, 1, 20, 0, 0', { rows: 6, maxLength: 1000, help: 'One span per line from the left, 1 to 6 spans. P and a are optional: a is the distance of the point load P from the left support of the span (midspan if left out). EI is relative to the other spans. Loads act downwards.' }),
      S('left', 'Left end', [['ss', 'Simply supported'], ['fixed', 'Fixed']]),
      S('right', 'Right end', [['ss', 'Simply supported'], ['fixed', 'Fixed']]),
    ],
    compute({ spans, left, right }) {
      const parsed = parseSpans(spans);
      const beam = analyse(parsed, left, right);
      const hc = distribution(parsed, left, right);
      const fixedEnds = beam.supports.map((_, j) => (j === 0 && left === 'fixed') || (j === parsed.length && right === 'fixed'));
      return { rows: beamRows(beam, hc, fixedEnds), table: distributionTable(hc, beam.ends) };
    },
    formula: 'Stiffness of a member: 4EI/L with the far end fixed or continuous, 3EI/L with the far end simply supported (that end is released first); distribution factor DF = k ÷ Σk at a joint; carry-over ½\nFixed-end moments (hogging): UDL wL²/12; point load Pab²/L² at the near end and Pa²b/L² at the far end (a from the left support, b = L − a)\nExact answer by slope-deflection: M = FEM + (2EI/L)(2θ + θ′) with ΣM = 0 at every free joint (no sway or settlement)\nHardy Cross table: balance every joint, carry over half, repeat until no joint is out of balance by 0.01 kN·m\nWith hogging end moments Ml and Mr: VL = wL/2 + Pb/L + (Ml − Mr)/L;  M(x) = VL·x − w·x²/2 − P⟨x − a⟩ − Ml;  the reaction at a support is the sum of the shears of the spans on either side',
    note: 'Prismatic spans of relative EI with downward loads, no settlement or sway: an educational estimate. The values come from the slope-deflection equations; the table is the Hardy Cross working to compare with hand work. For design, apply the load factors and load patterns of IS 456 to these elastic moments.',
  },

  // ---------- Architecture and planning (reference) ----------
  {
    id: 'building-standard-dimensions-table', name: 'Standard dimensions for rooms, furniture and circulation', type: 'table', group: 'Architecture and planning',
    desc: 'Typical design dimensions for doors, windows, stairs, kitchens, beds, furniture, corridors and parking, with ergonomic notes.',
    keywords: ['standard dimensions', 'standard door size', 'standard window size', 'kitchen counter height', 'bed size chart', 'furniture dimensions', 'staircase dimensions', 'architects data', 'neufert', 'ergonomics', 'corridor width', 'parking space size'],
    head: DIMENSION_HEAD, rows: DIMENSION_ROWS,
    note: 'Typical practice values, rounded and widened to cover common variants, in the range given by references such as Neufert’s Architects’ Data, Panero and Zelnik’s Human Dimension and Interior Space and De Chiara’s Time-Saver Standards. Not a code: statutory minimums vary by authority and edition (check the local building bye-laws and the National Building Code), and bed, furniture and appliance sizes vary by maker. Sizes are in millimetres.',
  },
];
