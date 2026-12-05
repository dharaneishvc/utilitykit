import { round } from '../core/kit.js';
import { I, N, TA } from '../lib/inputs.js';
import { THEORY_HEAD, THEORY_ROWS } from '../lib/education-more-b-psychology.js';
import { BLOOM_HEAD, BLOOM_ROWS } from '../lib/education-more-b-bloom.js';
import { MAX_UNITS, MAX_OBJECTIVES, parseWeights, parseTypes, buildBlueprint } from '../lib/education-more-b-blueprint.js';
import { MAX_SUBJECTS, parseSubjects, analyseMock } from '../lib/education-more-b-mock.js';

const dash = (v, dp) => (v == null ? '—' : round(v, dp));
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// ---------- Testing and assessment: question paper blueprint ----------

const UNITS = ['Number systems, 20', 'Algebra, 25', 'Geometry, 25', 'Mensuration, 15', 'Statistics, 15'].join('\n');
const OBJECTIVES = ['Knowledge, 30', 'Understanding, 40', 'Application, 30'].join('\n');
const TYPES = ['MCQ, 1, 20', 'Very short, 2, 5', 'Short, 3, 6', 'Long, 5, 4', 'Case study, 4, 3'].join('\n');

const marksList = (items, marks) => items.map((x, i) => `${x.name} ${marks[i]}`).join(' · ');

const weightCheck = (label, sum) => Math.abs(sum - 100) > 1e-6 && {
  label: `${label} weightage check`,
  value: `The weightages add up to ${round(sum, 4)}%, not 100%, so they were scaled to 100%`,
};

function questionPaperBlueprint({ total, units, objectives, types }) {
  const U = parseWeights(units, { label: 'Units', max: MAX_UNITS, hint: 'Algebra, 25' });
  const O = parseWeights(objectives, { label: 'Objectives', max: MAX_OBJECTIVES, hint: 'Knowledge, 30' });
  const Q = parseTypes(types);
  const b = buildBlueprint({ total, units: U, objectives: O, types: Q });
  const gap = round(b.typeTotal - total, 6);
  return {
    rows: [
      { label: 'Total marks', value: total, unit: 'marks', hint: `${plural(U.length, 'unit')} × ${plural(O.length, 'objective')}; every row and column of the table adds up` },
      { label: 'Marks per unit', value: marksList(U, b.unitMarks), hint: 'Total × weightage, rounded so the parts add up to the total' },
      { label: 'Marks per objective', value: marksList(O, b.objectiveMarks) },
      { label: 'Question types add up to', value: b.typeTotal, unit: 'marks', hint: gap === 0 ? 'Matches the paper total ✓' : `Does not match the ${total}-mark paper` },
      { label: 'Number of questions', value: b.questions, fmt: 'int' },
      { label: 'Marks by question type', value: marksList(Q, b.typeMarks) },
      weightCheck('Unit', b.unitSum),
      weightCheck('Objective', b.objectiveSum),
      gap !== 0 && { label: 'Question type check', value: `The questions carry ${b.typeTotal} marks against a ${total}-mark paper: ${Math.abs(gap)} marks ${gap > 0 ? 'too many' : 'short'}` },
    ],
    table: {
      caption: 'Marks by unit and objective',
      head: ['Unit', ...O.map((o) => o.name), 'Total'],
      rows: [...U.map((u, i) => [u.name, ...b.cells[i], b.unitMarks[i]]), ['Total', ...b.objectiveMarks, total]],
    },
  };
}

// ---------- Exam scoring: mock test analyser ----------

const SUBJECTS = ['Physics, 14, 4, 7, 55', 'Chemistry, 16, 3, 6, 50', 'Mathematics, 11, 6, 8, 65'].join('\n');

const subjectLine = (name, x) => [
  name, `${x.attempted} of ${x.questions}`, dash(x.accuracy, 1), round(x.net, 2), round(x.max, 2), round(x.pct, 1), round(x.penalty, 2), round(x.lost, 2), dash(x.seconds, 0),
];

function mockAnalysis({ plus, minus, rows }) {
  const a = analyseMock(parseSubjects(rows, minus), plus);
  return {
    rows: [
      { label: 'Total marks', value: round(a.net, 2), unit: `out of ${round(a.max, 2)}` },
      { label: 'Percentage', value: round(a.pct, 2), fmt: 'pct' },
      { label: 'Overall accuracy', value: dash(a.accuracy, 2), fmt: 'pct', hint: 'Right answers as a share of the questions attempted' },
      { label: 'Attempt rate', value: round(a.attemptRate, 2), fmt: 'pct', hint: `${a.attempted} of ${a.questions} questions attempted` },
      { label: 'Marks lost to negative marking', value: round(a.penalty, 2), hint: 'Marks taken off for wrong answers' },
      { label: 'Score if every wrong answer had been left blank', value: round(a.blank, 2) },
      { label: 'Score if the wrong answers had been right', value: round(a.allRight, 2), hint: 'The best case from the same attempts' },
      { label: 'Most marks lost to wrong answers', value: a.worst ? `${a.worst.name}: ${round(a.worst.lost, 2)} marks` : 'No wrong answers', hint: 'Against getting those answers right' },
      { label: 'Break-even accuracy', value: round((minus / (plus + minus)) * 100, 2), fmt: 'pct', hint: 'Attempting pays on average only when the chance of being right is above this (at the negative marks typed above)' },
      a.seconds != null && { label: 'Time per attempted question', value: round(a.seconds, 0), unit: 'seconds', hint: 'For the subjects with minutes given' },
    ],
    table: {
      caption: 'Subject-wise analysis',
      head: ['Subject', 'Attempted', 'Accuracy (%)', 'Net marks', 'Out of', '% of maximum', 'Negative marks', 'Lost to wrongs', 'Seconds per attempt'],
      rows: [...a.per.map((s) => subjectLine(s.name, s)), subjectLine('Total', a)],
    },
  };
}

