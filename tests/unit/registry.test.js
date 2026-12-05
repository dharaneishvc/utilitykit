// Generic contract + edge-case fuzz tests applied to EVERY tool.
// Limit to some categories with: UK_CATS=finance,business node --test tests/unit/registry.test.js
// Or to specific pack modules (tools/<pack>.js) with: UK_PACKS=cs-theory,cs-systems node --test tests/unit/registry.test.js

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools, validateTool } from '../../site/src/registry.js';
import { CATEGORIES } from '../../site/src/categories.js';
import { run, defaults, options } from '../../site/src/core/engine.js';
import { units, convert, toBase, fromBase } from '../../site/src/core/units.js';

const cats = process.env.UK_CATS ? process.env.UK_CATS.split(',') : CATEGORIES.map((c) => c.id);
const packs = (process.env.UK_PACKS || '').split(',').filter(Boolean);
const tools = packs.length
  ? (await Promise.all(packs.map((p) => import(`../../site/src/tools/${p}.js`)))).flatMap((m, i) => m.default.map((t) => Object.assign(t, { cat: packs[i] })))
  : await loadTools({ cats, strict: true });

const NUM_CANDIDATES = [0, 1, -1, 0.5, 2, 7, 100, 1e6, -1e6, 1e9, 1e-9];
const TEXT_CANDIDATES = ['', ' ', 'abc', '0', '-1', '1, 2, 3', '😀 १२३ தமிழ்', 'x'.repeat(2000), '<b>&amp;</b>',
  // Names that exist on every object: a lookup table keyed by user text must not treat them as entries.
  '__proto__', 'constructor', 'toString', 'hasOwnProperty', 'constructor, 1, 2\n__proto__ 3 4\ntoString = 5', 'a=__proto__ b=constructor'];
const DATE_CANDIDATES = ['1900-01-01', '2000-02-29', '2024-12-31', '2100-12-31', '', '2023-02-29', '2024-13-01', 'not-a-date'];

function numberCases(input) {
  const xs = [...NUM_CANDIDATES];
  for (const k of ['min', 'max', 'gt', 'lt']) if (input[k] != null) xs.push(input[k], input[k] + 1, input[k] - 1);
  return [...new Set(xs)];
}

function casesFor(input) {
  switch (input.type) {
    case 'number': case 'int': return [...numberCases(input), '', 'abc', '1/0', 'NaN', 'Infinity', '1e309',
      // Formats people paste: NBSP, zero-width space, native digits, Unicode minus, hex, separators, units and percent.
      '\u00a05', '5\u200b', '٥', '१,००,०००', '+5', '.5', '5.', '--5', '0x10', '1_000', '1e3', '(5)', '5%', '5 lakh', '1,5', '−5', '-0'].map(String);
    case 'select': return [...options(input).map((o) => o.value), '', '__invalid_option__'];
    case 'checkbox': return ['1', ''];
    case 'date': return DATE_CANDIDATES;
    case 'time': return ['00:00', '12:30', '23:59', '', '24:00', '12:60', 'not-a-time'];
    case 'color': return ['#000000', '#ffffff', '#3366cc'];
    default: return TEXT_CANDIDATES;
  }
}

