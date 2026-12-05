// School and college mathematics: perfect powers, mixed measures, factorising, matrices, proportion, shares, counting and a number chart.
// Logic lives in lib/math-school-*.js.

import { fail } from '../core/kit.js';
import { I, N, S, T, TA } from '../lib/inputs.js';
import { factorize, factorString, fnum, matStr, polyString, sup } from '../lib/math-num.js';
import { factorPolynomial, parsePolynomial } from '../lib/math-school-factor.js';
import { solveProportion } from '../lib/math-school-proportion.js';
import { shareCalc } from '../lib/math-school-shares.js';
import { relationCounts, sizeNote } from '../lib/math-school-relations.js';
import { COLUMNS, EXPLAIN, KINDS, SIZES, highlighted, numberFacts, sieveSteps, sieveView } from '../lib/math-school-chart.js';
import { bigValue, missingExponent, powerFacts } from '../lib/math-school-squares.js';
import { SYSTEMS, calculate, ladderText, measureText, weights } from '../lib/math-school-measures.js';
import { adjointReport, parseColumn, parseSquare, sameMatrix, solveByInverse, stackedTable, symmetricParts, typeReport } from '../lib/math-school-matrix.js';

// Topics declared for the math subject in categories.js.
const NUMBER_THEORY = 'Number theory';
const RATIO = 'Ratio, proportion and averages';
const LINEAR = 'Linear algebra';
const POLYNOMIALS = 'Polynomials';
const FRACTIONS = 'Fractions and percentages';
const ARITHMETIC = 'Arithmetic';
const COMBINATORICS = 'Sets and combinatorics';

const yesNo = (b) => (b ? 'Yes' : 'No');
const fracValue = (f) => (f.isInt() ? bigValue(f.n) : String(f));
const SUB = ['₁', '₂', '₃', '₄', '₅'];

const POWER = { 2: { name: 'square', sup: '²', root: '√', halve: 'halve' }, 3: { name: 'cube', sup: '³', root: '∛', halve: 'divide by 3' } };
const fsText = (fs) => (fs.length ? factorString(fs) : '1');

function powerRows(n, fs, f) {
  const { name, sup: s, root, halve } = POWER[f.k];
  const grown = `${fsText(f.grown.fs)} → ${halve} each exponent: ${fsText(f.grown.rootFs)} = ${f.grown.root}`;
  const shrunk = `${fsText(f.shrunk.fs)} → ${halve} each exponent: ${fsText(f.shrunk.rootFs)} = ${f.shrunk.root}`;
  const near = (x, above) => x && {
    label: `Perfect ${name} ${above ? 'above' : 'below'} ${n}`, value: x.power, hint: `${x.root}${s}: ${above ? `add ${x.gap} to` : `subtract ${x.gap} from`} ${n}`,
  };
  return [
    {
      label: `Perfect ${name}?`,
      value: f.perfect ? `Yes: ${n} = ${f.root}${s}` : 'No',
      hint: f.perfect ? `${root}${n} = ${f.root}` : `Every exponent must be a multiple of ${f.k}; ${root}${n} is about ${fnum(n ** (1 / f.k))}`,
    },
    {
      label: `Smallest multiplier for a perfect ${name}`, value: bigValue(f.multiplier),
      hint: f.multiplier === 1n ? `${n} is already a perfect ${name}` : `${n} × ${f.multiplier} = ${f.grown.value}`,
    },
    { label: `Perfect ${name} made`, value: `${f.grown.value} = ${f.grown.root}${s}`, hint: grown },
    {
      label: `Smallest divisor for a perfect ${name}`, value: bigValue(f.divisor),
      hint: f.divisor === 1n ? `${n} is already a perfect ${name}` : `${n} ÷ ${f.divisor} = ${f.shrunk.value}`,
    },
    { label: `Perfect ${name} left`, value: `${f.shrunk.value} = ${f.shrunk.root}${s}`, hint: shrunk },
    near(f.below, false),
    near(f.above, true),
    { label: `Digits in the ${name} root`, value: f.rootDigits, fmt: 'int', hint: `A ${String(n).length}-digit number has a ${name} root with ⌈${String(n).length} ÷ ${f.k}⌉ digits` },
  ];
}

