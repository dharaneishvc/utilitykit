import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run } from '../../site/src/core/engine.js';
import { convert } from '../../site/src/core/units.js';
import { indianWords, internationalWords, hindiWords, tamilWords, wordsToNumber } from '../../site/src/lib/numbers-words.js';
import { transliterate, itransToDevanagari, devanagariToItrans } from '../../site/src/lib/numbers-script.js';
import { nestedRepeat } from '../../site/src/lib/numbers-regex.js';

const tools = await loadTools({ cats: ['numbers', 'text', 'languages', 'cs'], strict: true });
const tool = (id) => tools.find((t) => t.id === id) ?? assert.fail(`missing tool ${id}`);
const val = (id, raw, label) => {
  const r = run(tool(id), raw);
  assert.ok(r.ok, `${id}: ${r.error}`);
  const row = label == null ? r.out.rows[0] : r.out.rows.find((x) => x.label.startsWith(label));
  assert.ok(row, `${id}: no row "${label}"`);
  return String(row.value);
};
const err = (id, raw) => assert.equal(run(tool(id), raw).ok, false, `${id} should reject ${JSON.stringify(raw)}`);

test('number to words: Indian and international systems', () => {
  assert.equal(val('number-to-words-indian', { n: '12,34,56,789.50' }),
    'Twelve crore thirty-four lakh fifty-six thousand seven hundred eighty-nine point five');
  assert.equal(indianWords(100000000000000n), 'one crore crore');
  assert.equal(internationalWords(1234567n), 'one million two hundred thirty-four thousand five hundred sixty-seven');
  assert.equal(val('number-to-words-international', { n: '1000000000' }), 'One billion');
  assert.equal(val('cheque-amount-writer', { n: '125050.50' }), 'Rupees One Lakh Twenty Five Thousand Fifty And Fifty Paise Only');
  err('number-to-words-indian', { n: 'abc' });
});

test('number to words: a decimal comma is rejected, never read as thousands; native digits are exact', () => {
  for (const n of ['1,5', '12,50', '0,500', '1,2,3']) err('number-to-words-indian', { n });
  err('cheque-amount-writer', { n: '1,50' });
  assert.equal(val('number-to-words-indian', { n: '१,२५,०००' }), val('number-to-words-indian', { n: '1,25,000' }));
  assert.equal(val('number-to-words-international', { n: '१२३४५६७८९०१२३४५६७८९०' }), val('number-to-words-international', { n: '12345678901234567890' }));
});

test('number to words: Hindi and Tamil', () => {
  assert.equal(hindiWords(123456n), 'एक लाख तेईस हज़ार चार सौ छप्पन');
  assert.equal(hindiWords(99n), 'निन्यानबे');
  assert.equal(hindiWords(45n), 'पैंतालीस');
  assert.equal(tamilWords(150000n), 'ஒரு லட்சத்து ஐம்பதாயிரம்');
  assert.equal(tamilWords(100n), 'நூறு');
  assert.equal(val('number-to-words-indian-languages', { n: '123456' }, 'Hindi'), 'एक लाख तेईस हज़ार चार सौ छप्पन');
});

test('find and replace refuses a pattern that repeats a repeating group, which would freeze the browser', () => {
  for (const bad of ['(a+)+$', '(a*)*', '(a+)*b', '(\\w+\\s?)+$', '((a+))+', '(x+x+)+y', '(?:a+){2,}', '(a|b+)+']) assert.equal(nestedRepeat(bad), true, bad);
  for (const fine of ['\\d+', '(\\d+)-(\\d+)', '[a-z]+@[a-z]+\\.com', '(foo|bar)+', '(ab)*', 'colou?r', '(\\d{3})+', '[(]+', '\\(a+\\)+', '(a+)(b+)', '(a+)?', '^(?:\\d+\\.)?\\d+$']) assert.equal(nestedRepeat(fine), false, fine);
  const t0 = performance.now();
  const r = run(tool('find-and-replace'), { text: `${'a'.repeat(40)}!`, find: '(a+)+$', re: '1' });
  assert.equal(r.ok, false);
  assert.match(r.error, /repeats a group that already repeats/);
  assert.ok(performance.now() - t0 < 100, 'refused at once, without running the pattern');
  assert.equal(val('find-and-replace', { text: 'aaa bbb', find: '(a+)', rep: '<$1>', re: '1' }, 'Result'), '<aaa> bbb');
  assert.equal(val('find-and-replace', { text: 'x (a+)+ y', find: '(a+)+', rep: 'X' }, 'Result'), 'x X y'); // plain text mode takes it literally
});

