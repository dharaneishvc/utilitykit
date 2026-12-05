import { fail, round } from '../core/kit.js';
import { N, I, T, S } from '../lib/inputs.js';
import { need, sig } from '../lib/biology-lab.js';
import { parseSeries, lifeTable, groupAt } from '../lib/science-demography.js';
import { MAX_R, RULE_TWO_CITY, RULE_FOUR_CITY, nearestNeighbour, rankSize, locationQuotient, gravity } from '../lib/science-geography.js';
import { streamOrders, drainage, basinShape, reliefIndices, elongationClass } from '../lib/science-morphometry.js';

// ---------- Geography practical indices ----------
const MAX_CITIES = 100;
const PATTERNS = {
  clustered: 'Clustered: the settlements are significantly closer together than in a random pattern',
  random: 'Random: not significantly different from a random pattern',
  regular: 'Regular (dispersed): the settlements are significantly more evenly spaced than in a random pattern',
};

function neighbours({ n, area, dobs }) {
  const s = nearestNeighbour(n, area, dobs);
  return {
    rows: [
      { label: 'Nearest-neighbour index (R)', value: s.r, fmt: 3, hint: 'Observed ÷ expected distance: 0 is fully clustered, 1 random and 2.149 a perfect hexagonal pattern' },
      { label: 'Pattern', value: PATTERNS[s.pattern], hint: 'Tested at the 5% level: z beyond ±1.96 differs from random' },
      { label: 'Expected mean distance (random pattern)', value: s.expected, unit: 'km', fmt: 3, hint: `1 ÷ (2√density), density = ${n} ÷ ${area} = ${round(s.density, 4)} per km²` },
      { label: 'Observed mean distance', value: dobs, unit: 'km' },
      { label: 'z score', value: s.z, fmt: 2, hint: `(observed − expected) ÷ ${sig(s.se, 4)} km, the standard error 0.26136 ÷ √(n × density)` },
    ],
    note: s.r > MAX_R ? `R above ${round(MAX_R, 3)} cannot occur for a uniform pattern: check the units, the area and the distances.` : undefined,
  };
}

function ranks({ pops }) {
  const p = parseSeries(need(pops.trim() || null, 'the city populations'), 'City populations', { gt: true, max: 1e12 });
  if (p.length < 2 || p.length > MAX_CITIES) fail(`Enter 2 to ${MAX_CITIES} city populations`);
  const r = rankSize(p);
  return {
    rows: [
      { label: 'Primacy index (P₁ ÷ P₂)', value: round(r.primacy, 3), hint: `The rank–size rule gives ${RULE_TWO_CITY}; a larger value shows a dominant (primate) city` },
      r.fourCity != null && { label: 'Four-city index, P₁ ÷ (P₂ + P₃ + P₄)', value: round(r.fourCity, 3), hint: `The rank–size rule gives ${round(RULE_FOUR_CITY, 3)}; a larger value shows a dominant largest city` },
      { label: 'Rank–size exponent (q)', value: round(r.exponent, 3), hint: 'Least-squares slope of ln population against ln rank, sign reversed: 1 is the rank–size rule and above 1 the largest cities dominate' },
      { label: 'Cities ranked', value: p.length },
    ],
    table: { head: ['Rank', 'Population', 'Expected, P₁ ÷ rank', 'Observed ÷ expected'], rows: r.rows, fmt: ['int', 'num', 'int', 3], caption: 'Rank–size rule' },
    note: r.fourCity == null ? 'The four-city index needs at least four cities. Cities are ranked by size, whatever the order entered.' : 'Cities are ranked by size, whatever the order entered.',
  };
}

