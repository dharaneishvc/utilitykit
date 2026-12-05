import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../site/assets/app.css', import.meta.url), 'utf8');
const vars = (block) => Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*([^;]+?)\s*(?:!important)?;/g)].map((m) => [m[1], m[2]]));
const palette = [...css.matchAll(/(--[\w-]+): light-dark\(([^,]+), ([^)]+)\);/g)].map(([, name, light, dark]) => ({ name, light, dark }));
const fallback = css.slice(css.indexOf('@supports not (color: light-dark'));

test('the palette has a fallback for browsers without light-dark()', () => {
  assert.ok(palette.length >= 12);
  const light = vars(fallback.match(/\n {2}:root \{([^}]*)\}/)[1]);
  const darkSystem = vars(fallback.match(/:root:not\(\[data-theme='light'\]\) \{([^}]*)\}/)[1]);
  const darkChosen = vars(fallback.match(/\[data-theme='dark'\] \{([^}]*)\}/)[1]);
  for (const { name, light: l, dark: d } of palette) {
    assert.equal(light[name], l, `${name} (light)`);
    assert.equal(darkSystem[name], d, `${name} (dark, system)`);
    assert.equal(darkChosen[name], d, `${name} (dark, chosen)`);
  }
  for (const set of [light, darkSystem, darkChosen]) assert.equal(Object.keys(set).length, palette.length);
});

test('light-dark() is used only for the palette, so no rule lacks a fallback', () => {
  const rest = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/--[\w-]+: light-dark\([^)]*\);/g, '').replace('@supports not (color: light-dark(#000, #fff))', '');
  assert.ok(!rest.includes('light-dark('));
});

test('hover styles apply only where hovering exists, so touch screens never stick', () => {
  const hovers = css.split('\n').filter((line) => line.includes(':hover'));
  assert.ok(hovers.length >= 5);
  for (const line of hovers) assert.ok(line.includes('@media (hover: hover)'), line);
});

test('printing always uses the light palette', () => {
  const print = css.slice(css.indexOf('@media print {')).match(/:root \{([^}]*)\}/)[1];
  const forced = vars(print);
  for (const { name } of palette) assert.ok(forced[name], `${name} is not reset for print`);
  assert.equal([...print.matchAll(/!important/g)].length, palette.length);
});

test('form text is at least 16px so iOS does not zoom on focus', () => {
  const rules = css.split('}').filter((rule) => /(^|[\s,{])(input|select|textarea)\b/.test(rule.split('{')[0]) && /font-size/.test(rule));
  for (const rule of rules) assert.ok(!/font-size:\s*(?:\.\d+|0\.\d+)rem|font-size:\s*(?:[0-9]|1[0-5])px/.test(rule), rule);
});