test('words to number parser', () => {
  assert.equal(val('words-to-number', { w: 'one crore twenty-five lakh fifty thousand and five' }, 'Plain'), '12550005');
  assert.equal(val('words-to-number', { w: 'two point five lakh crore' }, 'Plain'), '2500000000000');
  assert.equal(val('words-to-number', { w: 'three million four hundred and two' }, 'Plain'), '3000402');
  assert.equal(String(wordsToNumber('nineteen hundred').int), '1900');
  err('words-to-number', { w: 'banana' });
  // Names every object inherits are not number words.
  for (const w of ['constructor', '__proto__', 'toString', 'seven point constructor', 'one hasOwnProperty']) err('words-to-number', { w });
});

test('number formats, bases and numerals', () => {
  assert.equal(val('indian-international-comma', { n: '1234567890.25' }), '1,23,45,67,890.25');
  assert.equal(val('number-base-converter', { v: 'FF', from: '16', to: '2' }), '11111111');
  assert.equal(val('number-base-converter', { v: '777', from: '8', to: '10' }), '511');
  err('number-base-converter', { v: '2', from: '2', to: '10' });
  assert.equal(val('roman-numerals', { v: '1994' }), 'MCMXCIV');
  assert.equal(val('roman-numerals', { v: 'MMXXVI' }, 'Number'), '2026');
  err('roman-numerals', { v: 'IIII' });
  assert.equal(val('ancient-numerals', { n: '2026' }, 'Sexagesimal'), '33,46');
  assert.equal(val('ancient-numerals', { n: '2026' }, 'Mayan places'), '5 . 1 . 6');
  assert.equal(val('indian-digits', { text: 'Pin 110001', to: 'devanagari' }), 'Pin ११०००१');
  assert.equal(val('ordinal-numbers', { n: '112' }), '112th');
  assert.equal(val('ordinal-numbers', { n: '23' }), '23rd');
});

test('fractions, rounding and significant figures', () => {
  assert.equal(val('fraction-decimal-percent', { v: '1/6' }, 'Decimal'), '0.1(6)');
  assert.equal(val('fraction-decimal-percent', { v: '37.5%' }, 'Fraction'), '3/8');
  assert.equal(val('repeating-decimal-to-fraction', { a: '0.1', b: '6' }), '1/6');
  assert.equal(val('repeating-decimal-to-fraction', { a: '0', b: '142857' }), '1/7');
  assert.equal(val('mixed-improper-fraction', { v: '2 3/4' }), '11/4');
  assert.equal(val('rounding-modes', { x: '2.5', dp: '0', mode: 'half-even' }), '2');
  assert.equal(val('rounding-modes', { x: '3.5', dp: '0', mode: 'half-even' }), '4');
  assert.equal(val('rounding-modes', { x: '1.005', dp: '2', mode: 'half-up' }), '1.01');
  assert.equal(val('round-to-nearest', { x: '1247', step: '50', mode: 'nearest' }), '1250');
  assert.equal(val('significant-figures', { v: '0.004560', n: '2' }), '4');
  assert.equal(val('significant-figures', { v: '0.004560', n: '2' }, 'Rounded'), '0.0046');
  assert.equal(val('scientific-notation', { x: '299792458', sig: '3' }, 'E notation'), '3.00E+8');
});

test('lakh / crore unit conversions', () => {
  const t = tool('lakh-crore-converter');
  const ids = t.units.map((u) => u.id ?? u[0]);
  const crore = ids.find((i) => /crore/i.test(i));
  const million = ids.find((i) => /million/i.test(i));
  assert.ok(crore && million, `units: ${ids}`);
  assert.ok(Math.abs(convert(t, 1, crore, million) - 10) < 1e-9);
});

