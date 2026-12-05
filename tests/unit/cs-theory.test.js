import { test } from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/cs-theory.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run, defaults } from '../../site/src/core/engine.js';
import {
  sampleRows, parsePoints, startCentroids, kmeans, parseCsv, buildTree, outline, descend, parseXY, leastSquares, fitLine,
} from '../../site/src/lib/cs-theory-ml.js';
import {
  parseNfa, closure, splitWord, simulate, subsetDfa, isDeterministic, dfaOf, minimise, setName,
} from '../../site/src/lib/cs-theory-automata.js';
import { fnOf } from '../../site/src/lib/math-expr.js';
import { parseGrammar, analyse, setText, tableRows, parseInput, predictiveParse } from '../../site/src/lib/cs-theory-grammar.js';
import { cocomo, MODES } from '../../site/src/lib/cs-theory-cocomo.js';
import { parseRelation } from '../../site/src/lib/cs-theory.js';
import {
  mergeLeft, minimalCover, keysWithin, synthesise3nf, violation, decomposeBcnf, cellName, chase, preservation, impliedBy, parseDecomposition,
} from '../../site/src/lib/cs-theory-fd.js';

const byId = Object.fromEntries(tools.map((t) => [t.id, t]));

function calc(id, over = {}) {
  const t = byId[id];
  assert.ok(t, `missing tool ${id}`);
  const raw = { ...defaults(t) };
  for (const [k, v] of Object.entries(over)) {
    assert.ok(k in raw, `${id} has no input ${k}`);
    raw[k] = String(v);
  }
  return run(t, raw);
}
const ok = (id, over) => {
  const r = calc(id, over);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const rows = (id, over) => Object.fromEntries(ok(id, over).rows.map((r) => [r.label, r.value]));
const hints = (id, over) => Object.fromEntries(ok(id, over).rows.map((r) => [r.label, r.hint]));
const fails = (id, over, pattern) => {
  const r = calc(id, over);
  assert.equal(r.ok, false, `${id} should reject ${JSON.stringify(over)}`);
  if (pattern) assert.match(r.error, pattern);
};
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} != ${b}`);

const GROUPS = {
  'k-means-clustering': 'AI and machine learning',
  'decision-tree-id3': 'AI and machine learning',
  'gradient-descent-trace': 'AI and machine learning',
  'finite-automata-converter': 'Theory of computation',
  'first-follow-ll1': 'Compiler design',
  'cocomo-estimator': 'Software engineering',
  'fd-minimal-cover-decomposition': 'Databases',
};

test('every cs-theory tool sits in a declared topic of the cs category', () => {
  const topics = CATEGORY_BY_ID.cs.topics;
  for (const t of tools) assert.ok(topics.includes(t.group), `${t.id}: "${t.group}" is not a cs topic`);
  for (const [id, group] of Object.entries(GROUPS)) assert.equal(byId[id]?.group, group, id);
});

/* ---------- k-means ---------- */

test('k-means: the 8-point textbook example converges at iteration 4', () => {
  const out = ok('k-means-clustering');
  const r = rows('k-means-clustering');
  assert.equal(r['Assignments stop changing at iteration'], 4);
  near(r['Final SSE'], 14.333333);
  assert.equal(r['Cluster 1'], '(2, 10) · (5, 8) · (4, 9)');
  assert.equal(r['Cluster 2'], '(8, 4) · (7, 5) · (6, 4)');
  assert.equal(r['Cluster 3'], '(2, 5) · (1, 2)');
  const h = hints('k-means-clustering');
  assert.match(h['Cluster 1'], /centroid \(3\.6667, 9\), 3 points/);
  assert.match(h['Cluster 2'], /centroid \(7, 4\.3333\)/);
  assert.match(h['Cluster 3'], /centroid \(1\.5, 3\.5\), 2 points/);
  const table = out.table.rows;
  assert.equal(table[0][1], 'Starting centroids');
  const newCentroids = table.filter((row) => row[1] === 'New centroids');
  assert.deepEqual(newCentroids.map((row) => row.slice(2, 5)), [
    ['(2, 10)', '(6, 6)', '(1.5, 3.5)'],
    ['(3, 9.5)', '(6.5, 5.25)', '(1.5, 3.5)'],
    ['(3.6667, 9)', '(7, 4.3333)', '(1.5, 3.5)'],
    ['(3.6667, 9)', '(7, 4.3333)', '(1.5, 3.5)'],
  ]);
  assert.deepEqual(newCentroids.map((row) => row[5]), ['SSE 37', 'SSE 23.25', 'SSE 14.3333', 'SSE 14.3333']);
  // iteration 1: (2,5) is nearest to (1,2) and (4,9) to (5,8)
  const first = table.filter((row) => row[0] === 1 && row[1] !== 'New centroids');
  assert.deepEqual(first.map((row) => row[5]), ['C1', 'C3', 'C2', 'C2', 'C2', 'C2', 'C3', 'C2']);
  near(first[1][2], 5);
  near(first[1][4], Math.sqrt(10), 1e-4);
});

test('k-means: the first k points can start the run and Manhattan distances are used when chosen', () => {
  const r = rows('k-means-clustering', { init: 'first', k: 2 });
  assert.ok(r['Cluster 1'] && r['Cluster 2'] && !r['Cluster 3']);
  const out = ok('k-means-clustering', { metric: 'manhattan' });
  const a2 = out.table.rows.find((row) => row[0] === 1 && row[1] === '(2, 5)');
  assert.deepEqual(a2.slice(2, 5), [5, 6, 4]);
  const sq = ok('k-means-clustering', { metric: 'squared' }).table.rows.find((row) => row[0] === 1 && row[1] === '(2, 5)');
  assert.deepEqual(sq.slice(2, 5), [25, 18, 10]);
});

test('k-means: ties go to the lower cluster and an empty cluster keeps its centroid', () => {
  const tie = kmeans([[1]], [[0], [2]], 'euclidean', 5);
  assert.deepEqual(tie.iterations[0].assign, [0]);
  assert.deepEqual(tie.iterations[0].empty, [1]);
  assert.deepEqual(tie.iterations[0].next, [[1], [2]]);
  const out = ok('k-means-clustering', { points: '1\n2\n3', k: 3, centroids: '0\n100\n1000' });
  assert.match(out.note, /empty cluster keeps its old centroid \(cluster 2 in iteration 1, cluster 3 in iteration 1/);
  const row = out.table.rows.find((x) => x[1] === 'New centroids');
  assert.equal(row[3], '(100) (empty, kept)');
  assert.equal(rows('k-means-clustering', { points: '1\n2\n3', k: 3, centroids: '0\n100\n1000' })['Cluster 2'], 'empty');
});

test('k-means: a limit that stops early, 1 and 3 coordinates, and bad input', () => {
  const stopped = rows('k-means-clustering', { maxIter: 2 });
  assert.equal(stopped['Iterations run'], 2);
  assert.equal(rows('k-means-clustering', { points: '1\n2\n9\n10', k: 2, centroids: '1\n9' })['Assignments stop changing at iteration'], 2);
  const three = rows('k-means-clustering', { points: '1,1,1\n1,2,1\n9,9,9\n9,8,9', k: 2, init: 'first' });
  assert.equal(three['Cluster 1'], '(1, 1, 1) · (1, 2, 1)');
  fails('k-means-clustering', { k: 2 }, /typed 3 centroids but k is 2/);
  fails('k-means-clustering', { centroids: '1\n2\n3' }, /Centroids need 2 coordinates/);
  fails('k-means-clustering', { points: '1,2\n3' }, /expected 2 coordinates/);
  fails('k-means-clustering', { points: '1,2,3,4,5' }, /at most 4 coordinates/);
  fails('k-means-clustering', { points: '1,a' }, /not a number/);
  fails('k-means-clustering', { points: '1,2\n3,4', init: 'first', k: 3 }, /only 2 points/);
  fails('k-means-clustering', { points: '' }, /required/);
});

test('k-means: a long table is cut to about 200 rows and says so', () => {
  const pts = Array.from({ length: 100 }, (_, i) => `${(i * 37) % 101}, ${(i * 53) % 97}`).join('\n');
  const out = ok('k-means-clustering', { points: pts, k: 3, init: 'first' });
  assert.ok(out.table.rows.length <= 210);
  assert.match(out.note, /The table shows the first 1 of \d+ iterations/);
  assert.equal(parsePoints(pts, 'P').length, 100);
  assert.throws(() => parsePoints(`${pts}\n1,1`, 'P'), /at most 100 points/);
});

test('k-means lib: startCentroids and a convergence run on two separated groups', () => {
  assert.deepEqual(startCentroids([[1, 1], [2, 2], [3, 3]], 2, 'first', ''), [[1, 1], [2, 2]]);
  assert.deepEqual(startCentroids([[1, 1]], 1, 'typed', '5, 5'), [[5, 5]]);
  const r = kmeans([[0], [1], [10], [11]], [[0], [10]], 'euclidean', 10);
  assert.equal(r.converged, 2);
  assert.deepEqual(r.iterations.at(-1).next, [[0.5], [10.5]]);
  near(r.iterations.at(-1).sse, 1);
});

/* ---------- ID3 decision tree ---------- */

test('decision tree: PlayTennis entropy, gains and the full tree', () => {
  const out = ok('decision-tree-id3');
  const r = rows('decision-tree-id3');
  assert.equal(r['Best attribute at the root'], 'Outlook');
  near(r['Dataset entropy'], 0.9403, 1e-4);
  assert.equal(r['Training accuracy'], 100);
  assert.deepEqual(out.table.rows.map((x) => [x[0], x[1], x[2], x[4]]), [
    [1, 'Outlook', 3, 0.2467], [2, 'Humidity', 2, 0.1518], [3, 'Wind', 2, 0.0481], [4, 'Temperature', 3, 0.0292],
  ]);
  near(out.table.rows[0][3], 0.6935, 1e-4);
  const tree = out.rows.slice(3);
  assert.deepEqual(tree.map((x) => x.value), ['Yes 9 · No 5', 'No 3 · Yes 2', '→ No', '→ Yes', '→ Yes', 'Yes 3 · No 2', '→ Yes', '→ No']);
  assert.match(tree[1].label, /Outlook = Sunny/);
  assert.match(tree[1].hint, /split on Humidity \(gain 0\.971\)/);
  assert.match(tree[3].label, /Humidity = Normal/);
  assert.match(tree[5].hint, /split on Wind/);
  assert.match(tree[2].hint, /No 3 · pure/);
  assert.match(out.rows[1].hint, /Yes 9 · No 5/);
});

test('decision tree: Gini index and gain ratio on PlayTennis', () => {
  const gini = ok('decision-tree-id3', { criterion: 'gini' });
  near(gini.rows[1].value, 0.4592, 1e-4);
  assert.equal(gini.rows[0].value, 'Outlook');
  assert.deepEqual(gini.table.rows.map((x) => [x[1], x[3]]), [['Outlook', 0.3429], ['Humidity', 0.3673], ['Wind', 0.4286], ['Temperature', 0.4405]]);
  assert.match(gini.table.head[3], /Weighted Gini/);
  const ratio = ok('decision-tree-id3', { criterion: 'ratio' });
  assert.deepEqual(ratio.table.rows.map((x) => [x[1], x[5], x[6]]), [['Outlook', 1.5774, 0.1564], ['Humidity', 1, 0.1518], ['Wind', 0.9852, 0.0488], ['Temperature', 1.5567, 0.0188]]);
  assert.equal(ratio.rows[0].value, 'Outlook');
});

test('decision tree: depth limit gives majority leaves; XOR data still splits to a pure tree', () => {
  const shallow = ok('decision-tree-id3', { maxDepth: 1 });
  near(shallow.rows[2].value, 71.43, 1e-4);
  assert.match(shallow.rows[4].hint, /depth limit, majority class/);
  const xor = 'A,B,Y\n0,0,0\n0,1,1\n1,0,1\n1,1,0';
  const out = ok('decision-tree-id3', { data: xor });
  assert.equal(out.rows[2].value, 100);
  assert.deepEqual(out.table.rows.map((x) => x[4]), [0, 0]);
  assert.equal(out.rows[0].value, 'A');
  const one = ok('decision-tree-id3', { data: 'A,Y\nx,yes\ny,yes' });
  assert.equal(one.rows[3].value, '→ yes');
  assert.equal(one.rows.length, 4);
});

test('decision tree: a chosen target column, errors and parsing rules', () => {
  const out = ok('decision-tree-id3', { target: 'Wind' });
  assert.equal(out.rows[1].hint, 'Weak 8 · Strong 6');
  fails('decision-tree-id3', { target: 'Nope' }, /Target column "Nope" is not in the header/);
  fails('decision-tree-id3', { data: 'A,B' }, /header row and at least one data row/);
  fails('decision-tree-id3', { data: 'A,A\n1,2' }, /different from each other/);
  fails('decision-tree-id3', { data: 'A,B\n1,2,3' }, /3 values but the header has 2/);
  fails('decision-tree-id3', { data: 'A,B\n1,' }, /"B" is empty/);
  fails('decision-tree-id3', { data: 'A\n1' }, /2 to 10 columns/);
  const wide = Array.from({ length: 11 }, (_, i) => `c${i}`).join(',');
  fails('decision-tree-id3', { data: `${wide}\n${wide}` }, /2 to 10 columns/);
  const long = `A,B\n${Array.from({ length: 201 }, (_, i) => `${i},y`).join('\n')}`;
  fails('decision-tree-id3', { data: long }, /at most 200 rows/);
  const tsv = parseCsv('A\tB\n1\t2');
  assert.deepEqual(tsv, { cols: ['A', 'B'], rows: [['1', '2']] });
  assert.deepEqual(parseCsv('"A","B"\n"x", y').cols, ['A', 'B']);
});

test('decision tree lib: outline order, node counts and predictions', () => {
  const d = parseCsv(`Outlook,Play\nSunny,No\nSunny,No\nRain,Yes`);
  const t = buildTree(d, 1, 'entropy', 3);
  assert.deepEqual(t.counts, [2, 1]);
  assert.equal(t.accuracy, 1);
  const o = outline(t.tree, d.cols);
  assert.equal(o.length, 3);
  assert.equal(o[0].text, '(all rows)');
  assert.ok(o[1].text.endsWith('Outlook = Sunny'));
  assert.equal(o[1].node.label, 'No');
});

/* ---------- gradient descent ---------- */

test('gradient descent: f(x) = x² − 4x + 5 from 0 with η = 0.1 follows x = 2 − 2·0.8ᵏ', () => {
  const r = rows('gradient-descent-trace');
  near(r['Final x'], 2 - 2 * 0.8 ** 20, 1e-6);
  near(r['f(x) there'], (2 * 0.8 ** 20) ** 2 + 1, 1e-6);
  assert.equal(r['Steps taken'], 20);
  assert.match(hints('gradient-descent-trace')['Final x'], /Not converged yet/);
  const out = ok('gradient-descent-trace');
  assert.equal(out.table.rows.length, 21);
  assert.deepEqual(out.table.rows[0], [0, 0, 5, -4, '–']);
  assert.equal(out.table.rows[1][1], 0.4);
  near(out.table.rows[1][2], 3.56);
});

test('gradient descent: converges, diverges or leaves the domain', () => {
  const exact = ok('gradient-descent-trace', { lr: 0.5 });
  assert.match(exact.rows[0].hint, /Converged/);
  assert.equal(exact.rows[3].value, 1);
  near(exact.rows[0].value, 2);
  const slow = ok('gradient-descent-trace', { steps: 500, lr: 0.1 });
  assert.match(slow.rows[0].hint, /Converged/);
  assert.ok(slow.rows[3].value < 80);
  const blow = ok('gradient-descent-trace', { f: 'x^2', x0: 1, lr: 1.5, steps: 100 });
  assert.match(blow.rows[0].hint, /Diverging: lower the learning rate/);
  assert.ok(blow.table.rows.length < 101);
  const rise = ok('gradient-descent-trace', { f: 'x^2', x0: 1, lr: 1.1, steps: 10 });
  assert.match(rise.rows[0].hint, /Diverging/);
  const bounce = ok('gradient-descent-trace', { f: 'x^2', x0: 1, lr: 1, steps: 10 });
  assert.match(bounce.rows[0].hint, /Not converged yet/);
  const gone = ok('gradient-descent-trace', { f: 'ln(x)', x0: 1, lr: 2, steps: 5 });
  assert.match(gone.rows[0].hint, /no value beyond this point/);
});

test('gradient descent: momentum follows v ← βv − η f′(x), x ← x + v', () => {
  let x = 3;
  let v = 0;
  for (let i = 0; i < 15; i++) {
    v = 0.9 * v - 0.05 * 2 * x;
    x += v;
  }
  near(rows('gradient-descent-trace', { f: 'x^2', x0: 3, lr: 0.05, momentum: 0.9, steps: 15 })['Final x'], x, 1e-5);
  const g = descend(fnOf('x^2'), 3, 0.05, 0.9, 15, 0);
  near(g.rows.at(-1).x, x, 1e-5);
  near(g.rows.at(-1).dx, v, 1e-5);
});

test('gradient descent: other functions, long runs and bad input', () => {
  near(rows('gradient-descent-trace', { f: '(x-3)^2 + 1', x0: 10, lr: 0.3, steps: 200 })['Final x'], 3, 1e-4);
  near(rows('gradient-descent-trace', { f: 'x^4 - 3*x^3 + 2', x0: 4, lr: 0.01, steps: 500 })['Final x'], 2.25, 1e-3);
  assert.ok(ok('gradient-descent-trace', { steps: 500, lr: 0.001, tol: 0 }).table.rows.length <= 205);
  fails('gradient-descent-trace', { f: 'y^2' }, /Unknown name "y"/);
  fails('gradient-descent-trace', { f: 'x +' }, /Incomplete expression/);
  fails('gradient-descent-trace', { f: '1/x', x0: 0 }, /no value at the starting x₀/);
  fails('gradient-descent-trace', { lr: 0 }, /greater than 0/);
});

test('gradient descent: fitting a line agrees with least squares when it converges', () => {
  const exact = leastSquares([[1, 2], [2, 4.1], [3, 5.9], [4, 8.2]]);
  near(exact.w, 2.04);
  near(exact.b, -0.05);
  near(exact.mse, 0.0105);
  const out = ok('gradient-descent-trace', { mode: 'fit', lr: 0.05, epochs: 2000 });
  assert.match(out.rows[0].hint, /Converged/);
  near(rows('gradient-descent-trace', { mode: 'fit', lr: 0.05, epochs: 2000 })['Slope w'], 2.04, 1e-4);
  near(rows('gradient-descent-trace', { mode: 'fit', lr: 0.05, epochs: 2000 })['Intercept b'], -0.05, 1e-3);
  const r = rows('gradient-descent-trace', { mode: 'fit' });
  assert.equal(r['Least-squares line (closed form)'], 'y = 2.04·x − 0.05');
  near(r.MSE, 0.01405254, 1e-5);
  assert.ok(out.table.rows.length <= 62);
});

test('gradient descent: fit mode diverges for a large rate and rejects bad data', () => {
  const blow = ok('gradient-descent-trace', { mode: 'fit', lr: 1, epochs: 200 });
  assert.match(blow.rows[0].hint, /Diverging/);
  assert.equal(rows('gradient-descent-trace', { mode: 'fit', w0: 2.04, b0: -0.05, epochs: 5, tol: 0.0001 })['MSE'], 0.0105);
  fails('gradient-descent-trace', { mode: 'fit', data: '1,2' }, /at least two lines/);
  fails('gradient-descent-trace', { mode: 'fit', data: '1,2\n1,5' }, /x values are all equal/);
  fails('gradient-descent-trace', { mode: 'fit', data: '1,2,3\n2,3,4' }, /at most 2 coordinates|each "x, y"/);
  assert.throws(() => parseXY('1,2', 'Data'), /at least two lines/);
  const fit = fitLine([[0, 1], [1, 3]], 0, 0, 0.3, 0, 1000, 1e-9);
  assert.equal(fit.end, 'converged');
  near(fit.rows.at(-1).w, 2, 1e-6);
  near(fit.rows.at(-1).b, 1, 1e-6);
});

test('sampleRows keeps the first and last rows and stays near the cap', () => {
  const all = Array.from({ length: 2001 }, (_, i) => i);
  const s = sampleRows(all, 60);
  assert.equal(s[0], 0);
  assert.equal(s.at(-1), 2000);
  assert.ok(s.length <= 62);
  assert.deepEqual(sampleRows([1, 2, 3], 60), [1, 2, 3]);
});

/* ---------- finite automata ---------- */

const SIX_STATE_DFA = 'a 0 b\na 1 c\nb 0 a\nb 1 d\nc 0 e\nc 1 f\nd 0 e\nd 1 f\ne 0 e\ne 1 f\nf 0 f\nf 1 f';

test('NFA to DFA: the "ends in 01" NFA gives the 3-state DFA', () => {
  const out = ok('finite-automata-converter');
  const r = rows('finite-automata-converter');
  assert.equal(r['DFA states'], 3);
  assert.equal(r['Start state'], '{q0}');
  assert.equal(r['Accepting states'], '{q0,q2}');
  assert.equal(r.Alphabet, '0, 1');
  assert.deepEqual(out.table.head, ['DFA state', '0', '1', 'Start / accepting']);
  assert.deepEqual(out.table.rows, [
    ['{q0}', '{q0,q1}', '{q0}', 'start'],
    ['{q0,q1}', '{q0,q1}', '{q0,q2}', ''],
    ['{q0,q2}', '{q0,q1}', '{q0}', 'accepting'],
  ]);
  assert.ok(!('ε-closure(q0)' in r));
});

test('NFA to DFA: ε-closures, a dead state and an accepting start subset', () => {
  const over = { trans: 'q0 a q0\nq0 eps q1\nq1 b q1', accept: 'q1' };
  const out = ok('finite-automata-converter', over);
  const r = rows('finite-automata-converter', over);
  assert.equal(r['ε-closure(q0)'], '{q0,q1}');
  assert.equal(r['ε-closure(q1)'], '{q1}');
  assert.equal(r['DFA states'], 3);
  assert.equal(r['Start state'], '{q0,q1}');
  assert.equal(r['Accepting states'], '{q0,q1} · {q1}');
  assert.deepEqual(out.table.rows, [
    ['{q0,q1}', '{q0,q1}', '{q1}', 'start, accepting'],
    ['{q1}', '∅', '{q1}', 'accepting'],
    ['∅', '∅', '∅', ''],
  ]);
  assert.match(out.note, /∅ is the dead state/);
  const other = rows('finite-automata-converter', { trans: 'p λ q\nq x p', start: 'p', accept: 'q' });
  assert.equal(other['ε-closure(p)'], '{p,q}');
  const arrows = rows('finite-automata-converter', { trans: 'q0 -> 0 -> q1\nq1 → 1 → q0', start: 'q0', accept: 'q1' });
  assert.ok(arrows['DFA states'] >= 1);
});

test('NFA to DFA: the DFA is always as big as the reachable subsets and is capped at 500', () => {
  const nthFromEnd = (n) => ['q0 0 q0', 'q0 1 q0,q1', ...Array.from({ length: n - 1 }, (_, i) => [`q${i + 1} 0 q${i + 2}`, `q${i + 1} 1 q${i + 2}`]).flat()].join('\n');
  const small = ok('finite-automata-converter', { trans: nthFromEnd(3), accept: 'q3' });
  assert.equal(small.rows[0].value, 8);
  const big = ok('finite-automata-converter', { trans: nthFromEnd(8), accept: 'q8' });
  assert.equal(big.rows[0].value, 256);
  assert.equal(big.table.rows.length, 200);
  assert.match(big.note, /first 200 of 256 DFA states/);
  fails('finite-automata-converter', { trans: nthFromEnd(9), accept: 'q9' }, /more than 500 states/);
});

test('NFA simulation: sets of states after every symbol, ε-moves and unknown symbols', () => {
  const out = ok('finite-automata-converter', { mode: 'sim' });
  assert.equal(out.rows[0].value, 'Accepted');
  assert.deepEqual(out.table.rows.map((x) => x[2]), ['{q0}', '{q0}', '{q0,q1}', '{q0,q1}', '{q0,q2}']);
  assert.equal(rows('finite-automata-converter', { mode: 'sim', word: '1000' }).Result, 'Rejected');
  assert.equal(rows('finite-automata-converter', { mode: 'sim', word: '' }).Result, 'Rejected');
  const eps = { mode: 'sim', trans: 'q0 eps q1\nq1 a q1', start: 'q0', accept: 'q1' };
  assert.equal(rows('finite-automata-converter', { ...eps, word: '' }).Result, 'Accepted');
  assert.equal(rows('finite-automata-converter', { ...eps, word: 'aaa' }).Result, 'Accepted');
  const bad = ok('finite-automata-converter', { mode: 'sim', word: '10x2' });
  assert.equal(bad.rows[0].value, 'Rejected');
  assert.equal(bad.rows[1].value, '∅');
  assert.match(bad.note, /x, 2 are not in the alphabet \{0, 1\}/);
  assert.equal(rows('finite-automata-converter', { mode: 'sim', trans: 's go t\nt stop s', start: 's', accept: 't', word: 'go stop go' }).Result, 'Accepted');
  fails('finite-automata-converter', { mode: 'sim', word: '1'.repeat(201) }, /at most 200 symbols/);
  assert.deepEqual(splitWord('a, b  c'), ['a', 'b', 'c']);
  assert.deepEqual(splitWord('😀क'), ['😀', 'क']);
});

test('DFA minimisation: the classic 6-state automaton collapses to 3 states', () => {
  const over = { mode: 'min', trans: SIX_STATE_DFA, start: 'a', accept: 'c, d, e' };
  const out = ok('finite-automata-converter', over);
  const r = rows('finite-automata-converter', over);
  assert.equal(r['States in the minimal DFA'], 3);
  assert.equal(r['States saved'], 3);
  assert.equal(r['Unreachable states removed'], 'none');
  assert.equal(r['Round 0: split by acceptance'], 'a, b, f  |  c, d, e');
  assert.equal(r['Classes after round 1'], 'a, b  |  c, d, e  |  f');
  assert.deepEqual(out.table.head, ['State', 'Merges', '0', '1', 'Start / accepting']);
  assert.deepEqual(out.table.rows, [
    ['M0', 'a, b', 'M0', 'M1', 'start'],
    ['M1', 'c, d, e', 'M1', 'M2', 'accepting'],
    ['M2', 'f', 'M2', 'M2', ''],
  ]);
  assert.ok(!/not deterministic/.test(out.note));
});

test('DFA minimisation: unreachable states, a missing transition and a non-deterministic input', () => {
  const extra = rows('finite-automata-converter', { mode: 'min', trans: `${SIX_STATE_DFA}\nz 0 a\nz 1 a`, start: 'a', accept: 'c,d,e' });
  assert.equal(extra['Unreachable states removed'], 'z');
  assert.equal(extra['States in the minimal DFA'], 3);
  assert.equal(extra['States saved'], 4);
  const partial = ok('finite-automata-converter', { mode: 'min', trans: 'p 0 q\nq 1 p', start: 'p', accept: 'q' });
  assert.match(partial.note, /dead state ∅ was added/);
  assert.equal(partial.rows[0].value, 3);
  const nfa = ok('finite-automata-converter', { mode: 'min' });
  assert.match(nfa.note, /first converted by subset construction \(3 states\)/);
  const one = ok('finite-automata-converter', { mode: 'min', trans: 'p 0 p\np 1 p', start: 'p', accept: 'p' });
  assert.equal(one.rows[0].value, 1);
  assert.deepEqual(one.table.rows, [['M0', 'p', 'M0', 'M0', 'start, accepting']]);
  const merged = ok('finite-automata-converter', { mode: 'min', trans: 'p 0 q\np 1 q\nq 0 p\nq 1 p', start: 'p', accept: 'p,q' });
  assert.equal(merged.rows[0].value, 1);
});

test('finite automata: input errors', () => {
  fails('finite-automata-converter', { start: 'zz' }, /Start state "zz" does not appear/);
  fails('finite-automata-converter', { accept: 'q9' }, /"q9" does not appear/);
  fails('finite-automata-converter', { accept: ' , ' }, /Accepting states: enter at least one state/);
  fails('finite-automata-converter', { trans: 'q0 0' }, /write "state symbol target"/);
  fails('finite-automata-converter', { trans: 'q0 eps q1' }, /at least one input symbol besides ε/);
  fails('finite-automata-converter', { trans: 'q0 0 averyveryverylongname' }, /at most 12 characters/);
  fails('finite-automata-converter', { trans: '∅ 0 q0' }, /reserved for the dead state/);
  fails('finite-automata-converter', { trans: Array.from({ length: 21 }, (_, i) => `s${i} a s${i + 1}`).join('\n'), start: 's0', accept: 's1' }, /at most 20 states \(found 22\)/);
  fails('finite-automata-converter', { trans: Array.from({ length: 201 }, () => 'q0 0 q0').join('\n') }, /at most 200 lines/);
});

// A small seeded generator keeps the random cross-check reproducible.
const seeded = (seed) => {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
};
const dfaAccepts = (dfa, word) => {
  let s = dfa.start;
  for (const ch of word) {
    const k = dfa.alphabet.indexOf(ch);
    if (k < 0) return false;
    s = dfa.next[s][k];
  }
  return dfa.accept[s];
};
// Table-filling (pair marking): independent of Moore's refinement used by the tool.
function minimalSize(dfa) {
  const reach = [dfa.start];
  for (const s of reach) for (const t of dfa.next[s]) if (!reach.includes(t)) reach.push(t);
  const n = dfa.names.length;
  const marked = Array.from({ length: n }, (_, p) => Array.from({ length: n }, (__, q) => dfa.accept[p] !== dfa.accept[q]));
  for (let changed = true; changed;) {
    changed = false;
    for (const p of reach) {
      for (const q of reach) {
        if (!marked[p][q] && dfa.next[p].some((t, k) => marked[t][dfa.next[q][k]])) { marked[p][q] = true; changed = true; }
      }
    }
  }
  return reach.filter((s, i) => !reach.slice(0, i).some((t) => !marked[s][t])).length;
}

test('subset construction and minimisation preserve the language (random ε-NFAs, checked by brute force)', () => {
  const rand = seeded(2024);
  let converted = 0;
  for (let trial = 0; trial < 150; trial++) {
    const n = 2 + Math.floor(rand() * 5);
    const lines = [];
    for (let i = 0; i < n; i++) {
      for (const sym of ['a', 'b', 'eps']) {
        if (rand() >= (sym === 'eps' ? 0.2 : 0.55)) continue;
        const targets = [...new Set([0, 1].filter(() => rand() < 0.7).map(() => Math.floor(rand() * n)))];
        if (targets.length) lines.push(`q${i} ${sym} ${targets.map((t) => `q${t}`).join(',')}`);
      }
    }
    if (!lines.some((l) => l.startsWith('q0 '))) lines.push('q0 a q1');
    if (!lines.some((l) => / [ab] /.test(l))) lines.push('q0 b q0');
    const text = lines.join('\n');
    const probe = parseNfa(text, 'q0', 'q0');
    const accept = probe.states.filter(() => rand() < 0.4).join(',') || probe.states.at(-1);
    const nfa = parseNfa(text, 'q0', accept);
    const dfa = subsetDfa(nfa);
    const min = minimise(dfa);
    const words = [''];
    for (let i = 0; i < words.length && words[i].length < 5; i++) for (const a of nfa.alphabet) words.push(words[i] + a);
    for (const w of words) {
      const want = simulate(nfa, [...w]).accepted;
      assert.equal(dfaAccepts(dfa, w), want, `DFA differs on "${w}" for\n${text}\naccept ${accept}`);
      assert.equal(dfaAccepts(min.dfa, w), want, `minimal DFA differs on "${w}" for\n${text}\naccept ${accept}`);
    }
    assert.equal(min.dfa.names.length, minimalSize(dfa), `minimal size differs for\n${text}\naccept ${accept}`);
    assert.ok(min.dfa.names.length <= dfa.names.length);
    converted += dfa.names.length;
  }
  assert.ok(converted > 300);
});

test('automata lib: closure, deterministic detection and dead-state completion', () => {
  const nfa = parseNfa('p eps q\nq eps r\nr a r\nx a y', 'p', 'r');
  assert.equal(setName(nfa, closure(nfa, 1 << nfa.states.indexOf('p'))), '{p,q,r}');
  assert.equal(isDeterministic(nfa), false);
  const det = parseNfa('s 0 s\ns 1 t', 's', 't');
  assert.equal(isDeterministic(det), true);
  const d = dfaOf(det);
  assert.deepEqual(d.names, ['s', 't', '∅']);
  assert.equal(d.addedDead, true);
  assert.deepEqual(d.next, [[0, 1], [2, 2], [2, 2]]);
  assert.deepEqual(d.accept, [false, true, false]);
  assert.equal(isDeterministic(parseNfa('s 0 s,t\nt 1 t', 's', 't')), false);
});

/* ---------- first-follow-ll1 ---------- */

const EXPR_GRAMMAR = "E -> T E'\nE' -> + T E' | ε\nT -> F T'\nT' -> * F T' | ε\nF -> ( E ) | id";
const DANGLING_ELSE = "S -> i E t S S' | a\nS' -> e S | ε\nE -> b";
const ll1 = (grammar, over) => rows('first-follow-ll1', { grammar, input: '', ...over });

test('FIRST, FOLLOW and LL(1): the Dragon-book expression grammar (Aho et al., §4.4)', () => {
  const r = rows('first-follow-ll1');
  assert.equal(r['LL(1) grammar'], 'Yes');
  assert.equal(r['Start symbol'], 'E');
  assert.equal(r.Nonterminals, "E, E', T, T', F");
  assert.equal(r.Terminals, '+, *, (, ), id');
  assert.equal(r.Nullable, "E', T'");
  for (const x of ['E', 'T', 'F']) assert.equal(r[`FIRST(${x})`], '{ (, id }');
  assert.equal(r["FIRST(E')"], '{ +, ε }');
  assert.equal(r["FIRST(T')"], '{ *, ε }');
  for (const x of ['E', "E'"]) assert.equal(r[`FOLLOW(${x})`], '{ ), $ }');
  for (const x of ['T', "T'"]) assert.equal(r[`FOLLOW(${x})`], '{ +, ), $ }');
  assert.equal(r['FOLLOW(F)'], '{ +, *, ), $ }');
  assert.equal(r['Parse of the input'], 'Accepted');
  assert.ok(!('Left recursion' in r) && !('Common prefix' in r));
});

test('LL(1) table of the expression grammar matches Figure 4.17', () => {
  const { table } = ok('first-follow-ll1');
  assert.deepEqual(table.head, ['Nonterminal', '+', '*', '(', ')', 'id', '$']);
  assert.deepEqual(table.rows, [
    ['E', '', '', "E → T E'", '', "E → T E'", ''],
    ["E'", "E' → + T E'", '', '', "E' → ε", '', "E' → ε"],
    ['T', '', '', "T → F T'", '', "T → F T'", ''],
    ["T'", "T' → ε", "T' → * F T'", '', "T' → ε", '', "T' → ε"],
    ['F', '', '', 'F → ( E )', '', 'F → id', ''],
  ]);
});

test('predictive parse of id + id * id makes the 17 moves of Figure 4.21', () => {
  const out = ok('first-follow-ll1', { view: 'trace' });
  assert.deepEqual(out.table.head, ['Step', 'Stack (top first)', 'Input', 'Action']);
  assert.deepEqual(out.table.rows.map((s) => s[3]), [
    "output E → T E'", "output T → F T'", 'output F → id', 'match id', "output T' → ε", "output E' → + T E'", 'match +',
    "output T → F T'", 'output F → id', 'match id', "output T' → * F T'", 'match *', 'output F → id', 'match id',
    "output T' → ε", "output E' → ε", 'accept',
  ]);
  assert.deepEqual(out.table.rows[0], [1, 'E $', 'id + id * id $', "output E → T E'"]);
  assert.deepEqual(out.table.rows[10], [11, "T' E' $", '* id $', "output T' → * F T'"]);
  assert.deepEqual(out.table.rows.at(-1), [17, '$', '$', 'accept']);
  assert.equal(hints('first-follow-ll1')['Parse of the input'], '17 steps; last: accept');
});

test('predictive parse: errors name the missing entry or the expected token', () => {
  const last = (input) => ok('first-follow-ll1', { input, view: 'trace' }).table.rows.at(-1)[3];
  assert.equal(last('id + * id'), 'error: no entry M[T, *]');
  assert.equal(last('id id'), "error: no entry M[T', id]");
  assert.equal(last('( id'), 'error: expected ), found $');
  assert.equal(last('id + id $'), 'accept');
  assert.equal(rows('first-follow-ll1', { input: 'id id' })['Parse of the input'], 'Rejected');
  assert.equal(rows('first-follow-ll1', { input: '' })['Parse of the input'], undefined);
});

test('predictive parse: a long trace stops at 200 steps and says so', () => {
  const input = `${'( '.repeat(29)}id${' )'.repeat(29)}`;
  const out = ok('first-follow-ll1', { input, view: 'trace' });
  assert.equal(out.table.rows.length, 201);
  assert.equal(out.table.rows.at(-1)[3], 'stopped after 200 steps');
  assert.equal(rows('first-follow-ll1', { input })['Parse of the input'], 'Stopped');
  assert.equal(rows('first-follow-ll1', { input: `${'( '.repeat(20)}id${' )'.repeat(20)}` })['Parse of the input'], 'Accepted');
});

test('dangling else (Aho et al., Example 4.33): M[S\', e] holds two productions', () => {
  const r = ll1(DANGLING_ELSE, { input: 'i b t a e a' });
  assert.equal(r['LL(1) grammar'], 'No');
  assert.equal(r.Nullable, "S'");
  assert.equal(r['FIRST(S)'], '{ i, a }');
  assert.equal(r["FIRST(S')"], '{ e, ε }');
  assert.equal(r['FIRST(E)'], '{ b }');
  assert.equal(r['FOLLOW(S)'], '{ e, $ }');
  assert.equal(r["FOLLOW(S')"], '{ e, $ }');
  assert.equal(r['FOLLOW(E)'], '{ t }');
  assert.equal(r["Conflict in M[S', e]"], "S' → e S  |  S' → ε");
  assert.equal(Object.keys(r).filter((k) => k.startsWith('Conflict')).length, 1);
  assert.equal(r['Parse of the input'], 'Stopped');
  assert.equal(hints('first-follow-ll1', { grammar: DANGLING_ELSE })['LL(1) grammar'], '1 conflict in the parsing table');
  const { table } = ok('first-follow-ll1', { grammar: DANGLING_ELSE });
  assert.deepEqual(table.head, ['Nonterminal', 'i', 't', 'a', 'e', 'b', '$']);
  assert.deepEqual(table.rows[1], ["S'", '', '', '', "⚠ S' → e S  |  S' → ε", '', "S' → ε"]);
  assert.deepEqual(table.rows[0], ['S', "S → i E t S S'", '', 'S → a', '', '', '']);
});

test('left recursion: direct, indirect and hidden behind a nullable symbol', () => {
  assert.equal(ll1('E -> E + T | T\nT -> T * F | F\nF -> ( E ) | id')['Left recursion'], 'E, T');
  assert.equal(ll1('E -> E + T | T\nT -> T * F | F\nF -> ( E ) | id')['LL(1) grammar'], 'No');
  assert.equal(ll1('S -> A a | b\nA -> S c | d')['Left recursion'], 'S (indirect), A (indirect)');
  assert.equal(ll1('S -> A S a | b\nA -> ε')['Left recursion'], 'S');
  assert.equal(ll1(EXPR_GRAMMAR)['Left recursion'], undefined);
  assert.equal(ll1("S -> a S | b S' | ε\nS' -> S b")['Left recursion'], undefined);
});

test('nullable chains: FIRST and FOLLOW pass through A → ε', () => {
  const r = ll1('S -> A B C\nA -> a | ε\nB -> b | ε\nC -> c | ε', { input: 'a c' });
  assert.equal(r.Nullable, 'S, A, B, C');
  assert.equal(r['FIRST(S)'], '{ a, b, c, ε }');
  assert.equal(r['FOLLOW(A)'], '{ b, c, $ }');
  assert.equal(r['FOLLOW(B)'], '{ c, $ }');
  assert.equal(r['FOLLOW(C)'], '{ $ }');
  assert.equal(r['LL(1) grammar'], 'Yes');
  assert.equal(r['Parse of the input'], 'Accepted');
});

test('S → AaAb | BbBa with A → ε and B → ε is LL(1), and so is S → Aa | Ab with A → ε', () => {
  const r = ll1('S -> A a A b | B b B a\nA -> ε\nB -> ε', { input: 'b a' });
  assert.equal(r['LL(1) grammar'], 'Yes');
  assert.equal(r['FIRST(S)'], '{ a, b }');
  assert.equal(r['FOLLOW(A)'], '{ a, b }');
  assert.equal(r['Parse of the input'], 'Accepted');
  const second = ll1('S -> A a | A b\nA -> ε');
  assert.equal(second['LL(1) grammar'], 'Yes');
  assert.equal(second['Common prefix'], undefined);
  assert.equal(ll1('S -> A a | a\nA -> a | ε')['LL(1) grammar'], 'No');
});

test('common prefixes that cause a conflict are reported as a need for left factoring', () => {
  const r = ll1('S -> a b | a c | d');
  assert.equal(r['Common prefix'], 'S on a');
  assert.equal(r['LL(1) grammar'], 'No');
  assert.equal(ll1('S -> A x | A y\nA -> a | b')['Common prefix'], 'S on A');
  const factored = ll1("S -> a S' | d\nS' -> b | c");
  assert.equal(factored['Common prefix'], undefined);
  assert.equal(factored['LL(1) grammar'], 'Yes');
  assert.equal(ll1('E -> E + T | T\nT -> id')['Common prefix'], undefined);
});

test('ε can be written ε, eps, epsilon or #; arrows -> → ::=; duplicates collapse', () => {
  const base = ll1('S -> a S | ε');
  for (const g of ['S -> a S | eps', 'S → a S | epsilon', 'S ::= a S | #', 'S -> a S |', 'S -> a S\nS ->', 'S -> a S\nS -> a S\nS -> ε']) assert.deepEqual(ll1(g), base, g);
  assert.equal(ll1('S -> a | a')['LL(1) grammar'], 'Yes');
  assert.equal(ll1('S -> a')['FIRST(S)'], '{ a }');
  assert.equal(ll1('S -> ε')['FIRST(S)'], '{ ε }');
  assert.equal(ll1('S -> ε').Terminals, 'none');
});

test('start symbol: defaults to the first left side, can be changed, must be a nonterminal', () => {
  const r = rows('first-follow-ll1', { start: 'T', input: '' });
  assert.equal(r['Start symbol'], 'T');
  assert.equal(r['FOLLOW(T)'], '{ +, ), $ }');
  assert.equal(r['FOLLOW(E)'], '{ ) }');
  assert.equal(rows('first-follow-ll1', { start: ' T ', input: '' })['Start symbol'], 'T');
  fails('first-follow-ll1', { start: 'X' }, /Start symbol "X" is not on the left side/);
});

test('first-follow-ll1: input errors', () => {
  fails('first-follow-ll1', { grammar: 'E T' }, /line 1\): write it as "A -> alpha \| beta"/);
  fails('first-follow-ll1', { grammar: 'a|b -> c' }, /line 1\): write it as/);
  fails('first-follow-ll1', { grammar: 'E -> T\nbad line' }, /line 2\)/);
  fails('first-follow-ll1', { grammar: 'E -> $' }, /"\$" is reserved/);
  fails('first-follow-ll1', { grammar: '$ -> a' }, /"\$" is reserved/);
  fails('first-follow-ll1', { grammar: `E -> ${'x'.repeat(21)}` }, /at most 20 characters/);
  fails('first-follow-ll1', { grammar: Array.from({ length: 31 }, (_, i) => `S -> t${i}`).join('\n') }, /at most 30 productions \(found 31\)/);
  fails('first-follow-ll1', { grammar: `S -> ${Array.from({ length: 61 }, (_, i) => `t${i}`).join(' ')}` }, /at most 60 different terminals \(found 61\)/);
  fails('first-follow-ll1', { input: '', view: 'trace' }, /Enter an input to trace/);
  fails('first-follow-ll1', { input: Array(61).fill('id').join(' ') }, /at most 60 tokens/);
  fails('first-follow-ll1', { input: 'x'.repeat(21) }, /at most 20 characters/);
});

test('grammar lib: nullable, FIRST, FOLLOW, table cells and set text', () => {
  const g = parseGrammar(EXPR_GRAMMAR);
  assert.deepEqual(g.terminals, ['+', '*', '(', ')', 'id']);
  assert.equal(g.prods.length, 8);
  const an = analyse(g);
  assert.deepEqual([...an.nullable].sort(), ["E'", "T'"]);
  assert.deepEqual([...an.first.get("T'")], ['*']);
  assert.deepEqual([...an.follow.get('F')].sort(), ['$', ')', '*', '+']);
  assert.deepEqual(an.cell("E'", ')'), [2]);
  assert.deepEqual(an.cell('F', 'id'), [7]);
  assert.equal(an.cell('F', '+'), undefined);
  assert.deepEqual(an.conflicts, []);
  assert.equal(setText(g, new Set(['id', '('])), '{ (, id }');
  assert.equal(setText(g, new Set()), '∅');
  assert.equal(setText(g, new Set(), true), '{ ε }');
  assert.deepEqual(tableRows(g, an)[0], ['E', '', '', "E → T E'", '', "E → T E'", '']);
  assert.deepEqual(parseInput(' id  + id $ '), ['id', '+', 'id']);
  assert.deepEqual(parseInput(undefined), []);
  const stopped = predictiveParse(g, an, ['id', '+', 'id'], { maxSteps: 5 });
  assert.equal(stopped.stopped, true);
  assert.equal(stopped.steps.length, 6);
  assert.equal(predictiveParse(g, an, ['id']).accepted, true);
});

// Nullable, FIRST and FOLLOW straight from the definitions: explore every sentential form of up to 8 symbols.
function sententialForms(g, start, visit, { maxLen = 8, cap = 20000 } = {}) {
  const seen = new Set([start.join(' ')]);
  const queue = [start];
  for (let q = 0; q < queue.length; q++) {
    if (seen.size > cap) return false;
    visit(queue[q]);
    queue[q].forEach((sym, i) => {
      for (const p of g.prods.filter((x) => x.lhs === sym)) {
        const next = [...queue[q].slice(0, i), ...p.rhs, ...queue[q].slice(i + 1)];
        if (next.length <= maxLen && !seen.has(next.join(' '))) {
          seen.add(next.join(' '));
          queue.push(next);
        }
      }
    });
  }
  return true;
}

test('FIRST, FOLLOW and nullable (random grammars): equal to the definitions applied to sentential forms', () => {
  const rand = seeded(777);
  const pick = (xs) => xs[Math.floor(rand() * xs.length)];
  const setsEqual = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));
  let checked = 0;
  let withNullable = 0;
  let withConflicts = 0;
  for (let t = 0; t < 400 && checked < 40; t++) {
    const nts = ['S', 'A', 'B'].slice(0, 2 + Math.floor(rand() * 2));
    const alt = (terminalsOnly) => Array.from({ length: Math.floor(rand() * 3) }, () => pick(terminalsOnly ? ['a', 'b'] : [...nts, 'a', 'b'])).join(' ') || 'eps';
    const text = nts.map((nt) => `${nt} -> ${[alt(true), ...Array.from({ length: Math.floor(rand() * 3) }, () => alt(false))].join(' | ')}`).join('\n');
    const g = parseGrammar(text, '');
    const reached = new Set([g.start]);
    for (const todo = [g.start]; todo.length;) {
      const x = todo.pop();
      for (const y of g.prods.filter((p) => p.lhs === x).flatMap((p) => p.rhs)) {
        if (g.nts.includes(y) && !reached.has(y)) {
          reached.add(y);
          todo.push(y);
        }
      }
    }
    if (reached.size < g.nts.length) continue;
    const an = analyse(g);
    const nullable = new Set();
    const first = new Map(g.nts.map((n) => [n, new Set()]));
    const follow = new Map(g.nts.map((n) => [n, new Set()]));
    let complete = true;
    for (const nt of g.nts) {
      complete = sententialForms(g, [nt], (f) => {
        if (!f.length) nullable.add(nt);
        else if (!g.nts.includes(f[0])) first.get(nt).add(f[0]);
      }) && complete;
    }
    complete = sententialForms(g, [g.start], (f) => f.forEach((sym, i) => {
      if (!g.nts.includes(sym)) return;
      if (i + 1 === f.length) follow.get(sym).add('$');
      else if (!g.nts.includes(f[i + 1])) follow.get(sym).add(f[i + 1]);
    })) && complete;
    if (!complete) continue;
    checked++;
    if (an.nullable.size) withNullable++;
    if (an.conflicts.length) withConflicts++;
    for (const nt of g.nts) {
      assert.equal(an.nullable.has(nt), nullable.has(nt), `nullable(${nt}) in\n${text}`);
      assert.ok(setsEqual(an.first.get(nt), first.get(nt)), `FIRST(${nt}) in\n${text}`);
      assert.ok(setsEqual(an.follow.get(nt), follow.get(nt)), `FOLLOW(${nt}) in\n${text}`);
    }
  }
  assert.ok(checked >= 30 && withNullable >= 10 && withConflicts >= 10, `${checked} grammars checked, ${withNullable} with ε, ${withConflicts} with conflicts`);
});

/* ---------- cocomo-estimator ---------- */

test('COCOMO: 32 KLOC organic (Basic) is about 91 person-months, 13.9 months and 6.6 people', () => {
  const r = rows('cocomo-estimator');
  near(r['Effort (E)'], 2.4 * 32 ** 1.05, 1e-4);
  near(r['Effort (E)'], 91.33, 1e-4);
  near(r['Development time (D)'], 13.9, 1e-3);
  near(r['Average team size (E ÷ D)'], 6.57, 1e-3);
  near(r.Productivity, 350.4, 1e-3);
  near(r['Total cost'], 91.3311064 * 50000, 1e-6);
  assert.equal(hints('cocomo-estimator')['Average team size (E ÷ D)'], 'about 7 full-time');
});

test('COCOMO: the 400 KLOC textbook example in the three modes (Basic)', () => {
  const x = (mode) => cocomo('basic', mode, 400);
  near(x('organic').effort, 1295.31, 1e-5);
  near(x('organic').time, 38.07, 1e-3);
  near(x('organic').staff, 34, 1e-3);
  near(x('semi').effort, 2462.79, 1e-5);
  near(x('semi').time, 38.45, 1e-3);
  near(x('embedded').effort, 4772.81, 1e-5);
  near(x('embedded').time, 37.6, 1e-2);
  const t = ok('cocomo-estimator', { kloc: 400, mode: 'semi' }).table;
  assert.deepEqual(t.rows.map((q) => q[0]), ['Organic', 'Semi-detached (chosen)', 'Embedded']);
  near(t.rows[0][1], 1295.31, 1e-5);
  near(t.rows[2][1], 4772.81, 1e-5);
  near(t.rows[1][4], 2462.7996 * 50000, 1e-5);
});

test('COCOMO: Intermediate uses a = 3.2, 3.0, 2.8 and scales the effort by the EAF', () => {
  near(rows('cocomo-estimator', { model: 'intermediate' })['Effort (E)'], 3.2 * 32 ** 1.05, 1e-4);
  near(cocomo('intermediate', 'semi', 100).effort, 3.0 * 100 ** 1.12, 1e-12);
  near(cocomo('intermediate', 'embedded', 100).effort, 2.8 * 100 ** 1.2, 1e-12);
  const one = cocomo('intermediate', 'organic', 50, 1);
  const two = cocomo('intermediate', 'organic', 50, 2);
  near(two.effort, 2 * one.effort, 1e-12);
  near(two.time / one.time, 2 ** 0.38, 1e-12);
  assert.match(hints('cocomo-estimator', { model: 'intermediate', eaf: 1.15 })['Effort (E)'], /3\.2 × 32\^1\.05 × EAF 1\.15/);
});

test('COCOMO: Basic ignores the EAF, a zero rate costs nothing, bad values are rejected', () => {
  assert.deepEqual(rows('cocomo-estimator', { eaf: 7 }), rows('cocomo-estimator', { eaf: 1 }));
  assert.equal(rows('cocomo-estimator', { rate: 0 })['Total cost'], 0);
  assert.match(ok('cocomo-estimator').note, /EAF is ignored by Basic/);
  assert.doesNotMatch(ok('cocomo-estimator', { model: 'intermediate' }).note, /ignored by Basic/);
  fails('cocomo-estimator', { kloc: 0 }, /Estimated size must be greater than 0/);
  fails('cocomo-estimator', { kloc: 10001 }, /at most 10000/);
  fails('cocomo-estimator', { eaf: 0 }, /greater than 0/);
  fails('cocomo-estimator', { rate: -1 }, /at least 0/);
  assert.deepEqual(Object.keys(MODES), ['organic', 'semi', 'embedded']);
});

/* ---------- fd-minimal-cover-decomposition ---------- */

const fd = (over) => ({ mode: 'min', ...over });
const cover = (attrs, fds) => rows('fd-minimal-cover-decomposition', fd({ attrs, fds }))['Minimal cover'];
const relations = (mode, attrs, fds, label) => rows('fd-minimal-cover-decomposition', { mode, attrs, fds })[label];

test('minimal cover: the default {A→BC, B→C, A→B, AB→C, AC→D} reduces to A→B, B→C, A→D', () => {
  const out = ok('fd-minimal-cover-decomposition');
  const r = Object.fromEntries(out.rows.map((x) => [x.label, x.value]));
  assert.equal(r['Minimal cover'], 'A → B, B → C, A → D');
  assert.equal(r['Left sides merged (canonical cover)'], 'A → BD, B → C');
  assert.equal(r['Candidate keys'], '{ A }');
  assert.equal(r['Highest normal form (assuming 1NF)'], '2NF');
  assert.equal(out.rows[0].hint, '3 dependencies from 5 given');
  assert.deepEqual(out.table.head, ['Step', 'Dependency', 'Working', 'Result']);
  assert.deepEqual(out.table.rows, [
    ['1. Right sides', 'A → BC', 'one attribute on each right side', 'A → B, A → C'],
    ['1. Right sides', 'A → B', 'already in the list', 'dropped'],
    ['2. Left sides', 'AB → C', 'A is extraneous: B⁺ = BC already contains C', 'B → C'],
    ['2. Left sides', 'AC → D', 'C is extraneous: A⁺ = ABCD already contains D', 'A → D'],
    ['2. Left sides', 'B → C', 'already in the list', 'dropped'],
    ['3. Redundant', 'A → C', 'without it, A⁺ = ABCD still contains C', 'removed'],
  ]);
});

test('minimal cover: textbook examples (Silberschatz et al., Elmasri & Navathe)', () => {
  assert.equal(cover('ABC', 'A -> BC\nB -> C\nA -> B\nAB -> C'), 'A → B, B → C');
  assert.equal(cover('ABD', 'B -> A\nD -> A\nAB -> D'), 'D → A, B → D');
  assert.equal(cover('ABCDE', 'A -> BC\nCD -> E\nB -> D\nE -> A'), 'A → B, A → C, CD → E, B → D, E → A');
  assert.equal(cover('ABC', 'AB -> A\nA -> A'), '∅');
  assert.equal(cover('ABC', 'A -> A B'), 'A → B');
  assert.equal(cover('ABC', 'A -> B\nA -> B'), 'A → B');
});

test('minimal cover: an already minimal set says so, and the order of the attributes decides which is dropped', () => {
  const out = ok('fd-minimal-cover-decomposition', fd({ attrs: 'JKL', fds: 'JK -> L\nL -> K' }));
  assert.deepEqual(out.table.rows, [['–', 'every dependency', 'nothing to change', 'the given set is already a minimal cover']]);
  assert.equal(out.rows.find((x) => x.label === 'Candidate keys').value, '{ JK }, { JL }');
  assert.equal(out.rows.find((x) => x.label === 'Highest normal form (assuming 1NF)').value, '3NF');
  assert.equal(cover('ABC', 'AB -> C\nA -> B\nB -> A'), 'B → C, A → B, B → A');
  assert.equal(cover('BAC', 'AB -> C\nA -> B\nB -> A'), 'A → C, A → B, B → A');
});

test('minimal cover: a very long working table is cut to 200 rows and says so', () => {
  const L = 'ABCDEFGHIJKL';
  const growing = [...L].map((c, i) => `${L.slice(0, i + 1)} -> ${L.slice(i + 1) || 'A'}`);
  const fds = [...growing, ...[...L].map((c) => `${c} -> ${L.replace(c, '')}`)].join('\n');
  const out = ok('fd-minimal-cover-decomposition', fd({ attrs: L, fds }));
  assert.equal(out.table.rows.length, 200);
  assert.equal(out.table.caption, 'Working, the first 200 of 429 changes');
});

test('3NF synthesis: the default gives R1(A, B, D) and R2(B, C), lossless and dependency preserving', () => {
  const out = ok('fd-minimal-cover-decomposition', { mode: '3nf' });
  const r = Object.fromEntries(out.rows.map((x) => [x.label, x.value]));
  assert.equal(r['3NF relations'], 'R1(A, B, D) · R2(B, C)');
  assert.equal(r['Minimal cover used'], 'A → BD, B → C');
  assert.equal(r['Key relation'], 'Not needed');
  assert.equal(r['Lossless join'], 'Yes');
  assert.equal(r['Dependencies preserved'], 'Yes');
  assert.deepEqual(out.table.rows, [
    ['R1(A, B, D)', '{ A }', 'A → BD', 'left side A'],
    ['R2(B, C)', '{ B }', 'B → C', 'left side B'],
  ]);
});

test('3NF synthesis: a key relation is added when no relation holds a key; contained relations are dropped', () => {
  const r = rows('fd-minimal-cover-decomposition', { mode: '3nf', attrs: 'ABCD', fds: 'A -> B' });
  assert.equal(r['3NF relations'], 'R1(A, B) · R2(A, C, D)');
  assert.equal(r['Key relation'], 'Added: R2(A, C, D)');
  assert.equal(r['Lossless join'], 'Yes');
  assert.deepEqual(ok('fd-minimal-cover-decomposition', { mode: '3nf', attrs: 'ABCD', fds: 'A -> B' }).table.rows[1], ['R2(A, C, D)', '{ ACD }', '∅', 'a candidate key of the whole relation']);
  assert.equal(relations('3nf', 'ABCD', 'A -> B\nA -> C\nA -> D', '3NF relations'), 'R1(A, B, C, D)');
  assert.equal(relations('3nf', 'ABC', 'AB -> C\nC -> B', '3NF relations'), 'R1(A, B, C)');
  assert.equal(relations('3nf', 'ABC', 'A -> A', '3NF relations'), 'R1(A, B, C)');
  assert.match(ok('fd-minimal-cover-decomposition', { mode: '3nf', attrs: 'ABC', fds: 'AB -> C\nC -> B' }).note, /dropped here: BC/);
});

test('BCNF: R(J, K, L) with JK → L and L → K splits on L → K and loses JK → L (Silberschatz et al.)', () => {
  const out = ok('fd-minimal-cover-decomposition', { mode: 'bcnf', attrs: 'JKL', fds: 'JK -> L\nL -> K' });
  const r = Object.fromEntries(out.rows.map((x) => [x.label, x.value]));
  assert.equal(r['BCNF relations'], 'R1(K, L) · R2(J, L)');
  assert.equal(r['Lossless join'], 'Yes');
  assert.equal(r['Dependencies preserved'], 'No');
  assert.equal(out.rows.find((x) => x.label === 'Dependencies preserved').hint, 'lost: JK → L');
  assert.equal(r['Split 1'], 'JKL on L → K');
  assert.deepEqual(out.table.rows, [['R1(K, L)', '{ L }', 'L → K'], ['R2(J, L)', '{ JL }', '∅']]);
  const t = rows('fd-minimal-cover-decomposition', { mode: '3nf', attrs: 'JKL', fds: 'JK -> L\nL -> K' });
  assert.equal(t['3NF relations'], 'R1(J, K, L)');
  assert.equal(t['Dependencies preserved'], 'Yes');
});

test('BCNF: the default splits ABCD on B → C into BC and ABD, which keeps every dependency', () => {
  const r = rows('fd-minimal-cover-decomposition', { mode: 'bcnf' });
  assert.equal(r['BCNF relations'], 'R1(B, C) · R2(A, B, D)');
  assert.equal(r['Split 1'], 'ABCD on B → C');
  assert.equal(r['Dependencies preserved'], 'Yes');
  assert.equal(r['Lossless join'], 'Yes');
  assert.equal(relations('bcnf', 'ABC', 'A -> B\nB -> C\nC -> A', 'BCNF relations'), 'R1(A, B, C)');
  assert.equal(Object.keys(rows('fd-minimal-cover-decomposition', { mode: 'bcnf', attrs: 'AB', fds: 'A -> B' })).includes('Split 1'), false);
  assert.equal(relations('bcnf', 'ABCDE', 'A -> B\nB -> C\nC -> D\nD -> E', 'BCNF relations'), 'R1(D, E) · R2(C, D) · R3(B, C) · R4(A, B)');
});

test('BCNF: attribute sets are tried in the order of the typed left sides, then smaller sets first', () => {
  const first = relations('bcnf', 'ABCD', 'A -> B\nC -> D', 'BCNF relations');
  const second = relations('bcnf', 'ABCD', 'C -> D\nA -> B', 'BCNF relations');
  assert.equal(first, 'R1(A, B) · R2(C, D) · R3(A, C)');
  assert.equal(second, 'R1(C, D) · R2(A, B) · R3(A, C)');
});

test('check a decomposition: ABD and BC are lossless and keep every dependency (chase table)', () => {
  const out = ok('fd-minimal-cover-decomposition', { mode: 'check' });
  const r = Object.fromEntries(out.rows.map((x) => [x.label, x.value]));
  assert.equal(r['Lossless join'], 'Yes');
  assert.equal(r['Dependencies preserved'], 'Yes');
  assert.equal(r['Every relation in BCNF'], 'Yes');
  assert.equal(r['A → BC'], 'Preserved');
  assert.equal(r['Chase step 1'], 'B → C: R1, R2 agree on B, so b13 becomes a3');
  assert.deepEqual(out.table.head, ['Relation', 'A', 'B', 'C', 'D']);
  assert.deepEqual(out.table.rows, [['R1(A, B, D)', 'a1', 'a2', 'a3', 'a4'], ['R2(B, C)', 'b21', 'a2', 'a3', 'b24']]);
});

test('check a decomposition: lossy and dependency-losing examples', () => {
  const lossy = ok('fd-minimal-cover-decomposition', { mode: 'check', attrs: 'ABC', fds: 'A -> B', decomp: 'AB\nBC' });
  assert.equal(lossy.rows[0].value, 'No');
  assert.match(lossy.rows[0].hint, /no row of the chase tableau becomes all distinguished symbols/);
  assert.deepEqual(lossy.table.rows, [['R1(A, B)', 'a1', 'a2', 'b13'], ['R2(B, C)', 'b21', 'a2', 'a3']]);
  assert.equal(rows('fd-minimal-cover-decomposition', { mode: 'check', attrs: 'ABC', fds: 'A -> B', decomp: 'AB\nAC' })['Lossless join'], 'Yes');
  const lost = rows('fd-minimal-cover-decomposition', { mode: 'check', attrs: 'JKL', fds: 'JK -> L\nL -> K', decomp: 'KL\nJL' });
  assert.equal(lost['Dependencies preserved'], 'No');
  assert.equal(lost['JK → L'], 'Not preserved');
  assert.equal(lost['L → K'], 'Preserved');
  const hint = ok('fd-minimal-cover-decomposition', { mode: 'check', attrs: 'JKL', fds: 'JK -> L\nL -> K', decomp: 'KL\nJL' }).rows.find((x) => x.label === 'JK → L').hint;
  assert.equal(hint, 'Z grows to JK, which lacks L');
});

test('check a decomposition: D → A is preserved through the cycle although no relation holds it (Ullman)', () => {
  const r = rows('fd-minimal-cover-decomposition', { mode: 'check', attrs: 'ABCD', fds: 'A -> B\nB -> C\nC -> D\nD -> A', decomp: 'AB\nBC\nCD' });
  assert.equal(r['D → A'], 'Preserved');
  assert.equal(r['Dependencies preserved'], 'Yes');
  assert.equal(r['Lossless join'], 'Yes');
});

test('check a decomposition: the classic five-relation chase and a BCNF violation', () => {
  const r = rows('fd-minimal-cover-decomposition', { mode: 'check', attrs: 'ABCDE', fds: 'A -> C\nB -> C\nC -> D\nDE -> C\nCE -> A', decomp: 'AD\nAB\nBE\nCDE\nAE' });
  assert.equal(r['Lossless join'], 'Yes');
  const bad = ok('fd-minimal-cover-decomposition', { mode: 'check', attrs: 'ABC', fds: 'A -> B\nB -> C', decomp: 'ABC' });
  assert.equal(bad.rows.find((x) => x.label === 'Every relation in BCNF').value, 'No');
  assert.match(bad.rows.find((x) => x.label === 'Every relation in BCNF').hint, /^R1\(A, B, C\): B → C holds there, but B is not a key of it$/);
  assert.equal(bad.rows[0].value, 'Yes');
});

test('equivalence: the default sets are equivalent; F = {A→B, B→C} and G = {A→B, A→C} are not', () => {
  const out = ok('fd-minimal-cover-decomposition', { mode: 'equiv' });
  const r = Object.fromEntries(out.rows.map((x) => [x.label, x.value]));
  assert.equal(r.Equivalent, 'Yes');
  assert.equal(r['Minimal cover of G'], 'A → B, B → C, A → D');
  assert.deepEqual(out.table.head, ['Set', 'Dependency', 'Left side closed under the other set', 'Implied?']);
  assert.equal(out.table.rows.length, 8);
  assert.deepEqual(out.table.rows[3], ['F', 'AB → C', 'AB⁺ = ABCD', 'Yes']);
  const no = ok('fd-minimal-cover-decomposition', { mode: 'equiv', attrs: 'ABC', fds: 'A -> B\nB -> C', fds2: 'A -> B\nA -> C' });
  const n = Object.fromEntries(no.rows.map((x) => [x.label, x.value]));
  assert.equal(n.Equivalent, 'No');
  assert.equal(n['F covers G'], 'Yes');
  assert.equal(n['G covers F'], 'No');
  assert.equal(no.rows.find((x) => x.label === 'G covers F').hint, 'not implied by G: B → C');
  assert.deepEqual(no.table.rows.filter((q) => q[3] === 'No'), [['F', 'B → C', 'B⁺ = B', 'No']]);
});

test('multi-letter attribute names work in every task', () => {
  const g = { attrs: 'Emp, Dept, Mgr', fds: 'Emp -> Dept\nDept -> Mgr' };
  assert.equal(rows('fd-minimal-cover-decomposition', { mode: '3nf', ...g })['3NF relations'], 'R1(Emp, Dept) · R2(Dept, Mgr)');
  assert.equal(rows('fd-minimal-cover-decomposition', { mode: 'min', ...g })['Minimal cover'], 'Emp → Dept, Dept → Mgr');
  assert.equal(rows('fd-minimal-cover-decomposition', { mode: 'check', ...g, decomp: 'R1(Emp, Dept)\nDept, Mgr' })['Lossless join'], 'Yes');
  assert.equal(rows('fd-minimal-cover-decomposition', { mode: 'bcnf', ...g })['BCNF relations'], 'R1(Dept, Mgr) · R2(Emp, Dept)');
  const odd = { attrs: '__proto__, constructor, toString', fds: '__proto__ -> constructor\nconstructor -> toString' };
  assert.equal(rows('fd-minimal-cover-decomposition', { mode: '3nf', ...odd })['3NF relations'], 'R1(__proto__, constructor) · R2(constructor, toString)');
  assert.equal(ll1('S -> constructor __proto__ toString')['FIRST(S)'], '{ constructor }');
});

test('fd-minimal-cover-decomposition: input errors', () => {
  const id = 'fd-minimal-cover-decomposition';
  fails(id, { fds: 'A -> Z' }, /unknown attribute "Z"/);
  fails(id, { fds: 'A B' }, /FD line 1: write it as/);
  fails(id, { attrs: 'ABCDEFGHIJKLM', fds: 'A -> B' }, /At most 12 attributes/);
  fails(id, { fds: Array.from({ length: 31 }, () => 'A -> B').join('\n') }, /At most 30 functional dependencies/);
  fails(id, { mode: 'check', decomp: 'AB\nBC' }, /every attribute must be in some relation \(missing D\)/);
  fails(id, { mode: 'check', decomp: 'ABX\nBCD' }, /Relation 1: unknown attribute "X"/);
  fails(id, { mode: 'check', decomp: '' }, /enter one relation per line/);
  fails(id, { mode: 'check', decomp: 'R1()\nABCD' }, /Relation 1: list its attributes/);
  fails(id, { mode: 'check', decomp: Array.from({ length: 21 }, () => 'ABCD').join('\n') }, /at most 20 relations/);
  fails(id, { mode: 'equiv', fds2: '' }, /Second set \(G\): enter at least one dependency/);
  fails(id, { mode: 'equiv', fds2: 'A -> Q' }, /Second set \(G\): FD line 1: unknown attribute "Q"/);
  assert.ok(calc(id, { mode: 'min', decomp: 'junk', fds2: 'junk' }).ok);
});

// Independent brute-force versions of the definitions, used to check the algorithms on random dependency sets.
const naiveClosure = (x, fds) => {
  let c = x;
  for (let changed = true; changed;) {
    changed = false;
    for (const f of fds) {
      if ((f.lhs & ~c) === 0 && (f.rhs & ~c) !== 0) {
        c |= f.rhs;
        changed = true;
      }
    }
  }
  return c;
};
const subsets = (q) => {
  const out = [];
  for (let s = q; s; s = (s - 1) & q) out.push(s);
  return out;
};
const isSuper = (x, q, fds) => (naiveClosure(x, fds) & q) === q;
const naiveKeys = (q, fds) => subsets(q).filter((x) => isSuper(x, q, fds) && !subsets(x).some((y) => y !== x && isSuper(y, q, fds)));
const inBcnf = (q, fds) => subsets(q).every((x) => {
  const c = naiveClosure(x, fds) & q;
  return c === x || c === q;
});
const in3nf = (q, fds) => {
  const prime = naiveKeys(q, fds).reduce((a, k) => a | k, 0);
  return subsets(q).every((x) => {
    const extra = naiveClosure(x, fds) & q & ~x;
    return !extra || isSuper(x, q, fds) || (extra & ~prime) === 0;
  });
};
const popcount = (m) => subsets(m).filter((s) => (s & (s - 1)) === 0).length;
const randomRelation = (rand, n) => {
  const all = (1 << n) - 1;
  const pick = () => 1 + Math.floor(rand() * all);
  const fds = Array.from({ length: 1 + Math.floor(rand() * 5) }, () => ({ lhs: pick(), rhs: pick() }));
  return { attrs: 'ABCDEFGH'.slice(0, n).split(''), fds, all, multi: false };
};

test('minimal cover (random sets): equivalent to F, one attribute on the right, nothing extraneous, nothing redundant', () => {
  const rand = seeded(2024);
  for (let t = 0; t < 400; t++) {
    const rel = randomRelation(rand, 3 + (t % 3));
    const { cover: c } = minimalCover(rel.fds);
    for (const x of subsets(rel.all)) assert.equal(naiveClosure(x, c), naiveClosure(x, rel.fds), `closure of ${x} differs in ${JSON.stringify(rel.fds)}`);
    for (const f of c) {
      assert.equal(popcount(f.rhs), 1);
      assert.equal(f.rhs & f.lhs, 0);
      for (const b of subsets(f.lhs).filter((s) => popcount(s) === 1 && s !== f.lhs)) assert.equal(naiveClosure(f.lhs & ~b, c) & f.rhs, 0, `extraneous attribute in ${JSON.stringify(c)}`);
      assert.equal(naiveClosure(f.lhs, c.filter((g) => g !== f)) & f.rhs, 0, `redundant FD in ${JSON.stringify(c)}`);
    }
  }
});

test('3NF synthesis (random sets): every relation in 3NF, lossless, dependency preserving, all attributes covered', () => {
  const rand = seeded(77);
  for (let t = 0; t < 300; t++) {
    const rel = randomRelation(rand, 3 + (t % 3));
    const s = synthesise3nf(rel, minimalCover(rel.fds).cover);
    const parts = s.relations.map((r) => r.attrs);
    assert.equal(parts.reduce((a, p) => a | p, 0), rel.all);
    for (const p of parts) assert.ok(in3nf(p, rel.fds), `relation ${p} is not in 3NF for ${JSON.stringify(rel.fds)}`);
    for (const [i, p] of parts.entries()) assert.ok(!parts.some((o, j) => j !== i && (p & ~o) === 0), 'a relation lies inside another');
    assert.ok(chase(rel, parts).lossless, `lossy 3NF synthesis for ${JSON.stringify(rel.fds)}`);
    assert.ok(preservation(rel.fds, parts).every((x) => x.preserved), `3NF synthesis lost a dependency of ${JSON.stringify(rel.fds)}`);
  }
});

test('BCNF decomposition (random sets): every relation in BCNF and the join is lossless', () => {
  const rand = seeded(31);
  for (let t = 0; t < 300; t++) {
    const rel = randomRelation(rand, 3 + (t % 4));
    const d = decomposeBcnf(rel);
    assert.equal(d.relations.reduce((a, p) => a | p, 0), rel.all);
    for (const p of d.relations) assert.ok(inBcnf(p, rel.fds), `relation ${p} is not in BCNF for ${JSON.stringify(rel.fds)}`);
    assert.ok(chase(rel, d.relations).lossless, `lossy BCNF decomposition for ${JSON.stringify(rel.fds)}`);
    for (const p of d.relations) assert.equal(violation(p, rel.fds), null);
    assert.equal(d.splits.length, d.relations.length - 1);
  }
});

test('chase (random sets): agrees with the two-relation criterion (R₁ ∩ R₂)⁺ ⊇ R₁ or R₂', () => {
  const rand = seeded(5);
  let lossy = 0;
  for (let t = 0; t < 500; t++) {
    const rel = randomRelation(rand, 3 + (t % 3));
    let a;
    let b;
    do {
      a = 1 + Math.floor(rand() * rel.all);
      b = 1 + Math.floor(rand() * rel.all);
    } while ((a | b) !== rel.all);
    const common = naiveClosure(a & b, rel.fds);
    const expected = (a & ~common) === 0 || (b & ~common) === 0;
    assert.equal(chase(rel, [a, b]).lossless, expected, `${a} ${b} for ${JSON.stringify(rel.fds)}`);
    if (!expected) lossy++;
  }
  assert.ok(lossy > 50);
});

test('preservation (random sets): Ullman’s test equals closure under the projected dependencies', () => {
  const rand = seeded(909);
  let lost = 0;
  for (let t = 0; t < 300; t++) {
    const rel = randomRelation(rand, 4 + (t % 2));
    const parts = Array.from({ length: 2 + (t % 2) }, () => 1 + Math.floor(rand() * rel.all));
    const projected = parts.flatMap((p) => subsets(p).map((x) => ({ lhs: x, rhs: naiveClosure(x, rel.fds) & p })));
    const got = preservation(rel.fds, parts);
    for (const x of got) {
      const expected = (x.fd.rhs & ~naiveClosure(x.fd.lhs, projected)) === 0;
      assert.equal(x.preserved, expected, `${JSON.stringify(x.fd)} for ${JSON.stringify(parts)}`);
      if (!expected) lost++;
    }
  }
  assert.ok(lost > 30);
});

test('equivalence (random sets): impliedBy agrees with comparing every closure', () => {
  const rand = seeded(64);
  let same = 0;
  for (let t = 0; t < 300; t++) {
    const f = randomRelation(rand, 4);
    const g = t % 3 ? minimalCover(f.fds).cover : randomRelation(rand, 4).fds;
    const covers = (x, y) => impliedBy(x, y).every((r) => r.implied);
    const byClosure = subsets(f.all).every((x) => naiveClosure(x, f.fds) === naiveClosure(x, g));
    assert.equal(covers(f.fds, g) && covers(g, f.fds), byClosure);
    if (byClosure) same++;
  }
  assert.ok(same > 150);
});

test('fd lib: names, merging, key search inside a part, tableau symbols and decomposition parsing', () => {
  const rel = parseRelation('ABCD', 'A -> B\nB -> C');
  assert.deepEqual(mergeLeft([{ lhs: 1, rhs: 2 }, { lhs: 1, rhs: 4 }, { lhs: 2, rhs: 4 }]), [{ lhs: 1, rhs: 6 }, { lhs: 2, rhs: 4 }]);
  assert.deepEqual(keysWithin(0b0111, rel.fds), [0b0001]);
  assert.deepEqual(keysWithin(0b1100, rel.fds), [0b1100]);
  assert.equal(cellName(0, 2), 'a3');
  assert.equal(cellName(2, 3), 'b24');
  assert.equal(cellName(10, 0), 'b10,1');
  assert.equal(cellName(3, 9), 'b3,10');
  assert.deepEqual(parseDecomposition(rel, 'R1(A, B)\nB C\nCD'), [3, 6, 12]);
  assert.deepEqual(parseDecomposition(rel, 'ABCD'), [15]);
});