function quotient({ regionIndustry, regionTotal, nationIndustry, nationTotal }) {
  if (regionIndustry > regionTotal) fail('The region’s figure for the industry cannot be larger than its total');
  if (nationIndustry > nationTotal) fail('The nation’s figure for the industry cannot be larger than its total');
  const q = locationQuotient(regionIndustry, regionTotal, nationIndustry, nationTotal);
  return [
    { label: 'Location quotient (LQ)', value: round(q.lq, 4), hint: 'Regional share of the industry ÷ national share' },
    { label: 'Verdict', value: q.lq > 1 ? 'Specialised: the region has a larger share of this industry than the nation' : q.lq < 1 ? 'Under-represented: the region has a smaller share of this industry than the nation' : 'The region has the same share as the nation' },
    { label: 'Share in the region', value: round(q.localShare * 100, 3), fmt: 'pct', hint: `${regionIndustry} ÷ ${regionTotal}` },
    { label: 'Share in the nation', value: round(q.nationalShare * 100, 3), fmt: 'pct', hint: `${nationIndustry} ÷ ${nationTotal}` },
    { label: 'Above (+) or below (−) the national pattern', value: round(q.excess, 4), hint: 'Regional figure − regional total × national share; a surplus is the part that can serve outside markets' },
  ];
}

function attraction({ p1, p2, dist, b, k }) {
  const g = gravity(p1, p2, dist, b, k);
  return [
    { label: 'Interaction between the centres', value: sig(g.interaction, 8), hint: `k × P₁ × P₂ ÷ d^b = ${k} × ${p1} × ${p2} ÷ ${dist}^${b}` },
    { label: 'Breaking point from the larger centre', value: g.fromLarger, unit: 'km', fmt: 2, hint: b === 2 ? 'Reilly’s law: d ÷ (1 + √(smaller P ÷ larger P))' : `d ÷ (1 + (smaller P ÷ larger P)^(1/${b})), where the pull P ÷ d^b of both centres is equal` },
    { label: 'Breaking point from the smaller centre', value: g.fromSmaller, unit: 'km', fmt: 2, hint: 'Distance between the centres − the distance from the larger centre' },
  ];
}

const INDICES = { nn: neighbours, rank: ranks, lq: quotient, gravity: attraction };

// ---------- Drainage basin morphometry ----------
function basin({ counts, lengths, area, perimeter, lb, relief }) {
  const n = parseSeries(counts, 'Stream numbers', { min: 1 });
  const len = parseSeries(lengths, 'Stream lengths', { gt: true });
  const o = streamOrders(n, len);
  const d = drainage(n, len, area, perimeter);
  const s = basinShape(area, perimeter, lb);
  const h = relief == null ? null : reliefIndices(relief, lb, d.density);
  const warnings = [
    o.rb.some((r) => r < 2) && 'A bifurcation ratio below 2 cannot occur in a Strahler network: check the stream numbers and that order 1 comes first.',
    s.circularity > 1 && 'A circularity ratio above 1 is impossible for a real basin: check the perimeter and the area (km and km²).',
    s.elongation > 1 && 'An elongation ratio above 1 is unusual: the basin length is shorter than the diameter of the circle with the same area.',
  ].filter(Boolean);
  return {
    rows: [
      { label: 'Mean bifurcation ratio (weighted)', value: o.rbWeighted, fmt: 2, hint: 'Rb of each pair of orders, weighted by the streams involved (Strahler 1953)' },
      { label: 'Mean bifurcation ratio (simple average)', value: o.rbMean, fmt: 2 },
      { label: 'Basin order', value: n.length, hint: 'Highest stream order' },
      { label: 'Total number of streams', value: d.streams },
      { label: 'Total stream length', value: d.length, unit: 'km' },
      { label: 'Drainage density (Dd)', value: d.density, unit: 'km/km²', fmt: 2, hint: 'Total stream length ÷ basin area' },
      { label: 'Stream frequency (Fs)', value: d.frequency, unit: 'per km²', fmt: 2, hint: 'Total number of streams ÷ basin area' },
      { label: 'Drainage texture (T)', value: d.texture, unit: 'per km', fmt: 2, hint: 'First-order streams ÷ basin perimeter' },
      { label: 'Constant of channel maintenance (C)', value: d.constant, unit: 'km²/km', fmt: 2, hint: '1 ÷ Dd: the area needed to sustain 1 km of channel' },
      { label: 'Length of overland flow (Lg)', value: d.overland, unit: 'km', fmt: 2, hint: '1 ÷ (2 × Dd)' },
      { label: 'Mean stream-length ratio (RL)', value: o.rlMean, fmt: 2, hint: 'Mean length of order u ÷ mean length of order u − 1' },
      { label: 'Form factor (Rf)', value: s.formFactor, fmt: 3, hint: 'Area ÷ basin length²: 0.785 for a circle, lower when elongated' },
      { label: 'Shape factor (Bs)', value: s.shapeFactor, fmt: 2, hint: 'Basin length² ÷ area, the inverse of Rf' },
      { label: 'Circularity ratio (Rc)', value: s.circularity, fmt: 3, hint: '4πA ÷ P²: 1 for a circle' },
      { label: 'Elongation ratio (Re)', value: s.elongation, fmt: 3, hint: `The basin is ${elongationClass(s.elongation)} (Schumm 1956: circular above 0.9, oval 0.8–0.9, less elongated 0.7–0.8, elongated below 0.7)` },
      { label: 'Compactness coefficient (Cc)', value: s.compactness, fmt: 2, hint: '0.2821 × P ÷ √A: 1 for a circle, larger when more elongated' },
      h && { label: 'Relief ratio (Rh)', value: h.ratio, fmt: 3, hint: 'Basin relief ÷ basin length, both in metres' },
      h && { label: 'Ruggedness number (Rn)', value: h.ruggedness, fmt: 2, hint: 'Dd × basin relief in km (Melton 1957)' },
    ],
    table: {
      head: ['Order', 'Streams (N)', 'Total length (km)', 'Mean length (km)', 'Bifurcation ratio (Rb)', 'Length ratio (RL)'],
      rows: n.map((c, i) => [i + 1, c, len[i], o.means[i], o.rb[i] ?? '–', o.rl[i - 1] ?? '–']),
      fmt: ['int', 'int', 'num', 3, 2, 2],
      caption: 'Stream orders',
    },
    note: warnings.join(' ') || undefined,
  };
}

