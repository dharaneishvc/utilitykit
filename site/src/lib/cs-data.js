// Data representation and coding theory helpers (IEEE-754, BCD/Gray, Hamming, CRC, Huffman…). Pure.

import { fail } from '../core/kit.js';

export const FLOAT = {
  single: { bits: 32, eb: 8, mb: 23, bias: 127 },
  double: { bits: 64, eb: 11, mb: 52, bias: 1023 },
};

/** Bit pattern (BigInt) of x stored as an IEEE-754 single or double. */
export function floatBits(x, prec) {
  const dv = new DataView(new ArrayBuffer(8));
  if (prec === 'single') {
    dv.setFloat32(0, x);
    return BigInt(dv.getUint32(0));
  }
  dv.setFloat64(0, x);
  return dv.getBigUint64(0);
}

/** Decode an IEEE-754 bit pattern into its fields, value and class. */
export function decodeFloat(bits, prec) {
  const f = FLOAT[prec];
  const dv = new DataView(new ArrayBuffer(8));
  let value;
  if (prec === 'single') {
    dv.setUint32(0, Number(bits));
    value = dv.getFloat32(0);
  } else {
    dv.setBigUint64(0, bits);
    value = dv.getFloat64(0);
  }
  const bin = bits.toString(2).padStart(f.bits, '0');
  const sign = bin[0];
  const exp = bin.slice(1, 1 + f.eb);
  const man = bin.slice(1 + f.eb);
  const e = parseInt(exp, 2);
  const frac = /1/.test(man);
  const kind = e === 0 ? (frac ? 'Subnormal' : 'Zero') : e === 2 ** f.eb - 1 ? (frac ? 'Not a number (qNaN/sNaN)' : 'Infinity') : 'Normal';
  return {
    value, bin, sign, exp, man, e, kind,
    unbiased: kind === 'Normal' ? e - f.bias : 1 - f.bias,
    significand: (kind === 'Normal' ? 1 : 0) + parseInt(man, 2) / 2 ** f.mb,
    hex: bits.toString(16).toUpperCase().padStart(f.bits / 4, '0'),
  };
}

/** Parse a non-negative binary string (spaces allowed). */
export function parseBits(s, label = 'Bits', maxLen = 64) {
  const b = String(s ?? '').replace(/[\s_]/g, '');
  if (!b) fail(`${label}: enter some bits (0 and 1)`);
  if (!/^[01]+$/.test(b)) fail(`${label}: use only 0 and 1`);
  if (b.length > maxLen) fail(`${label}: at most ${maxLen} bits`);
  return b;
}

/** Split a bit string into groups of 4 from the right. */
export const nibbles = (b) => b.padStart(Math.ceil(b.length / 4) * 4, '0').replace(/(.{4})(?=.)/g, '$1 ');

export const toGray = (n) => n ^ (n >> 1n);
export function fromGray(g) {
  let b = g;
  for (let s = g >> 1n; s; s >>= 1n) b ^= s;
  return b;
}

/** Decimal digits from 4-bit groups: offset 0 = BCD 8421, 3 = Excess-3. */
export function decodeDigitCode(bits, offset, label) {
  const b = bits.padStart(Math.ceil(bits.length / 4) * 4, '0');
  let digits = '';
  for (let i = 0; i < b.length; i += 4) {
    const d = parseInt(b.slice(i, i + 4), 2) - offset;
    if (d < 0 || d > 9) fail(`${label}: group ${b.slice(i, i + 4)} is not a valid code (allowed ${offset === 0 ? '0000–1001' : '0011–1100'})`);
    digits += d;
  }
  return BigInt(digits);
}

export const encodeDigits = (n, offset) => [...n.toString()].map((d) => (Number(d) + offset).toString(2).padStart(4, '0')).join(' ');

/** Patterns of signed integer x in n bits (null when out of range). */
export function signedPatterns(x, n) {
  const N = BigInt(n);
  const half = 1n << (N - 1n);
  const mod = 1n << N;
  const abs = x < 0n ? -x : x;
  const fits = abs < half;
  const bin = (p) => (p == null ? null : p.toString(2).padStart(n, '0'));
  return {
    sm: bin(fits ? (x < 0n ? half + abs : x) : null),
    ones: bin(fits ? (x < 0n ? mod - 1n + x : x) : null),
    twos: bin(x >= -half && x < half ? (x < 0n ? mod + x : x) : null),
    excess: bin(x >= -half && x < half ? x + half : null),
    half,
  };
}

