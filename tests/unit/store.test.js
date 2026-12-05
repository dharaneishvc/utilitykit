import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, sanitize, sanitizeSaved, MAX_RECENT, MAX_FAV, MAX_SAVED } from '../../site/src/ui/store.js';

const memory = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m };
};

test('sanitize drops corrupt, hostile and unknown data', () => {
  const empty = { fav: [], recent: [], settings: {} };
  for (const raw of [null, '', '{', 'null', '[]', '42', '"x"']) assert.deepEqual(sanitize(raw), empty);
  const s = sanitize(JSON.stringify({
    fav: ['bmi', 'bmi', 7, '<img src=x>', '../x', 'a'.repeat(81), 'emi-calculator'],
    recent: 'bmi',
    settings: { theme: 'dark', dp: 4, grouping: 'xx', extra: 1, __proto__: { polluted: true } },
    __proto__: { polluted: true },
  }));
  assert.deepEqual(s, { fav: ['bmi', 'emi-calculator'], recent: [], settings: { theme: 'dark' } });
  assert.equal({}.polluted, undefined);
  assert.deepEqual(sanitize('{"settings":{"__proto__":{"dp":"2"}}}').settings, {});
});

test('favourites toggle, persist and survive a reload', () => {
  const mem = memory();
  const a = createStore(mem);
  assert.equal(a.toggleFav('bmi'), true);
  assert.equal(a.toggleFav('emi-calculator'), true);
  assert.equal(a.toggleFav('bad id!'), false);
  assert.deepEqual(createStore(mem).fav, ['emi-calculator', 'bmi']);
  assert.equal(a.toggleFav('bmi'), false);
  assert.deepEqual(createStore(mem).fav, ['emi-calculator']);
  a.fav.push('mutated');
  assert.deepEqual(a.fav, ['emi-calculator']);
});

test('recents are most-recent-first, unique and capped', () => {
  const s = createStore(memory());
  for (let i = 0; i < MAX_RECENT + 3; i++) s.visit(`t${i}`);
  s.visit('t5');
  assert.equal(s.recent.length, MAX_RECENT);
  assert.equal(s.recent[0], 't5');
  assert.equal(new Set(s.recent).size, MAX_RECENT);
  const f = createStore(memory());
  for (let i = 0; i < MAX_FAV + 5; i++) f.toggleFav(`f${i}`);
  assert.equal(f.fav.length, MAX_FAV);
});

test('settings accept only known values; clear removes everything', () => {
  const mem = memory();
  const s = createStore(mem);
  s.setSetting('dp', '2');
  s.setSetting('dp', '5');
  s.setSetting('theme', 'neon');
  s.setSetting('constructor', 'x');
  assert.deepEqual(createStore(mem).settings, { dp: '2' });
  s.toggleFav('bmi');
  s.clear();
  assert.deepEqual([s.fav, s.recent, s.settings], [[], [], {}]);
  assert.equal(mem.m.size, 0);
});

test('blocked, full or missing storage keeps working in memory', (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  const boom = () => { throw new Error('SecurityError'); };
  for (const st of [null, { getItem: boom, setItem: boom, removeItem: boom }]) {
    const s = createStore(st);
    assert.equal(s.toggleFav('bmi'), true);
    s.visit('bmi');
    s.setSetting('theme', 'dark');
    assert.deepEqual([s.fav, s.recent, s.settings], [['bmi'], ['bmi'], { theme: 'dark' }]);
    s.clear();
    assert.deepEqual(s.fav, []);
  }
  assert.ok(warn.mock.callCount() > 0, 'blocked storage is reported');
});

test('a stale tab does not restore data cleared by another tab', () => {
  const mem = memory();
  const first = createStore(mem);
  first.toggleFav('bmi');
  first.visit('bmi');
  first.setSetting('theme', 'dark');
  const second = createStore(mem);
  assert.equal(second.isFav('bmi'), true);

  assert.equal(first.clear(), true);
  second.visit('emi-calculator');
  assert.deepEqual([second.fav, second.recent, second.settings], [[], ['emi-calculator'], {}]);
  assert.deepEqual(first.recent, ['emi-calculator']);
});

