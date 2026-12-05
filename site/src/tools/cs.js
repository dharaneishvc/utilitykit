import { fail, round, sum } from '../core/kit.js';
import { lines, parseInts, parseMatrix, parseGraph, nodeOf } from '../lib/cs-parse.js';
import {
  FLOAT, floatBits, decodeFloat, parseBits, nibbles, toGray, fromGray, decodeDigitCode, encodeDigits,
  signedPatterns, signedValues, encodeText, hex, hammingEncode, hammingDecode, parseGenerator, poly, mod2Divide,
  onesComplementSum, huffman, entropy, countSymbols, showSym, rleRuns, rleDecode,
} from '../lib/cs-data.js';
import { parseProcesses, schedule, pageReplace, diskSchedule, bankersSafety, allocateMemory } from '../lib/cs-os.js';
import { parseCidr, intToIp, toBinary, ipScope, subnet, vlsm } from '../lib/cs-net.js';
import {
  GROWTH, fmtLog, fmtSeconds, masterTheorem, sortTrace, binarySearch, tokenizeInfix, tokenizeFix, infixToPostfix,
  buildTree, toInfix, toPostfix, toPrefix, evaluateFix, hanoiMoves, dijkstra, bellmanFord, floydWarshall,
  kruskal, prim, bfs, dfs, kahn, knapsack, lcs, editDistance, hashInsert, buildBinaryTree, traversals,
} from '../lib/cs-algo.js';
import { parseRelation, showSet, closure, candidateKeys, normalForm, parseDfa, runDfa } from '../lib/cs-theory.js';
import {
  mod, modPow, extendedEuclid, modInverse, isPrime, isPrimitiveRoot, affine, playfair, hill,
  parseHillKey, railFence, columnar,
} from '../lib/cs-crypto.js';

const N = (id, label, value, o = {}) => ({ id, label, type: 'number', value, ...o });
const I = (id, label, value, o = {}) => ({ id, label, type: 'int', value, ...o });
const S = (id, label, options, value, o = {}) => ({ id, label, type: 'select', options, value, ...o });
const T = (id, label, value, o = {}) => ({ id, label, type: 'text', value, maxLength: 300, ...o });
const TA = (id, label, value, o = {}) => ({ id, label, type: 'textarea', value, maxLength: 5000, ...o });
const CB = (id, label, value, o = {}) => ({ id, label, type: 'checkbox', value, ...o });
const KW = (...k) => [...k, 'computer science', 'cse', 'btech', 'gate cs'];

/** Keep tables readable: at most n rows, with a note when truncated. */
function cap(rows, n = 200) {
  return { rows: rows.slice(0, n), note: rows.length > n ? `Table shows the first ${n} of ${rows.length} rows.` : undefined };
}
const clip = (s, n = 120) => (s.length > n ? `${s.slice(0, n)}… (${s.length} characters)` : s);
const big = (s, label, maxDigits = 30) => {
  const t = String(s ?? '').trim().replace(/[−–]/g, '-').replace(/[,_\s]/g, '');
  if (!new RegExp(`^[+-]?\\d{1,${maxDigits}}$`).test(t)) fail(`${label}: enter a whole number (up to ${maxDigits} digits)`);
  return BigInt(t);
};
const showBig = (x) => (x < 0n ? `−${-x}` : String(x));

function parseFloatInput(s) {
  const t = String(s ?? '').trim().toLowerCase().replace(/[−–]/g, '-').replace(/[,_\s]/g, '');
  if (/^[+-]?(inf|infinity|∞)$/.test(t)) return t.startsWith('-') ? -Infinity : Infinity;
  if (t === 'nan') return NaN;
  if (!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/.test(t)) fail('Value: enter a decimal number such as -12.375, 1e-5, inf or nan');
  return Number(t);
}

function parseTriples(text, label, max = 30) {
  const ls = lines(text);
  if (!ls.length) fail(`Enter ${label.toLowerCase()} as one row per line`);
  if (ls.length > max) fail(`At most ${max} ${label.toLowerCase()} rows`);
  return ls.map((l, i) => {
    const t = l.split(/[\s,]+/).filter(Boolean);
    if (t.length !== 3) fail(`Line ${i + 1}: enter a name, count and cycles per instruction`);
    const [count, cycles] = t.slice(1).map(Number);
    if (!/^[A-Za-z0-9_]{1,12}$/.test(t[0]) || !Number.isSafeInteger(count) || count < 0 || count > 1e9 || !Number.isSafeInteger(cycles) || cycles < 1 || cycles > 10000) {
      fail(`Line ${i + 1}: use a short class name, count 0–1,000,000,000 and cycles 1–10,000`);
    }
    return [t[0], count, cycles];
  });
}

function parseNames(text, label) {
  const names = String(text ?? '').split(/[\s,]+/).filter(Boolean);
  if (!names.length) fail(`Enter at least one ${label.toLowerCase()}`);
  if (names.length > 26 || names.some((x) => !/^[A-Za-z0-9_]{1,12}$/.test(x))) fail(`${label}: use up to 26 names of 1–12 letters, digits or underscores`);
  return names;
}

function parseVigenere(text, key, decrypt) {
  const k = [...String(key ?? '').toUpperCase()].filter((c) => /[A-Z]/.test(c)).map((c) => c.charCodeAt(0) - 65);
  if (!k.length) fail('Key must contain at least one letter');
  let j = 0;
  return String(text).replace(/[A-Za-z]/g, (c) => {
    const base = c <= 'Z' ? 65 : 97;
    const shift = k[j++ % k.length] * (decrypt ? -1 : 1);
    return String.fromCharCode(base + ((c.charCodeAt(0) - base + shift + 26) % 26));
  });
}

function showFloat(v) {
  if (Number.isNaN(v)) return 'Not a number (qNaN)';
  if (v === Infinity) return '+∞';
  if (v === -Infinity) return '−∞';
  if (Object.is(v, -0)) return '−0';
  return String(v);
}

/** Parse hex words "4500 0073 …" (or one long hex string) into 16-bit numbers. */
function parseHexWords(text, max = 200) {
  let toks = String(text ?? '').replace(/0x/gi, ' ').split(/[\s,;]+/).filter(Boolean);
  if (toks.length === 1 && toks[0].length > 4) toks = toks[0].match(/.{1,4}/g);
  if (!toks.length) fail('Enter 16-bit words in hex, e.g. 4500 0073');
  if (toks.length > max) fail(`At most ${max} words`);
  return toks.map((t) => {
    if (!/^[0-9a-f]{1,4}$/i.test(t)) fail(`"${t.slice(0, 20)}" is not a 16-bit hex word (1–4 hex digits)`);
    return parseInt(t, 16);
  });
}

/** "symbol weight" lines → [[symbol, weight]]. */
function parseFrequencies(text, max = 100) {
  const ls = lines(text);
  if (!ls.length) fail('Enter one "symbol frequency" pair per line, e.g. A 45');
  if (ls.length > max) fail(`At most ${max} symbols`);
  const seen = new Set();
  return ls.map((l, i) => {
    const t = l.split(/[\s,:=]+/).filter(Boolean);
    if (t.length !== 2) fail(`Line ${i + 1}: enter "symbol frequency", e.g. A 45`);
    const [s, f] = t;
    const w = Number(f);
    if (s.length > 12) fail(`Line ${i + 1}: symbol names can be at most 12 characters`);
    if (!Number.isFinite(w) || w <= 0 || w > 1e12) fail(`Line ${i + 1}: frequency must be a positive number`);
    if (seen.has(s)) fail(`Line ${i + 1}: symbol "${s}" is repeated`);
    seen.add(s);
    return [s, w];
  });
}