// ---------- Life table ----------
function lifeTableOut({ input, rates, radix, a0, a1 }) {
  const fromQ = input === 'qx';
  const t = lifeTable(parseSeries(rates, fromQ ? 'Probabilities qx' : 'Death rates mx', { count: 19, max: 100 }), { fromQ, radix, a0, a1 });
  const survival = (age) => t.l[groupAt(age)] / radix;
  const dp = radix >= 1000 ? 0 : 5;
  return {
    rows: [
      { label: 'Life expectancy at birth (e₀)', value: t.e[0], unit: 'years', fmt: 2, hint: 'T₀ ÷ l₀: the average years lived by the cohort of newborns' },
      { label: 'Life expectancy at age 1 (e₁)', value: t.e[1], unit: 'years', fmt: 2 },
      { label: 'Life expectancy at age 60 (e₆₀)', value: t.e[groupAt(60)], unit: 'years', fmt: 2 },
      { label: 'Life expectancy at age 65 (e₆₅)', value: t.e[groupAt(65)], unit: 'years', fmt: 2 },
      { label: 'Survival from birth to age 60 (l₆₀ ÷ l₀)', value: survival(60), fmt: 4 },
      { label: 'Survival from birth to age 65 (l₆₅ ÷ l₀)', value: survival(65), fmt: 4 },
      { label: 'Infant mortality (₁q₀)', value: t.q[0] * 1000, unit: 'per 1000', fmt: 2 },
      { label: 'Under-five mortality (₅q₀)', value: (1 - survival(5)) * 1000, unit: 'per 1000', fmt: 2 },
    ],
    table: {
      head: ['Age group', 'n', 'mx', 'qx', 'lx', 'dx', 'Lx', 'Tx', 'ex'],
      rows: t.ages.map((age, i) => [age, t.widths[i] ?? '∞', t.m[i], t.q[i], t.l[i], t.d[i], t.L[i], t.T[i], t.e[i]]),
      fmt: ['raw', 'raw', 5, 5, dp, dp, dp, dp, 2],
      caption: 'Abridged life table',
    },
  };
}

