import { test } from 'node:test';
import assert from 'node:assert/strict';
import { translate, hasDevanagari } from '../../site/src/core/hindi.js';
import { calcAnswer } from '../../site/src/core/search.js';
import { run } from '../../site/src/core/engine.js';
import math from '../../site/src/tools/math.js';

test('Hindi words become the English words tools are indexed under', () => {
  assert.equal(translate('प्रतिशत कैलकुलेटर'), 'percentage calculator');
  assert.equal(translate('सरल ब्याज'), 'simple interest');
  assert.equal(translate('क्षेत्रफल'), 'area');
  assert.equal(translate('आयु'), 'age');
});

test('digits and units in Hindi become a conversion query', () => {
  assert.equal(translate('५ फुट से सेमी'), '5 feet to cm');
  assert.equal(translate('2.5 किलोमीटर से मील'), '2.5 km to mile');
});

test('plural endings, joiners, chandrabindu and nukta spellings find the same word', () => {
  assert.equal(translate('घंटे'), 'hour');
  assert.equal(translate('दिनों'), 'day');
  assert.equal(translate('ऊँचाई'), 'height');
  assert.equal(translate('ऊंचाई'), 'height');
  assert.equal(translate('चौड़ाई'), 'width');
  assert.equal(translate('तनख़्वाह'), 'salary');
  assert.equal(translate('कर्ज़'), 'loan');
});

test('Latin words pass through, unknown Hindi words are dropped, punctuation is trimmed', () => {
  assert.equal(translate('emi कैलकुलेटर'), 'emi calculator');
  assert.equal(translate('xyz अज्ञातशब्द'), 'xyz');
  assert.equal(translate('"ब्याज",'), 'interest');
  assert.equal(translate(''), '');
  assert.ok(hasDevanagari('ब्याज') && !hasDevanagari('interest'));
});

test('calcAnswer evaluates typed arithmetic and percentage phrases', () => {
  assert.equal(calcAnswer('12*3+4').value, 40);
  assert.equal(calcAnswer('(45 × 12) ÷ 3').value, 180);
  assert.equal(calcAnswer('2^10').value, 1024);
  assert.equal(calcAnswer('15% of 240').value, 36);
  assert.equal(calcAnswer('what is 20 percent of 500').value, 100);
  assert.equal(calcAnswer('30% off 2000').value, 1400);
  assert.equal(calcAnswer('१२*३').value, 36);
});

test('calcAnswer answers "what percent", "out of" and "increase by" phrases', () => {
  for (const q of ['what percent is 30 of 120', 'What percentage is 30 of 120?', '30 is what percent of 120', '30 out of 120 percentage', '30 out of 120 as a percent', '30 out of 120%']) {
    const a = calcAnswer(q.replace('?', ''));
    assert.equal(a.value, 25, q);
    assert.equal(a.unit, '%', q);
  }
  assert.equal(calcAnswer('450 out of 500 percentage').value, 90);
  assert.equal(calcAnswer('1.5 lakh is what percent of 6 lakh').value, 25);
  assert.equal(calcAnswer('increase 5000 by 12%').value, 5600);
  assert.equal(calcAnswer('Decrease 800 by 15 percent').value, 680);
  assert.equal(calcAnswer('increase 5000 by 12%').unit, undefined);
});

test('the expression handed to the Basic calculator gives the same answer', () => {
  const basic = math.find((t) => t.id === 'basic-calculator');
  for (const q of ['12*3+4', '15% of 240', '30% off 2000', '2^10', 'what percent is 30 of 120', '450 out of 500 percentage', 'increase 5000 by 12%', 'decrease 800 by 15%']) {
    const { value, expr } = calcAnswer(q);
    const r = run(basic, { expr });
    assert.ok(r.ok, `${q}: ${r.error}`);
    assert.ok(Math.abs(r.out.rows[0].value - value) < 1e-9, `${q} → ${expr}`);
  }
});

test('calcAnswer ignores plain words, plain numbers, dates and unit conversions', () => {
  for (const q of ['emi', '12345', '2024-12-31', '31/12/2024', '5 ft to cm', 'gst 18%', '', '1/0', '()']) assert.equal(calcAnswer(q), null, q);
  for (const q of ['what percent is 30 of 0', '5 out of 8', 'what percent', 'increase 5000 by', 'increase by 12%', 'what percent is of 120']) assert.equal(calcAnswer(q), null, q);
});
