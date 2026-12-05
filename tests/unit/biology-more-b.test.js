import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/biology-more-b.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run } from '../../site/src/core/engine.js';
import { microscope, stomatalIndex, percentChange, parsePoints, isotonic, potometer } from '../../site/src/lib/biology-practical.js';

const PRACTICAL = 'biology-practical-calculator';

const tool = (id) => {
  const found = tools.find((t) => t.id === id);
  assert.ok(found, `missing tool ${id}`);
  return found;
};
const calc = (values = {}) => {
  const r = run(tool(PRACTICAL), values);
  assert.ok(r.ok, `${PRACTICAL}: ${r.error}`);
  return r.out;
};
const value = (values, label) => {
  const found = calc(values).rows.find((r) => r.label.startsWith(label));
  assert.ok(found, `no row starting "${label}"`);
  return found.value;
};
const fails = (values, pattern) => {
  const r = run(tool(PRACTICAL), values);
  assert.equal(r.ok, false, `should reject ${JSON.stringify(values)}`);
  assert.match(r.error, pattern);
};
const near = (actual, expected, rel = 1e-9) => {
  assert.ok(Math.abs(actual - expected) <= rel * Math.max(Math.abs(expected), Number.MIN_VALUE), `${actual} ≉ ${expected}`);
};

test('the practical calculator sits in the Laboratory methods topic with a description of 140 characters or fewer', () => {
  const t = tool(PRACTICAL);
  assert.equal(t.group, 'Laboratory methods');
  assert.ok(CATEGORY_BY_ID.biology.topics.includes(t.group));
  assert.ok(t.desc.length <= 140);
  assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12);
});

test('microscope: 10× eyepiece and 40× objective give 400×, so a 12 mm drawing is a 30 µm (0.03 mm) specimen', () => {
  const m = microscope(10, 40, 12);
  assert.equal(m.total, 400);
  near(m.mm, 0.03);
  near(m.um, 30);
  const v = (label, extra = {}) => value({ topic: 'scope', ...extra }, label);
  assert.equal(v('Total magnification'), 400);
  near(v('Actual size of the specimen'), 30);
  near(v('Actual size in millimetres'), 0.03);
  assert.equal(calc({ topic: 'scope' }).rows[0].unit, '×');
  near(v('Actual size of the specimen', { eyepiece: '15', objective: '100', imageSize: '45' }), 30);
  assert.equal(v('Total magnification', { eyepiece: '15', objective: '100' }), 1500);
  near(v('Actual size of the specimen', { eyepiece: '10', objective: '10', imageSize: '5' }), 50);
});

test('microscope: the magnification, the image and the size must be positive', () => {
  fails({ topic: 'scope', eyepiece: '0' }, /greater than 0/);
  fails({ topic: 'scope', objective: '-40' }, /greater than 0/);
  fails({ topic: 'scope', imageSize: '0' }, /greater than 0/);
  fails({ topic: 'scope', objective: '' }, /required/);
});

test('stomatal index: 18 stomata among 62 other epidermal cells is 22.5%, and the field area gives the densities per mm²', () => {
  near(stomatalIndex(18, 62, null).index, 22.5);
  near(stomatalIndex(25, 75, null).index, 25);
  const v = (label, extra = {}) => value({ topic: 'stomata', ...extra }, label);
  near(v('Stomatal index'), 22.5);
  assert.equal(v('Cells counted'), 80);
  near(v('Stomatal frequency'), 112.5);
  near(v('Epidermal cell density'), 387.5);
  near(v('Stomatal frequency', { fieldArea: '0.25' }), 72);
  const noArea = calc({ topic: 'stomata', fieldArea: '' });
  assert.equal(noArea.rows.some((r) => r.label === 'Stomatal frequency'), false);
  assert.match(noArea.note, /area of the field of view/);
});

test('stomatal index: no stomata give 0%, no other cells give 100%, and an empty count is rejected', () => {
  assert.equal(stomatalIndex(0, 40, null).index, 0);
  assert.equal(stomatalIndex(7, 0, null).index, 100);
  fails({ topic: 'stomata', stomata: '0', epidermal: '0' }, /at least one stoma or epidermal cell/);
  fails({ topic: 'stomata', stomata: '2.5' }, /whole number/);
  fails({ topic: 'stomata', epidermal: '-1' }, /at least 0/);
  fails({ topic: 'stomata', fieldArea: '0' }, /greater than 0/);
});

