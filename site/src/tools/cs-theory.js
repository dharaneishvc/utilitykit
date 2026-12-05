// Machine learning, theory of computation, compiler design, database theory and software-engineering tools. Logic lives in lib/cs-theory-*.js.

import { fail, round, UserError } from '../core/kit.js';
import { N, I, T, TA, S } from '../lib/inputs.js';
import { fnOf } from '../lib/math-expr.js';
import {
  sampleRows, parsePoints, startCentroids, kmeans, pointText, countText, parseCsv, buildTree, outline,
  descend, parseXY, leastSquares, fitLine,
} from '../lib/cs-theory-ml.js';
import {
  parseNfa, splitWord, simulate, subsetDfa, isDeterministic, dfaOf, minimise, setName, epsClosures, dfaRows, DEAD,
} from '../lib/cs-theory-automata.js';
import {
  END, parseGrammar, analyse, predictiveParse, showProd, setText, tableRows, parseInput,
} from '../lib/cs-theory-grammar.js';
import { parseRelation, normalForm, showSet } from '../lib/cs-theory.js';
import {
  fdText, fdList, relText, keyList, mergeLeft, fdsWithin, minimalCover, keysWithin, synthesise3nf, violation, decomposeBcnf, cellName, chase,
  preservation, impliedBy, parseDecomposition,
} from '../lib/cs-theory-fd.js';
import { MODES, cocomo } from '../lib/cs-theory-cocomo.js';

const AI = 'AI and machine learning';
const TOC = 'Theory of computation';
const COMPILER = 'Compiler design';
const DB = 'Databases';
const SE = 'Software engineering';

const ROW_CAP = 200;
const sig = (x, digits = 7) => Number(x.toPrecision(digits));

const KMEANS_POINTS = '2,10\n2,5\n8,4\n5,8\n7,5\n6,4\n1,2\n4,9';
const PLAY_TENNIS = `Outlook,Temperature,Humidity,Wind,Play
Sunny,Hot,High,Weak,No
Sunny,Hot,High,Strong,No
Overcast,Hot,High,Weak,Yes
Rain,Mild,High,Weak,Yes
Rain,Cool,Normal,Weak,Yes
Rain,Cool,Normal,Strong,No
Overcast,Cool,Normal,Strong,Yes
Sunny,Mild,High,Weak,No
Sunny,Cool,Normal,Weak,Yes
Rain,Mild,Normal,Weak,Yes
Sunny,Mild,Normal,Strong,Yes
Overcast,Mild,High,Strong,Yes
Overcast,Hot,Normal,Weak,Yes
Rain,Mild,High,Strong,No`;

const IMPURITY = {
  entropy: { name: 'entropy', weighted: 'Weighted entropy', gain: 'Information gain' },
  gini: { name: 'Gini index', weighted: 'Weighted Gini', gain: 'Gini reduction' },
  ratio: { name: 'entropy', weighted: 'Weighted entropy', gain: 'Information gain' },
};
const TREE_ROWS = 60;

const DESCENT_STATUS = {
  converged: 'Converged: the gradient is within the tolerance',
  diverging: 'Diverging: lower the learning rate',
  undefined: 'f(x) has no value beyond this point: lower the learning rate or change x₀',
  limit: 'Not converged yet: raise the steps (epochs) or the learning rate',
};

const FD_STAGE = { 1: '1. Right sides', 2: '2. Left sides', 3: '3. Redundant' };
const CHASE_ROWS = 10;
const yes = (b) => (b ? 'Yes' : 'No');
const times = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Working and result of one change made while building the minimal cover. */
function coverStep(rel, s) {
  const set = (m) => showSet(rel, m);
  if (s.kind === 'split') {
    const dropped = (s.fd.rhs & ~s.fd.lhs) !== s.fd.rhs;
    return [`one attribute on each right side${dropped ? ', without those already on the left' : ''}`, s.into.length ? fdList(rel, s.into) : 'nothing left: the dependency is trivial'];
  }
  if (s.kind === 'repeat') return ['already in the list', 'dropped'];
  if (s.kind === 'extraneous') return [`${set(s.attr)} is extraneous: ${set(s.fd.lhs & ~s.attr)}⁺ = ${set(s.closure)} already contains ${set(s.fd.rhs)}`, fdText(rel, s.result)];
  return [`without it, ${set(s.fd.lhs)}⁺ = ${set(s.closure)} still contains ${set(s.fd.rhs)}`, 'removed'];
}

const coverTable = (rel, steps) => ({
  caption: steps.length > ROW_CAP ? `Working, the first ${ROW_CAP} of ${steps.length} changes` : 'Working, one row per change',
  head: ['Step', 'Dependency', 'Working', 'Result'],
  rows: steps.length ? steps.slice(0, ROW_CAP).map((s) => [FD_STAGE[s.stage], fdText(rel, s.fd), ...coverStep(rel, s)]) : [['–', 'every dependency', 'nothing to change', 'the given set is already a minimal cover']],
});

const relationList = (rel, parts) => parts.map((m, i) => relText(rel, i, m)).join(' · ');

/** Relations with their candidate keys and the cover dependencies that lie inside them; `built` adds an origin column. */
const relationTable = (rel, parts, cover, built) => ({
  caption: 'Relations',
  head: ['Relation', 'Candidate keys', 'Dependencies inside it', ...(built ? ['Built from'] : [])],
  rows: parts.map((m, i) => [relText(rel, i, m), keyList(rel, keysWithin(m, rel.fds)), fdList(rel, mergeLeft(fdsWithin(cover, m))), ...(built ? [built[i]] : [])]),
});