function adjointRows(A) {
  const r = adjointReport(A);
  const d = String(r.det);
  const absPower = (e) => `|A|${e > 1 ? sup(e) : ''}`;
  return {
    rows: [
      { label: 'Determinant |A|', value: fracValue(r.det) },
      { label: 'Minors [Mᵢⱼ]', value: matStr(r.minors), hint: 'Mᵢⱼ is the determinant left after deleting row i and column j' },
      { label: 'Cofactors [Cᵢⱼ]', value: matStr(r.cof), hint: 'Cᵢⱼ = (−1)^(i+j) Mᵢⱼ' },
      { label: 'Adjoint adj A', value: matStr(r.adj), hint: 'The transpose of the cofactor matrix' },
      r.inverse
        ? { label: 'Inverse A⁻¹', value: matStr(r.inverse), hint: `adj A ÷ |A| = adj A ÷ ${d}` }
        : { label: 'Inverse A⁻¹', value: 'None: A is singular', hint: '|A| = 0, so adj A cannot be divided by |A|' },
      { label: 'Check A·(adj A) = |A|·I', value: yesNo(r.productOk), hint: `A·adj A = ${matStr(r.product)}` },
      { label: `Check |adj A| = ${absPower(r.n - 1)}`, value: yesNo(r.detAdj.cmp(r.detAdjExpected) === 0), hint: `|adj A| = ${r.detAdj} and ${absPower(r.n - 1)} = ${r.detAdjExpected}` },
      { label: `Check adj(adj A) = ${r.n > 2 ? `${absPower(r.n - 2)}·` : ''}A`, value: yesNo(sameMatrix(r.adjAdj, r.adjAdjExpected)), hint: `adj(adj A) = ${matStr(r.adjAdj)}` },
    ],
    table: stackedTable([['Minors Mᵢⱼ', r.minors], ['Cofactors Cᵢⱼ', r.cof], ['Adjoint adj A', r.adj], ...(r.inverse ? [['Inverse A⁻¹', r.inverse]] : [])], 'Working: minors, cofactors, adjoint and inverse'),
  };
}

function typeRows(A) {
  const t = typeReport(A);
  const triangular = t.diagonal ? 'Yes: upper and lower (it is diagonal)' : t.upper ? 'Yes: upper triangular' : t.lower ? 'Yes: lower triangular' : 'No';
  const kinds = [
    t.symmetric && 'symmetric', t.skew && 'skew-symmetric', t.orthogonal && 'orthogonal', t.idempotent && 'idempotent', t.involutory && 'involutory',
    t.nilpotent && `nilpotent (index ${t.nilpotent})`, t.diagonal && 'diagonal', t.scalar && 'scalar', t.upper && !t.diagonal && 'upper triangular',
    t.lower && !t.diagonal && 'lower triangular', t.identity && 'identity', t.zero && 'zero', t.det.isZero() && 'singular',
  ].filter(Boolean);
  return {
    rows: [
      { label: 'Types that apply', value: kinds.length ? kinds.join(', ') : 'None of the special types', hint: `${t.n} × ${t.n} matrix` },
      { label: 'Symmetric (A = Aᵀ)?', value: yesNo(t.symmetric) },
      { label: 'Skew-symmetric (Aᵀ = −A)?', value: yesNo(t.skew), hint: t.skew ? undefined : 'Every diagonal entry must be 0 and aⱼᵢ = −aᵢⱼ' },
      { label: 'Orthogonal (A·Aᵀ = I)?', value: yesNo(t.orthogonal), hint: `A·Aᵀ = ${matStr(t.AAt)}` },
      { label: 'Idempotent (A² = A)?', value: yesNo(t.idempotent), hint: `A² = ${matStr(t.A2)}` },
      { label: 'Involutory (A² = I)?', value: yesNo(t.involutory) },
      { label: 'Nilpotent (Aᵏ = O)?', value: t.nilpotent ? `Yes: A${sup(t.nilpotent)} = O` : 'No', hint: t.nilpotent ? `${t.nilpotent} is the smallest such power (the index)` : `Even A${sup(t.n)} is not O` },
      { label: 'Diagonal?', value: yesNo(t.diagonal) },
      { label: 'Scalar?', value: yesNo(t.scalar), hint: 'A diagonal matrix with equal diagonal entries' },
      { label: 'Triangular?', value: triangular },
      { label: 'Identity matrix?', value: yesNo(t.identity) },
      { label: 'Zero matrix?', value: yesNo(t.zero) },
      { label: 'Singular (|A| = 0)?', value: yesNo(t.det.isZero()), hint: `|A| = ${t.det}` },
      { label: 'Determinant |A|', value: fracValue(t.det) },
      { label: 'Trace (sum of the diagonal)', value: fracValue(t.trace) },
      { label: 'Rank', value: t.rank, fmt: 'int' },
    ],
    table: stackedTable([['A', A], ['Aᵀ', t.At], ['A²', t.A2], ['A·Aᵀ', t.AAt]], 'Products behind the tests'),
  };
}

function partsRows(A) {
  const { At, P, Q } = symmetricParts(A);
  const total = P.map((row, i) => row.map((x, j) => x.add(Q[i][j])));
  return {
    rows: [
      { label: 'Symmetric part P = ½(A + Aᵀ)', value: matStr(P) },
      { label: 'Skew-symmetric part Q = ½(A − Aᵀ)', value: matStr(Q) },
      { label: 'Check A = P + Q', value: yesNo(sameMatrix(total, A)) },
    ],
    table: stackedTable([['A', A], ['Aᵀ', At], ['P', P], ['Q', Q]], 'Every square matrix is the sum of a symmetric and a skew-symmetric matrix'),
  };
}

