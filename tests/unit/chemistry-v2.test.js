import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run } from '../../site/src/core/engine.js';

const tools = await loadTools({ cats: ['chemistry'], strict: true });
const get = (id) => {
  const tool = tools.find((entry) => entry.id === id);
  assert.ok(tool, `missing chemistry tool: ${id}`);
  return tool;
};
const rows = (id, values) => {
  const result = run(get(id), values);
  assert.ok(result.ok, `${id} failed: ${result.error}`);
  return result.out.rows;
};
const close = (actual, expected, tolerance = 1e-6) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≉ ${expected}`);
};

test('gas collected over water corrects Dalton pressure and uses the ideal gas law', () => {
  const result = rows('gas-collected-over-water', {
    ptotal: '101.325', pwater: '3.169', v: '0.5', t: '298.15', mm: '32',
  });
  close(result[0].value, 98.156, 1e-12);
  close(result[1].value, 0.01979784, 1e-8);
  close(result[3].value, result[1].value * 32, 1e-12);
  assert.equal(run(get('gas-collected-over-water'), { ptotal: '10', pwater: '10' }).ok, false);
});

test('Henderson–Hasselbalch equation matches the acetate buffer reference', () => {
  const result = rows('buffer-ph', { ph: '4.76', pka: '4.76', base: '0.2', acid: '0.1' });
  close(result.find((row) => row.label === 'pH').value, 4.76 + Math.log10(2));
});

test('AgCl solubility matches the textbook Ksp approximation', () => {
  const result = rows('ksp-solubility', { x: '1', y: '1', given: 'ksp', ksp: '1.8e-10', ca: '0', cb: '0' });
  close(result.find((row) => row.label === 'Molar solubility s').value, Math.sqrt(1.8e-10), 1e-10);
});

test('molar mass retains standard atomic-weight reference values', () => {
  close(rows('molar-mass', { formula: 'H2SO4' })[0].value, 98.072, 1e-9);
});
