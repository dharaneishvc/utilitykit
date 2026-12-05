// Mendelian genetics helpers: genotype parsing, gametes, crosses and the product rule.
import { fail } from '../core/kit.js';

const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
export const gcdAll = (xs) => xs.reduce((a, b) => gcd(a, b), 0) || 1;

/** "AaBb" → [['A','a'], ['B','b']] (alleles in written order). Each gene = two copies of one letter. */
export function parseGenotype(text, label = 'Genotype', { wildcard = false } = {}) {
  const s = String(text ?? '').replace(/[\s,;]+/g, '');
  if (!s) fail(`${label}: enter a genotype such as AaBb`);
  if (s.length % 2) fail(`${label}: each gene needs two alleles, e.g. Aa or BB`);
  const genes = [];
  for (let i = 0; i < s.length; i += 2) {
    const [a, b] = [s[i], s[i + 1]];
    if (!/^[A-Za-z]$/.test(a)) fail(`${label}: "${a}" is not an allele letter`);
    if (wildcard && b === '_') { genes.push([a, '_']); continue; }
    if (!/^[A-Za-z]$/.test(b)) fail(`${label}: "${b}" is not an allele letter`);
    if (a.toUpperCase() !== b.toUpperCase()) fail(`${label}: "${a}${b}" mixes two genes — write alleles of one gene together, e.g. AaBb`);
    genes.push([a, b]);
  }
  const letters = genes.map((g) => g[0].toUpperCase());
  if (new Set(letters).size !== letters.length) fail(`${label}: gene ${letters.find((l, i) => letters.indexOf(l) !== i)} is listed twice`);
  return genes;
}

/** Order alleles dominant-first: "aA" → "Aa". */
export const normPair = (x, y) => (x <= y ? x + y : y + x);

/** Check two parents share the same genes in the same order. */
export function matchParents(p1, p2) {
  if (p1.length !== p2.length) fail('Both parents must have the same number of genes');
  p1.forEach((g, i) => {
    if (g[0].toUpperCase() !== p2[i][0].toUpperCase()) fail(`Gene order differs: ${g[0].toUpperCase()} vs ${p2[i][0].toUpperCase()} — list genes in the same order for both parents`);
  });
}

/** Gametes of a parent with their counts (out of 2^genes). Returns [[gamete, count]] in first-seen order. */
export function gametes(genes) {
  let list = [''];
  for (const [a, b] of genes) list = list.flatMap((g) => [g + a, g + b]);
  const m = new Map();
  for (const g of list) m.set(g, (m.get(g) || 0) + 1);
  return [...m];
}

/** Phenotype label of a genotype string ("AaBB") under complete or incomplete dominance. */
export function phenotype(geno, incomplete = false) {
  let out = '';
  for (let i = 0; i < geno.length; i += 2) {
    const [a, b] = [geno[i], geno[i + 1]];
    if (incomplete) out += a + b;
    else out += a === a.toUpperCase() || b === b.toUpperCase() ? `${a.toUpperCase()}_` : a + b;
  }
  return out;
}

/**
 * Full cross. Returns { g1, g2, grid, genotypes: [[geno, count]], phenotypes: [[pheno, count]], total }.
 * Counts are integers out of total = 2^n × 2^n.
 */
export function cross(p1, p2, { incomplete = false } = {}) {
  matchParents(p1, p2);
  const g1 = gametes(p1);
  const g2 = gametes(p2);
  const geno = new Map();
  const grid = g1.map(([a, ca]) => g2.map(([b, cb]) => {
    let z = '';
    for (let i = 0; i < a.length; i++) z += normPair(a[i], b[i]);
    geno.set(z, (geno.get(z) || 0) + ca * cb);
    return z;
  }));
  const pheno = new Map();
  for (const [z, c] of geno) {
    const p = phenotype(z, incomplete);
    pheno.set(p, (pheno.get(p) || 0) + c);
  }
  const sortDesc = (m) => [...m].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1));
  const total = 4 ** p1.length;
  return { g1, g2, grid, genotypes: sortDesc(geno), phenotypes: sortDesc(pheno), total };
}

/**
 * Probability (as numerator over 4^genes) that a child of p1 × p2 has `target`,
 * where target per gene is "Aa", "aa", "AA" or "A_" (carries allele A; 'a_' = carries a).
 */
export function productRule(p1, p2, target) {
  matchParents(p1, p2);
  if (target.length !== p1.length) fail('Target must list every gene of the parents');
  const per = target.map(([x, y], i) => {
    const L = p1[i][0].toUpperCase();
    if (x.toUpperCase() !== L) fail(`Target gene ${i + 1} should use letter ${L}`);
    let n = 0;
    for (const a of p1[i]) for (const b of p2[i]) {
      const z = normPair(a, b);
      if (y === '_' ? z.includes(x) : z === normPair(x, y)) n++;
    }
    return { gene: target[i].join(''), n };
  });
  return { per, num: per.reduce((a, g) => a * g.n, 1), den: 4 ** p1.length };
}
