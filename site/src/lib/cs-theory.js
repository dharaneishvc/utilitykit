// Database theory (functional dependencies, keys, normal forms) and DFA simulation. Pure.

import { fail } from '../core/kit.js';
import { lines } from './cs-parse.js';

const SEP = /[\s,]+/;

/**
 * Parse a relation and its FDs. Attributes are single letters ("ABCDE") or separated names ("EmpID, Name").
 * FDs: one per line, "AB -> C" (also →, =>). Sets are bitmasks.
 */
export function parseRelation(attrText, fdText, { maxAttrs = 12, maxFds = 40 } = {}) {
  const a = String(attrText ?? '').trim().replace(/^[A-Za-z]\w*\s*\((.*)\)$/s, '$1');
  if (!a) fail('Enter the attributes, e.g. ABCDE or "A, B, C"');
  const multi = SEP.test(a);
  const attrs = multi ? a.split(SEP).filter(Boolean) : [...a];
  if (attrs.length > maxAttrs) fail(`At most ${maxAttrs} attributes`);
  if (new Set(attrs).size !== attrs.length) fail('Attribute names must be unique');
  for (const x of attrs) if (!/^[A-Za-z_][\w']{0,19}$/.test(x)) fail(`"${x.slice(0, 20)}" is not a valid attribute name`);
  const set = (s, where) => {
    const t = s.trim();
    if (!t) fail(`${where}: a side of the FD is empty`);
    const names = multi || SEP.test(t) ? t.split(SEP).filter(Boolean) : [...t];
    let m = 0;
    for (const x of names) {
      const i = attrs.indexOf(x);
      if (i < 0) fail(`${where}: unknown attribute "${x.slice(0, 20)}"`);
      m |= 1 << i;
    }
    return m;
  };
  const fds = lines(fdText).map((l, i) => {
    const parts = l.split(/->|→|=>/);
    if (parts.length !== 2) fail(`FD line ${i + 1}: write it as "AB -> C"`);
    return { lhs: set(parts[0], `FD line ${i + 1}`), rhs: set(parts[1], `FD line ${i + 1}`) };
  });
  if (fds.length > maxFds) fail(`At most ${maxFds} functional dependencies`);
  return { attrs, multi, fds, all: (1 << attrs.length) - 1, set: (s, w = 'Attributes') => set(s, w) };
}

export const showSet = (rel, m) => {
  const xs = rel.attrs.filter((_, i) => m & (1 << i));
  return xs.length ? xs.join(rel.multi ? ', ' : '') : '∅';
};

/** Attribute closure with the FD applied at each step. */
export function closure(m, fds) {
  let c = m;
  const steps = [];
  let changed = true;
  while (changed) {
    changed = false;
    for (const fd of fds) {
      if ((fd.lhs & c) === fd.lhs && (fd.rhs & ~c)) {
        c |= fd.rhs;
        steps.push({ fd, c });
        changed = true;
      }
    }
  }
  return { c, steps };
}

const bitCount = (m) => {
  let k = 0;
  for (let x = m; x; x &= x - 1) k++;
  return k;
};

/** All candidate keys (minimal superkeys), smallest first. */
export function candidateKeys(rel) {
  const masks = [];
  for (let m = 1; m <= rel.all; m++) masks.push(m);
  masks.sort((a, b) => bitCount(a) - bitCount(b) || a - b);
  const keys = [];
  for (const m of masks) {
    if (keys.some((k) => (k & m) === k)) continue;
    if (closure(m, rel.fds).c === rel.all) keys.push(m);
  }
  return keys;
}

/** Highest normal form (assuming 1NF) and per-FD diagnosis. */
export function normalForm(rel) {
  const keys = candidateKeys(rel);
  const prime = keys.reduce((a, k) => a | k, 0);
  const nonPrime = rel.all & ~prime;
  const isSuper = (m) => closure(m, rel.fds).c === rel.all;
  const partial = [];
  for (const k of keys) {
    for (let s = (k - 1) & k; s; s = (s - 1) & k) {
      const dep = closure(s, rel.fds).c & nonPrime & ~s;
      if (dep) partial.push({ lhs: s, rhs: dep });
    }
  }
  let bcnf = true;
  let nf3 = true;
  const rows = rel.fds.map((fd) => {
    const rhs = fd.rhs & ~fd.lhs;
    if (!rhs) return { fd, verdict: 'Trivial – ignored' };
    if (isSuper(fd.lhs)) return { fd, verdict: 'OK – left side is a superkey' };
    bcnf = false;
    if ((rhs & nonPrime) === 0) return { fd, verdict: 'Violates BCNF only (right side is prime)' };
    nf3 = false;
    if (keys.some((k) => (fd.lhs & k) === fd.lhs && fd.lhs !== k)) return { fd, verdict: 'Partial dependency – violates 2NF' };
    return { fd, verdict: 'Transitive dependency – violates 3NF' };
  });
  const nf2 = !partial.length;
  const nf = !nf2 ? '1NF' : !nf3 ? '2NF' : !bcnf ? '3NF' : 'BCNF';
  return { nf, keys, prime, nonPrime, partial, rows };
}

/* ---------- DFA ---------- */

/** Parse DFA transitions "state symbol next", one per line. */
export function parseDfa(text, { maxLines = 300 } = {}) {
  const delta = new Map();
  const states = [];
  const symbols = [];
  const note = (arr, x) => { if (!arr.includes(x)) arr.push(x); };
  const ls = lines(text);
  if (!ls.length) fail('Enter transitions, one per line: state symbol next-state');
  if (ls.length > maxLines) fail(`At most ${maxLines} transitions`);
  ls.forEach((l, i) => {
    const t = l.replace(/->|→|=>/g, ' ').split(/[\s,]+/).filter(Boolean);
    if (t.length !== 3) fail(`Line ${i + 1}: write "state symbol next-state"`);
    const [p, a, q] = t;
    for (const x of [p, a, q]) if (x.length > 12) fail(`Line ${i + 1}: names must be at most 12 characters`);
    const k = `${p}\u0000${a}`;
    if (delta.has(k) && delta.get(k) !== q) fail(`Line ${i + 1}: state ${p} already has a transition on "${a}" (a DFA must be deterministic)`);
    delta.set(k, q);
    note(states, p);
    note(states, q);
    note(symbols, a);
  });
  return { delta, states, symbols, next: (p, a) => delta.get(`${p}\u0000${a}`) };
}

/** Run a DFA; missing transitions go to an implicit dead state. */
export function runDfa(dfa, start, accept, input) {
  let s = start;
  const steps = [];
  let dead = false;
  for (const a of input) {
    const q = dfa.next(s, a);
    steps.push([steps.length + 1, s, a, q ?? '∅ (dead)']);
    if (q == null) { dead = true; break; }
    s = q;
  }
  return { accepted: !dead && accept.includes(s), final: dead ? '∅ (dead)' : s, steps, dead };
}
