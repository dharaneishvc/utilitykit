import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import numberTools from '../../site/src/tools/numbers.js';
import { run } from '../../site/src/core/engine.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { ANIMALS, ANIMAL_HEAD } from '../../site/src/lib/reference-tables-b-animals.js';
import { MINERALS, MINERAL_HEAD, MOHS_SCALE } from '../../site/src/lib/reference-tables-b-minerals.js';
import { POINTS, POINT_HEAD, stateAt25 } from '../../site/src/lib/reference-tables-b-points.js';
import { NUMBER_ROWS, NUMBER_HEAD, HINDI_ROMAN, hindiRoman, romanNumeral, ordinal } from '../../site/src/lib/reference-tables-b-numbers.js';
import { wordsToNumber, hindiWords } from '../../site/src/lib/numbers-words.js';

const all = await loadTools({ cats: ['math', 'numbers', 'physics', 'chemistry', 'biology', 'science', 'engineering', 'electrical', 'health', 'languages', 'humanities', 'cs'], strict: true });
const IDS = ['animal-names-young-sounds-table', 'mohs-mineral-table', 'melting-boiling-points-table', 'number-names-chart-1-100'];
const GROUPS = ['languages/English vocabulary', 'science/Rocks, minerals and geologic time', 'chemistry/States of matter', 'numbers/Number-to-words conversion'];
const tools = IDS.map((id) => all.find((t) => t.id === id));
const DEVANAGARI = /[\u0900-\u097f]/;

test('reference tables pack: ids, topics, descriptions, keywords and rectangular tables', () => {
  assert.deepEqual(tools.map((t) => t.id), IDS);
  tools.forEach((t, i) => {
    assert.equal(t.type, 'table');
    assert.equal(`${t.cat}/${t.group}`, GROUPS[i]);
    assert.ok(CATEGORY_BY_ID[t.cat].topics.includes(t.group), `${t.group} is not a topic of ${t.cat}`);
    assert.ok(t.desc.length <= 140, `${t.id}: description has ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${t.id}: keywords`);
    assert.equal(new Set(t.keywords).size, t.keywords.length, `${t.id}: duplicate keyword`);
    for (const row of t.rows) {
      assert.equal(row.length, t.head.length, `${t.id}: ${row[0]}`);
      for (const cell of row) assert.ok(typeof cell === 'string' || (typeof cell === 'number' && Number.isFinite(cell)), `${t.id}: ${row[0]}`);
    }
  });
});

test('animals: 50 distinct animals, every cell filled, Hindi names in Devanagari', () => {
  assert.deepEqual(ANIMAL_HEAD, ['Animal', 'Hindi name', 'Male', 'Female', 'Young one', 'Sound', 'Home', 'Group']);
  assert.equal(ANIMALS.length, 50);
  assert.equal(new Set(ANIMALS.map((r) => r[0])).size, 50);
  assert.equal(new Set(ANIMALS.map((r) => r[1])).size, 50, 'two animals share a Hindi name');
  for (const row of ANIMALS) {
    assert.ok(row.every((c) => c.trim() === c && c.length > 0), row[0]);
    assert.match(row[1], DEVANAGARI, row[0]);
    assert.ok(!DEVANAGARI.test(row.slice(2).join(' ')), `${row[0]}: English columns hold Hindi text`);
  }
});

test('animals: well-known names are right', () => {
  const by = Object.fromEntries(ANIMALS.map((r) => [r[0], r]));
  assert.deepEqual(by.Lion, ['Lion', 'शेर', 'Lion', 'Lioness', 'Cub', 'Roar', 'Den', 'Pride']);
  assert.deepEqual(by.Cow.slice(2), ['Bull', 'Cow', 'Calf', 'Moo', 'Cowshed', 'Herd']);
  assert.deepEqual(by.Sheep.slice(2, 5), ['Ram', 'Ewe', 'Lamb']);
  assert.deepEqual(by.Horse.slice(2, 5), ['Stallion', 'Mare', 'Foal']);
  assert.deepEqual(by.Bee.slice(2), ['Drone', 'Queen (worker)', 'Larva', 'Buzz', 'Hive', 'Swarm']);
  assert.equal(by.Fish[4], 'Fry');
  assert.equal(by.Dog[7], 'Pack');
  assert.equal(by.Crow[7], 'Murder');
  assert.equal(by.Duck[2], 'Drake');
  assert.equal(by.Swan[4], 'Cygnet');
  assert.equal(by.Fox[3], 'Vixen');
});

