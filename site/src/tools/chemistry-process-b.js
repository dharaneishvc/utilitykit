import { round } from '../core/kit.js';
import { N, I, S } from '../lib/inputs.js';
import { bases, massChange, dryingTime, clock, regain } from '../lib/chemistry-process-b-drying.js';
import { pfrTau, cstrTau, pfrConversion, cstrConversion, seriesLeft, seriesTau } from '../lib/chemistry-process-b-reactor.js';

const sig = (x, d = 5) => Number(x.toPrecision(d));
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// ---------- Moisture content and drying ----------
const BASIS_NAME = { wet: 'wet basis', dry: 'dry basis' };

function basisRows(v) {
  const b = bases(v.m1, v.basis);
  const [to, from] = v.basis === 'wet' ? ['dry', 'wet'] : ['wet', 'dry'];
  const m = sig(v.m1, 6);
  return [
    { label: `Moisture content, ${BASIS_NAME[to]}`, value: sig(b[to]), fmt: 'pct', hint: to === 'dry' ? `${m} / (100 − ${m}) × 100` : `${m} / (100 + ${m}) × 100` },
    { label: `Moisture content, ${BASIS_NAME[from]} (as entered)`, value: sig(b[from]), fmt: 'pct' },
    { label: 'Water per kg of dry solid', value: sig(b.dry / 100), unit: 'kg/kg', hint: 'X = dry-basis moisture/100; the soil water content w = Ww/Ws is this value' },
    { label: 'Water per kg of wet material', value: sig(b.wet / 100), unit: 'kg/kg' },
    { label: 'Dry solid per kg of wet material', value: sig(1 - b.wet / 100), unit: 'kg/kg' },
  ];
}

function massRows(v) {
  const c = massChange(v.w1, v.m1, v.m2, v.basis);
  const [w1, m1, m2] = [v.w1, v.m1, v.m2].map((x) => sig(x, 6));
  return [
    { label: 'Final mass', value: sig(c.w2, 6), unit: 'kg', hint: v.basis === 'wet' ? `${w1} × (100 − ${m1}) / (100 − ${m2})` : `${w1} × (100 + ${m2}) / (100 + ${m1})` },
    { label: c.removed >= 0 ? 'Water removed' : 'Water to add', value: sig(Math.abs(c.removed), 6), unit: 'kg' },
    { label: 'Dry solid (unchanged)', value: sig(c.solid, 6), unit: 'kg' },
    { label: 'Water in the starting mass', value: sig(v.w1 - c.solid, 6), unit: 'kg' },
    { label: 'Water in the final mass', value: sig(c.w2 - c.solid, 6), unit: 'kg' },
  ];
}

function timeRows(v) {
  const t = dryingTime(v);
  const note = t.constant === 0
    ? 'The material starts at or below the critical moisture, so it dries only in the falling-rate period.'
    : t.falling === 0 ? 'The final moisture is at or above the critical moisture, so all the drying is in the constant-rate period.' : undefined;
  return {
    rows: [
      { label: 'Total drying time', value: sig(t.total), unit: 'h', hint: clock(t.total) || undefined },
      { label: 'Constant-rate period', value: sig(t.constant), unit: 'h', hint: 'Ws(X₁ − Xc)/(A·Rc)' },
      { label: 'Falling-rate period', value: sig(t.falling), unit: 'h', hint: 'Ws(Xc − Xeq)/(A·Rc) × ln((Xc − Xeq)/(X₂ − Xeq))' },
      { label: 'Water to evaporate', value: sig(t.water), unit: 'kg', hint: 'Ws(X₁ − X₂)' },
    ],
    note,
  };
}

function regainRows(v) {
  const r = regain({ wet: v.wet, dry: v.dry, comm: v.regainComm });
  const [wet, dry] = [v.wet, v.dry].map((x) => sig(x, 6));
  return [
    { label: 'Moisture regain R', value: sig(r.regain), fmt: 'pct', hint: `(${wet} − ${dry}) / ${dry} × 100` },
    { label: 'Moisture content (wet basis)', value: sig(r.moisture), fmt: 'pct', hint: `(${wet} − ${dry}) / ${wet} × 100` },
    { label: 'Commercial weight of the sample', value: sig(r.commercial), unit: 'g', hint: 'Wd × (1 + commercial regain/100)' },
    { label: 'Commercial weight less the weighed mass', value: sig(r.commercial - v.wet), unit: 'g' },
    { label: 'Correction factor for the lot', value: sig(r.commercial / v.wet, 6), hint: 'commercial ÷ actual weight: multiply the weighed mass of a lot with this regain by it' },
  ];
}

