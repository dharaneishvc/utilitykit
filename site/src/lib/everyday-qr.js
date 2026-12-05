// Compact QR Code encoder (ISO/IEC 18004): byte mode (UTF-8), ECC levels L/M/Q/H, versions 1–40,
// Reed–Solomon over GF(256) with polynomial 0x11D, and automatic mask selection by penalty score.

import { fail } from '../core/kit.js';

export const ECLS = ['L', 'M', 'Q', 'H'];
const ECL_FORMAT = { L: 1, M: 0, Q: 3, H: 2 };

// Index 0 is padding so the arrays are indexed by version.
const ECC_PER_BLOCK = {
  L: [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  M: [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
  Q: [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
  H: [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
};
const NUM_BLOCKS = {
  L: [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
  M: [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
  Q: [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
  H: [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81],
};

/** Modules available for data + ECC (excludes function patterns and format/version info). */
export function numRawDataModules(v) {
  let r = (16 * v + 128) * v + 64;
  if (v >= 2) {
    const na = Math.floor(v / 7) + 2;
    r -= (25 * na - 10) * na - 55;
    if (v >= 7) r -= 36;
  }
  return r;
}
export const numDataCodewords = (v, ecl) => Math.floor(numRawDataModules(v) / 8) - ECC_PER_BLOCK[ecl][v] * NUM_BLOCKS[ecl][v];
const countBits = (v) => (v <= 9 ? 8 : 16);
/** Maximum bytes in byte mode. */
export const byteCapacity = (v, ecl) => Math.floor((numDataCodewords(v, ecl) * 8 - 4 - countBits(v)) / 8);

// ---- Reed–Solomon ---------------------------------------------------------------------------
function gfMul(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}
function rsDivisor(degree) {
  const r = new Array(degree).fill(0);
  r[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      r[j] = gfMul(r[j], root);
      if (j + 1 < degree) r[j] ^= r[j + 1];
    }
    root = gfMul(root, 0x02);
  }
  return r;
}
/** ECC codewords for `data` (array of bytes) with `degree` check bytes. */
export function rsRemainder(data, degree) {
  const div = rsDivisor(degree);
  const r = new Array(degree).fill(0);
  for (const b of data) {
    const f = b ^ r.shift();
    r.push(0);
    for (let i = 0; i < degree; i++) r[i] ^= gfMul(div[i], f);
  }
  return r;
}

// ---- BCH-coded format and version info ------------------------------------------------------
/** 15 format bits (after XOR mask 0x5412) for an ECC level and mask number. */
export function formatBits(ecl, mask) {
  const data = (ECL_FORMAT[ecl] << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}
export function versionBits(v) {
  let rem = v;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  return (v << 12) | rem;
}

export function alignmentPositions(v) {
  if (v === 1) return [];
  const n = Math.floor(v / 7) + 2;
  const step = v === 32 ? 26 : Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2;
  const out = [6];
  for (let pos = v * 4 + 10; out.length < n; pos -= step) out.splice(1, 0, pos);
  return out;
}

// ---- data encoding --------------------------------------------------------------------------
/** Data + ECC codewords, interleaved, for byte-mode `bytes`. */
export function encodeCodewords(bytes, v, ecl) {
  const cap = numDataCodewords(v, ecl) * 8;
  const bits = [];
  const put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  put(0b0100, 4);
  put(bytes.length, countBits(v));
  for (const b of bytes) put(b, 8);
  if (bits.length > cap) throw new RangeError('Data too long for this version');
  put(0, Math.min(4, cap - bits.length));
  put(0, (8 - (bits.length % 8)) % 8);
  for (let pad = 0xec; bits.length < cap; pad ^= 0xec ^ 0x11) put(pad, 8);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));

  const nb = NUM_BLOCKS[ecl][v];
  const eccLen = ECC_PER_BLOCK[ecl][v];
  const raw = Math.floor(numRawDataModules(v) / 8);
  const numShort = nb - (raw % nb);
  const shortLen = Math.floor(raw / nb);
  const blocks = [];
  for (let i = 0, k = 0; i < nb; i++) {
    const len = shortLen - eccLen + (i < numShort ? 0 : 1);
    const d = data.slice(k, k + len);
    k += len;
    blocks.push({ d, e: rsRemainder(d, eccLen) });
  }
  const out = [];
  for (let i = 0; i <= shortLen - eccLen; i++) for (const b of blocks) if (i < b.d.length) out.push(b.d[i]);
  for (let i = 0; i < eccLen; i++) for (const b of blocks) out.push(b.e[i]);
  return out;
}

// ---- matrix ---------------------------------------------------------------------------------
function buildBase(v, ecl) {
  const size = v * 4 + 17;
  const m = Array.from({ length: size }, () => new Array(size).fill(false));
  const fn = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x, y, dark) => { m[y][x] = dark; fn[y][x] = true; };

  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4);
      }
    }
  }
  const al = alignmentPositions(v);
  const last = al.length - 1;
  for (let i = 0; i <= last; i++) {
    for (let j = 0; j <= last; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) continue;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(al[i] + dx, al[j] + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }
  drawFormat(m, fn, ecl, 0, set);
  if (v >= 7) {
    const bits = versionBits(v);
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) === 1;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      set(a, b, dark);
      set(b, a, dark);
    }
  }
  return { size, m, fn, set };
}

