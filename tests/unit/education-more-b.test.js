import { test } from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/education-more-b.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { THEORY_HEAD, THEORY_ROWS } from '../../site/src/lib/education-more-b-psychology.js';
import { BLOOM_HEAD, BLOOM_ROWS } from '../../site/src/lib/education-more-b-bloom.js';
import { apportion, roundMatrix, parseWeights, parseTypes, buildBlueprint } from '../../site/src/lib/education-more-b-blueprint.js';
import { parseSubjects, analyseMock } from '../../site/src/lib/education-more-b-mock.js';

const tool = (id) => tools.find((t) => t.id === id) ?? assert.fail(`missing tool ${id}`);
const out = (id, raw = {}) => {
  const r = run(tool(id), raw);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const row = (o, label) => o.rows.find((r) => r.label === label) ?? assert.fail(`no row "${label}" in ${o.rows.map((r) => r.label).join(' | ')}`);
const err = (id, raw, pattern) => {
  const r = run(tool(id), raw);
  assert.equal(r.ok, false, `${id} should be rejected: ${JSON.stringify(raw)}`);
  assert.match(r.error, pattern);
};
const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b} (tolerance ${tol})`);
const sum = (xs) => xs.reduce((a, b) => a + b, 0);

// ---------- the pack ----------

test('education-more-b: the four tools, in their topics, with crisp descriptions', () => {
  assert.deepEqual(tools.map((t) => t.id), ['educational-psychology-theories', 'blooms-taxonomy-verbs-table', 'question-paper-blueprint', 'mock-test-subject-analyser']);
  const groups = { 'educational-psychology-theories': 'Teaching and learning', 'blooms-taxonomy-verbs-table': 'Teaching and learning', 'question-paper-blueprint': 'Testing and assessment', 'mock-test-subject-analyser': 'Exam scoring' };
  for (const t of tools) {
    assert.equal(t.group, groups[t.id], t.id);
    assert.ok(CATEGORY_BY_ID.education.topics.includes(t.group), `${t.id}: topic "${t.group}" is not an education topic`);
    assert.ok(t.desc.length <= 140, `${t.id}: description is ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${t.id}: ${t.keywords.length} keywords`);
  }
});

// ---------- educational-psychology-theories ----------

const theory = (who) => THEORY_ROWS.filter((r) => r[0] === who);

test('educational psychology table: four columns, no blank cell, no duplicate row', () => {
  const t = tool('educational-psychology-theories');
  assert.deepEqual(t.head, ['Theorist', 'Theory', 'Stages or key ideas', 'Age or level']);
  assert.equal(t.head, THEORY_HEAD);
  assert.equal(t.rows, THEORY_ROWS);
  assert.ok(THEORY_ROWS.length >= 65 && THEORY_ROWS.length <= 80, `${THEORY_ROWS.length} rows`);
  for (const r of THEORY_ROWS) {
    assert.equal(r.length, 4);
    for (const cell of r) assert.ok(typeof cell === 'string' && cell.trim() === cell && cell.length > 2, JSON.stringify(r));
  }
  assert.equal(new Set(THEORY_ROWS.map((r) => r[2])).size, THEORY_ROWS.length, 'duplicate idea');
  assert.deepEqual([...new Set(THEORY_ROWS.map((r) => r[0]))], ['Jean Piaget', 'Erik Erikson', 'Lawrence Kohlberg', 'Lev Vygotsky', 'Jerome Bruner', 'Benjamin Bloom', 'Abraham Maslow', 'Howard Gardner']);
});

test('educational psychology table: Piaget’s four stages come in order with their ages', () => {
  const stages = theory('Jean Piaget').filter((r) => / stage: /.test(r[2]));
  assert.deepEqual(stages.map((r) => r[2].split(' stage: ')[0]), ['Sensorimotor', 'Preoperational', 'Concrete operational', 'Formal operational']);
  assert.deepEqual(stages.map((r) => r[3]), ['Birth to about 2 years', 'About 2 to 7 years', 'About 7 to 11 years', 'About 11 years and above']);
  const sub = theory('Jean Piaget').find((r) => r[2].startsWith('Sensorimotor sub-stages'));
  assert.equal(sub[2].split(';').length, 6);
  assert.match(sub[3], /0–1, 1–4, 4–8, 8–12, 12–18 and 18–24 months/);
  for (const word of ['Schema', 'Assimilation', 'Accommodation', 'Equilibration', 'Object permanence', 'Conservation']) assert.ok(theory('Jean Piaget').some((r) => r[2].startsWith(word)), word);
});

test('educational psychology table: Erikson’s eight crises with their virtues, in order', () => {
  const stages = theory('Erik Erikson').filter((r) => / vs /.test(r[2].split(':')[0]));
  assert.deepEqual(stages.map((r) => r[2].split(':')[0]), ['Trust vs mistrust', 'Autonomy vs shame and doubt', 'Initiative vs guilt', 'Industry vs inferiority', 'Identity vs role confusion', 'Intimacy vs isolation', 'Generativity vs stagnation', 'Integrity vs despair']);
  assert.deepEqual(stages.map((r) => r[2].split('virtue: ')[1]), ['hope', 'will', 'purpose', 'competence', 'fidelity', 'love', 'care', 'wisdom']);
  assert.match(stages[0][3], /^Infancy, birth to about 1 year/);
  assert.match(stages[4][3], /^Adolescence/);
  assert.match(stages[7][3], /65 years and above/);
});

test('educational psychology table: Kohlberg’s three levels and six stages, in order', () => {
  const stages = theory('Lawrence Kohlberg').filter((r) => /^Stage \d/.test(r[2]));
  assert.deepEqual(stages.map((r) => r[2].slice(0, 7)), ['Stage 1', 'Stage 2', 'Stage 3', 'Stage 4', 'Stage 5', 'Stage 6']);
  assert.deepEqual(stages.map((r) => r[3].split(' level')[0]), ['Pre-conventional', 'Pre-conventional', 'Conventional', 'Conventional', 'Post-conventional', 'Post-conventional']);
  assert.match(stages[0][2], /obedience and punishment/);
  assert.match(stages[3][2], /law and order/);
  assert.match(stages[5][2], /universal ethical principles/);
});

test('educational psychology table: Maslow’s five levels, Gardner’s intelligences, Bruner’s modes, Vygotsky’s ZPD', () => {
  const levels = theory('Abraham Maslow').filter((r) => /^Level \d/.test(r[3]));
  assert.deepEqual(levels.map((r) => r[2].split(' needs')[0].split(':')[0]), ['Physiological', 'Safety', 'Love and belonging', 'Esteem', 'Self-actualisation']);
  assert.deepEqual(levels.map((r) => r[3].slice(0, 7)), ['Level 1', 'Level 2', 'Level 3', 'Level 4', 'Level 5']);
  const kinds = theory('Howard Gardner').map((r) => r[2].split(' intelligence')[0]);
  for (const k of ['Linguistic', 'Logical-mathematical', 'Spatial', 'Musical', 'Bodily-kinaesthetic', 'Interpersonal', 'Intrapersonal', 'Naturalistic']) assert.ok(kinds.includes(k), k);
  assert.ok(kinds.some((k) => k.startsWith('Existential')) && theory('Howard Gardner').find((r) => r[2].startsWith('Existential'))[2].includes('candidate'));
  assert.deepEqual(theory('Jerome Bruner').slice(0, 3).map((r) => r[2].split(' mode')[0]), ['Enactive', 'Iconic', 'Symbolic']);
  assert.ok(theory('Lev Vygotsky')[0][2].startsWith('Zone of proximal development (ZPD)'));
  assert.ok(theory('Benjamin Bloom').some((r) => r[2].includes('2001') && r[2].includes('create')));
});

// ---------- blooms-taxonomy-verbs-table ----------

test('Bloom table: six columns, 22 rows in four domains, no blank cell', () => {
  const t = tool('blooms-taxonomy-verbs-table');
  assert.deepEqual(t.head, ['Domain', 'Level', 'Meaning', 'Action verbs', 'Example objective', 'Question stem or assessment']);
  assert.equal(t.head, BLOOM_HEAD);
  assert.equal(t.rows, BLOOM_ROWS);
  assert.equal(BLOOM_ROWS.length, 22);
  for (const r of BLOOM_ROWS) {
    assert.equal(r.length, 6);
    for (const cell of r) assert.ok(typeof cell === 'string' && cell.trim() === cell && cell.length > 3, JSON.stringify(r));
  }
  const count = (d) => BLOOM_ROWS.filter((r) => r[0] === d).length;
  assert.deepEqual(['Cognitive', 'Knowledge dimension', 'Affective', 'Psychomotor'].map(count), [6, 4, 5, 7]);
  assert.deepEqual([...new Set(BLOOM_ROWS.map((r) => r[0]))], ['Cognitive', 'Knowledge dimension', 'Affective', 'Psychomotor']);
});

test('Bloom table: levels are in the textbook order with the 1956 names', () => {
  const levels = (d) => BLOOM_ROWS.filter((r) => r[0] === d).map((r) => r[1]);
  assert.deepEqual(levels('Cognitive'), ['1. Remember (1956: Knowledge)', '2. Understand (1956: Comprehension)', '3. Apply (1956: Application)', '4. Analyse (1956: Analysis)', '5. Evaluate (1956: Evaluation)', '6. Create (1956: Synthesis)']);
  assert.deepEqual(levels('Knowledge dimension'), ['A. Factual knowledge', 'B. Conceptual knowledge', 'C. Procedural knowledge', 'D. Metacognitive knowledge']);
  assert.deepEqual(levels('Affective'), ['1. Receiving', '2. Responding', '3. Valuing', '4. Organising', '5. Characterising']);
  assert.deepEqual(levels('Psychomotor'), ['1. Perception', '2. Set', '3. Guided response', '4. Mechanism', '5. Complex overt response', '6. Adaptation', '7. Origination']);
});

test('Bloom table: every row has at least six distinct action verbs, and key verbs sit at the right level', () => {
  for (const r of BLOOM_ROWS) {
    const verbs = r[3].split(', ');
    assert.ok(verbs.length >= 6, `${r[1]}: ${verbs.length} verbs`);
    assert.equal(new Set(verbs).size, verbs.length, `${r[1]}: repeated verb`);
    for (const v of verbs) assert.match(v, /^[a-z]+(?:[ -][a-z]+)*$/, `${r[1]}: "${v}"`);
  }
  const verbsOf = (level) => BLOOM_ROWS.find((r) => r[1].startsWith(level))[3].split(', ');
  assert.ok(verbsOf('1. Remember').includes('define'));
  assert.ok(verbsOf('2. Understand').includes('explain'));
  assert.ok(verbsOf('3. Apply').includes('solve'));
  assert.ok(verbsOf('4. Analyse').includes('differentiate'));
  assert.ok(verbsOf('5. Evaluate').includes('justify'));
  assert.ok(verbsOf('6. Create').includes('design'));
  assert.ok(verbsOf('7. Origination').includes('choreograph'));
});

// ---------- question-paper-blueprint ----------

const BP = 'question-paper-blueprint';
const cellsOf = (o) => o.table.rows.slice(0, -1).map((r) => r.slice(1, -1));
const lineLabels = (o) => o.rows.map((r) => r.label);

test('blueprint: the default 80-mark paper gives 16/20/20/12/12 by unit and 24/32/24 by objective', () => {
  const o = out(BP);
  assert.equal(row(o, 'Total marks').value, 80);
  assert.equal(row(o, 'Marks per unit').value, 'Number systems 16 · Algebra 20 · Geometry 20 · Mensuration 12 · Statistics 12');
  assert.equal(row(o, 'Marks per objective').value, 'Knowledge 24 · Understanding 32 · Application 24');
  assert.equal(row(o, 'Question types add up to').value, 80);
  assert.equal(row(o, 'Question types add up to').hint, 'Matches the paper total ✓');
  assert.equal(row(o, 'Number of questions').value, 38);
  assert.equal(row(o, 'Marks by question type').value, 'MCQ 20 · Very short 10 · Short 18 · Long 20 · Case study 12');
  assert.deepEqual(lineLabels(o), ['Total marks', 'Marks per unit', 'Marks per objective', 'Question types add up to', 'Number of questions', 'Marks by question type']);
  assert.deepEqual(o.table.head, ['Unit', 'Knowledge', 'Understanding', 'Application', 'Total']);
  assert.deepEqual(o.table.rows.map((r) => r[0]), ['Number systems', 'Algebra', 'Geometry', 'Mensuration', 'Statistics', 'Total']);
  assert.deepEqual(o.table.rows.at(-1), ['Total', 24, 32, 24, 80]);
  assert.deepEqual(o.table.rows.map((r) => r.at(-1)), [16, 20, 20, 12, 12, 80]);
});

test('blueprint: the default matrix keeps every total and stays within one mark of the fair share', () => {
  const cells = cellsOf(out(BP));
  assert.deepEqual(cells, [[5, 6, 5], [6, 8, 6], [6, 8, 6], [4, 5, 3], [3, 5, 4]]);
  const rows = [16, 20, 20, 12, 12];
  const cols = [24, 32, 24];
  cells.forEach((r, i) => assert.equal(sum(r), rows[i]));
  cols.forEach((c, j) => assert.equal(sum(cells.map((r) => r[j])), c));
  cells.forEach((r, i) => r.forEach((x, j) => assert.ok(Math.abs(x - (rows[i] * cols[j]) / 80) < 1)));
});

test('blueprint: plain row-by-row rounding misses the objective totals (25, 32, 23), controlled rounding does not', () => {
  const rows = [16, 20, 20, 12, 12];
  const plain = rows.map((r) => apportion(r, [30, 40, 30]));
  assert.deepEqual([0, 1, 2].map((j) => sum(plain.map((r) => r[j]))), [25, 32, 23]);
  const fixed = roundMatrix(rows, [24, 32, 24]);
  assert.deepEqual([0, 1, 2].map((j) => sum(fixed.map((r) => r[j]))), [24, 32, 24]);
});

test('apportion: largest remainder, ties to the earlier item, scaling does not matter', () => {
  assert.deepEqual(apportion(80, [20, 25, 25, 15, 15]), [16, 20, 20, 12, 12]);
  assert.deepEqual(apportion(80, [40, 50, 50, 30, 30]), [16, 20, 20, 12, 12]);
  assert.deepEqual(apportion(10, [1, 1, 1]), [4, 3, 3]);
  assert.deepEqual(apportion(100, [33.3, 33.3, 33.4]), [33, 33, 34]);
  assert.deepEqual(apportion(7, [0, 5, 0]), [0, 7, 0]);
  assert.deepEqual(apportion(1, [1, 1, 1, 1]), [1, 0, 0, 0]);
  assert.deepEqual(apportion(50, [12.5, 12.5, 25, 50]), [6, 6, 13, 25]);
  assert.deepEqual(apportion(80, [43, 19, 38]), [35, 15, 30]);
  assert.deepEqual(apportion(10, [0.1, 0.2, 0.7]), [1, 2, 7]);
  assert.deepEqual(apportion(3, [0.1, 0.2, 0.7]), [0, 1, 2]);
  assert.deepEqual(apportion(1000, [1e6, 1e6, 1e6]), [334, 333, 333]);
});

function lcg(seed) {
  let s = seed;
  return () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
}

test('roundMatrix: 3000 random papers keep every row and column total, each cell the floor or ceiling of its share', () => {
  const rnd = lcg(2024);
  const weights = (n) => {
    const w = Array.from({ length: n }, () => (rnd() < 0.15 ? 0 : Math.round(rnd() * 100)));
    if (w.every((x) => x === 0)) w[0] = 1;
    return w;
  };
  for (let k = 0; k < 3000; k++) {
    const total = 1 + Math.floor(rnd() * 300);
    const rows = apportion(total, weights(1 + Math.floor(rnd() * 15)));
    const cols = apportion(total, weights(1 + Math.floor(rnd() * 8)));
    const x = roundMatrix(rows, cols);
    rows.forEach((r, i) => assert.equal(sum(x[i]), r, `row ${i} of ${JSON.stringify({ rows, cols })}`));
    cols.forEach((c, j) => assert.equal(sum(x.map((r) => r[j])), c, `column ${j} of ${JSON.stringify({ rows, cols })}`));
    x.forEach((r, i) => r.forEach((v, j) => {
      const exact = (rows[i] * cols[j]) / total;
      assert.ok(v === Math.floor(exact) || v === Math.ceil(exact), `cell ${i},${j} = ${v}, exact ${exact}`);
    }));
  }
});

test('roundMatrix: a single row or column and exact shares', () => {
  assert.deepEqual(roundMatrix([7], [2, 5]), [[2, 5]]);
  assert.deepEqual(roundMatrix([2, 5], [7]), [[2], [5]]);
  assert.deepEqual(roundMatrix([4, 6], [5, 5]), [[2, 2], [3, 3]]);
  assert.deepEqual(roundMatrix([5], [5]), [[5]]);
});

test('blueprint: weightages that do not add up to 100 are scaled and flagged', () => {
  const same = { units: '1, 40\n2, 50\n3, 50\n4, 30\n5, 30' };
  const o = out(BP, same);
  assert.equal(row(o, 'Marks per unit').value, '1 16 · 2 20 · 3 20 · 4 12 · 5 12');
  assert.equal(row(o, 'Unit weightage check').value, 'The weightages add up to 200%, not 100%, so they were scaled to 100%');
  assert.ok(!lineLabels(o).includes('Objective weightage check'));
  const low = out(BP, { total: '50', objectives: 'Knowledge, 30\nUnderstanding, 40\nApplication, 20' });
  assert.equal(row(low, 'Objective weightage check').value, 'The weightages add up to 90%, not 100%, so they were scaled to 100%');
  assert.deepEqual(low.table.rows.at(-1).slice(1), [17, 22, 11, 50]);
  const total = (o2) => sum(o2.table.rows.slice(0, -1).map((r) => r.at(-1)));
  assert.equal(total(low), 50);
});

test('blueprint: a question-type split that misses the paper total is flagged', () => {
  const short = out(BP, { types: 'MCQ, 1, 20' });
  assert.equal(row(short, 'Question types add up to').value, 20);
  assert.equal(row(short, 'Question types add up to').hint, 'Does not match the 80-mark paper');
  assert.equal(row(short, 'Question type check').value, 'The questions carry 20 marks against a 80-mark paper: 60 marks short');
  const over = out(BP, { types: 'MCQ, 1, 20\nShort, 3, 25\nLong, 5, 1' });
  assert.equal(row(over, 'Question types add up to').value, 100);
  assert.match(row(over, 'Question type check').value, /20 marks too many/);
  const half = out(BP, { total: '5', types: 'MCQ, 0.5, 10' });
  assert.equal(row(half, 'Question types add up to').value, 5);
  assert.ok(!lineLabels(half).includes('Question type check'));
  assert.equal(row(out(BP, { types: 'Case, 2.5, 4\nMCQ, 0.1, 3' }), 'Question types add up to').value, 10.3);
});

test('blueprint: edge cases (one unit, zero weight, small totals, percent signs and tabs)', () => {
  const one = out(BP, { total: '5', units: 'Only unit, 100', objectives: 'Skill, 100' });
  assert.deepEqual(one.table.rows, [['Only unit', 5, 5], ['Total', 5, 5]]);
  const zero = out(BP, { units: 'Dropped, 0\nKept, 100' });
  assert.deepEqual(zero.table.rows[0].slice(1), [0, 0, 0, 0]);
  assert.equal(zero.table.rows[1].at(-1), 80);
  const small = out(BP, { total: '7' });
  assert.equal(row(small, 'Total marks').value, 7);
  assert.equal(sum(small.table.rows.slice(0, -1).map((r) => r.at(-1))), 7);
  const pct = out(BP, { units: 'Algebra, 60%\nGeometry\t40 %' });
  assert.equal(row(pct, 'Marks per unit').value, 'Algebra 48 · Geometry 32');
  const comma = out(BP, { units: 'Sets, relations and functions, 60\nAlgebra, 40' });
  assert.equal(comma.table.rows[0][0], 'Sets, relations and functions');
  const unit = parseWeights('A, 1\n# a comment\n\nB, 2', { label: 'Units', max: 15, hint: 'x' });
  assert.deepEqual(unit, [{ name: 'A', weight: 1 }, { name: 'B', weight: 2 }]);
  assert.equal(row(out(BP, { units: 'A, 1\nB, 1\nC, 1', total: '10' }), 'Marks per unit').value, 'A 4 · B 3 · C 3');
});

test('blueprint: bad input gets a clear message', () => {
  err(BP, { units: '' }, /Units and weightage is required/);
  err(BP, { units: 'abc' }, /Units, line 1: write "Algebra, 25"/);
  err(BP, { units: 'Algebra, 25\nGeometry' }, /Units, line 2/);
  err(BP, { units: 'Algebra, -5' }, /Units, line 1/);
  err(BP, { units: 'Algebra, 1e3' }, /Units, line 1/);
  err(BP, { units: 'Algebra, 0\nGeometry, 0' }, /Unit weightages must add up to more than 0/);
  err(BP, { objectives: 'Knowledge, 0' }, /Objective weightages must add up to more than 0/);
  err(BP, { objectives: 'Knowledge, x' }, /Objectives, line 1/);
  err(BP, { units: Array.from({ length: 16 }, (_, i) => `U${i}, 5`).join('\n') }, /Units: at most 15 lines/);
  err(BP, { objectives: Array.from({ length: 9 }, (_, i) => `O${i}, 5`).join('\n') }, /Objectives: at most 8 lines/);
  err(BP, { types: 'MCQ, 1' }, /Question types, line 1/);
  err(BP, { types: 'MCQ, 0, 5' }, /Question types, line 1/);
  err(BP, { types: 'MCQ, 1, 2.5' }, /Question types, line 1/);
  err(BP, { types: 'MCQ, 1, 0' }, /Question types, line 1/);
  err(BP, { types: ', 1, 5' }, /Question types, line 1/);
  err(BP, { types: Array.from({ length: 13 }, (_, i) => `T${i}, 1, 1`).join('\n') }, /Question types: at most 12 lines/);
  err(BP, { total: '0' }, /Total marks must be at least 1/);
  err(BP, { total: '2.5' }, /whole number/);
  err(BP, { total: '1001' }, /at most 1000/);
});

test('blueprint lib: parseTypes and buildBlueprint on a hand-checked paper', () => {
  const types = parseTypes('MCQ, 1, 20\nShort, 3, 6\nLong answer, essay, 5, 4');
  assert.deepEqual(types, [{ name: 'MCQ', marks: 1, count: 20 }, { name: 'Short', marks: 3, count: 6 }, { name: 'Long answer, essay', marks: 5, count: 4 }]);
  const b = buildBlueprint({
    total: 60,
    units: [{ name: 'A', weight: 50 }, { name: 'B', weight: 30 }, { name: 'C', weight: 20 }],
    objectives: [{ name: 'K', weight: 50 }, { name: 'U', weight: 50 }],
    types,
  });
  assert.deepEqual(b.unitMarks, [30, 18, 12]);
  assert.deepEqual(b.objectiveMarks, [30, 30]);
  assert.deepEqual(b.cells, [[15, 15], [9, 9], [6, 6]]);
  assert.equal(b.typeTotal, 58);
  assert.equal(b.questions, 30);
  assert.equal(b.unitSum, 100);
});

// ---------- mock-test-subject-analyser ----------

const MOCK = 'mock-test-subject-analyser';
const table = (o) => Object.fromEntries(o.table.rows.map((r) => [r[0], r]));

test('mock analyser: the default JEE-style mock gives 52, 61, 38 and 151 out of 300', () => {
  const o = out(MOCK);
  assert.equal(row(o, 'Total marks').value, 151);
  assert.equal(row(o, 'Total marks').unit, 'out of 300');
  assert.equal(row(o, 'Percentage').value, 50.33);
  assert.equal(row(o, 'Overall accuracy').value, 75.93);
  assert.equal(row(o, 'Attempt rate').value, 72);
  assert.equal(row(o, 'Attempt rate').hint, '54 of 75 questions attempted');
  assert.equal(row(o, 'Marks lost to negative marking').value, 13);
  assert.equal(row(o, 'Score if every wrong answer had been left blank').value, 164);
  assert.equal(row(o, 'Score if the wrong answers had been right').value, 216);
  assert.equal(row(o, 'Most marks lost to wrong answers').value, 'Mathematics: 30 marks');
  assert.equal(row(o, 'Break-even accuracy').value, 20);
  assert.equal(row(o, 'Time per attempted question').value, 189);
  assert.deepEqual(o.table.head, ['Subject', 'Attempted', 'Accuracy (%)', 'Net marks', 'Out of', '% of maximum', 'Negative marks', 'Lost to wrongs', 'Seconds per attempt']);
  const t = table(o);
  assert.deepEqual(t.Physics, ['Physics', '18 of 25', 77.8, 52, 100, 52, 4, 20, 183]);
  assert.deepEqual(t.Chemistry, ['Chemistry', '19 of 25', 84.2, 61, 100, 61, 3, 15, 158]);
  assert.deepEqual(t.Mathematics, ['Mathematics', '17 of 25', 64.7, 38, 100, 38, 6, 30, 229]);
  assert.deepEqual(t.Total, ['Total', '54 of 75', 75.9, 151, 300, 50.3, 13, 65, 189]);
});

test('mock analyser: a NEET-style paper (+4/−1, 180 questions) and the identities between the rows', () => {
  const o = out(MOCK, { rows: 'Biology, 150, 20, 10' });
  assert.equal(row(o, 'Total marks').value, 580);
  assert.equal(row(o, 'Total marks').unit, 'out of 720');
  near(row(o, 'Percentage').value, 80.56, 1e-9);
  const a = analyseMock(parseSubjects('Biology, 150, 20, 10', 1), 4);
  assert.equal(a.net, 580);
  assert.equal(a.blank, 600);
  assert.equal(a.allRight, 680);
  assert.equal(a.allRight - a.net, a.lost);
  assert.equal(a.blank - a.net, a.penalty);
  near(a.accuracy, (150 / 170) * 100);
});

test('mock analyser: a line’s own negative marking and minutes are optional', () => {
  const rows = 'Physics MCQ, 14, 4, 7, 55\nPhysics numerical, 3, 2, 0, 20, 0\nBiology, 10, 0, 5';
  const o = out(MOCK, { rows });
  const t = table(o);
  assert.deepEqual(t['Physics numerical'], ['Physics numerical', '5 of 5', 60, 12, 20, 60, 0, 8, 240]);
  assert.deepEqual(t.Biology, ['Biology', '10 of 15', 100, 40, 60, 66.7, 0, 0, '—']);
  assert.equal(row(o, 'Marks lost to negative marking').value, 4);
  assert.equal(row(o, 'Most marks lost to wrong answers').value, 'Physics MCQ: 20 marks');
  assert.equal(row(o, 'Time per attempted question').hint, 'For the subjects with minutes given');
  near(row(o, 'Time per attempted question').value, Math.round(((55 + 20) * 60) / (18 + 5)));
  const own = parseSubjects('A, 1, 1, 1, , 2.5\nB, 1, 1, 1', 0.25);
  assert.deepEqual(own.map((s) => [s.negative, s.minutes]), [[2.5, 0], [0.25, 0]]);
});

test('mock analyser: fractional marking (UPSC-style +2 / −0.66) is rounded cleanly', () => {
  const o = out(MOCK, { plus: '2', minus: '0.66', rows: 'General studies, 55, 30, 15' });
  assert.equal(row(o, 'Total marks').value, 90.2);
  assert.equal(row(o, 'Total marks').unit, 'out of 200');
  assert.equal(row(o, 'Marks lost to negative marking').value, 19.8);
  assert.equal(row(o, 'Break-even accuracy').value, 24.81);
  assert.equal(row(o, 'Score if the wrong answers had been right').value, 170);
});

test('mock analyser: no wrong answers, no attempts, no negative marking', () => {
  const clean = out(MOCK, { rows: 'Maths, 10, 0, 0, 30' });
  assert.equal(row(clean, 'Most marks lost to wrong answers').value, 'No wrong answers');
  assert.equal(row(clean, 'Percentage').value, 100);
  assert.equal(row(clean, 'Score if the wrong answers had been right').value, 40);
  const none = out(MOCK, { rows: 'Maths, 0, 0, 10, 30' });
  assert.equal(row(none, 'Total marks').value, 0);
  assert.equal(row(none, 'Overall accuracy').value, '—');
  assert.equal(row(none, 'Attempt rate').value, 0);
  assert.ok(!none.rows.some((r) => r.label === 'Time per attempted question'));
  assert.deepEqual(none.table.rows[0], ['Maths', '0 of 10', '—', 0, 40, 0, 0, 0, '—']);
  const board = out(MOCK, { plus: '1', minus: '0', rows: 'Science, 30, 8, 2' });
  assert.equal(row(board, 'Total marks').value, 30);
  assert.equal(row(board, 'Break-even accuracy').value, 0);
  assert.equal(row(board, 'Marks lost to negative marking').value, 0);
  assert.equal(row(board, 'Most marks lost to wrong answers').value, 'Science: 8 marks');
  const negative = out(MOCK, { rows: 'Hard paper, 2, 20, 0' });
  assert.equal(row(negative, 'Total marks').value, -12);
  assert.equal(row(negative, 'Percentage').value, -13.64);
});

test('mock analyser: the biggest loss goes to the subject with the most wrong answers, the first on a tie', () => {
  const o = out(MOCK, { rows: 'A, 5, 3, 2\nB, 5, 3, 2\nC, 5, 1, 4' });
  assert.equal(row(o, 'Most marks lost to wrong answers').value, 'A: 15 marks');
  const a = analyseMock(parseSubjects('A, 5, 3, 2\nB, 5, 3, 2', 1), 4);
  assert.equal(a.worst.name, 'A');
  assert.equal(analyseMock(parseSubjects('A, 5, 0, 2', 1), 4).worst, null);
});

test('mock analyser: bad input gets a clear message', () => {
  err(MOCK, { rows: '' }, /Subjects, one per line is required/);
  err(MOCK, { rows: 'abc' }, /Line 1: write "subject, correct, wrong, unattempted/);
  err(MOCK, { rows: 'Physics, 14, 4' }, /Line 1/);
  err(MOCK, { rows: 'Physics, 14, 4, 7, 55, 1, 9' }, /Line 1/);
  err(MOCK, { rows: ', 14, 4, 7' }, /Line 1/);
  err(MOCK, { rows: 'Physics, 14, 4, 7\nChemistry, x, 3, 6' }, /Line 2: correct, wrong and unattempted must be whole numbers from 0 to 1000/);
  err(MOCK, { rows: 'Physics, 14, -4, 7' }, /Line 1: correct, wrong and unattempted/);
  err(MOCK, { rows: 'Physics, 14.5, 4, 7' }, /Line 1: correct, wrong and unattempted/);
  err(MOCK, { rows: 'Physics, 1001, 0, 0' }, /Line 1: correct, wrong and unattempted/);
  err(MOCK, { rows: 'Physics, 0, 0, 0' }, /Line 1: the subject has no questions/);
  err(MOCK, { rows: 'Physics, 1, 1, 1, abc' }, /Line 1: minutes must be a number from 0 to 1000/);
  err(MOCK, { rows: 'Physics, 1, 1, 1, 10, 101' }, /Line 1: negative marks must be a number from 0 to 100/);
  err(MOCK, { rows: Array.from({ length: 11 }, (_, i) => `S${i}, 1, 1, 1`).join('\n') }, /At most 10 subjects/);
  err(MOCK, { plus: '0' }, /Marks per correct answer must be greater than 0/);
  err(MOCK, { minus: '-1' }, /Marks lost per wrong answer must be at least 0/);
});