const DRYING = { basis: basisRows, mass: massRows, time: timeRows, regain: regainRows };

// ---------- Reactor volume ----------
const PFR_HINT = ['v₀·cA0·X/k', '(v₀/k)·ln(1/(1 − X))', 'v₀·X/(k·cA0·(1 − X))'];
const CSTR_HINT = ['v₀·cA0·X/k', 'v₀·X/(k·(1 − X))', 'v₀·X/(k·cA0·(1 − X)²)'];
const SERIES_HINT = [
  'v₀·cA0·X/k: the same as one CSTR or a PFR',
  'N·v₀·[(1 − X)^(−1/N) − 1]/k',
  'tank by tank, cA,i = [−1 + √(1 + 4kτ·cA,i−1)]/(2kτ), with τ found numerically',
];
const X_GRID = Array.from({ length: 18 }, (_, i) => (10 + 5 * i) / 100);

function volumeTable({ v0, k, ca0 }, order) {
  return {
    head: ['Conversion X', 'PFR volume (L)', 'CSTR volume (L)', 'CSTR ÷ PFR'],
    caption: 'Volume needed for each conversion',
    rows: X_GRID.map((x) => {
      const [p, c] = [v0 * pfrTau(order, k, ca0, x), v0 * cstrTau(order, k, ca0, x)];
      return [x, sig(p), sig(c), sig(c / p)];
    }),
  };
}

function volumeRows(v, order) {
  const [tp, tc] = [pfrTau(order, v.k, v.ca0, v.xa), cstrTau(order, v.k, v.ca0, v.xa)];
  return {
    rows: [
      { label: 'PFR volume', value: sig(v.v0 * tp), unit: 'L', hint: PFR_HINT[order] },
      { label: 'CSTR volume', value: sig(v.v0 * tc), unit: 'L', hint: CSTR_HINT[order] },
      { label: 'CSTR ÷ PFR volume ratio', value: sig(tc / tp), hint: order === 0 ? 'equal: a zero-order rate does not depend on concentration' : 'a CSTR works at the low exit concentration, so it needs more volume' },
      { label: 'PFR space time τ', value: sig(tp), unit: 'min', hint: 'τ = V/v₀' },
      { label: 'CSTR space time τ', value: sig(tc), unit: 'min' },
    ],
    table: volumeTable(v, order),
  };
}

function conversionRows(v, order) {
  const tau = v.vGiven / v.v0;
  const left = seriesLeft(order, v.k, v.ca0, tau / v.tanks, v.tanks);
  const x = (label, value, hint) => ({
    label, value: sig(value), hint: [`${sig(value * 100, 4)} % converted`, value >= 1 && 'the zero-order reaction uses the reactant up inside the reactor', hint].filter(Boolean).join('; '),
  });
  return {
    rows: [
      x('Conversion in the PFR', pfrConversion(order, v.k, v.ca0, tau)),
      x('Conversion in one CSTR', cstrConversion(order, v.k, v.ca0, tau)),
      x(`Conversion in ${plural(v.tanks, 'CSTR')} in series`, 1 - left[v.tanks - 1], `each of ${sig(v.vGiven / v.tanks)} L`),
      { label: 'Space time τ', value: sig(tau), unit: 'min', hint: 'τ = V/v₀' },
    ],
    table: volumeTable(v, order),
  };
}