function drawFormat(m, fn, ecl, mask, set) {
  const size = m.length;
  const bits = formatBits(ecl, mask);
  const bit = (i) => ((bits >>> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) set(8, i, bit(i));
  set(8, 7, bit(6));
  set(8, 8, bit(7));
  set(7, 8, bit(8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
  set(8, size - 8, true);
}

function placeCodewords(m, fn, cw) {
  const size = m.length;
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!fn[y][x] && i < cw.length * 8) {
          m[y][x] = ((cw[i >>> 3] >>> (7 - (i & 7))) & 1) === 1;
          i++;
        }
      }
    }
  }
}

const MASKS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

function applyMask(m, fn, k) {
  const f = MASKS[k];
  for (let y = 0; y < m.length; y++) for (let x = 0; x < m.length; x++) if (!fn[y][x] && f(x, y)) m[y][x] = !m[y][x];
}

/** ISO 18004 penalty score (rules N1–N4; areas outside the symbol count as light). */
export function penalty(m) {
  const size = m.length;
  let score = 0;
  const lines = [];
  for (let y = 0; y < size; y++) lines.push(m[y]);
  for (let x = 0; x < size; x++) lines.push(m.map((row) => row[x]));
  for (const line of lines) {
    let run = 1;
    for (let i = 1; i <= size; i++) {
      if (i < size && line[i] === line[i - 1]) run++;
      else { if (run >= 5) score += 3 + (run - 5); run = 1; }
    }
    const s = `0000${line.map((b) => (b ? 1 : 0)).join('')}0000`;
    for (let i = 0; i + 11 <= s.length; i++) {
      const w = s.slice(i, i + 11);
      if (w === '10111010000' || w === '00001011101') score += 40;
    }
  }
  let dark = 0;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (m[y][x]) dark++;
      if (x < size - 1 && y < size - 1 && m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) score += 3;
    }
  }
  const total = size * size;
  score += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
  return score;
}

export const utf8 = (text) => [...new TextEncoder().encode(String(text))];

/**
 * Encode text as a QR Code. Returns { version, size, ecl, mask, modules } where modules[y][x] is true for dark.
 * Throws RangeError when the text does not fit in version 40 at the chosen level.
 */
export function encodeQr(text, { ecl = 'M', minVersion = 1, maxVersion = 40, mask = -1 } = {}) {
  if (!ECLS.includes(ecl)) throw new RangeError(`Unknown error correction level ${ecl}`);
  const bytes = Array.isArray(text) ? text : utf8(text);
  let v = minVersion;
  while (v <= maxVersion && bytes.length > byteCapacity(v, ecl)) v++;
  if (v > maxVersion) throw new RangeError(`Too long: ${bytes.length} bytes; the limit at level ${ecl} is ${byteCapacity(maxVersion, ecl)} bytes`);
  const cw = encodeCodewords(bytes, v, ecl);
  const { m, fn, set } = buildBase(v, ecl);
  placeCodewords(m, fn, cw);
  let best = mask;
  if (best < 0) {
    let min = Infinity;
    for (let k = 0; k < 8; k++) {
      applyMask(m, fn, k);
      drawFormat(m, fn, ecl, k, set);
      const p = penalty(m);
      if (p < min) { min = p; best = k; }
      applyMask(m, fn, k);
    }
  }
  applyMask(m, fn, best);
  drawFormat(m, fn, ecl, best, set);
  return { version: v, size: m.length, ecl, mask: best, modules: m };
}

