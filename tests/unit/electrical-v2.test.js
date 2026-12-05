import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run } from '../../site/src/core/engine.js';
import { capacitorState, inductorEnergy } from '../../site/src/lib/electrical-v2.js';

const tools = await loadTools({ cats: ['electrical'], strict: true });
const get = (id) => tools.find((tool) => tool.id === id);
const out = (id, inputs = {}) => {
  const result = run(get(id), inputs);
  assert.equal(result.ok, true, `${id}: ${result.error}`);
  return result.out;
};
const value = (result, label) => result.rows.find((row) => row.label === label)?.value;
const near = (actual, expected, tolerance = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= tolerance * Math.max(1, Math.abs(expected)), `${actual} ≉ ${expected}`);

test('capacitor charge and energy match Q=CV and U=CV²/2', () => {
  const result = out('capacitor-charge-energy');
  near(value(result, 'Stored charge'), 0.0012);
  near(value(result, 'Stored energy'), 0.0072);
  assert.deepEqual(capacitorState(100, 12), { charge: 0.0012, energy: 0.0072 });
  assert.deepEqual(capacitorState(100, 0), { charge: 0, energy: 0 });
  assert.equal(run(get('capacitor-charge-energy'), { c: '0' }).ok, false);
});

test('inductor energy matches the magnetic energy relation', () => {
  const result = out('inductor-stored-energy');
  near(value(result, 'Stored magnetic energy'), 0.02);
  assert.equal(inductorEnergy(10, 2), 0.02);
  assert.equal(inductorEnergy(10, 0), 0);
  assert.equal(run(get('inductor-stored-energy'), { i: '-1' }).ok, false);
});

