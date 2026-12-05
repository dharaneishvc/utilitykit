// Context-free grammars: nullable symbols, FIRST and FOLLOW sets, the LL(1) table and a predictive parse. Pure.

import { fail } from '../core/kit.js';
import { lines } from './cs-parse.js';

export const END = '$';
const EPS_WORD = /^(?:ε|eps|epsilon|λ|#)$/i;
const badSymbol = (t) => t.length > 20 || t === END;
const SYMBOL_RULE = `symbols must be at most 20 characters and "${END}" is reserved for the end marker`;

/** Parse "A -> alpha | beta" lines (tokens separated by spaces, ε written as ε, eps or #) into productions. */
export function parseGrammar(text, startName, { maxProductions = 30, maxTerminals = 60 } = {}) {
  const ls = lines(text);
  if (!ls.length) fail("Grammar: enter productions such as E -> T E' (one left side per line)");
  const prods = [];
  ls.forEach((l, i) => {
    const m = /^(\S+)\s*(?:->|→|::=)\s*(.*)$/.exec(l);
    const where = `Grammar (line ${i + 1})`;
    if (!m || m[1].includes('|')) fail(`${where}: write it as "A -> alpha | beta"`);
    if (badSymbol(m[1])) fail(`${where}: ${SYMBOL_RULE}`);
    for (const alt of m[2].split('|')) {
      const rhs = alt.split(/\s+/).filter((t) => t && !EPS_WORD.test(t));
      if (rhs.some(badSymbol)) fail(`${where}: ${SYMBOL_RULE}`);
      if (!prods.some((p) => p.lhs === m[1] && p.rhs.join(' ') === rhs.join(' '))) prods.push({ lhs: m[1], rhs });
    }
  });
  if (prods.length > maxProductions) fail(`Grammar: at most ${maxProductions} productions (found ${prods.length})`);
  const nts = [...new Set(prods.map((p) => p.lhs))];
  const terminals = [...new Set(prods.flatMap((p) => p.rhs).filter((x) => !nts.includes(x)))];
  if (terminals.length > maxTerminals) fail(`Grammar: at most ${maxTerminals} different terminals (found ${terminals.length})`);
  const start = String(startName ?? '').trim() || nts[0];
  if (!nts.includes(start)) fail(`Start symbol "${start.slice(0, 20)}" is not on the left side of any production`);
  return { prods, nts, terminals, start };
}

/** Nullable nonterminals, FIRST and FOLLOW sets, the LL(1) table (conflicts included) and left recursion. */
export function analyse(g) {
  const isNt = (x) => g.nts.includes(x);
  const nullable = new Set();
  for (let again = true; again;) {
    again = false;
    for (const p of g.prods) {
      if (!nullable.has(p.lhs) && p.rhs.every((x) => nullable.has(x))) { nullable.add(p.lhs); again = true; }
    }
  }
  const first = new Map(g.nts.map((n) => [n, new Set()]));
  const firstOf = (seq) => {
    const out = new Set();
    for (const x of seq) {
      if (!isNt(x)) return { out: out.add(x), nullable: false };
      for (const y of first.get(x)) out.add(y);
      if (!nullable.has(x)) return { out, nullable: false };
    }
    return { out, nullable: true };
  };
  const grow = (set, items) => {
    let added = false;
    for (const y of items) if (!set.has(y)) { set.add(y); added = true; }
    return added;
  };
  for (let again = true; again;) {
    again = false;
    for (const p of g.prods) again = grow(first.get(p.lhs), firstOf(p.rhs).out) || again;
  }
  const follow = new Map(g.nts.map((n) => [n, new Set()]));
  follow.get(g.start).add(END);
  for (let again = true; again;) {
    again = false;
    for (const p of g.prods) {
      p.rhs.forEach((x, i) => {
        if (!isNt(x)) return;
        const tail = firstOf(p.rhs.slice(i + 1));
        again = grow(follow.get(x), [...tail.out, ...(tail.nullable ? follow.get(p.lhs) : [])]) || again;
      });
    }
  }
  // M[A, a] lists the productions that A → α puts there: a in FIRST(α), or in FOLLOW(A) when α is nullable
  const cells = new Map();
  g.prods.forEach((p, i) => {
    const f = firstOf(p.rhs);
    for (const a of [...f.out, ...(f.nullable ? follow.get(p.lhs) : [])]) {
      const row = cells.get(p.lhs) ?? new Map();
      const cell = row.get(a) ?? [];
      if (!cell.includes(i)) cell.push(i);
      row.set(a, cell.sort((x, y) => x - y));
      cells.set(p.lhs, row);
    }
  });
  const conflicts = [...cells].flatMap(([nt, row]) => [...row].filter(([, c]) => c.length > 1).map(([a, c]) => ({ nt, a, prods: c })));
  // A ⇒⁺ A α when A can reach itself through the leftmost symbols of its productions
  const left = new Map(g.nts.map((n) => [n, new Set()]));
  for (const p of g.prods) {
    for (const x of p.rhs) {
      if (!isNt(x)) break;
      left.get(p.lhs).add(x);
      if (!nullable.has(x)) break;
    }
  }
  const reaches = (from) => {
    const seen = new Set();
    for (const todo = [...left.get(from)]; todo.length;) {
      const x = todo.pop();
      if (!seen.has(x)) { seen.add(x); todo.push(...left.get(x)); }
    }
    return seen;
  };
  const leftRecursive = g.nts.filter((n) => reaches(n).has(n)).map((nt) => ({ nt, direct: left.get(nt).has(nt) }));
  // a conflict between two alternatives that begin with the same symbol is cured by left factoring
  const commonPrefix = [];
  for (const { nt, prods } of conflicts) {
    const heads = prods.map((i) => g.prods[i].rhs[0]).filter(Boolean);
    for (const symbol of new Set(heads.filter((x, i) => heads.indexOf(x) !== i))) {
      if (!commonPrefix.some((c) => c.nt === nt && c.symbol === symbol)) commonPrefix.push({ nt, symbol });
    }
  }
  return { nullable, first, follow, cells, conflicts, leftRecursive, commonPrefix, isNt, cell: (nt, a) => cells.get(nt)?.get(a) };
}

export const showProd = (g, i) => `${g.prods[i].lhs} → ${g.prods[i].rhs.join(' ') || 'ε'}`;

/** A FIRST or FOLLOW set as "{ +, ε }": terminals in the order of the grammar, ε last (∅ when empty). */
export function setText(g, set, withEps = false) {
  const order = [...g.terminals, END];
  const xs = [...set].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return xs.length || withEps ? `{ ${[...xs, ...(withEps ? ['ε'] : [])].join(', ')} }` : '∅';
}

/** LL(1) table rows: one per nonterminal, one column per terminal and $; a cell holding two or more productions is marked ⚠. */
export function tableRows(g, an) {
  return g.nts.map((nt) => [nt, ...[...g.terminals, END].map((a) => {
    const cell = an.cell(nt, a);
    if (!cell) return '';
    const text = cell.map((i) => showProd(g, i)).join('  |  ');
    return cell.length > 1 ? `⚠ ${text}` : text;
  })]);
}

/** Input tokens separated by spaces; a trailing end marker $ is dropped. */
export function parseInput(text, { max = 60 } = {}) {
  const tokens = String(text ?? '').trim().split(/\s+/).filter(Boolean);
  if (tokens.at(-1) === END) tokens.pop();
  if (tokens.length > max) fail(`Input: at most ${max} tokens`);
  if (tokens.some((t) => t.length > 20)) fail('Input: tokens must be at most 20 characters');
  return tokens;
}

/** Table-driven predictive parse of the tokens; a table cell with two productions (or the step limit) stops the trace. */
export function predictiveParse(g, an, tokens, { maxSteps = 200 } = {}) {
  const stack = [END, g.start];
  const input = [...tokens, END];
  let pos = 0;
  const steps = [];
  const log = (action) => steps.push({ stack: [...stack].reverse().join(' '), input: input.slice(pos).join(' '), action });
  for (;;) {
    const top = stack.at(-1);
    const a = input[pos];
    if (steps.length >= maxSteps) { log(`stopped after ${maxSteps} steps`); return { steps, accepted: false, stopped: true }; }
    if (top === END && a === END) { log('accept'); return { steps, accepted: true }; }
    if (!an.isNt(top)) {
      if (top !== a) { log(`error: expected ${top}, found ${a}`); return { steps, accepted: false }; }
      log(`match ${a}`);
      stack.pop();
      pos++;
      continue;
    }
    const cell = an.cell(top, a);
    if (!cell) { log(`error: no entry M[${top}, ${a}]`); return { steps, accepted: false }; }
    if (cell.length > 1) { log(`stopped: M[${top}, ${a}] holds ${cell.length} productions (not LL(1))`); return { steps, accepted: false, stopped: true }; }
    log(`output ${showProd(g, cell[0])}`);
    stack.pop();
    stack.push(...[...g.prods[cell[0]].rhs].reverse());
  }
}