/** Interpret an n-bit pattern under each signed representation. */
export function signedValues(p, n) {
  const N = BigInt(n);
  const half = 1n << (N - 1n);
  const mod = 1n << N;
  const neg = p >= half;
  return {
    unsigned: p,
    sm: neg ? -(p - half) : p,
    ones: neg ? -(mod - 1n - p) : p,
    twos: neg ? p - mod : p,
    excess: p - half,
    negZero: p === half ? 'sm' : p === mod - 1n ? 'ones' : null,
  };
}

/** Per-character UTF-8 and UTF-16 encoding. */
export function encodeText(s) {
  const enc = new TextEncoder();
  return Array.from(s, (ch) => {
    const cp = ch.codePointAt(0);
    const units = [];
    for (let i = 0; i < ch.length; i++) units.push(ch.charCodeAt(i));
    return { ch, cp, utf8: [...enc.encode(ch)], utf16: units };
  });
}

export const hex = (n, w = 2) => n.toString(16).toUpperCase().padStart(w, '0');

/** Hamming SEC code word for data bits (parity bits at positions 1, 2, 4, …). */
export function hammingEncode(data, odd = false) {
  const k = data.length;
  let r = 0;
  while (2 ** r < k + r + 1) r++;
  const n = k + r;
  const code = Array(n + 1).fill(0);
  const role = [];
  let j = 0;
  for (let p = 1; p <= n; p++) {
    if ((p & (p - 1)) === 0) role[p] = `P${p}`;
    else {
      code[p] = Number(data[j++]);
      role[p] = `D${j}`;
    }
  }
  for (let p = 1; p <= n; p <<= 1) {
    let x = odd ? 1 : 0;
    for (let q = 1; q <= n; q++) if (q & p && q !== p) x ^= code[q];
    code[p] = x;
  }
  return { r, n, code: code.slice(1).join(''), role: role.slice(1) };
}

/** Syndrome, corrected word and data for a received Hamming code word. */
export function hammingDecode(word, odd = false) {
  const n = word.length;
  const bit = (q) => Number(word[q - 1]);
  let syndrome = 0;
  const checks = [];
  for (let p = 1; p <= n; p <<= 1) {
    let x = odd ? 1 : 0;
    for (let q = 1; q <= n; q++) if (q & p) x ^= bit(q);
    checks.push({ p, ok: x === 0 });
    if (x) syndrome += p;
  }
  const fixable = syndrome > 0 && syndrome <= n;
  const corrected = fixable ? word.slice(0, syndrome - 1) + (word[syndrome - 1] === '1' ? '0' : '1') + word.slice(syndrome) : word;
  let data = '';
  for (let q = 1; q <= n; q++) if (q & (q - 1)) data += corrected[q - 1];
  return { syndrome, checks, fixable, corrected, data };
}

/** Generator from binary ("1011") or polynomial ("x^3 + x + 1") notation. */
export function parseGenerator(s) {
  const t = String(s ?? '').replace(/\s+/g, '').toLowerCase();
  if (!t) fail('Enter a generator, e.g. 1011 or x^3+x+1');
  let bits;
  if (/^[01]+$/.test(t)) bits = t.replace(/^0+/, '');
  else {
    const degs = new Set();
    for (const term of t.split('+')) {
      const m = /^(?:1|x(?:\^(\d{1,2}))?)$/.exec(term);
      if (!m) fail(`Generator: cannot read term "${term.slice(0, 20)}" (use x^k, x or 1)`);
      const d = term === '1' ? 0 : m[1] ? Number(m[1]) : 1;
      if (degs.has(d)) fail('Generator: repeated term');
      degs.add(d);
    }
    const top = Math.max(...degs);
    bits = '';
    for (let d = top; d >= 0; d--) bits += degs.has(d) ? '1' : '0';
  }
  if (bits.length < 2) fail('Generator must have degree at least 1');
  if (bits.length > 33) fail('Generator degree must be at most 32');
  return bits;
}

