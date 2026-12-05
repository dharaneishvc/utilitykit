import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseNumber, isExpression, numberTip, flipSign } from '../../site/src/core/expr.js';
import { fmt, sci, alignDecimals } from '../../site/src/core/format.js';
import { coerce, run, defaults, normalize, options } from '../../site/src/core/engine.js';
import { convert, units, unitNames } from '../../site/src/core/units.js';
import { buildIndex, search, editDistance, norm, conversionAnswer, MAX_QUERY } from '../../site/src/core/search.js';
import { parseHash, toolHref, homeHref, catHref, aboutHref, issueHref } from '../../site/src/core/route.js';
import { toDelimited } from '../../site/src/core/csv.js';
import { round, parseList, parseDate, isoDate, UserError, fail } from '../../site/src/core/kit.js';
import { validateTool } from '../../site/src/registry.js';

const IN = { grouping: 'in', dp: 'auto' };
const INTL = { grouping: 'intl', dp: 'auto' };

describe('expr.parseNumber', () => {
  const cases = {
    '42': 42, '-3.5': -3.5, '1,00,000': 1e5, '1_000': 1000, '2.5e3': 2500, '1E-3': 0.001, '.5': 0.5,
    '12*3+4': 40, '2^3^2': 512, '-2^2': -4, '(1+2)*3': 9, '10/4': 2.5, '50%': 0.5, '200*10%': 20, '10 % 3': 1,
    '5k': 5000, '5L': 5e5, '2 lakh': 2e5, '1.5cr': 1.5e7, '3m': 3e6, '2bn': 2e9, '−7': -7, '6×7': 42, '9÷3': 3, '  8  ': 8,
  };
  for (const [s, v] of Object.entries(cases)) test(`"${s}" → ${v}`, () => assert.equal(parseNumber(s), v));
  for (const s of ['', ' ', 'abc', '1,,2', '1,', '2+', '(1', '1)', '1/0', 'kg', '1 2', 'x'.repeat(201), '5 apples', 'NaN', 'Infinity']) {
    test(`invalid "${s.slice(0, 12)}" → NaN`, () => assert.ok(Number.isNaN(parseNumber(s))));
  }
  test('number passthrough', () => assert.equal(parseNumber(7), 7));
  test('isExpression', () => {
    assert.equal(isExpression('12'), false);
    assert.equal(isExpression('-1.5e3'), false);
    assert.equal(isExpression('1,000'), false);
    assert.equal(isExpression('2*3'), true);
    assert.equal(isExpression('5k'), true);
    assert.equal(isExpression(''), false);
  });
});

describe('format.fmt', () => {
  test('Indian vs international grouping', () => {
    assert.equal(fmt(12345678.9, 'num', IN), '1,23,45,678.9');
    assert.equal(fmt(12345678.9, 'num', INTL), '12,345,678.9');
  });
  test('float noise hidden', () => assert.equal(fmt(0.1 + 0.2, 'num', IN), '0.3'));
  test('money/int/pct/fixed', () => {
    assert.equal(fmt(1234.5, 'money', INTL), '1,234.50');
    assert.equal(fmt(2.5, 'int', INTL), '3');
    assert.equal(fmt(12.5, 'pct', INTL), '12.5%');
    assert.equal(fmt(Math.PI, 3, INTL), '3.142');
  });
  test('scientific for tiny/huge', () => {
    assert.equal(fmt(1e-9, 'num', IN), '1 × 10⁻⁹');
    assert.equal(fmt(2.5e20, 'num', IN), '2.5 × 10²⁰');
    assert.equal(sci(-12345), '-1.2345 × 10⁴');
  });
  test('edge values', () => {
    assert.equal(fmt(-0, 'num', IN), '0');
    assert.equal(fmt(NaN), '—');
    assert.equal(fmt(null), '—');
    assert.equal(fmt(Infinity), '∞');
    assert.equal(fmt(-Infinity), '−∞');
    assert.equal(fmt('text'), 'text');
  });
  test('fixed decimals setting', () => assert.equal(fmt(1 / 3, 'num', { grouping: 'intl', dp: '2' }), '0.33'));
});