test('osmosis: 5.0 g rising to 5.6 g is a 12% gain; a fall to 4.5 g is a 10% loss; no change is isotonic', () => {
  near(percentChange(5, 5.6), 12);
  near(percentChange(5, 4.5), -10);
  assert.equal(percentChange(5, 5), 0);
  const v = (label, extra = {}) => value({ topic: 'osmosis', series: '', ...extra }, label);
  near(v('Change in mass'), 12);
  assert.match(v('Gain or loss'), /^Gain.*hypotonic/);
  near(v('Difference in mass'), 0.6);
  near(v('Change in mass', { m1: '4.5' }), -10);
  assert.match(v('Gain or loss', { m1: '4.5' }), /^Loss.*hypertonic/);
  assert.match(v('Gain or loss', { m1: '5' }), /^No change.*isotonic/);
  assert.equal(calc({ topic: 'osmosis', series: '' }).table, null);
});

test('isotonic concentration: linear interpolation between the two concentrations that bracket zero', () => {
  near(isotonic(parsePoints('0, 10\n1, -10')).conc, 0.5);
  near(isotonic(parsePoints('0.1, 4\n0.2, -6')).conc, 0.14);
  near(isotonic([[0.4, 2.1], [0.6, -5.3]]).conc, 0.4 + (0.2 * 2.1) / 7.4);
  assert.deepEqual(isotonic(parsePoints('0.1, 5\n0.3, 0\n0.5, -5')), { conc: 0.3, from: 0.3, to: 0.3 });
  assert.equal(isotonic(parsePoints('0.1, 5\n0.2, 3')), null);
  assert.equal(isotonic(parsePoints('0.1, -5\n0.2, -3')), null);
  assert.equal(isotonic(parsePoints('0.1, 5')), null);
  near(isotonic(parsePoints('0, 5\n1, -5\n2, 5\n3, -5')).conc, 0.5);
  const iso = calc({ topic: 'osmosis' }).rows.find((r) => r.label === 'Isotonic concentration');
  near(iso.value, 0.4 + (0.2 * 2.1) / 7.4);
  assert.match(iso.hint, /from 0\.4 to 0\.6/);
});

test('osmosis series: lines are sorted, readings at one concentration are averaged, and bad lines are rejected', () => {
  assert.deepEqual(parsePoints('0.4, -4\n0.2, 6\n0.2, 2'), [[0.2, 4, 2], [0.4, -4, 1]]);
  assert.deepEqual(parsePoints('  \n0.5\t3\n\n1; -3  '), [[0.5, 3, 1], [1, -3, 1]]);
  near(isotonic(parsePoints('0.4, -4\n0.2, 6\n0.2, 2')).conc, 0.3);
  const table = calc({ topic: 'osmosis' }).table;
  assert.equal(table.rows.length, 6);
  assert.deepEqual(table.rows[0], [0, 14.2, 1]);
  fails({ topic: 'osmosis', series: '0.1, 5\n0.2' }, /Line 2: enter a concentration and a % change/);
  fails({ topic: 'osmosis', series: '0.1, 5, 7' }, /Line 1: enter a concentration and a % change/);
  fails({ topic: 'osmosis', series: '0.1, abc' }, /Line 1: "abc" is not a number/);
  fails({ topic: 'osmosis', series: Array.from({ length: 61 }, (_, i) => `${i}, ${i}`).join('\n') }, /at most 60 lines/);
  near(calc({ topic: 'osmosis', series: '0.1, 5\n0.2, -5' }).rows.at(-1).value, 0.15);
});

test('potometer: a bubble moving 24 mm in a 0.5 mm radius tube in 10 min takes up 18.85 mm³, 1.885 mm³ per minute', () => {
  const p = potometer(0.5, 24, 10, 20);
  near(p.volume, Math.PI * 0.25 * 24);
  near(p.rate, 1.8849555921538759);
  near(p.speed, 2.4);
  near(p.perLeaf, 0.0942477796);
  const v = (label, extra = {}) => value({ topic: 'potometer', ...extra }, label);
  assert.equal(v('Rate of water uptake'), 1.885);
  assert.equal(v('Water taken up'), 18.85);
  assert.equal(v('Speed of the bubble'), 2.4);
  assert.equal(v('Uptake per unit leaf area'), 0.09425);
  assert.equal(v('Rate of water uptake', { bubble: '30', minutes: '15' }), 1.571);
  assert.equal(v('Water taken up', { radius: '1', bubble: '10' }), 31.42);
  assert.equal(v('Rate of water uptake', { bubble: '0' }), 0);
});

test('potometer: the leaf area row appears only when a leaf area is given, and the radius and time must be positive', () => {
  assert.equal(calc({ topic: 'potometer', leafArea: '' }).rows.some((r) => r.label.startsWith('Uptake per unit')), false);
  assert.equal(value({ topic: 'potometer', leafArea: '40' }, 'Uptake per unit leaf area'), 0.04712);
  fails({ topic: 'potometer', radius: '0' }, /greater than 0/);
  fails({ topic: 'potometer', minutes: '0' }, /greater than 0/);
  fails({ topic: 'potometer', bubble: '-1' }, /at least 0/);
  fails({ topic: 'potometer', leafArea: '0' }, /greater than 0/);
});
