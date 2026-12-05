import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWakeLock } from '../../site/src/ui/wake.js';

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A page and Wake Lock API whose request timing can be controlled. */
function setup({ visible = true } = {}) {
  const handlers = new Set();
  const doc = {
    visibilityState: visible ? 'visible' : 'hidden',
    addEventListener: (type, fn) => { if (type === 'visibilitychange') handlers.add(fn); },
    removeEventListener: (type, fn) => { if (type === 'visibilitychange') handlers.delete(fn); },
  };
  const sentinels = [];
  const waiting = [];
  const state = { mode: 'now' };
  const nav = {
    wakeLock: {
      async request(type) {
        assert.equal(type, 'screen');
        if (state.mode === 'refuse') throw new DOMException('Not allowed', 'NotAllowedError');
        const listeners = [];
        const sentinel = {
          released: false,
          addEventListener: (_, fn) => listeners.push(fn),
          async release() {
            if (sentinel.released) return;
            sentinel.released = true;
            for (const fn of listeners) fn();
          },
        };
        sentinels.push(sentinel);
        if (state.mode === 'defer') await new Promise((resolve) => waiting.push(resolve));
        return sentinel;
      },
    },
  };
  return {
    nav, doc, sentinels, state,
    flush: () => waiting.splice(0).forEach((resolve) => resolve()),
    visibility(next) { doc.visibilityState = next; for (const fn of handlers) fn(); },
    listeners: () => handlers.size,
  };
}

test('without Wake Lock support it does nothing and never throws', () => {
  for (const nav of [undefined, {}, { wakeLock: {} }]) {
    const wake = createWakeLock(nav, { addEventListener() {}, removeEventListener() {} });
    assert.equal(wake.supported, false);
    wake.set(true);
    wake.set(false);
    assert.equal(wake.active, false);
  }
});

test('it holds the lock while wanted and releases it when switched off', async () => {
  const f = setup();
  const wake = createWakeLock(f.nav, f.doc);
  assert.equal(wake.supported, true);
  wake.set(true);
  await tick();
  assert.equal(wake.active, true);
  assert.equal(f.sentinels.length, 1);
  wake.set(true); // already on
  assert.equal(f.sentinels.length, 1);
  wake.set(false);
  assert.equal(wake.active, false);
  assert.equal(f.sentinels[0].released, true);
  assert.equal(f.listeners(), 0);
  wake.set(false);
  assert.equal(f.sentinels.length, 1);
});

test('after the browser drops the lock for a hidden page it is taken again on return', async () => {
  const f = setup();
  const wake = createWakeLock(f.nav, f.doc);
  wake.set(true);
  await tick();
  f.visibility('hidden');
  await f.sentinels[0].release(); // what the browser does
  assert.equal(wake.active, false);
  f.visibility('visible');
  await tick();
  assert.equal(f.sentinels.length, 2);
  assert.equal(wake.active, true);
  wake.set(false);
  f.visibility('hidden');
  f.visibility('visible');
  await tick();
  assert.equal(f.sentinels.length, 2, 'no request after it was switched off');
});

test('a hidden page does not ask, and a refusal is silent and retried when the page returns', async () => {
  const f = setup({ visible: false });
  const wake = createWakeLock(f.nav, f.doc);
  wake.set(true);
  await tick();
  assert.equal(f.sentinels.length, 0);
  f.state.mode = 'refuse';
  f.visibility('visible');
  await tick();
  assert.equal(wake.active, false);
  f.state.mode = 'now';
  f.visibility('hidden');
  f.visibility('visible');
  await tick();
  assert.equal(wake.active, true);
});

test('switching off while a request is in flight releases it as soon as it resolves', async () => {
  const f = setup();
  f.state.mode = 'defer';
  const wake = createWakeLock(f.nav, f.doc);
  wake.set(true);
  wake.set(false);
  f.flush();
  await tick();
  assert.equal(wake.active, false);
  assert.equal(f.sentinels[0].released, true);
});

test('rapid toggling never leaves more than one lock held', async () => {
  const f = setup();
  f.state.mode = 'defer';
  const wake = createWakeLock(f.nav, f.doc);
  wake.set(true);
  wake.set(false);
  wake.set(true);
  f.flush();
  await tick();
  assert.equal(f.sentinels.length, 1);
  assert.equal(f.sentinels[0].released, false);
  assert.equal(wake.active, true);
});