function solveRows(A, text) {
  const B = parseColumn(text, A.length);
  const s = solveByInverse(A, B);
  if (!s.unique) {
    return {
      rows: [
        { label: 'Solution', value: s.consistent ? 'Infinitely many solutions' : 'No solution', hint: `|A| = 0, so A⁻¹ does not exist; rank A = ${s.rankA} and rank [A | B] = ${s.rankAB}` },
        { label: 'Rank of A', value: s.rankA, fmt: 'int' },
        { label: 'Rank of [A | B]', value: s.rankAB, fmt: 'int', hint: s.consistent ? 'Equal ranks: the system is consistent' : 'Different ranks: the system is inconsistent' },
      ],
    };
  }
  return {
    rows: [
      { label: 'Solution X = A⁻¹B', value: `(${s.X.join(', ')})` },
      ...s.X.map((x, i) => ({ label: `x${SUB[i]}`, value: fracValue(x) })),
      { label: 'Determinant |A|', value: fracValue(s.det) },
      { label: 'Check AX = B', value: yesNo(s.check) },
    ],
    table: { head: ['Unknown', 'Row of (adj A)·B', 'Divide by |A|'], rows: s.X.map((x, i) => [`x${SUB[i]}`, String(s.adjB[i]), String(x)]), caption: `X = A⁻¹B = (adj A)·B ÷ ${s.det}` },
  };
}

