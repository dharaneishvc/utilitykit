// Educational cryptography: number theory (BigInt) and classical ciphers. Pure.

import { fail } from '../core/kit.js';

export const mod = (a, m) => ((a % m) + m) % m;

export function modPow(b, e, m) {
  let r = 1n;
  let x = mod(b, m);
  for (let k = e; k > 0n; k >>= 1n) {
    if (k & 1n) r = (r * x) % m;
    x = (x * x) % m;
  }
  return m === 1n ? 0n : r;
}

/** Extended Euclid table: rows { q, r, s, t } with a·s + b·t = r. */
export function extendedEuclid(a, b) {
  const signA = a < 0n ? -1n : 1n;
  const signB = b < 0n ? -1n : 1n;
  const rows = [{ q: null, r: a * signA, s: 1n, t: 0n }, { q: null, r: b * signB, s: 0n, t: 1n }];
  while (rows[rows.length - 1].r !== 0n) {
    const [p, c] = rows.slice(-2);
    const q = p.r / c.r;
    rows.push({ q, r: p.r - q * c.r, s: p.s - q * c.s, t: p.t - q * c.t });
  }
  const g = rows[rows.length - 2];
  return { gcd: g.r, x: g.s * signA, y: g.t * signB, rows };
}

export function modInverse(a, m) {
  const { gcd, x } = extendedEuclid(mod(a, m), m);
  return gcd === 1n ? mod(x, m) : null;
}

export const gcd = (a, b) => (b ? gcd(b, a % b) : a);

export function isPrime(n) {
  if (n < 2 || !Number.isInteger(n)) return false;
  if (n % 2 === 0) return n === 2;
  for (let d = 3; d * d <= n; d += 2) if (n % d === 0) return false;
  return true;
}

export function primeFactors(n) {
  const fs = [];
  for (let d = 2; d * d <= n; d++) {
    if (n % d === 0) {
      fs.push(d);
      while (n % d === 0) n /= d;
    }
  }
  if (n > 1) fs.push(n);
  return fs;
}

/** Is g a primitive root modulo the prime p? */
export function isPrimitiveRoot(g, p) {
  if (g <= 0 || g >= p) return false;
  const P = BigInt(p);
  return primeFactors(p - 1).every((q) => modPow(BigInt(g), BigInt((p - 1) / q), P) !== 1n);
}

/* ---------- Classical ciphers ---------- */

const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const lettersOnly = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z]/g, '');

export function playfairSquare(key) {
  const seen = [];
  for (const ch of (lettersOnly(key) + A).replace(/J/g, 'I')) if (!seen.includes(ch)) seen.push(ch);
  return seen;
}

/** Plaintext digraphs: J→I, split doubled letters with X (Q for XX), pad with X. */
export function playfairDigraphs(text) {
  const t = lettersOnly(text).replace(/J/g, 'I');
  const pairs = [];
  for (let i = 0; i < t.length; ) {
    const a = t[i];
    const b = t[i + 1];
    const filler = a === 'X' ? 'Q' : 'X';
    if (b == null || b === a) { pairs.push(a + filler); i += 1; } else { pairs.push(a + b); i += 2; }
  }
  return pairs;
}

export function playfair(text, key, decrypt = false) {
  const sq = playfairSquare(key);
  const pos = (c) => { const i = sq.indexOf(c); return [Math.floor(i / 5), i % 5]; };
  const at = (r, c) => sq[mod(r, 5) * 5 + mod(c, 5)];
  const d = decrypt ? -1 : 1;
  let pairs;
  if (decrypt) {
    const t = lettersOnly(text).replace(/J/g, 'I');
    if (t.length % 2) fail('Playfair ciphertext must have an even number of letters');
    pairs = t.match(/../g) || [];
    if (pairs.some((p) => p[0] === p[1])) fail('Not valid Playfair ciphertext: a pair has two identical letters');
  } else pairs = playfairDigraphs(text);
  const out = pairs.map((p) => {
    const [r1, c1] = pos(p[0]);
    const [r2, c2] = pos(p[1]);
    if (r1 === r2) return { p, c: at(r1, c1 + d) + at(r2, c2 + d), rule: 'same row' };
    if (c1 === c2) return { p, c: at(r1 + d, c1) + at(r2 + d, c2), rule: 'same column' };
    return { p, c: at(r1, c2) + at(r2, c1), rule: 'rectangle' };
  });
  return { square: sq, pairs: out, result: out.map((x) => x.c).join('') };
}

/** Hill key from 4/9 numbers or 4/9 letters (A = 0). */
export function parseHillKey(s) {
  const t = String(s ?? '').trim();
  let xs;
  if (/^[A-Za-z]+$/.test(t)) xs = [...t.toUpperCase()].map((c) => A.indexOf(c));
  else {
    xs = t.split(/[\s,;]+/).filter(Boolean).map(Number);
    if (xs.some((x) => !Number.isInteger(x))) fail('Key: enter 4 or 9 whole numbers, or a 4- or 9-letter word');
  }
  const n = xs.length === 4 ? 2 : xs.length === 9 ? 3 : 0;
  if (!n) fail('Key must have 4 entries (2×2) or 9 entries (3×3)');
  return Array.from({ length: n }, (_, i) => xs.slice(i * n, i * n + n).map((x) => mod(x, 26)));
}