test('saved results keep the newest first, replace the same inputs and are capped', () => {
  const s = createStore(memory());
  assert.equal(s.saveResult({ id: 'emi-calculator', q: 'p=100', s: 'EMI: 10' }), true);
  assert.equal(s.saveResult({ id: 'bmi', q: '', s: 'BMI: 22' }), true);
  assert.equal(s.saveResult({ id: 'emi-calculator', q: 'p=100', s: 'EMI: 11' }), true);
  assert.deepEqual(s.saved.map((e) => [e.id, e.s]), [['emi-calculator', 'EMI: 11'], ['bmi', 'BMI: 22']]);
  assert.ok(s.saved.every((e) => e.t > 0));
  s.removeSaved('bmi', '');
  assert.deepEqual(s.saved.map((e) => e.id), ['emi-calculator']);
  for (let i = 0; i < MAX_SAVED + 5; i++) s.saveResult({ id: 'bmi', q: `h=${i}`, s: '' });
  assert.equal(s.saved.length, MAX_SAVED);
  assert.equal(s.saved[0].q, `h=${MAX_SAVED + 4}`);
});

test('saved results reject hostile entries and survive a reload, separately from the first key', () => {
  const mem = memory({ 'utilitykit:v1': JSON.stringify({ fav: ['bmi'] }) });
  const s = createStore(mem);
  assert.equal(s.saveResult({ id: '../x', q: '', s: '' }), false);
  assert.equal(s.saveResult({ id: 'bmi', q: 'x'.repeat(2000), s: '' }), false);
  assert.equal(s.saveResult({ id: 'bmi', q: 'h=170', s: 'y'.repeat(500) }), true);
  const again = createStore(mem);
  assert.equal(again.saved.length, 1);
  assert.equal(again.saved[0].s.length, 200);
  assert.deepEqual(again.fav, ['bmi']);
  assert.deepEqual(sanitizeSaved([{ id: 'a', q: '', t: 'x' }, null, 5, { id: 'a', q: '' }]), [{ id: 'a', q: '', s: '', t: 0 }]);
  assert.deepEqual(sanitizeSaved('nope'), []);
});

test('backup export and restore round-trip, and a foreign file is refused', () => {
  const a = createStore(memory());
  a.toggleFav('bmi');
  a.visit('emi-calculator');
  a.setSetting('theme', 'dark');
  a.saveResult({ id: 'bmi', q: 'h=170', s: 'BMI: 22' });
  const backup = JSON.parse(JSON.stringify(a.exportData()));
  assert.equal(backup.app, 'UtilityKit');
  assert.ok(!Number.isNaN(Date.parse(backup.exported)));

  const b = createStore(memory());
  assert.deepEqual(b.importData(backup), { fav: 1, saved: 1 });
  assert.deepEqual([b.fav, b.recent, b.settings], [['bmi'], ['emi-calculator'], { theme: 'dark' }]);
  assert.equal(b.saved[0].s, 'BMI: 22');
  for (const bad of [null, {}, [], 'x', { app: 'Other', version: 1 }, { app: 'UtilityKit', version: 2 }]) assert.equal(b.importData(bad), null);
  assert.deepEqual(b.fav, ['bmi']);

  const hostile = createStore(memory());
  hostile.importData({ app: 'UtilityKit', version: 1, fav: ['<x>', 'ok'], settings: { theme: 'neon', dp: '2' }, saved: [{ id: 'bad id', q: '' }, { id: 'good', q: 'a=1', s: 'S' }] });
  assert.deepEqual([hostile.fav, hostile.settings, hostile.saved.map((e) => e.id)], [['ok'], { dp: '2' }, ['good']]);
});

test('clear removes saved results too', () => {
  const mem = memory();
  const s = createStore(mem);
  s.saveResult({ id: 'bmi', q: '', s: '' });
  s.toggleFav('bmi');
  assert.equal(s.clear(), true);
  assert.equal(mem.m.size, 0);
  assert.deepEqual(s.saved, []);
});
