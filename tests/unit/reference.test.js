import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { ELEMENTS } from '../../site/src/lib/reference-elements.js';
import { toRoman } from '../../site/src/tools/numbers-tables.js';
import { awgDiameter } from '../../site/src/tools/electrical-tables.js';

const tools = await loadTools({ cats: ['math', 'numbers', 'physics', 'chemistry', 'biology', 'science', 'engineering', 'electrical', 'health', 'languages', 'humanities', 'cs'], strict: true });
const rowsOf = (id) => {
  const t = tools.find((x) => x.id === id);
  assert.ok(t, `missing ${id}`);
  return typeof t.rows === 'function' ? t.rows() : t.rows;
};
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≉ ${b}`);

test('elements: 118 entries with correct positions and categories', () => {
  assert.equal(ELEMENTS.length, 118);
  const by = Object.fromEntries(ELEMENTS.map((e) => [e.symbol, e]));
  assert.deepEqual([by.Fe.z, by.Fe.weight, by.Fe.group, by.Fe.period, by.Fe.block], [26, 55.845, 8, 4, 'd']);
  assert.deepEqual([by.He.group, by.He.block, by.He.category], [18, 's', 'Noble gas']);
  assert.deepEqual([by.B.group, by.Al.group, by.Hf.group, by.Rn.group, by.Og.group], [13, 13, 4, 18, 18]);
  assert.deepEqual([by.La.group, by.La.block, by.Lu.category, by.U.category], [null, 'f', 'Lanthanide', 'Actinide']);
  assert.equal(by.Cl.category, 'Halogen');
  assert.equal(by.Na.category, 'Alkali metal');
  assert.equal(by.Si.category, 'Metalloid');
  assert.equal(by.Tc.weightText, '[98]');
  assert.equal(by.Og.z, 118);
  const groups = ELEMENTS.filter((e) => e.period === 4).map((e) => e.group);
  assert.deepEqual(groups, Array.from({ length: 18 }, (_, i) => i + 1));
});

test('log table matches log10', () => {
  const rows = rowsOf('log-table');
  assert.equal(rows.length, 90);
  assert.equal(rows[0][1], '0000');
  assert.equal(rows.find((r) => r[0] === '23')[6], '3711');
  assert.equal(rows.find((r) => r[0] === '99')[10], '9996');
});

test('trig table values and infinities', () => {
  const rows = rowsOf('trig-table');
  assert.equal(rows.length, 91);
  assert.deepEqual(rows[30].slice(2, 5), ['0.5000', '0.8660', '0.5774']);
  assert.equal(rows[45][4], '1.0000');
  assert.equal(rows[90][4], '∞');
  assert.equal(rows[0][5], '∞');
});

test('roman numerals', () => {
  assert.equal(toRoman(4), 'IV');
  assert.equal(toRoman(1994), 'MCMXCIV');
  assert.equal(toRoman(3999), 'MMMCMXCIX');
  assert.deepEqual(rowsOf('roman-numeral-chart').find((r) => r[0] === 49), [49, 'XLIX']);
});

test('AWG diameters', () => {
  near(awgDiameter(36), 0.127);
  near(awgDiameter(-3), 11.684, 1e-4);
  near(awgDiameter(10), 2.588, 1e-3);
  const rows = rowsOf('awg-table');
  assert.equal(rows[0][0], '0000');
  assert.equal(rows.length, 44);
  near(rows.find((r) => r[0] === '12')[3], 3.3088, 1e-3);
});

test('codes, threads and charts', () => {
  assert.equal(rowsOf('ascii-table')[65][4], 'A');
  const m10 = rowsOf('metric-thread-table').find((r) => r[0] === 'M10');
  assert.deepEqual(m10.slice(0, 3), ['M10', 1.5, 8.5]);
  const bmi = rowsOf('bmi-chart').find((r) => r[0] === 170);
  assert.equal(bmi[3], '53.5–72.3 kg');
  assert.equal(rowsOf('squares-cubes-roots')[11][1], 144);
  assert.equal(rowsOf('multiplication-chart')[6][7], 49);
  assert.equal(rowsOf('si-prefixes').length, 24);
  assert.equal(rowsOf('resistor-e-series').find((r) => r[0] === 'E12')[3], '1.0, 1.2, 1.5, 1.8, 2.2, 2.7, 3.3, 3.9, 4.7, 5.6, 6.8, 8.2');
});