const det = (k) => (k.length === 2
  ? k[0][0] * k[1][1] - k[0][1] * k[1][0]
  : k[0][0] * (k[1][1] * k[2][2] - k[1][2] * k[2][1]) - k[0][1] * (k[1][0] * k[2][2] - k[1][2] * k[2][0]) + k[0][2] * (k[1][0] * k[2][1] - k[1][1] * k[2][0]));

/** Inverse of a Hill key mod 26 (adjugate × det⁻¹), or a user error. */
export function hillInverse(k) {
  const n = k.length;
  const dt = mod(det(k), 26);
  const di = modInverse(BigInt(dt), 26n);
  if (di == null) fail(`Key is not invertible mod 26 (determinant ${dt} shares a factor with 26)`);
  const minor = (i, j) => k.filter((_, r) => r !== i).map((row) => row.filter((_, c) => c !== j));
  const cof = (i, j) => (n === 2 ? k[1 - i][1 - j] : det(minor(i, j))) * ((i + j) % 2 ? -1 : 1);
  return { det: dt, detInv: Number(di), inv: Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => mod(cof(j, i) * Number(di), 26))) };
}

export function hill(text, key, decrypt = false) {
  const n = key.length;
  const inv = hillInverse(key);
  const m = decrypt ? inv.inv : key;
  let t = lettersOnly(text);
  if (!t) fail('Enter some letters');
  if (decrypt && t.length % n) fail(`Ciphertext length must be a multiple of ${n}`);
  while (t.length % n) t += 'X';
  const blocks = [];
  for (let i = 0; i < t.length; i += n) {
    const v = [...t.slice(i, i + n)].map((c) => A.indexOf(c));
    const r = m.map((row) => mod(row.reduce((s, x, j) => s + x * v[j], 0), 26));
    blocks.push({ p: t.slice(i, i + n), v, r, c: r.map((x) => A[x]).join('') });
  }
  return { blocks, result: blocks.map((b) => b.c).join('') };
}

/** Affine cipher E(x) = (a·x + b) mod 26, keeping case and non-letters. */
export function affine(text, a, b, decrypt = false) {
  const ai = modInverse(BigInt(a), 26n);
  if (ai == null) fail(`a = ${a} must be coprime with 26 (use 1, 3, 5, 7, 9, 11, 15, 17, 19, 21, 23 or 25)`);
  return String(text).replace(/[A-Za-z]/g, (ch) => {
    const base = ch <= 'Z' ? 65 : 97;
    const x = ch.charCodeAt(0) - base;
    const y = decrypt ? mod(Number(ai) * (x - b), 26) : mod(a * x + b, 26);
    return String.fromCharCode(base + y);
  });
}

/** Rail index of each position in the zigzag. */
export function railPattern(len, rails) {
  const cycle = 2 * (rails - 1);
  return Array.from({ length: len }, (_, i) => {
    const k = i % cycle;
    return k < rails ? k : cycle - k;
  });
}

export function railFence(text, rails, decrypt = false) {
  const chars = [...text];
  if (rails < 2 || rails >= chars.length) return chars.join('');
  const pat = railPattern(chars.length, rails);
  const order = pat.map((r, i) => [r, i]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).map((x) => x[1]);
  if (!decrypt) return order.map((i) => chars[i]).join('');
  const out = Array(chars.length);
  order.forEach((pos, k) => { out[pos] = chars[k]; });
  return out.join('');
}

/** Column read order for a transposition key (ties by position). */
export function keyOrder(key) {
  const k = [...key.toUpperCase()];
  return k.map((c, i) => [c, i]).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] - b[1])).map((x) => x[1]);
}

export function columnar(text, key, decrypt = false, pad = '') {
  const cols = [...key].length;
  const order = keyOrder(key);
  let chars = [...text];
  if (!decrypt && pad) while (chars.length % cols) chars.push(pad);
  const L = chars.length;
  const rows = Math.ceil(L / cols);
  const colLen = (c) => Math.floor(L / cols) + (c < L % cols ? 1 : 0);
  const grid = Array.from({ length: rows }, () => Array(cols).fill(''));
  if (!decrypt) {
    chars.forEach((ch, i) => { grid[Math.floor(i / cols)][i % cols] = ch; });
    return { grid, result: order.map((c) => grid.map((r) => r[c]).join('')).join(''), order };
  }
  let k = 0;
  for (const c of order) for (let r = 0; r < colLen(c); r++) grid[r][c] = chars[k++];
  chars = grid.flat().join('');
  return { grid, result: chars, order };
}