describe('expr.parseNumber: separators, scripts and currency', () => {
  const ok = {
    '1,000': 1000, '12,34,567': 1234567, '1,234,567': 1234567, '10,00,00,000': 1e8, '1,00,00,00,000': 1e9, '1,00,000.50': 100000.5,
    '१२३': 123, '१,२५,०००': 125000, '௧௨௩': 123, '١٢٣': 123, '１２３': 123,
    '₹1,000': 1000, 'Rs. 25,000.50': 25000.5, 'Rs.5': 5, 'INR 5L': 5e5, '$5k': 5000, '₹100+₹50': 150,
  };
  for (const [s, v] of Object.entries(ok)) test(`"${s}" → ${v}`, () => assert.equal(parseNumber(s), v));
  // A comma that is not a thousands separator is rejected, never silently read as a larger number.
  for (const s of ['1,5', '1,50', '12,5', '0,5', '0,500', '1,2345', '1,2,3', '1,23,45', '12,34,56', '1,000,00']) {
    test(`decimal comma or bad grouping "${s}" → NaN`, () => assert.ok(Number.isNaN(parseNumber(s))));
  }
  test('numberTip explains decimal commas only', () => {
    for (const s of ['1,5', '12,50', '0,500', '१,५']) assert.match(numberTip(s), /dot for decimals/);
    for (const s of ['abc', '1,000', '1.5', '', '1,2345']) assert.equal(numberTip(s), '');
  });
  test('isExpression treats a currency or native-digit entry as needing a "= value" hint', () => {
    assert.equal(isExpression('₹1,000'), true);
    assert.equal(isExpression('१२३'), true);
  });
});

describe('expr.flipSign: the ± key for touch keypads', () => {
  const cases = { '': '-', 5: '-5', '-5': '5', '\u22125': '5', '2.5e3': '-2.5e3', '1,00,000': '-1,00,000', '5+3': '-(5+3)', '-(5+3)': '5+3', '-5+3': '-(-5+3)', '-(1)+(2)': '-(-(1)+(2))', '₹5': '-(₹5)', '-': '', ' 7 ': '-7' };
  for (const [from, to] of Object.entries(cases)) test(`"${from}" → "${to}"`, () => assert.equal(flipSign(from), to));
  test('the flipped text evaluates to the negated value, and flipping twice restores it', () => {
    for (const s of ['12', '-4.5', '3*4', '-(2+3)', '-5+3', '2 lakh', '₹5', '-(1)+(2)', '1,00,000']) {
      assert.equal(parseNumber(flipSign(s)), -parseNumber(s), s);
      assert.equal(parseNumber(flipSign(flipSign(s))), parseNumber(s), s);
    }
  });
});

