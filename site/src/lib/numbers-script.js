// Indic script transliteration (aligned Unicode blocks) and ITRANS ↔ Devanagari. Pure.

export const SCRIPTS = [
  ['devanagari', 'Devanagari (Hindi, Marathi, Sanskrit)', 0x0900], ['bengali', 'Bengali / Assamese', 0x0980],
  ['gurmukhi', 'Gurmukhi (Punjabi)', 0x0a00], ['gujarati', 'Gujarati', 0x0a80], ['odia', 'Odia', 0x0b00],
  ['tamil', 'Tamil', 0x0b80], ['telugu', 'Telugu', 0x0c00], ['kannada', 'Kannada', 0x0c80], ['malayalam', 'Malayalam', 0x0d00],
];
const BASE = Object.fromEntries(SCRIPTS.map(([id, , b]) => [id, b]));
const UNASSIGNED = /\p{Cn}/u;
const assigned = (cp) => !UNASSIGNED.test(String.fromCodePoint(cp));

const VIRAMA = 0x4d;
// Offsets to try (in order) when the target script lacks a character.
const FALLBACK = {
  0x01: [[0x02]], 0x0b: [[0x30, 0x41]], 0x60: [[0x30, 0x42]], 0x0c: [[0x32, 0x41]],
  0x43: [[VIRAMA, 0x30, 0x41]], 0x44: [[VIRAMA, 0x30, 0x42]],
  0x0e: [[0x0f]], 0x0f: [[0x0e]], 0x12: [[0x13]], 0x13: [[0x12]], 0x46: [[0x47]], 0x47: [[0x46]], 0x4a: [[0x4b]], 0x4b: [[0x4a]],
  0x29: [[0x28]], 0x31: [[0x30]], 0x34: [[0x33], [0x32]], 0x33: [[0x32]], 0x36: [[0x37], [0x38]], 0x37: [[0x36], [0x38]],
  0x35: [[0x2c]], 0x50: [[0x13, 0x2e, VIRAMA], [0x13, 0x02]],
};
// Malayalam chillu letters → consonant + virama; Assamese ra/wa.
const SPECIAL = { 0x0d7a: [0x23, VIRAMA], 0x0d7b: [0x28, VIRAMA], 0x0d7c: [0x30, VIRAMA], 0x0d7d: [0x32, VIRAMA], 0x0d7e: [0x33, VIRAMA], 0x09f0: [0x30], 0x09f1: [0x35] };

// Consonant classes (vargas): ka 0x15–0x19, ca 0x1a–0x1e, ṭa 0x1f–0x23, ta 0x24–0x28, pa 0x2a–0x2e.
function vargaStart(off) {
  if (off >= 0x15 && off <= 0x28) return 0x15 + 5 * Math.floor((off - 0x15) / 5);
  if (off >= 0x2a && off <= 0x2e) return 0x2a;
  return -1;
}

function mapOffsets(offs, base) {
  const cps = offs.map((o) => base + o);
  return cps.every(assigned) ? String.fromCodePoint(...cps) : null;
}

/** Map one Indic offset to the target block, with fallbacks for missing letters. */
function mapOffset(off, base, original) {
  const direct = mapOffsets([off], base);
  if (direct) return direct;
  const decomposed = original.normalize('NFD');
  if (decomposed.length > 1) return [...decomposed].map((c) => convertChar(c, base)).join('');
  const v = vargaStart(off);
  if (v >= 0) {
    for (const p of [(off - v) & ~1, 0]) {
      const r = mapOffsets([v + p], base);
      if (r) return r;
    }
  }
  for (const seq of FALLBACK[off] || []) {
    const r = mapOffsets(seq, base);
    if (r) return r;
  }
  // Marks (nukta, avagraha, length marks) that the target lacks are dropped; letters are kept.
  return /\p{M}/u.test(original) || off === 0x3d ? '' : original;
}

