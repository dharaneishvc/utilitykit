import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { CATEGORIES } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { UserError } from '../../site/src/core/kit.js';
import {
  rcfFromRpm, rpmFromRcf, A260_FACTOR, nucleicConcentration, comment280, comment230,
  livak, pfaffl, efficiencyFromSlope, linearFit, parseSubstrateVelocity, fitKinetics,
  MOLAR_MASS, pmolFromNg, ngFromPmol, copiesFromPmol, insertNg, dFromCounts, zFromD, lethalRate,
} from '../../site/src/lib/biology-lab.js';
import {
  MAX_RESIDUES, blosum62, simpleScore, align, alignedStrings, alignmentStats, matchSymbol, matrixTable, columnTable,
} from '../../site/src/lib/biology-align.js';
import { parseQuadratCounts, parseBasalAreas, analyseQuadrats, distributionPattern } from '../../site/src/lib/biology-quadrat.js';

const tools = await loadTools({ cats: ['biology'], strict: true });
const tool = (id) => {
  const found = tools.find((t) => t.id === id);
  assert.ok(found, `missing tool ${id}`);
  return found;
};
const calc = (id, values = {}) => {
  const r = run(tool(id), values);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const row = (id, values, label) => {
  const found = calc(id, values).rows.find((r) => r.label.startsWith(label));
  assert.ok(found, `${id}: no row starting "${label}"`);
  return found;
};
const value = (id, values, label) => row(id, values, label).value;
const fails = (id, values, pattern) => {
  const r = run(tool(id), values);
  assert.equal(r.ok, false, `${id} should reject ${JSON.stringify(values)}`);
  assert.match(r.error, pattern);
};
const near = (actual, expected, rel = 1e-9) => {
  assert.ok(Math.abs(actual - expected) <= rel * Math.max(Math.abs(expected), Number.MIN_VALUE), `${actual} ≉ ${expected}`);
};

test('all eight lab tools use their subject topics from categories.js', () => {
  const groups = {
    'centrifuge-rcf-rpm': 'Laboratory methods', 'thermal-death-dzf': 'Laboratory methods',
    'nucleic-acid-concentration': 'Molecular biology', 'qpcr-relative-quantification': 'Molecular biology',
    'dna-molar-conversion': 'Molecular biology', 'sequence-alignment': 'Molecular biology',
    'enzyme-kinetics-fit': 'Biochemistry', 'ecology-quadrat-ivi': 'Ecology',
  };
  const topics = CATEGORIES.find((c) => c.id === 'biology').topics;
  for (const [id, group] of Object.entries(groups)) {
    assert.equal(tool(id).group, group, id);
    assert.ok(topics.includes(group), `${group} is not a biology topic`);
  }
});

// ---- Centrifuge ----

test('centrifuge: RCF = 1.118e-5 · r(cm) · rpm² and the physical definition ω²r/g agree', () => {
  near(rcfFromRpm(4000, 8.5), 1.118e-5 * 8.5 * 4000 ** 2, 5e-4);
  near(rcfFromRpm(15000, 8.4), 21130, 5e-4); // a 15 000 rpm microcentrifuge rotor of r max 8.4 cm is rated about 21 130 × g
  near(rcfFromRpm(4000, 8.5), (((2 * Math.PI * 4000) / 60) ** 2 * 0.085) / 9.80665);
  near(rcfFromRpm(8000, 8.5), 4 * rcfFromRpm(4000, 8.5)); // RCF grows with the square of the speed
  near(rcfFromRpm(4000, 17), 2 * rcfFromRpm(4000, 8.5)); // and in proportion to the radius
});

test('centrifuge: rpm ⇄ ×g round trip and tool rows', () => {
  for (const [rpm, r] of [[300, 25], [4000, 8.5], [13000, 7.4], [150000, 3.5]]) near(rpmFromRcf(rcfFromRpm(rpm, r), r), rpm);
  const toG = calc('centrifuge-rcf-rpm');
  assert.equal(toG.rows[0].label, 'Relative centrifugal force');
  near(toG.rows[0].value, 1520.81, 1e-5);
  near(value('centrifuge-rcf-rpm', {}, 'Angular velocity'), 418.879, 1e-5);
  near(value('centrifuge-rcf-rpm', {}, 'Tip speed'), 35.6047, 1e-5);
  const toRpm = calc('centrifuge-rcf-rpm', { mode: 'rcf', rcf: '1520.81', r: '8.5' });
  assert.equal(toRpm.rows[0].label, 'Speed');
  near(toRpm.rows[0].value, 4000, 1e-5);
});

test('centrifuge: the speed or force needed by the mode must be given, and the radius is bounded', () => {
  fails('centrifuge-rcf-rpm', { rpm: '' }, /Enter the speed in rpm/);
  fails('centrifuge-rcf-rpm', { mode: 'rcf', rcf: '' }, /Enter the relative centrifugal force/);
  fails('centrifuge-rcf-rpm', { r: '0.05' }, /at least 0\.1/);
  fails('centrifuge-rcf-rpm', { rpm: '200001' }, /at most 200000/);
  assert.equal(run(tool('centrifuge-rcf-rpm'), { mode: 'rcf', rpm: '' }).ok, true); // the unused field may stay blank
});

// ---- A260 ----

test('A260 of 1.0 is 50 µg/mL dsDNA, 33 µg/mL ssDNA and 40 µg/mL RNA', () => {
  for (const [kind, expected] of [['dsdna', 50], ['ssdna', 33], ['rna', 40]]) {
    assert.equal(A260_FACTOR[kind], expected);
    near(value('nucleic-acid-concentration', { kind, a260: '1', dilution: '1', path: '1' }, 'Concentration'), expected);
  }
  near(value('nucleic-acid-concentration', { kind: 'custom', factor: '37', a260: '1', dilution: '1' }, 'Concentration'), 37);
  assert.equal(nucleicConcentration(0.5, 50, 1, 0.5), 50); // half the path length reads half the absorbance
});

test('A260: dilution, yield, ratios and purity comments', () => {
  const out = calc('nucleic-acid-concentration');
  assert.equal(out.rows[0].value, 225); // 0.45 × 50 × 10
  near(value('nucleic-acid-concentration', {}, 'Total yield'), 11.25); // 225 ng/µL × 50 µL
  const ratio = row('nucleic-acid-concentration', {}, 'A260/A280');
  near(ratio.value, 1.8);
  assert.match(ratio.hint, /expected range/);
  assert.match(row('nucleic-acid-concentration', { a280: '0.4' }, 'A260/A280').hint, /Low .*protein/);
  assert.match(row('nucleic-acid-concentration', { a280: '0.2' }, 'A260/A280').hint, /High .*RNA/);
  assert.match(row('nucleic-acid-concentration', { kind: 'rna', a280: '0.3' }, 'A260/A280').hint, /Low/); // 1.5 is poor for RNA
  assert.match(row('nucleic-acid-concentration', { kind: 'rna', a280: '0.225' }, 'A260/A280').hint, /expected range/); // 2.0
  assert.match(comment280('custom', 1.8), /1\.8 and pure RNA about 2\.0/);
  assert.match(comment230(1.5), /^Low/);
  assert.match(comment230(2.1), /^Acceptable/);
  assert.match(row('nucleic-acid-concentration', { a230: '0.3' }, 'A260/A230').hint, /^Low/);
});

test('A260: optional readings are skipped, and a reading outside 0.1–1.0 adds a warning', () => {
  const bare = calc('nucleic-acid-concentration', { a280: '', a230: '', volume: '' });
  assert.deepEqual(bare.rows.map((r) => r.label), ['Concentration', 'Factor used']);
  assert.equal(bare.note, undefined);
  assert.match(calc('nucleic-acid-concentration', { a260: '1.5' }).note, /0\.1–1\.0/);
  assert.match(calc('nucleic-acid-concentration', { a260: '0.05' }).note, /re-measure/);
  fails('nucleic-acid-concentration', { a280: '0' }, /greater than 0/);
  fails('nucleic-acid-concentration', { path: '0' }, /greater than 0/);
  fails('nucleic-acid-concentration', { kind: 'custom', factor: '' }, /Enter the custom factor/);
  assert.equal(run(tool('nucleic-acid-concentration'), { factor: '' }).ok, true); // only a custom factor needs it
});

// ---- qPCR ----

test('qPCR 2^−ΔΔCt: textbook ΔCt, ΔΔCt and fold change', () => {
  const l = livak({ ts: 24.1, rs: 18, tc: 26.3, rc: 18.2 });
  near(l.dSample, 6.1);
  near(l.dControl, 8.1);
  near(l.ddct, -2);
  near(l.fold, 4);
  near(livak({ ts: 25, rs: 20, tc: 24, rc: 20 }).fold, 0.5); // ΔΔCt = +1 halves the expression
  near(livak({ ts: 25, rs: 20, tc: 25, rc: 20 }).fold, 1);
  assert.equal(value('qpcr-relative-quantification', {}, 'Fold change'), 4);
  assert.match(row('qpcr-relative-quantification', {}, 'Fold change').hint, /Up-regulated/);
  assert.match(row('qpcr-relative-quantification', { ctTargetSample: '25', ctRefSample: '20', ctTargetControl: '24', ctRefControl: '20' }, 'Fold change').hint, /Down-regulated/);
  assert.match(row('qpcr-relative-quantification', { ctTargetSample: '26.3', ctRefSample: '18.2' }, 'Fold change').hint, /No change/);
  near(value('qpcr-relative-quantification', {}, 'log₂ fold change'), 2);
});

test('qPCR Pfaffl ratio reduces to 2^−ΔΔCt at 100 % efficiency and uses E^ΔCt otherwise', () => {
  const ct = { ts: 22, rs: 18, tc: 25, rc: 19 };
  near(pfaffl(ct, 1.9, 2), (1.9 ** 3) / 2); // 90 % target, 100 % reference: 6.859 / 2
  near(pfaffl(ct, 2, 2), livak(ct).fold);
  const pf = { mode: 'pfaffl', ctTargetSample: '22', ctRefSample: '18', ctTargetControl: '25', ctRefControl: '19', effTarget: '90', effRef: '100' };
  near(value('qpcr-relative-quantification', pf, 'Expression ratio'), 3.4295, 1e-5);
  near(value('qpcr-relative-quantification', pf, 'Fold change if both'), 4, 1e-5); // ΔΔCt = −2
  fails('qpcr-relative-quantification', { mode: 'pfaffl', effTarget: '' }, /Enter the target efficiency/);
  fails('qpcr-relative-quantification', { mode: 'pfaffl', effRef: '40' }, /at least 50/);
});

test('qPCR efficiency from the standard-curve slope: −3.32 is 100 %, −3.1 about 110 %, −3.6 about 90 %', () => {
  near(efficiencyFromSlope(-1 / Math.log10(2)), 1, 1e-12);
  near(efficiencyFromSlope(-3.1), 1.101, 1e-3);
  near(efficiencyFromSlope(-3.6), 0.8957, 1e-3);
  const slope = (s) => ({ mode: 'slope', slope: s });
  near(value('qpcr-relative-quantification', slope('-3.32'), 'PCR efficiency'), 100.1, 1e-3);
  assert.match(value('qpcr-relative-quantification', slope('-3.32'), 'Assessment'), /Within/);
  assert.match(value('qpcr-relative-quantification', slope('-4'), 'Assessment'), /Outside/); // 78 %
  fails('qpcr-relative-quantification', slope(''), /Enter the standard-curve slope/);
  fails('qpcr-relative-quantification', slope('0'), /at most -2/);
  assert.equal(run(tool('qpcr-relative-quantification'), { ...slope('-3.32'), ctTargetSample: '', ctRefControl: '' }).ok, true); // Ct values are not needed here
  fails('qpcr-relative-quantification', { ctTargetSample: '' }, /Enter all four Ct values/);
});

// ---- Enzyme kinetics ----

const exactData = (vmax, km, concentrations) => concentrations.map((s) => `${s}, ${(vmax * s) / (km + s)}`).join('\n');

test('linear fit: the textbook regression line and a perfect line', () => {
  const fit = linearFit([1, 2, 3, 4, 5], [2, 4, 5, 4, 5]);
  near(fit.slope, 0.6);
  near(fit.intercept, 2.2);
  near(fit.r2, 0.6);
  const exact = linearFit([0, 1, 2], [2, 5, 8]);
  near(exact.slope, 3);
  near(exact.intercept, 2);
  near(exact.r2, 1);
  assert.equal(linearFit([2, 2, 2], [1, 2, 3]), null);
});

test('Lineweaver–Burk, Eadie–Hofstee and Hanes–Woolf each recover Vmax and Km from noise-free data', () => {
  for (const [vmax, km, concentrations] of [[100, 5, [0.5, 1, 2, 5, 10, 20, 50]], [0.8, 12, [2, 4, 8, 16, 32, 64]]]) {
    const points = parseSubstrateVelocity(exactData(vmax, km, concentrations));
    for (const id of ['lb', 'eh', 'hw']) {
      const fit = fitKinetics(points, id);
      near(fit.vmax, vmax, 1e-9);
      near(fit.km, km, 1e-9);
      near(fit.r2, 1, 1e-9);
    }
  }
});

test('enzyme tool: all three plots, kcat and the transformed-value table', () => {
  const data = exactData(100, 5, [0.5, 1, 2, 5, 10, 20, 50]);
  const out = calc('enzyme-kinetics-fit', { data, e0: '0.1' });
  assert.equal(out.rows.length, 15);
  for (const name of ['Lineweaver–Burk', 'Eadie–Hofstee', 'Hanes–Woolf']) {
    near(value('enzyme-kinetics-fit', { data }, `Km (${name})`), 5, 1e-5);
    near(value('enzyme-kinetics-fit', { data }, `Vmax (${name})`), 100, 1e-5);
    near(value('enzyme-kinetics-fit', { data, e0: '0.1' }, `kcat = Vmax/[E]₀ (${name})`), 1000, 1e-5);
    near(value('enzyme-kinetics-fit', { data, e0: '0.1' }, `kcat/Km (${name})`), 200, 1e-5);
  }
  assert.deepEqual(out.table.head, ['[S]', 'v', '1/[S]', '1/v', 'v/[S]', '[S]/v']);
  assert.equal(out.table.rows.length, 7);
  const [s, v, invS, invV, vOverS, sOverV] = out.table.rows[0]; // [S] = 0.5, v = 100 · 0.5 / 5.5
  near(invS, 2);
  near(vOverS, v / s, 1e-5);
  near(sOverV, s / v, 1e-5);
  near(invV, 1 / v, 1e-5);
  assert.equal(calc('enzyme-kinetics-fit', { data, method: 'hw' }).rows.length, 3);
});

test('enzyme tool: the noisy default data give close but different estimates', () => {
  const km = ['Lineweaver–Burk', 'Eadie–Hofstee', 'Hanes–Woolf'].map((name) => value('enzyme-kinetics-fit', {}, `Km (${name})`));
  for (const k of km) assert.ok(k > 4.5 && k < 5.5, `Km ${k}`);
  assert.equal(new Set(km).size, 3);
});

test('enzyme tool: bad data return helpful errors', () => {
  fails('enzyme-kinetics-fit', { data: '1, 2\n2, 3' }, /at least 3/);
  fails('enzyme-kinetics-fit', { data: '1, 2\n2, 3, 4\n3, 4' }, /Line 2/);
  fails('enzyme-kinetics-fit', { data: '1, 2\n0, 3\n3, 4' }, /Line 2: \[S\] and v must both be greater than 0/);
  fails('enzyme-kinetics-fit', { data: 'S, v\n1, 2\n2, 3\n3, 4' }, /Line 1/);
  fails('enzyme-kinetics-fit', { data: '1, 5\n1, 6\n1, 7' }, /identical/);
  fails('enzyme-kinetics-fit', { data: '1, 50\n2, 40\n4, 20\n8, 10' }, /non-positive Km or Vmax/); // v falls as [S] rises
  fails('enzyme-kinetics-fit', { e0: '0' }, /greater than 0/);
  assert.throws(() => parseSubstrateVelocity(Array(101).fill('1, 2').join('\n')), UserError);
});

// ---- DNA and RNA moles ----

test('moles of DNA: 1 µg of 1 kb dsDNA is 1.52 pmol, and 1 pmol of 1 kb dsDNA is 660 ng', () => {
  near(pmolFromNg(1000, 1000, MOLAR_MASS.dsdna), 1.5152, 1e-4);
  near(ngFromPmol(1, 1000, MOLAR_MASS.dsdna), 660);
  near(ngFromPmol(1, 100, MOLAR_MASS.ssdna), 33); // a 100-nt oligo
  near(ngFromPmol(1, 1000, MOLAR_MASS.rna), 340);
  near(copiesFromPmol(1), 6.02214076e11);
  const plasmid = { len: '3000', mass: '100' };
  near(value('dna-molar-conversion', plasmid, 'Amount'), 0.0505051, 1e-5);
  near(value('dna-molar-conversion', plasmid, 'Molecules'), 3.04149e10, 1e-5);
  near(value('dna-molar-conversion', plasmid, 'Molar mass'), 1980000);
  near(value('dna-molar-conversion', plasmid, 'DNA ends'), 0.10101, 1e-4); // two ends per linear molecule
  assert.equal(row('dna-molar-conversion', plasmid, 'Molecules').fmt, 'sci');
});

test('moles of DNA: pmol → ng, ssDNA and RNA masses, and the missing-field checks', () => {
  const back = calc('dna-molar-conversion', { mode: 'pmol', len: '1000', pmol: '1' });
  assert.equal(back.rows[0].label, 'Mass');
  near(back.rows[0].value, 660);
  near(value('dna-molar-conversion', { mode: 'pmol', kind: 'ssdna', len: '100', pmol: '1' }, 'Mass'), 33);
  const rna = calc('dna-molar-conversion', { kind: 'rna', len: '1000', mass: '340' });
  near(rna.rows[0].value, 1);
  assert.ok(!rna.rows.some((r) => r.label.startsWith('DNA ends')));
  fails('dna-molar-conversion', { mass: '' }, /Enter the mass in ng/);
  fails('dna-molar-conversion', { mode: 'pmol', pmol: '' }, /Enter the amount in pmol/);
  fails('dna-molar-conversion', { mode: 'ligation', ratio: '' }, /Enter the molar ratio/);
  fails('dna-molar-conversion', { len: '0' }, /at least 1/);
  fails('dna-molar-conversion', { len: '1.5' }, /whole number/);
  fails('dna-molar-conversion', { len: '' }, /Enter the length/);
  assert.equal(run(tool('dna-molar-conversion'), { mode: 'ligation', len: '' }).ok, true); // a ligation does not use it
});

test('ligation: 3:1 insert:vector for 50 ng of a 3 kb vector and a 1 kb insert needs 50 ng of insert', () => {
  near(insertNg(50, 3000, 1000, 3), 50);
  near(insertNg(100, 4000, 1000, 1), 25);
  const lig = { mode: 'ligation' };
  assert.equal(calc('dna-molar-conversion', lig).rows[0].label, 'Insert needed');
  near(value('dna-molar-conversion', lig, 'Insert needed'), 50);
  near(value('dna-molar-conversion', lig, 'Vector amount'), 0.0252525, 1e-5);
  near(value('dna-molar-conversion', lig, 'Insert amount'), 3 * 0.0252525, 1e-4); // the molar ratio itself
  near(value('dna-molar-conversion', lig, 'Total DNA'), 100);
});

// ---- Sequence alignment ----

const score = simpleScore(1, -1);

test('Needleman–Wunsch: GATTACA against the textbook partner scores 0 with +1/−1/−1', () => {
  for (const partner of ['GCATGCU', 'GCATGCG']) {
    const result = align('GATTACA', partner, { score, gap: -1 });
    assert.equal(result.score, 0);
    const [a, b] = alignedStrings(result.columns);
    assert.equal(a.length, b.length);
    assert.equal(a.replace(/-/g, ''), 'GATTACA');
    assert.equal(b.replace(/-/g, ''), partner);
    assert.equal(result.columns.reduce((sum, c) => sum + c[2], 0), 0); // the column scores add up to the optimum
  }
});

test('Needleman–Wunsch: the DP matrix of GCATGCG × GATTACA and one of its three optimal alignments', () => {
  const result = align('GCATGCG', 'GATTACA', { score, gap: -1 });
  assert.deepEqual(result.matrix, [
    [0, -1, -2, -3, -4, -5, -6, -7],
    [-1, 1, 0, -1, -2, -3, -4, -5],
    [-2, 0, 0, -1, -2, -3, -2, -3],
    [-3, -1, 1, 0, -1, -1, -2, -1],
    [-4, -2, 0, 2, 1, 0, -1, -2],
    [-5, -3, -1, 1, 1, 0, -1, -2],
    [-6, -4, -2, 0, 0, 0, 1, 0],
    [-7, -5, -3, -1, -1, -1, 0, 0],
  ]);
  assert.ok(['GCATG-CG', 'GCA-TGCG', 'GCAT-GCG'].includes(alignedStrings(result.columns)[0]));
  assert.equal(alignedStrings(result.columns)[1], 'G-ATTACA');
  assert.deepEqual(result.range1, [1, 7]);
});

test('global alignment: identical sequences, one gap, and the linear gap penalty', () => {
  assert.equal(align('ACGT', 'ACGT', { score: simpleScore(2, -1), gap: -2 }).score, 8);
  const gapped = align('ACGT', 'AGT', { score, gap: -1 });
  assert.equal(gapped.score, 2); // three matches, one gap
  assert.deepEqual(alignedStrings(gapped.columns), ['ACGT', 'A-GT']);
  assert.equal(align('AAAA', 'A', { score, gap: -2 }).score, 1 - 3 * 2);
  assert.equal(align('ACGT', 'ACGT', { score, gap: 0 }).score, 4);
});

test('Smith–Waterman: the textbook TGTTACGG × GGTTGACTA (+3, −3, gap −2) scores 13 as GTT-AC / GTTGAC', () => {
  const result = align('TGTTACGG', 'GGTTGACTA', { score: simpleScore(3, -3), gap: -2, local: true });
  assert.equal(result.score, 13);
  assert.deepEqual(alignedStrings(result.columns), ['GTT-AC', 'GTTGAC']);
  assert.deepEqual([result.range1, result.range2], [[2, 6], [2, 7]]);
  assert.equal(Math.max(...result.matrix.flat()), 13);
  assert.ok(result.matrix.flat().every((x) => x >= 0)); // local scores never go below zero
  assert.equal(result.columns.reduce((sum, c) => sum + c[2], 0), 13);
});

test('local alignment finds a shared core, and nothing when no pair scores', () => {
  const core = align('TTTTGATTACATTTT', 'CCCGATTACACCC', { score, gap: -2, local: true });
  assert.equal(core.score, 7);
  assert.deepEqual(alignedStrings(core.columns), ['GATTACA', 'GATTACA']);
  const none = align('AAAA', 'CCCC', { score, gap: -1, local: true });
  assert.equal(none.score, 0);
  assert.deepEqual(none.columns, []);
});

test('alignment statistics and match line', () => {
  const columns = align('GATTACA', 'GCATGCG', { score, gap: -1 }).columns;
  assert.deepEqual(alignmentStats(columns), { length: 8, identical: 4, similar: 4, gaps: 2 });
  assert.equal(columns.map(matchSymbol).join(''), '|.|.|.|.');
  const protein = align('HEAGAWGHEE', 'PAWHEAE', { score: blosum62, gap: -8, local: true }).columns;
  assert.deepEqual(alignmentStats(protein), { length: 5, identical: 4, similar: 4, gaps: 1 });
  assert.equal(matchSymbol(['I', 'V', 3]), ':'); // similar, not identical
  assert.equal(matchSymbol(['I', 'D', -3]), '.');
});

test('BLOSUM62 matches the published matrix', () => {
  const amino = 'ARNDCQEGHILKMFPSTWYV';
  const diagonal = [4, 5, 6, 6, 9, 5, 5, 6, 8, 4, 4, 5, 5, 6, 7, 4, 5, 11, 7, 4];
  [...amino].forEach((a, i) => {
    assert.equal(blosum62(a, a), diagonal[i], a);
    for (const b of amino) assert.equal(blosum62(a, b), blosum62(b, a), `${a}${b}`);
  });
  assert.deepEqual([['W', 'W', 11], ['C', 'C', 9], ['I', 'V', 3], ['L', 'M', 2], ['F', 'Y', 3], ['D', 'E', 2], ['K', 'R', 2], ['W', 'C', -2], ['W', 'G', -2], ['P', 'W', -4], ['A', 'R', -1]].map(([a, b]) => blosum62(a, b)), [11, 9, 3, 2, 3, 2, 2, -2, -2, -4, -1]);
  let total = 0;
  for (const a of amino) for (const b of amino) total += blosum62(a, b);
  assert.equal(total, -426); // sum of all 400 entries of the NCBI BLOSUM62 file
  assert.equal([...'ACDEF'].reduce((sum, a) => sum + blosum62(a, a), 0), 30);
});

test('alignment tool: default run reproduces the textbook example with its DP matrix', () => {
  const out = calc('sequence-alignment');
  assert.equal(out.rows[0].label, 'Alignment score (global)');
  assert.equal(out.rows[0].value, 0);
  assert.equal(value('sequence-alignment', {}, 'Sequence 1 (aligned)'), 'G-ATTACA');
  assert.equal(value('sequence-alignment', {}, 'Sequence 2 (aligned)'), 'GCA-TGCG');
  assert.equal(value('sequence-alignment', {}, 'Match line'), '|.|.|.|.');
  assert.equal(value('sequence-alignment', {}, 'Identity'), 50);
  assert.equal(value('sequence-alignment', {}, 'Gap positions'), 2);
  assert.equal(value('sequence-alignment', {}, 'Alignment length'), 8);
  assert.equal(out.table.head.length, 9);
  assert.equal(out.table.rows.length, 8);
  assert.deepEqual(out.table.rows[0], ['—', 0, -1, -2, -3, -4, -5, -6, -7]);
  assert.equal(out.table.rows[7][8], 0);
  assert.deepEqual(matrixTable('AC', 'G', [[0, -1], [-1, 0], [-2, -1]]), { head: ['', '—', 'G'], rows: [['—', 0, -1], ['A', -1, 0], ['C', -2, -1]] });
});

test('alignment tool: local, protein, FASTA, RNA and column-by-column views', () => {
  const local = calc('sequence-alignment', { mode: 'local', gap: '-1' });
  assert.equal(local.rows[0].value, 2);
  assert.match(value('sequence-alignment', { mode: 'local' }, 'Region aligned'), /Sequence 1: 2–3, sequence 2: 3–4/);
  const protein = { s1: 'HEAGAWGHEE', s2: 'PAWHEAE', type: 'protein', mode: 'local', matrix: 'blosum62', gap: '-8' };
  assert.equal(calc('sequence-alignment', protein).rows[0].value, 20);
  assert.equal(value('sequence-alignment', protein, 'Sequence 2 (aligned)'), 'AW-HE');
  const textbook = { s1: 'GATTACA', s2: 'GCATGCU' }; // the textbook pair: +1, −1, gap −1 give 0 (global) and 2 (local)
  assert.equal(value('sequence-alignment', textbook, 'Alignment score'), 0);
  assert.equal(value('sequence-alignment', { ...textbook, mode: 'local' }, 'Alignment score'), 2);
  assert.equal(value('sequence-alignment', { s1: '>seq1 test\nGATT\nACA', s2: 'gcatgcu' }, 'Alignment score'), 0); // FASTA header, wrapped lines, lower case
  const rna = { s1: 'AUGGCU', s2: 'ATGGCT' }; // U is read as T, so RNA lines up with its DNA
  assert.equal(value('sequence-alignment', rna, 'Alignment score'), 6);
  assert.equal(value('sequence-alignment', rna, 'Identity'), 100);
  const columns = calc('sequence-alignment', { show: 'columns' });
  assert.deepEqual(columns.table.head, ['Column', 'Sequence 1', 'Sequence 2', 'Type', 'Score', 'Running total']);
  assert.equal(columns.table.rows.length, 8);
  assert.equal(columns.table.rows.at(-1)[5], 0); // the running total ends at the alignment score
  assert.deepEqual(columnTable([['A', 'A', 1], ['C', '-', -1]]).rows, [[1, 'A', 'A', 'match', 1, 1], [2, 'C', '-', 'gap in sequence 2', -1, 0]]);
  const same = calc('sequence-alignment', { s1: 'ACGTACGT', s2: 'ACGTACGT' });
  assert.equal(same.rows[0].value, 8);
  assert.equal(value('sequence-alignment', { s1: 'ACGTACGT', s2: 'ACGTACGT' }, 'Identity'), 100);
  const none = calc('sequence-alignment', { s1: 'AAAA', s2: 'CCCC', mode: 'local' });
  assert.equal(none.rows[1].value, 'No region scores above zero');
});

test('alignment tool: long sequences fall back to the column list, and the length cap is enforced', () => {
  const long = calc('sequence-alignment', { s1: 'ACGT'.repeat(10), s2: 'ACGA'.repeat(10) });
  assert.equal(long.table.head[0], 'Column');
  assert.match(long.note, /up to 24 residues/);
  const edge = run(tool('sequence-alignment'), { s1: 'ACGT'.repeat(50), s2: 'TGCA'.repeat(50) });
  assert.equal(MAX_RESIDUES, 200);
  assert.ok(edge.ok, edge.error);
  assert.ok(edge.out.table.rows.length <= 200);
  const t0 = performance.now();
  run(tool('sequence-alignment'), { s1: 'ACGT'.repeat(50), s2: 'TGCA'.repeat(50), mode: 'local' });
  assert.ok(performance.now() - t0 < 500);
  fails('sequence-alignment', { s1: `${'ACGT'.repeat(50)}A` }, /Sequence 1 has 201 residues; the limit is 200/);
});

test('alignment tool: invalid combinations return helpful errors', () => {
  fails('sequence-alignment', { matrix: 'blosum62' }, /BLOSUM62 scores amino acids/);
  fails('sequence-alignment', { match: '1', mismatch: '2' }, /match score must be higher/);
  fails('sequence-alignment', { match: '0' }, /greater than 0/);
  fails('sequence-alignment', { match: '' }, /Enter the match score/);
  fails('sequence-alignment', { mismatch: '' }, /Enter the mismatch score/);
  fails('sequence-alignment', { gap: '1' }, /at most 0/);
  fails('sequence-alignment', { s1: 'GATBACA' }, /Invalid character "B"/);
  fails('sequence-alignment', { s1: 'MKV*', type: 'protein' }, /stop symbols/);
  fails('sequence-alignment', { s2: '' }, /Sequence 2 is required/);
  assert.equal(run(tool('sequence-alignment'), { s1: 'MKVLA', s2: 'MKLLA', type: 'protein', matrix: 'blosum62', gap: '-4' }).ok, true);
  assert.equal(run(tool('sequence-alignment'), { s1: 'MKVLA', s2: 'MKLLA', type: 'protein', matrix: 'blosum62', gap: '-4', match: '', mismatch: '' }).ok, true); // simple scores are ignored
});

// ---- Thermal death time ----

test('D-value from survivor counts: 10⁶ → 10³ CFU/mL in 3 min is D = 1 min', () => {
  near(dFromCounts(1e6, 1e3, 3), 1);
  near(dFromCounts(1e6, 1e2, 8), 2);
  const out = calc('thermal-death-dzf');
  assert.equal(out.rows[0].label, 'D-value');
  near(out.rows[0].value, 1);
  near(value('thermal-death-dzf', {}, 'Log reduction achieved'), 3);
  near(value('thermal-death-dzf', {}, 'Death-rate constant'), Math.LN10, 1e-5);
  near(value('thermal-death-dzf', {}, 'Time for the target log reduction'), 12); // F = D × 12
  assert.equal(calc('thermal-death-dzf', { logred: '' }).rows.length, 3);
});

test('z-value: D falling tenfold over 10 °C gives z = 10 °C', () => {
  near(zFromD(10, 110, 1, 120), 10);
  near(zFromD(1, 120, 10, 110), 10); // order of the two points does not matter
  near(zFromD(4, 115, 1, 121), 6 / Math.log10(4), 1e-12);
  const z = calc('thermal-death-dzf', { mode: 'z' });
  assert.equal(z.rows[0].label, 'z-value');
  near(z.rows[0].value, 10, 1e-9);
  near(value('thermal-death-dzf', { mode: 'z' }, 'D-value at the reference'), 0.21); // D₁ was measured at 121.1 °C
  near(value('thermal-death-dzf', { mode: 'z', d1: '4', t1: '115', d2: '1', t2: '121', tref: '121' }, 'D-value at the reference'), 1, 1e-9);
});

test('holding time: the botulinum cook is 12 D, and F₀ is the same at any temperature', () => {
  const cook = { mode: 'time', d1: '0.21', t1: '121.1', z: '10', temp: '121.1', logred: '12' };
  near(value('thermal-death-dzf', cook, 'Holding time'), 2.52); // F₀ = 12 × 0.21 min
  near(value('thermal-death-dzf', { ...cook, temp: '111.1' }, 'Holding time'), 25.2); // D rises tenfold per 10 °C cooler
  near(value('thermal-death-dzf', { ...cook, temp: '131.1' }, 'Holding time'), 0.252);
  near(value('thermal-death-dzf', { ...cook, temp: '111.1' }, 'D-value at the process'), 2.1);
  for (const temp of ['100', '111.1', '121.1', '135']) near(value('thermal-death-dzf', { ...cook, temp }, 'Equivalent time'), 2.52, 1e-9);
  assert.equal(calc('thermal-death-dzf', { mode: 'time' }).rows[0].label, 'Holding time at the process temperature');
});

test('equivalent time: 10 min at 111.1 °C is 1 min at 121.1 °C, and 1 min at 131.1 °C is 10', () => {
  near(lethalRate(111.1, 121.1, 10), 0.1);
  near(lethalRate(131.1, 121.1, 10), 10);
  const equiv = { mode: 'equiv', t: '10', temp: '111.1', z: '10', tref: '121.1' };
  assert.equal(calc('thermal-death-dzf', equiv).rows[0].label, 'Equivalent time at the reference temperature');
  near(calc('thermal-death-dzf', equiv).rows[0].value, 1, 1e-9);
  near(value('thermal-death-dzf', { ...equiv, t: '1', temp: '131.1' }, 'Equivalent time'), 10, 1e-9);
  near(value('thermal-death-dzf', equiv, 'Lethal rate'), 0.1, 1e-9);
  near(value('thermal-death-dzf', { mode: 'equiv' }, 'Equivalent time'), 3 * 10 ** (-0.61), 1e-5); // 3 min at the default 115 °C
});

test('thermal death: invalid combinations return helpful errors', () => {
  fails('thermal-death-dzf', { nt: '1e6' }, /fewer than the initial count/);
  fails('thermal-death-dzf', { nt: '2e6' }, /fewer than the initial count/);
  fails('thermal-death-dzf', { t: '' }, /Enter the heating time/);
  fails('thermal-death-dzf', { mode: 'z', d2: '0.21' }, /must each differ/);
  fails('thermal-death-dzf', { mode: 'z', t2: '121.1' }, /must each differ/);
  fails('thermal-death-dzf', { mode: 'z', d2: '0.021' }, /D should fall as the temperature rises/);
  fails('thermal-death-dzf', { mode: 'time', z: '' }, /Enter the z-value/);
  fails('thermal-death-dzf', { mode: 'equiv', tref: '' }, /Enter the reference temperature/);
  fails('thermal-death-dzf', { z: '0.5', mode: 'equiv' }, /at least 1/);
  fails('thermal-death-dzf', { mode: 'z', d1: '1e6', t1: '199.9', d2: '1e-9', t2: '200' }, /too far apart/); // z ≈ 0.007 °C overflows the reference D
  assert.throws(() => lethalRate(200, 0, 1e-3), UserError);
});

// ---- Quadrat analysis ----

const COUNTS = 'Cynodon dactylon, 3, 2, 4, 3, 2\nCyperus rotundus, 6, 0, 8, 0, 4\nParthenium hysterophorus, 1, 1, 0, 1, 1';
const BASAL = 'Cynodon dactylon, 0.8\nCyperus rotundus, 0.5\nParthenium hysterophorus, 2.5';

test('quadrat statistics: density, frequency, abundance and the A/F classes (hand-worked example)', () => {
  const counts = parseQuadratCounts(COUNTS);
  assert.equal(counts.quadrats, 5);
  const { rows, totals } = analyseQuadrats(counts, 1);
  const [cynodon, cyperus, parthenium] = rows;
  assert.deepEqual([cynodon.density, cyperus.density, parthenium.density], [2.8, 3.6, 0.8]); // N ÷ (5 quadrats × 1 m²)
  assert.deepEqual([cynodon.frequency, cyperus.frequency, parthenium.frequency], [100, 60, 80]);
  assert.deepEqual([cynodon.abundance, cyperus.abundance, parthenium.abundance], [2.8, 6, 1]);
  near(cynodon.af, 0.028);
  near(cyperus.af, 0.1);
  near(parthenium.af, 0.0125);
  assert.deepEqual(rows.map((r) => r.pattern), ['Random', 'Contagious', 'Regular']);
  near(cynodon.rd, (100 * 14) / 36);
  near(cyperus.rf, 25);
  near(parthenium.ivi, (100 * 4) / 36 + (100 * 80) / 240); // without dominance
  near(rows.reduce((sum, r) => sum + r.ivi, 0), 200);
  assert.equal(totals.n, 36);
  near(totals.density, 7.2);
  near(totals.frequency, 240);
  near(analyseQuadrats(counts, 0.25).rows[0].density, 4 * 2.8); // a quarter-m² quadrat quadruples the density
});

test('importance value index adds relative dominance from basal area (maximum 300)', () => {
  const counts = parseQuadratCounts(COUNTS);
  const { rows } = analyseQuadrats(counts, 1, parseBasalAreas(BASAL, counts.species));
  near(rows[0].rdom, (100 * 14 * 0.8) / 30.2);
  near(rows[1].rdom, (100 * 18 * 0.5) / 30.2);
  near(rows[2].rdom, (100 * 4 * 2.5) / 30.2);
  near(rows[0].ivi, 117.6417, 1e-6);
  near(rows[1].ivi, 104.8013, 1e-6);
  near(rows[2].ivi, 77.5570, 1e-6);
  near(rows.reduce((sum, r) => sum + r.ivi, 0), 300);
  for (const key of ['rd', 'rf', 'rdom']) near(rows.reduce((sum, r) => sum + r[key], 0), 100);
});

test('A/F classes follow Whitford: below 0.025 regular, 0.025–0.05 random, above 0.05 contagious', () => {
  assert.equal(distributionPattern(0.0249), 'Regular');
  assert.equal(distributionPattern(0.025), 'Random');
  assert.equal(distributionPattern(0.05), 'Random');
  assert.equal(distributionPattern(0.0501), 'Contagious');
  assert.equal(distributionPattern(null), 'Not recorded');
});

test('quadrat tool: table, totals and the species with the highest IVI', () => {
  const out = calc('ecology-quadrat-ivi');
  assert.equal(out.rows[0].value, 'Cynodon dactylon');
  assert.match(out.rows[0].hint, /IVI 117\.6 out of 300/);
  assert.equal(value('ecology-quadrat-ivi', {}, 'Quadrats sampled'), 5);
  assert.equal(value('ecology-quadrat-ivi', {}, 'Total area sampled'), 5);
  assert.equal(value('ecology-quadrat-ivi', {}, 'Individuals counted'), 36);
  assert.equal(out.table.head.length, 10);
  assert.deepEqual(out.table.rows[0].slice(0, 6), ['Cynodon dactylon', 2.8, 100, 2.8, 0.028, 'Random']);
  const total = out.table.rows.at(-1);
  assert.deepEqual([total[0], total[1], total[2], total[6], total[7], total[8], total[9]], ['Total', 7.2, 240, 100, 100, 100, 300]);
  assert.ok(out.table.rows.every((r) => r.length === out.table.head.length));
});

test('quadrat tool: without basal areas the IVI is out of 200 and has no dominance column', () => {
  const out = calc('ecology-quadrat-ivi', { basal: '' });
  assert.ok(!out.table.head.includes('Relative dominance (%)'));
  assert.match(out.rows[0].hint, /out of 200/);
  assert.equal(out.rows[0].value, 'Cynodon dactylon'); // 80.6 against 75.0 for Cyperus
  assert.equal(out.table.rows.at(-1).at(-1), 200);
  const absent = calc('ecology-quadrat-ivi', { data: `${COUNTS}\nMarsilea, 0, 0, 0, 0, 0`, basal: '' });
  assert.deepEqual(absent.table.rows[3].slice(0, 6), ['Marsilea', 0, 0, 0, '—', 'Not recorded']);
  assert.equal(value('ecology-quadrat-ivi', { data: `${COUNTS}\nMarsilea, 0, 0, 0, 0, 0`, basal: '' }, 'Species recorded'), 3);
});

test('quadrat tool: invalid counts and basal areas return helpful errors', () => {
  fails('ecology-quadrat-ivi', { data: 'A, 1, 2, 3\nB, 1, 2' }, /"B" has 2 counts but "A" has 3/);
  fails('ecology-quadrat-ivi', { data: 'A, 1, 2\nA, 3, 4', basal: '' }, /"A" appears twice/);
  fails('ecology-quadrat-ivi', { data: 'A, 5', basal: '' }, /2 to 100 quadrats/);
  fails('ecology-quadrat-ivi', { data: 'A, 1, -2', basal: '' }, /Count for A/);
  fails('ecology-quadrat-ivi', { data: 'A, 1, x', basal: '' }, /Count for A: "x"/);
  fails('ecology-quadrat-ivi', { data: 'Only a name', basal: '' }, /Could not read/);
  fails('ecology-quadrat-ivi', { data: 'A, 0, 0\nB, 0, 0', basal: '' }, /Every count is zero/);
  fails('ecology-quadrat-ivi', { basal: 'Unknown species, 1' }, /not in the counts/);
  fails('ecology-quadrat-ivi', { basal: 'Cynodon dactylon, 0.8' }, /Add a basal area for "Cyperus rotundus"/);
  fails('ecology-quadrat-ivi', { basal: 'Cynodon dactylon, 0\nCyperus rotundus, 0\nParthenium hysterophorus, 0' }, /Every basal area is zero/);
  fails('ecology-quadrat-ivi', { area: '0' }, /greater than 0/);
  assert.throws(() => parseQuadratCounts(Array.from({ length: 61 }, (_, i) => `S${i}, 1, 2`).join('\n')), UserError);
  assert.equal(parseQuadratCounts('Poa, 1, 2,\r\nFestuca; 3; 4;').species[1].counts.length, 2); // trailing and semicolon separators
  assert.equal(parseBasalAreas('  ', parseQuadratCounts(COUNTS).species), null);
});
