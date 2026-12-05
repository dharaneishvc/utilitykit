// Propositional logic: parser, truth tables, validity, equivalence and recognition of the classic argument forms.

import { fail, UserError } from '../core/kit.js';

export const MAX_VARS = 6;
export const MAX_PREMISES = 8;
const MAX_DEPTH = 60;

const SYMBOLS = [
  ['<->', 'iff'], ['<=>', 'iff'], ['↔', 'iff'], ['⇔', 'iff'], ['≡', 'iff'],
  ['->', 'imp'], ['=>', 'imp'], ['→', 'imp'], ['⇒', 'imp'], ['⊃', 'imp'],
  ['||', 'or'], ['|', 'or'], ['∨', 'or'], ['&&', 'and'], ['&', 'and'], ['∧', 'and'],
  ['^', 'xor'], ['⊕', 'xor'], ['~', 'not'], ['!', 'not'], ['¬', 'not'], ['(', '('], [')', ')'],
];
const WORDS = { not: 'not', and: 'and', or: 'or', xor: 'xor', implies: 'imp', iff: 'iff' };
const CONSTANTS = { true: true, false: false, 1: true, 0: false, '⊤': true, '⊥': false };
// Binding strength, weakest first: ↔, →, ∨, ⊕, ∧ (and ¬ binds tightest). → is right-associative.
const BINARY = { iff: { prec: 1 }, imp: { prec: 2, right: true }, or: { prec: 3 }, xor: { prec: 4 }, and: { prec: 5 } };
const SHOW = { iff: '↔', imp: '→', or: '∨', xor: '⊕', and: '∧' };

function tokenize(src) {
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const rest = src.slice(i);
    const space = /^\s+/.exec(rest);
    const symbol = SYMBOLS.find(([s]) => rest.startsWith(s));
    const word = /^[A-Za-z][A-Za-z0-9_]*/.exec(rest) ?? /^[01⊤⊥](?![A-Za-z0-9_])/.exec(rest);
    if (space) i += space[0].length;
    else if (symbol) {
      tokens.push({ type: symbol[1], text: symbol[0] });
      i += symbol[0].length;
    } else if (word) {
      const w = word[0].toLowerCase();
      if (w in WORDS) tokens.push({ type: WORDS[w], text: word[0] });
      else if (w in CONSTANTS) tokens.push({ type: 'const', value: CONSTANTS[w], text: word[0] });
      else if (word[0].length > 20) fail(`The name "${word[0].slice(0, 20)}…" is too long: use letters such as p, q, r.`);
      else tokens.push({ type: 'var', name: word[0], text: word[0] });
      i += word[0].length;
    } else fail(`Unexpected "${Array.from(rest)[0]}" at position ${i + 1}.`);
  }
  return tokens;
}

/** Parse one statement into a tree of { op: 'var' | 'const' | 'not' | 'and' | 'or' | 'xor' | 'imp' | 'iff', … }. */
export function parseStatement(src) {
  const tokens = tokenize(String(src ?? ''));
  if (!tokens.length) fail('Nothing was entered.');
  let pos = 0;
  const unary = (depth) => {
    if (depth > MAX_DEPTH) fail('The statement is nested too deeply.');
    const t = tokens[pos++];
    if (!t) fail('The statement ends too soon: an operand is missing.');
    if (t.type === 'not') return { op: 'not', arg: unary(depth + 1) };
    if (t.type === '(') {
      const inner = expr(1, depth + 1);
      if (tokens[pos++]?.type !== ')') fail('A closing ")" is missing.');
      return inner;
    }
    if (t.type === 'var') return { op: 'var', name: t.name };
    if (t.type === 'const') return { op: 'const', value: t.value };
    return fail(`Unexpected "${t.text}": an operand is missing.`);
  };
  const expr = (minPrec, depth) => {
    let left = unary(depth);
    for (;;) {
      const t = tokens[pos];
      const info = t && BINARY[t.type];
      if (!info || info.prec < minPrec) return left;
      pos++;
      left = { op: t.type, left, right: expr(info.right ? info.prec : info.prec + 1, depth + 1) };
    }
  };
  const tree = expr(1, 0);
  if (pos < tokens.length) fail(`Unexpected "${tokens[pos].text}".`);
  return tree;
}

