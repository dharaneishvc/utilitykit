import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run } from '../../site/src/core/engine.js';
import { convert } from '../../site/src/core/units.js';
import { ELEMENTS, findElement } from '../../site/src/lib/chemistry-elements.js';
import { parseFormula, molarMass, balance, hillFormula } from '../../site/src/lib/chemistry-formula.js';
import { configStrings } from '../../site/src/lib/chemistry-structure.js';

const tools = await loadTools({ cats: ['chemistry'], strict: true });
const tool = (id) => tools.find((t) => t.id === id);
const rows = (id, v) => {
  const r = run(tool(id), v);
  assert.ok(r.ok, `${id} failed: ${r.error}`);
  return r.out.rows ?? r.out;
};
const close = (a, b, tol = 1e-3) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`);

test('element table has all 118 elements in order', () => {
  assert.equal(ELEMENTS.length, 118);
  ELEMENTS.forEach((e, i) => assert.equal(e.z, i + 1));
  assert.equal(findElement('iron').symbol, 'Fe');
  assert.equal(findElement('79').symbol, 'Au');
  assert.equal(findElement('aluminum').symbol, 'Al');
});

test('formula parser: nesting, hydrates, charges', () => {
  const ca = parseFormula('Ca3(PO4)2').counts;
  assert.deepEqual([ca.get('Ca'), ca.get('P'), ca.get('O')], [3, 2, 8]);
  const k = parseFormula('K4[Fe(CN)6]').counts;
  assert.deepEqual([k.get('K'), k.get('Fe'), k.get('C'), k.get('N')], [4, 1, 6, 6]);
  assert.equal(parseFormula('SO4^2-').charge, -2);
  assert.equal(parseFormula('NH4+').counts.get('H'), 4);
  assert.equal(parseFormula('Fe3+').charge, 3);
  assert.throws(() => parseFormula('Xx2'));
  assert.throws(() => parseFormula('Ca(OH'));
});

test('molar masses (IUPAC abridged weights)', () => {
  close(molarMass('H2O'), 18.015);
  close(molarMass('C6H12O6'), 180.156);
  close(molarMass('Ca3(PO4)2'), 310.174);
  close(molarMass('CuSO4·5H2O'), 249.677);
  close(molarMass('CuSO4.5H2O'), 249.677);
  assert.equal(hillFormula(parseFormula('C2H5OH').counts), 'C2H6O');
});

test('equation balancer', () => {
  assert.deepEqual(balance('C3H8 + O2 = CO2 + H2O').coefs, [1, 5, 3, 4]);
  assert.deepEqual(balance('KMnO4 + HCl = KCl + MnCl2 + H2O + Cl2').coefs, [2, 16, 2, 2, 8, 5]);
  assert.deepEqual(balance('MnO4- + Fe2+ + H+ = Mn2+ + Fe3+ + H2O').coefs, [1, 5, 8, 1, 5, 4]);
  assert.throws(() => balance('H2 + O2 = H2O + H2O2'));
  assert.throws(() => balance('NaCl = KBr'));
  assert.equal(run(tool('equation-balancer'), { eq: 'H2O' }).ok, false);
});

test('electron configurations with exceptions', () => {
  assert.equal(configStrings(26).short, '[Ar] 4s² 3d⁶');
  assert.equal(configStrings(24).short, '[Ar] 4s¹ 3d⁵');
  assert.equal(configStrings(29).short, '[Ar] 4s¹ 3d¹⁰');
  assert.equal(configStrings(46).short, '[Kr] 4d¹⁰');
  assert.ok(configStrings(64).short.includes('4f⁷') && configStrings(64).short.includes('5d¹'));
  assert.ok(configStrings(103).short.includes('7p¹'));
  assert.equal(configStrings(1).full, '1s¹');
});

test('oxidation numbers', () => {
  const st = (id, v) => rows(id, v).map((r) => r.value).join(' ');
  assert.equal(st('oxidation-number', { formula: 'Cr2O7^2-' }), '+6 −2');
  assert.equal(st('oxidation-number', { formula: 'KMnO4' }), '+1 +7 −2');
  assert.equal(st('oxidation-number', { formula: 'NaH' }), '+1 −1');
  assert.equal(st('oxidation-number', { formula: 'Fe3O4' }), '+8/3 −2');
});

test('tools: stoichiometry and solutions', () => {
  const lr = rows('limiting-reagent', { eq: 'H2 + O2 = H2O', masses: 'H2 = 10\nO2 = 64' });
  assert.equal(lr[0].value, 'O2');
  close(lr[2].value, 72.06, 0.01);
  const ef = rows('empirical-formula', {});
  assert.equal(ef[0].value, 'CH2O');
  assert.equal(ef[1].value, 'C6H12O6');
  close(rows('dilution-calculator', { find: 'v1', c1: '2', c2: '0.5', v2: '200' })[0].value, 50);
  close(rows('ph-calculator', { given: 'h', x: '1e-3' })[0].value, 3, 1e-9);
  close(rows('nernst-equation', { e0: '1.10', n: '2', t: '298.15', q: '0.01' })[0].value, 1.1592, 1e-4);
  close(convert(tool('ppm-converter'), 500, 'ppm', 'pct'), 0.05, 1e-12);
  close(convert(tool('ppm-converter'), 1, 'ppm', 'ppb'), 1000, 1e-9);
});
