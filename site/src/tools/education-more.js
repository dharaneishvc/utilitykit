import { fail, round } from '../core/kit.js';
import { N, I, T, TA, S } from '../lib/inputs.js';
import { allScales, toZ, stanineBand, iqDescriptor, ratioIq, normsTable } from '../lib/education-scores.js';
import { parseMatrix, analyse, rightWrongRemark, ratingRemark, MAX_RESPONDENTS, MAX_ITEMS } from '../lib/education-items.js';
import { parseMarks, parseBands, parseGrades, analyseClass, MAX_STUDENTS } from '../lib/education-results.js';
import { ECONOMICS } from '../lib/education-economics.js';
import { SCHOOL_MATHS } from '../lib/education-more-school.js';
import { MAX_SYMBOLS, MAX_CONCLUSIONS, checkInequalities } from '../lib/education-more-inequality.js';
import { BLOOD_RELATIONS } from '../lib/education-more-kinship.js';
import { TOPICS, COUNTS, startRun, summarise, clock } from '../lib/education-more-speed.js';

const minus = (x) => String(x).replace('-', '−');
const dash = (v, dp) => (v == null ? '—' : round(v, dp));

// ---------- Testing and assessment ----------

const SCORE_SCALES = [['raw', 'Raw score'], ['z', 'z-score'], ['t', 'T-score'], ['iq15', 'IQ (SD 15)'], ['iq16', 'IQ (SD 16)'], ['stanine', 'Stanine'], ['sten', 'Sten'], ['nce', 'NCE'], ['ceeb', 'CEEB 500/100'], ['pct', 'Percentile rank']];

function bandText({ lo, hi, pctLo, pctHi, share }) {
  const z = !Number.isFinite(lo) ? `z below ${minus(hi)}` : !Number.isFinite(hi) ? `z of ${lo} and above` : `z from ${minus(lo)} to ${minus(hi)}`;
  return `${z} · percentile rank ${round(pctLo, 1)} to ${round(pctHi, 1)} · about ${share}% of a normal group`;
}

function standardScores({ from, value, mean, sd, ma, ca }) {
  if (from === 'stanine' && !(Number.isInteger(value) && value >= 1 && value <= 9)) fail('A stanine is a whole number from 1 to 9');
  if (from === 'sten' && !(Number.isInteger(value) && value >= 1 && value <= 10)) fail('A sten is a whole number from 1 to 10');
  if (from === 'pct' && !(value > 0 && value < 100)) fail('A percentile rank must be between 0 and 100 (not 0 or 100 itself)');
  if ((ma == null) !== (ca == null)) fail('For a ratio IQ enter both the mental age and the chronological age, or leave both blank');
  const s = allScales(toZ(from, value, { mean, sd }));
  return {
    rows: [
      { label: 'z-score', value: round(s.z, 2), hint: 'Standard deviations above (+) or below (−) the mean' },
      { label: 'Percentile rank', value: round(s.percentile, 1), hint: 'Percent of a normal group scoring below this score' },
      { label: 'T-score', value: round(s.t, 1), hint: 'Mean 50, SD 10' },
      { label: 'Stanine', value: s.stanine, fmt: 'int', hint: 'Standard nine: mean 5, SD about 2' },
      { label: 'Sten', value: s.sten, fmt: 'int', hint: 'Standard ten: mean 5.5, SD 2' },
      { label: 'IQ (SD 15)', value: round(s.iq15, 1), hint: 'Wechsler-type deviation IQ' },
      { label: 'IQ (SD 16)', value: round(s.iq16, 1), hint: 'Older Stanford–Binet-type deviation IQ' },
      { label: 'NCE', value: round(s.nce, 1), hint: 'Normal curve equivalent: mean 50, SD 21.06' },
      { label: 'CEEB score', value: round(s.ceeb, 1), hint: 'Mean 500, SD 100' },
      { label: 'IQ band (Wechsler-style)', value: iqDescriptor(s.iq15), hint: `Read from the IQ (SD 15) of ${round(s.iq15, 1)}` },
      ma != null && { label: 'Ratio IQ', value: round(ratioIq(ma, ca), 1), hint: 'Mental age ÷ chronological age × 100' },
      { label: `Stanine ${s.stanine} band`, value: bandText(stanineBand(s.stanine)) },
    ],
    table: {
      caption: 'Reference norms for a normal distribution',
      head: ['z', 'Percentile rank', 'T', 'Stanine', 'Sten', 'IQ (SD 15)', 'IQ (SD 16)', 'NCE', 'CEEB'],
      rows: normsTable().map((r) => [r.z, round(r.percentile, 2), r.t, r.stanine, r.sten, r.iq15, r.iq16, round(r.nce, 1), r.ceeb]),
    },
  };
}

