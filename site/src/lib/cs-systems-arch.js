// Cache simulation, pipeline timing, and Booth multiplication / binary division register traces. Pure: no DOM access.

import { fail, sum } from '../core/kit.js';
import { lines } from './cs-parse.js';

const isPow2 = (x) => Number.isInteger(x) && x > 0 && (x & (x - 1)) === 0; // x is at most 2^30 here
const log2 = (x) => 31 - Math.clz32(x);

/* ---------- Cache ---------- */

export const MAPPINGS = { direct: 'Direct-mapped', set: 'Set-associative', full: 'Fully associative' };

/** Byte addresses in decimal or 0x hex, separated by commas, semicolons or spaces. */
export function parseAddresses(text, bits, max = 200) {
  const tokens = String(text ?? '').split(/[\s,;]+/).filter(Boolean);
  if (!tokens.length) fail('Enter at least one address');
  if (tokens.length > max) fail(`Enter at most ${max} addresses`);
  return tokens.map((t) => {
    const hex = /^0x([0-9a-f]{1,8})$/i.exec(t);
    if (!hex && !/^\d{1,10}$/.test(t)) fail(`"${t.slice(0, 20)}" is not an address; write decimal or 0x hex such as 0x1A`);
    const a = hex ? parseInt(hex[1], 16) : Number(t);
    if (a >= 2 ** bits) fail(`Address ${t} does not fit in ${bits} bits (the largest is ${2 ** bits - 1})`);
    return a;
  });
}

/** Offset, index and tag widths of a cache, and its storage (valid bit + tag + data per line). */
export function cacheGeometry({ map, size, block, ways, abits }) {
  if (!isPow2(size)) fail('Cache size must be a power of two');
  if (!isPow2(block)) fail('Block size must be a power of two');
  if (block > size) fail('The block cannot be larger than the whole cache');
  const lineCount = size / block;
  const w = map === 'direct' ? 1 : map === 'full' ? lineCount : ways;
  if (!isPow2(w)) fail('Ways per set must be a power of two: 1, 2, 4, 8 ...');
  if (w > lineCount) fail(`The cache has only ${lineCount} line${lineCount > 1 ? 's' : ''}, so it cannot have ${w} ways`);
  const sets = lineCount / w;
  const offsetBits = log2(block);
  const indexBits = log2(sets);
  const tagBits = abits - offsetBits - indexBits;
  if (tagBits < 0) fail(`A ${abits}-bit address is too short: this cache needs ${offsetBits + indexBits} bits for the offset and index`);
  return { lines: lineCount, ways: w, sets, offsetBits, indexBits, tagBits, storageBits: lineCount * (1 + tagBits + 8 * block) };
}

/** "tag | index | offset" in binary; an empty field shows as "–". */
export function addressFields(addr, g, abits) {
  const b = addr.toString(2).padStart(abits, '0');
  const t = g.tagBits;
  const i = t + g.indexBits;
  return [b.slice(0, t), b.slice(t, i), b.slice(i)].map((s) => s || '–').join(' | ');
}

/**
 * Replay byte addresses through the cache. Each set keeps its blocks oldest first: LRU moves a block to the end on
 * every hit, FIFO leaves the fill order alone. A miss on a block seen before is a conflict or capacity miss.
 */
export function simulateCache(addrs, g, { block, policy }) {
  const sets = new Map();
  const seen = new Set();
  let hits = 0;
  let compulsory = 0;
  const rows = addrs.map((addr) => {
    const blockNo = Math.floor(addr / block);
    const index = blockNo % g.sets;
    const set = sets.get(index) ?? [];
    sets.set(index, set);
    const at = set.indexOf(blockNo);
    const hit = at >= 0;
    const first = !seen.has(blockNo);
    let evicted = null;
    if (hit) {
      hits++;
      if (policy === 'lru') set.push(set.splice(at, 1)[0]);
    } else {
      if (first) compulsory++;
      if (set.length === g.ways) evicted = set.shift();
      set.push(blockNo);
    }
    seen.add(blockNo);
    return { addr, block: blockNo, index, tag: Math.floor(blockNo / g.sets), hit, first, evicted, after: [...set] };
  });
  const misses = addrs.length - hits;
  const final = [...sets].filter(([, s]) => s.length).sort((a, b) => a[0] - b[0]);
  return { rows, hits, misses, compulsory, other: misses - compulsory, final };
}