function convertChar(ch, base) {
  const cp = ch.codePointAt(0);
  if (cp < 0x0900 || cp > 0x0d7f) return ch;
  if (SPECIAL[cp]) return mapOffsets(SPECIAL[cp], base) || ch;
  const off = (cp - 0x0900) & 0x7f;
  if (off === 0x64 || off === 0x65) return String.fromCharCode(0x0900 + off); // danda is shared by all scripts
  if (off >= 0x70) return ch;
  return mapOffset(off, base, ch);
}

/** Transliterate any mix of Indic scripts into `target` (a SCRIPTS id). */
export function transliterate(text, target) {
  const base = BASE[target];
  const chars = [...String(text)];
  let out = '';
  for (let i = 0; i < chars.length; i++) {
    const cp = chars[i].codePointAt(0);
    // Tamil writes anusvara as the nasal of the next consonant's class + virama (हिंदी → ஹிந்தி).
    if (target === 'tamil' && cp >= 0x0900 && cp <= 0x0d7f && cp !== 0x0b82 && ((cp - 0x0900) & 0x7f) === 0x02) {
      const next = chars[i + 1]?.codePointAt(0) ?? 0;
      const v = next >= 0x0900 && next <= 0x0d7f ? vargaStart((next - 0x0900) & 0x7f) : -1;
      const nasal = v >= 0 && assigned(base + v + 4) ? v + 4 : 0x2e;
      out += String.fromCodePoint(base + nasal, base + VIRAMA);
      continue;
    }
    out += convertChar(chars[i], base);
  }
  return out.normalize('NFC');
}

/** Name of the first Indic script found in the text, or ''. */
export function detectScript(text) {
  for (const ch of String(text)) {
    const cp = ch.codePointAt(0);
    if (cp >= 0x0900 && cp <= 0x0d7f) return SCRIPTS.find(([, , b]) => cp >= b && cp < b + 0x80)[0];
  }
  return '';
}

// ---- ITRANS ----------------------------------------------------------------------------------
// [ITRANS spellings (first is canonical), Devanagari]
const VOWELS = [
  [['a'], 'अ', ''], [['aa', 'A'], 'आ', 'ा'], [['i'], 'इ', 'ि'], [['ii', 'I'], 'ई', 'ी'], [['u'], 'उ', 'ु'], [['uu', 'U'], 'ऊ', 'ू'],
  [['RRi', 'R^i'], 'ऋ', 'ृ'], [['RRI', 'R^I'], 'ॠ', 'ॄ'], [['LLi', 'L^i'], 'ऌ', 'ॢ'], [['LLI', 'L^I'], 'ॡ', 'ॣ'],
  [['e'], 'ए', 'े'], [['ai'], 'ऐ', 'ै'], [['o'], 'ओ', 'ो'], [['au'], 'औ', 'ौ'],
];
const CONSONANTS = [
  [['k'], 'क'], [['kh'], 'ख'], [['g'], 'ग'], [['gh'], 'घ'], [['~N'], 'ङ'],
  [['ch', 'c'], 'च'], [['Ch', 'chh'], 'छ'], [['j'], 'ज'], [['jh'], 'झ'], [['~n'], 'ञ'],
  [['T'], 'ट'], [['Th'], 'ठ'], [['D'], 'ड'], [['Dh'], 'ढ'], [['N'], 'ण'],
  [['t'], 'त'], [['th'], 'थ'], [['d'], 'द'], [['dh'], 'ध'], [['n'], 'न'],
  [['p'], 'प'], [['ph'], 'फ'], [['b'], 'ब'], [['bh'], 'भ'], [['m'], 'म'],
  [['y'], 'य'], [['r'], 'र'], [['l'], 'ल'], [['v', 'w'], 'व'],
  [['sh'], 'श'], [['Sh', 'shh'], 'ष'], [['s'], 'स'], [['h'], 'ह'], [['L', 'ld'], 'ळ'],
  [['kSh', 'x', 'ksh'], 'क्ष'], [['j~n', 'GY', 'dny'], 'ज्ञ'],
  [['q'], 'क़'], [['K'], 'ख़'], [['G'], 'ग़'], [['z'], 'ज़'], [['f'], 'फ़'], [['.D'], 'ड़'], [['.Dh'], 'ढ़'], [['Y'], 'य़'],
];
const OTHERS = [
  [['M', '.n', '.m'], 'ं'], [['.N'], 'ँ'], [['H'], 'ः'], [['.a'], 'ऽ'], [['OM', 'AUM'], 'ॐ'], [['.h'], '्'],
  [['||'], '॥'], [['|', '.'], '।'], ...[...'0123456789'].map((d, i) => [[d], String.fromCharCode(0x0966 + i)]),
];