export default [
  {
    id: 'human-geography-indices', name: 'Geography practical indices', type: 'calc', group: 'Geography',
    desc: 'Nearest-neighbour index, rank–size rule, primacy index, location quotient and gravity model with Reilly’s breaking point.',
    keywords: ['nearest neighbour analysis', 'nearest neighbour index', 'rank size rule', 'primate city', 'primacy index', 'location quotient', 'gravity model', 'reilly’s law', 'breaking point', 'settlement pattern', 'geography practical', 'central place'],
    inputs: [
      S('mode', 'Calculate', [['nn', 'Nearest-neighbour analysis of settlements'], ['rank', 'Rank–size rule and primacy'], ['lq', 'Location quotient'], ['gravity', 'Gravity model and breaking point']]),
      I('n', 'Number of settlements', 12, { min: 2, max: 1e6, help: 'Nearest neighbour' }),
      N('area', 'Area of the study region', 100, { unit: 'km²', gt: 0, max: 1e9, help: 'Nearest neighbour' }),
      N('dobs', 'Observed mean nearest-neighbour distance', 1.4, { unit: 'km', gt: 0, max: 1e6, help: 'Nearest neighbour: the mean, over all settlements, of the distance to the nearest other settlement' }),
      T('pops', 'City populations', '1200000, 700000, 400000, 300000, 240000, 190000', { required: false, maxLength: 2000, help: `Rank–size: 2 to ${MAX_CITIES} values separated by commas, in any order` }),
      N('regionIndustry', 'Region: employment or output in the industry', 800, { min: 0, max: 1e15, help: 'Location quotient' }),
      N('regionTotal', 'Region: total employment or output', 4000, { gt: 0, max: 1e15, help: 'Location quotient' }),
      N('nationIndustry', 'Nation: employment or output in the industry', 50000, { gt: 0, max: 1e15, help: 'Location quotient' }),
      N('nationTotal', 'Nation: total employment or output', 500000, { gt: 0, max: 1e15, help: 'Location quotient' }),
      N('p1', 'Population of centre A', 500000, { gt: 0, max: 1e12, help: 'Gravity model' }),
      N('p2', 'Population of centre B', 200000, { gt: 0, max: 1e12, help: 'Gravity model' }),
      N('dist', 'Distance between the centres', 60, { unit: 'km', gt: 0, max: 40000, help: 'Gravity model' }),
      N('b', 'Distance exponent (b)', 2, { gt: 0, max: 10, help: 'Gravity model: 2 is the classic inverse-square form and Reilly’s law' }),
      N('k', 'Constant (k)', 1, { gt: 0, max: 1e9, help: 'Gravity model: scales the interaction' }),
    ],
    compute: (v) => INDICES[v.mode](v),
    formula: 'Nearest neighbour (Clark and Evans 1954): density = n ÷ A;  expected distance rE = 1 ÷ (2√density);  R = observed ÷ rE;  z = (observed − rE) ÷ (0.26136 ÷ √(n × density))\nRank–size rule (Zipf): population at rank r = P₁ ÷ r;  primacy index = P₁ ÷ P₂ (Jefferson 1939);  four-city index = P₁ ÷ (P₂ + P₃ + P₄)\nLocation quotient: LQ = (eᵢ ÷ e) ÷ (Eᵢ ÷ E)\nGravity (Stewart 1948): I = k × P₁ × P₂ ÷ dᵇ;  Reilly’s breaking point (1931), b = 2: d ÷ (1 + √(P smaller ÷ P larger)) from the larger centre',
    note: 'Educational practicals. The nearest-neighbour test has no edge correction, so settlements near the border of a small region make a pattern look more clustered or more regular than it is. Rank–size and primacy readings depend on how the cities are defined.',
  },
  {
    id: 'basin-morphometry-calculator', name: 'Drainage basin morphometry', type: 'calc', group: 'Geography',
    desc: 'Bifurcation ratio, drainage density, stream frequency, form factor, circularity and elongation from stream-order data.',
    keywords: ['drainage basin morphometry', 'bifurcation ratio', 'drainage density', 'stream frequency', 'form factor', 'circularity ratio', 'elongation ratio', 'strahler stream order', 'horton laws', 'watershed morphometric analysis', 'gate geology', 'jal nikasi ghanatva'],
    inputs: [
      T('counts', 'Number of streams of each order', '56, 12, 3, 1', { maxLength: 200, help: 'Order 1 first, separated by commas (Strahler ordering)' }),
      T('lengths', 'Total length of the streams of each order (km)', '42, 18, 9, 7', { maxLength: 400, help: 'One value for each order, in the same order' }),
      N('area', 'Basin area (A)', 38, { unit: 'km²', gt: 0, max: 1e7 }),
      N('perimeter', 'Basin perimeter (P)', 26, { unit: 'km', gt: 0, max: 1e6 }),
      N('lb', 'Basin length (Lb)', 10.5, { unit: 'km', gt: 0, max: 1e5, help: 'Longest dimension of the basin, parallel to the main stream' }),
      N('relief', 'Basin relief (H)', 420, { unit: 'm', min: 0, max: 9000, optional: true, help: 'Optional: highest minus lowest point; gives the relief ratio and the ruggedness number' }),
    ],
    compute: basin,
    formula: 'Rb = N(u) ÷ N(u+1), mean weighted by N(u) + N(u+1) (Horton 1945, Strahler 1953);  RL = mean length of order u ÷ that of order u−1\nDd = ΣL ÷ A;  Fs = ΣN ÷ A;  T = N₁ ÷ P;  C = 1 ÷ Dd;  Lg = 1 ÷ (2Dd)  (Horton 1932, 1945; Schumm 1956)\nRf = A ÷ Lb²;  Bs = Lb² ÷ A;  Rc = 4πA ÷ P² (Miller 1953);  Re = 2√(A ÷ π) ÷ Lb (Schumm 1956);  Cc = 0.2821 × P ÷ √A (Gravelius 1914)\nRh = H ÷ Lb;  Rn = Dd × H in km (Melton 1957)',
    note: 'Educational: the results are only as good as the stream ordering, the map scale and the way the length, perimeter and relief were measured. Class limits for the elongation ratio differ a little between textbooks.',
  },
  {
    id: 'life-table-builder', name: 'Life table builder', type: 'calc', group: 'Population and demography',
    desc: 'Build an abridged life table from central death rates or qx: lx, dx, Lx, Tx and life expectancy at every age.',
    keywords: ['life table', 'life expectancy calculator', 'abridged life table', 'qx lx dx', 'mortality table', 'survivorship', 'expectation of life', 'nqx', 'demography', 'actuarial table', 'jeevan talika', 'e0'],
    inputs: [
      S('input', 'Your rates are', [['mx', 'Central death rates (mx)'], ['qx', 'Probabilities of dying (qx)']]),
      T('rates', 'Rates for the 19 age groups', '0.0300, 0.0020, 0.0006, 0.0005, 0.0010, 0.0013, 0.0015, 0.0018, 0.0023, 0.0033, 0.0050, 0.0080, 0.0130, 0.0210, 0.0340, 0.0540, 0.0850, 0.1350, 0.2200', { maxLength: 400, help: 'Ages 0, 1–4, 5–9 … 80–84, 85+. With qx, the last value is still the death rate m of the open 85+ group' }),
      I('radix', 'Radix (l₀)', 100000, { min: 1, max: 1e9, help: 'Size of the starting cohort of births' }),
      N('a0', 'Years lived in the first year by infants who die (a₀)', 0.1, { min: 0, max: 1, help: 'About 0.1 when infant mortality is low and 0.3 when it is high' }),
      N('a1', 'Years lived in ages 1–4 by children who die (a₁)', 1.5, { min: 0, max: 4 }),
    ],
    compute: lifeTableOut,
    formula: 'qx = n·mx ÷ (1 + (n − aₓ)·mx);  from qx: mx = qx ÷ (n − (n − aₓ)·qx);  aₓ = n ÷ 2 except a₀ and a₁\nlx+n = lx·(1 − qx);  dx = lx − lx+n;  Lx = n·lx+n + aₓ·dx;  open last group: L = l ÷ m\nTx = sum of L from age x upwards;  ex = Tx ÷ lx',
    note: 'Educational: official life tables graduate the rates and use refined factors for infants and for the open last group. Sources: Preston, Heuveline and Guillot, Demography (2001), chapter 3; United Nations Manual X.',
  },
];