/* ---------- Pipeline ---------- */

/** Stall sources from lines "name, frequency per instruction, penalty cycles" (commas or spaces). */
export function parseStalls(text, max = 20) {
  const ls = lines(text);
  if (ls.length > max) fail(`At most ${max} stall sources`);
  return ls.map((l, i) => {
    const m = /^(.*?)[,\s]+([-+\d.eE]+)[,\s]+([-+\d.eE]+)$/.exec(l);
    const [freq, penalty] = m ? [Number(m[2]), Number(m[3])] : [NaN, NaN];
    if (!m || !m[1].trim() || !Number.isFinite(freq) || !Number.isFinite(penalty)) fail(`Line ${i + 1}: write "name, frequency per instruction, penalty cycles"`);
    if (freq < 0 || freq > 10) fail(`Line ${i + 1}: the frequency is the number of events per instruction, between 0 and 10`);
    if (penalty < 0 || penalty > 10000) fail(`Line ${i + 1}: the penalty is between 0 and 10000 cycles`);
    return { name: m[1].trim(), freq, penalty };
  });
}

/** Pipeline timing (ps): single-cycle machine versus k stages with a register delay, plus CPI with stalls. */
export function pipelineStats({ delays, latch, n, stalls }) {
  const k = delays.length;
  const tNp = sum(delays);
  const slowest = Math.max(...delays);
  const tP = slowest + latch;
  const total = (k + n - 1) * tP;
  const serial = n * tNp;
  const speedup = serial / total;
  const stallsPerInstr = sum(stalls.map((s) => s.freq * s.penalty));
  const cpi = 1 + stallsPerInstr;
  const withStalls = (k - 1 + n * cpi) * tP;
  return {
    k, tNp, tP, slowest, slowStage: delays.indexOf(slowest) + 1, total, serial, speedup,
    limit: tNp / tP, efficiency: speedup / k, mips: (n / total) * 1e6, ghz: 1000 / tP,
    stallsPerInstr, cpi, withStalls, speedupStalls: serial / withStalls, bound: k / cpi,
  };
}

/** 271080 → "271.08 ns". */
export function psText(ps) {
  const [name, f] = [['s', 1e12], ['ms', 1e9], ['µs', 1e6], ['ns', 1e3]].find(([, f]) => ps >= f) ?? ['ps', 1];
  return `${Number((ps / f).toPrecision(6))} ${name}`;
}

/* ---------- Booth multiplication and binary division ---------- */

/** Two's-complement bits of v in w bits. */
export const bin = (v, w) => {
  const m = 2 ** w;
  return (((v % m) + m) % m).toString(2).padStart(w, '0');
};

const noFit = (name, v, n, lo, hi) => `${name} = ${v} does not fit in ${n} bits (${lo} to ${hi}); raise the register width`;

/** Booth digit from the examined bits: radix 2 uses Q−1 − Q0, radix 4 uses Q−1 + Q0 − 2·Q1. */
const digit = (q, qm, r) => (r === 1 ? qm - (q % 2) : qm + (q % 2) - 2 * (Math.floor(q / 2) % 2));

/**
 * Booth multiplication with n-bit signed registers: radix 2 shifts one bit per cycle, radix 4 (modified Booth) two.
 * The add or subtract uses exact integers, so the most negative multiplicand needs no extra adder bit.
 */