const CELL = 'min-height:36px;min-width:0;padding:2px;font-size:.9rem';
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function renderChart(root, { h, copy }) {
  const state = { kind: 'multiples', n: 3, size: '1-100', steps: 0, picked: null };
  let listed = [];
  const field = (label, control) => h('label', { class: 'field' }, h('span', { class: 'lbl' }, label), control);
  const total = () => sieveSteps(SIZES[state.size][1]).length;
  const kindSel = h('select', { onchange: () => { state.kind = kindSel.value; state.steps = 0; draw(); } }, KINDS.map(([v, l]) => h('option', { value: v }, l)));
  const sizeSel = h('select', { onchange: () => { Object.assign(state, { size: sizeSel.value, steps: 0, picked: null }); detail.replaceChildren(); draw(); } }, Object.keys(SIZES).map((v) => h('option', { value: v }, v.replace('-', ' to '))));
  const nIn = h('input', {
    type: 'number', min: '2', max: '20', step: '1', value: '3', inputmode: 'numeric',
    oninput: () => {
      const v = Number(nIn.value);
      const ok = Number.isInteger(v) && v >= 2 && v <= 20;
      nIn.setAttribute('aria-invalid', String(!ok));
      if (ok) { state.n = v; draw(); }
    },
  });
  const go = (steps) => () => { state.steps = Math.max(0, Math.min(total(), steps(state.steps))); draw(); };
  const nextBtn = h('button', { type: 'button', class: 'btn primary', onclick: go((s) => s + 1) }, 'Next step');
  const backBtn = h('button', { type: 'button', class: 'btn', onclick: go((s) => s - 1) }, 'Back');
  const sieveBar = h('div', { class: 'toolbar' }, nextBtn, backBtn,
    h('button', { type: 'button', class: 'btn', onclick: go(() => Infinity) }, 'Show all steps'),
    h('button', { type: 'button', class: 'btn', onclick: go(() => 0) }, 'Reset'));
  const legend = h('div', { 'aria-live': 'polite' });
  const detail = h('div', { 'aria-live': 'polite' });
  const grid = h('div', { role: 'group', 'aria-label': 'Number chart', style: `display:grid;grid-template-columns:repeat(${COLUMNS},minmax(0,1fr));gap:4px;max-width:36rem` });
  grid.addEventListener('keydown', (e) => {
    const move = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: COLUMNS, ArrowUp: -COLUMNS }[e.key];
    const cells = [...grid.children];
    const i = cells.indexOf(e.target);
    if (move == null || i < 0) return;
    e.preventDefault();
    const j = Math.max(0, Math.min(cells.length - 1, i + move));
    cells[i].tabIndex = -1;
    cells[j].tabIndex = 0;
    cells[j].focus();
  });

  function showDetail() {
    const k = state.picked;
    if (k == null) return;
    const f = numberFacts(k);
    const facts = [
      ['Number name', f.words], ['Type', `${f.kind}, ${f.parity}`], ['Prime factors', f.factors], ['Place values', f.places],
      f.special.length > 0 && ['Also', f.special.join(' and ')],
      state.kind === 'multiples' && k % state.n === 0 && [`Multiple of ${state.n}`, `${k} = ${state.n} × ${k / state.n}`],
    ].filter(Boolean);
    detail.replaceChildren(h('div', { class: 'card' }, h('div', { class: 'big' }, String(k)),
      h('dl', { class: 'kv' }, facts.map(([dt, dd]) => h('div', null, h('dt', null, dt), h('dd', null, dd))))));
  }

  function draw() {
    const [lo, hi] = SIZES[state.size];
    const sieve = state.kind === 'sieve';
    const steps = sieveSteps(hi);
    const view = sieve ? sieveView(lo, hi, steps, state.steps) : null;
    listed = sieve ? (view.finished ? view.primes : [...view.circled]) : highlighted(state.kind, state.n, lo, hi);
    const marked = new Set(listed);
    nIn.disabled = state.kind !== 'multiples';
    sieveBar.hidden = !sieve;
    nextBtn.disabled = !sieve || view.finished;
    backBtn.disabled = !sieve || state.steps === 0;
    grid.replaceChildren(...Array.from({ length: hi - lo + 1 }, (_, i) => {
      const k = lo + i;
      let [cls, style, note, content] = ['btn', CELL, '', String(k)];
      if (sieve && (k < 2 || view.struck.has(k))) {
        [style, note, content] = [`${CELL};opacity:.5`, k < 2 ? 'neither prime nor composite' : 'struck out', h('s', null, String(k))];
      } else if (sieve ? view.circled.has(k) || view.finished : marked.has(k)) {
        [cls, note] = ['btn primary', sieve ? (k === view.current ? 'circled prime' : 'prime') : 'highlighted'];
        if (sieve && k === view.current) style += ';border-radius:50%';
      }
      return h('button', { type: 'button', class: cls, style, 'data-n': String(k), tabindex: k === (state.picked ?? lo) ? '0' : '-1', 'aria-label': note ? `${k}, ${note}` : String(k), onclick: () => { state.picked = k; draw(); grid.querySelector(`[data-n="${k}"]`)?.focus(); } }, content);
    }));
    if (sieve) {
      const now = steps[state.steps - 1];
      legend.replaceChildren(
        h('p', null, h('strong', null, view.finished ? `Done: the ${listed.length} numbers left are the primes up to ${hi}` : now ? `Step ${state.steps} of ${steps.length}: circle ${now.prime} and strike out its multiples` : `Start: 1 is neither prime nor composite, so it is struck out first. ${steps.length} steps follow.`)),
        h('p', { class: 'mono' }, view.finished ? listed.join(', ') : now ? `Newly struck out (${now.struck.length}): ${now.struck.join(', ')}` : 'Press Next step to circle the first prime, 2.'),
        h('p', { class: 'muted' }, view.finished ? `Every composite number has a prime factor up to its square root, so stopping at √${hi} (about ${Math.floor(Math.sqrt(hi))}) is enough.` : now ? `Multiples of ${now.prime} below ${now.prime} × ${now.prime} = ${now.prime ** 2} were already struck out by smaller primes.` : 'Each step circles the next number that is not struck out (a prime) and strikes out its multiples, starting from its square.'));
    } else {
      const label = state.kind === 'multiples' ? `Multiples of ${state.n}` : KINDS.find(([v]) => v === state.kind)[1];
      legend.replaceChildren(
        h('p', null, h('strong', null, `${label}: ${plural(listed.length, 'number')} from ${lo} to ${hi}`)),
        h('p', { class: 'mono' }, listed.join(', ') || 'None'),
        h('p', { class: 'muted' }, EXPLAIN[state.kind]));
    }
    showDetail();
  }

  root.append(
    h('div', { class: 'toolbar' }, field('Highlight', kindSel), field('n (for multiples)', nIn), field('Chart', sizeSel)),
    sieveBar, legend, grid,
    h('div', { class: 'toolbar' }, h('button', { type: 'button', class: 'btn', onclick: () => copy(listed.join(', ')) }, 'Copy the numbers')),
    detail,
  );
  draw();
}