const TOKENS = [
  ...VOWELS.flatMap(([ks, ind, sign]) => ks.map((k) => [k, 'v', ind, sign])),
  ...CONSONANTS.flatMap(([ks, dev]) => ks.map((k) => [k, 'c', dev.normalize('NFD')])),
  ...OTHERS.flatMap(([ks, dev]) => ks.map((k) => [k, 'o', dev])),
].sort((a, b) => b[0].length - a[0].length);

/** Cheat-sheet rows: [Devanagari, ITRANS spellings]. */
export const ITRANS_CHART = [...VOWELS, ...CONSONANTS, ...OTHERS].map(([ks, dev]) => [dev, ks.join(' / ')]);

function longest(s, i) {
  for (const t of TOKENS) if (s.startsWith(t[0], i)) return t;
  return null;
}

/** ITRANS (Latin) → Devanagari. "_" breaks a would-be digraph ("k_h" = क्ह). */
export function itransToDevanagari(text) {
  const s = String(text);
  let out = '';
  let pending = false;
  for (let i = 0; i < s.length;) {
    if (s[i] === '_') { i++; continue; }
    const t = longest(s, i);
    if (!t) {
      if (pending) out += '्';
      pending = false;
      out += s[i++];
      continue;
    }
    i += t[0].length;
    if (t[1] === 'c') {
      if (pending) out += '्';
      out += t[2];
      pending = true;
    } else if (t[1] === 'v') {
      out += pending ? t[3] : t[2];
      pending = false;
    } else {
      if (pending && t[2] !== '्') out += '्';
      out += t[2];
      pending = false;
    }
  }
  if (pending) out += '्';
  return out.normalize('NFC');
}

const REV_CONS = new Map(CONSONANTS.map(([ks, dev]) => [dev.normalize('NFD'), ks[0]]));
const REV_SIGN = new Map(VOWELS.filter((v) => v[2]).map(([ks, , sign]) => [sign, ks[0]]));
const REV_IND = new Map(VOWELS.map(([ks, ind]) => [ind, ks[0]]));
const REV_OTHER = new Map(OTHERS.map(([ks, dev]) => [dev, ks[0]]));

/** Devanagari → ITRANS. Inserts "_" where two tokens would otherwise merge (क्ह → k_h). */
export function devanagariToItrans(text) {
  const s = String(text).normalize('NFD');
  const out = [];
  let prev = ''; // last token that came from Devanagari ('' after other characters)
  const push = (tok, dev = true) => {
    if (dev && prev && (longest(prev + tok, 0)?.[0].length ?? 0) > prev.length) out.push('_');
    out.push(tok);
    prev = dev ? tok : '';
  };
  for (let i = 0; i < s.length;) {
    let cons = null;
    for (const len of [3, 2, 1]) {
      const seg = s.slice(i, i + len);
      if (REV_CONS.has(seg)) { cons = seg; break; }
    }
    if (cons) {
      i += cons.length;
      if (s[i] === '\u093c') i++; // stray nukta
      push(REV_CONS.get(cons));
      const nx = s[i];
      if (nx === '्') i++;
      else if (REV_SIGN.has(nx)) { push(REV_SIGN.get(nx)); i++; } else push('a');
      continue;
    }
    const ch = s[i++];
    if (ch === '\u093c') continue;
    if (ch === '॥') { push('||'); continue; }
    const t = REV_IND.get(ch) ?? REV_OTHER.get(ch);
    push(t ?? ch, t !== undefined);
  }
  return out.join('');
}