function assertOutput(tool, out, ctx) {
  assert.ok(Array.isArray(out.rows), `${tool.id}: rows must be an array (${ctx})`);
  for (const r of out.rows) {
    assert.equal(typeof r.label, 'string', `${tool.id}: row label must be a string (${ctx})`);
    assert.ok(['number', 'string'].includes(typeof r.value), `${tool.id}: row "${r.label}" value must be number|string (${ctx})`);
    if (typeof r.value === 'number') assert.ok(Number.isFinite(r.value), `${tool.id}: row "${r.label}" must be finite (${ctx})`);
    if (typeof r.value === 'string') assert.ok(!/\b(NaN|undefined|null)\b|\[object/.test(r.value), `${tool.id}: row "${r.label}" = "${r.value}" (${ctx})`);
  }
  if (out.table) {
    assert.ok(Array.isArray(out.table.head) && Array.isArray(out.table.rows), `${tool.id}: table needs head + rows`);
    for (const row of out.table.rows) {
      assert.equal(row.length, out.table.head.length, `${tool.id}: table row width (${ctx})`);
      for (const c of row) {
        if (typeof c === 'number') assert.ok(Number.isFinite(c), `${tool.id}: table cell ${c} (${ctx})`);
        else assert.equal(typeof c, 'string', `${tool.id}: table cell type (${ctx})`);
      }
    }
  }
}

test('registry loads with no duplicate ids and valid schemas', () => {
  assert.ok(tools.length > 0 || packs.length);
  if (packs.length) {
    for (const t of tools) assert.deepEqual(validateTool(t), [], t.id);
    assert.equal(new Set(tools.map((t) => t.id)).size, tools.length, 'duplicate tool id in the packs');
  }
});

test('descriptions are crisp (140 characters or fewer) and keywords are non-empty strings', () => {
  for (const t of tools) {
    assert.ok(t.desc.length <= 140, `${t.id}: description is ${t.desc.length} characters (140 max)`);
    for (const k of t.keywords || []) assert.ok(typeof k === 'string' && k.trim(), `${t.id}: empty keyword`);
  }
});

for (const tool of tools) {
  if (tool.type === 'calc') {
    test(`calc ${tool.cat}/${tool.id}: defaults produce a valid result`, () => {
      const r = run(tool, defaults(tool));
      assert.ok(r.ok, `${tool.id} defaults failed: ${r.error}`);
      assert.ok(r.out.rows.length > 0 || r.out.table, `${tool.id}: defaults produced no output`);
      assertOutput(tool, r.out, 'defaults');
    });

    test(`calc ${tool.cat}/${tool.id}: edge-case fuzz never crashes`, () => {
      const base = defaults(tool);
      for (const input of tool.inputs || []) {
        for (const v of casesFor(input)) {
          const ctx = `${input.id}=${JSON.stringify(v.length > 40 ? v.slice(0, 40) + '…' : v)}`;
          const t0 = performance.now();
          let r;
          try {
            r = run(tool, { ...base, [input.id]: v });
          } catch (e) {
            assert.fail(`${tool.id} threw ${e.name}: ${e.message} (${ctx})`);
          }
          const ms = performance.now() - t0;
          assert.ok(ms < 500, `${tool.id} too slow: ${ms.toFixed(0)}ms (${ctx})`);
          if (r.ok) assertOutput(tool, r.out, ctx);
          else assert.equal(typeof r.error, 'string');
        }
      }
    });
  }

  if (tool.type === 'units') {
    test(`units ${tool.cat}/${tool.id}: every unit round-trips`, () => {
      const list = units(tool);
      for (const u of list) {
        for (const x of [1, 123.456, -7.5]) {
          const back = fromBase(u, toBase(u, x));
          assert.ok(Math.abs(back - x) <= 1e-9 * Math.max(1, Math.abs(x)), `${tool.id}/${u.id}: ${x} → ${back}`);
        }
        const y = convert(tool, 1, u.id, list[0].id);
        assert.ok(Number.isFinite(y), `${tool.id}/${u.id} → ${list[0].id} not finite`);
      }
      for (const k of ['from', 'to']) if (tool[k]) assert.ok(list.some((u) => u.id === tool[k]), `${tool.id}: default ${k} "${tool[k]}" missing`);
    });
  }

  if (tool.type === 'table') {
    test(`table ${tool.cat}/${tool.id}: rows match head`, () => {
      const rows = typeof tool.rows === 'function' ? tool.rows() : tool.rows;
      assert.ok(rows.length > 0, `${tool.id}: no rows`);
      for (const r of rows) assert.equal(r.length, tool.head.length, `${tool.id}: row ${JSON.stringify(r)}`);
    });
  }
}