describe('engine', () => {
  const tool = {
    id: 't', name: 'T', type: 'calc', group: 'g', desc: 'd',
    inputs: [
      { id: 'a', label: 'Amount', type: 'number', value: 10, min: 0, max: 100 },
      { id: 'n', label: 'Count', type: 'int', value: 2, gt: 0 },
      { id: 'o', label: 'Opt', type: 'number', optional: true },
      { id: 's', label: 'Mode', type: 'select', options: [['x', 'X'], ['y', 'Y']] },
      { id: 'c', label: 'Flag', type: 'checkbox', value: true },
      { id: 'd', label: 'Day', type: 'date', value: '2024-02-29' },
      { id: 'tm', label: 'At', type: 'time', value: '09:30' },
      { id: 'tx', label: 'Text', type: 'text', maxLength: 5 },
    ],
    compute: ({ a, n }) => [{ label: 'Total', value: a * n }],
  };
  test('defaults coerce to typed values', () => {
    assert.deepEqual(coerce(tool, defaults(tool)), { a: 10, n: 2, o: null, s: 'x', c: true, d: '2024-02-29', tm: '09:30', tx: '' });
  });
  test('expressions accepted in numbers', () => assert.equal(coerce(tool, { a: '5*4' }).a, 20));
  const bad = [
    [{ a: '' }, 'Amount is required'], [{ a: 'abc' }, 'Amount: enter a valid number'], [{ a: '-1' }, 'Amount must be at least 0'],
    [{ a: '101' }, 'Amount must be at most 100'], [{ n: '1.5' }, 'Count must be a whole number'], [{ n: '0' }, 'Count must be greater than 0'],
    [{ d: '2023-02-29' }, 'Day: enter a valid date'], [{ tm: '24:00' }, 'At: enter a valid time (HH:MM)'], [{ tx: 'toolong' }, 'Text is too long (max 5 characters)'],
  ];
  for (const [raw, msg] of bad) test(`rejects ${JSON.stringify(raw)}`, () => assert.deepEqual(run(tool, raw), { ok: false, error: msg }));
  test('unknown select value falls back to default', () => assert.equal(coerce(tool, { s: 'evil' }).s, 'x'));
  test('checkbox parsing', () => assert.equal(coerce(tool, { c: '' }).c, false));
  test('non-finite output becomes an error', () => {
    const r = run({ ...tool, compute: () => [{ label: 'x', value: Infinity }] }, {});
    assert.equal(r.ok, false);
    assert.equal(run({ ...tool, compute: () => ({ rows: [], table: { head: ['a'], rows: [[NaN]] } }) }, {}).ok, false);
  });
  test('UserError is returned, other errors propagate', () => {
    assert.deepEqual(run({ ...tool, compute: () => fail('nope') }, {}), { ok: false, error: 'nope' });
    assert.throws(() => run({ ...tool, compute: () => { throw new TypeError('bug'); } }, {}), TypeError);
  });
  test('decimal commas get a hint', () => {
    assert.equal(run(tool, { a: '1,5' }).error, 'Amount: enter a valid number. Use a dot for decimals (1.5, not 1,5).');
    assert.equal(run(tool, { a: '12' }).ok, true);
  });
  test('input length defaults: 2,000 for text and 100,000 for textarea, unless the tool says otherwise', () => {
    const t = { ...tool, compute: () => [{ label: 'ok', value: 1 }], inputs: [{ id: 'a', label: 'A', type: 'text' }, { id: 'b', label: 'B', type: 'textarea' }, { id: 'c', label: 'C', type: 'text', maxLength: 5000 }] };
    assert.equal(run(t, { a: 'x'.repeat(2000) }).ok, true);
    assert.equal(run(t, { a: 'x'.repeat(2001) }).error, 'A is too long (max 2000 characters)');
    assert.equal(run(t, { b: 'x'.repeat(100000) }).ok, true);
    assert.equal(run(t, { b: 'x'.repeat(100001) }).error, 'B is too long (max 100000 characters)');
    assert.equal(run(t, { c: 'x'.repeat(5000) }).ok, true);
  });
  test('stack, string and regex-size limits become friendly errors; ordinary RangeErrors still propagate', () => {
    const limit = 'This input is too large or too deeply nested for this tool.';
    const boom = (E, message) => () => { throw new E(message); };
    for (const [E, m] of [[RangeError, 'Maximum call stack size exceeded'], [RangeError, 'Invalid string length'], [RangeError, 'Invalid array length'], [SyntaxError, 'Invalid regular expression: /a/: Regular expression too large']]) {
      assert.deepEqual(run({ ...tool, compute: boom(E, m) }, {}), { ok: false, error: limit });
    }
    assert.throws(() => run({ ...tool, compute: boom(RangeError, 'toFixed() digits argument must be between 0 and 100') }, {}), RangeError);
    assert.throws(() => run({ ...tool, compute: boom(SyntaxError, 'Unexpected token') }, {}), SyntaxError);
  });
  test('normalize shapes', () => {
    assert.deepEqual(normalize(null), { rows: [] });
    assert.deepEqual(normalize([null, { label: 'a', value: 1 }]), { rows: [{ label: 'a', value: 1 }] });
    assert.deepEqual(normalize({ note: 'n' }), { note: 'n', rows: [] });
  });
  test('options normalisation', () => assert.deepEqual(options({ options: ['a', ['b', 'B']] }), [{ value: 'a', label: 'a' }, { value: 'b', label: 'B' }]));
});

const LENGTH = {
  id: 'length', name: 'Length converter', type: 'units', group: 'Common', desc: 'Convert length', cat: 'units',
  units: [['m', 'Metre', 1, ['meter', 'meters', 'metres']], ['ft', 'Foot', 0.3048, ['feet']], ['in', 'Inch', 0.0254, ['inches']], ['cm', 'Centimetre', 0.01, ['centimeter']]],
};
const TEMP = {
  id: 'temperature', name: 'Temperature converter', type: 'units', group: 'Common', desc: 'Convert temperature', cat: 'units',
  units: [
    { id: 'c', label: 'Celsius', to: (x) => x + 273.15, from: (k) => k - 273.15, aliases: ['°c'] },
    { id: 'f', label: 'Fahrenheit', to: (x) => (x - 32) * 5 / 9 + 273.15, from: (k) => (k - 273.15) * 9 / 5 + 32, aliases: ['°f'] },
    ['k', 'Kelvin', 1],
  ],
};
const EMI = { id: 'emi', name: 'EMI calculator', type: 'calc', group: 'Loans', desc: 'Loan instalment', keywords: ['loan', 'home loan'], cat: 'finance', inputs: [], compute: () => [] };

