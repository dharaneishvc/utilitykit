// Normalisation algorithms on the bitmask attribute sets of lib/cs-theory.js: minimal cover, 3NF synthesis, BCNF decomposition,
// the lossless-join chase, dependency preservation and equivalence of FD sets. Pure.

import { fail } from '../core/kit.js';
import { lines } from './cs-parse.js';
import { closure, candidateKeys, showSet } from './cs-theory.js';

const MAX_RELATIONS = 60;

const has = (a, b) => (b & ~a) === 0;
const cl = (m, fds) => closure(m, fds).c;
const size = (m) => {
  let k = 0;
  for (let x = m; x; x &= x - 1) k++;
  return k;
};
/** The one-attribute masks inside `m`, lowest first. */
const singles = (m) => {
  const out = [];
  for (let x = m; x; x &= x - 1) out.push(x & -x);
  return out;
};
const same = (a) => (b) => a.lhs === b.lhs && a.rhs === b.rhs;
/** Every non-empty subset of `q`, smaller sets first. */
const submasks = (q) => {
  const out = [];
  for (let s = q; s; s = (s - 1) & q) out.push(s);
  return out.sort((a, b) => size(a) - size(b) || a - b);
};

export const fdText = (rel, fd) => `${showSet(rel, fd.lhs)} → ${showSet(rel, fd.rhs)}`;
export const fdList = (rel, fds) => (fds.length ? fds.map((fd) => fdText(rel, fd)).join(', ') : '∅');
export const relText = (rel, i, m) => `R${i + 1}(${rel.attrs.filter((_, j) => m & (1 << j)).join(', ')})`;
export const keyList = (rel, keys, max = 12) => `${keys.slice(0, max).map((k) => `{ ${showSet(rel, k)} }`).join(', ')}${keys.length > max ? ` … and ${keys.length - max} more` : ''}`;

/** The dependencies of `fds` that lie wholly inside the attribute set `m`. */
export const fdsWithin = (fds, m) => fds.filter((fd) => has(m, fd.lhs | fd.rhs));

/** Dependencies with the same left side joined: A → B and A → C become A → BC. */
export function mergeLeft(fds) {
  const out = [];
  for (const fd of fds) {
    const g = out.find((x) => x.lhs === fd.lhs);
    if (g) g.rhs |= fd.rhs;
    else out.push({ ...fd });
  }
  return out;
}

/**
 * Minimal cover (Elmasri & Navathe, algorithm 15.2): one attribute on every right side, no extraneous attribute on a left side, no
 * redundant dependency. Dependencies and attributes are taken in the order given. `steps` lists every change as { stage, kind, ... }.
 */
export function minimalCover(fds) {
  const steps = [];
  let work = [];
  for (const fd of fds) {
    const parts = singles(fd.rhs & ~fd.lhs).map((rhs) => ({ lhs: fd.lhs, rhs }));
    if (parts.length !== 1 || parts[0].rhs !== fd.rhs) steps.push({ stage: 1, kind: 'split', fd, into: parts });
    for (const p of parts) {
      if (work.some(same(p))) steps.push({ stage: 1, kind: 'repeat', fd: p });
      else work.push(p);
    }
  }
  for (let i = 0; i < work.length; i++) {
    for (const b of singles(work[i].lhs)) {
      const { lhs, rhs } = work[i];
      if (lhs === b) break;
      const c = cl(lhs & ~b, work);
      if (has(c, rhs)) {
        work[i] = { lhs: lhs & ~b, rhs };
        steps.push({ stage: 2, kind: 'extraneous', fd: { lhs, rhs }, attr: b, closure: c, result: work[i] });
      }
    }
  }
  work = work.filter((fd, i) => {
    const again = work.findIndex(same(fd)) < i;
    if (again) steps.push({ stage: 2, kind: 'repeat', fd });
    return !again;
  });
  for (const fd of [...work]) {
    const rest = work.filter((f) => f !== fd);
    const c = cl(fd.lhs, rest);
    if (has(c, fd.rhs)) {
      work = rest;
      steps.push({ stage: 3, kind: 'redundant', fd, closure: c });
    }
  }
  return { cover: work, steps };
}

/** Candidate keys of the part `q` of a relation: the smallest attribute sets inside q whose closure covers q. */
export function keysWithin(q, fds) {
  const keys = [];
  for (const x of submasks(q)) if (!keys.some((k) => has(x, k)) && has(cl(x, fds), q)) keys.push(x);
  return keys;
}

/**
 * 3NF synthesis (Bernstein): one relation per left side of the cover, plus the first candidate key when no relation holds a key,
 * then relations contained in another are dropped. `left` is the left side a relation was built from (0 for the key relation).
 */
export function synthesise3nf(rel, cover) {
  const keys = candidateKeys(rel);
  let list = mergeLeft(cover).map((g) => ({ attrs: g.lhs | g.rhs, left: g.lhs }));
  const keyAdded = list.some((r) => keys.some((k) => has(r.attrs, k))) ? 0 : keys[0];
  if (keyAdded) list.push({ attrs: keyAdded, left: 0 });
  const dropped = [];
  list = list.filter((r, i) => {
    const inside = list.some((o, j) => j !== i && has(o.attrs, r.attrs) && (o.attrs !== r.attrs || j < i));
    if (inside) dropped.push(r.attrs);
    return !inside;
  });
  return { relations: list, keys, keyAdded, dropped };
}