const ITEM_DATA = ['1 1 1 1 1 1', '1 1 1 1 1 0', '1 1 1 1 0 1', '1 1 1 0 1 0', '1 1 0 1 0 0', '1 1 1 0 0 0', '1 0 1 0 0 0', '1 1 0 0 0 0', '0 1 0 0 0 0', '1 0 0 0 0 0'].join('\n');

function itemAnalysis({ type, data, groupPct }) {
  const binary = type === 'rw';
  const a = analyse(parseMatrix(data, { binary }), { groupPct });
  const unit = binary ? 'marks' : 'points';
  const rows = a.items.map((it, j) => {
    const common = [dash(it.rIt, 3), dash(it.alphaDeleted, 3)];
    const lift = it.alphaDeleted != null && it.alphaDeleted > a.alpha + 0.005 ? '; α rises if dropped' : '';
    return binary
      ? [`Item ${j + 1}`, round(it.mean, 2), round(1 - it.mean, 2), round(it.D, 2), ...common, rightWrongRemark(it.mean, it.D) + lift]
      : [`Item ${j + 1}`, round(it.mean, 2), round(it.sd, 2), round(it.D, 2), ...common, ratingRemark(it.rIt) + lift];
  });
  return {
    rows: [
      { label: binary ? 'KR-20 reliability' : 'Cronbach alpha (α)', value: round(a.alpha, 3), hint: 'About 0.70 or more is usually acceptable for a class test, 0.90 or more for high-stakes decisions' },
      { label: 'Respondents', value: a.n, fmt: 'int' },
      { label: 'Items', value: a.k, fmt: 'int' },
      { label: 'Mean total score', value: round(a.meanTotal, 2) },
      { label: 'SD of total score', value: round(a.sd, 2), hint: 'With n − 1 in the denominator' },
      { label: 'Standardised alpha', value: dash(a.alphaStd, 3), hint: 'From the mean inter-item correlation' },
      { label: 'Mean inter-item r', value: dash(a.meanR, 3) },
      { label: 'Split-half r (odd–even items)', value: dash(a.rHalf, 3) },
      { label: 'Split-half reliability (Spearman–Brown)', value: dash(a.spearmanBrown, 3), hint: '2r ÷ (1 + r) for the full-length test' },
      { label: 'Standard error of measurement (SEM)', value: round(a.sem, 2), unit, hint: 'SD × √(1 − reliability)' },
      { label: '95% score band half-width', value: round(1.96 * a.sem, 2), unit, hint: 'An observed score is within about this much of the true score 95% of the time' },
      { label: 'Upper and lower group size', value: a.groupSize, unit: 'respondents each' },
    ],
    table: {
      caption: 'Item statistics',
      head: binary
        ? ['Item', 'p (difficulty)', 'q', 'D (upper − lower)', 'r_pb (corrected)', 'α if item deleted', 'Remark']
        : ['Item', 'Mean', 'SD', 'D (upper − lower mean)', 'r (corrected item–total)', 'α if item deleted', 'Remark'],
      rows,
    },
  };
}

const CLASS_DATA = ['Aarav, 92', 'Diya, 85', 'Kabir, 78', 'Meera, 74', 'Rohan, 66', 'Isha, 61', 'Vihaan, 55', 'Anaya, 48', 'Arjun, 42', 'Saanvi, 36', 'Dev, 31', 'Tara, 24'].join('\n');