/** SVG markup for a QR code (one path; colours must be #rgb/#rrggbb). */
export function qrToSvg(qr, { border = 4, dark = '#000000', light = '#ffffff' } = {}) {
  const hex = (c, d) => (/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(c) ? c : d);
  const n = qr.size + border * 2;
  const parts = [];
  for (let y = 0; y < qr.size; y++) for (let x = 0; x < qr.size; x++) if (qr.modules[y][x]) parts.push(`M${x + border},${y + border}h1v1h-1z`);
  return `<svg xmlns="http://www.w3.org/2000/svg" version="1.1" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges">`
    + `<rect width="100%" height="100%" fill="${hex(light, '#ffffff')}"/><path d="${parts.join('')}" fill="${hex(dark, '#000000')}"/></svg>`;
}

// ---- payload builders -----------------------------------------------------------------------
/** Escape a field for WIFI: and MECARD-style payloads (\ ; , : " are backslash-escaped). */
export const escapeWifi = (s) => String(s).replace(/([\\;,:"])/g, '\\$1');

export function wifiPayload({ ssid, password = '', security = 'WPA', hidden = false }) {
  const t = security === 'nopass' ? 'nopass' : security;
  const parts = [`T:${t}`, `S:${escapeWifi(ssid)}`];
  if (t !== 'nopass') parts.push(`P:${escapeWifi(password)}`);
  if (hidden) parts.push('H:true');
  return `WIFI:${parts.join(';')};;`;
}

/** vCard 3.0 text; fields are escaped per RFC 2426 (\\ , ; and newlines). */
export function vcardPayload({ name = '', org = '', phone = '', email = '', url = '' }) {
  const esc = (s) => String(s).replace(/([\\,;])/g, '\\$1').replace(/\r?\n/g, '\\n');
  const parts = String(name).trim().split(/\s+/);
  const last = parts.length > 1 ? parts.pop() : '';
  const lines = ['BEGIN:VCARD', 'VERSION:3.0', `N:${esc(last)};${esc(parts.join(' '))};;;`, `FN:${esc(String(name).trim())}`];
  if (org) lines.push(`ORG:${esc(org)}`);
  if (phone) lines.push(`TEL;TYPE=CELL:${esc(phone)}`);
  if (email) lines.push(`EMAIL:${esc(email)}`);
  if (url) lines.push(`URL:${esc(url)}`);
  lines.push('END:VCARD');
  return lines.join('\r\n');
}

/** UPI deep link per NPCI's "upi://pay" scheme. Amount (optional) is formatted with 2 decimals. */
export function upiPayload({ vpa, name = '', amount = null, note = '' }) {
  const params = [['pa', vpa.trim()], ['pn', name.trim()]];
  const a = String(amount ?? '').trim();
  if (a) {
    const invalid = 'Enter a positive amount with valid digit grouping and up to 2 decimals.';
    if (!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.\d{1,2})?$/.test(a)) fail(invalid);
    const [whole, fraction = ''] = a.replaceAll(',', '').split('.');
    const rupees = whole.replace(/^0+(?=\d)/, '');
    const paise = fraction.padEnd(2, '0');
    if (rupees === '0' && paise === '00') fail(invalid);
    params.push(['am', `${rupees}.${paise}`]);
  }
  params.push(['cu', 'INR']);
  if (note.trim()) params.push(['tn', note.trim()]);
  const enc = (s) => encodeURIComponent(s).replace(/%40/g, '@');
  return `upi://pay?${params.filter(([k, val]) => k === 'pa' || k === 'cu' || val).map(([k, val]) => `${k}=${enc(val)}`).join('&')}`;
}
