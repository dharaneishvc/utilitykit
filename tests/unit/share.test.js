import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeInputs, buildMessage, summaryLine } from '../../site/src/core/share.js';
import { N, S, C, T, TA } from '../../site/src/lib/inputs.js';

const tool = {
  name: 'EMI calculator',
  inputs: [N('p', 'Loan amount', 2500000, { unit: '₹' }), N('r', 'Interest rate', 8.5, { unit: '%' }), S('mode', 'Type', [['fixed', 'Fixed rate'], ['float', 'Floating']]), C('adv', 'Pay in advance'), T('note', 'Note', ''), TA('list', 'Items', 'a\nb')],
};

test('describeInputs lists typed values with their units and select labels', () => {
  const s = describeInputs(tool, { p: '25,00,000', r: '8.5', mode: 'float', adv: '', note: '', list: 'a\nb' });
  assert.equal(s, 'Loan amount 25,00,000 ₹ · Interest rate 8.5 % · Type Floating · Items a / b');
});

test('describeInputs names ticked checkboxes, skips blanks and shortens long text', () => {
  assert.equal(describeInputs(tool, { p: '', r: '', mode: 'fixed', adv: '1', note: '', list: '' }), 'Type Fixed rate · Pay in advance');
  const long = describeInputs(tool, { list: 'x'.repeat(200) });
  assert.ok(long.length < 60 && long.endsWith('…'));
});

test('summaryLine adds a colon unless the label already ends with one', () => {
  assert.equal(summaryLine({ label: 'Monthly EMI', value: 21695.58, fmt: 'money' }).startsWith('Monthly EMI: '), true);
  assert.equal(summaryLine({ label: '5 ft =', value: 'x', unit: 'cm' }), '5 ft = x cm');
});

test('buildMessage joins title, inputs, results and the link, and caps long result lists', () => {
  const rows = Array.from({ length: 11 }, (_, i) => ({ label: `Row ${i + 1}`, value: String(i + 1) }));
  const m = buildMessage({ title: 'EMI calculator', inputs: 'Loan amount 100', rows, url: 'https://x.test/#/t/emi' });
  const lines = m.split('\n');
  assert.equal(lines[0], 'EMI calculator');
  assert.equal(lines[1], 'Loan amount 100');
  assert.ok(m.includes('Row 8: 8') && !m.includes('Row 9'));
  assert.ok(m.includes('…and 3 more'));
  assert.equal(lines.at(-1), 'UtilityKit: https://x.test/#/t/emi');
  assert.equal(buildMessage({ title: 'T', rows: [] }), 'T\n\nUtilityKit');
});