function classResult({ data, max, pass, bands, grades, div1, div2, distinction, top }) {
  const limits = parseBands(bands);
  const names = parseGrades(grades, limits.length + 1);
  const r = analyseClass(parseMarks(data, max), { max, pass, bands: limits, grades: names, div1, div2, distinction, top });
  const share = (count) => `${count} (${round((count / r.appeared) * 100, 1)}%)`;
  return {
    rows: [
      { label: 'Pass percentage', value: round(r.passPct, 1), fmt: 'pct', hint: `${r.passed} of ${r.appeared} students who appeared` },
      { label: 'Appeared', value: r.appeared, fmt: 'int' },
      r.absent > 0 && { label: 'Absent', value: r.absent, fmt: 'int' },
      { label: 'Passed', value: r.passed, fmt: 'int' },
      { label: 'Failed', value: r.failed, fmt: 'int' },
      { label: 'Mean marks', value: round(r.mean, 2) },
      { label: 'Median marks', value: round(r.median, 2) },
      { label: 'Standard deviation', value: dash(r.sd, 2), hint: 'Sample SD (n − 1)' },
      { label: 'Highest marks', value: r.highest },
      { label: 'Lowest marks', value: r.lowest },
      { label: 'Distinction', value: r.distinction, fmt: 'int', hint: `${distinction}% and above` },
      { label: 'First division', value: r.divisions[0], fmt: 'int', hint: `${div1}% and above` },
      { label: 'Second division', value: r.divisions[1], fmt: 'int', hint: `${div2}% up to ${div1}%` },
      { label: 'Third division', value: r.divisions[2], fmt: 'int', hint: `${pass}% up to ${div2}%` },
      ...r.gradeCounts.map((g) => ({ label: `Grade ${g.grade}`, value: share(g.count) })),
      { label: `Toppers (rank ${top} or better)`, value: r.toppers.map((t) => `${t.name} (${t.marks})`).join(', ') },
    ],
    table: {
      caption: 'Rank list',
      head: ['Rank', 'Name', 'Marks', '%', 'Grade', 'Result'],
      rows: r.ranked.map((s) => [s.rank, s.name, s.marks, round(s.pct, 2), s.grade, s.pass ? 'Pass' : 'Fail']),
    },
  };
}

// ---------- Aptitude and reasoning ----------

function inequalityCheck({ statements, conclusions }) {
  const r = checkInequalities(statements, conclusions);
  return {
    rows: [{ label: 'Answer', value: r.answer }, ...r.items.map((c) => ({ label: `${c.roman}. ${c.text}`, value: c.verdict, hint: c.hint }))],
    table: { head: ['Pair', 'Relation that follows', 'Chain through the statements'], rows: r.pairs, caption: 'Relation that follows for every pair of symbols' },
  };
}

// ---------- Skill practice ----------

function speedDrill(root, { h, results }) {
  const topic = h('select', { 'aria-label': 'Topic' }, TOPICS.map(([value, label]) => h('option', { value }, label)));
  const count = h('select', { 'aria-label': 'Number of questions' }, COUNTS.map((n) => h('option', { value: String(n), selected: n === 20 }, `${n} questions`)));
  const status = h('div', { class: 'muted', role: 'status' }, 'Choose a topic and press Start.');
  const ask = h('div', { class: 'big mono', 'aria-live': 'polite' }, '—');
  const answer = h('input', { type: 'text', autocomplete: 'off', spellcheck: 'false', 'aria-label': 'Your answer', disabled: true });
  const check = h('button', { class: 'btn', type: 'button', disabled: true, onclick: () => submit() }, 'Check');
  const msg = h('div', { class: 'muted', role: 'status' });
  const summary = h('div');
  let run = null;
  let t0 = 0;
  let timer = null;
  const elapsed = () => (Date.now() - t0) / 1000;
  const stop = () => { clearInterval(timer); timer = null; };
  const lock = (locked) => { answer.disabled = check.disabled = locked; };
  const progress = () => {
    if (run) status.textContent = `Question ${run.log.length + 1} of ${run.questions.length} · ${clock(elapsed())}`;
  };

  function next() {
    const q = run.current();
    ask.textContent = q.text;
    answer.value = '';
    answer.setAttribute('inputmode', q.kind === 'fraction' ? 'text' : 'decimal');
    progress();
    answer.focus();
  }

  function finish() {
    const seconds = elapsed();
    const s = summarise(run.log, seconds);
    stop();
    lock(true);
    run = null;
    ask.textContent = 'Finished';
    status.textContent = 'Press Start for another round.';
    results(summary, {
      rows: [
        { label: 'Score', value: `${s.right} / ${s.total}` },
        { label: 'Accuracy', value: round(s.pct, 1), fmt: 'pct' },
        { label: 'Time', value: clock(seconds) },
        { label: 'Seconds per question', value: round(s.perQuestion, 1), unit: 's' },
      ],
      table: s.missed.length ? { head: ['Missed question', 'Correct answer', 'You typed'], rows: s.missed.map((m) => [m.q.text, m.q.show, m.typed || '—']), caption: 'Revise these' } : undefined,
      note: s.missed.length ? undefined : 'Every answer was right.',
    });
  }

  function submit() {
    if (!run) return;
    const { ok, q, typed } = run.submit(answer.value);
    msg.textContent = `${ok ? '✓' : '✗'} ${q.solved}${ok ? '' : typed ? ` (you typed ${typed})` : ' (no answer)'}`;
    if (run.current()) next(); else finish();
  }

  function reset() {
    stop();
    run = null;
    lock(true);
    ask.textContent = '—';
    msg.textContent = '';
    summary.replaceChildren();
    status.textContent = 'Choose a topic and press Start.';
  }

  function start() {
    reset();
    run = startRun(topic.value, +count.value);
    t0 = Date.now();
    lock(false);
    timer = setInterval(progress, 1000);
    next();
  }

  answer.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
  topic.addEventListener('change', reset);
  count.addEventListener('change', reset);
  root.append(
    h('div', { class: 'toolbar' }, topic, count, h('button', { class: 'btn primary', type: 'button', onclick: start }, 'Start')),
    h('div', { class: 'card' }, status, ask, answer, h('div', { class: 'toolbar' }, check), msg),
    summary,
  );
  return stop;
}