export default [
  {
    id: 'perfect-square-cube-finder', name: 'Perfect square and cube finder', type: 'calc', group: NUMBER_THEORY,
    desc: 'Check perfect squares and cubes, find the smallest multiplier or divisor that makes one, and get roots by prime factors.',
    keywords: ['perfect square', 'perfect cube', 'smallest number to multiply to get a perfect square', 'smallest number to divide to make a perfect cube', 'square root by prime factorisation', 'cube root by prime factorisation', 'class 8 squares and square roots', 'class 8 cubes and cube roots', 'pure varg sankhya', 'ghan sankhya', 'make perfect square'],
    inputs: [
      I('n', 'Number', 1800, { min: 1, max: 1e12 }),
      S('kind', 'Check for', [['both', 'Square and cube'], ['square', 'Square only'], ['cube', 'Cube only']]),
    ],
    compute({ n, kind }) {
      const fs = factorize(n);
      const ks = kind === 'both' ? [2, 3] : [kind === 'square' ? 2 : 3];
      return {
        rows: [
          { label: 'Prime factorisation', value: fsText(fs), hint: n === 1 ? '1 is a perfect square and a perfect cube (1² = 1³ = 1)' : undefined },
          ...ks.flatMap((k) => powerRows(n, fs, powerFacts(n, fs, k))),
        ],
        table: {
          head: ['Prime', 'Exponent', ...ks.map((k) => `Exponent mod ${k}`), ...ks.map((k) => `Factor needed for a ${POWER[k].name}`)],
          rows: fs.map(([p, e]) => [p, e, ...ks.map((k) => e % k), ...ks.map((k) => {
            const need = missingExponent(e, k);
            return need === 0 ? '—' : need === 1 ? String(p) : `${p}${sup(need)}`;
          })]),
          caption: 'Exponents of the prime factors',
        },
      };
    },
    formula: 'Factorise n. A number is a perfect square (cube) when every exponent is a multiple of 2 (3).\nSquare: multiply by Π p over the odd exponents (dividing by the same product also works). Cube: multiply by Π p^((3 − e mod 3) mod 3), or divide by Π p^(e mod 3).\nThe root of a perfect power halves (or divides by 3) every exponent. Nearest squares and cubes use the integer root ⌊n^(1/k)⌋.',
  },
  {
    id: 'compound-measures-calculator', name: 'Mixed-unit measures calculator', type: 'calc', group: RATIO,
    desc: 'Add, subtract, multiply or divide mixed measures like 5 km 300 m, 3 kg 250 g, ₹12 50 paise or 2 h 45 min, with the working.',
    keywords: ['add measures', 'subtract measures', 'km and m addition', 'kg and g addition', 'rupees and paise addition', 'add time hours and minutes', 'mixed units calculator', 'compound units', 'class 4 measurement', 'class 5 maths', 'naap jodna ghatana', 'vajan jodna'],
    inputs: [
      S('system', 'Measures', Object.entries(SYSTEMS).map(([id, s]) => [id, s.label])),
      T('a', 'A', '5 km 300 m', { maxLength: 60, help: 'Numbers with units, such as 5 km 300 m, 3 kg 250 g, ₹12 50 paise or 2 h 45 min' }),
      S('op', 'Operation', [['add', 'Add'], ['sub', 'Subtract'], ['mul', 'Multiply by a number'], ['div', 'Divide by a number'], ['rewrite', 'Rewrite in mixed units']]),
      T('b', 'B', '2 km 850 m', { required: false, maxLength: 60, help: 'A measure to add or subtract; only a whole number such as 3 to multiply or divide; not used to rewrite' }),
    ],
    compute({ system, op, a, b }) {
      const sys = SYSTEMS[system];
      const r = calculate({ system, op, a, b });
      const w = weights(sys);
      const sym = (i) => sys.units[i][0];
      const inUnit = (i) => Number(r.total) / Number(w[i]);
      const top = Math.max(0, r.counts.findIndex((c) => c > 0n));
      const A = measureText(r.aCounts, sys);
      const sum = { add: `${A} + ${r.bCounts && measureText(r.bCounts, sys)}`, sub: `${A} − ${r.bCounts && measureText(r.bCounts, sys)}`, mul: `${A} × ${r.k}`, div: `${A} ÷ ${r.k}`, rewrite: `${A} in standard form` }[op];
      return {
        rows: [
          { label: 'Result', value: measureText(r.counts, sys), hint: sum },
          { label: `Result as a decimal in ${sym(top)}`, value: inUnit(top), fmt: sys.money && top === 0 ? 'money' : 'num' },
          r.lowest !== top && { label: `Total in ${sym(r.lowest)}`, value: inUnit(r.lowest), hint: 'The smallest unit used in the question' },
          op === 'div' && { label: 'Remainder', value: r.remainder ? `${r.remainder} ${sym(w.length - 1)}` : 'None', hint: `Left over in ${sym(w.length - 1)}, the smallest unit` },
        ],
        table: {
          head: ['Unit', ...(op === 'rewrite' ? [] : ['A']), ...(r.bCounts ? ['B'] : []), 'Working', 'Result'],
          rows: sys.units.map(([s], i) => [s, ...(op === 'rewrite' ? [] : [bigValue(r.aCounts[i])]), ...(r.bCounts ? [bigValue(r.bCounts[i])] : []), r.work[i], bigValue(r.counts[i])]),
          caption: { add: 'Add column by column from the smallest unit, carrying upwards', sub: 'Subtract column by column from the smallest unit, borrowing from the next larger unit', mul: 'Multiply every unit from the smallest, carrying upwards', div: 'Divide from the largest unit, carrying each remainder down', rewrite: 'Repeated division of the total' }[op],
        },
        note: `Conversion ladder: ${ladderText(sys)}`,
      };
    },
    formula: 'Convert each measure to a whole number of the smallest unit with the ladder, then add, subtract (A must not be smaller than B), multiply or integer-divide.\nSplit the answer back by repeated division, starting from the largest unit. The table shows the same working column by column with carries and borrows.',
  },
  {
    id: 'matrix-adjoint-cofactor', name: 'Minors, cofactors, adjoint and matrix type', type: 'calc', group: LINEAR,
    desc: 'Minors, cofactors, adjoint and inverse by the adjoint method with exact fractions, plus symmetric, skew, orthogonal and nilpotent tests.',
    keywords: ['adjoint of a matrix', 'cofactor matrix', 'minors and cofactors', 'inverse by adjoint method', 'adj A', 'symmetric skew symmetric matrix', 'orthogonal matrix check', 'idempotent involutory matrix', 'determinant by cofactors', 'class 12 matrices determinants', 'sahkhand'],
    inputs: [
      TA('a', 'Square matrix A (2×2 to 5×5)', '2 -1 3\n0 4 1\n5 2 -2', { maxLength: 600, help: 'One row per line, entries separated by spaces or commas; fractions such as 1/2 are fine' }),
      S('mode', 'Find', [['adjoint', 'Minors, cofactors, adjoint and inverse'], ['type', 'Matrix type and properties'], ['parts', 'Symmetric and skew-symmetric parts'], ['solve', 'Solve AX = B by the inverse']]),
      TA('b', 'Column B (to solve AX = B)', '1\n2\n3', { required: false, maxLength: 200, help: 'One entry per row of A; used only when solving' }),
    ],
    compute({ a, mode, b }) {
      const A = parseSquare(a);
      return { adjoint: adjointRows, type: typeRows, parts: partsRows, solve: (M) => solveRows(M, b) }[mode](A);
    },
    formula: 'Mᵢⱼ = determinant of A with row i and column j deleted · Cᵢⱼ = (−1)^(i+j) Mᵢⱼ · adj A = Cᵀ · A⁻¹ = adj A ÷ |A| · A·(adj A) = |A|·I\n|adj A| = |A|ⁿ⁻¹ · adj(adj A) = |A|ⁿ⁻²·A (n = order of A)\nA = P + Q with P = (A + Aᵀ)/2 symmetric and Q = (A − Aᵀ)/2 skew-symmetric · AX = B has X = A⁻¹B when |A| ≠ 0.',
  },
  {
    id: 'factorise-polynomial-steps', name: 'Factorise a polynomial with steps', type: 'calc', group: POLYNOMIALS,
    desc: 'Factorise polynomials in x with every step: common factor, identities, splitting the middle term and the factor theorem.',
    keywords: ['factorise polynomial', 'factorize polynomial', 'factorisation of quadratic', 'split the middle term', 'factor theorem', 'factorise x^2 + 5x + 6', 'factorisation class 8', 'factorisation class 9', 'algebraic factorisation steps', 'bahupad ka gunankhand', 'factors of cubic'],
    inputs: [
      T('p', 'Polynomial in x', '6x^2 + 5x - 6', { maxLength: 100, help: 'Use x and ^ as in x^3 - 6x^2 + 11x - 6. Whole-number coefficients, degree up to 8; products such as (x+1)(x-2) are multiplied out first.' }),
    ],
    compute({ p }) {
      const r = factorPolynomial(parsePolynomial(p));
      return {
        rows: [
          { label: 'Factorised form', value: r.display },
          { label: 'Method used', value: r.methods.join(', ') || 'None needed (already irreducible)' },
          { label: 'Common factor taken out', value: r.outer || 'None' },
          { label: 'Check: factors multiplied out', value: yesNo(r.check), hint: `${r.display} = ${r.expanded}` },
          r.zeros.length > 0 && { label: 'Rational zeros', value: r.zeros.map((z) => `x = ${String(z).replace('-', '−')}`).join(', '), hint: 'Each linear factor gives one zero' },
          r.irreducible.length > 0 && { label: 'Cannot be factorised further', value: r.irreducible.map((f) => polyString(f)).join(' and '), hint: 'Irreducible over the rationals: no rational zeros and no factors with rational coefficients' },
          r.unsure.length > 0 && { label: 'May factorise further', value: r.unsure.map((f) => polyString(f)).join(' and '), hint: 'No rational root or quadratic factor was found; factors of degree 3 or more are not searched' },
        ],
        table: { head: ['Step', 'Working'], rows: r.steps, caption: 'Working' },
      };
    },
    formula: 'Take out the HCF of the coefficients and the lowest power of x.\nIdentities: a² − b² = (a − b)(a + b) · a² ± 2ab + b² = (a ± b)² · a³ + b³ = (a + b)(a² − ab + b²) · a³ − b³ = (a − b)(a² + ab + b²).\nax² + bx + c: find m and n with m·n = ac and m + n = b, write bx = mx + nx and group in pairs. If b² − 4ac is not a perfect square there are no rational factors.\nFactor theorem: if P(p/q) = 0 then (qx − p) is a factor, where p divides the constant term and q the leading coefficient; divide it out and repeat.',
    note: 'Factors are found over the rational numbers. A quadratic such as x² − 2 or x² + 1 has irrational or complex zeros, so it is shown as irreducible; the quadratic equation solver gives those zeros.',
  },
  {
    id: 'proportion-properties-calculator', name: 'Proportion: fourth, third and mean proportional', type: 'calc', group: RATIO,
    desc: 'Test a : b = c : d, find the fourth, third or mean proportional, continued proportion and componendo-dividendo forms.',
    keywords: ['fourth proportional', 'third proportional', 'mean proportional', 'continued proportion', 'componendo and dividendo', 'is it a proportion', 'a:b = c:d', 'ratio and proportion icse class 10', 'alternendo invertendo', 'samanupat'],
    inputs: [
      S('mode', 'Find', [['test', 'Is a : b = c : d a proportion'], ['fourth', 'Fourth proportional to a, b, c'], ['third', 'Third proportional to a and b'], ['mean', 'Mean proportional between a and b'], ['continued', 'Continued proportion a : b = b : c'], ['cd', 'Componendo and dividendo']]),
      N('a', 'a', 4, { gt: 0, max: 1e12 }),
      N('b', 'b', 6, { gt: 0, max: 1e12 }),
      N('c', 'c', 6, { gt: 0, max: 1e12, optional: true, help: 'Not used for the third and mean proportional' }),
      N('d', 'd', 9, { gt: 0, max: 1e12, optional: true, help: 'Used only to test a proportion and for componendo and dividendo' }),
    ],
    compute({ mode, a, b, c, d }) {
      const missing = [...{ test: 'cd', fourth: 'c', continued: 'c', cd: 'cd', third: '', mean: '' }[mode]].filter((k) => ({ c, d })[k] == null);
      if (missing.length) fail(`Enter ${missing.join(' and ')} for this option`);
      return solveProportion(mode, a, b, c ?? 1, d ?? 1);
    },
    formula: 'a : b = c : d is a proportion when a × d = b × c (product of the extremes = product of the means).\nFourth proportional to a, b, c: x = b × c ÷ a · third proportional to a and b: x = b² ÷ a · mean proportional between a and b: m = √(a × b). A continued proportion a : b = b : c needs b² = a × c.\nIf a : b = c : d then invertendo b : a = d : c · alternendo a : c = b : d · componendo (a + b) : b = (c + d) : d · dividendo (a − b) : b = (c − d) : d · componendo and dividendo (a + b) : (a − b) = (c + d) : (c − d), which needs a ≠ b.',
    note: 'Numbers are compared exactly as typed. An expression such as 1/3 becomes the decimal 0.3333333333333333, so scale ratios to whole numbers or short decimals first. All four numbers must be positive.',
  },
  {
    id: 'shares-dividend-calculator', name: 'Shares and dividend (ICSE style)', type: 'calc', group: FRACTIONS,
    desc: 'Shares and dividends: investment, number of shares, annual dividend and return % from face and market value, with brokerage.',
    keywords: ['shares and dividends', 'nominal value of a share', 'face value and market value', 'premium and discount on shares', 'dividend per share', 'rate of return on investment', 'number of shares bought', 'brokerage on shares', 'icse class 10 shares', 'share aur dividend'],
    inputs: [
      S('find', 'Find', [['invest', 'Investment, dividend and return'], ['shares', 'Shares bought from the amount invested'], ['rate', 'Dividend rate from the dividend received']]),
      N('fv', 'Face value of a share', 100, { unit: '₹', gt: 0, max: 1e7, help: 'Also called the nominal value; the dividend is paid on it' }),
      N('mv', 'Market value of a share', 120, { unit: '₹', gt: 0, max: 1e7, help: 'Below the face value is a discount, above it is a premium' }),
      I('n', 'Shares held', 200, { optional: true, min: 1, max: 1e9, help: 'Used by the first and third options' }),
      N('inv', 'Amount invested', 24000, { optional: true, unit: '₹', gt: 0, max: 1e12, help: 'Used by the second option, and by the third when the shares are not given' }),
      N('rate', 'Dividend rate on the face value', 8, { optional: true, unit: '%', min: 0, max: 100, help: 'Used by the first and second options' }),
      N('div', 'Annual dividend received', '', { optional: true, unit: '₹', min: 0, max: 1e12, help: 'Used by the third option' }),
      N('brk', 'Brokerage on the market value', 0, { unit: '%', min: 0, max: 5, help: 'Added to the cost of every share bought, so check the current rate' }),
      N('fv2', 'Second share: face value', '', { optional: true, unit: '₹', gt: 0, max: 1e7, help: 'To compare with a second share, enter its market value and rate; a blank face value copies the first' }),
      N('mv2', 'Second share: market value', '', { optional: true, unit: '₹', gt: 0, max: 1e7 }),
      N('rate2', 'Second share: dividend rate', '', { optional: true, unit: '%', min: 0, max: 100 }),
    ],
    compute({ find, fv, mv, n, inv, rate, div, brk, fv2, mv2, rate2 }) {
      const compare = [fv2, mv2, rate2].some((x) => x != null);
      if (compare && (mv2 == null || rate2 == null)) fail('To compare, enter the market value and the dividend rate of the second share (a blank face value copies the first)');
      return shareCalc({ find, fv, mv, n, inv, rate, div, brk, second: compare ? { fv2: fv2 ?? fv, mv2, rate2 } : null });
    },
    formula: 'Premium = market value − face value (a discount when negative). Cost of one share = market value × (1 + brokerage ÷ 100).\nInvestment = shares × cost of one share · shares bought = ⌊amount ÷ cost of one share⌋, the rest stays as cash.\nDividend per share = face value × rate ÷ 100 · annual dividend = shares × dividend per share · return % = annual dividend ÷ investment × 100 = rate × face value ÷ cost of one share.\nDividend rate = dividend ÷ (shares × face value) × 100. A second share bought with the same money gives ⌊money ÷ its cost⌋ shares and its own dividend.',
    note: 'Textbook arithmetic with the prices you type: whole shares only, no live prices, taxes or charges other than the brokerage you enter (check the current rate). Not investment advice.',
  },
  {
    id: 'relations-functions-counter', name: 'Relations and functions counter', type: 'calc', group: COMBINATORICS,
    desc: 'Count relations, reflexive, symmetric and equivalence relations, functions, one-one, onto and binary operations on finite sets.',
    keywords: ['number of relations', 'number of reflexive relations', 'number of equivalence relations', 'number of functions', 'one one onto functions count', 'surjections count', 'binary operations count', 'relations and functions numericals', 'bell number', 'jee relations functions'],
    inputs: [
      I('m', 'Elements in A', 3, { min: 0, max: 30 }),
      I('n', 'Elements in B', 4, { min: 0, max: 30 }),
    ],
    compute({ m, n }) {
      const { onA, between } = relationCounts(m, n);
      return [...onA, ...between].map(([label, count, reason]) => ({ label, value: bigValue(count), fmt: 'int', hint: [reason, sizeNote(count)].filter(Boolean).join(' · ') }));
    },
    formula: 'Relations on A (m elements): all 2^(m²) · reflexive 2^(m² − m) · symmetric 2^(m(m + 1)/2) · antisymmetric 2^m · 3^(m(m − 1)/2) · reflexive and symmetric 2^(m(m − 1)/2) · equivalence = Bell number B(m) · binary operations m^(m²) · commutative ones m^(m(m + 1)/2).\nFrom A (m elements) to B (n elements): relations 2^(mn) · functions n^m · one-one n!/(n − m)! (0 when m > n) · onto Σ (−1)^k C(n, k) (n − k)^m (0 when m < n) · bijections n! when m = n · constant functions n · many-one = functions − one-one · into = functions − onto.',
    note: 'Every count is an exact whole number, however long. The empty set (0 elements) has exactly one relation on it and exactly one function out of it; a function into the empty set exists only from the empty set.',
  },
  {
    id: 'hundred-chart-explorer', name: 'Hundred chart and sieve of Eratosthenes', type: 'custom', group: ARITHMETIC,
    desc: 'Interactive 1-100 number chart: highlight multiples, primes, squares, odd and even, and step through the sieve of Eratosthenes.',
    keywords: ['hundred chart', 'number chart 1 to 100', 'sieve of eratosthenes', 'prime numbers 1 to 100', 'multiples chart', 'skip counting chart', 'odd even chart', 'number grid', '1 to 100 table', 'ginti chart'],
    render: renderChart,
    formula: 'Skip counting by n lists the multiples of n: n, 2n, 3n, … Squares are k × k and triangular numbers are 1 + 2 + … + k = k(k + 1) ÷ 2.\nSieve of Eratosthenes: strike out 1; circle the next number that is not struck out (a prime p) and strike out its multiples from p × p; repeat while p × p is not more than the last number. Every number left is prime.',
  },
];
