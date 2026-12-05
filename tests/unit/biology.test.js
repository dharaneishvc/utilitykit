import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run } from '../../site/src/core/engine.js';
import { parseGenotype, cross, productRule } from '../../site/src/lib/biology-genetics.js';
import { cleanSeq, translate, seqMw, proteinEpsilon } from '../../site/src/lib/biology-seq.js';
import { diversityIndices, exponentialPopulation, logisticPopulation } from '../../site/src/lib/biology-ecology.js';

const tools = await loadTools({ cats: ['biology'], strict: true });
const get = (id) => {
  const tool = tools.find((entry) => entry.id === id);
  assert.ok(tool, `missing biology tool: ${id}`);
  return tool;
};
const result = (id, values) => {
  const output = run(get(id), values);
  assert.ok(output.ok, `${id} failed: ${output.error}`);
  return output.out;
};
const rows = (id, values) => result(id, values).rows;
const close = (actual, expected, tolerance = 1e-6) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≉ ${expected}`);
};

test('Mendelian monohybrid cross reproduces the 1:2:1 genotype and 3:1 phenotype ratios', () => {
  const out = result('mendelian-cross', { p1: 'Aa', p2: 'Aa' });
  assert.deepEqual(out.table.rows, [['A', 'AA', 'Aa'], ['a', 'Aa', 'aa']]);
  assert.match(out.note, /Aa 2\/4, AA 1\/4, aa 1\/4/);
  assert.match(out.note, /A_ 3\/4, aa 1\/4/);
  assert.deepEqual(result('mendelian-cross', { p1: 'AA', p2: 'aa' }).table.rows, [['A', 'Aa', 'Aa'], ['A', 'Aa', 'Aa']]);
});

test('independent assortment uses the product rule for a dihybrid offspring', () => {
  const found = rows('inheritance-probability', { p1: 'AaBb', p2: 'AaBb', target: 'AaBb' });
  close(found[0].value, 25);
  assert.equal(found[1].value, '4/16');
  const carrier = rows('inheritance-probability', { p1: 'Aa', p2: 'Aa', target: 'A_' });
  close(carrier[0].value, 75);
});

test('Hardy–Weinberg frequencies sum to one for p = 0.6', () => {
  const found = rows('hardy-weinberg', { p: '0.6' });
  close(found[2].value, 36);
  close(found[3].value, 48);
  close(found[4].value, 16);
  close(found.slice(2).reduce((sum, row) => sum + row.value, 0), 100);
});

test('DNA sequence analyzer reports counts, GC fraction and strand complements', () => {
  const found = rows('dna-sequence-analysis', { sequence: '>sample\nATGCN' });
  close(found.find((row) => row.label === 'GC content').value, 50);
  assert.equal(found.find((row) => row.label === 'Complement (same direction)').value, 'TACGN');
  assert.equal(found.find((row) => row.label === 'Reverse complement').value, 'NGCAT');
});

test('standard genetic code translates ATG-GCT-TAA to Met-Ala-stop', () => {
  const out = result('codon-translator', { sequence: 'ATGGCTTAA' });
  assert.equal(out.rows[0].value, 'MA*');
  assert.deepEqual(out.table.rows, [['ATG', 'M'], ['GCT', 'A'], ['TAA', 'Stop']]);
});

test('Wallace rule and protein sequence reference values', () => {
  const tm = rows('primer-melting-temperature', { sequence: 'ATGCATGCATGCATGCATGC' });
  close(tm[0].value, 60);
  const protein = rows('protein-sequence-properties', { sequence: 'WY' });
  close(protein[0].value, 367.40448, 1e-5);
  assert.equal(protein[1].value, 6990);
  close(seqMw('WY', 'protein'), 367.40448, 1e-5);
  assert.equal(proteinEpsilon(1, 1, 0), 6990);
});

test('hemocytometer and plate-count calculations use standard chamber and dilution factors', () => {
  const cells = rows('hemocytometer-cell-count', { live: '80', dead: '20', dilution: '2' });
  close(cells[0].value, 1.6e6);
  close(cells[1].value, 2e6);
  close(cells[2].value, 80);
  const cfu = rows('cfu-per-ml-calculator', { colonies: '150', dilution: '1e-5', volume: '0.1' });
  close(cfu[0].value, 1.5e8);
});

test('exponential/logistic population and Shannon diversity textbook cases', () => {
  close(exponentialPopulation(100, 0.1, Math.LN2 / 0.1), 200, 1e-10);
  const logistic = logisticPopulation(100, 1000, 0.2, 0);
  close(logistic.population, 100);
  close(logistic.growthRate, 18);
  const indices = diversityIndices([['A', 1], ['B', 1], ['C', 1]]);
  close(indices.shannon, Math.log(3));
  close(indices.simpson, 2 / 3);
  close(indices.evenness, 1);
  const diversity = rows('shannon-diversity-index', { data: 'A 1\nB 1\nC 1' });
  close(diversity[0].value, Math.log(3));
});

test('Michaelis–Menten reference: substrate concentration equal to Km gives half Vmax', () => {
  const found = rows('michaelis-menten-kinetics', { s: '2', km: '2', vmax: '100' });
  close(found[0].value, 50);
  close(found[1].value, 50);
  assert.equal(rows('michaelis-menten-kinetics', { s: '0', km: '2', vmax: '100' })[0].value, 0);
});

test('biology helpers reject malformed sequences and genotype combinations cleanly', () => {
  assert.throws(() => cleanSeq('ATBX', 'dna'));
  assert.equal(translate('ATG', 0).protein, 'M');
  assert.throws(() => parseGenotype('AaAb'));
  const p1 = parseGenotype('Aa');
  const p2 = parseGenotype('Aa');
  assert.equal(productRule(p1, p2, parseGenotype('A_', 'Target', { wildcard: true })).num, 3);
  assert.equal(cross(p1, p2).total, 4);
});

test('invalid biological inputs return user errors instead of invalid outputs', () => {
  assert.equal(run(get('mendelian-cross'), { p1: 'Aa', p2: 'Bb' }).ok, false);
  assert.equal(run(get('inheritance-probability'), { p1: 'Aa', p2: 'Aa', target: 'Bb' }).ok, false);
  assert.equal(run(get('logistic-population-growth'), { n0: '1000', capacity: '100', rate: '0.2', time: '10' }).ok, false);
  assert.equal(run(get('shannon-diversity-index'), { data: 'A -1' }).ok, false);
});