/** A set X inside q with X⁺ ∩ q strictly between X and q: a BCNF violation of q. The left sides of the given FDs are tried first. */
export function violation(q, fds) {
  const test = (x) => {
    const c = cl(x, fds) & q;
    return c !== x && c !== q ? { x, c } : null;
  };
  for (const fd of fds) {
    const v = has(q, fd.lhs) && fd.lhs !== q ? test(fd.lhs) : null;
    if (v) return v;
  }
  for (const x of submasks(q)) {
    const v = x !== q ? test(x) : null;
    if (v) return v;
  }
  return null;
}

/**
 * BCNF decomposition (Ullman & Widom §3.3): while a relation Q has a violating X, replace it by X⁺ ∩ Q and Q − (X⁺ − X).
 * `splits` records every split in order.
 */
export function decomposeBcnf(rel) {
  const relations = [rel.all];
  const splits = [];
  for (let i = 0; i < relations.length && relations.length < MAX_RELATIONS;) {
    const v = violation(relations[i], rel.fds);
    if (!v) {
      i++;
      continue;
    }
    const rest = v.x | (relations[i] & ~v.c);
    splits.push({ from: relations[i], x: v.x, closure: v.c, rest });
    relations.splice(i, 1, v.c, rest);
  }
  return { relations, splits };
}

/** Name of a tableau cell: aⱼ for 0, otherwise b followed by the row it came from and the column (1-based). */
export const cellName = (v, col) => (v === 0 ? `a${col + 1}` : `b${v > 9 || col > 8 ? `${v},` : v}${col + 1}`);

/**
 * Lossless-join test by the tableau chase (Aho, Beeri & Ullman). Row i starts with aⱼ in the columns of relation i and bᵢⱼ elsewhere;
 * for each FD, rows that agree on its left side are made to agree on its right side (an a wins, else the lower row's b).
 * Lossless exactly when some row ends as all a's. Cells are numbers: 0 is aⱼ, k > 0 is the b of row k.
 */
export function chase(rel, parts) {
  const cols = rel.attrs.map((_, j) => j);
  const t = parts.map((p, i) => cols.map((j) => (p & (1 << j) ? 0 : i + 1)));
  const steps = [];
  for (let changed = true; changed;) {
    changed = false;
    for (const fd of rel.fds) {
      const left = cols.filter((j) => fd.lhs & (1 << j));
      const groups = new Map();
      t.forEach((row, r) => {
        const key = left.map((j) => row[j]).join();
        groups.set(key, [...(groups.get(key) ?? []), r]);
      });
      for (const group of groups.values()) {
        if (group.length < 2) continue;
        for (const j of cols.filter((c) => fd.rhs & (1 << c))) {
          const lowest = Math.min(...group.map((r) => t[r][j]));
          for (const old of new Set(group.map((r) => t[r][j]))) {
            if (old === lowest) continue;
            for (const row of t) if (row[j] === old) row[j] = lowest;
            steps.push({ fd, col: j, from: old, to: lowest, rows: group });
            changed = true;
          }
        }
      }
    }
  }
  return { tableau: t, steps, lossless: t.some((row) => row.every((v) => v === 0)) };
}

/** Dependency-preservation test (Ullman): grow Z = X by Z ∪ ((Z ∩ Rᵢ)⁺ ∩ Rᵢ) until it stops; X → Y is preserved when Y ⊆ Z. */
export function preservation(fds, parts) {
  return fds.map((fd) => {
    let z = fd.lhs;
    for (let again = true; again;) {
      again = false;
      for (const p of parts) {
        const grown = cl(z & p, fds) & p;
        if (!has(z, grown)) {
          z |= grown;
          again = true;
        }
      }
    }
    return { fd, z, preserved: has(z, fd.rhs) };
  });
}

/** Does `fds` imply each dependency of `other`? Each result holds the closure of the left side. */
export const impliedBy = (fds, other) => other.map((fd) => {
  const c = cl(fd.lhs, fds);
  return { fd, closure: c, implied: has(c, fd.rhs) };
});

/** One relation per line, written ABD, "A, B, D" or R1(A, B, D); together they must hold every attribute. */
export function parseDecomposition(rel, text, { max = 20 } = {}) {
  const ls = lines(text);
  if (!ls.length) fail('Decomposition: enter one relation per line, such as ABD');
  if (ls.length > max) fail(`Decomposition: at most ${max} relations`);
  const parts = ls.map((l, i) => {
    const inner = l.replace(/^[A-Za-z]\w*\s*\((.*)\)$/s, '$1').trim();
    if (!inner) fail(`Relation ${i + 1}: list its attributes`);
    return rel.set(inner, `Relation ${i + 1}`);
  });
  const missing = rel.all & ~parts.reduce((a, p) => a | p, 0);
  if (missing) fail(`Decomposition: every attribute must be in some relation (missing ${showSet(rel, missing)})`);
  return parts;
}