test('script transliteration and ITRANS', () => {
  assert.equal(transliterate('नमस्ते', 'tamil'), 'நமஸ்தே');
  assert.equal(transliterate('नमस्ते', 'bengali'), 'নমস্তে');
  assert.equal(transliterate('నమస్తే', 'devanagari'), 'नमस्ते');
  assert.equal(itransToDevanagari('saMskRRitam'), 'संस्कृतम्');
  assert.equal(itransToDevanagari('bhaarata'), 'भारत');
  for (const w of ['नमस्ते', 'संस्कृतम्', 'क्षत्रिय', 'ज्ञान', 'हिंदी'])
    assert.equal(itransToDevanagari(devanagariToItrans(w)), w.normalize('NFC'));
});

test('codes and ciphers', () => {
  assert.equal(val('morse-code', { text: 'SOS' }), '... --- ...');
  assert.equal(val('morse-code', { text: '... --- ...' }), 'SOS');
  assert.equal(val('braille-converter', { text: 'Hello 2026!' }), '⠠⠓⠑⠇⠇⠕⠀⠼⠃⠚⠃⠋⠖');
  assert.equal(val('nato-phonetic-alphabet', { text: 'PNR 4XK9' }), 'Papa November Romeo Four X-ray Kilo Nine');
  assert.equal(val('caesar-cipher', { text: 'Meet me', shift: '3', mode: 'enc' }), 'Phhw ph');
  assert.equal(val('rot13', { text: 'Hello' }), 'Uryyb');
  assert.equal(val('atbash-cipher', { text: 'Hello World' }), 'Svool Dliow');
  assert.equal(val('vigenere-cipher', { text: 'ATTACKATDAWN', key: 'LEMON', mode: 'enc' }), 'LXFOPVEFRNHR');
  assert.equal(val('vigenere-cipher', { text: 'LXFOPVEFRNHR', key: 'LEMON', mode: 'dec' }), 'ATTACKATDAWN');
  assert.equal(val('pig-latin', { text: 'Hello quite' }), 'Ellohay itequay');
});

test('text utilities', () => {
  assert.equal(val('palindrome-checker', { text: 'Was it a car or a cat I saw?' }), 'Yes');
  assert.equal(val('anagram-checker', { a: 'Listen', b: 'Silent' }), 'Yes');
  assert.equal(val('anagram-checker', { a: 'Listen', b: 'Silence' }), 'No');
  assert.equal(val('word-counter', { text: 'one two  three. Four!' }), '4');
  assert.equal(val('word-counter', { text: 'one two  three. Four!' }, 'Sentences'), '2');
  assert.equal(val('remove-duplicate-lines', { text: 'a\nb\na', ci: '', trim: '1', blank: '1' }), 'a\nb');
  assert.equal(val('find-and-replace', { text: 'Colour colour', find: 'colour', rep: 'color', cs: '', word: '', re: '' }), 'color color');
  assert.equal(val('find-and-replace', { text: 'cat concat cat. बिल्ली', find: 'cat', rep: 'dog', cs: '', word: '1', re: '' }), 'dog concat dog. बिल्ली');
});

test('word counting and reversing still work without Intl.Segmenter (Firefox before 125)', () => {
  const sample = { text: "UtilityKit counts words in any language. यह हिंदी भी गिनता है! Isn't 3.14 nice? Short one." };
  const read = () => ['Words', 'Sentences', 'Unique words', 'Lines'].map((label) => val('word-counter', sample, label));
  const expected = read();
  const original = Intl.Segmenter;
  try {
    delete Intl.Segmenter;
    assert.deepEqual(read(), expected);
    assert.equal(val('text-reverse', { text: 'abc def' }), 'fed cba');
    const start = performance.now();
    assert.equal(val('word-counter', { text: '.'.repeat(100000) }, 'Sentences'), '0');
    assert.equal(val('word-counter', { text: 'a. '.repeat(30000) }, 'Sentences'), '30000');
    assert.ok(performance.now() - start < 2000, 'sentence fallback must stay linear');
  } finally {
    Intl.Segmenter = original;
  }
});