function seriesRows(v, order) {
  const tau = seriesTau(order, v.k, v.ca0, v.xa, v.tanks);
  const left = seriesLeft(order, v.k, v.ca0, tau, v.tanks);
  const total = v.v0 * tau * v.tanks;
  const single = v.v0 * cstrTau(order, v.k, v.ca0, v.xa);
  return {
    rows: [
      { label: `Total volume of ${plural(v.tanks, 'CSTR')} in series`, value: sig(total), unit: 'L', hint: SERIES_HINT[order] },
      { label: 'Volume of each tank', value: sig(v.v0 * tau), unit: 'L' },
      { label: 'Space time of each tank', value: sig(tau), unit: 'min' },
      { label: 'One CSTR for the same conversion', value: sig(single), unit: 'L', hint: CSTR_HINT[order] },
      { label: 'PFR for the same conversion', value: sig(v.v0 * pfrTau(order, v.k, v.ca0, v.xa)), unit: 'L', hint: 'the limit as the number of tanks grows' },
      { label: 'Volume saved against one CSTR', value: round((1 - total / single) * 100, 2), fmt: 'pct' },
    ],
    table: {
      head: ['Tank', 'Conversion leaving the tank', 'Concentration cA (mol/L)', 'Volume so far (L)'],
      caption: 'Tank-by-tank conversion',
      rows: left.map((u, i) => [i + 1, sig(1 - u), sig(u * v.ca0), sig(v.v0 * tau * (i + 1))]),
    },
  };
}

const REACTOR = { volume: volumeRows, conversion: conversionRows, series: seriesRows };