/** Lossless-join (chase) and dependency-preservation verdicts for a decomposition, with the working. */
function decompositionVerdict(rel, parts) {
  const c = chase(rel, parts);
  const p = preservation(rel.fds, parts);
  const lost = p.filter((x) => !x.preserved);
  const win = c.tableau.findIndex((row) => row.every((v) => v === 0));
  return {
    c,
    p,
    rows: [
      { label: 'Lossless join', value: yes(c.lossless), hint: c.lossless ? `the chase turns row R${win + 1} into all distinguished symbols` : 'no row of the chase tableau becomes all distinguished symbols' },
      { label: 'Dependencies preserved', value: yes(!lost.length), hint: lost.length ? `lost: ${fdList(rel, lost.map((x) => x.fd))}` : `all ${times(p.length, 'given dependency', 'given dependencies')}` },
    ],
  };
}

function checkView(rel, parts) {
  const { c, p, rows } = decompositionVerdict(rel, parts);
  const set = (m) => showSet(rel, m);
  const bad = parts.map((m, i) => ({ m, i, v: violation(m, rel.fds) })).find((x) => x.v);
  return {
    rows: [
      ...rows,
      {
        label: 'Every relation in BCNF',
        value: yes(!bad),
        hint: bad ? `${relText(rel, bad.i, bad.m)}: ${set(bad.v.x)} → ${set(bad.v.c & ~bad.v.x)} holds there, but ${set(bad.v.x)} is not a key of it` : 'no left side inside a relation determines part of it without determining all of it',
      },
      ...p.map((x) => ({ label: fdText(rel, x.fd), value: x.preserved ? 'Preserved' : 'Not preserved', hint: `Z grows to ${set(x.z)}${x.preserved ? '' : `, which lacks ${set(x.fd.rhs & ~x.z)}`}` })),
      ...c.steps.slice(0, CHASE_ROWS).map((s, k) => ({
        label: `Chase step ${k + 1}`,
        value: `${fdText(rel, s.fd)}: ${s.rows.map((r) => `R${r + 1}`).join(', ')} agree on ${set(s.fd.lhs)}, so ${cellName(s.from, s.col)} becomes ${cellName(s.to, s.col)}`,
      })),
    ],
    table: {
      caption: 'Tableau after the chase: aⱼ is the distinguished symbol of column j, bᵢⱼ comes from row i',
      head: ['Relation', ...rel.attrs],
      rows: parts.map((m, i) => [relText(rel, i, m), ...c.tableau[i].map(cellName)]),
    },
    note: [
      c.steps.length > CHASE_ROWS && `Only the first ${CHASE_ROWS} of ${c.steps.length} chase steps are listed.`,
      'Lossless join: chase the tableau with the dependencies; the join is lossless when a row becomes all a’s. Dependency preservation: Ullman’s test, repeating Z ← Z ∪ ((Z ∩ Rᵢ)⁺ ∩ Rᵢ) for each dependency X → Y starting from Z = X.',
    ].filter(Boolean).join(' '),
  };
}

function equivalenceView(rel, g) {
  const set = (m) => showSet(rel, m);
  const forward = impliedBy(rel.fds, g);
  const back = impliedBy(g, rel.fds);
  const [fCovers, gCovers] = [forward.every((x) => x.implied), back.every((x) => x.implied)];
  const cell = (side, x) => [side, fdText(rel, x.fd), `${set(x.fd.lhs)}⁺ = ${set(x.closure)}`, yes(x.implied)];
  const missing = (xs) => fdList(rel, xs.filter((x) => !x.implied).map((x) => x.fd));
  return {
    rows: [
      { label: 'Equivalent', value: yes(fCovers && gCovers), hint: 'F and G are equivalent when each covers the other' },
      { label: 'F covers G', value: yes(fCovers), hint: fCovers ? 'every dependency of G follows from F' : `not implied by F: ${missing(forward)}` },
      { label: 'G covers F', value: yes(gCovers), hint: gCovers ? 'every dependency of F follows from G' : `not implied by G: ${missing(back)}` },
      { label: 'Minimal cover of F', value: fdList(rel, minimalCover(rel.fds).cover) },
      { label: 'Minimal cover of G', value: fdList(rel, minimalCover(g).cover) },
    ],
    table: {
      caption: 'Does each dependency follow from the other set?',
      head: ['Set', 'Dependency', 'Left side closed under the other set', 'Implied?'],
      rows: [...back.map((x) => cell('F', x)), ...forward.map((x) => cell('G', x))],
    },
    note: 'X → Y follows from a set of dependencies when Y lies inside the closure X⁺ computed with that set. Two minimal covers of equivalent sets can differ.',
  };
}

function bcnfView(rel, nf, cover) {
  const set = (m) => showSet(rel, m);
  const d = decomposeBcnf(rel);
  const { rows } = decompositionVerdict(rel, d.relations);
  return {
    rows: [
      { label: 'BCNF relations', value: relationList(rel, d.relations), hint: d.splits.length ? times(d.splits.length, 'split') : 'already in BCNF: no split needed' },
      { label: 'Candidate keys', value: keyList(rel, nf.keys) },
      ...rows,
      ...d.splits.slice(0, CHASE_ROWS).map((s, k) => ({ label: `Split ${k + 1}`, value: `${set(s.from)} on ${set(s.x)} → ${set(s.closure & ~s.x)}`, hint: `gives ${set(s.closure)} and ${set(s.rest)}` })),
    ],
    table: relationTable(rel, d.relations, cover),
    note: [
      d.splits.length > CHASE_ROWS && `Only the first ${CHASE_ROWS} of ${d.splits.length} splits are listed.`,
      'A BCNF decomposition is always lossless but can lose dependencies. The result depends on which violating X → Y is split first: this tool tries the left sides in the order you typed them, then every smaller attribute set first.',
    ].filter(Boolean).join(' '),
  };
}