export default [
  // ---------------- Data representation ----------------
  {
    id: 'ieee754-float-converter', name: 'IEEE-754 floating point converter', type: 'calc', group: 'Data representation',
    desc: 'Convert a decimal number to IEEE-754 single or double precision bits (sign, exponent, mantissa, hex) and decode bits back.',
    keywords: KW('ieee 754', 'floating point representation', 'single precision', 'double precision', 'float to binary', 'mantissa', 'exponent bias', 'denormal', 'subnormal', 'coa'),
    inputs: [
      S('mode', 'Direction', [['enc', 'Decimal → bits'], ['dec', 'Bits / hex → decimal']], 'enc'),
      S('prec', 'Precision', [['single', 'Single (32-bit)'], ['double', 'Double (64-bit)']], 'single'),
      T('x', 'Value', '-12.375', { placeholder: 'Decimal (e.g. 0.1, inf, nan) or bits / 0x hex', help: 'Decode mode: 0xC1460000 or the full 32/64-bit binary pattern' }),
    ],
    compute({ mode, prec, x }) {
      const f = FLOAT[prec];
      let bits;
      let input = null;
      if (mode === 'enc') {
        input = parseFloatInput(x);
        bits = floatBits(input, prec);
      } else {
        const t = String(x ?? '').trim().replace(/[\s_]/g, '');
        if (/^[01]+$/.test(t) && t.length === f.bits) bits = BigInt(`0b${t}`);
        else if (/^(0x)?[0-9a-f]+$/i.test(t) && t.replace(/^0x/i, '').length === f.bits / 4) bits = BigInt(`0x${t.replace(/^0x/i, '')}`);
        else fail(`Enter exactly ${f.bits} bits or ${f.bits / 4} hex digits (e.g. ${prec === 'single' ? '0xC1460000' : '0xC028C00000000000'})`);
      }
      const d = decodeFloat(bits, prec);
      const rows = [
        mode === 'enc' ? { label: 'Hex', value: `0x${d.hex}` } : { label: 'Decimal value', value: showFloat(d.value) },
        { label: 'Binary (sign | exponent | mantissa)', value: `${d.sign} | ${d.exp} | ${d.man}` },
        { label: 'Class', value: d.kind },
        { label: 'Sign', value: d.sign === '1' ? '1 (negative)' : '0 (positive)' },
        { label: 'Stored exponent', value: `${d.exp} = ${d.e}` },
        (d.kind === 'Normal' || d.kind === 'Subnormal') && { label: 'Actual exponent', value: `${d.e === 0 ? 1 : d.e} − ${f.bias} = ${d.unbiased}` },
        (d.kind === 'Normal' || d.kind === 'Subnormal') && { label: 'Significand', value: `${d.kind === 'Normal' ? '1' : '0'}.${d.man.replace(/0+$/, '') || '0'} (binary) = ${d.significand}` },
        mode === 'dec' && { label: 'Hex', value: `0x${d.hex}` },
        mode === 'enc' && { label: 'Value actually stored', value: showFloat(d.value) },
      ];
      if (mode === 'enc' && Number.isFinite(input) && Number.isFinite(d.value)) {
        rows.push({ label: 'Rounding error', value: Math.abs(d.value - input), fmt: 'sci' });
        if (prec === 'single' && Math.abs(input) > 3.4028234663852886e38) rows.push({ label: 'Note', value: 'Overflow: too large for single precision' });
      }
      return {
        rows,
        table: {
          head: ['Field', 'Bits', 'Width'],
          rows: [['Sign', d.sign, 1], ['Exponent (bias ' + f.bias + ')', d.exp, f.eb], ['Mantissa (fraction)', d.man, f.mb]],
        },
      };
    },
    formula: 'Normal: value = (−1)^s × 1.m × 2^(e − bias), bias 127 (single) / 1023 (double).\nSubnormal (e = 0): 0.m × 2^(1 − bias). e all 1s: ∞ (m = 0) or NaN (m ≠ 0).',
  },
  {
    id: 'bcd-excess3-gray-code', name: 'BCD, Excess-3 and Gray code converter', type: 'calc', group: 'Data representation',
    desc: 'Convert between decimal, binary, BCD (8421), Excess-3 and Gray code, showing every code side by side.',
    keywords: KW('bcd', 'binary coded decimal', '8421 code', 'excess 3', 'xs-3', 'gray code', 'reflected binary', 'gray to binary', 'binary to gray', 'digital electronics'),
    inputs: [
      S('from', 'Input is', [['dec', 'Decimal'], ['bin', 'Binary'], ['bcd', 'BCD (8421)'], ['xs3', 'Excess-3'], ['gray', 'Gray code']], 'dec'),
      T('x', 'Value', '259', { placeholder: 'e.g. 259 or 0010 0101 1001' }),
    ],
    compute({ from, x }) {
      let n;
      if (from === 'dec') n = big(x, 'Decimal', 30);
      else {
        const b = parseBits(x, 'Code', 128);
        if (from === 'bin') n = BigInt(`0b${b}`);
        else if (from === 'gray') n = fromGray(BigInt(`0b${b}`));
        else n = decodeDigitCode(b, from === 'bcd' ? 0 : 3, from === 'bcd' ? 'BCD' : 'Excess-3');
      }
      if (n < 0n) fail('Enter a non-negative number');
      const bin = n.toString(2);
      const gray = toGray(n).toString(2).padStart(bin.length, '0');
      return [
        { label: 'Decimal', value: n.toString() },
        { label: 'Binary', value: nibbles(bin) },
        { label: 'BCD (8421)', value: encodeDigits(n, 0) },
        { label: 'Excess-3', value: encodeDigits(n, 3) },
        { label: 'Gray code', value: gray },
        { label: 'Hexadecimal', value: n.toString(16).toUpperCase() },
        { label: 'Bits: binary vs BCD', value: `${bin.length} vs ${n.toString().length * 4}` },
      ];
    },
    formula: 'BCD: each decimal digit → 4-bit binary. Excess-3: each digit + 3 → 4 bits.\nGray: g = b XOR (b >> 1). Gray → binary: b = g XOR (g >> 1) XOR (g >> 2) …',
  },
  {
    id: 'signed-number-representations', name: 'Signed number representations', type: 'calc', group: 'Data representation',
    desc: "Compare sign-magnitude, 1's complement, 2's complement and excess-K (biased) n-bit patterns of a number, or decode a pattern in all four.",
    keywords: KW('sign magnitude', 'signed magnitude', "1's complement", "2's complement", 'ones complement', 'twos complement', 'excess k', 'biased representation', 'negative zero', 'range of n bit numbers', 'Two\'s complement converter', 'two\'s complement', '2s complement', 'signed binary', 'negative binary', 'int8', 'int16', 'int32'),
    inputs: [
      S('mode', 'Direction', [['enc', 'Decimal → patterns'], ['dec', 'Bit pattern → values']], 'enc'),
      T('x', 'Value', '-13', { placeholder: 'Decimal, bits (11110011), or hex (0xF3)' }),
      I('n', 'Word size', 8, { unit: 'bits', min: 2, max: 64 }),
    ],
    compute({ mode, x, n }) {
      const half = 1n << BigInt(n - 1);
      const ranges = {
        sm: `−${half - 1n} to ${half - 1n}`, ones: `−${half - 1n} to ${half - 1n}`, twos: `−${half} to ${half - 1n}`, excess: `−${half} to ${half - 1n}`,
      };
      const names = { sm: 'Sign-magnitude', ones: "1's complement", twos: "2's complement", excess: `Excess-${half} (biased)` };
      if (mode === 'enc') {
        const v = big(x, 'Value', 20);
        const p = signedPatterns(v, n);
        const keys = ['sm', 'ones', 'twos', 'excess'];
        if (keys.every((k) => p[k] == null)) fail(`${showBig(v)} does not fit in ${n} bits (2's complement range ${ranges.twos})`);
        const show = (k) => (p[k] == null ? 'Out of range' : nibbles(p[k]));
        const showHex = (k) => (p[k] == null ? 'Out of range' : `0x${BigInt(`0b${p[k]}`).toString(16).toUpperCase().padStart(Math.ceil(n / 4), '0')}`);
        return {
          rows: [
            { label: "2's complement", value: show('twos') },
            { label: "2's complement hex", value: showHex('twos') },
            { label: 'Sign-magnitude', value: show('sm') },
            { label: 'Sign-magnitude hex', value: showHex('sm') },
            { label: "1's complement", value: show('ones') },
            { label: "1's complement hex", value: showHex('ones') },
            { label: names.excess, value: show('excess') },
            { label: `${names.excess} hex`, value: showHex('excess') },
          ],
          table: { head: ['Representation', 'Pattern', 'Hex', 'Range', 'Zeros'], rows: keys.map((k) => [names[k], show(k), showHex(k), ranges[k], k === 'sm' || k === 'ones' ? '+0 and −0' : 'single 0']) },
        };
      }
      const raw = String(x ?? '').trim();
      let b;
      if (/^0x/i.test(raw)) {
        const h = raw.slice(2);
        if (!/^[0-9a-f]+$/i.test(h)) fail('Pattern: enter hexadecimal digits after 0x');
        if (h.length > Math.ceil(n / 4)) fail(`Hex pattern has more than ${n} bits`);
        const value = BigInt(`0x${h}`);
        if (value >= (1n << BigInt(n))) fail(`Hex pattern does not fit in ${n} bits`);
        b = value.toString(2).padStart(n, '0');
      } else b = parseBits(x, 'Pattern', 64);
      if (b.length > n) fail(`Pattern has ${b.length} bits; word size is ${n}`);
      const pat = b.padStart(n, '0');
      const val = signedValues(BigInt(`0b${pat}`), n);
      const show = (k) => (val.negZero === k ? '−0' : showBig(val[k]));
      const patHex = `0x${BigInt(`0b${pat}`).toString(16).toUpperCase().padStart(Math.ceil(n / 4), '0')}`;
      return {
        rows: [
          { label: "2's complement", value: show('twos') },
          { label: 'Hex pattern', value: patHex },
          { label: 'Sign-magnitude', value: show('sm') },
          { label: "1's complement", value: show('ones') },
          { label: names.excess, value: show('excess') },
          { label: 'Unsigned', value: val.unsigned.toString() },
        ],
        table: { head: ['Representation', 'Value of ' + nibbles(pat), 'Range'], rows: ['sm', 'ones', 'twos', 'excess'].map((k) => [names[k], show(k), ranges[k]]) },
      };
    },
    formula: "Sign-magnitude: MSB = sign, rest = |x|. 1's complement: invert all bits of |x|. 2's complement: 2ⁿ + x (invert and add 1).\nExcess-K: x + K with K = 2ⁿ⁻¹.",
  },
  {
    id: 'character-encoding-bytes', name: 'Character encoding bytes (UTF-8 / UTF-16)', type: 'calc', group: 'Data representation',
    desc: 'See the Unicode code point and UTF-8 / UTF-16 bytes of every character in a string, with total byte counts.',
    keywords: KW('utf-8', 'utf8', 'utf-16', 'unicode', 'code point', 'ascii value', 'character encoding', 'bytes in string', 'surrogate pair', 'emoji bytes'),
    inputs: [T('s', 'Text', 'Aé€😀', { placeholder: 'Type any text' })],
    compute({ s }) {
      if (!s) fail('Enter some text');
      const chars = encodeText(s);
      const u8 = sum(chars.map((c) => c.utf8.length));
      const u16 = sum(chars.map((c) => c.utf16.length));
      const { rows, note } = cap(chars.map((c) => [
        showSym(c.ch), `U+${hex(c.cp, 4)}`, c.cp, c.utf8.map((b) => hex(b)).join(' '), c.utf16.map((u) => hex(u, 4)).join(' '),
        c.cp < 128 ? 'ASCII (1 byte)' : `${c.utf8.length} bytes UTF-8`,
      ]), 100);
      return {
        rows: [
          { label: 'UTF-8 bytes', value: u8, fmt: 'int' },
          { label: 'UTF-16 bytes', value: u16 * 2, fmt: 'int' },
          { label: 'UTF-32 bytes', value: chars.length * 4, fmt: 'int' },
          { label: 'Code points', value: chars.length, fmt: 'int' },
          { label: 'UTF-16 code units (JavaScript length)', value: u16, fmt: 'int' },
          { label: 'All ASCII?', value: chars.every((c) => c.cp < 128) ? 'Yes' : 'No' },
        ],
        table: { head: ['Char', 'Code point', 'Decimal', 'UTF-8 (hex)', 'UTF-16 (hex)', 'Size'], rows },
        note,
      };
    },
    formula: 'UTF-8: 1 byte up to U+007F, 2 up to U+07FF, 3 up to U+FFFF, 4 above.\nUTF-16: 2 bytes up to U+FFFF, otherwise a 4-byte surrogate pair. UTF-32: 4 bytes each.',
  },

  // ---------------- Coding theory ----------------
  {
    id: 'parity-bit-calculator', name: 'Parity bit calculator', type: 'calc', group: 'Error detection and correction',
    desc: 'Add an even or odd parity bit to a data word, or check a received word for a single-bit error.',
    keywords: KW('parity bit', 'even parity', 'odd parity', 'error detection', 'parity check', 'computer networks', 'data link layer'),
    inputs: [
      S('mode', 'Mode', [['enc', 'Generate parity bit'], ['dec', 'Check received word (parity bit last)']], 'enc'),
      S('type', 'Parity', [['even', 'Even'], ['odd', 'Odd']], 'even'),
      T('bits', 'Bits', '1011001', { placeholder: 'e.g. 1011001' }),
    ],
    compute({ mode, type, bits }) {
      const b = parseBits(bits, 'Bits', 256);
      const ones = [...b].filter((c) => c === '1').length;
      if (mode === 'enc') {
        const p = (ones + (type === 'odd' ? 1 : 0)) % 2;
        return [
          { label: 'Parity bit', value: String(p) },
          { label: 'Transmitted word', value: b + p },
          { label: 'Number of 1s in data', value: ones, fmt: 'int' },
          { label: 'Number of 1s sent', value: ones + p, fmt: 'int' },
        ];
      }
      if (b.length < 2) fail('Enter the data bits followed by the parity bit');
      const ok = ones % 2 === (type === 'odd' ? 1 : 0);
      return [
        { label: 'Result', value: ok ? 'No error detected' : 'Error detected (odd number of bits flipped)' },
        { label: 'Number of 1s', value: ones, fmt: 'int' },
        { label: 'Data bits', value: b.slice(0, -1) },
        { label: 'Parity bit', value: b.slice(-1) },
      ];
    },
    note: 'A single parity bit detects any odd number of bit errors but cannot detect an even number, and cannot correct errors.',
    formula: 'Even parity: total number of 1s (data + parity) is even. Odd parity: total is odd.',
  },
  {
    id: 'hamming-code', name: 'Hamming code encoder / decoder', type: 'calc', group: 'Error detection and correction',
    desc: 'Hamming SEC code: place parity bits at positions 1, 2, 4… to encode data, or find the syndrome and correct a single-bit error.',
    keywords: KW('hamming code', 'hamming 7 4', '(7,4) hamming', 'syndrome', 'single error correction', 'redundant bits', 'error correcting code', 'parity bits positions'),
    inputs: [
      S('mode', 'Mode', [['enc', 'Encode data bits'], ['dec', 'Decode / correct received word']], 'enc'),
      S('type', 'Parity', [['even', 'Even'], ['odd', 'Odd']], 'even'),
      T('bits', 'Bits', '1011', { placeholder: 'Data (e.g. 1011) or received word (e.g. 0110111)', help: 'Bits are written as position 1 first (P1 P2 D1 P4 D2 D3 D4 …)' }),
    ],
    compute({ mode, type, bits }) {
      const odd = type === 'odd';
      if (mode === 'enc') {
        const b = parseBits(bits, 'Data', 57);
        const h = hammingEncode(b, odd);
        return {
          rows: [
            { label: 'Code word', value: h.code },
            { label: 'Code', value: `(${h.n}, ${b.length}) Hamming` },
            { label: 'Parity bits r', value: h.r, fmt: 'int' },
            { label: 'Parity bit values', value: h.role.map((r, i) => (r[0] === 'P' ? `${r}=${h.code[i]}` : '')).filter(Boolean).join(', ') },
          ],
          table: {
            head: ['Position', 'Binary', 'Role', 'Bit', 'Checked by / covers'],
            rows: h.role.map((r, i) => {
              const p = i + 1;
              const list = [];
              if (r[0] === 'P') { for (let q = 1; q <= h.n; q++) if (q & p) list.push(q); } else for (let q = 1; q <= p; q <<= 1) if (p & q) list.push(`P${q}`);
              return [p, p.toString(2).padStart(h.r, '0'), r, h.code[i], r[0] === 'P' ? `covers ${list.join(',')}` : list.join(', ')];
            }),
          },
        };
      }
      const w = parseBits(bits, 'Received word', 64);
      if (w.length < 3) fail('A Hamming code word has at least 3 bits');
      const d = hammingDecode(w, odd);
      return {
        rows: [
          { label: 'Result', value: d.syndrome === 0 ? 'No error' : d.fixable ? `Error at position ${d.syndrome} (corrected)` : `Syndrome ${d.syndrome} > word length: more than one error` },
          { label: 'Syndrome', value: `${d.syndrome} (binary ${d.syndrome.toString(2)})` },
          { label: 'Corrected word', value: d.corrected },
          { label: 'Data bits', value: d.data || '(none)' },
        ],
        table: { head: ['Parity check', 'Result'], rows: d.checks.map((c) => [`P${c.p}`, c.ok ? 'OK (0)' : 'Fails (1)']) },
      };
    },
    note: 'Single-error correction only: two errors give a wrong correction or a syndrome beyond the word length.',
    formula: 'Number of parity bits r: smallest r with 2^r ≥ m + r + 1.\nParity bit Pk (k = 1, 2, 4…) covers every position whose binary index has bit k set.\nSyndrome = sum of failing Pk = position of the wrong bit.',
  },
  {
    id: 'crc-calculator', name: 'CRC calculator (polynomial division)', type: 'calc', group: 'Error detection and correction',
    desc: 'Cyclic redundancy check: modulo-2 long division of the data by a generator polynomial with every XOR step, CRC bits and code word.',
    keywords: KW('crc', 'cyclic redundancy check', 'generator polynomial', 'modulo 2 division', 'binary division xor', 'crc remainder', 'frame check sequence', 'fcs', 'computer networks'),
    inputs: [
      S('mode', 'Mode', [['enc', 'Generate CRC'], ['dec', 'Check received code word']], 'enc'),
      T('data', 'Data / received bits', '1101011111', { placeholder: 'e.g. 1101011111' }),
      T('gen', 'Generator', 'x^4 + x + 1', { placeholder: '10011 or x^4 + x + 1' }),
    ],
    compute({ mode, data, gen }) {
      const g = parseGenerator(gen);
      const r = g.length - 1;
      const d = parseBits(data, 'Data', 128);
      if (mode === 'dec' && d.length < g.length) fail('The received word must be longer than the generator');
      const dividend = mode === 'enc' ? d + '0'.repeat(r) : d;
      const res = mod2Divide(dividend, g);
      const steps = res.steps.map((s, i) => [i + 1, s.before, s.div, s.after, s.q]);
      const { rows, note } = cap(steps);
      const out = mode === 'enc'
        ? [
          { label: 'CRC (remainder)', value: res.remainder },
          { label: 'Transmitted code word', value: d + res.remainder },
          { label: 'Dividend (data + r zeros)', value: dividend },
        ]
        : [
          { label: 'Result', value: /1/.test(res.remainder) ? 'Error detected (remainder ≠ 0)' : 'No error detected (remainder 0)' },
          { label: 'Remainder', value: res.remainder },
          { label: 'Data bits', value: d.slice(0, -r) },
        ];
      out.push(
        { label: 'Generator', value: `${g} = ${poly(g)}` },
        { label: 'CRC bits r', value: r, fmt: 'int' },
        { label: 'Quotient', value: res.quotient.replace(/^0+(?=.)/, '') },
      );
      return { rows: out, table: { head: ['Step', 'Bits', 'XOR with', 'Result', 'Quotient bit'], rows }, note };
    },
    formula: 'Append r zeros (r = degree of generator), divide modulo 2 (XOR, no carries); the r-bit remainder is the CRC.\nReceiver divides the whole code word: remainder 0 → no error detected.',
  },
  {
    id: 'internet-checksum', name: 'Internet checksum (16-bit)', type: 'calc', group: 'Error detection and correction',
    desc: "16-bit one's complement Internet checksum (IP/TCP/UDP) of hex words with end-around carry steps, or verify a received checksum.",
    keywords: KW('internet checksum', 'ip header checksum', 'tcp checksum', 'udp checksum', "one's complement sum", 'end around carry', 'rfc 1071', 'computer networks'),
    inputs: [
      S('mode', 'Mode', [['enc', 'Compute checksum'], ['dec', 'Verify (words include the checksum)']], 'enc'),
      TA('words', '16-bit words (hex)', '4500 0073 0000 4000 4011 0000 C0A8 0001 C0A8 00C7', { placeholder: '4500 0073 0000 4000 …' }),
    ],
    compute({ mode, words }) {
      const ws = parseHexWords(words);
      const r = onesComplementSum(ws);
      const { rows, note } = cap(r.steps.map((s, i) => [i + 1, hex(s.w, 4), hex(s.s, 4), s.carry ? 'Yes (wrapped)' : 'No']));
      const out = mode === 'enc'
        ? [{ label: 'Checksum', value: `0x${hex(r.checksum, 4)}` }, { label: "One's complement sum", value: `0x${hex(r.sum, 4)}` }]
        : [{ label: 'Result', value: r.sum === 0xffff ? 'Valid (sum = FFFF)' : 'Error detected (sum ≠ FFFF)' }, { label: "One's complement sum", value: `0x${hex(r.sum, 4)}` }];
      out.push({ label: 'Sum in binary', value: nibbles(r.sum.toString(2).padStart(16, '0')) }, { label: 'Words', value: ws.length, fmt: 'int' });
      return { rows: out, table: { head: ['Word #', 'Word', 'Running sum', 'Carry'], rows }, note };
    },
    formula: "Add all 16-bit words; add any carry out of bit 15 back into the sum (end-around carry).\nChecksum = one's complement (bit inversion) of the sum. Receiver: sum including checksum = FFFF.",
  },
  {
    id: 'huffman-coding', name: 'Huffman coding', type: 'calc', group: 'Entropy and data compression',
    desc: 'Build Huffman codes from text or symbol frequencies: code table, average code length, entropy, efficiency and compressed size.',
    keywords: KW('huffman coding', 'huffman tree', 'prefix code', 'greedy algorithm', 'average code length', 'coding efficiency', 'data compression', 'variable length code', 'daa'),
    inputs: [
      S('mode', 'Input', [['freq', 'Symbol frequencies'], ['text', 'Text to encode']], 'freq'),
      TA('data', 'Data', 'a 45\nb 13\nc 12\nd 16\ne 9\nf 5', { placeholder: 'One "symbol frequency" per line (e.g. a 45), or text' }),
    ],
    compute({ mode, data }) {
      let freqs;
      if (mode === 'text') {
        if (!data) fail('Enter some text');
        freqs = countSymbols(data);
        if (freqs.length > 100) fail('At most 100 distinct characters');
      } else freqs = parseFrequencies(data);
      const total = sum(freqs.map((f) => f[1]));
      const { codes, merges } = huffman(freqs);
      const avg = sum(freqs.map(([s, f]) => (f / total) * codes.get(s).length));
      const H = entropy(freqs.map((f) => f[1] / total));
      const fixed = Math.max(1, Math.ceil(Math.log2(freqs.length)));
      const rows = freqs.map(([s, f]) => [showSym(s), f, round(f / total, 4), codes.get(s), codes.get(s).length])
        .sort((a, b) => b[1] - a[1]);
      const out = [
        { label: 'Average code length', value: avg, unit: 'bits/symbol', fmt: 4 },
        { label: 'Entropy H', value: H, unit: 'bits/symbol', fmt: 4 },
        { label: 'Coding efficiency', value: avg ? (H / avg) * 100 : 100, fmt: 'pct' },
        { label: 'Fixed-length code', value: fixed, unit: 'bits/symbol', fmt: 'int' },
      ];
      if (mode === 'text' || freqs.every((f) => Number.isInteger(f[1]))) {
        const bits = sum(freqs.map(([s, f]) => f * codes.get(s).length));
        out.push(
          { label: 'Total Huffman bits', value: bits, fmt: 'int' },
          { label: 'Total fixed-length bits', value: total * fixed, fmt: 'int' },
          { label: 'Saving vs fixed-length', value: (1 - bits / (total * fixed)) * 100, fmt: 'pct' },
        );
      }
      out.push({ label: 'Merges (smallest two each time)', value: clip(merges.map((m) => `${m[0]}+${m[1]}=${round(m[2], 6)}`).join('; '), 300) || 'none' });
      return { rows: out, table: { head: ['Symbol', 'Frequency', 'Probability', 'Code', 'Length'], rows } };
    },
    note: 'Ties can be broken in different ways, so codes may differ from a textbook, but the average length is always the same (optimal).',
    formula: 'Repeatedly merge the two lowest-frequency nodes; left edge = 0, right edge = 1.\nAverage length L = Σ pᵢ·lᵢ; entropy H = −Σ pᵢ log₂ pᵢ; efficiency = H / L.',
  },
  {
    id: 'shannon-entropy', name: 'Shannon entropy calculator', type: 'calc', group: 'Entropy and data compression',
    desc: 'Shannon entropy (bits per symbol) of a message or a probability distribution, with self-information, redundancy and total information.',
    keywords: KW('shannon entropy', 'information entropy', 'information theory', 'self information', 'bits per symbol', 'redundancy', 'source coding', 'information content'),
    inputs: [
      S('mode', 'Input', [['probs', 'Probabilities / counts'], ['text', 'Message text']], 'probs'),
      TA('data', 'Data', '0.5, 0.25, 0.125, 0.125', { placeholder: 'e.g. 0.5, 0.25, 0.25  or  some text' }),
    ],
    compute({ mode, data }) {
      let items;
      let note;
      if (mode === 'text') {
        if (!data) fail('Enter some text');
        items = countSymbols(data).map(([s, c]) => [showSym(s), c]);
      } else {
        const ps = String(data ?? '').split(/[\s,;]+/).filter(Boolean).map(Number);
        if (!ps.length) fail('Enter probabilities such as 0.5, 0.25, 0.25');
        if (ps.length > 200) fail('At most 200 values');
        if (ps.some((p) => !Number.isFinite(p) || p < 0)) fail('Probabilities must be non-negative numbers');
        const s = sum(ps);
        if (s <= 0) fail('At least one probability must be positive');
        if (Math.abs(s - 1) > 1e-6) note = `Values sum to ${round(s, 6)}, so they were treated as counts and normalised.`;
        items = ps.map((p, i) => [`x${i + 1}`, p]);
      }
      const total = sum(items.map((it) => it[1]));
      const ps = items.map((it) => it[1] / total);
      const H = entropy(ps);
      const k = ps.filter((p) => p > 0).length;
      const Hmax = Math.log2(k);
      const rows = [
        { label: 'Entropy H', value: H, unit: 'bits/symbol', fmt: 4 },
        { label: 'Maximum entropy log₂ k', value: Hmax, unit: 'bits/symbol', fmt: 4 },
        k > 1 && { label: 'Relative entropy H / Hmax', value: (H / Hmax) * 100, fmt: 'pct' },
        k > 1 && { label: 'Redundancy 1 − H / Hmax', value: (1 - H / Hmax) * 100, fmt: 'pct' },
        { label: 'Entropy in nats', value: H * Math.LN2, fmt: 4 },
        mode === 'text' && { label: 'Total information', value: H * total, unit: 'bits', fmt: 2 },
        mode === 'text' && { label: 'Minimum bytes (ideal coder)', value: Math.ceil((H * total) / 8), fmt: 'int' },
      ];
      const t = cap(items.map(([s, c], i) => [s, round(c, 6), round(ps[i], 6), ps[i] > 0 ? round(-Math.log2(ps[i]), 4) : '∞ (never occurs)']));
      return { rows, table: { head: ['Symbol', mode === 'text' ? 'Count' : 'Value', 'Probability', 'Self-information (bits)'], rows: t.rows }, note: note || t.note };
    },
    formula: 'H = −Σ pᵢ log₂ pᵢ bits/symbol; self-information I(x) = −log₂ p(x).\nMaximum H = log₂ k when all k symbols are equally likely.',
  },
  {
    id: 'run-length-encoding', name: 'Run-length encoding (RLE)', type: 'calc', group: 'Entropy and data compression',
    desc: 'Run-length encode text such as WWWWBBB → 4W3B, or decode it back, with run table and compression ratio.',
    keywords: KW('run length encoding', 'rle', 'lossless compression', 'data compression', 'rle decode', 'compression ratio'),
    inputs: [
      S('mode', 'Mode', [['enc', 'Encode'], ['dec', 'Decode']], 'enc'),
      TA('text', 'Text', 'WWWWWWWWWWWWBWWWWWWWWWWWWBBBWWWWWWWWWWWWWWWWWWWWWWWWBWWWWWWWWWWWWWW', { placeholder: 'e.g. AAABBC or 3A2B1C' }),
    ],
    compute({ mode, text }) {
      if (!text) fail('Enter some text');
      const plain = mode === 'enc' ? text : rleDecode(text);
      if (!plain) fail('Nothing to decode');
      const runs = rleRuns(plain);
      const code = runs.map(([c, n]) => `${n}${c}`).join('');
      const pl = [...plain].length;
      const cl = [...code].length;
      const t = cap(runs.map(([c, n], i) => [i + 1, showSym(c), n, `${n}${c}`]));
      return {
        rows: [
          mode === 'enc' ? { label: 'Encoded', value: clip(code, 2000) } : { label: 'Decoded', value: clip(plain, 2000) },
          { label: 'Runs', value: runs.length, fmt: 'int' },
          { label: 'Original length', value: pl, unit: 'characters', fmt: 'int' },
          { label: 'Encoded length', value: cl, unit: 'characters', fmt: 'int' },
          { label: 'Compression ratio', value: `${round(pl / cl, 3)} : 1` },
          cl > pl && { label: 'Note', value: 'Encoded text is longer: RLE only helps with long runs' },
          /\d/.test(plain) && mode === 'enc' && { label: 'Warning', value: 'Text contains digits, so this simple format is ambiguous to decode' },
        ],
        table: { head: ['Run', 'Character', 'Length', 'Code'], rows: t.rows },
        note: t.note,
      };
    },
    formula: 'Each run of a repeated character becomes count + character (WWWWBBB → 4W3B).\nCompression ratio = original length / encoded length.',
  },
  // ---------------- Operating systems ----------------
  {
    id: 'cs-cpu-scheduling', name: 'CPU scheduling simulator', type: 'calc', group: 'Operating systems',
    desc: 'Compare FCFS, SJF, SRTF, priority and round-robin CPU scheduling with a Gantt chart and waiting-time metrics.',
    keywords: KW('cpu scheduling', 'fcfs', 'sjf', 'srtf', 'round robin', 'rr', 'priority scheduling', 'gantt chart', 'waiting time', 'turnaround time'),
    inputs: [
      S('algo', 'Algorithm', [['fcfs', 'First come, first served (FCFS)'], ['sjf', 'Shortest job first (non-preemptive)'], ['srtf', 'Shortest remaining time (preemptive)'], ['prio-np', 'Priority (non-preemptive)'], ['prio-p', 'Priority (preemptive)'], ['rr', 'Round robin']], 'fcfs'),
      TA('processes', 'Processes (name arrival burst [priority])', 'P1 0 5\nP2 1 3\nP3 2 1', { placeholder: 'One process per line: P1 0 5 [priority]' }),
      I('q', 'Round-robin quantum', 2, { min: 1, max: 1000 }),
      CB('high', 'Lower number means higher priority', true, { help: 'Used only by priority scheduling; unchecked means higher number has priority.' }),
    ],
    compute({ algo, processes, q, high }) {
      const priority = algo.startsWith('prio');
      const ps = parseProcesses(processes, { needPriority: priority, max: 20 });
      const { gantt, stats } = schedule(ps, algo, { quantum: q, highFirst: high });
      const averages = [
        { label: 'Average waiting time', value: sum(stats.map((s) => s.wt)) / ps.length, unit: 'time units', fmt: 3 },
        { label: 'Average turnaround time', value: sum(stats.map((s) => s.tat)) / ps.length, unit: 'time units', fmt: 3 },
        { label: 'Average response time', value: sum(stats.map((s) => s.rt)) / ps.length, unit: 'time units', fmt: 3 },
        { label: 'Makespan', value: Math.max(...stats.map((s) => s.ct)), unit: 'time units', fmt: 'int' },
      ];
      return {
        rows: averages,
        table: { head: ['Process', 'Arrival', 'Burst', 'Completion', 'Turnaround', 'Waiting', 'Response'], rows: ps.map((p, i) => [p.name, p.at, p.bt, stats[i].ct, stats[i].tat, stats[i].wt, stats[i].rt]) },
        note: `Gantt: ${gantt.map((g) => `${g.name} [${g.start}–${g.end}]`).join(' → ')}`,
      };
    },
    formula: 'Turnaround = completion − arrival; waiting = turnaround − burst; response = first start − arrival. Preemptive algorithms reconsider the ready queue at arrivals.',
  },
  {
    id: 'cs-page-replacement', name: 'Page replacement simulator', type: 'calc', group: 'Operating systems',
    desc: 'Trace FIFO, LRU, optimal and LFU page replacement, reporting hits, faults and the frame contents at each reference.',
    keywords: KW('page replacement', 'fifo', 'lru', 'optimal', 'lfu', 'page fault', 'frames', 'operating system memory'),
    inputs: [
      S('algo', 'Algorithm', [['fifo', 'FIFO'], ['lru', 'Least recently used (LRU)'], ['optimal', 'Optimal (MIN)'], ['lfu', 'Least frequently used (LFU)']], 'fifo'),
      T('refs', 'Page reference string', '7, 0, 1, 2, 0, 3, 0, 4, 2, 3, 0, 3, 2', { placeholder: 'e.g. 7, 0, 1, 2, 0, 3' }),
      I('frames', 'Number of frames', 3, { min: 1, max: 10 }),
    ],
    compute({ algo, refs, frames }) {
      const pages = parseInts(refs, { label: 'Page references', min: 0, max: 1e9, maxCount: 100 });
      const r = pageReplace(pages, frames, algo);
      const hits = r.steps.length - r.faults;
      return {
        rows: [
          { label: 'Page faults', value: r.faults, fmt: 'int' },
          { label: 'Hits', value: hits, fmt: 'int' },
          { label: 'Fault rate', value: (r.faults / pages.length) * 100, fmt: 'pct' },
          { label: 'Hit rate', value: (hits / pages.length) * 100, fmt: 'pct' },
        ],
        table: { head: ['Step', 'Page', 'Frames', 'Result', 'Victim'], rows: r.steps.map((s, i) => [i + 1, s.page, s.frames.map((x) => x ?? '–').join(' | '), s.hit ? 'Hit' : 'Fault', s.victim ?? '–']) },
      };
    },
    formula: 'FIFO evicts the earliest-loaded page; LRU the least recently used; optimal the page used furthest in the future; LFU the least frequently referenced (ties: earliest load).',
  },
  {
    id: 'cs-disk-scheduling', name: 'Disk scheduling simulator', type: 'calc', group: 'Operating systems',
    desc: 'Compare FCFS, SSTF, SCAN, C-SCAN, LOOK and C-LOOK disk head movement for a request queue.',
    keywords: KW('disk scheduling', 'fcfs', 'sstf', 'scan', 'c-scan', 'look', 'c-look', 'disk seek', 'head movement'),
    inputs: [
      S('algo', 'Algorithm', [['fcfs', 'FCFS'], ['sstf', 'SSTF'], ['scan', 'SCAN'], ['cscan', 'C-SCAN'], ['look', 'LOOK'], ['clook', 'C-LOOK']], 'fcfs'),
      T('reqs', 'Cylinder requests', '98, 183, 37, 122, 14, 124, 65, 67', { placeholder: 'e.g. 98, 183, 37, 122' }),
      I('head', 'Initial head position', 53, { min: 0, max: 999999 }),
      I('size', 'Number of cylinders', 200, { min: 2, max: 1000000 }),
      S('dir', 'Initial direction', [['up', 'Toward higher cylinders'], ['down', 'Toward lower cylinders']], 'up'),
      CB('jump', 'Count circular wrap-around distance', true),
    ],
    compute({ algo, reqs, head, size, dir, jump }) {
      if (head >= size) fail('Head position must be within the disk');
      const rs = parseInts(reqs, { label: 'Requests', min: 0, max: size - 1, maxCount: 100 });
      const r = diskSchedule(rs, head, size, algo, dir, jump);
      return {
        rows: [
          { label: 'Total head movement', value: r.total, unit: 'cylinders', fmt: 'int' },
          { label: 'Average movement per request', value: r.total / rs.length, unit: 'cylinders', fmt: 3 },
          { label: 'Service order', value: r.order.join(' → ') },
        ],
        table: { head: ['Step', 'From', 'To', 'Movement', 'Wrap'], rows: r.path.map((p, i) => [i + 1, p.from, p.to, p.jump && !jump ? 0 : Math.abs(p.to - p.from), p.jump ? 'Yes' : 'No']) },
        note: 'For C-SCAN / C-LOOK, the optional wrap-around distance setting controls whether the circular jump contributes to total movement.',
      };
    },
    formula: 'FCFS follows arrival order; SSTF selects the nearest pending request; SCAN/LOOK sweep in one direction then reverse; circular variants wrap to the other end.',
  },
  {
    id: 'cs-bankers-algorithm', name: "Banker's algorithm safety check", type: 'calc', group: 'Operating systems',
    desc: 'Check whether a resource-allocation state is safe and show a safe process sequence using the Banker safety algorithm.',
    keywords: KW('bankers algorithm', 'banker algorithm', 'deadlock avoidance', 'safe sequence', 'allocation matrix', 'need matrix', 'available resources'),
    inputs: [
      TA('alloc', 'Allocation matrix (one process per row)', '0 1 0\n2 0 0\n3 0 2\n2 1 1\n0 0 2', { placeholder: 'Rows of resource counts, e.g. 0 1 0' }),
      TA('max', 'Maximum demand matrix', '7 5 3\n3 2 2\n9 0 2\n2 2 2\n4 3 3', { placeholder: 'Same dimensions as allocation' }),
      T('avail', 'Available resources', '3 3 2', { placeholder: 'e.g. 3 3 2' }),
    ],
    compute({ alloc, max, avail }) {
      const a = parseMatrix(alloc, { label: 'Allocation', maxRows: 20, maxCols: 10, max: 1000000 });
      const m = parseMatrix(max, { label: 'Maximum demand', rows: a.length, cols: a[0].length, maxRows: 20, maxCols: 10, max: 1000000 });
      if (m.length !== a.length) fail('Allocation and maximum-demand matrices must have the same number of processes');
      const av = parseInts(avail, { label: 'Available resources', min: 0, max: 1000000, minCount: a[0].length, maxCount: 10 });
      if (av.length !== a[0].length) fail(`Enter exactly ${a[0].length} available resource values`);
      const need = m.map((row, i) => row.map((x, j) => {
        if (x < a[i][j]) fail(`Maximum demand for P${i} cannot be below its allocation`);
        return x - a[i][j];
      }));
      const r = bankersSafety(a, need, av);
      const rows = a.map((row, i) => [`P${i}`, row.join(' '), m[i].join(' '), need[i].join(' '), r.finish[i] ? 'Finished' : 'Blocked']);
      return {
        rows: [
          { label: 'State', value: r.safe ? 'Safe' : 'Unsafe' },
          { label: 'Safe sequence', value: r.safe ? r.seq.map((i) => `P${i}`).join(' → ') : 'No complete safe sequence' },
          { label: 'Available resources', value: av.join(' ') },
        ],
        table: { head: ['Process', 'Allocation', 'Maximum', 'Need', 'Status'], rows },
      };
    },
    formula: 'Need = Maximum − Allocation. A process can finish when Need ≤ Work; after finishing, it releases its allocated resources. The state is safe if all processes can finish.',
  },
  {
    id: 'cs-memory-allocation', name: 'Contiguous memory allocation', type: 'calc', group: 'Operating systems',
    desc: 'Simulate first-fit, best-fit, worst-fit or next-fit allocation for variable holes or fixed memory partitions.',
    keywords: KW('memory allocation', 'first fit', 'best fit', 'worst fit', 'next fit', 'fragmentation', 'fixed partition', 'variable partition'),
    inputs: [
      T('blocks', 'Memory blocks (sizes)', '100, 500, 200, 300, 600', { placeholder: 'e.g. 100, 500, 200, 300' }),
      T('procs', 'Process sizes', '212, 417, 112, 426', { placeholder: 'e.g. 212, 417, 112' }),
      S('strategy', 'Allocation strategy', [['first', 'First fit'], ['best', 'Best fit'], ['worst', 'Worst fit'], ['next', 'Next fit']], 'first'),
      CB('variable', 'Variable partitions (split remaining holes)', true),
    ],
    compute({ blocks, procs, strategy, variable }) {
      const b = parseInts(blocks, { label: 'Memory blocks', min: 1, max: 1e9, maxCount: 30 });
      const p = parseInts(procs, { label: 'Process sizes', min: 1, max: 1e9, maxCount: 30 });
      const r = allocateMemory(b, p, strategy, variable);
      const used = r.rows.reduce((n, x) => n + (x.block == null ? 0 : 1), 0);
      const free = variable ? sum(r.holes.map((h) => h.free)) : sum(r.holes.filter((h) => !h.used).map((h) => h.free));
      const internal = variable ? 0 : sum(r.holes.filter((h) => h.used).map((h) => h.free));
      return {
        rows: [
          { label: 'Allocated processes', value: `${used} / ${p.length}` },
          { label: 'Unallocated processes', value: p.length - used, fmt: 'int' },
          { label: 'Free space remaining', value: free, unit: 'units', fmt: 'int' },
          { label: 'Internal fragmentation', value: internal, unit: 'units', fmt: 'int' },
        ],
        table: {
          head: ['Process', 'Size', 'Block', 'Free before', 'Free after', 'Status'],
          rows: r.rows.map((x, i) => [`P${i + 1}`, x.s, x.block == null ? '–' : `B${x.block + 1}`, x.before ?? '–', x.after ?? '–', x.block == null ? 'Not allocated' : 'Allocated']),
        },
        note: variable ? 'Variable partitions split a selected hole; free space in each hole remains available.' : 'Fixed partitions accept at most one process each; unused space inside an allocated partition is internal fragmentation.',
      };
    },
    formula: 'First fit chooses the first sufficient hole; best fit the smallest sufficient hole; worst fit the largest; next fit resumes scanning after the last placement.',
  },

  // ---------------- Computer organisation & architecture ----------------
  {
    id: 'cs-cache-amat', name: 'Cache average memory access time', type: 'calc', group: 'Computer architecture',
    desc: 'Calculate average memory access time for one or two cache levels from hit times, miss rates and main-memory latency.',
    keywords: KW('cache amat', 'average memory access time', 'cache hit time', 'miss penalty', 'l1 l2 cache', 'computer architecture'),
    inputs: [
      N('l1', 'L1 hit time', 1, { unit: 'ns', gt: 0, max: 1000000 }),
      N('m1', 'L1 miss rate', 5, { unit: '%', min: 0, max: 100 }),
      N('l2', 'L2 hit time (after L1 miss)', 8, { unit: 'ns', gt: 0, max: 1000000 }),
      N('m2', 'L2 local miss rate', 20, { unit: '%', min: 0, max: 100 }),
      N('mem', 'Main-memory access time', 80, { unit: 'ns', gt: 0, max: 1000000000 }),
      CB('two', 'Include the L2 cache', true),
    ],
    compute({ l1, m1, l2, m2, mem, two }) {
      const p1 = m1 / 100;
      const p2 = m2 / 100;
      const amat2 = l1 + p1 * (l2 + p2 * mem);
      const amat1 = l1 + p1 * mem;
      return [
        { label: 'Average access time', value: two ? amat2 : amat1, unit: 'ns', fmt: 4 },
        { label: 'L1 hit probability', value: 100 - m1, fmt: 'pct' },
        two && { label: 'L2 global miss probability', value: p1 * p2 * 100, fmt: 'pct' },
        { label: 'No-cache baseline', value: mem, unit: 'ns', fmt: 4 },
        { label: 'Speedup vs main memory', value: mem / (two ? amat2 : amat1), fmt: 4 },
      ];
    },
    formula: 'One level: AMAT = L1 hit time + L1 miss rate × memory time. Two levels: AMAT = L1 hit time + L1 miss rate × (L2 hit time + L2 local miss rate × memory time).',
  },
  {
    id: 'cs-cpu-cpi', name: 'CPU CPI and execution-time calculator', type: 'calc', group: 'Computer architecture',
    desc: 'Find weighted average cycles per instruction, total CPU cycles, execution time and MIPS from an instruction mix.',
    keywords: KW('cpi', 'cycles per instruction', 'cpu execution time', 'instruction mix', 'mips', 'clock rate', 'computer organization'),
    inputs: [
      TA('mix', 'Instruction classes: count cycles', 'ALU 600 1\nLoad 200 3\nBranch 100 2\nStore 100 2', { placeholder: 'One class per line: name count cycles' }),
      N('clock', 'Clock frequency', 2, { unit: 'GHz', gt: 0, max: 1000000 }),
    ],
    compute({ mix, clock }) {
      const ps = parseTriples(mix, 'Instruction mix', 30);
      const total = sum(ps.map(([, count]) => count));
      if (!total) fail('Total instruction count must be greater than zero');
      const cycles = sum(ps.map(([, count, cyc]) => count * cyc));
      const seconds = cycles / (clock * 1e9);
      return {
        rows: [
          { label: 'Average CPI', value: cycles / total, fmt: 4 },
          { label: 'Total instructions', value: total, fmt: 'int' },
          { label: 'Total CPU cycles', value: cycles, fmt: 'int' },
          { label: 'Execution time', value: seconds, unit: 's', fmt: 'sci' },
          { label: 'Instruction throughput', value: total / seconds / 1e6, unit: 'MIPS', fmt: 4 },
        ],
        table: { head: ['Class', 'Count', 'Cycles / instruction', 'Cycle contribution'], rows: ps.map(([name, count, cyc]) => [name, count, cyc, count * cyc]) },
      };
    },
    formula: 'CPU cycles = Σ(countᵢ × CPIᵢ); average CPI = total cycles / total instructions; execution time = cycles / clock frequency.',
  },
  {
    id: 'cs-amdahl-law', name: "Amdahl's law speedup", type: 'calc', group: 'Computer architecture',
    desc: 'Estimate maximum parallel speedup from the serial fraction and number of processors, including efficiency and scaled speedup.',
    keywords: KW('amdahl law', 'parallel speedup', 'serial fraction', 'parallel computing', 'processor count', 'speedup limit', 'gustafson law', 'scaled speedup'),
    inputs: [
      N('serial', 'Serial fraction', 10, { unit: '%', min: 0, max: 100, help: 'Amdahl: share of the one-processor run that is serial. Gustafson: share of the N-processor run that is serial.' }),
      I('cores', 'Processor count', 8, { min: 1, max: 1000000 }),
    ],
    compute({ serial, cores }) {
      const f = serial / 100;
      const speed = 1 / (f + (1 - f) / cores);
      const max = f === 0 ? Infinity : 1 / f;
      const scaled = cores - f * (cores - 1);
      return [
        { label: 'Speedup', value: speed, fmt: 4 },
        { label: 'Parallel efficiency', value: (speed / cores) * 100, fmt: 'pct' },
        { label: 'Infinite-core limit', value: Number.isFinite(max) ? max : 'Unbounded (zero serial fraction)', fmt: Number.isFinite(max) ? 4 : 'raw' },
        { label: 'Execution-time fraction remaining', value: 100 / speed, fmt: 'pct' },
        { label: 'Scaled speedup (Gustafson)', value: scaled, fmt: 4, hint: 'N − s(N − 1): the problem grows with N, s is the serial share of the parallel run' },
        { label: 'Scaled efficiency', value: (scaled / cores) * 100, fmt: 'pct' },
      ];
    },
    formula: "Amdahl's law (fixed problem size): speedup = 1 / (s + (1 − s) / N), where s is the serial fraction and N is the processor count.\nGustafson's law (problem grows with N): scaled speedup = N − s(N − 1), where s is the serial fraction of the run on N processors.",
  },
  {
    id: 'cs-cache-address-breakdown', name: 'Cache address breakdown', type: 'calc', group: 'Computer architecture',
    desc: 'Split a byte-addressed memory address into tag, index and block-offset fields for a cache configuration.',
    keywords: KW('cache address breakdown', 'tag index offset', 'cache mapping', 'direct mapped', 'set associative', 'cache line', 'block offset bits'),
    inputs: [
      I('address', 'Memory address (decimal)', 4660, { min: 0, max: 4294967295 }),
      I('addrBits', 'Address width', 32, { min: 1, max: 32 }),
      I('cache', 'Cache capacity', 4096, { unit: 'bytes', min: 1, max: 1073741824 }),
      I('block', 'Block size', 64, { unit: 'bytes', min: 1, max: 1048576 }),
      I('ways', 'Associativity (ways)', 1, { min: 1, max: 65536 }),
    ],
    compute({ address, addrBits, cache, block, ways }) {
      if (address >= 2 ** addrBits) fail('Address does not fit the selected address width');
      if ((cache & (cache - 1)) !== 0 || (block & (block - 1)) !== 0) fail('Cache capacity and block size must be powers of two');
      if (cache % block || (cache / block) % ways) fail('Block size and associativity must divide the cache capacity exactly');
      const sets = cache / block / ways;
      if ((sets & (sets - 1)) !== 0) fail('Number of cache sets must be a power of two');
      const offsetBits = Math.log2(block);
      const indexBits = Math.log2(sets);
      const tagBits = addrBits - offsetBits - indexBits;
      if (tagBits < 0) fail('Block and cache configuration needs more address bits than selected');
      const offset = address % block;
      const index = Math.floor(address / block) % sets;
      const tag = Math.floor(address / (block * sets));
      const binary = address.toString(2).padStart(addrBits, '0');
      return {
        rows: [
          { label: 'Tag', value: tag, fmt: 'int' },
          { label: 'Set index', value: index, fmt: 'int' },
          { label: 'Block offset', value: offset, fmt: 'int' },
          { label: 'Address bits (tag | index | offset)', value: `${binary.slice(0, tagBits) || '∅'} | ${indexBits ? binary.slice(tagBits, addrBits - offsetBits) : '∅'} | ${offsetBits ? binary.slice(addrBits - offsetBits) : '∅'}` },
          { label: 'Cache lines / sets', value: `${cache / block} / ${sets}` },
        ],
        note: `Tag ${tagBits} bits, index ${indexBits} bits, block offset ${offsetBits} bits; ${ways}-way set associative.`,
      };
    },
    formula: 'Offset bits = log₂(block bytes); index bits = log₂(number of sets); tag bits = address width − index bits − offset bits.',
  },

  // ---------------- Computer networks ----------------
  {
    id: 'cs-ipv4-subnet-calculator', name: 'IPv4 subnet calculator', type: 'calc', group: 'Computer networks',
    desc: 'Calculate IPv4 network, broadcast, subnet mask, wildcard, usable host range, address class and special-use scope from CIDR.',
    keywords: KW('ipv4 subnet calculator', 'cidr calculator', 'subnet mask', 'network address', 'broadcast address', 'usable hosts', 'wildcard mask', 'ip class'),
    inputs: [T('cidr', 'IPv4 address / prefix', '192.168.1.130/26', { placeholder: '192.168.1.10/24 or 192.168.1.10 255.255.255.0' })],
    compute({ cidr }) {
      const parsed = parseCidr(cidr);
      const r = subnet(parsed.ip, parsed.prefix);
      const address = intToIp(parsed.ip);
      return {
        rows: [
          { label: 'Network address', value: intToIp(r.net) },
          { label: 'Broadcast address', value: intToIp(r.bcast) },
          { label: 'Subnet mask', value: intToIp(r.mask) },
          { label: 'Wildcard mask', value: intToIp(r.wildcard) },
          { label: 'Usable host range', value: parsed.prefix >= 31 ? 'Point-to-point / single-address prefix' : `${intToIp(r.first)} – ${intToIp(r.last)}` },
          { label: 'Usable addresses', value: r.hosts, fmt: 'int' },
          { label: 'Block size', value: r.size, fmt: 'int' },
          { label: 'Address scope', value: ipScope(parsed.ip) },
        ],
        table: { head: ['Field', 'Value'], rows: [['Input address', address], ['CIDR prefix', `/${parsed.prefix}`], ['Binary address', toBinary(parsed.ip)], ['Classful default', parsed.classful ? 'Used' : 'Not used']] },
        formula: 'Network = address AND mask. Broadcast = network OR wildcard. For /31 and /32, host-count conventions differ from ordinary subnets.',
      };
    },
    formula: 'CIDR prefix /p has p network bits and 32−p host bits. Usable host count is 2^(32−p)−2 for /0 through /30, two for /31 and one for /32.',
  },
  {
    id: 'cs-vlsm-subnet-planner', name: 'VLSM subnet planner', type: 'calc', group: 'Computer networks',
    desc: 'Allocate variable-length IPv4 subnets to host requirements from largest to smallest and show network ranges and address usage.',
    keywords: KW('vlsm calculator', 'subnet planner', 'variable length subnet mask', 'cidr allocation', 'host requirements', 'network planning'),
    inputs: [
      T('base', 'Parent network', '10.0.0.0/24', { placeholder: 'e.g. 10.0.0.0/24' }),
      TA('reqs', 'Subnet requirements (name hosts)', 'Office 100\nLab 50\nWiFi 20', { placeholder: 'One subnet per line: name hosts' }),
    ],
    compute({ base, reqs }) {
      const parsed = parseCidr(base);
      const ls = lines(reqs);
      if (!ls.length || ls.length > 30) fail('Enter between 1 and 30 subnet requirements');
      const requirements = ls.map((l, i) => {
        const [name, raw, extra] = l.split(/[\s,]+/);
        const hosts = Number(raw);
        if (!name || extra || !/^[A-Za-z0-9_]{1,12}$/.test(name) || !Number.isInteger(hosts) || hosts < 1 || hosts > 1e6) fail(`Line ${i + 1}: enter "name hosts" with 1–1,000,000 hosts`);
        return { name, hosts };
      });
      if (new Set(requirements.map((r) => r.name)).size !== requirements.length) fail('Subnet names must be unique');
      const r = vlsm(parsed.ip, parsed.prefix, requirements);
      return {
        rows: [
          { label: 'Subnets allocated', value: r.rows.length, fmt: 'int' },
          { label: 'Parent capacity', value: r.total, unit: 'addresses', fmt: 'int' },
          { label: 'Addresses reserved', value: r.used, unit: 'addresses', fmt: 'int' },
          { label: 'Addresses remaining', value: r.total - r.used, unit: 'addresses', fmt: 'int' },
        ],
        table: { head: ['Name', 'Hosts requested', 'Prefix', 'Network', 'First host', 'Last host', 'Broadcast', 'Block size'], rows: r.rows.map((s) => [s.name, s.hosts, `/${s.prefix}`, intToIp(s.net), intToIp(s.first), intToIp(s.last), intToIp(s.bcast), s.size]) },
      };
    },
    formula: 'Each subnet is rounded up to a power-of-two block large enough for requested hosts plus network/broadcast addresses, then aligned and allocated largest first.',
  },
  {
    id: 'cs-network-transmission-delay', name: 'Network transmission delay', type: 'calc', group: 'Computer networks',
    desc: 'Calculate packet transmission time, propagation delay, round-trip time and bandwidth-delay product from link parameters.',
    keywords: KW('transmission delay', 'propagation delay', 'network latency', 'bandwidth delay product', 'packet size', 'link speed', 'rtt'),
    inputs: [
      N('size', 'Packet size', 1500, { unit: 'bytes', gt: 0, max: 1e12 }),
      N('rate', 'Link rate', 100, { unit: 'Mbit/s', gt: 0, max: 1e9 }),
      N('distance', 'Link distance', 100, { unit: 'km', min: 0, max: 1e9 }),
      N('speed', 'Propagation speed', 200000, { unit: 'km/s', gt: 0, max: 300000 }),
    ],
    compute({ size, rate, distance, speed }) {
      const tx = (size * 8) / (rate * 1e6);
      const prop = distance / speed;
      const bdp = rate * 1e6 * prop / 8;
      return [
        { label: 'Transmission delay', value: tx, unit: 's', fmt: 'sci' },
        { label: 'Propagation delay (one way)', value: prop, unit: 's', fmt: 'sci' },
        { label: 'Approximate one-way total', value: tx + prop, unit: 's', fmt: 'sci' },
        { label: 'Propagation round-trip time', value: prop * 2, unit: 's', fmt: 'sci' },
        { label: 'Bandwidth-delay product', value: bdp, unit: 'bytes', fmt: 'sci' },
      ];
    },
    formula: 'Transmission delay = packet bits / link bit rate. Propagation delay = distance / propagation speed. Bandwidth-delay product = link rate × one-way propagation delay.',
  },

  // ---------------- Algorithms & data structures ----------------
  {
    id: 'cs-complexity-growth', name: 'Algorithm growth comparison', type: 'calc', group: 'Algorithms and data structures',
    desc: 'Compare asymptotic growth rates by operation count and estimated time for standard complexity classes.',
    keywords: KW('time complexity', 'big o', 'algorithm growth', 'complexity comparison', 'factorial complexity', 'logarithmic', 'operations per second'),
    inputs: [
      I('n', 'Input size n', 100, { min: 1, max: 1000000 }),
      N('ops', 'Operations per second', 1e9, { gt: 0, max: 1e18 }),
    ],
    compute({ n, ops }) {
      const rows = GROWTH.map(([name, label, lg]) => {
        const order = lg(n);
        const seconds = order === -Infinity ? -Infinity : order - Math.log10(ops);
        return [name, label, fmtLog(order), fmtSeconds(seconds)];
      });
      return {
        rows: [{ label: 'Input size', value: n, fmt: 'int' }, { label: 'Assumed operation rate', value: ops, unit: 'ops/s', fmt: 'sci' }],
        table: { head: ['Complexity', 'Name', 'Approx. operations', 'Approx. time'], rows },
        note: 'These are growth-model estimates, not benchmark predictions; constants and hardware effects are omitted.',
      };
    },
    formula: 'Operation counts are evaluated in log₁₀ space to avoid overflow. O(n!) uses an exact log sum for n ≤ 1000 and Stirling approximation above.',
  },
  {
    id: 'cs-master-theorem', name: 'Master theorem solver', type: 'calc', group: 'Algorithms and data structures',
    desc: 'Solve recurrences T(n)=aT(n/b)+Θ(n^k log^p n) using the extended Master theorem, with the case explained.',
    keywords: KW('master theorem', 'recurrence relation', 'divide and conquer', 'recurrence solver', 'time complexity recurrence'),
    inputs: [
      I('a', 'Subproblems a', 2, { min: 1, max: 1000 }),
      N('b', 'Size divisor b', 2, { gt: 1, max: 1000 }),
      N('k', 'Polynomial exponent k', 1, { min: 0, max: 20 }),
      N('p', 'Logarithm exponent p', 0, { min: -10, max: 20 }),
    ],
    compute({ a, b, k, p }) {
      const r = masterTheorem(a, b, k, p);
      return [
        { label: 'Asymptotic solution', value: `Θ(${r.result})` },
        { label: 'Master theorem case', value: r.kase, fmt: 'int' },
        { label: 'log_b(a)', value: r.c, fmt: 5 },
        { label: 'Reason', value: r.why },
      ];
    },
    formula: 'For T(n)=aT(n/b)+Θ(n^k log^p n), compare k with log_b(a); when equal, compare p with −1.',
  },
  {
    id: 'cs-sorting-trace', name: 'Sorting algorithm trace', type: 'calc', group: 'Algorithms and data structures',
    desc: 'Trace bubble, selection, insertion, merge or quick sort, including intermediate arrays, comparison counts and moves.',
    keywords: KW('sorting algorithms', 'bubble sort', 'selection sort', 'insertion sort', 'merge sort', 'quick sort', 'sorting trace', 'comparison count'),
    inputs: [
      T('values', 'Numbers to sort', '8, 3, 5, 1, 9, 2', { placeholder: 'e.g. 8, 3, 5, 1, 9, 2' }),
      S('algo', 'Algorithm', [['bubble', 'Bubble sort'], ['selection', 'Selection sort'], ['insertion', 'Insertion sort'], ['merge', 'Merge sort'], ['quick', 'Quick sort']], 'bubble'),
      CB('desc', 'Sort descending', false),
    ],
    compute({ values, algo, desc }) {
      const xs = parseInts(values, { label: 'Values', min: -1e9, max: 1e9, maxCount: 50 });
      const r = sortTrace(xs, algo, desc);
      const t = cap(r.rows, 200);
      return {
        rows: [
          { label: 'Sorted values', value: r.sorted.join(', ') },
          { label: 'Comparisons', value: r.comps, fmt: 'int' },
          { label: 'Moves / swaps', value: r.moves, fmt: 'int' },
          { label: 'Trace steps', value: r.rows.length - 1, fmt: 'int' },
        ],
        table: { head: ['Step', 'Array', 'Action'], rows: t.rows },
        note: t.note,
      };
    },
    formula: 'The trace records algorithm states after each pass, merge or partition. Quick sort uses the last element as its pivot.',
  },
  {
    id: 'cs-binary-search', name: 'Binary search trace', type: 'calc', group: 'Algorithms and data structures',
    desc: 'Trace binary search on a sorted list, showing each low, high and midpoint and reporting the found position.',
    keywords: KW('binary search', 'sorted array search', 'search algorithm', 'midpoint trace', 'data structures'),
    inputs: [
      T('values', 'Sorted numbers', '2, 5, 8, 12, 16, 23, 38', { placeholder: 'Enter ascending whole numbers' }),
      I('target', 'Target value', 16, { min: -1e9, max: 1e9 }),
    ],
    compute({ values, target }) {
      const xs = parseInts(values, { label: 'Values', min: -1e9, max: 1e9, maxCount: 500 });
      if (xs.some((x, i) => i && x < xs[i - 1])) fail('Values must be in ascending order');
      const r = binarySearch(xs, target);
      return {
        rows: [
          { label: 'Result', value: r.index < 0 ? 'Not found' : `Found at index ${r.index} (position ${r.index + 1})` },
          { label: 'Comparisons', value: r.steps.length, fmt: 'int' },
          { label: 'List length', value: xs.length, fmt: 'int' },
        ],
        table: { head: ['Step', 'Low index', 'High index', 'Mid index', 'Mid value', 'Comparison', 'Action'], rows: r.steps },
      };
    },
    formula: 'At each step, compare the target to the middle element and discard the half that cannot contain it. Input must be sorted ascending.',
  },
  {
    id: 'cs-expression-notation', name: 'Expression notation converter', type: 'calc', group: 'Algorithms and data structures',
    desc: 'Convert infix expressions to postfix/prefix notation or build an expression tree from postfix or prefix input.',
    keywords: KW('infix to postfix', 'infix to prefix', 'postfix calculator', 'prefix expression', 'expression tree', 'shunting yard'),
    inputs: [
      S('mode', 'Input notation', [['infix', 'Infix'], ['postfix', 'Postfix'], ['prefix', 'Prefix']], 'infix'),
      T('expr', 'Expression', 'A + B * (C - D)', { placeholder: 'Use + - * / % ^ and parentheses', help: 'Separate multi-digit operands in prefix/postfix input, e.g. “12 3 +”.', maxLength: 300 }),
    ],
    compute({ mode, expr }) {
      const tokens = mode === 'infix' ? tokenizeInfix(expr) : tokenizeFix(expr);
      const conv = mode === 'infix' ? infixToPostfix(tokens) : null;
      const postfix = mode === 'postfix' ? tokens : conv?.postfix;
      const prefix = mode === 'prefix' ? tokens : null;
      const built = buildTree(mode === 'prefix' ? prefix : postfix, mode === 'prefix');
      const tree = built.tree;
      const post = toPostfix(tree).join(' ');
      const pre = toPrefix(tree).join(' ');
      let evaluated = null;
      const notation = mode === 'prefix' ? prefix : postfix;
      if (notation.every((x) => /^[+-]?\d+(?:\.\d+)?$/.test(x) || /^[+\-*/%^]$/.test(x))) {
        try { evaluated = evaluateFix(notation, mode === 'prefix').value; } catch { evaluated = null; }
      }
      const rows = [
        { label: 'Infix', value: toInfix(tree, ' ') },
        { label: 'Postfix', value: post },
        { label: 'Prefix', value: pre },
      ];
      if (evaluated != null) rows.push({ label: 'Evaluated value', value: evaluated, fmt: 8 });
      return { rows, table: { head: ['Step', 'Action', 'Stack / output'], rows: mode === 'infix' ? conv.steps.map((s) => [s[0], s[1], `${s[2]} | ${s[3]}`]) : built.steps } };
    },
    formula: 'Infix expressions are parsed with operator precedence and associativity using the shunting-yard algorithm. A binary expression tree yields both prefix and postfix traversals.',
  },
  {
    id: 'cs-hanoi-solver', name: 'Tower of Hanoi solver', type: 'calc', group: 'Algorithms and data structures',
    desc: 'List the optimal moves for the Tower of Hanoi puzzle and verify the minimum move count 2ⁿ−1.',
    keywords: KW('tower of hanoi', 'hanoi moves', 'recursion', 'minimum moves', 'divide and conquer'),
    inputs: [
      I('n', 'Number of disks', 4, { min: 1, max: 12 }),
      T('from', 'Source peg', 'A', { maxLength: 12 }),
      T('via', 'Auxiliary peg', 'B', { maxLength: 12 }),
      T('to', 'Destination peg', 'C', { maxLength: 12 }),
    ],
    compute({ n, from, via, to }) {
      const pegs = [from.trim(), via.trim(), to.trim()];
      if (pegs.some((p) => !p) || new Set(pegs).size !== 3) fail('Enter three distinct, non-empty peg names');
      const moves = hanoiMoves(n, ...pegs);
      const t = cap(moves.map((m, i) => [i + 1, m[0], m[1], m[2]]), 200);
      return {
        rows: [{ label: 'Minimum moves', value: moves.length, fmt: 'int' }, { label: 'Recurrence', value: `T(${n}) = 2T(${n - 1}) + 1` }],
        table: { head: ['Move', 'Disk', 'From peg', 'To peg'], rows: t.rows },
        note: t.note,
      };
    },
    formula: 'Move the top n−1 disks to the auxiliary peg, move disk n to the destination, then move n−1 disks onto it. Minimum moves = 2ⁿ−1.',
  },
  {
    id: 'cs-graph-algorithm-tracer', name: 'Graph algorithm tracer', type: 'calc', group: 'Algorithms and data structures',
    desc: 'Trace BFS, DFS, topological sort, shortest paths or minimum spanning trees for a small directed or undirected weighted graph.',
    keywords: KW('graph algorithms', 'bfs', 'dfs', 'dijkstra', 'bellman ford', 'floyd warshall', 'kruskal', 'prim', 'topological sort', 'shortest path', 'minimum spanning tree'),
    inputs: [
      S('algo', 'Algorithm', [['bfs', 'Breadth-first search (BFS)'], ['dfs', 'Depth-first search (DFS)'], ['topo', 'Topological sort (Kahn)'], ['dijkstra', "Dijkstra's shortest paths"], ['bellman', 'Bellman–Ford'], ['floyd', 'Floyd–Warshall all pairs'], ['kruskal', 'Kruskal minimum spanning forest'], ['prim', 'Prim minimum spanning forest']], 'bfs'),
      TA('graph', 'Edges (from to [weight])', 'A B 4\nA C 2\nC B 1\nB D 5\nC D 8\nD E 2', { placeholder: 'One edge per line: A B 4; use one-way edges with the directed option' }),
      T('start', 'Start node (BFS / DFS / shortest path / Prim)', 'A', { maxLength: 12 }),
      CB('directed', 'Treat edges as directed', false),
    ],
    compute({ algo, graph, start, directed }) {
      const g = parseGraph(graph, { weighted: false, maxNodes: 26, maxEdges: 200 });
      const needsStart = ['bfs', 'dfs', 'dijkstra', 'bellman', 'prim'].includes(algo);
      const s = needsStart ? nodeOf(g, start, 'Start node') : null;
      let rows;
      let table;
      let note;
      if (algo === 'bfs') {
        const r = bfs(g, s, directed);
        rows = [{ label: 'BFS order (reachable nodes)', value: r.map((x) => g.nodes[x.u]).join(' → ') }];
        table = { head: ['Node', 'Level', 'Parent', 'Queue after visit'], rows: r.map((x) => [g.nodes[x.u], x.level, x.par == null ? '–' : g.nodes[x.par], x.queue.map((i) => g.nodes[i]).join(', ')]) };
        note = 'Unreachable nodes are not visited.';
      } else if (algo === 'dfs') {
        const r = dfs(g, s, directed);
        rows = [{ label: 'DFS discovery order (reachable nodes)', value: r.map((x) => g.nodes[x.u]).join(' → ') }];
        table = { head: ['Node', 'Discovery time', 'Finish time', 'Parent'], rows: r.map((x) => [g.nodes[x.u], x.disc, x.fin, x.par == null ? '–' : g.nodes[x.par]]) };
      } else if (algo === 'topo') {
        if (!directed) fail('Topological sort requires a directed graph');
        const r = kahn(g);
        if (r.left.length) fail(`Graph contains a cycle involving: ${r.left.map((i) => g.nodes[i]).join(', ')}`);
        rows = [{ label: 'Topological order', value: r.order.map((i) => g.nodes[i]).join(' → ') }];
        table = { head: ['Step', 'Removed node', 'Ready queue'], rows: r.steps.map((x, i) => [i + 1, g.nodes[x.u], x.ready.map((n) => g.nodes[n]).join(', ')]) };
      } else if (algo === 'dijkstra' || algo === 'bellman') {
        if (algo === 'dijkstra' && g.edges.some((e) => e.w < 0)) fail("Dijkstra's algorithm requires non-negative edge weights; choose Bellman–Ford for negative edges");
        const r = algo === 'dijkstra' ? dijkstra(g, s, directed) : bellmanFord(g, s, directed);
        if (algo === 'bellman' && r.cycle) fail(`Reachable negative-weight cycle: ${r.cycle.join(' → ') || 'detected'}`);
        rows = [
          { label: 'Source', value: g.nodes[s] },
          { label: 'Settled / passes', value: algo === 'dijkstra' ? r.order.map((i) => g.nodes[i]).join(' → ') : r.passes, fmt: algo === 'dijkstra' ? 'raw' : 'int' },
        ];
        table = { head: ['Node', 'Distance', 'Shortest path'], rows: g.nodes.map((name, i) => [name, Number.isFinite(r.dist[i]) ? r.dist[i] : 'Unreachable', r.dist[i] === Infinity ? '–' : r.path(i).join(' → ')]) };
      } else if (algo === 'floyd') {
        const r = floydWarshall(g, directed);
        if (r.negCycle) fail('Graph contains a negative-weight cycle; shortest paths are undefined');
        rows = [{ label: 'Nodes', value: g.nodes.join(', ') }, { label: 'Negative cycle', value: 'None detected' }];
        table = { head: ['From \\ To', ...g.nodes], rows: g.nodes.map((name, i) => [name, ...g.nodes.map((_, j) => Number.isFinite(r.d[i][j]) ? r.d[i][j] : '∞')]) };
      } else {
        if (directed) fail('Minimum spanning forests require an undirected graph');
        const r = algo === 'kruskal' ? kruskal(g) : prim(g, s);
        rows = [
          { label: 'Forest weight', value: r.total, fmt: 4 },
          { label: 'Edges selected', value: algo === 'kruskal' ? r.count : r.steps.length, fmt: 'int' },
          { label: 'Connected', value: (algo === 'kruskal' ? r.count : r.steps.length) === g.nodes.length - 1 ? 'Yes' : 'No (forest)' },
        ];
        table = algo === 'kruskal'
          ? { head: ['From', 'To', 'Weight', 'Selected?', 'Running total'], rows: r.steps.map((x) => [g.nodes[x.e.u], g.nodes[x.e.v], x.e.w, x.ok ? 'Yes' : 'No (cycle)', x.total]) }
          : { head: ['From', 'To', 'Weight', 'Running total'], rows: r.steps.map((x) => [g.nodes[x.u], g.nodes[x.v], x.w, x.total]) };
      }
      return { rows, table, note };
    },
    formula: "Graph input is one edge per line: “A B 4”; weight is optional (defaults to 1). Shortest-path distances use edge weights; BFS/DFS use adjacency only. Ties are resolved deterministically.",
  },
  {
    id: 'cs-dynamic-programming', name: 'Dynamic programming solver', type: 'calc', group: 'Algorithms and data structures',
    desc: 'Solve 0/1 knapsack, longest common subsequence or edit distance with a dynamic-programming result and table.',
    keywords: KW('dynamic programming', '0 1 knapsack', 'longest common subsequence', 'lcs', 'levenshtein distance', 'edit distance', 'dp table'),
    inputs: [
      S('algo', 'Problem', [['knapsack', '0/1 knapsack'], ['lcs', 'Longest common subsequence'], ['edit', 'Levenshtein edit distance']], 'knapsack'),
      TA('items', 'Knapsack items (weight value)', '2 3\n3 4\n4 5\n5 8', { placeholder: 'One item per line: weight value' }),
      I('capacity', 'Knapsack capacity', 8, { min: 0, max: 100 }),
      T('a', 'String A', 'COMPUTER', { maxLength: 100 }),
      T('b', 'String B', 'COMMUTER', { maxLength: 100 }),
    ],
    compute({ algo, items, capacity, a, b }) {
      if (algo === 'knapsack') {
        const pairs = lines(items).map((l, i) => {
          const x = l.split(/[\s,]+/).filter(Boolean).map(Number);
          if (x.length !== 2 || x.some((n) => !Number.isSafeInteger(n)) || x[0] <= 0 || x[0] > 100 || x[1] < 0 || x[1] > 1e9) fail(`Line ${i + 1}: enter positive integer weight and non-negative integer value`);
          return { w: x[0], v: x[1] };
        });
        if (!pairs.length || pairs.length > 30) fail('Enter between 1 and 30 knapsack items');
        const r = knapsack(pairs, capacity);
        return {
          rows: [
            { label: 'Maximum value', value: r.best, fmt: 'int' },
            { label: 'Used capacity', value: sum(pairs.filter((_, i) => r.chosen[i]).map((x) => x.w)), fmt: 'int' },
            { label: 'Chosen items', value: r.chosen.map((yes, i) => yes ? `Item ${i + 1}` : null).filter(Boolean).join(', ') || 'None' },
          ],
          table: { head: ['Item', 'Weight', 'Value', 'Chosen'], rows: pairs.map((x, i) => [i + 1, x.w, x.v, r.chosen[i] ? 'Yes' : 'No']) },
        };
      }
      if (a.length > 100 || b.length > 100) fail('Each string can be at most 100 characters');
      if (algo === 'lcs') {
        const r = lcs(a, b);
        return {
          rows: [{ label: 'Longest common subsequence', value: r.seq || '(empty)' }, { label: 'LCS length', value: r.length, fmt: 'int' }],
          table: { head: ['A \\ B', ...r.Y], rows: r.X.map((ch, i) => [ch, ...Array.from(r.c[i + 1]).slice(1)]) },
        };
      }
      const r = editDistance(a, b);
      return {
        rows: [{ label: 'Levenshtein distance', value: r.distance, fmt: 'int' }, { label: 'Edit operations', value: r.ops.length, fmt: 'int' }],
        table: { head: ['Operation', 'From', 'To'], rows: r.ops.map((x) => x) },
      };
    },
    formula: '0/1 knapsack uses a capacity DP. LCS uses the recurrence c[i,j]=c[i−1,j−1]+1 for equal symbols, else max of the left and upper cells. Levenshtein uses insert, delete and substitute costs of 1.',
  },
  {
    id: 'cs-hash-table-trace', name: 'Hash table collision simulator', type: 'calc', group: 'Algorithms and data structures',
    desc: 'Simulate linear probing, quadratic probing, double hashing or separate chaining with each hash and probe sequence.',
    keywords: KW('hash table', 'hashing', 'collision resolution', 'linear probing', 'quadratic probing', 'double hashing', 'separate chaining'),
    inputs: [
      T('keys', 'Integer keys', '10, 22, 31, 4, 15, 28, 17', { placeholder: 'e.g. 10, 22, 31, 4' }),
      I('size', 'Table size', 11, { min: 2, max: 101 }),
      S('method', 'Collision handling', [['linear', 'Linear probing'], ['quadratic', 'Quadratic probing'], ['double', 'Double hashing'], ['chaining', 'Separate chaining']], 'linear'),
    ],
    compute({ keys, size, method }) {
      const xs = parseInts(keys, { label: 'Keys', min: -1e9, max: 1e9, maxCount: 50 });
      if (method === 'double' && !isPrime(size)) fail('Double hashing needs a prime table size for a full probe sequence');
      const r = hashInsert(xs, size, method, size - 1);
      return {
        rows: [
          { label: 'Keys inserted', value: xs.length, fmt: 'int' },
          { label: 'Collisions / failed inserts', value: r.rows.filter((x) => x.probes.length > 1 || x.slot == null).length, fmt: 'int' },
          { label: 'Load factor', value: xs.length / size, fmt: 4 },
        ],
        table: { head: ['Key', 'h(k)', 'Probe sequence', 'Slot / chain', 'Status'], rows: r.rows.map((x) => [x.k, x.h, x.probes.join(' → '), x.slot == null ? '–' : x.slot, x.slot == null ? 'Table full / probe exhausted' : 'Inserted']) },
        note: method === 'chaining' ? `Buckets: ${r.chains.map((c, i) => `${i}: ${c.join(', ') || '∅'}`).join(' | ')}` : `Final slots: ${r.slots.map((x, i) => `${i}:${x ?? '∅'}`).join('  ')}`,
      };
    },
    formula: 'Base hash h(k)=k mod table size. Linear: h+i; quadratic: h+i²; double: h+i·h₂. Separate chaining stores collisions in a bucket list.',
  },
  {
    id: 'cs-binary-tree-traversals', name: 'Binary tree traversal calculator', type: 'calc', group: 'Algorithms and data structures',
    desc: 'Build a binary tree from array or level-order input and list preorder, inorder, postorder and level-order traversals.',
    keywords: KW('binary tree traversal', 'preorder', 'inorder', 'postorder', 'level order', 'tree height', 'leaf nodes', 'data structure'),
    inputs: [
      T('values', 'Node values (use null for empty)', 'A, B, C, null, D, E, F', { placeholder: 'e.g. A, B, C, null, D', maxLength: 500 }),
      S('format', 'Input format', [['level', 'Level-order queue (common)'], ['array', 'Array-indexed heap layout']], 'level'),
    ],
    compute({ values, format }) {
      const tokens = String(values ?? '').split(/[\s,]+/).filter(Boolean);
      if (tokens.length > 127) fail('At most 127 tree slots');
      const tree = buildBinaryTree(tokens, format);
      const r = traversals(tree);
      return {
        rows: [
          { label: 'Node count', value: r.count, fmt: 'int' },
          { label: 'Height (levels)', value: r.height, fmt: 'int' },
          { label: 'Leaf count', value: r.leaves, fmt: 'int' },
          { label: 'Preorder', value: r.pre.join(', ') },
          { label: 'Inorder', value: r.ino.join(', ') },
          { label: 'Postorder', value: r.post.join(', ') },
          { label: 'Level order', value: r.level.join(', ') },
        ],
        table: { head: ['Traversal', 'Order'], rows: [['Preorder', r.pre.join(' → ')], ['Inorder', r.ino.join(' → ')], ['Postorder', r.post.join(' → ')], ['Level order', r.level.join(' → ')]] },
      };
    },
    formula: 'Preorder visits root-left-right; inorder left-root-right; postorder left-right-root; level order uses a queue. Height counts levels.',
  },
  

  // ---------------- Databases & theory ----------------
  {
    id: 'cs-functional-dependencies', name: 'Functional dependency and normal-form analyzer', type: 'calc', group: 'Databases',
    desc: 'Compute attribute closure, candidate keys and a basic 2NF/3NF/BCNF diagnosis from relation attributes and functional dependencies.',
    keywords: KW('functional dependency', 'attribute closure', 'candidate key', 'superkey', 'normalization', '2nf', '3nf', 'bcnf', 'database theory'),
    inputs: [
      T('attrs', 'Relation attributes', 'ABCDE', { placeholder: 'ABCDE or A, B, CustomerID' }),
      TA('fds', 'Functional dependencies', 'A -> BC\nCD -> E\nB -> D', { placeholder: 'One dependency per line, e.g. AB -> C' }),
      T('closureOf', 'Find closure of these attributes', 'A', { placeholder: 'e.g. AB' }),
    ],
    compute({ attrs, fds, closureOf }) {
      const rel = parseRelation(attrs, fds, { maxAttrs: 12, maxFds: 40 });
      const given = rel.set(closureOf, 'Closure attributes');
      const closed = closure(given, rel.fds);
      const keys = candidateKeys(rel);
      const nf = normalForm(rel);
      return {
        rows: [
          { label: 'Attribute closure', value: `${showSet(rel, given)}⁺ = { ${showSet(rel, closed.c)} }` },
          { label: 'Candidate keys', value: keys.length ? keys.map((k) => `{ ${showSet(rel, k)} }`).join(', ') : 'None found' },
          { label: 'Highest normal form (assuming 1NF)', value: nf.nf },
          { label: 'Prime attributes', value: showSet(rel, nf.prime) },
        ],
        table: {
          head: ['Dependency / key', 'Closure steps or diagnosis'],
          rows: [
            ...closed.steps.map((s) => [`${showSet(rel, s.fd.lhs)} → ${showSet(rel, s.fd.rhs)}`, `{ ${showSet(rel, s.c)} }`]),
            ...nf.rows.map((r) => [`${showSet(rel, r.fd.lhs)} → ${showSet(rel, r.fd.rhs)}`, r.verdict]),
          ],
        },
        note: 'Normal-form diagnosis uses the supplied FDs and assumes the relation is already in 1NF.',
      };
    },
    formula: 'X⁺ starts at X and repeatedly adds every FD right-hand side whose left-hand side is contained in the closure. A candidate key is a minimal set whose closure contains every attribute.',
  },
  {
    id: 'cs-dfa-simulator', name: 'DFA simulator', type: 'calc', group: 'Theory of computation',
    desc: 'Simulate a deterministic finite automaton from transition rules and show each state transition and accept/reject result.',
    keywords: KW('dfa simulator', 'deterministic finite automaton', 'finite state machine', 'regular language', 'accepting state', 'transition table', 'theory of computation'),
    inputs: [
      TA('transitions', 'Transitions (state symbol next-state)', 'q0 0 q0\nq0 1 q1\nq1 0 q0\nq1 1 q1', { placeholder: 'One transition per line: q0 0 q1' }),
      T('start', 'Start state', 'q0', { maxLength: 12 }),
      T('accept', 'Accepting states', 'q1', { placeholder: 'State names separated by commas' }),
      T('input', 'Input word', '1011', { maxLength: 300 }),
    ],
    compute({ transitions, start, accept, input }) {
      const dfa = parseDfa(transitions, { maxLines: 300 });
      const accepts = parseNames(accept, 'Accepting states');
      if (!dfa.states.includes(start)) fail(`Start state "${start}" is not in the transition table`);
      if (accepts.some((x) => !dfa.states.includes(x))) fail('Every accepting state must appear in the transition table');
      const symbols = String(input).includes(',') ? String(input).split(',').map((x) => x.trim()).filter(Boolean) : [...input];
      if (symbols.length > 300 || symbols.some((x) => x.length > 12)) fail('Input must contain at most 300 symbols (each at most 12 characters)');
      const r = runDfa(dfa, start, accepts, symbols);
      return {
        rows: [
          { label: 'Result', value: r.accepted ? 'Accepted' : 'Rejected' },
          { label: 'Final state', value: r.final },
          { label: 'Input symbols processed', value: r.steps.length, fmt: 'int' },
          { label: 'States / alphabet symbols', value: `${dfa.states.length} / ${dfa.symbols.length}` },
        ],
        table: { head: ['Step', 'State', 'Input symbol', 'Next state'], rows: r.steps },
        note: 'A missing transition moves to an implicit dead state and rejects the word.',
      };
    },
    formula: 'A DFA is a 5-tuple (Q, Σ, δ, q₀, F). Starting at q₀, apply δ once per symbol; accept iff the final state is in F.',
  },

  // ---------------- Cryptography (educational) ----------------
  {
    id: 'cs-modular-arithmetic', name: 'Modular arithmetic and Euclidean algorithm', type: 'calc', group: 'Cryptography',
    desc: 'Calculate a modular power, inverse, GCD or extended-Euclid coefficients and test whether a number is a primitive root.',
    keywords: KW('modular arithmetic', 'modular exponentiation', 'modular inverse', 'extended euclidean algorithm', 'gcd', 'primitive root', 'cryptography'),
    inputs: [
      S('op', 'Operation', [['pow', 'Modular exponentiation aᵇ mod m'], ['inverse', 'Modular inverse a⁻¹ mod m'], ['egcd', 'Extended Euclidean algorithm'], ['primitive', 'Primitive-root test']], 'pow'),
      I('a', 'a', 7, { min: -1000000000, max: 1000000000 }),
      I('b', 'Exponent / second integer', 13, { min: 0, max: 1000000000 }),
      I('m', 'Modulus m', 23, { min: 1, max: 1000000000 }),
    ],
    compute({ op, a, b, m }) {
      const A = BigInt(a);
      const B = BigInt(b);
      const M = BigInt(m);
      if (op === 'pow') return [{ label: 'Result', value: modPow(A, B, M).toString() }, { label: 'Expression', value: `${a}^${b} mod ${m}` }];
      if (op === 'inverse') {
        const inv = modInverse(A, M);
        if (inv == null) fail(`${a} has no inverse modulo ${m} (gcd is not 1)`);
        return [{ label: 'Modular inverse', value: inv.toString() }, { label: 'Check', value: `${a} × ${inv} mod ${m} = ${mod(A * inv, M)}` }];
      }
      if (op === 'primitive') {
        if (!isPrime(m) || m < 2) fail('Primitive-root test here requires a prime modulus');
        return [
          { label: 'Result', value: isPrimitiveRoot(mod(a, m), m) ? `${a} is a primitive root modulo ${m}` : `${a} is not a primitive root modulo ${m}` },
          { label: 'Prime modulus', value: m, fmt: 'int' },
          { label: 'Group order', value: m - 1, fmt: 'int' },
        ];
      }
      const r = extendedEuclid(A, B);
      return {
        rows: [
          { label: 'gcd(a, b)', value: r.gcd.toString() },
          { label: 'Bézout coefficient x', value: r.x.toString() },
          { label: 'Bézout coefficient y', value: r.y.toString() },
          { label: 'Identity', value: `${a} × ${r.x} + ${b} × ${r.y} = ${r.gcd}` },
        ],
        table: { head: ['Step', 'Quotient', 'Remainder', 'x', 'y'], rows: r.rows.map((x, i) => [i, x.q?.toString() ?? '–', x.r.toString(), x.s.toString(), x.t.toString()]) },
      };
    },
    formula: 'Square-and-multiply computes aᵇ mod m efficiently. A modular inverse exists exactly when gcd(a,m)=1. Extended Euclid finds x,y with ax+by=gcd(a,b).',
  },
  {
    id: 'cs-rsa-key-demo', name: 'RSA key and message demonstration', type: 'calc', group: 'Cryptography',
    desc: 'Demonstrate small textbook RSA key generation and encrypt/decrypt one integer message; not for real security.',
    keywords: KW('rsa calculator', 'rsa key generation', 'public key cryptography', 'rsa encryption demo', 'modular exponentiation', 'textbook rsa'),
    inputs: [
      I('p', 'Prime p', 61, { min: 2, max: 100000 }),
      I('q', 'Prime q', 53, { min: 2, max: 100000 }),
      I('e', 'Public exponent e', 17, { min: 2, max: 100000 }),
      I('message', 'Integer message m', 65, { min: 0, max: 1000000000 }),
    ],
    compute({ p, q, e, message }) {
      if (!isPrime(p) || !isPrime(q)) fail('p and q must both be prime numbers');
      if (p === q) fail('Choose two distinct primes');
      const n = BigInt(p) * BigInt(q);
      const phi = BigInt(p - 1) * BigInt(q - 1);
      const E = BigInt(e);
      const d = modInverse(E, phi);
      if (d == null) fail('Public exponent e must be coprime to φ(n)=(p−1)(q−1)');
      if (BigInt(message) >= n) fail(`Message must be less than n = ${n}`);
      const c = modPow(BigInt(message), E, n);
      const decoded = modPow(c, d, n);
      return [
        { label: 'Modulus n = p × q', value: n.toString() },
        { label: 'Euler totient φ(n)', value: phi.toString() },
        { label: 'Public key (e, n)', value: `(${e}, ${n})` },
        { label: 'Private exponent d', value: d.toString() },
        { label: 'Ciphertext c = mᵉ mod n', value: c.toString() },
        { label: 'Decrypted message cᵈ mod n', value: decoded.toString() },
      ];
    },
    note: 'Educational textbook RSA only. Small keys and raw RSA are insecure; do not use this for protecting real data.',
    formula: 'n=pq, φ(n)=(p−1)(q−1), d=e⁻¹ mod φ(n); encrypt c=mᵉ mod n and decrypt m=cᵈ mod n.',
  },
  {
    id: 'cs-classical-cipher-lab', name: 'Classical cipher lab', type: 'calc', group: 'Cryptography',
    desc: 'Demonstrate Caesar, affine, Vigenère, Playfair, Hill, rail-fence and columnar-transposition ciphers.',
    keywords: KW('classical cipher', 'caesar cipher', 'affine cipher', 'vigenere cipher', 'playfair cipher', 'hill cipher', 'rail fence cipher', 'columnar transposition'),
    inputs: [
      S('cipher', 'Cipher', [['caesar', 'Caesar'], ['affine', 'Affine'], ['vigenere', 'Vigenère'], ['playfair', 'Playfair'], ['hill', 'Hill (2×2 or 3×3)'], ['rail', 'Rail fence'], ['columnar', 'Columnar transposition']], 'caesar'),
      S('mode', 'Direction', [['enc', 'Encrypt'], ['dec', 'Decrypt']], 'enc'),
      T('text', 'Text', 'Attack at dawn!', { maxLength: 1000 }),
      T('key', 'Key (cipher-specific)', 'LEMON', { placeholder: 'Vigenère / Playfair / Hill / transposition key', maxLength: 50 }),
      I('shift', 'Shift / affine multiplier a', 3, { min: -1000, max: 1000 }),
      I('b', 'Affine offset b', 5, { min: -1000, max: 1000 }),
      I('rails', 'Rail count', 3, { min: 2, max: 100 }),
    ],
    compute({ cipher, mode, text, key, shift, b, rails }) {
      const dec = mode === 'dec';
      let result;
      let table;
      if (cipher === 'caesar') result = affine(text, 1, shift, dec);
      else if (cipher === 'affine') result = affine(text, shift, b, dec);
      else if (cipher === 'vigenere') result = parseVigenere(text, key, dec);
      else if (cipher === 'playfair') {
        const r = playfair(text, key, dec);
        result = r.result;
        table = { head: ['Input digraph', 'Output digraph', 'Rule'], rows: r.pairs.map((x) => [x.p, x.c, x.rule]) };
      } else if (cipher === 'hill') {
        const r = hill(text, parseHillKey(key), dec);
        result = r.result;
        table = { head: ['Input block', 'Numeric vector', 'Output vector', 'Output block'], rows: r.blocks.map((x) => [x.p, x.v.join(', '), x.r.join(', '), x.c]) };
      } else if (cipher === 'rail') {
        if (rails >= [...text].length && [...text].length > 1) fail('Rail count must be less than the number of characters');
        result = railFence(text, rails, dec);
      } else {
        if (!key.trim()) fail('Enter a non-empty columnar-transposition key');
        const r = columnar(text, key, dec);
        result = r.result;
        table = { head: ['Row', ...[...key.toUpperCase()]], rows: r.grid.map((row, i) => [i + 1, ...row]) };
      }
      if (result.length > 2000) fail('Cipher output is too long');
      return { rows: [{ label: dec ? 'Decrypted text' : 'Ciphertext', value: result }, { label: 'Output length', value: [...result].length, fmt: 'int' }], table };
    },
    note: 'Classical ciphers are historical learning examples and are not secure for modern communication. Playfair/Hill operate on letters and may add padding.',
    formula: 'Caesar/Affine/Vigenère substitute letters modulo 26. Playfair and Hill encrypt letter blocks; rail-fence and columnar ciphers transpose character positions.',
  },
  // ---- more ----
];