export default [
  {
    id: 'moisture-content-drying', name: 'Moisture content, weight after drying and drying time', type: 'calc', group: 'Chemical process engineering',
    desc: 'Moisture content on wet and dry basis, mass after drying or wetting, regain and commercial weight, and drying time.',
    keywords: ['moisture content calculator', 'wet basis dry basis', 'drying time', 'constant rate period', 'falling rate period', 'moisture regain', 'commercial weight', 'weight after drying', 'grain moisture', 'water content of soil', 'mass transfer', 'gate chemical'],
    inputs: [
      S('mode', 'Calculate', [['basis', 'Wet ↔ dry basis'], ['mass', 'Mass after drying or wetting'], ['time', 'Drying time'], ['regain', 'Regain and commercial weight']]),
      N('m1', 'Moisture content m₁', 25, { unit: '%', min: 0, max: 100000, help: 'The value to convert, or the starting moisture for a mass change' }),
      N('m2', 'Mass change: target moisture m₂', 12, { unit: '%', min: 0, max: 100000 }),
      S('basis', 'Basis of m₁ and m₂', [['wet', 'Wet basis'], ['dry', 'Dry basis']]),
      N('w1', 'Mass change: starting mass', 1000, { unit: 'kg', gt: 0, max: 1e12 }),
      N('ws', 'Drying time: dry solid mass Ws', 100, { unit: 'kg', gt: 0, max: 1e12 }),
      N('x1', 'Drying time: initial moisture X₁', 0.4, { unit: 'kg/kg dry', min: 0, max: 1000, help: 'Kilograms of water per kilogram of dry solid' }),
      N('xc', 'Drying time: critical moisture Xc', 0.2, { unit: 'kg/kg dry', gt: 0, max: 1000 }),
      N('x2', 'Drying time: final moisture X₂', 0.05, { unit: 'kg/kg dry', min: 0, max: 1000 }),
      N('xeq', 'Drying time: equilibrium moisture Xeq', 0.02, { unit: 'kg/kg dry', min: 0, max: 1000 }),
      N('rc', 'Drying time: constant drying rate Rc', 1.5, { unit: 'kg/m²·h', gt: 0, max: 1e6 }),
      N('area', 'Drying time: drying surface area A', 8, { unit: 'm²', gt: 0, max: 1e9 }),
      N('wet', 'Regain: sample mass as received', 108.5, { unit: 'g', gt: 0, max: 1e12 }),
      N('dry', 'Regain: oven-dry mass', 100, { unit: 'g', gt: 0, max: 1e12 }),
      N('regainComm', 'Regain: commercial regain', 8.5, { unit: '%', min: 0, max: 100, help: 'A trade standard (about 8.5 % for cotton): check the value for your fibre and contract' }),
    ],
    compute(v) {
      return DRYING[v.mode](v);
    },
    formula: 'Wet ↔ dry basis: M(db) = M(wb)/(100 − M(wb)) × 100, M(wb) = M(db)/(100 + M(db)) × 100; soil water content w = Ww/Ws is the dry-basis value\nMass change (dry solid is constant): w₂ = w₁(100 − m₁)/(100 − m₂) on the wet basis, w₂ = w₁(100 + m₂)/(100 + m₁) on the dry basis; water removed = w₁ − w₂\nDrying: constant-rate t = Ws(X₁ − Xc)/(A·Rc); falling-rate (rate linear in X − Xeq) t = Ws(Xc − Xeq)/(A·Rc) · ln((Xc − Xeq)/(X₂ − Xeq))\nRegain R = (W − Wd)/Wd × 100; moisture content = (W − Wd)/W × 100; commercial weight = Wd(1 + R_comm/100)',
    note: 'Educational estimate: real dryers need measured drying curves, and the falling-rate period is assumed straight in (X − Xeq). Commercial regain is a trade standard that differs by fibre and contract: check the current standard before billing. Moisture in grain and food is quoted on the wet basis; soil mechanics uses the dry basis.',
  },
  {
    id: 'reactor-design-cstr-pfr', name: 'Reactor volume: CSTR, PFR and CSTRs in series', type: 'calc', group: 'Chemical process engineering',
    desc: 'Volume of a CSTR, PFR or CSTRs in series for a target conversion of a zero, first or second order reaction.',
    keywords: ['cstr volume', 'pfr volume', 'reactor design calculator', 'conversion', 'space time', 'cstr in series', 'levenspiel', 'chemical reaction engineering', 'first order reaction reactor', 'rate law', 'gate chemical'],
    inputs: [
      S('mode', 'Calculate', [['volume', 'Volume for a target conversion'], ['conversion', 'Conversion in a given volume'], ['series', 'CSTRs in series']]),
      S('order', 'Reaction order', [['0', 'Zero order'], ['1', 'First order'], ['2', 'Second order']], '1'),
      N('k', 'Rate constant k', 0.1, { gt: 0, max: 1e9, help: 'mol/(L·min) for zero order, 1/min for first order, L/(mol·min) for second order' }),
      N('ca0', 'Feed concentration cA0', 1, { unit: 'mol/L', gt: 0, max: 1e6 }),
      N('v0', 'Volumetric flow rate v₀', 10, { unit: 'L/min', gt: 0, max: 1e9 }),
      N('xa', 'Target conversion X', 0.8, { min: 0.01, max: 0.999, help: 'Used by the volume and series modes' }),
      I('tanks', 'Number of CSTRs in series', 3, { min: 1, max: 20 }),
      N('vGiven', 'Given reactor volume', 100, { unit: 'L', gt: 0, max: 1e12, help: 'Used by the conversion mode; the series conversion splits it into equal tanks' }),
    ],
    compute(v) {
      return REACTOR[v.mode](v, Number(v.order));
    },
    formula: 'Rate −rA = k·cA^n with cA = cA0(1 − X); τ = V/v₀\nPFR: V = v₀·cA0∫dX/(−rA); CSTR: V = v₀·cA0·X/(−rA)\nZero order: V = v₀·cA0·X/k (PFR and CSTR)\nFirst order: PFR V = (v₀/k)·ln(1/(1 − X)); CSTR V = v₀·X/(k(1 − X))\nSecond order: PFR V = v₀·X/(k·cA0(1 − X)); CSTR V = v₀·X/(k·cA0(1 − X)²)\nN equal CSTRs, first order: V = N·v₀[(1 − X)^(−1/N) − 1]/k; second order tank by tank, cA,i = [−1 + √(1 + 4kτ·cA,i−1)]/(2kτ), solving for τ\nGiven volume, first order: PFR X = 1 − e^(−kτ), CSTR X = kτ/(1 + kτ); second order with a = kτ·cA0: PFR X = a/(1 + a), CSTR X = [(2a + 1) − √(4a + 1)]/(2a)',
    note: 'Liquid-phase, constant-density, isothermal reactors with one irreversible reaction only: gas-phase volume change, non-isothermal and reversible reactions need other methods. Use consistent units: with v₀ in L/min, cA0 in mol/L and k per minute, volumes are in litres and times in minutes. Educational estimate for sizing exercises, not a plant design.',
  },
];