function synthesisView(rel, nf, cover) {
  const s = synthesise3nf(rel, cover);
  const parts = s.relations.map((r) => r.attrs);
  const { rows } = decompositionVerdict(rel, parts);
  return {
    rows: [
      { label: '3NF relations', value: relationList(rel, parts), hint: times(parts.length, 'relation') },
      { label: 'Minimal cover used', value: fdList(rel, mergeLeft(cover)) },
      { label: 'Candidate keys', value: keyList(rel, nf.keys) },
      s.keyAdded
        ? { label: 'Key relation', value: `Added: ${relText(rel, parts.length - 1, s.keyAdded)}`, hint: 'no relation held a candidate key, so one was added' }
        : { label: 'Key relation', value: 'Not needed', hint: 'a relation already holds a candidate key' },
      ...rows,
    ],
    table: relationTable(rel, parts, cover, s.relations.map((r) => (r.left ? `left side ${showSet(rel, r.left)}` : 'a candidate key of the whole relation'))),
    note: `Bernstein’s synthesis: one relation per left side of the minimal cover, a key relation if none holds a key, then relations contained in another are dropped${s.dropped.length ? ` (dropped here: ${s.dropped.map((m) => showSet(rel, m)).join(', ')})` : ''}. The result is lossless and preserves every dependency.`,
  };
}

function coverView(rel, nf, cover, steps) {
  const merged = mergeLeft(cover);
  return {
    rows: [
      { label: 'Minimal cover', value: fdList(rel, cover), hint: `${times(cover.length, 'dependency', 'dependencies')} from ${rel.fds.length} given` },
      merged.length < cover.length && { label: 'Left sides merged (canonical cover)', value: fdList(rel, merged) },
      { label: 'Candidate keys', value: keyList(rel, nf.keys) },
      { label: 'Highest normal form (assuming 1NF)', value: nf.nf },
    ],
    table: coverTable(rel, steps),
    note: 'A minimal cover is not unique: this one follows the order of your dependencies and of the attributes.',
  };
}

/** The second FD set, read against the same attributes. */
function secondSet(attrs, text) {
  try {
    const g = parseRelation(attrs, text, { maxAttrs: 12, maxFds: 30 }).fds;
    if (!g.length) fail('enter at least one dependency, such as A -> B');
    return g;
  } catch (e) {
    if (e instanceof UserError) fail(`Second set (G): ${e.message}`);
    throw e;
  }
}