export function boothMultiply(x, y, n, radix) {
  const r = radix === 4 ? 2 : 1;
  const w = n + (n % r);
  const [lo, hi] = [-(2 ** (n - 1)), 2 ** (n - 1) - 1];
  if (x < lo || x > hi) fail(noFit('Multiplicand', x, n, lo, hi));
  if (y < lo || y > hi) fail(noFit('Multiplier', y, n, lo, hi));
  const mod = 2 ** w;
  let a = 0;
  let q = ((y % mod) + mod) % mod;
  let qm = 0;
  let ops = 0;
  const rows = [{ step: 'Start', seen: '', op: 'A = 0, Q = multiplier, Q−1 = 0', a: bin(a, w), q: bin(q, w), qm }];
  for (let i = 1; i <= w / r; i++) {
    const d = digit(q, qm, r);
    const seen = (r === 1 ? [q % 2, qm] : [Math.floor(q / 2) % 2, q % 2, qm]).join(' ');
    if (d) {
      a += d * x;
      ops++;
    }
    const low = ((a % 2 ** r) + 2 ** r) % 2 ** r;
    qm = Math.floor(q / 2 ** (r - 1)) % 2;
    q = Math.floor(q / 2 ** r) + low * 2 ** (w - r);
    a = Math.floor(a / 2 ** r);
    const add = d ? `A ← A ${d > 0 ? '+' : '−'} ${Math.abs(d) > 1 ? Math.abs(d) : ''}M` : 'No add';
    rows.push({ step: i, seen, op: `${add}; ASR${r > 1 ? ' by 2' : ''}`, a: bin(a, w), q: bin(q, w), qm });
  }
  const product = a * mod + q;
  return { width: w, rows, ops, product, bits2n: bin(product, 2 * w), bitsN: bin(product, n), fitsN: product >= lo && product <= hi };
}

/**
 * Unsigned n-bit division with the A, Q, M registers: A (n + 1 bits) holds the partial remainder, Q the dividend,
 * which is replaced by the quotient one bit per cycle.
 */
export function divide(x, y, n, restoring) {
  const max = 2 ** n - 1;
  if (x < 0 || y < 1) fail('Division needs a dividend of 0 or more and a divisor of 1 or more');
  if (x > max || y > max) fail(`Dividend and divisor must fit in ${n} bits (0 to ${max}); raise the register width`);
  let a = 0;
  let q = x;
  let ops = 0;
  let restores = 0;
  const rows = [{ step: 'Start', op: 'A = 0, Q = dividend, M = divisor', a: bin(a, n + 1), q: bin(q, n) }];
  for (let i = 1; i <= n; i++) {
    const wasNegative = a < 0;
    a = 2 * a + Math.floor(q / 2 ** (n - 1));
    q = (q * 2) % 2 ** n;
    let op;
    if (restoring) {
      ops++;
      if (a - y < 0) {
        restores++;
        ops++;
        op = `Shift left; A − M = ${a - y} < 0, so restore A; Q0 = 0`;
      } else {
        a -= y;
        q += 1;
        op = `Shift left; A − M = ${a} ≥ 0, so keep it; Q0 = 1`;
      }
    } else {
      ops++;
      a += wasNegative ? y : -y;
      q += a >= 0 ? 1 : 0;
      op = `Shift left; A was ${wasNegative ? 'negative' : 'not negative'}, so A ← A ${wasNegative ? '+' : '−'} M = ${a}; Q0 = ${a >= 0 ? 1 : 0}`;
    }
    rows.push({ step: i, op, a: bin(a, n + 1), q: bin(q, n) });
  }
  const correction = !restoring && a < 0;
  if (correction) {
    a += y;
    ops++;
    rows.push({ step: 'Fix', op: 'A is negative, so add M back: A ← A + M', a: bin(a, n + 1), q: bin(q, n) });
  }
  return { rows, quotient: q, remainder: a, ops, restores, correction };
}