/** Polynomial string for a bit string. */
export function poly(bits) {
  const n = bits.length - 1;
  const terms = [];
  for (let i = 0; i <= n; i++) {
    if (bits[i] !== '1') continue;
    const d = n - i;
    terms.push(d === 0 ? '1' : d === 1 ? 'x' : `x^${d}`);
  }
  return terms.join(' + ') || '0';
}

/** Modulo-2 long division. Returns remainder and each XOR step. */
export function mod2Divide(dividend, gen) {
  const a = dividend.split('');
  const g = gen.length;
  const steps = [];
  for (let i = 0; i + g <= a.length; i++) {
    const before = a.slice(i, i + g).join('');
    const lead = a[i] === '1';
    const div = lead ? gen : '0'.repeat(g);
    for (let j = 0; j < g; j++) a[i + j] = a[i + j] === div[j] ? '0' : '1';
    steps.push({ pos: i, before, div, after: a.slice(i, i + g).join(''), q: lead ? '1' : '0' });
  }
  return { remainder: a.slice(-(g - 1)).join(''), quotient: steps.map((s) => s.q).join(''), steps };
}

/** 16-bit one's-complement sum with end-around carry. */
export function onesComplementSum(words) {
  let s = 0;
  const steps = words.map((w) => {
    s += w;
    const carry = s > 0xffff;
    s = (s & 0xffff) + (s >>> 16);
    return { w, s, carry };
  });
  return { sum: s, checksum: ~s & 0xffff, steps };
}

/** Huffman codes for [[symbol, weight]] (ties: lower weight, then earlier creation goes left). */
export function huffman(freqs) {
  if (freqs.length === 1) return { codes: new Map([[freqs[0][0], '0']]), merges: [] };
  let id = 0;
  const pq = freqs.map(([s, f]) => ({ f, s, id: id++ }));
  const merges = [];
  const label = (n) => n.s ?? `(${n.f})`;
  while (pq.length > 1) {
    pq.sort((a, b) => a.f - b.f || a.id - b.id);
    const l = pq.shift();
    const r = pq.shift();
    merges.push([label(l), label(r), l.f + r.f]);
    pq.push({ f: l.f + r.f, l, r, id: id++ });
  }
  const codes = new Map();
  const walk = (n, c) => {
    if (n.s != null) codes.set(n.s, c);
    else {
      walk(n.l, `${c}0`);
      walk(n.r, `${c}1`);
    }
  };
  walk(pq[0], '');
  return { codes, merges };
}

/** Shannon entropy (bits) of a probability vector. */
export const entropy = (ps) => -ps.reduce((a, p) => a + (p > 0 ? p * Math.log2(p) : 0), 0);

/** Symbol counts in order of first appearance. */
export function countSymbols(text) {
  const m = new Map();
  for (const ch of text) m.set(ch, (m.get(ch) || 0) + 1);
  return [...m];
}

/** Printable label for a symbol (space, tab, newline). */
export const showSym = (s) => ({ ' ': '␣ (space)', '\n': '↵ (newline)', '\t': '⇥ (tab)', '\r': '(CR)' })[s] ?? s;

/** Run-length encode into [[char, count]]. */
export function rleRuns(text) {
  const runs = [];
  for (const ch of text) {
    const last = runs[runs.length - 1];
    if (last && last[0] === ch) last[1]++;
    else runs.push([ch, 1]);
  }
  return runs;
}

/** Decode "12W1B" style RLE (a count before each character; count 1 may be omitted). */
export function rleDecode(code, maxLen = 20000) {
  let out = '';
  const re = /(\d*)(\D)/gsuy;
  let m;
  let used = 0;
  while ((m = re.exec(code))) {
    const n = m[1] === '' ? 1 : Number(m[1]);
    if (out.length + n > maxLen) fail(`Decoded text would exceed ${maxLen} characters`);
    out += m[2].repeat(n);
    used = re.lastIndex;
  }
  if (used !== code.length) fail('Encoded text must be count–character pairs such as 4W3B (a trailing number has no character)');
  return out;
}