describe('units', () => {
  test('linear conversion', () => assert.equal(convert(LENGTH, 1, 'ft', 'in'), 12.000000000000002));
  test('linear conversion preserves finite results at both ends of the float range', () => {
    const tool = { units: [['a', 'A', 1e3], ['b', 'B', 1e6], ['c', 'C', 1e-12], ['d', 'D', 1e-15]] };
    assert.equal(convert(tool, 1e308, 'a', 'b'), 1e305);
    assert.ok(Math.abs(convert(tool, 1e-318, 'c', 'd') / 1e-315 - 1) < 1e-5);
    assert.equal(convert(tool, 1e308, 'b', 'a'), Infinity);
  });
  test('affine conversion', () => {
    assert.ok(Math.abs(convert(TEMP, 100, 'c', 'f') - 212) < 1e-9);
    assert.ok(Math.abs(convert(TEMP, -40, 'f', 'c') + 40) < 1e-9);
  });
  test('unknown unit → NaN', () => assert.ok(Number.isNaN(convert(LENGTH, 1, 'm', 'zz'))));
  test('unit names include aliases and stripped labels', () => {
    assert.deepEqual(unitNames({ id: 'm²', label: 'Square metre (SI)', aliases: ['sq m'] }), ['m²', 'square metre (si)', 'square metre', 'sq m']);
    assert.equal(units(LENGTH).length, 4);
  });
});