/** Parse with a label such as "Premise 2" in front of any error message. */
export function parseLabelled(src, label) {
  try {
    return parseStatement(src);
  } catch (e) {
    if (e instanceof UserError) fail(`${label}: ${e.message}`);
    throw e;
  }
}

const variables = (t) => (t.op === 'var' ? [t.name] : t.op === 'const' ? [] : t.op === 'not' ? variables(t.arg) : [...variables(t.left), ...variables(t.right)]);

const EVAL = {
  and: (l, r) => (a) => l(a) && r(a),
  or: (l, r) => (a) => l(a) || r(a),
  xor: (l, r) => (a) => l(a) !== r(a),
  imp: (l, r) => (a) => !l(a) || r(a),
  iff: (l, r) => (a) => l(a) === r(a),
};
function compile(t, index) {
  if (t.op === 'var') return (a) => a[index.get(t.name)];
  if (t.op === 'const') return () => t.value;
  if (t.op === 'not') {
    const f = compile(t.arg, index);
    return (a) => !f(a);
  }
  return EVAL[t.op](compile(t.left, index), compile(t.right, index));
}

/** Truth table of several statements over their shared letters: { names, rows: [{ a: assignment, v: values }] }, first row all true. */
export function truthTable(trees) {
  const names = [...new Set(trees.flatMap(variables))].sort();
  if (names.length > MAX_VARS) fail(`Use at most ${MAX_VARS} different letters (64 rows); these statements use ${names.length}.`);
  const index = new Map(names.map((n, i) => [n, i]));
  const fns = trees.map((t) => compile(t, index));
  const rows = Array.from({ length: 2 ** names.length }, (_, i) => {
    const a = names.map((_n, j) => ((i >> (names.length - 1 - j)) & 1) === 0);
    return { a, v: fns.map((f) => f(a)) };
  });
  return { names, rows };
}

/** Plain text of a tree with full brackets, also used to compare shapes. */
export function show(t) {
  if (t.op === 'var') return t.name;
  if (t.op === 'const') return t.value ? '⊤' : '⊥';
  if (t.op === 'not') return `¬${show(t.arg)}`;
  return `(${show(t.left)} ${SHOW[t.op]} ${show(t.right)})`;
}

const same = (a, b) => show(a) === show(b);
const negates = (n, t) => n.op === 'not' && same(n.arg, t);
const imp = (t) => t.op === 'imp';

// Each form tests two premises (in this order) and a conclusion on their parsed shapes.
export const FORMS = [
  { name: 'Modus ponens', test: (p, q, c) => imp(p) && same(q, p.left) && same(c, p.right) },
  { name: 'Modus tollens', test: (p, q, c) => imp(p) && negates(q, p.right) && negates(c, p.left) },
  { name: 'Hypothetical syllogism', test: (p, q, c) => imp(p) && imp(q) && imp(c) && same(p.right, q.left) && same(c.left, p.left) && same(c.right, q.right) },
  { name: 'Disjunctive syllogism', test: (p, q, c) => p.op === 'or' && ((negates(q, p.left) && same(c, p.right)) || (negates(q, p.right) && same(c, p.left))) },
  { name: 'Affirming the consequent', fallacy: true, test: (p, q, c) => imp(p) && same(q, p.right) && same(c, p.left) },
  { name: 'Denying the antecedent', fallacy: true, test: (p, q, c) => imp(p) && negates(q, p.left) && negates(c, p.right) },
];

/** The named form of an argument with two premises (in either order), or undefined. */
export function recogniseForm(premises, conclusion) {
  if (premises.length !== 2) return undefined;
  const [p, q] = premises;
  return FORMS.find((f) => f.test(p, q, conclusion) || f.test(q, p, conclusion));
}

const tf = (b) => (b ? 'T' : 'F');
const assignment = (names, a) => (names.length ? names.map((n, i) => `${n} = ${tf(a[i])}`).join(', ') : 'no letters');
const count = (n, total) => `${n} of ${total}`;

