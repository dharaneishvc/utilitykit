import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { CHOICES } from '../../site/src/ui/store.js';

const source = readFileSync(new URL('../../site/src/boot.js', import.meta.url), 'utf8');

/** Run the pre-paint script against a fake page whose storage holds `stored`. */
function boot(stored, { blocked = false } = {}) {
  const dataset = {};
  const localStorage = {
    getItem(key) {
      if (blocked) throw new Error('SecurityError');
      return key === 'utilitykit:v1' ? stored : null;
    },
  };
  runInNewContext(source, { localStorage, document: { documentElement: { dataset } } });
  return dataset;
}

test('a saved theme and text size are applied before the app loads', () => {
  assert.deepEqual(boot(JSON.stringify({ settings: { theme: 'dark', size: 'xlarge' } })), { theme: 'dark', size: 'xlarge' });
  assert.deepEqual(boot(JSON.stringify({ settings: { theme: 'light', size: 'large' } })), { theme: 'light', size: 'large' });
});

test('it accepts exactly the values the store accepts, and leaves defaults alone', () => {
  const applied = (key) => CHOICES[key].filter((value) => boot(JSON.stringify({ settings: { [key]: value } }))[key] === value);
  assert.deepEqual(applied('theme'), ['light', 'dark']);
  assert.deepEqual(applied('size'), ['large', 'xlarge']);
  assert.ok(CHOICES.theme.includes('system') && CHOICES.size.includes('normal'));
});

test('missing, corrupt, hostile or blocked storage changes nothing and never throws', () => {
  for (const stored of [null, '', '{', 'null', '[]', '{"settings":null}', '{"settings":{"theme":"<img>","size":"huge"}}', '{"settings":{"theme":{"toString":1}}}']) {
    assert.deepEqual(boot(stored), {}, String(stored));
  }
  assert.deepEqual(boot('{}', { blocked: true }), {});
});

/** Run the pre-paint script at `pathname` and return the address it rewrote the page to, or null. */
function open(pathname, { hash = '', search = '' } = {}) {
  const calls = [];
  runInNewContext(source, {
    localStorage: { getItem: () => null },
    document: { documentElement: { dataset: {} } },
    location: { pathname, hash, search },
    history: { replaceState: (...args) => calls.push(args[2]) },
  });
  return calls[0] ?? null;
}

test("a tool's own page opens the app on that tool, and a subject's page on that subject", () => {
  assert.equal(open('/utilitykit/emi-calculator'), '/utilitykit/#/t/emi-calculator');
  assert.equal(open('/utilitykit/emi-calculator.html'), '/utilitykit/#/t/emi-calculator');
  assert.equal(open('/utilitykit/subject-finance'), '/utilitykit/#/c/finance');
  assert.equal(open('/emi-calculator', { search: '?ref=wa' }), '/?ref=wa#/t/emi-calculator');
  assert.equal(open('/utilitykit/ph-calculator'), '/utilitykit/#/t/ph-calculator');
});

test('the home page, the installed app, a saved route and unrelated addresses are left alone', () => {
  for (const path of ['/utilitykit/', '/', '/utilitykit/index.html', '/utilitykit/404.html', '/C:/site/index.html', '/utilitykit/assets/', '/UTILITYKIT/Emi']) {
    assert.equal(open(path), null, path);
  }
  assert.equal(open('/utilitykit/emi-calculator', { hash: '#/t/emi-calculator?p=1' }), null);
});
