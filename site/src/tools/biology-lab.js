import { fail, sum } from '../core/kit.js';
import { N, I, TA, S } from '../lib/inputs.js';
import { cleanSeq } from '../lib/biology-seq.js';
import {
  need, sig, RAD_PER_RPM, rcfFromRpm, rpmFromRcf, A260_FACTOR, nucleicConcentration, comment280, comment230,
  livak, pfaffl, efficiencyFromSlope, KINETIC_PLOTS, parseSubstrateVelocity, fitKinetics,
  MOLAR_MASS, pmolFromNg, ngFromPmol, copiesFromPmol, insertNg, dFromCounts, zFromD, lethalRate,
} from '../lib/biology-lab.js';
import { MAX_RESIDUES, blosum62, simpleScore, align, alignedStrings, alignmentStats, matchSymbol, matrixTable, columnTable } from '../lib/biology-align.js';
import { parseQuadratCounts, parseBasalAreas, analyseQuadrats } from '../lib/biology-quadrat.js';

const MATRIX_MAX = 24; // residues per sequence for the DP matrix table (25 × 25 cells with the borders)
const COLUMN_ROWS = 200;

const PLOT_OPTIONS = [['all', 'All three plots'], ...Object.entries(KINETIC_PLOTS).map(([id, plot]) => [id, plot.name])];

// Ct values are not needed to get an efficiency from a slope, so they may be left blank in that mode.
const ctInput = (id, label, value) => N(id, label, value, { unit: 'cycles', min: 0, max: 60, optional: true });

