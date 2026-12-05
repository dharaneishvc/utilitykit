// Discrete mathematics: counting numbers, inclusion–exclusion and graph checks. Pure: no DOM access.

import { fail } from '../core/kit.js';

/** Rows [n, Catalan, Stirling S(n, k), Bell, derangements] for n = 0…N (BigInt). */
export function countingTable(N, k) {
  const out = [];
  let cat = 1n;
  let S = [1n]; // S(n, j) for j = 0…n
  let bellRow = [1n];
  let d0 = 1n;
  let d1 = 0n;
  for (let n = 0; n <= N; n++) {
    if (n > 0) {
      cat = (cat * 2n * BigInt(2 * n - 1)) / BigInt(n + 1);
      const next = [0n];
      for (let j = 1; j <= n; j++) next.push(BigInt(j) * (S[j] ?? 0n) + S[j - 1]);
      S = next;
      const nb = [bellRow[bellRow.length - 1]];
      for (const v of bellRow) nb.push(nb[nb.length - 1] + v);
      bellRow = nb;
    }
    const der = n === 0 ? 1n : n === 1 ? 0n : BigInt(n - 1) * (d0 + d1);
    if (n >= 2) { d0 = d1; d1 = der; }
    out.push([n, cat, S[k] ?? 0n, bellRow[0], der]);
  }
  return out;
}

const gcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };

/** Count of 1…N divisible by at least one of ds, with per-level sums. */
export function inclusionExclusion(N, ds) {
  const n = ds.length;
  const level = new Array(n + 1).fill(0n);
  for (let mask = 1; mask < 1 << n; mask++) {
    let l = 1n;
    let bits = 0;
    for (let i = 0; i < n; i++) if (mask & (1 << i)) { l = (l / gcd(l, ds[i])) * ds[i]; bits++; if (l > N) break; }
    if (l <= N) level[bits] += N / l;
  }
  const any = level.reduce((s, v, i) => (i % 2 ? s + v : s - v), 0n);
  return { any, level };
}

/** Havel–Hakimi test. Returns { graphical, steps: [[seq, action]] }. */
export function havelHakimi(deg) {
  let seq = [...deg].sort((a, b) => b - a);
  const steps = [];
  const total = deg.reduce((a, b) => a + b, 0);
  if (total % 2) return { graphical: false, reason: `the degree sum ${total} is odd`, steps };
  for (let guard = 0; guard <= deg.length; guard++) {
    if (seq.every((d) => d === 0)) { steps.push([seq.join(', '), 'All zeros: graphical']); return { graphical: true, steps }; }
    const d = seq[0];
    const rest = seq.slice(1);
    if (d > rest.length) { steps.push([seq.join(', '), `Remove ${d}: only ${rest.length} other vertices`]); return { graphical: false, reason: `a vertex needs degree ${d} but only ${rest.length} others remain`, steps }; }
    for (let i = 0; i < d; i++) rest[i]--;
    steps.push([seq.join(', '), `Remove ${d}, subtract 1 from the next ${d}`]);
    if (rest.some((x) => x < 0)) { steps.push([rest.join(', '), 'A degree became negative']); return { graphical: false, reason: 'a degree became negative', steps }; }
    seq = rest.sort((a, b) => b - a);
  }
  return { graphical: false, reason: 'no reduction possible', steps };
}

/** Parse an undirected edge list ("1-2, 2-3" or lines "A B"). */
export function parseEdges(text) {
  const items = String(text ?? '').split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
  if (!items.length) fail('Enter edges like "1-2, 2-3, 3-1"');
  if (items.length > 2000) fail('At most 2000 edges');
  return items.map((it, i) => {
    const p = it.split(/\s*[-–—]\s*|\s+/).filter(Boolean);
    if (p.length !== 2) fail(`Edge ${i + 1} ("${it.slice(0, 20)}"): write it as u-v`);
    if (p.some((v) => v.length > 20)) fail(`Edge ${i + 1}: vertex name is too long`);
    return p;
  });
}

/** Degrees, connectivity and Euler path/circuit existence. */
export function graphInfo(edges) {
  const deg = new Map();
  const adj = new Map();
  const touch = (v) => { if (!deg.has(v)) { deg.set(v, 0); adj.set(v, new Set()); } };
  for (const [u, v] of edges) {
    touch(u); touch(v);
    deg.set(u, deg.get(u) + 1);
    deg.set(v, deg.get(v) + 1);
    adj.get(u).add(v);
    adj.get(v).add(u);
  }
  const vs = [...deg.keys()];
  const seen = new Set([vs[0]]);
  const stack = [vs[0]];
  while (stack.length) for (const w of adj.get(stack.pop())) if (!seen.has(w)) { seen.add(w); stack.push(w); }
  const odd = vs.filter((v) => deg.get(v) % 2);
  const connected = seen.size === vs.length;
  return { vs, deg, odd, connected, sum: vs.reduce((s, v) => s + deg.get(v), 0), loops: edges.filter(([u, v]) => u === v).length };
}
