// Finite automata: NFA and ε-NFA parsing, simulation, subset construction and Moore's minimisation. Sets of NFA states are bitmasks. Pure.

import { fail } from '../core/kit.js';
import { lines, natural } from './cs-parse.js';

export const EPS = 'ε';
export const DEAD = '∅';
const EPS_WORD = /^(?:ε|eps|epsilon|λ|lambda)$/i;
const bit = (i) => 1 << i;
const indices = (m) => {
  const out = [];
  for (let i = 0; m >>> i; i++) if ((m >>> i) & 1) out.push(i);
  return out;
};

/**
 * Parse "state symbol target[,target]" lines (ε written as ε, eps, epsilon or lambda).
 * States are sorted naturally and numbered; `trans[i]` maps a symbol to a bitmask of target states, `eps[i]` holds the ε-targets.
 */
export function parseNfa(text, start, accept, { maxStates = 20, maxLines = 200 } = {}) {
  const ls = lines(text);
  if (!ls.length) fail('Transitions: enter one per line, e.g. q0 0 q0,q1');
  if (ls.length > maxLines) fail(`Transitions: at most ${maxLines} lines`);
  const rows = ls.map((l, i) => {
    const t = l.replace(/->|→|=>/g, ' ').replace(/[{}]/g, ' ').split(/[\s,]+/).filter(Boolean);
    if (t.length < 3) fail(`Transitions (line ${i + 1}): write "state symbol target", like q0 0 q1`);
    if (t.some((x) => x.length > 12)) fail(`Transitions (line ${i + 1}): names must be at most 12 characters`);
    if (t[0] === DEAD) fail(`Transitions (line ${i + 1}): ${DEAD} is reserved for the dead state`);
    return { from: t[0], sym: EPS_WORD.test(t[1]) ? null : t[1], to: t.slice(2).filter((x) => x !== DEAD) };
  });
  const states = [...new Set(rows.flatMap((r) => [r.from, ...r.to]))].sort(natural);
  if (states.length > maxStates) fail(`Transitions: at most ${maxStates} states (found ${states.length})`);
  const alphabet = [...new Set(rows.flatMap((r) => (r.sym === null ? [] : [r.sym])))].sort(natural);
  if (!alphabet.length) fail('Transitions: use at least one input symbol besides ε');
  const index = new Map(states.map((s, i) => [s, i]));
  const trans = states.map(() => new Map());
  const eps = states.map(() => 0);
  for (const { from, sym, to } of rows) {
    const i = index.get(from);
    for (const t of to) {
      if (sym === null) eps[i] |= bit(index.get(t));
      else trans[i].set(sym, (trans[i].get(sym) ?? 0) | bit(index.get(t)));
    }
  }
  const s0 = index.get(String(start).trim());
  if (s0 === undefined) fail(`Start state "${String(start).trim().slice(0, 20)}" does not appear in the transitions`);
  const finals = String(accept).split(/[\s,{}]+/).filter(Boolean);
  if (!finals.length) fail('Accepting states: enter at least one state');
  let acc = 0;
  for (const a of finals) {
    if (!index.has(a)) fail(`Accepting states: "${a.slice(0, 20)}" does not appear in the transitions`);
    acc |= bit(index.get(a));
  }
  return { states, alphabet, trans, eps, start: s0, accept: acc, hasEps: eps.some(Boolean) };
}

/** A set of states as "{q0,q1}" (∅ when empty). */
export const setName = (nfa, m) => (m ? `{${indices(m).map((i) => nfa.states[i]).join(',')}}` : DEAD);

/** The ε-closure of every NFA state, as "{q0,q1}". */
export const epsClosures = (nfa) => nfa.states.map((_, i) => setName(nfa, closure(nfa, bit(i))));

/** Transition-table rows [state, (mid column,) next states…, "start, accepting"] of a DFA. */
export const dfaRows = (dfa, mid) => dfa.names.map((name, i) => [
  name,
  ...(mid ? [mid(i)] : []),
  ...dfa.next[i].map((t) => dfa.names[t]),
  [i === dfa.start && 'start', dfa.accept[i] && 'accepting'].filter(Boolean).join(', '),
]);

/** All states reachable from `mask` by ε-moves. */
export function closure(nfa, mask) {
  let m = mask;
  for (let todo = mask; todo;) {
    const low = todo & -todo;
    todo ^= low;
    const add = nfa.eps[31 - Math.clz32(low)] & ~m;
    m |= add;
    todo |= add;
  }
  return m;
}

const move = (nfa, mask, sym) => indices(mask).reduce((m, i) => m | (nfa.trans[i].get(sym) ?? 0), 0);

