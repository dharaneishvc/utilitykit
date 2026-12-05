// Biology reference tables: amino acids and the genetic code, hormones and glands.

import { aminoRows } from '../lib/reference-biochem.js';
import { HORMONES } from '../lib/reference-tables-endocrine.js';

const table = (id, name, group, desc, keywords, head, rows, extra) => ({ id, name, type: 'table', group, desc, keywords, head, rows, ...extra });


export default [
  table('amino-acid-genetic-code-table', 'Amino acids and genetic code table', 'Molecular biology',
    'The 20 amino acids with codes, class, residue mass, pKa, pI, hydropathy and mRNA codons.',
    ['amino acid chart', 'genetic code', 'codon table', '20 amino acids', 'one letter code', 'three letter code', 'hydropathy index', 'isoelectric point', 'mrna codons', 'neet biology', 'amino acid pka'],
    ['Amino acid', '3-letter', '1-letter', 'Side-chain class', 'Residue mass (Da)', 'pKa (α-COOH / α-NH₃⁺ / side chain)', 'pI', 'Hydropathy (Kyte–Doolittle)', 'mRNA codons (number)'], aminoRows,
    { fmt: ['num', 'num', 'num', 'num', 2, 'num', 2, 1, 'num'],
      note: 'Residue mass is the average mass of the amino acid minus water. pKa and pI follow Lehninger, Principles of Biochemistry (Table 3-1); other sources differ by up to about 0.3. Hydropathy is the Kyte–Doolittle scale (1982). Codons are the standard genetic code (NCBI table 1) written as mRNA; AUG codes for Met and is the usual start codon.' }),

  table('hormones-and-glands-table', 'Hormones and endocrine glands', 'Human physiology',
    'Endocrine glands and hormones with target organ, main action and the disorder from too little or too much.',
    ['hormones and glands', 'endocrine glands table', 'hormone functions', 'hormone deficiency diseases', 'thyroxine insulin adrenaline', 'pituitary hormones', 'diabetes insipidus cushing addison', 'class 10 control and coordination', 'neet endocrine', 'hormone chart', 'dwarfism gigantism acromegaly', 'antahsravi granthi'],
    ['Gland', 'Hormone', 'Chemical class', 'Target', 'Main action', 'Hyposecretion disorder', 'Hypersecretion disorder'], HORMONES,
    { note: 'Educational reference, not medical advice. Hyposecretion is too little of a hormone and hypersecretion too much; — means no standard named disorder at textbook level. ADH and oxytocin are made in the hypothalamus and released from the posterior pituitary.' }),
];
