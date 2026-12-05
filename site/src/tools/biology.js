import { fail } from '../core/kit.js';
import { parseGenotype, cross, productRule } from '../lib/biology-genetics.js';
import {
  cleanSeq, gcContent, complement, reverseComplement, translate, primerTm,
  seqMw, proteinEpsilon, AMINO_ACIDS,
} from '../lib/biology-seq.js';
import { exponentialPopulation, logisticPopulation, parseSpeciesCounts, diversityIndices } from '../lib/biology-ecology.js';

const num = (id, label, unit, value, extra = {}) => ({ id, label, type: 'number', unit, value, ...extra });
const pos = (id, label, unit, value, extra = {}) => num(id, label, unit, value, { gt: 0, ...extra });
const integer = (id, label, value, extra = {}) => ({ id, label, type: 'int', value, ...extra });
const select = (id, label, options, value = options[0][0]) => ({ id, label, type: 'select', value, options });
const text = (id, label, value, maxLength = 100) => ({ id, label, type: 'text', value, required: true, maxLength });

export default [
  {
    id: 'mendelian-cross', name: 'Mendelian cross calculator', type: 'calc', group: 'Genetics',
    desc: 'Build a Punnett square and find genotype and phenotype ratios for one to four independently assorting genes.',
    keywords: ['punnett square', 'monohybrid', 'dihybrid', 'mendelian genetics', 'genotype ratio', 'phenotype ratio', 'incomplete dominance', 'biology class 10', 'neet'],
    inputs: [
      text('p1', 'Parent 1 genotype', 'AaBb', 8),
      text('p2', 'Parent 2 genotype', 'AaBb', 8),
      { id: 'incomplete', label: 'Use incomplete dominance labels', type: 'checkbox', value: false },
    ],
    compute({ p1, p2, incomplete }) {
      const a = parseGenotype(p1, 'Parent 1 genotype');
      const b = parseGenotype(p2, 'Parent 2 genotype');
      if (a.length > 4) fail('Enter at most four genes so the Punnett square stays readable');
      const result = cross(a, b, { incomplete });
      const gametes1 = result.g1.flatMap(([gamete, count]) => Array(count).fill(gamete));
      const gametes2 = result.g2.flatMap(([gamete, count]) => Array(count).fill(gamete));
      const index1 = new Map(result.g1.map(([gamete], i) => [gamete, i]));
      const index2 = new Map(result.g2.map(([gamete], i) => [gamete, i]));
      return {
        rows: [
          { label: 'Offspring combinations', value: result.total },
          { label: 'Distinct genotypes', value: result.genotypes.length },
          { label: 'Distinct phenotypes', value: result.phenotypes.length },
        ],
        table: {
          head: ['Gamete', ...gametes2],
          rows: gametes1.map((gamete) => [
            gamete,
            ...gametes2.map((other) => result.grid[index1.get(gamete)][index2.get(other)]),
          ]),
          caption: 'Punnett square',
        },
        note: `${incomplete ? 'Genotype/phenotype labels' : 'Genotype ratios'}: ${result.genotypes.map(([genotype, count]) => `${genotype} ${count}/${result.total}`).join(', ')}. Phenotype ratios: ${result.phenotypes.map(([phenotype, count]) => `${phenotype} ${count}/${result.total}`).join(', ')}.`,
      };
    },
    formula: 'Each parent forms gametes carrying one allele per gene; combine every gamete pair in the Punnett square. Independent assortment is assumed.',
    note: 'Assumes complete dominance unless the checkbox is selected, and independent assortment with no linkage.',
  },
  {
    id: 'inheritance-probability', name: 'Inheritance probability calculator', type: 'calc', group: 'Genetics',
    desc: 'Calculate the probability of an exact offspring genotype or of carrying a specified allele across up to four genes.',
    keywords: ['genetic probability', 'offspring genotype', 'carrier probability', 'product rule', 'independent assortment', 'dihybrid cross'],
    inputs: [
      text('p1', 'Parent 1 genotype', 'AaBb', 8),
      text('p2', 'Parent 2 genotype', 'AaBb', 8),
      text('target', 'Target genotype (use A_ for carries A)', 'AaB_', 8),
    ],
    compute({ p1, p2, target }) {
      const a = parseGenotype(p1, 'Parent 1 genotype');
      const b = parseGenotype(p2, 'Parent 2 genotype');
      const wanted = parseGenotype(target, 'Target genotype', { wildcard: true });
      if (a.length > 4) fail('Enter at most four genes');
      const result = productRule(a, b, wanted);
      return [
        { label: 'Probability', value: (result.num / result.den) * 100, fmt: 'pct' },
        { label: 'Fraction of offspring', value: `${result.num}/${result.den}` },
        ...result.per.map((gene) => ({ label: `Probability for ${gene.gene}`, value: `${gene.n}/4` })),
      ];
    },
    formula: 'For independently assorting genes, multiply the probability for each gene: P(all targets) = Π P(target at gene i).',
    note: 'Use paired alleles such as Aa; use A_ to mean at least one A allele (dominant-carrier phenotype).',
  },
  {
    id: 'hardy-weinberg', name: 'Hardy–Weinberg equilibrium calculator', type: 'calc', group: 'Genetics',
    desc: 'Convert an allele frequency into expected genotype frequencies for a single locus under Hardy–Weinberg equilibrium.',
    keywords: ['hardy weinberg', 'allele frequency', 'genotype frequency', 'population genetics', 'p squared 2pq q squared', 'neet'],
    inputs: [num('p', 'Frequency of allele A (p)', '', 0.6, { min: 0, max: 1 })],
    compute({ p }) {
      const q = 1 - p;
      return [
        { label: 'Allele A frequency p', value: p * 100, fmt: 'pct' },
        { label: 'Allele a frequency q', value: q * 100, fmt: 'pct' },
        { label: 'AA frequency (p²)', value: p * p * 100, fmt: 'pct' },
        { label: 'Aa frequency (2pq)', value: 2 * p * q * 100, fmt: 'pct' },
        { label: 'aa frequency (q²)', value: q * q * 100, fmt: 'pct' },
      ];
    },
    formula: 'p + q = 1; under Hardy–Weinberg equilibrium, p² + 2pq + q² = 1.',
    note: 'The model assumes random mating, a large population, and no selection, mutation, migration, or genetic drift.',
  },
  {
    id: 'dna-sequence-analysis', name: 'DNA sequence analyzer', type: 'calc', group: 'Molecular biology',
    desc: 'Count nucleotides, calculate GC content, and generate the complementary and reverse-complement DNA strands.',
    keywords: ['dna sequence', 'gc content', 'base composition', 'complementary strand', 'reverse complement', 'molecular biology', 'fasta'],
    inputs: [{ id: 'sequence', label: 'DNA sequence', type: 'textarea', value: 'ATGCN', required: true, maxLength: 3000, placeholder: 'Paste a DNA sequence or FASTA record' }],
    compute({ sequence }) {
      const dna = cleanSeq(sequence, 'dna');
      const { counts, gc, at, known, pct } = gcContent(dna);
      return [
        { label: 'Length', value: dna.length, unit: 'bases', fmt: 'int' },
        { label: 'GC content', value: pct, fmt: 'pct' },
        { label: 'GC bases', value: gc, fmt: 'int' },
        { label: 'AT bases', value: at, fmt: 'int' },
        { label: 'Ambiguous N bases', value: counts.N, fmt: 'int' },
        { label: 'Complement (same direction)', value: complement(dna) },
        { label: 'Reverse complement', value: reverseComplement(dna) },
        { label: 'Bases included in GC denominator', value: known, fmt: 'int' },
      ];
    },
    formula: 'GC% = 100 × (G + C) / (A + C + G + T). Ambiguous N bases are excluded from the denominator.',
    note: 'Whitespace, digits, common sequence punctuation and FASTA headers are ignored.',
  },
  {
    id: 'codon-translator', name: 'DNA/RNA codon translator', type: 'calc', group: 'Molecular biology',
    desc: 'Translate a DNA or RNA coding strand into amino acids using the standard genetic code and a selected reading frame.',
    keywords: ['translate dna', 'rna translation', 'codon table', 'genetic code', 'amino acid sequence', 'open reading frame', 'protein'],
    inputs: [
      { id: 'sequence', label: 'DNA or RNA sequence', type: 'textarea', value: 'ATGGCTTAA', required: true, maxLength: 3000 },
      select('frame', 'Reading frame', [['0', 'Frame 1'], ['1', 'Frame 2'], ['2', 'Frame 3']]),
      { id: 'fromAtg', label: 'Start at first ATG in this frame', type: 'checkbox', value: false },
      { id: 'untilStop', label: 'Stop after first stop codon', type: 'checkbox', value: true },
    ],
    compute({ sequence, frame, fromAtg, untilStop }) {
      const dna = cleanSeq(sequence, 'na');
      const result = translate(dna, Number(frame), { untilStop, fromAtg });
      return {
        rows: [
          { label: 'Protein sequence', value: result.protein || 'No complete codon translated' },
          { label: 'Amino acids translated', value: result.codons.length, fmt: 'int' },
          { label: 'Translation start (1-based base)', value: result.start < 0 ? 'No ATG found in this frame' : result.start + 1 },
        ],
        table: {
          head: ['Codon (DNA)', 'Amino acid'],
          rows: result.codons.map(([codon, aa]) => [codon, aa === '*' ? 'Stop' : aa]),
          caption: 'Standard genetic code',
        },
        note: 'Incomplete bases at the end of the sequence are ignored. N-containing codons translate as X.',
      };
    },
    formula: 'Read non-overlapping triplets in the selected frame; each codon maps to one amino acid or a stop signal in the standard genetic code.',
    note: 'Translation is in the entered strand direction; select “Start at first ATG” when translating a coding region.',
  },
  {
    id: 'primer-melting-temperature', name: 'Primer melting temperature calculator', type: 'calc', group: 'Molecular biology',
    desc: 'Estimate primer melting temperature with the Wallace rule and two common salt-adjusted approximations.',
    keywords: ['primer tm', 'melting temperature', 'wallace rule', 'gc percentage', 'oligonucleotide', 'pcr primer'],
    inputs: [
      { id: 'sequence', label: 'Primer sequence (DNA)', type: 'text', value: 'ATGCATGCATGCATGCATGC', required: true, maxLength: 100 },
      pos('na', 'Monovalent salt concentration', 'mol/L', 0.05, { max: 1 }),
    ],
    compute({ sequence, na }) {
      const primer = cleanSeq(sequence, 'dna');
      if (primer.includes('N')) fail('Replace ambiguous N bases with A, C, G or T for a primer estimate');
      const tm = primerTm(primer, na);
      return [
        { label: 'Wallace-rule Tm', value: tm.wallace, unit: '°C' },
        { label: 'GC content', value: tm.gcPct, fmt: 'pct' },
        { label: 'Salt-adjusted estimate', value: tm.salt, unit: '°C' },
        { label: 'Basic empirical estimate', value: tm.basic, unit: '°C' },
        { label: 'Primer length', value: tm.len, unit: 'nt', fmt: 'int' },
      ];
    },
    formula: 'Wallace rule: Tm ≈ 2(A+T) + 4(G+C) °C. Salt-adjusted estimates account approximately for monovalent cation concentration.',
    note: 'These are screening estimates; nearest-neighbour thermodynamics and reaction conditions are needed for experimental primer design.',
  },
  {
    id: 'protein-sequence-properties', name: 'Protein sequence properties', type: 'calc', group: 'Biochemistry',
    desc: 'Estimate average molecular mass and the 280 nm extinction coefficient from a one-letter amino-acid sequence.',
    keywords: ['protein molecular weight', 'protein sequence', 'extinction coefficient', 'tryptophan', 'tyrosine', 'amino acid composition', 'biochemistry'],
    inputs: [{ id: 'sequence', label: 'Protein sequence', type: 'textarea', value: 'WY', required: true, maxLength: 3000, placeholder: 'Use one-letter amino-acid codes' }],
    compute({ sequence }) {
      const protein = cleanSeq(sequence, 'protein');
      if (protein.includes('*')) fail('Remove stop symbols; enter amino-acid residues only');
      const counts = {};
      for (const residue of protein) counts[residue] = (counts[residue] || 0) + 1;
      const trp = counts.W || 0;
      const tyr = counts.Y || 0;
      const cystines = Math.floor((counts.C || 0) / 2);
      return {
        rows: [
          { label: 'Average molecular mass', value: seqMw(protein, 'protein'), unit: 'Da', fmt: 3 },
          { label: 'Extinction coefficient ε₂₈₀', value: proteinEpsilon(trp, tyr, cystines), unit: 'M⁻¹ cm⁻¹', fmt: 'int' },
          { label: 'Sequence length', value: protein.length, unit: 'residues', fmt: 'int' },
          { label: 'Tryptophan (W)', value: trp, fmt: 'int' },
          { label: 'Tyrosine (Y)', value: tyr, fmt: 'int' },
          { label: 'Cystine pairs', value: cystines, fmt: 'int' },
        ],
        table: {
          head: ['Code', 'Amino acid', 'Count'],
          rows: Object.entries(counts).filter(([aa]) => aa !== '*').map(([aa, count]) => [aa, AMINO_ACIDS[aa][1], count]),
          caption: 'Residue composition',
        },
      };
    },
    formula: 'Average chain mass = sum of residue masses + one water molecule; ε₂₈₀ ≈ 5500W + 1490Y + 125Cystine (M⁻¹ cm⁻¹).',
    note: 'Uses average residue masses and Pace et al. empirical extinction-coefficient estimates; cystines are counted as Cys pairs.',
  },
  {
    id: 'hemocytometer-cell-count', name: 'Hemocytometer cell count', type: 'calc', group: 'Laboratory methods',
    desc: 'Estimate total and viable cell concentration from live/dead counts in a standard Neubauer large square.',
    keywords: ['hemocytometer', 'cell count', 'cell concentration', 'trypan blue', 'viability', 'cells per ml', 'cell culture'],
    inputs: [
      num('live', 'Mean live cells per large square', 'cells', 80, { min: 0, max: 100000 }),
      num('dead', 'Mean dead cells per large square', 'cells', 20, { min: 0, max: 100000 }),
      pos('dilution', 'Sample dilution factor', '×', 2, { max: 1000000 }),
    ],
    compute({ live, dead, dilution }) {
      const total = live + dead;
      if (!(total > 0)) fail('Enter a non-zero live or dead cell count');
      return [
        { label: 'Viable cell concentration', value: live * dilution * 1e4, unit: 'cells/mL', fmt: 'sci' },
        { label: 'Total cell concentration', value: total * dilution * 1e4, unit: 'cells/mL', fmt: 'sci' },
        { label: 'Cell viability', value: (live / total) * 100, fmt: 'pct' },
        { label: 'Non-viable cells', value: dead * dilution * 1e4, unit: 'cells/mL', fmt: 'sci' },
      ];
    },
    formula: 'Cells/mL = mean cells per large square × dilution factor × 10⁴. A Neubauer large square has a volume of 10⁻⁴ mL at 0.1 mm chamber depth.',
    note: 'Assumes a standard Neubauer improved hemocytometer and representative replicate-square counts.',
  },
  {
    id: 'cfu-per-ml-calculator', name: 'CFU/mL plate count calculator', type: 'calc', group: 'Laboratory methods',
    desc: 'Calculate viable colony-forming units per millilitre from plate colonies, sample dilution and plated volume.',
    keywords: ['cfu ml', 'colony count', 'serial dilution plate', 'viable count', 'microbiology', 'bacterial concentration'],
    inputs: [
      integer('colonies', 'Counted colonies', 150, { min: 0, max: 1000000 }),
      pos('dilution', 'Dilution fraction plated', '', 1e-5, { max: 1 }),
      pos('volume', 'Volume plated', 'mL', 0.1, { max: 1000 }),
    ],
    compute({ colonies, dilution, volume }) {
      const cfu = colonies / (dilution * volume);
      return [
        { label: 'Viable concentration', value: cfu, unit: 'CFU/mL', fmt: 'sci' },
        { label: 'Log₁₀ concentration', value: colonies ? Math.log10(cfu) : 'Not defined for zero colonies' },
        { label: 'Colony count', value: colonies, fmt: 'int' },
      ];
    },
    formula: 'CFU/mL = colonies ÷ (dilution fraction × plated volume in mL).',
    note: 'A common countable range is roughly 30–300 colonies per plate; use replicate plates when available.',
  },
  {
    id: 'exponential-population-growth', name: 'Exponential population growth calculator', type: 'calc', group: 'Ecology',
    desc: 'Project population size or estimate the intrinsic growth rate using the continuous exponential model.',
    keywords: ['exponential population growth', 'population size', 'intrinsic growth rate', 'doubling time', 'ecology'],
    inputs: [
      pos('n0', 'Initial population N₀', 'individuals', 100, { max: 1e15 }),
      num('rate', 'Intrinsic growth rate r', 'per time unit', 0.1, { min: -10, max: 10 }),
      pos('time', 'Elapsed time t', 'time units', 10, { max: 1000 }),
    ],
    compute({ n0, rate, time }) {
      const n = exponentialPopulation(n0, rate, time);
      return [
        { label: 'Population N(t)', value: n, unit: 'individuals', fmt: 'sci' },
        { label: 'Net change', value: n - n0, unit: 'individuals', fmt: 'sci' },
        { label: 'Doubling time (if r > 0)', value: rate > 0 ? Math.LN2 / rate : 'No doubling for zero or negative growth', unit: rate > 0 ? 'time units' : undefined },
      ];
    },
    formula: 'N(t) = N₀eʳᵗ; continuous intrinsic rate r is per the same time unit used for t.',
    note: 'Assumes unlimited resources and a constant per-capita rate; real populations are usually resource-limited.',
  },
  {
    id: 'logistic-population-growth', name: 'Logistic population growth calculator', type: 'calc', group: 'Ecology',
    desc: 'Estimate population size and instantaneous growth as a population approaches its carrying capacity.',
    keywords: ['logistic growth', 'carrying capacity', 'population ecology', 'density dependent growth', 'verhulst equation'],
    inputs: [
      pos('n0', 'Initial population N₀', 'individuals', 100, { max: 1e15 }),
      pos('capacity', 'Carrying capacity K', 'individuals', 1000, { max: 1e15 }),
      num('rate', 'Intrinsic growth rate r', 'per time unit', 0.2, { min: 0, max: 10 }),
      num('time', 'Elapsed time t', 'time units', 10, { min: 0, max: 1000 }),
    ],
    compute({ n0, capacity, rate, time }) {
      const result = logisticPopulation(n0, capacity, rate, time);
      return [
        { label: 'Population N(t)', value: result.population, unit: 'individuals' },
        { label: 'Carrying capacity K', value: capacity, unit: 'individuals' },
        { label: 'Instantaneous growth dN/dt', value: result.growthRate, unit: 'individuals per time unit' },
        { label: 'Capacity reached', value: (result.population / capacity) * 100, fmt: 'pct' },
      ];
    },
    formula: 'N(t) = K / [1 + ((K − N₀)/N₀)e⁻ʳᵗ]; dN/dt = rN(1 − N/K).',
    note: 'Assumes a constant carrying capacity and intrinsic growth rate.',
  },
  {
    id: 'shannon-diversity-index', name: 'Shannon biodiversity index', type: 'calc', group: 'Ecology',
    desc: 'Calculate Shannon diversity, Simpson diversity and Pielou evenness from species abundance counts.',
    keywords: ['shannon index', 'species diversity', 'biodiversity', 'simpson index', 'pielou evenness', 'ecology practical'],
    inputs: [{ id: 'data', label: 'Species and abundance counts', type: 'textarea', value: 'Oak 10\nPine 10\nBirch 10', required: true, maxLength: 2000, placeholder: 'Species A 12\nSpecies B 8' }],
    compute({ data }) {
      const species = parseSpeciesCounts(data);
      const result = diversityIndices(species);
      return [
        { label: 'Shannon diversity H′ (natural log)', value: result.shannon },
        { label: 'Simpson diversity (1 − D)', value: result.simpson },
        { label: 'Pielou evenness J′', value: result.evenness },
        { label: 'Species richness', value: result.richness, fmt: 'int' },
        { label: 'Total abundance', value: result.total },
        { label: 'Effective species count eᴴ′', value: Math.exp(result.shannon) },
      ];
    },
    formula: 'H′ = −Σpᵢ ln(pᵢ); Simpson diversity = 1 − Σpᵢ²; Pielou evenness J′ = H′/ln(S).',
    note: 'Abundances are counts; species with zero observations are excluded from richness and evenness.',
  },
  {
    id: 'michaelis-menten-kinetics', name: 'Michaelis–Menten enzyme kinetics', type: 'calc', group: 'Biochemistry',
    desc: 'Calculate initial enzyme reaction velocity from substrate concentration, Vmax and the Michaelis constant Km.',
    keywords: ['michaelis menten', 'enzyme kinetics', 'km', 'vmax', 'reaction velocity', 'substrate concentration', 'biochemistry'],
    inputs: [
      num('s', 'Substrate concentration [S]', 'same units as Km', 2, { min: 0 }),
      pos('km', 'Michaelis constant Km', 'same units as [S]', 2),
      pos('vmax', 'Maximum reaction velocity Vmax', 'rate units', 100),
    ],
    compute({ s, km, vmax }) {
      const v = (vmax * s) / (km + s);
      return [
        { label: 'Initial reaction velocity v₀', value: v, unit: 'rate units' },
        { label: 'Fraction of Vmax', value: (v / vmax) * 100, fmt: 'pct' },
        { label: 'Substrate concentration relative to Km', value: s / km },
      ];
    },
    formula: 'v₀ = Vmax[S] / (Km + [S]); at [S] = Km, v₀ = Vmax/2.',
    note: 'Assumes initial-rate conditions and Michaelis–Menten kinetics for a single-substrate enzyme.',
  },
];