/** Split a word into symbols: at spaces or commas when present, otherwise into characters (graphemes). */
export function splitWord(word) {
  const w = String(word ?? '').trim();
  if (/[\s,]/.test(w)) return w.split(/[\s,]+/).filter(Boolean);
  return typeof Intl !== 'undefined' && Intl.Segmenter ? [...new Intl.Segmenter().segment(w)].map((s) => s.segment) : [...w];
}

/** Run the NFA: the set of states after each symbol (an unknown symbol leads to ∅). */
export function simulate(nfa, symbols) {
  let cur = closure(nfa, bit(nfa.start));
  const sets = [cur];
  for (const a of symbols) {
    cur = nfa.alphabet.includes(a) ? closure(nfa, move(nfa, cur, a)) : 0;
    sets.push(cur);
  }
  return { sets, accepted: (cur & nfa.accept) !== 0, unknown: [...new Set(symbols.filter((a) => !nfa.alphabet.includes(a)))] };
}

/** Subset construction; only reachable subsets become DFA states. DFA = { names, alphabet, start, accept[], next[state][symbol] }. */
export function subsetDfa(nfa, { maxStates = 500 } = {}) {
  const masks = [closure(nfa, bit(nfa.start))];
  const seen = new Map([[masks[0], 0]]);
  const next = [];
  for (let i = 0; i < masks.length; i++) {
    next.push(nfa.alphabet.map((a) => {
      const m = closure(nfa, move(nfa, masks[i], a));
      if (!seen.has(m)) {
        if (masks.length >= maxStates) fail(`The DFA would have more than ${maxStates} states: simplify the NFA`);
        seen.set(m, masks.push(m) - 1);
      }
      return seen.get(m);
    }));
  }
  return { names: masks.map((m) => setName(nfa, m)), alphabet: nfa.alphabet, start: 0, accept: masks.map((m) => (m & nfa.accept) !== 0), next };
}

/** True when there are no ε-moves and no state has two targets on one symbol. */
export const isDeterministic = (nfa) => !nfa.hasEps && nfa.trans.every((t) => [...t.values()].every((m) => (m & (m - 1)) === 0));

/** A deterministic automaton as a DFA; a missing transition goes to an added dead state ∅. */
export function dfaOf(nfa) {
  const n = nfa.states.length;
  const total = nfa.trans.every((t) => nfa.alphabet.every((a) => t.has(a)));
  const next = nfa.trans.map((t) => nfa.alphabet.map((a) => (t.has(a) ? indices(t.get(a))[0] : n)));
  const accept = nfa.states.map((_, i) => (nfa.accept & bit(i)) !== 0);
  if (!total) {
    next.push(nfa.alphabet.map(() => n));
    accept.push(false);
  }
  return { names: total ? nfa.states : [...nfa.states, DEAD], alphabet: nfa.alphabet, start: nfa.start, accept, next, addedDead: !total };
}

/**
 * Moore's partition refinement on the reachable states: start with {accepting}, {non-accepting}, then split classes whose states
 * reach different classes on some symbol, until nothing changes. Returns the partition after every round and the minimal DFA (states M0, M1, …).
 */
export function minimise(dfa) {
  const order = [dfa.start];
  const seen = new Set(order);
  for (const s of order) {
    for (const t of dfa.next[s]) if (!seen.has(t)) { seen.add(t); order.push(t); }
  }
  const relabel = (key) => {
    const ids = new Map();
    return new Map(order.map((s) => {
      const k = key(s);
      if (!ids.has(k)) ids.set(k, ids.size);
      return [s, ids.get(k)];
    }));
  };
  const groups = (cls) => {
    const out = [];
    for (const s of order) (out[cls.get(s)] ??= []).push(s);
    return out;
  };
  let cls = relabel((s) => dfa.accept[s]);
  const rounds = [groups(cls)];
  for (;;) {
    const nxt = relabel((s) => `${cls.get(s)}|${dfa.next[s].map((t) => cls.get(t)).join(',')}`);
    if (new Set(nxt.values()).size === rounds.at(-1).length) break;
    cls = nxt;
    rounds.push(groups(cls));
  }
  const classes = rounds.at(-1);
  const named = (g) => g.map((s) => dfa.names[s]);
  return {
    reachable: order.length,
    unreachable: dfa.names.filter((_, i) => !seen.has(i)),
    rounds: rounds.map((r) => r.map(named)),
    dfa: {
      names: classes.map((_, i) => `M${i}`),
      members: classes.map(named),
      alphabet: dfa.alphabet,
      start: cls.get(dfa.start),
      accept: classes.map((g) => dfa.accept[g[0]]),
      next: classes.map((g) => dfa.next[g[0]].map((t) => cls.get(t))),
    },
  };
}