describe('search', () => {
  const ix = buildIndex([LENGTH, TEMP, EMI], [{ id: 'units', name: 'Unit converters' }, { id: 'finance', name: 'Finance' }]);
  const ids = (q) => search(ix, q).results.map((r) => r.tool.id);
  const mk = (id, name, desc = 'd', keywords = []) => ({ id, name, type: 'calc', group: 'g', desc, keywords, cat: 'finance', inputs: [], compute: () => [] });
  const idsIn = (index, q) => search(index, q).results.map((r) => r.tool.id);
  test('name match ranks first', () => assert.equal(ids('length')[0], 'length'));
  test('keyword match', () => assert.deepEqual(ids('home loan'), ['emi']));
  test('typo tolerance (transposition)', () => assert.equal(ids('lenght')[0], 'length'));
  test('optional words ignored', () => assert.equal(ids('emi calculator online')[0], 'emi'));
  test('a word that no tool has finds nothing, even next to one that does', () => assert.deepEqual(ids('emi zzzz'), []));
  test('two words that different tools have give both, flagged as closest matches', () => {
    const r = search(ix, 'emi temperature');
    assert.deepEqual(r.results.map((x) => x.tool.id).sort(), ['emi', 'temperature']);
    assert.equal(r.partial, true);
    const gcd = buildIndex([mk('gcd', 'HCF and GCD calculator', 'd', ['gcd']), mk('lcm', 'LCM calculator'), mk('other', 'Other tool', 'd', ['gcdish'])], []);
    assert.deepEqual(idsIn(gcd, 'gcd and lcm').sort(), ['gcd', 'lcm']);
  });
  test('a rare word outweighs a common one when two words are split between tools', () => {
    const list = [mk('plaster', 'Plaster calculator'), ...Array.from({ length: 12 }, (_, i) => mk(`q${i}`, `Quantity tool ${i}`))];
    assert.equal(idsIn(buildIndex(list, []), 'plaster quantity')[0], 'plaster');
  });
  test('two words are split between tools only when each is a real word of some tool', () => {
    const tools = buildIndex([mk('ts', 'Unix timestamp converter'), mk('duty', 'Duty cycle calculator')], []);
    assert.deepEqual(idsIn(tools, 'stamp duty'), [], '"stamp" only appears inside "timestamp"');
    assert.deepEqual(idsIn(tools, 'timestamp duty').sort(), ['duty', 'ts']);
    assert.deepEqual(idsIn(tools, 'timestap duty'), [], 'a typo is not a real word either');
  });
  test('empty query', () => assert.deepEqual(search(ix, '  '), { answer: null, calc: null, results: [], total: 0, partial: false }));
  test('total counts every match, not only the ones returned', () => {
    const r = search(ix, 'converter', { limit: 1 });
    assert.equal(r.results.length, 1);
    assert.equal(r.total, 2);
    assert.equal(r.partial, false);
  });
  test('a long query that matches no tool in full falls back to tools matching most of its words', () => {
    const r = search(ix, 'emi home loan zzzz');
    assert.deepEqual(r.results.map((x) => x.tool.id), ['emi']);
    assert.equal(r.partial, true);
    assert.equal(r.total, 1);
    assert.equal(search(ix, 'home loan').partial, false, 'a full match is not partial');
    assert.deepEqual(search(ix, 'emi zzzz qqqq').results, [], 'one matching word out of three is not enough');
    assert.deepEqual(search(ix, 'emi zzzz').results, [], 'a word that no tool has is never relaxed away');
  });
  test('a few exact matches are followed by the tools that match most of the words', () => {
    const list = [mk('infusion', 'Infusion pump rate calculator', 'd', ['drug', 'dose', 'weight']), mk('dose', 'Dose by weight calculator'), mk('other', 'Other calculator')];
    const r = search(buildIndex(list, []), 'drug dose by weight');
    assert.deepEqual(r.results.map((x) => x.tool.id), ['infusion', 'dose']);
    assert.equal(r.partial, false, 'a tool matches every word');
  });
  test('a fallback needs a solid match, not only typos', () => {
    const one = buildIndex([mk('a', 'Rate when small')], []);
    assert.deepEqual(idsIn(one, 'wehn rtae smoll'), ['a'], 'typos are fine when every word matches');
    assert.deepEqual(idsIn(one, 'wehn rtae zzzz'), [], 'but two typos alone do not make a fallback');
    assert.deepEqual(idsIn(one, 'when rtae zzzz'), ['a'], 'one whole word does');
  });
  const LAKH = { id: 'lakh', name: 'Lakh and crore converter', type: 'units', group: 'g', desc: 'Indian number units', cat: 'units', units: [['lakh', 'Lakh', 1e5], ['crore', 'Crore', 1e7]] };
  const TIME = { id: 'time', name: 'Time converter', type: 'units', group: 'g', desc: 'Time units', cat: 'units', units: [['year', 'Year', 31557600, ['years']], ['month', 'Month', 2629800]] };
  test('numbers, and the units after them, are values: they never have to match', () => {
    const ixq = buildIndex([EMI, LAKH, TIME], []);
    for (const q of ['emi 500000', 'emi 5 lakh 8.5% 20 years', 'EMI 70kg 175cm', 'emi 12 lpa', 'how to calculate emi for 20 years']) {
      const r = search(ixq, q);
      assert.deepEqual(r.results.map((x) => x.tool.id), ['emi'], q);
      assert.equal(r.partial, false, q);
    }
    assert.deepEqual(idsIn(ixq, 'zzzz 5'), []);
    assert.deepEqual(idsIn(ixq, '5 lakh 20 years'), [], 'values alone find nothing');
  });
  test('a code with digits that no tool has is a value, one that a tool has stays a word', () => {
    const colour = buildIndex([mk('colour', 'Colour converter', 'd', ['hex', 'rgb']), mk('ipv4', 'IPv4 subnet calculator'), mk('other', 'Other')], []);
    assert.deepEqual(idsIn(colour, 'convert #ff5733 to rgb'), ['colour']);
    assert.deepEqual(idsIn(colour, 'ipv4'), ['ipv4']);
  });
  test('values beside two or more words rank by coverage: a rare topic word beats generic ones', () => {
    const list = [mk('split', 'Bill split calculator', 'Share a bill'), ...Array.from({ length: 8 }, (_, i) => mk(`g${i}`, `Generic ${i}`, 'People among a crowd'))];
    const r = search(buildIndex(list, []), 'split 2400 among 5 people');
    assert.equal(r.results[0].tool.id, 'split');
    assert.equal(r.partial, true, 'no tool has all of split, among and people');
  });
  test('"out of" is filler, and a tool named like the query comes first even with numbers', () => {
    assert.equal(idsIn(buildIndex([mk('marks', 'Marks percentage calculator'), mk('cricket', 'Not out percentage')], []), '450 out of 500 percentage')[0], 'marks');
    const rules = buildIndex([mk('rule', 'Simpson’s rule calculator'), mk('three-eighths', 'Simpson’s 3/8 rule')], []);
    assert.equal(idsIn(rules, 'Simpson’s 3/8 rule')[0], 'three-eighths');
  });
  test('filler words never score: "to" does not favour a tool that merely starts with "to"', () => {
    const tools = buildIndex([mk('torque', 'Torque converter', 'd', ['newton metre', 'foot pound']), mk('length', 'Length converter', 'd', ['metre', 'foot'])], []);
    const scores = (q) => search(tools, q).results.map((r) => r.score);
    assert.deepEqual(scores('metre to foot'), scores('metre foot'));
    assert.deepEqual(scores('metre and the foot on'), scores('metre foot'));
  });
  test('kind words are optional and score only as whole words', () => {
    const kinds = buildIndex([mk('chart', 'EMI chart'), mk('calc', 'EMI calculator')], []);
    assert.deepEqual(idsIn(kinds, 'emi calculator'), ['calc', 'chart']);
    assert.deepEqual(idsIn(kinds, 'calc emi'), ['chart', 'calc'], '"calc" is not a prefix of "calculator" for ranking');
    assert.deepEqual(idsIn(kinds, 'emi calc'), ['calc', 'chart'], 'but a name that starts with what was typed still comes first');
  });
  test('a word that is spelled correctly is not taken for a typo; a misspelling kept as a keyword is not a word', () => {
    const words = buildIndex([mk('area', 'Area converter'), mk('urea', 'Urea dose'), mk('recipe', 'Buffer recipe', 'd', ['bufer']), mk('ph', 'Buffer pH')], []);
    assert.deepEqual(idsIn(words, 'urea'), ['urea']);
    assert.deepEqual(idsIn(words, 'aera'), ['area'], 'a real typo is still corrected');
    assert.deepEqual(idsIn(words, 'bufer').sort(), ['ph', 'recipe']);
  });
  test('numbers never match each other as typos, but codes still do', () => {
    const tool = (id, name, desc) => ({ id, name, type: 'calc', group: 'g', desc, cat: 'units', inputs: [], compute: () => [] });
    const ix3 = buildIndex([tool('aspect', 'Aspect ratio', 'Common sizes such as 1920 by 1080'), tool('rot', 'ROT13 and ROT47', 'Letter rotation ciphers')], []);
    assert.deepEqual(search(ix3, '1990').results, [], '1990 is not a misspelling of 1920');
    assert.deepEqual(search(ix3, '1920').results.map((r) => r.tool.id), ['aspect']);
    assert.equal(search(ix3, 'ro13 and rot47').results[0].tool.id, 'rot');
  });
  test('conversion answer', () => {
    const a = conversionAnswer(ix, '5 feet to cm');
    assert.equal(a.tool.id, 'length');
    assert.ok(Math.abs(a.y - 152.4) < 1e-9);
    assert.equal(search(ix, '5 feet to cm').results[0].tool.id, 'length');
  });
  test('conversion answer: plurals, no number, affine', () => {
    assert.equal(conversionAnswer(ix, 'meters in inches').x, 1);
    assert.ok(Math.abs(conversionAnswer(ix, '100 c to f').y - 212) < 1e-9);
    assert.ok(Math.abs(conversionAnswer(ix, '1,000 m to ft').y - 3280.839895013123) < 1e-6);
    assert.equal(conversionAnswer(ix, '2 lakh m to cm').y, 2e7);
    assert.equal(conversionAnswer(ix, '5 m to cm').x, 5);
  });
  test('no answer across different quantities', () => assert.equal(conversionAnswer(ix, '5 m to f'), null));
  test('two quantities of one kind are added: "5 ft 10 in to cm"', () => {
    const a = conversionAnswer(ix, '5 ft 10 in to cm');
    assert.equal(a.tool.id, 'length');
    assert.ok(Math.abs(a.y - 177.8) < 1e-9);
    assert.deepEqual(a.parts, [[5, 'ft'], [10, 'in']]);
    assert.ok(Math.abs(a.x - (5 + 10 / 12)) < 1e-12, 'x is the total in the first unit, for the link into the converter');
    assert.ok(Math.abs(conversionAnswer(ix, '5 feet 10 inches in cm').y - 177.8) < 1e-9);
    assert.ok(Math.abs(conversionAnswer(ix, '1 m 20 cm to ft').y - 1.2 / 0.3048) < 1e-9);
    assert.equal(search(ix, '5 ft 10 in to cm').results[0].tool.id, 'length');
    assert.equal(conversionAnswer(ix, '5 ft 10 in to cm', () => null).pending, true, 'waits for the converter to load');
  });
  test('two quantities are not added across kinds, for the same unit twice or for offset units', () => {
    assert.equal(conversionAnswer(ix, '5 ft 10 c to cm'), null);
    assert.equal(conversionAnswer(ix, '5 ft 10 ft to cm'), null);
    assert.equal(conversionAnswer(ix, '100 c 20 f to k'), null, 'temperatures have an offset');
    assert.equal(conversionAnswer(ix, '5 ft 10 in to zz'), null);
  });
  test('native digits are understood; a decimal comma never gives a wrong answer', () => {
    assert.ok(Math.abs(conversionAnswer(ix, '\u0967\u0966\u0966 c to f').y - 212) < 1e-9);
    assert.equal(conversionAnswer(ix, '5,5 m to cm'), null);
  });
  test('very long or repetitive queries are cut and stay fast', () => {
    const t0 = performance.now();
    for (const q of [' '.repeat(300000) + 'x', 'a to '.repeat(60000), `${'1,'.repeat(100000)}m to cm`, 'a'.repeat(1e6), 'emi 5 lakh 8 5 '.repeat(40), `${'5 ft 10 in '.repeat(40)}to cm`]) search(ix, q);
    assert.ok(performance.now() - t0 < 500, 'long queries must not stall');
    assert.equal(search(ix, `${' '.repeat(MAX_QUERY)}emi`).results.length, 0, 'text beyond the limit is ignored');
  });
  test('unit case is respected (mW vs MW)', () => {
    const P = { id: 'power', name: 'Power', type: 'units', group: 'g', desc: 'd', cat: 'units', units: [['mW', 'Milliwatt', 1e-3], ['MW', 'Megawatt', 1e6], ['W', 'Watt', 1]] };
    const ix2 = buildIndex([P], []);
    assert.equal(conversionAnswer(ix2, '1 MW to W').y, 1e6);
    assert.equal(conversionAnswer(ix2, '1 mW to W').y, 1e-3);
  });
  test('norm & editDistance', () => {
    assert.equal(norm('  Crème-Brûlée!! '), 'creme brulee');
    assert.equal(editDistance('kitten', 'sitting', 3), 3);
    assert.equal(editDistance('abc', 'abcdef', 2), 3);
  });
});

