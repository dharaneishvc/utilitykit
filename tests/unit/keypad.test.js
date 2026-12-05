import { test } from 'node:test';
import assert from 'node:assert/strict';
import { press, evalText, equals, resultText, MAX_LENGTH } from '../../site/src/lib/keypad.js';

/** Type a sequence of keys (an "=" key evaluates) and return the final state and last value. */
function type(keys, ctx = {}) {
  let state = { text: '', fresh: false };
  let value;
  for (const k of Array.isArray(keys) ? keys : [...keys]) {
    if (k === '=') {
      const r = equals(state, ctx);
      if (r.state) { state = r.state; value = r.entry.value; }
    } else state = press(state, k);
  }
  return { ...state, value };
}

test('digits, brackets and operators build the text and "=" evaluates it', () => {
  assert.equal(type('12×(3+4)=').value, 84);
  assert.equal(type('12×(3+4)=').text, '84');
  assert.equal(type('2×(3+4').text, '2×(3+4');
  assert.equal(evalText('2×(3+4').value, 14);
  assert.equal(type('0.1+0.2=').value, 0.3);
  assert.equal(type('2^10=').value, 1024);
  assert.equal(type('5!=').value, 120);
});

test('operators replace each other, a sign may follow × ÷ ^ and a leading operator is ignored', () => {
  assert.equal(type('5+×3').text, '5×3');
  assert.equal(type('5×−3=').value, -15);
  assert.equal(type('5×−+3').text, '5+3');
  assert.equal(type('+').text, '');
  assert.equal(type('−5+3=').value, -2);
  assert.equal(type('(+').text, '(');
  assert.equal(type('(−2)').text, '(−2)');
});

test('decimals and leading zeros are tidied', () => {
  assert.equal(type('.5').text, '0.5');
  assert.equal(type('1..2').text, '1.2');
  assert.equal(type('005').text, '5');
  assert.equal(type('0.05').text, '0.05');
  assert.equal(type('2+.5').text, '2+0.5');
});

test('closing brackets and postfix keys only apply where they make sense', () => {
  assert.equal(type(')').text, '');
  assert.equal(type('(2))').text, '(2)');
  assert.equal(type('%').text, '');
  assert.equal(type('(%').text, '(');
  assert.equal(type('7%').text, '7%');
  assert.equal(type('3²').text, '3^2');
  assert.equal(type(['4', '1/x', '=']).value, 0.25);
  assert.equal(type(['3', '²', '=']).value, 9);
});

test('percent works like a phone calculator after + and − and divides by 100 elsewhere', () => {
  assert.equal(evalText('200+10%').value, 220);
  assert.equal(evalText('200−10%').value, 180);
  assert.equal(evalText('200+50+10%').value, 275);
  assert.equal(evalText('50×10%').value, 5);
  assert.equal(evalText('10%').value, 0.1);
  assert.equal(evalText('−5%').value, -0.05);
});

test('after "=", a digit starts over and an operator carries on from the result', () => {
  assert.equal(type('2+3=×4=').value, 20);
  assert.equal(type('2+3=7').text, '7');
  assert.equal(type('2+3=').fresh, true);
  assert.equal(type('2+3=(').text, '(');
  assert.equal(type(['2', '+', '3', '=', '±']).text, '−5');
});

test('Ans, memory, constants and function names never merge into one word', () => {
  assert.equal(evalText('Ans×2', { ans: 10 }).value, 20);
  assert.equal(evalText('M+5', { mem: 3 }).value, 8);
  assert.equal(type(['π', '2']).text, 'π×2');
  assert.equal(type(['2', 'e']).text, '2×e');
  assert.equal(type(['2', 'π']).text, '2π');
  assert.equal(type(['e', 'sin(']).text, 'e×sin(');
  assert.equal(type(['Ans', '.']).text, 'Ans×0.');
  assert.equal(type(['3', '(']).text, '3×(');
  assert.ok(Math.abs(evalText('2π').value - 6.28318530718) < 1e-9);
});

test('functions follow the angle mode and bracket automatically', () => {
  assert.equal(evalText('sin(30)', { angle: 'deg' }).value, 0.5);
  assert.equal(evalText('sin(π÷2)', { angle: 'rad' }).value, 1);
  assert.equal(evalText('sqrt(16)').value, 4);
  assert.equal(evalText('ln(e)').value, 1);
  assert.equal(evalText('log(1000)').value, 3);
  assert.equal(evalText('sin(90').value, 1);
  assert.equal(evalText('atan(1)', { angle: 'deg' }).value, 45);
});

test('backspace removes a whole function name or Ans, and clears a result', () => {
  assert.equal(type(['2', '+', 'sin(', '⌫']).text, '2+');
  assert.equal(type(['Ans', '+', '⌫', '⌫']).text, '');
  assert.equal(type(['5', '+', 'Ans', '⌫']).text, '5+');
  assert.equal(type('123⌫').text, '12');
  assert.equal(type('12+3=⌫').text, '');
  assert.equal(type(['1', '2', 'AC']).text, '');
});

test('± toggles the sign of the last number', () => {
  assert.equal(type(['5', '±']).text, '−5');
  assert.equal(type(['5', '±', '±']).text, '5');
  assert.equal(type(['3', '+', '5', '±']).text, '3+−5');
  assert.equal(evalText(type(['3', '+', '5', '±']).text).value, -2);
  assert.equal(type(['3', '−', '5', '±']).text, '3−−5');
  assert.equal(evalText('3−−5').value, 8);
  assert.equal(type(['3', '+', '5', '±', '±']).text, '3+5');
  assert.equal(type(['±']).text, '−');
  assert.equal(type(['(', '±']).text, '(−');
});

test('dangling operators are ignored, and problems give a message instead of a result', () => {
  assert.equal(evalText('5+').value, 5);
  assert.equal(evalText('5×(').value, 5);
  assert.equal(evalText('sin(').empty, true);
  assert.equal(evalText('').empty, true);
  const zero = evalText('1÷0');
  assert.equal(zero.ok, false);
  assert.match(zero.error, /divide by zero/);
  assert.equal(evalText('sqrt(−4)').ok, false);
  assert.equal(evalText('2^1e999').ok, false);
  assert.deepEqual(equals({ text: '', fresh: false }, {}), { error: '' });
  assert.equal(equals({ text: '1÷0', fresh: false }, {}).error.length > 0, true);
});

test('long input stops growing and results keep a sign the keypad understands', () => {
  let s = { text: '', fresh: false };
  for (let i = 0; i < MAX_LENGTH + 40; i++) s = press(s, '7');
  assert.equal(s.text.length, MAX_LENGTH);
  assert.equal(resultText(-1.5), '−1.5');
  assert.equal(type('2−5=').text, '−3');
  assert.equal(type('2−5=+4=').value, 1);
  assert.equal(evalText(resultText(1e-7)).value, 1e-7);
  assert.equal(evalText(resultText(1e21)).value, 1e21);
});