export default [
  {
    id: 'standard-score-converter', name: 'Standard score converter (z, T, stanine, IQ)', type: 'calc', group: 'Testing and assessment',
    desc: 'Convert a score between z, T, stanine, sten, deviation IQ, NCE, CEEB and percentile, with IQ bands and ratio IQ.',
    keywords: ['T score', 'stanine', 'sten', 'standard score converter', 'deviation IQ', 'IQ score from z', 'NCE', 'percentile to z score', 'ratio IQ', 'psychometrics', 'standard nine', 'measurement and evaluation'],
    inputs: [
      S('from', 'Convert from', SCORE_SCALES),
      N('value', 'Value', 64, { help: 'The score on the scale chosen above' }),
      N('mean', 'Mean of the raw scores', 50, { help: 'Used only when converting a raw score' }),
      N('sd', 'SD of the raw scores', 10, { gt: 0, help: 'Used only when converting a raw score' }),
      N('ma', 'Mental age', null, { optional: true, min: 0, unit: 'months', help: 'Optional: with the chronological age it gives a ratio IQ' }),
      N('ca', 'Chronological age', null, { optional: true, gt: 0, unit: 'months' }),
    ],
    compute: standardScores,
    formula: 'z = (X − mean) ÷ SD for a raw score; percentile rank = 100 × Φ(z), the normal area below z\nT = 50 + 10z · IQ = 100 + 15z (or 100 + 16z) · NCE = 50 + 21.06z · CEEB = 500 + 100z\nStanine = round(5 + 2z), kept from 1 to 9 · sten = round(5.5 + 2z), kept from 1 to 10\nRatio IQ = mental age ÷ chronological age × 100',
    note: 'Assumes scores are normally distributed. A stanine or sten is a whole-number band, so it is read as the middle of its band; IQ descriptors vary by test publisher.',
  },
  {
    id: 'item-analysis-reliability', name: 'Test item analysis and reliability (KR-20, alpha)', type: 'calc', group: 'Testing and assessment',
    desc: 'Item difficulty, discrimination and point-biserial, KR-20 or Cronbach alpha, SEM and alpha-if-deleted from a score matrix.',
    keywords: ['item analysis', 'difficulty index', 'discrimination index', 'point biserial', 'KR-20', 'Cronbach alpha calculator', 'test reliability', 'split half reliability', 'Spearman Brown', 'standard error of measurement', 'B.Ed measurement and evaluation', 'questionnaire reliability'],
    inputs: [
      S('type', 'Item type', [['rw', 'Right-wrong test (1 or 0)'], ['rating', 'Rating-scale items']]),
      TA('data', 'Scores, one respondent per line', ITEM_DATA, { rows: 10, help: `Items separated by commas or spaces. Up to ${MAX_RESPONDENTS} respondents and ${MAX_ITEMS} items.` }),
      N('groupPct', 'Upper and lower group size', 27, { unit: '% each', min: 10, max: 50, help: 'The top and bottom share of respondents by total score (Kelley used 27%)' }),
    ],
    compute: itemAnalysis,
    formula: 'p = right answers ÷ respondents · q = 1 − p · D = p(upper group) − p(lower group)\nr_pb = correlation of the item with the total of the other items\nKR-20 = k/(k − 1) × (1 − Σpq ÷ variance of total scores); Cronbach α uses the item variances instead of pq\nSplit-half: odd items against even items, then Spearman–Brown 2r ÷ (1 + r)\nSEM = SD of totals × √(1 − reliability)',
    note: 'Samples under about 30 give unstable indices, and alpha assumes the items measure one trait. Respondents tied at the edge of the upper or lower group share its last places equally.',
  },
  {
    id: 'class-result-analysis', name: 'Class result analysis (pass %, grades, rank list)', type: 'calc', group: 'Testing and assessment',
    desc: 'Paste class marks to get pass percentage, mean, SD, grade and division counts, toppers and a rank list.',
    keywords: ['class result analysis', 'result analysis', 'pass percentage', 'school result analysis', 'grade distribution', 'topper list', 'rank list', 'marks analysis', 'division wise result', 'CBSE grades A1 A2', 'teacher tool', 'term result'],
    inputs: [
      TA('data', 'Marks, one student per line', CLASS_DATA, { rows: 8, maxLength: 20000, help: `"name, marks" or just the marks; write AB for an absent student. Up to ${MAX_STUDENTS} students.` }),
      N('max', 'Maximum marks', 100, { gt: 0, max: 100000 }),
      N('pass', 'Pass mark', 33, { unit: '% of maximum', min: 0, max: 100 }),
      T('bands', 'Grade lower limits', '91, 81, 71, 61, 51, 41, 33, 21', { help: 'Percentages, highest first, one for every grade except the lowest' }),
      T('grades', 'Grade names', 'A1, A2, B1, B2, C1, C2, D, E1, E2', { help: 'Highest first, separated by commas' }),
      N('div1', 'First division from', 60, { unit: '%', min: 0, max: 100 }),
      N('div2', 'Second division from', 50, { unit: '%', min: 0, max: 100 }),
      N('distinction', 'Distinction from', 75, { unit: '%', min: 0, max: 100 }),
      I('top', 'Toppers to list', 3, { min: 1, max: 50, help: 'Students sharing a rank within this limit are all listed' }),
    ],
    compute: classResult,
    formula: 'A student passes with marks ≥ pass % × maximum. The grade is the first band whose lower limit the percentage reaches.\nThird division: from the pass mark; second: from the second-division %; first: from the first-division %.\nSD uses n − 1. Equal marks share a rank and the next rank is skipped (1, 2, 2, 4).',
    note: 'The grade bands, pass mark and division limits are editable defaults (CBSE-style grades), not any board\'s official scheme: use your own rules.',
  },
  {
    id: 'economics-formula-sheet', name: 'Economics formula sheet', type: 'table', group: 'Formula references',
    desc: 'Micro, macro, money, trade and index-number formulas for Class 11–12 and UG economics, with symbols explained.',
    keywords: ['economics formulas', 'microeconomics formulas', 'macroeconomics formulas', 'class 12 economics formula sheet', 'elasticity formula', 'national income formulas', 'multiplier formula', 'money multiplier formula', 'ncert economics', 'ba economics', 'arthashastra formulas', 'index number formulas'],
    head: ['Topic', 'Formula', 'Notes'], rows: ECONOMICS,
    note: 'Standard textbook results (NCERT Economics, Class 11–12, and first-year degree texts). Definitions of some aggregates differ a little between boards and books, so follow your own syllabus. No rates or figures are included.',
  },
  {
    id: 'school-maths-formula-sheet', name: 'Class 6-10 maths formula sheet', type: 'table', group: 'Formula references',
    desc: 'Chapter-wise NCERT and ICSE formulas for Classes 6-10: number system, algebra, mensuration, geometry, trigonometry and statistics.',
    keywords: ['class 10 maths formulas', 'class 9 maths formulas', 'class 8 maths formulas', 'class 7 maths formulas', 'class 6 maths formulas', 'ncert formula list', 'icse maths formulas', 'maths formula sheet for board exam', 'ganit ke sutra', 'mensuration formulas', 'trigonometry formulas class 10'],
    head: ['Class', 'Chapter', 'Formula or rule', 'Notes'], rows: SCHOOL_MATHS,
    note: 'Standard results from the NCERT Class 6-10 textbooks and the CISCE (ICSE) Class 10 syllabus. Chapters move between classes in other editions and state boards, so filter by chapter name as well as class.',
  },
  {
    id: 'inequality-chain-checker', name: 'Inequality chain checker', type: 'calc', group: 'Aptitude and reasoning',
    desc: 'Check coded-inequality conclusions like P > Q ≥ R = S against statements and see what follows.',
    keywords: ['inequality reasoning', 'coded inequality', 'P > Q ≥ R', 'conclusions follow', 'either I or II follows', 'banking reasoning', 'IBPS PO prelims', 'SBI PO', 'SSC reasoning inequality', 'inequalities in reasoning', 'asamanta', 'assamanata'],
    inputs: [
      TA('statements', 'Statements, one chain per line', 'P > Q ≥ R = S\nT < Q', {
        rows: 4, maxLength: 2000, help: `Use > < ≥ ≤ = (or >= and <=). A chain links neighbours: P > Q ≥ R = S means P > Q, Q ≥ R and R = S. Up to ${MAX_SYMBOLS} different symbols.`,
      }),
      TA('conclusions', 'Conclusions, one relation per line', 'P > S\nT < R\nS ≤ P', {
        rows: 4, maxLength: 500, help: `One relation per line; ≠ is also accepted here. Up to ${MAX_CONCLUSIONS} conclusions.`,
      }),
    ],
    compute: inequalityCheck,
    formula: 'A chain links neighbours: P > Q ≥ R = S means P > Q, Q ≥ R and R = S. Follow links in one direction: if every link is ≥ or = the result is ≥, and if any link is > the result is >.\nIf A ≥ B and B ≥ A both follow, then A = B. Two symbols with no chain between them are unrelated.\nTrue: the conclusion holds in every ordering that fits the statements. False: it holds in none. Possible: it holds in some, so it does not follow.\n"Either … or …" is when neither of two conclusions about the same pair follows alone but together they cover every case the statements leave open.',
    note: 'Statements are taken to be true together; statements that contradict each other are reported. Exams that code the signs with symbols (@, ©, $, %, #) need those replaced by > < ≥ ≤ = first.',
  },
  {
    id: 'blood-relation-reference', name: 'Blood relation reference', type: 'table', group: 'Aptitude and reasoning',
    desc: 'Family relation terms in English and Hindi for blood-relation reasoning questions.',
    keywords: ['blood relation', 'family relations', 'relation chart', 'kinship terms', 'mama chacha mausi', 'maternal paternal', 'in-laws', 'rishte', 'reasoning', 'blood relation reasoning', 'hindi relation names', 'rishton ke naam'],
    head: ['Relation described', 'Standard term', 'Hindi term', 'Notes'], rows: BLOOD_RELATIONS,
    note: 'Kinship terms vary by language and region, and exam puzzles use the English terms. Puzzles read "father’s wife" as the mother and assume brothers and sisters share both parents unless told otherwise.',
  },
  {
    id: 'speed-maths-drill', name: 'Speed maths drill', type: 'custom', group: 'Skill practice',
    desc: 'Timed drill of squares, cubes, roots, fraction-percent pairs and long tables with score and pace.',
    keywords: ['speed maths', 'squares drill', 'cubes drill', 'tables practice', 'fraction percent practice', 'vedic maths', 'mental maths', 'ganit abhyas', 'square root practice', 'cube root practice', 'tables 11 to 30', 'bank exam calculation practice'],
    render: speedDrill,
    note: 'Type a number (37.5), a fraction (3/8) or a mixed number (33 1/3), then press Enter. For a recurring percentage such as 1/7 any answer within 0.1 of 14.29 is accepted. The questions in a round do not repeat until the whole topic has been asked.',
  },
];