export default [
  {
    id: 'educational-psychology-theories', name: 'Educational psychology theories', type: 'table', group: 'Teaching and learning',
    desc: 'Piaget, Erikson, Kohlberg, Vygotsky, Bruner, Bloom, Maslow and Gardner with stages and key ideas.',
    keywords: ['educational psychology', 'Piaget stages', 'Kohlberg moral development', 'Erikson stages', 'Vygotsky ZPD', 'Bloom taxonomy', 'learning theories', 'CTET child development and pedagogy', 'UGC NET education', 'Maslow hierarchy of needs', 'multiple intelligences', 'shiksha manovigyan'],
    head: THEORY_HEAD,
    rows: THEORY_ROWS,
    note: 'Simplified summaries from standard textbooks. Stage ages are indicative and books differ (Erikson’s first stage, for example, is given as birth to 1 year or to 18 months); use the figures your syllabus uses.',
  },
  {
    id: 'blooms-taxonomy-verbs-table', name: 'Bloom’s taxonomy action verbs and objectives', type: 'table', group: 'Teaching and learning',
    desc: 'Bloom’s revised taxonomy levels with action verbs, sample objectives and question stems, plus affective and psychomotor domains.',
    keywords: ['Bloom’s taxonomy', 'blooms taxonomy verbs', 'action verbs for objectives', 'learning objectives verbs', 'revised Bloom taxonomy', 'cognitive domain', 'affective domain', 'psychomotor domain', 'instructional objectives', 'lesson plan objectives', 'question stems', 'B.Ed'],
    head: BLOOM_HEAD,
    rows: BLOOM_ROWS,
    note: 'Cognitive levels follow the 2001 revision, with the 1956 names in brackets. Verbs fit more than one level in practice, so judge by the task you set. The example objectives are samples to adapt.',
  },
  {
    id: 'question-paper-blueprint', name: 'Question paper blueprint (unit × objective marks)', type: 'calc', group: 'Testing and assessment',
    desc: 'Spread total marks over units and objectives so every row and column total matches, and check the question-type split.',
    keywords: ['blueprint of question paper', 'blue print question paper', 'design of question paper', 'weightage table', 'blueprint marks distribution', 'marks allocation by unit', 'B.Ed blueprint', 'question paper design', 'objective wise weightage', 'unit wise weightage', 'table of specifications', 'sample paper design'],
    inputs: [
      I('total', 'Total marks', 80, { min: 1, max: 1000 }),
      TA('units', 'Units and weightage', UNITS, { rows: 6, maxLength: 1500, help: `One unit per line: "unit, weightage %". Up to ${MAX_UNITS} units.` }),
      TA('objectives', 'Objectives and weightage', OBJECTIVES, { rows: 4, maxLength: 800, help: `One objective per line: "objective, weightage %". Up to ${MAX_OBJECTIVES} objectives.` }),
      TA('types', 'Question types', TYPES, { rows: 6, maxLength: 1200, help: 'One type per line: "type, marks each, number of questions"' }),
    ],
    compute: questionPaperBlueprint,
    formula: 'Marks per unit = total × unit weightage ÷ sum of the weightages, rounded by the largest-remainder method so the parts add up to the total; objectives work the same way\nCell = unit marks × objective marks ÷ total, rounded to a whole mark so every row and column total is kept and no cell is a whole mark away from its exact share',
    note: 'Weightages are typed defaults, not any board’s official scheme. If they do not add up to 100 they are scaled. Check the final blueprint against your board’s paper design.',
  },
  {
    id: 'mock-test-subject-analyser', name: 'Mock test score analyser (subject-wise)', type: 'calc', group: 'Exam scoring',
    desc: 'Marks, accuracy and attempt rate per subject for a JEE, NEET or board mock, with marks lost to negatives and the best case.',
    keywords: ['mock test analysis', 'JEE mock analysis', 'NEET mock test score', 'subject wise score', 'accuracy percentage', 'attempt rate', 'negative marking analysis', 'test series analysis', 'marks lost in mock', 'JEE main score calculator'],
    inputs: [
      N('plus', 'Marks per correct answer', 4, { gt: 0, max: 100 }),
      N('minus', 'Marks lost per wrong answer', 1, { min: 0, max: 100, help: 'Used for every subject unless its line gives its own negative marks' }),
      TA('rows', 'Subjects, one per line', SUBJECTS, { rows: 5, maxLength: 1500, help: `subject, correct, wrong, unattempted, minutes, negative marks. The last two are optional (0 negative marks for a numerical-answer section). Up to ${MAX_SUBJECTS} subjects.` }),
    ],
    compute: mockAnalysis,
    formula: 'Net marks = correct × marks per correct − wrong × negative marks\nSubject maximum = (correct + wrong + unattempted) × marks per correct\nAccuracy = correct ÷ attempted · attempt rate = attempted ÷ all questions\nLost to wrongs = wrong × (marks per correct + negative marks), the gap against getting them right\nBreak-even accuracy = negative ÷ (marks per correct + negative)',
    note: 'A score analyser, not a rank predictor: use the rank ↔ percentile and normalised score calculators to turn scores into ranks. Marking schemes change by exam and year, so both marks are typed.',
  },
];