/** Rows and truth table for the chosen mode. */
export function logicOutput({ mode, premises, conclusion, expr, expr2 }) {
  if (mode === 'validity') {
    const lines = String(premises ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (!lines.length) fail('Enter at least one premise.');
    if (lines.length > MAX_PREMISES) fail(`Enter at most ${MAX_PREMISES} premises, one per line.`);
    if (!String(conclusion ?? '').trim()) fail('Enter a conclusion.');
    const trees = [...lines.map((l, i) => parseLabelled(l, `Premise ${i + 1}`)), parseLabelled(conclusion, 'Conclusion')];
    const { names, rows } = truthTable(trees);
    const k = lines.length;
    const critical = rows.filter((r) => r.v.slice(0, k).every(Boolean));
    const bad = critical.filter((r) => !r.v[k]);
    const form = recogniseForm(trees.slice(0, k), trees[k]);
    return {
      rows: [
        { label: 'Verdict', value: bad.length ? 'Invalid' : 'Valid', hint: bad.length ? `${count(bad.length, rows.length)} rows make every premise true and the conclusion false` : critical.length ? 'No row makes every premise true and the conclusion false' : 'Valid only because the premises can never all be true' },
        { label: 'Rows where every premise is true', value: count(critical.length, rows.length) },
        bad.length > 0 && { label: 'Counterexample', value: assignment(names, bad[0].a), hint: 'Every premise is true and the conclusion is false' },
        { label: 'Recognised form', value: form ? form.name : 'None of the six named forms', hint: form ? (form.fallacy ? 'A formal fallacy: the form is invalid' : 'A valid form') : undefined },
        { label: 'Letters', value: names.join(', ') || 'none', hint: `${rows.length} row${rows.length === 1 ? '' : 's'}` },
      ],
      table: {
        caption: 'Truth table (T = true, F = false); the flag marks the rows that decide the verdict',
        head: [...names, ...lines, `Conclusion: ${String(conclusion).trim()}`, 'Flag'],
        rows: rows.map((r) => [...r.a.map(tf), ...r.v.map(tf), r.v.slice(0, k).every(Boolean) ? (r.v[k] ? 'premises all true' : 'counterexample') : '']),
      },
      note: 'An argument is valid when no row makes every premise true and the conclusion false. The named forms are matched on the shape of the statements, whatever their order.',
    };
  }
  if (mode === 'equivalence') {
    const [a, b] = [parseLabelled(expr, 'First statement'), parseLabelled(expr2, 'Second statement')];
    const { names, rows } = truthTable([a, b]);
    const differ = rows.filter((r) => r.v[0] !== r.v[1]);
    return {
      rows: [
        { label: 'Verdict', value: differ.length ? 'Not equivalent' : 'Equivalent', hint: differ.length ? `They differ in ${count(differ.length, rows.length)} rows` : 'They have the same truth value in every row' },
        { label: 'Rows where they agree', value: count(rows.length - differ.length, rows.length) },
        differ.length > 0 && { label: 'First difference', value: assignment(names, differ[0].a), hint: `First statement ${tf(differ[0].v[0])}, second statement ${tf(differ[0].v[1])}` },
        { label: 'True rows', value: `First ${count(rows.filter((r) => r.v[0]).length, rows.length)}, second ${count(rows.filter((r) => r.v[1]).length, rows.length)}` },
      ],
      table: {
        caption: 'Truth table (T = true, F = false); the flag marks the rows where the statements differ',
        head: [...names, String(expr).trim(), String(expr2).trim(), 'Flag'],
        rows: rows.map((r) => [...r.a.map(tf), ...r.v.map(tf), r.v[0] === r.v[1] ? '' : 'differs']),
      },
    };
  }
  const t = parseLabelled(expr, 'Statement');
  const { names, rows } = truthTable([t]);
  const trues = rows.filter((r) => r.v[0]).length;
  const kind = trues === rows.length ? 'Tautology' : trues === 0 ? 'Contradiction' : 'Contingency';
  return {
    rows: [
      { label: 'Verdict', value: kind, hint: { Tautology: 'True in every row', Contradiction: 'False in every row', Contingency: 'True in some rows and false in others' }[kind] },
      { label: 'True rows', value: count(trues, rows.length) },
      { label: 'Letters', value: names.join(', ') || 'none', hint: `${rows.length} row${rows.length === 1 ? '' : 's'}` },
    ],
    table: { caption: 'Truth table (T = true, F = false)', head: [...names, String(expr).trim()], rows: rows.map((r) => [...r.a.map(tf), tf(r.v[0])]) },
  };
}