export default [
  {
    id: 'k-means-clustering', name: 'K-means clustering step by step', type: 'calc', group: AI,
    desc: 'k-means on a small point set: assignments, centroid updates and SSE per iteration, from your starting centroids to the final clusters.',
    keywords: ['k means clustering', 'kmeans calculator', 'centroid update', 'clustering example', 'euclidean distance clustering', 'unsupervised learning', 'k means step by step', 'data mining', 'machine learning', 'elbow method sse', 'cluster assignment', 'lloyd algorithm'],
    inputs: [
      TA('points', 'Points', KMEANS_POINTS, { maxLength: 4000, help: 'One point per line, 1 to 4 coordinates, up to 100 points' }),
      I('k', 'Number of clusters k', 3, { min: 1, max: 10, help: 'Must equal the number of typed centroids' }),
      S('init', 'Starting centroids', [['first', 'First k points'], ['typed', 'Centroids I type']], 'typed'),
      TA('centroids', 'Centroids', '2,10\n5,8\n1,2', { required: false, maxLength: 1000, help: 'One per line; used when you type the centroids' }),
      S('metric', 'Distance', [['euclidean', 'Euclidean'], ['squared', 'Squared Euclidean'], ['manhattan', 'Manhattan']]),
      I('maxIter', 'Iteration limit', 20, { min: 1, max: 100 }),
    ],
    compute({ points, k, init, centroids, metric, maxIter }) {
      const pts = parsePoints(points, 'Points');
      const start = startCentroids(pts, k, init, centroids);
      const { iterations: its, converged } = kmeans(pts, start, metric, maxIter);
      const last = its.at(-1);
      const shown = its.slice(0, Math.max(1, Math.floor((ROW_CAP - 1) / (pts.length + 1))));
      const empty = its.flatMap((it, i) => it.empty.map((j) => `cluster ${j + 1} in iteration ${i + 1}`));
      return {
        rows: [
          converged
            ? { label: 'Assignments stop changing at iteration', value: converged, fmt: 'int', hint: `iteration ${converged} repeats the assignment of iteration ${converged - 1}` }
            : { label: 'Iterations run', value: its.length, fmt: 'int', hint: 'the iteration limit was reached while points were still moving' },
          { label: 'Final SSE', value: round(last.sse, 6), hint: 'sum of squared distances to the cluster centroids' },
          ...last.next.map((c, j) => ({
            label: `Cluster ${j + 1}`,
            value: last.members[j].map(pointText).join(' · ') || 'empty',
            hint: `centroid ${pointText(c)}, ${last.members[j].length} point${last.members[j].length === 1 ? '' : 's'}`,
          })),
        ],
        table: {
          head: ['Iteration', 'Point', ...start.map((_, j) => `Distance to C${j + 1}`), 'Cluster'],
          rows: [
            [0, 'Starting centroids', ...start.map(pointText), ''],
            ...shown.flatMap((it, i) => [
              ...pts.map((p, r) => [i + 1, pointText(p), ...it.d[r].map((x) => round(x, 4)), `C${it.assign[r] + 1}`]),
              [i + 1, 'New centroids', ...it.next.map((c, j) => pointText(c) + (it.empty.includes(j) ? ' (empty, kept)' : '')), `SSE ${round(it.sse, 4)}`],
            ]),
          ],
        },
        note: [
          shown.length < its.length && `The table shows the first ${shown.length} of ${its.length} iterations.`,
          empty.length && `An empty cluster keeps its old centroid (${empty.join(', ')}).`,
          'The result depends on the starting centroids. SSE is always the sum of squared Euclidean distances to the cluster means; with Manhattan distance the centroid is still the mean, not the median.',
        ].filter(Boolean).join(' '),
      };
    },
    formula: 'Assign every point to its nearest centroid (ties go to the lower-numbered cluster), then move each centroid to the mean of its points. Repeat until the assignments stop changing.\nSSE = Σ ‖x − c‖², measured from each point to the updated centroid of its cluster.',
  },
  {
    id: 'decision-tree-id3', name: 'Decision tree (ID3) entropy and information gain', type: 'calc', group: AI,
    desc: 'Entropy, Gini and information gain of every attribute from a small table, the best split, and the full ID3 decision tree.',
    keywords: ['decision tree', 'id3 algorithm', 'information gain calculator', 'entropy calculator', 'gini index', 'gain ratio', 'play tennis example', 'decision tree calculator', 'machine learning', 'data mining', 'attribute selection', 'gate da'],
    inputs: [
      TA('data', 'Data (CSV with a header row)', PLAY_TENNIS, { maxLength: 30000, help: 'Up to 200 rows and 10 columns of categorical values' }),
      T('target', 'Target column', '', { required: false, maxLength: 100, placeholder: 'last column', help: 'The class to predict; blank means the last column' }),
      S('criterion', 'Split criterion', [['entropy', 'Entropy (information gain)'], ['gini', 'Gini index'], ['ratio', 'Gain ratio']]),
      I('maxDepth', 'Maximum depth', 4, { min: 1, max: 10 }),
    ],
    compute({ data, target, criterion, maxDepth }) {
      const d = parseCsv(data);
      const name = target.trim();
      const col = name ? d.cols.indexOf(name) : d.cols.length - 1;
      if (col < 0) fail(`Target column "${name.slice(0, 30)}" is not in the header: ${d.cols.join(', ').slice(0, 120)}`);
      const t = buildTree(d, col, criterion, maxDepth);
      const L = IMPURITY[criterion];
      const best = t.ranking[0];
      const nodes = outline(t.tree, d.cols);
      const ratio = criterion === 'ratio';
      return {
        rows: [
          { label: 'Best attribute at the root', value: d.cols[best.attr], hint: `${L.gain.toLowerCase()} ${round(ratio ? best.ratio : best.gain, 4)}${ratio ? ' (gain ratio)' : ''}` },
          { label: `Dataset ${L.name}`, value: round(t.impurity, 4), hint: countText(t.classes, t.counts) },
          { label: 'Training accuracy', value: round(t.accuracy * 100, 2), fmt: 'pct', hint: 'on the rows given, no pruning' },
          ...nodes.slice(0, TREE_ROWS).map(({ text, node }) => (node.kids
            ? { label: text, value: countText(t.classes, node.counts), hint: `split on ${d.cols[node.attr]} (gain ${round(node.gain, 3)})` }
            : { label: text, value: `→ ${node.label}`, hint: `${countText(t.classes, node.counts)} · ${node.why}` })),
        ],
        table: {
          head: ['Rank', 'Attribute', 'Values', L.weighted, L.gain, ...(ratio ? ['Split info', 'Gain ratio'] : [])],
          rows: t.ranking.map((s, i) => [i + 1, d.cols[s.attr], s.groups.size, round(s.weighted, 4), round(s.gain, 4), ...(ratio ? [round(s.info, 4), round(s.ratio, 4)] : [])]),
        },
        note: [
          nodes.length > TREE_ROWS && `Only the first ${TREE_ROWS} of ${nodes.length} tree nodes are listed.`,
          'Categorical attributes only: no numeric thresholds and no pruning. Ties go to the earlier column.',
        ].filter(Boolean).join(' '),
      };
    },
    formula: 'Entropy H(S) = −Σ pᵢ log₂ pᵢ; Gini = 1 − Σ pᵢ².\nGain(S, A) = H(S) − Σ (|Sᵥ| / |S|) · H(Sᵥ), summed over the values v of A.\nGain ratio = Gain ÷ SplitInfo, SplitInfo = −Σ (|Sᵥ| / |S|) log₂ (|Sᵥ| / |S|).\nID3 splits on the best attribute until a node is pure, no attribute is left or the depth limit is reached.',
  },
  {
    id: 'gradient-descent-trace', name: 'Gradient descent step by step', type: 'calc', group: AI,
    desc: 'Gradient descent on f(x) or on a linear-regression line (MSE): learning rate, momentum, step table, convergence or divergence.',
    keywords: ['gradient descent', 'gradient descent calculator', 'learning rate', 'steepest descent', 'cost function minimisation', 'linear regression gradient descent', 'momentum', 'convergence', 'local minimum', 'machine learning', 'optimisation', 'minimize function'],
    inputs: [
      S('mode', 'Problem', [['f', 'Minimise f(x)'], ['fit', 'Fit y = w·x + b by MSE']]),
      T('f', 'f(x)', 'x^2 - 4*x + 5', { maxLength: 200, help: 'Minimise mode. Use x, + − * / ^ and functions such as sin, exp, ln' }),
      N('x0', 'Starting x₀', 0, { help: 'Minimise mode' }),
      N('lr', 'Learning rate η', 0.1, { gt: 0, max: 10 }),
      N('momentum', 'Momentum β', 0, { min: 0, max: 0.99, help: '0 gives plain gradient descent' }),
      I('steps', 'Steps', 20, { min: 1, max: 500, help: 'Minimise mode' }),
      N('tol', 'Gradient tolerance', 1e-6, { min: 0, help: 'Stop when the gradient is this small' }),
      TA('data', 'Data (x, y per line)', '1,2\n2,4.1\n3,5.9\n4,8.2', { maxLength: 6000, help: 'Fit mode: 2 to 200 points' }),
      N('w0', 'Starting w', 0, { help: 'Fit mode' }),
      N('b0', 'Starting b', 0, { help: 'Fit mode' }),
      I('epochs', 'Epochs', 50, { min: 1, max: 2000, help: 'Fit mode' }),
    ],
    compute({ mode, f, x0, lr, momentum, steps, tol, data, w0, b0, epochs }) {
      if (mode === 'fit') {
        const pts = parseXY(data, 'Data');
        const r = fitLine(pts, w0, b0, lr, momentum, epochs, tol);
        const exact = leastSquares(pts);
        const last = r.rows.at(-1);
        return {
          rows: [
            { label: `Line after ${last.epoch} epoch${last.epoch === 1 ? '' : 's'}`, value: `y = ${sig(last.w, 6)}·x ${last.b < 0 ? '−' : '+'} ${sig(Math.abs(last.b), 6)}`, hint: DESCENT_STATUS[r.end] },
            { label: 'Slope w', value: sig(last.w) },
            { label: 'Intercept b', value: sig(last.b) },
            { label: 'MSE', value: sig(last.mse) },
            { label: 'Least-squares line (closed form)', value: `y = ${sig(exact.w, 6)}·x ${exact.b < 0 ? '−' : '+'} ${sig(Math.abs(exact.b), 6)}`, hint: `MSE ${sig(exact.mse)}` },
          ],
          table: {
            head: ['Epoch', 'w', 'b', 'MSE', 'Gradient size'],
            rows: sampleRows(r.rows, 60).map((q) => [q.epoch, sig(q.w), sig(q.b), sig(q.mse), sig(q.grad)]),
          },
          note: 'The table is sampled when there are many epochs. Gradients are ∂MSE/∂w = (2/n)Σ(w·x + b − y)·x and ∂MSE/∂b = (2/n)Σ(w·x + b − y).',
        };
      }
      const g = descend(fnOf(f, 'x'), x0, lr, momentum, steps, tol);
      const last = g.rows.at(-1);
      return {
        rows: [
          { label: 'Final x', value: sig(last.x, 8), hint: DESCENT_STATUS[g.end] },
          { label: 'f(x) there', value: sig(last.fx, 8) },
          { label: 'Slope f′(x) there', value: sig(last.grad, 6) },
          { label: 'Steps taken', value: g.rows.length - 1, fmt: 'int' },
        ],
        table: {
          head: ['Step', 'x', 'f(x)', 'f′(x)', 'Update Δx'],
          rows: sampleRows(g.rows, ROW_CAP).map((q) => [q.step, sig(q.x, 8), sig(q.fx, 8), sig(q.grad, 6), q.dx === null ? '–' : sig(q.dx, 6)]),
        },
        note: 'One variable only. The slope is a central difference with h = 10⁻⁶·max(1, |x|), so it is not exact for non-smooth functions; a different start can reach a different local minimum.',
      };
    },
    formula: 'Plain: x ← x − η·f′(x). With momentum: v ← β·v − η·f′(x), then x ← x + v.\nFit y = w·x + b: ∂MSE/∂w = (2/n)·Σ(w·xᵢ + b − yᵢ)·xᵢ, ∂MSE/∂b = (2/n)·Σ(w·xᵢ + b − yᵢ); both parameters move against their gradient.\nFor f(x) = x², plain descent converges when 0 < η < 1.',
  },
  {
    id: 'finite-automata-converter', name: 'NFA to DFA conversion and DFA minimisation', type: 'calc', group: TOC,
    desc: 'Run an NFA or ε-NFA, convert it to a DFA by subset construction, or minimise a DFA, with every step tabulated.',
    keywords: ['nfa to dfa', 'subset construction', 'epsilon nfa', 'epsilon closure', 'dfa minimization', 'minimal dfa', 'myhill nerode', 'table filling method', 'finite automata', 'toc', 'gate cs', 'automata theory'],
    inputs: [
      S('mode', 'Task', [['sim', 'Simulate NFA on a word'], ['dfa', 'NFA or ε-NFA to DFA'], ['min', 'Minimise a DFA']], 'dfa'),
      TA('trans', 'Transitions (state symbol target)', 'q0 0 q0,q1\nq0 1 q0\nq1 1 q2', { maxLength: 12000, help: 'One per line, several targets separated by commas; write ε as ε or eps. Up to 20 states' }),
      T('start', 'Start state', 'q0', { maxLength: 12 }),
      T('accept', 'Accepting states', 'q2', { maxLength: 300, help: 'Separate several with commas' }),
      T('word', 'Input word', '1001', { required: false, maxLength: 300, help: 'Simulate mode: characters, or symbols separated by spaces (up to 200)' }),
    ],
    compute({ mode, trans, start, accept, word }) {
      const nfa = parseNfa(trans, start, accept);
      if (mode === 'sim') {
        const symbols = splitWord(word);
        if (symbols.length > 200) fail('Input word: at most 200 symbols');
        const r = simulate(nfa, symbols);
        const last = r.sets.at(-1);
        return {
          rows: [
            { label: 'Result', value: r.accepted ? 'Accepted' : 'Rejected', hint: r.accepted ? 'the final set holds an accepting state' : last ? 'the final set has no accepting state' : 'no state is left to continue from' },
            { label: 'States after the last symbol', value: setName(nfa, last) },
            { label: 'Symbols read', value: symbols.length, fmt: 'int' },
          ],
          table: { head: ['Step', 'Symbol read', 'Set of states'], rows: r.sets.map((m, i) => [i, i ? symbols[i - 1] : '(start)', setName(nfa, m)]) },
          note: [
            r.unknown.length && `${r.unknown.join(', ')} ${r.unknown.length > 1 ? 'are' : 'is'} not in the alphabet {${nfa.alphabet.join(', ')}}, so the word is rejected.`,
            `Each set is closed under ε-moves${nfa.hasEps ? '' : ' (this automaton has none)'}; ${DEAD} means no state is left.`,
          ].filter(Boolean).join(' '),
        };
      }
      if (mode === 'min') {
        const dfa = isDeterministic(nfa) ? dfaOf(nfa) : subsetDfa(nfa);
        const m = minimise(dfa);
        const group = (g) => g.join(', ');
        return {
          rows: [
            { label: 'States in the minimal DFA', value: m.dfa.names.length, fmt: 'int', hint: `from ${dfa.names.length} state${dfa.names.length > 1 ? 's' : ''}` },
            { label: 'States saved', value: dfa.names.length - m.dfa.names.length, fmt: 'int' },
            { label: 'Unreachable states removed', value: m.unreachable.join(', ') || 'none' },
            ...m.rounds.map((r, i) => ({ label: i ? `Classes after round ${i}` : 'Round 0: split by acceptance', value: r.map(group).join('  |  ') })),
          ],
          table: { head: ['State', 'Merges', ...dfa.alphabet, 'Start / accepting'], rows: dfaRows(m.dfa, (i) => group(m.dfa.members[i])) },
          note: [
            !isDeterministic(nfa) && `The automaton is not deterministic, so it was first converted by subset construction (${dfa.names.length} states).`,
            dfa.addedDead && `A dead state ${DEAD} was added for the missing transitions.`,
            'Moore partition refinement: states stay together only while they agree on acceptance and on the class of every successor.',
          ].filter(Boolean).join(' '),
        };
      }
      const d = subsetDfa(nfa);
      const shown = d.names.length > ROW_CAP;
      return {
        rows: [
          { label: 'DFA states', value: d.names.length, fmt: 'int', hint: `subset construction from ${nfa.states.length} NFA states: only reachable subsets are built` },
          { label: 'Start state', value: d.names[0] },
          { label: 'Accepting states', value: d.names.filter((_, i) => d.accept[i]).join(' · ') || 'none' },
          { label: 'Alphabet', value: nfa.alphabet.join(', ') },
          ...(nfa.hasEps ? epsClosures(nfa).map((c, i) => ({ label: `ε-closure(${nfa.states[i]})`, value: c })) : []),
        ],
        table: { head: ['DFA state', ...nfa.alphabet, 'Start / accepting'], rows: dfaRows(d).slice(0, ROW_CAP) },
        note: [
          shown && `The table lists the first ${ROW_CAP} of ${d.names.length} DFA states.`,
          d.names.includes(DEAD) && `${DEAD} is the dead state: no NFA state can move there on that symbol.`,
          'A subset such as {q0,q1} is one DFA state; it accepts when it contains an NFA accepting state. At most 20 NFA states and 500 DFA states.',
        ].filter(Boolean).join(' '),
      };
    },
    formula: 'ε-closure(S) = every state reachable from S by ε-moves alone.\nSubset construction: start = ε-closure({q₀}); δ_D(S, a) = ε-closure(⋃ δ(q, a) for q in S); a subset is accepting when it holds an NFA accepting state.\nMoore minimisation: split {non-accepting, accepting} until the states of a class always reach the same classes; each final class is one state (Myhill–Nerode equivalence).',
  },
  {
    id: 'first-follow-ll1', name: 'FIRST, FOLLOW and LL(1) parsing table', type: 'calc', group: COMPILER,
    desc: 'FIRST and FOLLOW sets, nullable symbols, the LL(1) parsing table, conflicts and a predictive-parse trace for a context-free grammar.',
    keywords: ['first and follow', 'll1 parsing table', 'predictive parser', 'll(1) grammar checker', 'compiler design', 'parsing table', 'left recursion', 'nullable', 'cfg', 'syntax analysis', 'gate cs', 'first follow calculator'],
    inputs: [
      TA('grammar', 'Grammar', "E -> T E'\nE' -> + T E' | ε\nT -> F T'\nT' -> * F T' | ε\nF -> ( E ) | id", { maxLength: 4000, help: 'One left side per line, alternatives separated by |, symbols separated by spaces; ε, eps or # is empty. Up to 30 productions and 60 terminals' }),
      T('start', 'Start symbol', '', { required: false, maxLength: 20, placeholder: 'first left side' }),
      T('input', 'Input to parse', 'id + id * id', { required: false, maxLength: 600, help: 'Tokens separated by spaces, up to 60' }),
      S('view', 'Table to show', [['table', 'LL(1) parsing table'], ['trace', 'Parse trace of the input']]),
    ],
    compute({ grammar, start, input, view }) {
      const g = parseGrammar(grammar, start);
      const an = analyse(g);
      const tokens = parseInput(input);
      if (view === 'trace' && !tokens.length) fail('Enter an input to trace, with tokens separated by spaces, such as id + id * id');
      const parse = tokens.length ? predictiveParse(g, an, tokens) : null;
      const n = an.conflicts.length;
      return {
        rows: [
          { label: 'LL(1) grammar', value: n ? 'No' : 'Yes', hint: n ? `${n} conflict${n > 1 ? 's' : ''} in the parsing table` : 'no table cell holds two productions' },
          { label: 'Start symbol', value: g.start },
          { label: 'Nonterminals', value: g.nts.join(', ') },
          { label: 'Terminals', value: g.terminals.join(', ') || 'none' },
          { label: 'Nullable', value: g.nts.filter((x) => an.nullable.has(x)).join(', ') || 'none' },
          ...g.nts.map((x) => ({ label: `FIRST(${x})`, value: setText(g, an.first.get(x), an.nullable.has(x)) })),
          ...g.nts.map((x) => ({ label: `FOLLOW(${x})`, value: setText(g, an.follow.get(x)) })),
          ...an.conflicts.slice(0, 10).map((c) => ({ label: `Conflict in M[${c.nt}, ${c.a}]`, value: c.prods.map((i) => showProd(g, i)).join('  |  ') })),
          ...(an.leftRecursive.length ? [{
            label: 'Left recursion',
            value: an.leftRecursive.map((r) => (r.direct ? r.nt : `${r.nt} (indirect)`)).join(', '),
            hint: 'a predictive parser loops on it: remove it before building the table',
          }] : []),
          ...(an.commonPrefix.length ? [{
            label: 'Common prefix',
            value: an.commonPrefix.map((c) => `${c.nt} on ${c.symbol}`).join(', '),
            hint: 'two alternatives start with the same symbol: left-factor the grammar so the table cell holds one production',
          }] : []),
          ...(parse ? [{
            label: 'Parse of the input',
            value: parse.accepted ? 'Accepted' : parse.stopped ? 'Stopped' : 'Rejected',
            hint: `${parse.steps.length} step${parse.steps.length > 1 ? 's' : ''}; last: ${parse.steps.at(-1).action}`,
          }] : []),
        ],
        table: view === 'trace'
          ? { head: ['Step', 'Stack (top first)', 'Input', 'Action'], rows: parse.steps.map((s, i) => [i + 1, s.stack, s.input, s.action]) }
          : { head: ['Nonterminal', ...g.terminals, END], rows: tableRows(g, an) },
        note: [
          n > 10 && `Only the first 10 of ${n} conflicts are listed.`,
          'Every symbol without a production counts as a terminal. Left recursion and common prefixes are reported, not removed. ⚠ marks a table cell with more than one production.',
        ].filter(Boolean).join(' '),
      };
    },
    formula: 'A is nullable when some production A → X₁…Xₖ has every Xᵢ nullable (an empty right side counts).\nFIRST(X): add FIRST(X₁); if X₁ is nullable add FIRST(X₂), and so on; ε ∈ FIRST(A) when A is nullable.\nFOLLOW(start) ∋ $. For A → αBβ: FOLLOW(B) ⊇ FIRST(β) − ε, and FOLLOW(B) ⊇ FOLLOW(A) when β is nullable.\nM[A, a] gets A → α for every a in FIRST(α), and for every a in FOLLOW(A) when α is nullable. A cell with two productions is a conflict, so the grammar is not LL(1).',
  },
  {
    id: 'fd-minimal-cover-decomposition', name: 'Minimal cover and normal-form decomposition', type: 'calc', group: DB,
    desc: 'Minimal (canonical) cover of functional dependencies, lossless-join and dependency-preservation tests, and 3NF or BCNF decomposition.',
    keywords: ['minimal cover', 'canonical cover', '3nf decomposition', 'bcnf decomposition', 'lossless join test', 'dependency preserving', 'chase test', 'equivalence of functional dependencies', 'normalization steps', 'dbms', 'gate cs', 'synthesis algorithm'],
    inputs: [
      S('mode', 'Task', [['min', 'Minimal cover'], ['3nf', '3NF synthesis'], ['bcnf', 'BCNF decomposition'], ['check', 'Check a given decomposition'], ['equiv', 'Equivalence of two FD sets']]),
      T('attrs', 'Relation attributes', 'ABCD', { maxLength: 300, help: 'Single letters (ABCD) or names separated by commas or spaces; up to 12' }),
      TA('fds', 'Functional dependencies (F)', 'A -> BC\nB -> C\nA -> B\nAB -> C\nAC -> D', { rows: 5, maxLength: 3000, help: 'One per line, such as AB -> C; up to 30' }),
      TA('decomp', 'Decomposition to check', 'ABD\nBC', { required: false, rows: 3, maxLength: 1000, help: 'Check task: one relation per line, such as ABD or R1(A, B, D)' }),
      TA('fds2', 'Second set of dependencies (G)', 'A -> B\nB -> C\nA -> D', { required: false, rows: 3, maxLength: 3000, help: 'Equivalence task: compared with F' }),
    ],
    compute({ mode, attrs, fds, decomp, fds2 }) {
      const rel = parseRelation(attrs, fds, { maxAttrs: 12, maxFds: 30 });
      if (mode === 'equiv') return equivalenceView(rel, secondSet(attrs, fds2));
      if (mode === 'check') return checkView(rel, parseDecomposition(rel, decomp));
      const { cover, steps } = minimalCover(rel.fds);
      const nf = normalForm(rel);
      if (mode === '3nf') return synthesisView(rel, nf, cover);
      if (mode === 'bcnf') return bcnfView(rel, nf, cover);
      return coverView(rel, nf, cover, steps);
    },
    formula: 'Closure X⁺: start with X and keep adding the right side of every dependency whose left side lies inside the set.\nMinimal cover: (1) one attribute on each right side; (2) drop B from a left side X when (X − B)⁺ still contains the right side; (3) drop a dependency that the others still imply.\n3NF synthesis: one relation X ∪ Y for each left side X of the cover, plus a candidate key when no relation holds one; drop relations contained in another.\nBCNF: while a relation Q has a set X with X ⊂ X⁺ ∩ Q ≠ Q, split Q into X⁺ ∩ Q and Q − (X⁺ − X).\nLossless join: chase the tableau; lossless when a row becomes all a’s. Preservation: grow Z = X by Z ∪ ((Z ∩ Rᵢ)⁺ ∩ Rᵢ); X → Y is kept when Y ⊆ Z.',
  },
  {
    id: 'cocomo-estimator', name: 'COCOMO software cost estimator', type: 'calc', group: SE,
    desc: 'Basic and intermediate COCOMO effort, development time, team size and cost from KLOC, project mode and cost-driver factor.',
    keywords: ['cocomo model', 'cocomo calculator', 'software cost estimation', 'basic cocomo', 'intermediate cocomo', 'organic semi detached embedded', 'effort estimation', 'person months', 'kloc', 'software engineering', 'ugc net', 'project estimation'],
    inputs: [
      S('model', 'Model', [['basic', 'Basic COCOMO'], ['intermediate', 'Intermediate COCOMO']]),
      N('kloc', 'Estimated size', 32, { unit: 'KLOC', gt: 0, max: 10000, help: 'Thousands of delivered source lines of code' }),
      S('mode', 'Project mode', Object.entries(MODES).map(([id, m]) => [id, m.name])),
      N('eaf', 'Effort adjustment factor (EAF)', 1, { gt: 0, max: 20, help: 'Product of the 15 cost-driver multipliers; 1 is nominal. Used by Intermediate COCOMO only' }),
      N('rate', 'Cost per person-month', 50000, { min: 0, max: 1e9, help: 'Your own average salary or billing rate' }),
    ],
    compute({ model, kloc, mode, eaf, rate }) {
      const intermediate = model === 'intermediate';
      const m = MODES[mode];
      const r = cocomo(model, mode, kloc, eaf);
      return {
        rows: [
          { label: 'Effort (E)', value: round(r.effort, 2), unit: 'person-months', hint: `${intermediate ? m.intermediate : m.basic} × ${sig(kloc, 6)}^${m.b}${intermediate ? ` × EAF ${sig(eaf, 6)}` : ''}` },
          { label: 'Development time (D)', value: round(r.time, 2), unit: 'months', hint: `${m.c} × E^${m.d}` },
          { label: 'Average team size (E ÷ D)', value: round(r.staff, 2), unit: 'people', hint: `about ${Math.ceil(round(r.staff, 6))} full-time` },
          { label: 'Productivity', value: round((kloc * 1000) / r.effort, 1), unit: 'LOC per person-month', hint: `${sig(kloc / r.effort, 4)} KLOC per person-month` },
          { label: 'Total cost', value: round(r.effort * rate, 2), fmt: 'money', hint: 'effort × cost per person-month' },
        ],
        table: {
          caption: `${intermediate ? 'Intermediate' : 'Basic'} COCOMO for all three modes at ${sig(kloc, 6)} KLOC`,
          head: ['Mode', 'Effort (person-months)', 'Time (months)', 'Average team size', 'Cost'],
          rows: Object.entries(MODES).map(([id, q]) => {
            const x = cocomo(model, id, kloc, eaf);
            return [id === mode ? `${q.name} (chosen)` : q.name, round(x.effort, 2), round(x.time, 2), round(x.staff, 2), round(x.effort * rate, 2)];
          }),
          fmt: ['num', 'num', 'num', 'num', 'money'],
        },
        note: `Educational estimate from the 1981 COCOMO equations; real projects need calibration to local data. ${intermediate ? '' : 'The EAF is ignored by Basic COCOMO. '}Organic: small experienced teams on familiar problems. Semi-detached: mixed experience. Embedded: tight hardware or operational constraints. The cost rate is typed, not looked up.`,
      };
    },
    formula: 'Basic COCOMO: E = a·(KLOC)^b person-months; D = c·E^d months; team size = E ÷ D.\n(a, b, c, d) = organic 2.4, 1.05, 2.5, 0.38; semi-detached 3.0, 1.12, 2.5, 0.35; embedded 3.6, 1.20, 2.5, 0.32.\nIntermediate COCOMO: E = a·(KLOC)^b·EAF with a = 3.2, 3.0, 2.8 for organic, semi-detached and embedded (same b, c, d); EAF is the product of the 15 cost-driver multipliers.\nProductivity = size ÷ E; cost = E × cost per person-month.',
  },
];
