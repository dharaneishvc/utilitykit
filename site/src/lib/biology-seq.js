// Nucleic-acid and protein sequence helpers. Pure functions; invalid input → fail().
import { fail } from '../core/kit.js';

const BASES = 'TCAG';
const CODE = 'FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG';

/** Standard genetic code, DNA codons (T not U) → one-letter amino acid ('*' = stop). */
export const CODON_TABLE = Object.fromEntries(
  [...CODE].map((aa, i) => [BASES[i >> 4] + BASES[(i >> 2) & 3] + BASES[i & 3], aa]),
);

/** One-letter → [three-letter, name, residue mass (average, Da)]. */
export const AMINO_ACIDS = {
  A: ['Ala', 'Alanine', 71.0788], R: ['Arg', 'Arginine', 156.1875], N: ['Asn', 'Asparagine', 114.1038],
  D: ['Asp', 'Aspartic acid', 115.0886], C: ['Cys', 'Cysteine', 103.1388], E: ['Glu', 'Glutamic acid', 129.1155],
  Q: ['Gln', 'Glutamine', 128.1307], G: ['Gly', 'Glycine', 57.0519], H: ['His', 'Histidine', 137.1411],
  I: ['Ile', 'Isoleucine', 113.1594], L: ['Leu', 'Leucine', 113.1594], K: ['Lys', 'Lysine', 128.1741],
  M: ['Met', 'Methionine', 131.1926], F: ['Phe', 'Phenylalanine', 147.1766], P: ['Pro', 'Proline', 97.1167],
  S: ['Ser', 'Serine', 87.0782], T: ['Thr', 'Threonine', 101.1051], W: ['Trp', 'Tryptophan', 186.2132],
  Y: ['Tyr', 'Tyrosine', 163.176], V: ['Val', 'Valine', 99.1326], '*': ['Stop', 'Stop codon', 0],
};
export const WATER = 18.01528;

const ALLOWED = { dna: 'ACGTN', rna: 'ACGUN', na: 'ACGTUN', protein: 'ACDEFGHIKLMNPQRSTVWY*' };
const KIND = { dna: 'DNA (A, C, G, T, N)', rna: 'RNA (A, C, G, U, N)', na: 'DNA/RNA (A, C, G, T/U, N)', protein: 'protein (20 one-letter amino acid codes)' };

/** Strip FASTA headers, whitespace, digits and line punctuation; uppercase; validate the alphabet. */
export function cleanSeq(text, kind = 'dna') {
  const s = String(text ?? '')
    .split(/\r?\n/).filter((l) => !l.trim().startsWith('>')).join('')
    .replace(/[\s\d\-_.,;:/|]+/g, '')
    .toUpperCase();
  if (!s) fail('Enter a sequence');
  const ok = ALLOWED[kind];
  for (let i = 0; i < s.length; i++) {
    if (!ok.includes(s[i])) fail(`Invalid character "${[...s.slice(i)][0]}" at position ${i + 1} — expected ${KIND[kind]}`);
  }
  if (kind === 'na' && s.includes('T') && s.includes('U')) fail('Sequence contains both T and U — use DNA (T) or RNA (U), not both');
  return s;
}

export const isRna = (s) => s.includes('U');

const COMP = { A: 'T', T: 'A', U: 'A', G: 'C', C: 'G', N: 'N' };
/** Base-by-base complement (same direction). RNA input gives an RNA complement. */
export function complement(s) {
  const rna = isRna(s);
  return [...s].map((b) => (rna && b === 'A' ? 'U' : COMP[b])).join('');
}
export const reverse = (s) => [...s].reverse().join('');
export const reverseComplement = (s) => reverse(complement(s));
export const toRna = (s) => s.replace(/T/g, 'U');
export const toDna = (s) => s.replace(/U/g, 'T');

/** Count of each base. */
export function baseCounts(s) {
  const c = { A: 0, C: 0, G: 0, T: 0, U: 0, N: 0 };
  for (const b of s) c[b] = (c[b] || 0) + 1;
  return c;
}

export function gcContent(s) {
  const c = baseCounts(s);
  const known = c.A + c.C + c.G + c.T + c.U;
  return { counts: c, gc: c.G + c.C, at: c.A + c.T + c.U, known, pct: known ? ((c.G + c.C) / known) * 100 : 0 };
}

/**
 * Translate a DNA/RNA sequence from 0-based offset `frame`.
 * Returns { protein, codons: [[codon, aa]] }. Codons with N translate to 'X'.
 * If untilStop, translation ends after the first stop codon.
 */
export function translate(seq, frame = 0, { untilStop = false, fromAtg = false } = {}) {
  const s = toDna(seq);
  let start = frame;
  if (fromAtg) {
    start = -1;
    for (let i = frame; i + 3 <= s.length; i += 3) if (s.slice(i, i + 3) === 'ATG') { start = i; break; }
    if (start < 0) return { protein: '', codons: [], start: -1 };
  }
  const codons = [];
  let protein = '';
  for (let i = start; i + 3 <= s.length; i += 3) {
    const cod = s.slice(i, i + 3);
    const aa = CODON_TABLE[cod] || 'X';
    codons.push([cod, aa]);
    protein += aa;
    if (untilStop && aa === '*') break;
  }
  return { protein, codons, start };
}

/** Molecular weight (g/mol) of a sequence. type: 'ssdna' | 'dsdna' | 'rna' | 'protein'. */
export function seqMw(s, type) {
  if (type === 'protein') {
    let m = WATER;
    for (const a of s) if (a !== '*') m += AMINO_ACIDS[a][2];
    return m;
  }
  const c = baseCounts(s);
  const n = c.N;
  if (type === 'rna') return c.A * 329.21 + c.U * 306.17 + c.C * 305.18 + c.G * 345.21 + n * 321.47 + 159.0;
  const ss = (x) => x.A * 313.21 + x.T * 304.2 + x.C * 289.18 + x.G * 329.21 + x.N * 308.95 - 61.96;
  if (type === 'ssdna') return ss(c);
  return ss(c) + ss(baseCounts(complement(s)));
}

/** Primer melting temperatures. na in mol/L. */
export function primerTm(s, na = 0.05) {
  const c = baseCounts(toDna(s));
  const len = s.length;
  const gc = c.G + c.C;
  const at = c.A + c.T;
  return {
    len, gc, gcPct: (gc / len) * 100,
    wallace: 2 * at + 4 * gc,
    basic: 64.9 + (41 * (gc - 16.4)) / len,
    salt: 81.5 + 16.6 * Math.log10(na) + 0.41 * ((gc / len) * 100) - 675 / len,
  };
}

/** Molar extinction coefficient at 280 nm (Pace et al.): W 5500, Y 1490, cystine 125. */
export const proteinEpsilon = (w, y, cystines) => 5500 * w + 1490 * y + 125 * cystines;