test('minerals: 40 distinct minerals and the Mohs scale first, from 1 to 10', () => {
  assert.deepEqual(MINERAL_HEAD, ['Mineral', 'Formula', 'Mohs hardness', 'Specific gravity', 'Lustre', 'Streak', 'Cleavage or fracture', 'Crystal system']);
  assert.equal(MINERALS.length, 40);
  assert.equal(new Set(MINERALS.map((r) => r[0])).size, 40);
  assert.deepEqual(MINERALS.slice(0, 10).map((r) => r[0]), MOHS_SCALE);
  assert.deepEqual(MINERALS.slice(0, 10).map((r) => r[2]), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

test('minerals: hardness and gravity are plausible and crystal systems are real ones', () => {
  const range = (v) => String(v).split('–').map(Number);
  const systems = new Set(['Isometric', 'Tetragonal', 'Orthorhombic', 'Hexagonal', 'Trigonal', 'Monoclinic', 'Triclinic']);
  for (const [name, formula, hardness, gravity, lustre, streak, cleavage, system] of MINERALS) {
    for (const x of range(hardness)) assert.ok(x >= 1 && x <= 10, `${name}: hardness ${hardness}`);
    const [lo, hi = lo] = range(hardness);
    assert.ok(lo <= hi, `${name}: hardness range`);
    const [gl, gh = gl] = range(gravity);
    assert.ok(gl >= 1.5 && gh <= 20 && gl <= gh, `${name}: specific gravity ${gravity}`);
    for (const s of system.split(' or ')) assert.ok(systems.has(s[0].toUpperCase() + s.slice(1)), `${name}: crystal system ${system}`);
    for (const text of [formula, lustre, streak, cleavage]) assert.ok(text.length > 0, name);
  }
  const by = Object.fromEntries(MINERALS.map((r) => [r[0], r]));
  assert.equal(by.Quartz[1], 'SiO₂');
  assert.equal(by['Halite (rock salt)'][7], 'Isometric');
  assert.equal(by.Galena[3], '7.4–7.6');
  assert.equal(by['Native gold'][3], '15–19.3');
  // Hardness must agree with the rank of the Mohs minerals it is compared with (a mineral that scratches quartz is harder than 7).
  const top = (v) => range(v).at(-1);
  for (const hard of ['Topaz', 'Corundum', 'Diamond', 'Beryl']) assert.ok(range(by[hard][2])[0] >= 7.5, hard);
  for (const soft of ['Talc', 'Gypsum', 'Graphite', 'Kaolinite']) assert.ok(top(by[soft][2]) <= 2.5, soft);
});

test('melting and boiling points: kelvin is °C + 273.15, melting is below boiling and every state follows from the points', () => {
  assert.deepEqual(POINT_HEAD.slice(0, 3), ['Substance', 'Kind', 'State at 25 °C']);
  assert.equal(POINTS.length, 60);
  assert.equal(new Set(POINTS.map((r) => r[0])).size, 60);
  const num = (x) => (typeof x === 'number' ? x : parseFloat(x));
  for (const [name, , state, mp, bp, mpk, bpk] of POINTS) {
    if (typeof mp === 'number') assert.ok(Math.abs(mpk - (mp + 273.15)) < 0.006, `${name}: melting point in kelvin`);
    else assert.equal(mpk, '—', name);
    if (bp !== '—') assert.ok(Math.abs(num(bpk) - (num(bp) + 273.15)) < 0.006, `${name}: boiling point in kelvin`);
    else assert.equal(bpk, '—', name);
    if (typeof mp === 'number' && bp !== '—' && !String(bp).includes('sublimes')) assert.ok(mp < num(bp), `${name}: melting below boiling`);
    assert.ok(['Solid', 'Liquid', 'Gas'].includes(state), name);
    if (state === 'Gas') assert.ok(num(bp) <= 25, `${name}: a gas boils or sublimes at 25 °C or less`);
    if (state === 'Liquid') assert.ok(mp <= 25 && num(bp) > 25, `${name}: a liquid melts below 25 °C and boils above it`);
  }
});

test('melting and boiling points: familiar values and the substances that sublime or decompose', () => {
  const by = Object.fromEntries(POINTS.map((r) => [r[0], r]));
  assert.deepEqual(by.Water.slice(2, 7), ['Liquid', 0, 100, 273.15, 373.15]);
  assert.deepEqual(by.Iron.slice(2, 5), ['Solid', 1538, 2862]);
  assert.equal(by.Mercury[2], 'Liquid');
  assert.equal(by.Bromine[2], 'Liquid');
  assert.equal(by.Oxygen[2], 'Gas');
  assert.deepEqual(by.Ethanol.slice(3, 5), [-114.1, 78.4]);
  assert.deepEqual(by.Tungsten.slice(3, 5), [3422, 5555]);
  assert.equal(by.Helium[3], '—');
  assert.equal(by.Helium[2], 'Gas');
  assert.deepEqual(by['Carbon dioxide'].slice(2, 6), ['Gas', '—', '-78.5 (sublimes)', '—']);
  assert.equal(by['Carbon dioxide'][6], '194.65 (sublimes)');
  assert.equal(by['Carbon (graphite)'][4], '3642 (sublimes)');
  for (const name of ['Calcium carbonate (limestone)', 'Sucrose (table sugar)']) {
    assert.deepEqual(by[name].slice(3, 7), ['—', '—', '—', '—'], name);
    assert.match(by[name][7], /Decomposes/, name);
  }
  assert.equal(by['Paraffin wax'][2], 'Solid');
  assert.equal(stateAt25({ mp: 20, bp: 100 }), 'Liquid');
  assert.equal(stateAt25({ mp: 30, bp: 100 }), 'Solid');
  assert.equal(stateAt25({ mp: -50, bp: 25 }), 'Gas');
});

test('number names: 1 to 100, then 200 to 900, a thousand, ten thousand, a lakh and a crore', () => {
  assert.deepEqual(NUMBER_HEAD, ['Number', 'English word', 'Hindi word', 'Hindi (Roman)', 'Roman numeral', 'Ordinal']);
  assert.equal(NUMBER_ROWS.length, 112);
  assert.deepEqual(NUMBER_ROWS.slice(0, 100).map((r) => r[0]), Array.from({ length: 100 }, (_, i) => i + 1));
  assert.deepEqual(NUMBER_ROWS.slice(100).map((r) => r[0]), [200, 300, 400, 500, 600, 700, 800, 900, 1000, 10000, 100000, 10000000]);
  const by = new Map(NUMBER_ROWS.map((r) => [r[0], r]));
  assert.deepEqual(by.get(1), [1, 'one', 'एक', 'ek', 'I', '1st']);
  assert.deepEqual(by.get(21), [21, 'twenty-one', 'इक्कीस', 'ikkees', 'XXI', '21st']);
  assert.deepEqual(by.get(99), [99, 'ninety-nine', 'निन्यानबे', 'ninyaanabe', 'XCIX', '99th']);
  assert.deepEqual(by.get(100), [100, 'one hundred', 'एक सौ', 'ek sau', 'C', '100th']);
  assert.deepEqual(by.get(1000), [1000, 'one thousand', 'एक हज़ार', 'ek hazaar', 'M', '1000th']);
  assert.deepEqual(by.get(100000).slice(1, 3), ['one lakh', 'एक लाख']);
  assert.deepEqual(by.get(10000000), [10000000, 'one crore', 'एक करोड़', 'ek karod', '—', '10000000th']);
  assert.equal(by.get(10000)[4], '—');
});

test('number names agree with the converters: words parse back to the number, and Roman numerals and ordinals match the tools', () => {
  const tool = (id) => numberTools.find((t) => t.id === id);
  for (const [n, english, hindi, roman, numeral, ord] of NUMBER_ROWS) {
    assert.equal(wordsToNumber(english).int, BigInt(n), `${n}: ${english}`);
    assert.equal(hindi, hindiWords(BigInt(n)), `${n}: Hindi`);
    assert.equal(roman.split(' ').length, hindi.split(' ').length, `${n}: one Roman word per Hindi word`);
    assert.ok(/^[a-z]+( [a-z]+)*$/.test(roman), `${n}: ${roman}`);
    if (n <= 3999) assert.equal(run(tool('roman-numerals'), { v: String(n) }).out.rows[0].value, numeral, `${n}: Roman numeral`);
    assert.equal(run(tool('ordinal-numbers'), { n: String(n) }).out.rows[0].value, ord, `${n}: ordinal`);
  }
});

test('Hindi Roman spellings: 100 distinct words, one for each of 0 to 99, and a word it does not know is flagged', () => {
  assert.equal(HINDI_ROMAN.length, 100);
  assert.equal(new Set(HINDI_ROMAN).size, 100);
  for (let i = 0; i < 100; i++) assert.equal(hindiRoman(hindiWords(BigInt(i))), HINDI_ROMAN[i], `${i}`);
  assert.equal(hindiRoman('एक लाख'), 'ek laakh');
  assert.equal(hindiRoman('दो करोड़ पचास हज़ार'), 'do karod pachaas hazaar');
  assert.equal(hindiRoman('अज्ञात'), '?');
  assert.equal(romanNumeral(0), '—');
  assert.equal(romanNumeral(3999), 'MMMCMXCIX');
  assert.equal(romanNumeral(4000), '—');
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23, 101, 111, 112, 113].map(ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd', '101st', '111th', '112th', '113th']);
});
