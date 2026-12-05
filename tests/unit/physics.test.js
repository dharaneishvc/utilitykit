import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run } from '../../site/src/core/engine.js';
import { C, H, N_A, K_B, R, G, humanDuration } from '../../site/src/lib/physics-core.js';

const tools = await loadTools({ cats: ['physics'], strict: true });
const tool = (id) => tools.find((t) => t.id === id);
const out = (id, v) => {
  const r = run(tool(id), v);
  assert.ok(r.ok, `${id} failed: ${r.error}`);
  return r.out.rows ?? r.out;
};
const val = (id, v, i = 0) => out(id, v).filter(Boolean)[i].value;
const close = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} ≉ ${b}`);

test('CODATA constants', () => {
  assert.equal(C, 299792458);
  assert.equal(H, 6.62607015e-34);
  assert.equal(N_A * K_B, R);
  close(R, 8.314462618);
  assert.equal(G, 6.6743e-11);
});

test('solver: speed, distance, time in every direction', () => {
  close(val('speed-distance-time', { find: 'v', v: '', d: '150', t: '2.5' }), 60);
  close(val('speed-distance-time', { find: 'd', v: '60', d: '', t: '2.5' }), 150);
  close(val('speed-distance-time', { find: 't', v: '60', d: '150', t: '' }), 2.5);
});

test('solver rejects missing or impossible inputs', () => {
  assert.equal(run(tool('speed-distance-time'), { find: 'v', d: '', t: '2' }).ok, false);
  assert.equal(run(tool('speed-distance-time'), { find: 'v', d: '100', t: '0' }).ok, false);
  // sin θ2 > 1: total internal reflection
  assert.equal(run(tool('snells-law'), { find: 't2', t1: '80', n1: '1.5', n2: '1' }).ok, false);
});

test('SUVAT from u, a, t', () => {
  const rows = out('suvat-calculator', { s: '', u: '5', v: '', a: '2', t: '10' });
  const by = Object.fromEntries(rows.map((r) => [r.label, r.value]));
  close(by['Displacement s'], 150);
  close(by['Final velocity v'], 25);
});

test('energy, pendulum and gravity', () => {
  close(val('kinetic-energy', { find: 'ke', m: '1000', v: '20' }), 200000);
  close(val('kinetic-energy', { find: 'v', ke: '200000', m: '1000' }), 20);
  close(val('pendulum-period', { find: 't', l: '1' }), 2 * Math.PI * Math.sqrt(1 / 9.80665));
  close(val('gravitational-force', { find: 'f', m1: '5.9722e24', m2: '7.342e22', r: '384400000' }), 1.982e20, 1e-3);
  close(val('escape-velocity', {}), 11.186, 1e-3);
});

test('optics, gases and modern physics', () => {
  close(val('snells-law', { find: 't2', t1: '30', n1: '1', n2: '1.333' }), (Math.asin(0.5 / 1.333) * 180) / Math.PI);
  close(val('critical-angle', { n1: '1.5', n2: '1' }), (Math.asin(1 / 1.5) * 180) / Math.PI);
  close(val('ideal-gas-law', { find: 'v', p: '101.325', n: '1', t: '273.15' }), 22.414, 1e-4);
  close(val('mass-energy-equivalence', { find: 'e', m: '1' }), C * C);
  close(val('half-life-decay', { find: 'n', n0: '100', t: '10', th: '5' }), 25);
  close(val('carbon-dating', { mode: 'age', pct: '25' }), 11460);
});

test('humanDuration', () => {
  assert.equal(humanDuration(30), '30 s');
  assert.equal(humanDuration(Infinity), '—');
});