describe('route', () => {
  test('parse', () => {
    assert.deepEqual({ ...parseHash('#/t/emi?p=5'), params: undefined }, { view: 'tool', id: 'emi', params: undefined });
    assert.equal(parseHash('#/t/emi?p=5').params.get('p'), '5');
    assert.equal(parseHash('').view, 'home');
    assert.equal(parseHash('#/?q=kg').params.get('q'), 'kg');
    assert.equal(parseHash('#/c/finance').id, 'finance');
    assert.equal(parseHash('#/all').view, 'all');
    assert.equal(parseHash('#/about').view, 'about');
    assert.equal(parseHash('#/about/extra').view, 'missing');
    assert.equal(parseHash('#/x/y/z').view, 'missing');
    assert.equal(parseHash('#/t/%E0%A4').view, 'missing');
  });
  test('build', () => {
    assert.equal(toolHref('emi', { p: '1 2' }), '#/t/emi?p=1+2');
    assert.equal(toolHref('emi', {}), '#/t/emi');
    assert.equal(homeHref('a&b'), '#/?q=a%26b');
    assert.equal(homeHref(''), '#/');
    assert.equal(catHref('units'), '#/c/units');
    assert.equal(aboutHref(), '#/about');
  });
  test('issue link carries the tool but never its inputs, and survives awkward names', () => {
    const href = issueHref('https://github.com/o/r', { id: 'a-b', name: 'Q&A #1 100% "x" हिंदी' }, 'https://o.github.io/r/');
    const url = new URL(href);
    assert.equal(url.origin + url.pathname, 'https://github.com/o/r/issues/new');
    assert.equal(url.searchParams.get('title'), 'Problem with Q&A #1 100% "x" हिंदी');
    assert.equal(url.hash, '');
    const body = url.searchParams.get('body');
    assert.match(body, /^Tool: Q&A #1 100% "x" हिंदी \(a-b\)\nPage: https:\/\/o\.github\.io\/r\/#\/t\/a-b\n/);
    assert.ok(!body.includes('?'.concat('p=')));
  });
});

describe('alignDecimals', () => {
  test('pads a numeric column to its widest decimals', () => assert.deepEqual(alignDecimals(['196,196.8', '210,591.24', '5', '-1.5']), ['196,196.80', '210,591.24', '5.00', '-1.50']));
  test('leaves integer, long-decimal, scientific and text columns alone', () => {
    for (const col of [['1', '20'], ['1.5', '3.14159'], ['1.2 × 10⁻⁵', '0.5'], ['∞', '1.5'], ['—', '2.5']]) assert.deepEqual(alignDecimals(col), col);
  });
});

describe('csv', () => {
  test('quotes and escapes', () => assert.equal(toDelimited(['a', 'b'], [['x,y', 'he said "hi"'], [1, -2]]), 'a,b\r\n"x,y","he said ""hi"""\r\n1,-2'));
  test('formula injection neutralised', () => assert.equal(toDelimited(['a'], [['=SUM(A1)'], ['-5']]), "a\r\n'=SUM(A1)\r\n-5"));
  test('formulas starting with a number are neutralised; plain numbers kept', () => {
    const rows = [['+1+2'], ['-1+LEN("x")'], ['\uFF1D1+1'], ['|example'], ['-1,234.5'], ['+2.5e-3'], ['-.5'], [-7]];
    assert.equal(toDelimited(['a'], rows, '\t'), "a\r\n'+1+2\r\n\"'-1+LEN(\"\"x\"\")\"\r\n'\uFF1D1+1\r\n'|example\r\n-1,234.5\r\n+2.5e-3\r\n-.5\r\n-7");
  });
  test('neutralises text preceded by whitespace without changing plain negative values', () => {
    const rows = [['  =2+2'], ['\n+2'], ['\tplain'], ['-2\n'], ['-2']];
    for (const sep of [',', '\t']) {
      const tab = sep === '\t' ? `"'\tplain"` : "'\tplain";
      assert.equal(toDelimited(['a'], rows, sep), `a\r\n'  =2+2\r\n"'\n+2"\r\n${tab}\r\n"'-2\n"\r\n-2`);
    }
  });
  test('tsv', () => assert.equal(toDelimited(['a', 'b'], [[1, 2]], '\t'), 'a\tb\r\n1\t2'));
});

describe('kit', () => {
  test('round avoids float artefacts', () => {
    assert.equal(round(1.005, 2), 1.01);
    assert.equal(round(-2.5), -2);
    assert.equal(round(123.456, 1), 123.5);
  });
  test('parseList', () => {
    assert.deepEqual(parseList('1, 2;3\n4  5'), [1, 2, 3, 4, 5]);
    assert.throws(() => parseList('1 x'), UserError);
    assert.throws(() => parseList(`1 ${'x'.repeat(5000)}`), (e) => e instanceof UserError && e.message.length < 80);
    assert.throws(() => parseList('1', { min: 2 }), /at least 2 numbers/);
  });
  test('parseDate strict', () => {
    assert.equal(isoDate(parseDate('2024-02-29')), '2024-02-29');
    assert.throws(() => parseDate('2023-02-29'), UserError);
    assert.throws(() => parseDate('29/02/2024'), UserError);
    assert.equal(parseDate('0050-03-01').getUTCFullYear(), 50);
    assert.throws(() => parseDate('0050-02-29'), UserError);
  });
});

describe('registry.validateTool', () => {
  test('valid tools pass', () => {
    assert.deepEqual(validateTool(LENGTH), []);
    assert.deepEqual(validateTool(EMI), []);
  });
  test('problems reported', () => {
    const p = validateTool({ id: 'Bad Id', type: 'calc', inputs: [{ id: 'a', type: 'nope' }, { id: 'a', type: 'select' }] });
    for (const m of ['id must be kebab-case', 'name required', 'desc required', 'group required', 'compute() required', 'input a: unknown type "nope"', 'duplicate/missing input id "a"', 'input a: options required']) {
      assert.ok(p.includes(m), m);
    }
    assert.ok(validateTool({ ...LENGTH, units: [['m', 'M', 0], ['m', 'M', 1]] }).includes('duplicate unit "m"'));
  });
});