export default [
  {
    id: 'centrifuge-rcf-rpm', name: 'Centrifuge speed converter (rpm ↔ ×g)', type: 'calc', group: 'Laboratory methods',
    desc: 'Convert centrifuge speed between rpm and relative centrifugal force (×g) from the rotor radius.',
    keywords: ['centrifuge', 'rcf', 'rpm to g', 'g to rpm', 'xg', 'relative centrifugal force', 'rotor radius', 'microcentrifuge', 'ultracentrifuge', 'centrifugation', 'bsc biotechnology practical', 'apkendri bal'],
    inputs: [
      S('mode', 'Convert', [['rpm', 'rpm → ×g'], ['rcf', '×g → rpm']]),
      N('rpm', 'Speed', 4000, { unit: 'rpm', gt: 0, max: 200000, optional: true, help: 'Used for rpm → ×g' }),
      N('rcf', 'Relative centrifugal force', 1500, { unit: '×g', gt: 0, max: 1e6, optional: true, help: 'Used for ×g → rpm' }),
      N('r', 'Rotor radius', 8.5, { unit: 'cm', min: 0.1, max: 100, help: 'Axis to tube bottom (r max) or mid-tube (r av), from the rotor manual' }),
    ],
    compute({ mode, rpm, rcf, r }) {
      const toG = mode === 'rpm';
      const speed = toG ? need(rpm, 'the speed in rpm') : rpmFromRcf(need(rcf, 'the relative centrifugal force'), r);
      const force = toG ? rcfFromRpm(speed, r) : rcf;
      const omega = speed * RAD_PER_RPM;
      const forceRow = { label: 'Relative centrifugal force', value: sig(force), unit: '×g' };
      const speedRow = { label: 'Speed', value: sig(speed), unit: 'rpm' };
      return [
        ...(toG ? [forceRow, speedRow] : [speedRow, forceRow]),
        { label: 'Angular velocity ω', value: sig(omega), unit: 'rad/s' },
        { label: 'Tip speed ω·r', value: sig((omega * r) / 100), unit: 'm/s' },
      ];
    },
    formula: 'RCF = ω²·r / g ≈ 1.118 × 10⁻⁵ · r(cm) · rpm²\nω = 2π · rpm / 60 (rad/s), g = 9.80665 m/s²\nrpm = √(RCF / (1.118 × 10⁻⁵ · r))',
    note: 'Estimate for planning. The same rpm gives a different ×g in every rotor and at every radius (r max at the tube bottom, r av mid-tube, r min at the top), so take r from the rotor manual. Never run a rotor above its rated maximum speed: this tool does not know rotor limits.',
  },
  {
    id: 'nucleic-acid-concentration', name: 'DNA/RNA concentration from A260', type: 'calc', group: 'Molecular biology',
    desc: 'DNA or RNA concentration and yield from A260, with A260/A280 and A260/A230 purity checks.',
    keywords: ['a260', 'nanodrop', 'dna concentration', 'rna concentration', '260/280 ratio', 'a260/a280', 'spectrophotometer', 'nucleic acid quantification', 'ng/ul', 'dna purity', 'csir net life science', 'bsc biotechnology practical'],
    inputs: [
      S('kind', 'Nucleic acid', [['dsdna', 'dsDNA (50 µg/mL per A260)'], ['ssdna', 'ssDNA or oligo (33 µg/mL per A260)'], ['rna', 'RNA (40 µg/mL per A260)'], ['custom', 'Custom factor']]),
      N('factor', 'Custom factor', 50, { unit: 'µg/mL per A260', gt: 0, max: 1000, optional: true, help: 'Used only for "Custom factor"' }),
      N('a260', 'A260', 0.45, { gt: 0, max: 10, help: 'Reading at 260 nm, blank subtracted' }),
      N('a280', 'A280 (optional)', 0.25, { gt: 0, max: 10, optional: true, help: 'For the A260/A280 protein check' }),
      N('a230', 'A230 (optional)', 0.21, { gt: 0, max: 10, optional: true, help: 'For the A260/A230 salt and solvent check' }),
      N('dilution', 'Dilution factor', 10, { unit: '×', gt: 0, max: 1e6, help: 'Fold dilution before reading (5 µL + 45 µL water = 10); 1 = undiluted' }),
      N('path', 'Path length', 1, { unit: 'cm', gt: 0, max: 10 }),
      N('volume', 'Sample volume (optional)', 50, { unit: 'µL', gt: 0, max: 1e6, optional: true, help: 'Gives the total yield' }),
    ],
    compute({ kind, factor, a260, a280, a230, dilution, path, volume }) {
      const perA260 = kind === 'custom' ? need(factor, 'the custom factor') : A260_FACTOR[kind];
      const conc = nucleicConcentration(a260, perA260, dilution, path);
      return {
        rows: [
          { label: 'Concentration', value: sig(conc), unit: 'ng/µL', hint: 'The same number in µg/mL' },
          volume != null && { label: 'Total yield', value: sig((conc * volume) / 1000), unit: 'µg' },
          a280 != null && { label: 'A260/A280', value: a260 / a280, fmt: 2, hint: comment280(kind, a260 / a280) },
          a230 != null && { label: 'A260/A230', value: a260 / a230, fmt: 2, hint: comment230(a260 / a230) },
          { label: 'Factor used', value: perA260, unit: 'µg/mL per A260' },
        ],
        note: a260 < 0.1 || a260 > 1 ? 'A260 is outside the 0.1–1.0 range where readings are most reliable: adjust the dilution and re-measure.' : undefined,
      };
    },
    formula: 'Concentration (ng/µL = µg/mL) = (A260 ÷ path in cm) × factor × dilution\nFactor per 1.0 A260: dsDNA 50, ssDNA 33, RNA 40 µg/mL\nYield (µg) = concentration × volume (µL) ÷ 1000',
    note: 'Estimate. The factors assume a pure sample read in a 1 cm path; protein, phenol, salts, free nucleotides, RNA in a DNA prep and pH shift the readings, and the ratios are guides only. Fluorescent dyes (Qubit, PicoGreen) are more specific.',
  },
  {
    id: 'qpcr-relative-quantification', name: 'qPCR relative expression (ΔΔCt)', type: 'calc', group: 'Molecular biology',
    desc: 'Fold change by the 2^−ΔΔCt and Pfaffl methods, and PCR efficiency from a standard-curve slope.',
    keywords: ['qpcr', 'ddct', 'delta delta ct', '2^-ddct', 'relative gene expression', 'fold change', 'pfaffl method', 'pcr efficiency', 'standard curve slope', 'rt-pcr', 'livak method', 'msc biotechnology'],
    inputs: [
      S('mode', 'Method', [['ddct', '2^−ΔΔCt (Livak)'], ['pfaffl', 'Pfaffl (efficiency-corrected)'], ['slope', 'PCR efficiency from standard-curve slope']]),
      ctInput('ctTargetSample', 'Ct of target gene in sample', 24.1),
      ctInput('ctRefSample', 'Ct of reference gene in sample', 18),
      ctInput('ctTargetControl', 'Ct of target gene in control', 26.3),
      ctInput('ctRefControl', 'Ct of reference gene in control', 18.2),
      N('effTarget', 'Target gene efficiency', 95, { unit: '%', min: 50, max: 110, optional: true, help: 'Pfaffl method only' }),
      N('effRef', 'Reference gene efficiency', 100, { unit: '%', min: 50, max: 110, optional: true, help: 'Pfaffl method only' }),
      N('slope', 'Standard-curve slope', -3.32, { min: -6, max: -2, optional: true, help: 'Efficiency from slope only (Ct against log₁₀ template)' }),
    ],
    compute({ mode, ctTargetSample, ctRefSample, ctTargetControl, ctRefControl, effTarget, effRef, slope }) {
      if (mode === 'slope') {
        const efficiency = efficiencyFromSlope(need(slope, 'the standard-curve slope'));
        return [
          { label: 'PCR efficiency', value: sig(efficiency * 100, 4), fmt: 'pct', hint: 'Slope −3.32 is 100 %' },
          { label: 'Amplification per cycle (E)', value: sig(1 + efficiency, 4), hint: '2 means the product doubles every cycle' },
          { label: 'Assessment', value: efficiency >= 0.9 && efficiency <= 1.1 ? 'Within the usual 90–110 %' : 'Outside 90–110 %: re-optimise the assay' },
        ];
      }
      const ct = { ts: ctTargetSample, rs: ctRefSample, tc: ctTargetControl, rc: ctRefControl };
      if (Object.values(ct).includes(null)) fail('Enter all four Ct values');
      const { dSample, dControl, ddct, fold } = livak(ct);
      if (mode === 'pfaffl') {
        const et = 1 + need(effTarget, 'the target efficiency') / 100;
        const er = 1 + need(effRef, 'the reference efficiency') / 100;
        return [
          { label: 'Expression ratio (Pfaffl)', value: sig(pfaffl(ct, et, er)), hint: 'Sample relative to control, normalised to the reference gene' },
          { label: 'ΔCt target (control − sample)', value: ctTargetControl - ctTargetSample },
          { label: 'ΔCt reference (control − sample)', value: ctRefControl - ctRefSample },
          { label: 'Amplification per cycle, target (E)', value: et, fmt: 3 },
          { label: 'Amplification per cycle, reference (E)', value: er, fmt: 3 },
          { label: 'Fold change if both were 100 % efficient (2^−ΔΔCt)', value: sig(fold) },
        ];
      }
      const change = Math.abs(ddct) < 1e-9 ? 'No change' : fold > 1 ? 'Up-regulated in the sample' : 'Down-regulated in the sample';
      return [
        { label: 'Fold change (2^−ΔΔCt)', value: sig(fold), hint: change },
        { label: 'ΔCt (sample)', value: dSample },
        { label: 'ΔCt (control)', value: dControl },
        { label: 'ΔΔCt', value: ddct },
        { label: 'log₂ fold change', value: -ddct },
      ];
    },
    formula: 'ΔCt = Ct(target) − Ct(reference), in the sample and in the control\nΔΔCt = ΔCt(sample) − ΔCt(control); fold change = 2^−ΔΔCt (Livak & Schmittgen 2001)\nPfaffl ratio = E_target^(Ct control − Ct sample) / E_reference^(Ct control − Ct sample), E = 1 + efficiency (Pfaffl 2001)\nEfficiency = 10^(−1/slope) − 1',
    note: 'Educational estimate. 2^−ΔΔCt assumes both genes amplify at about 100 % efficiency; use the Pfaffl ratio when they differ. Use mean Ct values from the exponential phase, a reference gene that is stable across your conditions, and a control that is truly untreated.',
  },
  {
    id: 'enzyme-kinetics-fit', name: 'Enzyme kinetics fit: Km and Vmax from data', type: 'calc', group: 'Biochemistry',
    desc: 'Estimate Km and Vmax from substrate–velocity data with Lineweaver–Burk, Eadie–Hofstee and Hanes–Woolf plots.',
    keywords: ['lineweaver burk', 'double reciprocal plot', 'eadie hofstee', 'hanes woolf', 'michaelis menten constant', 'km vmax from data', 'enzyme kinetics', 'kcat', 'enzyme assay', 'csir net life science', 'bsc biochemistry', 'line weaver burke'],
    inputs: [
      TA('data', 'Substrate [S] and velocity v', '0.5, 9.3\n1, 16.2\n2, 29.4\n5, 49.1\n10, 67.8\n20, 78.6\n50, 91.7', { maxLength: 3000, rows: 7, placeholder: '[S], v: one pair per line', help: 'At least 3 pairs; any units, kept consistent' }),
      N('e0', 'Total enzyme [E]₀ (optional)', null, { gt: 0, max: 1e15, optional: true, help: 'In the same concentration unit as v per time: gives kcat and kcat/Km' }),
      S('method', 'Plot', PLOT_OPTIONS),
    ],
    compute({ data, e0, method }) {
      const points = parseSubstrateVelocity(data);
      const plots = method === 'all' ? Object.keys(KINETIC_PLOTS) : [method];
      const rows = plots.flatMap((id) => {
        const { km, vmax, r2 } = fitKinetics(points, id);
        const name = KINETIC_PLOTS[id].name;
        return [
          { label: `Km (${name})`, value: sig(km) },
          { label: `Vmax (${name})`, value: sig(vmax) },
          { label: `R² of the plot (${name})`, value: r2, fmt: 4 },
          ...(e0 == null ? [] : [
            { label: `kcat = Vmax/[E]₀ (${name})`, value: sig(vmax / e0) },
            { label: `kcat/Km (${name})`, value: sig(vmax / e0 / km) },
          ]),
        ];
      });
      return {
        rows,
        table: {
          head: ['[S]', 'v', '1/[S]', '1/v', 'v/[S]', '[S]/v'],
          rows: points.map(([s, v]) => [s, v, sig(1 / s), sig(1 / v), sig(v / s), sig(s / v)]),
          caption: 'Data and the transformed values that are plotted',
        },
      };
    },
    formula: 'Lineweaver–Burk: 1/v = (Km/Vmax)(1/[S]) + 1/Vmax\nEadie–Hofstee: v = Vmax − Km(v/[S])\nHanes–Woolf: [S]/v = [S]/Vmax + Km/Vmax\nEach straight line is fitted by least squares; kcat = Vmax / [E]₀',
    note: 'Estimate from initial velocities. Linearising distorts the error weighting: Lineweaver–Burk over-weights the low-[S] points and Hanes–Woolf is generally the least biased. R² belongs to each straight-line plot, so it cannot rank the methods. Non-linear fitting of v against [S] is preferred in research. Km takes the unit of [S], Vmax the unit of v.',
  },
  {
    id: 'dna-molar-conversion', name: 'DNA/RNA ng ↔ pmol ↔ copies and ligation ratio', type: 'calc', group: 'Molecular biology',
    desc: 'Convert ng, pmol and copy number for DNA or RNA of a given length, and find the insert for a vector:insert ratio.',
    keywords: ['ng to pmol', 'pmol to ng', 'dna copy number', 'dna molar conversion', 'ligation calculator', 'insert vector ratio', '3:1 ratio', 'plasmid', 'molecular weight of dna', 'pmol of ends', 'cloning', 'msc biotechnology'],
    inputs: [
      S('mode', 'Calculate', [['ng', 'ng → pmol and copies'], ['pmol', 'pmol → ng and copies'], ['ligation', 'Ligation: insert amount for a vector:insert ratio']]),
      S('kind', 'Molecule', [['dsdna', 'dsDNA (660 g/mol per bp)'], ['ssdna', 'ssDNA (330 g/mol per nt)'], ['rna', 'RNA (340 g/mol per nt)']]),
      I('len', 'Length', 3000, { unit: 'bp or nt', min: 1, max: 1e8, optional: true, help: 'For the first two modes' }),
      N('mass', 'Mass', 100, { unit: 'ng', gt: 0, max: 1e9, optional: true, help: 'Mode ng → pmol' }),
      N('pmol', 'Amount', 0.05, { unit: 'pmol', gt: 0, max: 1e9, optional: true, help: 'Mode pmol → ng' }),
      N('vectorNg', 'Vector mass', 50, { unit: 'ng', gt: 0, max: 1e9, optional: true, help: 'Ligation mode' }),
      I('vectorLen', 'Vector length', 3000, { unit: 'bp', min: 1, max: 1e8, optional: true, help: 'Ligation mode' }),
      I('insertLen', 'Insert length', 1000, { unit: 'bp', min: 1, max: 1e8, optional: true, help: 'Ligation mode' }),
      N('ratio', 'Insert : vector molar ratio', 3, { unit: ': 1', gt: 0, max: 1000, optional: true, help: 'Ligation mode, e.g. 3 for 3:1' }),
    ],
    compute({ mode, kind, len, mass, pmol, vectorNg, vectorLen, insertLen, ratio }) {
      if (mode === 'ligation') {
        const [vNg, vLen, iLen, r] = [need(vectorNg, 'the vector mass'), need(vectorLen, 'the vector length'), need(insertLen, 'the insert length'), need(ratio, 'the molar ratio')];
        const insert = insertNg(vNg, vLen, iLen, r);
        return [
          { label: 'Insert needed', value: sig(insert), unit: 'ng' },
          { label: 'Vector amount', value: sig(pmolFromNg(vNg, vLen, MOLAR_MASS.dsdna)), unit: 'pmol' },
          { label: 'Insert amount', value: sig(pmolFromNg(insert, iLen, MOLAR_MASS.dsdna)), unit: 'pmol' },
          { label: 'Total DNA in the ligation', value: sig(vNg + insert), unit: 'ng' },
        ];
      }
      const perUnit = MOLAR_MASS[kind];
      const length = need(len, 'the length');
      const amount = mode === 'ng' ? pmolFromNg(need(mass, 'the mass in ng'), length, perUnit) : need(pmol, 'the amount in pmol');
      return [
        mode === 'ng' ? { label: 'Amount', value: sig(amount), unit: 'pmol' } : { label: 'Mass', value: sig(ngFromPmol(amount, length, perUnit)), unit: 'ng' },
        { label: 'Molecules', value: sig(copiesFromPmol(amount)), unit: 'copies', fmt: 'sci' },
        { label: 'Molar mass of one molecule', value: sig(perUnit * length), unit: 'g/mol' },
        kind === 'dsdna' && { label: 'DNA ends (linear molecules)', value: sig(2 * amount), unit: 'pmol', hint: 'Two ends per molecule; none for a circular plasmid' },
      ];
    },
    formula: 'pmol = ng × 1000 ÷ (g/mol per bp or nt × length)\nng = pmol × (g/mol per bp or nt) × length ÷ 1000\ncopies = pmol × 10⁻¹² × 6.022 × 10²³\ninsert (ng) = ratio × vector (ng) × insert length ÷ vector length\ndsDNA 660, ssDNA 330, RNA 340 g/mol per bp or nt',
    note: 'Estimate from average molar masses: the exact mass depends on base composition and modifications. Ligations assume linear dsDNA fragments; follow your enzyme supplier for the best ratio and total DNA.',
  },
  {
    id: 'sequence-alignment', name: 'Pairwise sequence alignment', type: 'calc', group: 'Molecular biology',
    desc: 'Global (Needleman–Wunsch) or local (Smith–Waterman) alignment of two short DNA or protein sequences, with the score matrix.',
    keywords: ['sequence alignment', 'needleman wunsch', 'smith waterman', 'global alignment', 'local alignment', 'blosum62', 'scoring matrix', 'gap penalty', 'bioinformatics', 'pairwise alignment', 'msc bioinformatics', 'gate biotechnology'],
    inputs: [
      TA('s1', 'Sequence 1', 'GATTACA', { maxLength: 400, rows: 2, placeholder: 'One-letter codes or FASTA' }),
      TA('s2', 'Sequence 2', 'GCATGCG', { maxLength: 400, rows: 2, placeholder: 'One-letter codes or FASTA' }),
      S('type', 'Sequence type', [['dna', 'DNA or RNA (U is read as T)'], ['protein', 'Protein']]),
      S('mode', 'Alignment type', [['global', 'Global (Needleman–Wunsch)'], ['local', 'Local (Smith–Waterman)']]),
      S('matrix', 'Scoring', [['simple', 'Match and mismatch scores'], ['blosum62', 'BLOSUM62 (protein)']]),
      N('match', 'Match score', 1, { gt: 0, max: 20, optional: true, help: 'Match and mismatch scores are ignored with BLOSUM62' }),
      N('mismatch', 'Mismatch score', -1, { min: -20, max: 10, optional: true }),
      N('gap', 'Gap score', -1, { min: -20, max: 0, help: 'Linear penalty for every gap position (negative); with BLOSUM62 try −4 to −8' }),
      S('show', 'Table shows', [['matrix', 'DP score matrix'], ['columns', 'Alignment, column by column']]),
    ],
    compute({ s1, s2, type, mode, matrix, match, mismatch, gap, show }) {
      const protein = type === 'protein';
      const blosum = matrix === 'blosum62';
      if (blosum && !protein) fail('BLOSUM62 scores amino acids: choose "Protein", or use match and mismatch scores');
      let score = blosum62;
      if (!blosum) {
        const [hit, miss] = [need(match, 'the match score'), need(mismatch, 'the mismatch score')];
        if (miss >= hit) fail('The match score must be higher than the mismatch score');
        score = simpleScore(hit, miss);
      }
      const [a, b] = [s1, s2].map((text, k) => {
        const seq = protein ? cleanSeq(text, 'protein') : cleanSeq(text.replace(/u/gi, 't'), 'dna');
        if (seq.includes('*')) fail('Remove stop symbols (*) before aligning');
        if (seq.length > MAX_RESIDUES) fail(`Sequence ${k + 1} has ${seq.length} residues; the limit is ${MAX_RESIDUES}`);
        return seq;
      });
      const local = mode === 'local';
      const result = align(a, b, { score, gap, local });
      const { columns } = result;
      const fits = a.length <= MATRIX_MAX && b.length <= MATRIX_MAX;
      const asMatrix = show === 'matrix' && fits;
      const table = asMatrix
        ? { ...matrixTable(a, b, result.matrix), caption: 'Score matrix: rows follow sequence 1, columns follow sequence 2' }
        : { ...columnTable(columns.slice(0, COLUMN_ROWS)), caption: columns.length > COLUMN_ROWS ? `Alignment columns (first ${COLUMN_ROWS} of ${columns.length})` : 'Alignment, column by column' };
      const note = show === 'matrix' && !fits ? `The score matrix is shown for sequences up to ${MATRIX_MAX} residues; the alignment is listed instead.` : undefined;
      const scoreRow = { label: `Alignment score (${local ? 'local' : 'global'})`, value: result.score };
      if (!columns.length) return { rows: [scoreRow, { label: 'Alignment', value: 'No region scores above zero' }], table: asMatrix ? table : undefined, note };
      const [x, y] = alignedStrings(columns);
      const stats = alignmentStats(columns);
      const share = (count) => ({ value: sig((100 * count) / stats.length, 4), fmt: 'pct', hint: `${count} of ${stats.length} columns` });
      return {
        rows: [
          scoreRow,
          { label: 'Sequence 1 (aligned)', value: x },
          { label: 'Match line', value: columns.map(matchSymbol).join(''), hint: '| identical, : similar, . other' },
          { label: 'Sequence 2 (aligned)', value: y },
          { label: 'Identity', ...share(stats.identical) },
          { label: 'Similarity', ...share(stats.similar) },
          { label: 'Gap positions', value: stats.gaps, fmt: 'int' },
          { label: 'Alignment length', value: stats.length, fmt: 'int' },
          local && { label: 'Region aligned', value: `Sequence 1: ${result.range1.join('–')}, sequence 2: ${result.range2.join('–')}` },
        ],
        table,
        note,
      };
    },
    formula: 'Global (Needleman–Wunsch): H(i,j) = max[H(i−1,j−1) + s(aᵢ,bⱼ), H(i−1,j) + gap, H(i,j−1) + gap]; H(i,0) = i·gap, H(0,j) = j·gap\nLocal (Smith–Waterman): the same with 0 as a fourth choice and zero borders; the traceback starts at the largest cell and stops at 0\nIdentity = identical pairs ÷ alignment columns; similarity = positive-scoring pairs ÷ columns',
    note: `Teaching tool for sequences of up to ${MAX_RESIDUES} residues with a linear gap penalty; real searches (BLAST, EMBOSS) use affine gaps. RNA is aligned as DNA (U is read as T). When alignments tie, the traceback prefers a diagonal move, then a gap in sequence 2, then a gap in sequence 1, and local mode shows the first best-scoring region.`,
  },
  {
    id: 'thermal-death-dzf', name: 'Thermal death time: D, z and F values', type: 'calc', group: 'Laboratory methods',
    desc: 'D, z and F values, log reductions and holding times for sterilisation and pasteurisation from survivor counts.',
    keywords: ['d value', 'z value', 'f value', 'f0 value', 'thermal death time', 'log reduction', 'sterilisation', 'sterilization', 'pasteurisation', 'decimal reduction time', 'canning', 'btech food technology'],
    inputs: [
      S('mode', 'Calculate', [['d', 'D-value from survivor counts'], ['z', 'z-value from two D-values'], ['time', 'Holding time for a target log reduction'], ['equiv', 'Equivalent time at another temperature']]),
      N('n0', 'Initial count N₀', 1e6, { unit: 'CFU/mL', gt: 0, max: 1e15, optional: true, help: 'D-value mode' }),
      N('nt', 'Survivors N after heating', 1e3, { unit: 'CFU/mL', gt: 0, max: 1e15, optional: true, help: 'D-value mode' }),
      N('t', 'Heating time', 3, { unit: 'min', gt: 0, max: 1e6, optional: true, help: 'D-value and equivalent-time modes' }),
      N('d1', 'D-value D₁', 0.21, { unit: 'min', gt: 0, max: 1e6, optional: true, help: 'z-value and holding-time modes' }),
      N('t1', 'Temperature T₁ of D₁', 121.1, { unit: '°C', min: 0, max: 200, optional: true, help: 'z-value and holding-time modes' }),
      N('d2', 'D-value D₂', 2.1, { unit: 'min', gt: 0, max: 1e6, optional: true, help: 'z-value mode' }),
      N('t2', 'Temperature T₂ of D₂', 111.1, { unit: '°C', min: 0, max: 200, optional: true, help: 'z-value mode' }),
      N('z', 'z-value', 10, { unit: '°C', min: 1, max: 100, optional: true, help: 'Holding-time and equivalent-time modes' }),
      N('temp', 'Process temperature', 115, { unit: '°C', min: 0, max: 200, optional: true, help: 'Holding-time and equivalent-time modes' }),
      N('tref', 'Reference temperature T_ref', 121.1, { unit: '°C', min: 0, max: 200, optional: true, help: '121.1 °C with z = 10 °C gives F₀' }),
      N('logred', 'Target log reduction', 12, { unit: 'log₁₀', gt: 0, max: 100, optional: true, help: 'D-value and holding-time modes; 12 is the botulinum cook' }),
    ],
    compute({ mode, n0, nt, t, d1, t1, d2, t2, z, temp, tref, logred }) {
      if (mode === 'd') {
        const [initial, survivors, time] = [need(n0, 'the initial count'), need(nt, 'the survivor count'), need(t, 'the heating time')];
        if (!(survivors < initial)) fail('Survivors N must be fewer than the initial count N₀');
        const d = dFromCounts(initial, survivors, time);
        return [
          { label: 'D-value', value: sig(d), unit: 'min', hint: 'Time for a tenfold (1-log) reduction at this temperature' },
          { label: 'Log reduction achieved', value: sig(Math.log10(initial / survivors)) },
          { label: 'Death-rate constant k = ln 10 / D', value: sig(Math.LN10 / d), unit: 'min⁻¹' },
          logred != null && { label: 'Time for the target log reduction', value: sig(d * logred), unit: 'min', hint: 'F = D × log reduction, at this temperature' },
        ];
      }
      if (mode === 'z') {
        const [da, ta, db, tb] = [need(d1, 'D₁'), need(t1, 'T₁'), need(d2, 'D₂'), need(t2, 'T₂')];
        if (da === db || ta === tb) fail('The two D-values and the two temperatures must each differ');
        const zv = zFromD(da, ta, db, tb);
        if (!(zv > 0)) fail('D should fall as the temperature rises: check which D-value belongs to which temperature');
        return [
          { label: 'z-value', value: sig(zv), unit: '°C', hint: 'Temperature rise that cuts D tenfold' },
          tref != null && { label: 'D-value at the reference temperature', value: sig(da / lethalRate(tref, ta, zv)), unit: 'min', hint: `At ${tref} °C, using the z-value found` },
        ];
      }
      if (mode === 'time') {
        const [dRef, tRef, zv, tProcess, target] = [need(d1, 'D₁'), need(t1, 'T₁'), need(z, 'the z-value'), need(temp, 'the process temperature'), need(logred, 'the target log reduction')];
        const dProcess = dRef / lethalRate(tProcess, tRef, zv);
        return [
          { label: 'Holding time at the process temperature', value: sig(dProcess * target), unit: 'min', hint: 'F_T = D_T × log reduction' },
          { label: 'D-value at the process temperature', value: sig(dProcess), unit: 'min' },
          tref != null && { label: 'Equivalent time at the reference temperature', value: sig(dProcess * target * lethalRate(tProcess, tref, zv)), unit: 'min', hint: 'The F value of the process' },
        ];
      }
      const [time, tProcess, zv, tRef] = [need(t, 'the heating time'), need(temp, 'the process temperature'), need(z, 'the z-value'), need(tref, 'the reference temperature')];
      const rate = lethalRate(tProcess, tRef, zv);
      return [
        { label: 'Equivalent time at the reference temperature', value: sig(time * rate), unit: 'min', hint: 'The F value; F₀ when T_ref = 121.1 °C and z = 10 °C' },
        { label: 'Lethal rate', value: sig(rate), hint: 'Minutes at T_ref per minute at the process temperature' },
      ];
    },
    formula: 'D = t / (log N₀ − log N)\nz = (T₂ − T₁) / (log D₁ − log D₂)\nD(T) = D_ref × 10^((T_ref − T)/z); holding time at T = D(T) × log reduction\nEquivalent time at T_ref = t × 10^((T − T_ref)/z); F₀ uses 121.1 °C and z = 10 °C',
    note: 'Educational estimate for food and pharma safety. D and z belong to one organism, medium and pH, and the log-linear model ignores shoulders and tailing. Real processes need validated schedules from a process authority (for example FDA 21 CFR 113 or FSSAI).',
  },
  {
    id: 'ecology-quadrat-ivi', name: 'Quadrat analysis: density, frequency and IVI', type: 'calc', group: 'Ecology',
    desc: 'Density, frequency, abundance and importance value index of species from quadrat counts.',
    keywords: ['quadrat method', 'importance value index', 'ivi', 'relative density', 'relative frequency', 'relative dominance', 'abundance frequency ratio', 'phytosociology', 'vegetation analysis', 'ecology practical', 'density of species', 'bsc botany'],
    inputs: [
      TA('data', 'Counts per quadrat', 'Cynodon dactylon, 3, 2, 4, 3, 2\nCyperus rotundus, 6, 0, 8, 0, 4\nParthenium hysterophorus, 1, 1, 0, 1, 1', { maxLength: 5000, rows: 5, placeholder: 'Species, count in Q1, Q2, Q3 …', help: 'One line per species; the same number of quadrats on every line (0 when absent)' }),
      N('area', 'Area of one quadrat', 1, { unit: 'm²', gt: 0, max: 1e6 }),
      TA('basal', 'Basal area per individual (optional)', 'Cynodon dactylon, 0.8\nCyperus rotundus, 0.5\nParthenium hysterophorus, 2.5', { required: false, maxLength: 2000, rows: 3, placeholder: 'Species, basal area', help: 'Any one area unit; gives relative dominance, so the IVI is out of 300. Clear it for an IVI out of 200' }),
    ],
    compute({ data, area, basal: basalText }) {
      const counts = parseQuadratCounts(data);
      const basal = parseBasalAreas(basalText, counts.species);
      const { rows, totals } = analyseQuadrats(counts, area, basal);
      const dominance = basal !== null;
      const top = rows.reduce((best, r) => (r.ivi > best.ivi ? r : best));
      const column = (key) => sig(sum(rows.map((r) => r[key])), 4);
      return {
        rows: [
          { label: 'Species with the highest IVI', value: top.name, hint: `IVI ${sig(top.ivi, 4)} out of ${dominance ? 300 : 200}` },
          { label: 'Species recorded', value: rows.filter((r) => r.n > 0).length, fmt: 'int' },
          { label: 'Quadrats sampled', value: counts.quadrats, fmt: 'int' },
          { label: 'Total area sampled', value: sig(counts.quadrats * area), unit: 'm²' },
          { label: 'Total density', value: sig(totals.density), unit: 'individuals per m²' },
          { label: 'Individuals counted', value: totals.n, fmt: 'int' },
        ],
        table: {
          head: ['Species', 'Density (per m²)', 'Frequency (%)', 'Abundance', 'A/F ratio', 'Distribution', 'Relative density (%)', 'Relative frequency (%)', ...(dominance ? ['Relative dominance (%)'] : []), 'IVI'],
          rows: [
            ...rows.map((r) => [
              r.name, sig(r.density, 4), sig(r.frequency, 4), sig(r.abundance, 4), r.af === null ? '—' : sig(r.af, 4), r.pattern,
              sig(r.rd, 4), sig(r.rf, 4), ...(dominance ? [sig(r.rdom, 4)] : []), sig(r.ivi, 4),
            ]),
            ['Total', column('density'), column('frequency'), '', '', '', column('rd'), column('rf'), ...(dominance ? [column('rdom')] : []), column('ivi')],
          ],
          caption: 'Quadrat statistics per species',
        },
      };
    },
    formula: 'Density = N ÷ (quadrats × area); frequency (%) = 100 × quadrats with the species ÷ all quadrats\nAbundance = N ÷ quadrats occupied; A/F with frequency in %: below 0.025 regular, 0.025–0.05 random, above 0.05 contagious (Whitford 1949)\nRelative density, frequency and dominance = 100 × the species value ÷ the total of all species (dominance = N × basal area)\nIVI = relative density + relative frequency + relative dominance (maximum 300, or 200 without dominance)',
    note: 'Field-sampling estimate: more quadrats give steadier values, and the A/F classes are only a guide. Density is per m² of quadrat area.',
  },
];
