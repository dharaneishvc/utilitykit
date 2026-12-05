// Amino acid properties and the standard genetic code as table rows. Pure data, no DOM.
import { AMINO_ACIDS, CODON_TABLE } from './biology-seq.js';

// Lehninger, Principles of Biochemistry, Table 3-1: one-letter code | side-chain class | pK1 (α-COOH) | pK2 (α-NH₃⁺) | pKR (side chain) | pI | Kyte–Doolittle hydropathy
const PROPS = `
A|Nonpolar, aliphatic|2.34|9.69||6.01|1.8
R|Positively charged|2.17|9.04|12.48|10.76|-4.5
N|Polar, uncharged|2.02|8.80||5.41|-3.5
D|Negatively charged|1.88|9.60|3.65|2.77|-3.5
C|Polar, uncharged|1.96|10.28|8.18|5.07|2.5
Q|Polar, uncharged|2.17|9.13||5.65|-3.5
E|Negatively charged|2.19|9.67|4.25|3.22|-3.5
G|Nonpolar, aliphatic|2.34|9.60||5.97|-0.4
H|Positively charged|1.82|9.17|6.00|7.59|-3.2
I|Nonpolar, aliphatic|2.36|9.68||6.02|4.5
L|Nonpolar, aliphatic|2.36|9.60||5.98|3.8
K|Positively charged|2.18|8.95|10.53|9.74|-3.9
M|Nonpolar, aliphatic|2.28|9.21||5.74|1.9
F|Aromatic|1.83|9.13||5.48|2.8
P|Nonpolar, aliphatic|1.99|10.96||6.48|-1.6
S|Polar, uncharged|2.21|9.15||5.68|-0.8
T|Polar, uncharged|2.11|9.62||5.87|-0.7
W|Aromatic|2.38|9.39||5.89|-0.9
Y|Aromatic|2.20|9.11|10.07|5.66|-1.3
V|Nonpolar, aliphatic|2.32|9.62||5.97|4.2
`.trim().split('\n').map((line) => line.split('|'));

const pk = (x) => (x ? Number(x).toFixed(2) : '—');

/** Rows for the 20 amino acids (alphabetical by three-letter code) and the stop codons, with mRNA codons in table order. */
export function aminoRows() {
  const codons = {};
  for (const [codon, aa] of Object.entries(CODON_TABLE)) codons[aa] = [...(codons[aa] ?? []), codon.replace(/T/g, 'U')];
  const list = (aa) => `${codons[aa].join(' ')} (${codons[aa].length})`;
  const rows = PROPS.map(([aa, cls, pk1, pk2, pkr, pi, kd]) => {
    const [three, name, mass] = AMINO_ACIDS[aa];
    return [name, three, aa, cls, mass, `${pk(pk1)} / ${pk(pk2)} / ${pk(pkr)}`, Number(pi), Number(kd), list(aa)];
  });
  return [...rows, ['Stop codons', 'Ter', '*', '—', '—', '—', '—', '—', list('*')]];
}
