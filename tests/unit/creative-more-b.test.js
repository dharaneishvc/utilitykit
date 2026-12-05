import { test } from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/creative-more-b.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import {
  SWARAS, SHRUTIS, THAATS, TALAS, CARNATIC_TALAS, CHAKRAS, MELAKARTA_NAMES, KATAPAYADI,
  westernNotes, alterations, talaMarks, melakarta, melakartaNumber, katapayadi, musicRows,
} from '../../site/src/lib/creative-more-b-indian-music.js';

const tool = tools.find((t) => t.id === 'indian-classical-music-reference');
const rows = tool.rows();
const find = (group, prefix) => {
  const r = rows.find((x) => x[0] === group && x[1].startsWith(prefix));
  assert.ok(r, `missing ${group} ${prefix}`);
  return r;
};
const thaat = (name) => THAATS.find((t) => t[0] === name);

test('the music reference sits in its topic with a short description', () => {
  assert.equal(tools.length, 1);
  assert.equal(tool.group, 'Music theory and tempo');
  assert.ok(CATEGORY_BY_ID.creative.topics.includes(tool.group));
  assert.equal(tool.type, 'table');
  assert.ok(tool.desc.length <= 140);
  assert.ok(tool.keywords.length >= 8 && tool.keywords.length <= 12);
  assert.ok(tool.keywords.includes('katapayadi'));
  assert.deepEqual(tool.head, ['Group', 'Name or number', 'Details', 'Notes']);
});

test('table: groups in order with the expected row counts', () => {
  const groups = [];
  for (const [g] of rows) if (groups.at(-1) !== g) groups.push(g);
  assert.deepEqual(groups, ['Swara', 'Shruti', 'Thaat', 'Tala', 'Melakarta', 'Katapayadi']);
  const count = (g) => rows.filter((r) => r[0] === g).length;
  assert.deepEqual([12, 8, 10, 15, 72, 11], ['Swara', 'Shruti', 'Thaat', 'Tala', 'Melakarta', 'Katapayadi'].map(count));
  assert.equal(rows.length, musicRows().length);
  for (const r of rows) {
    assert.equal(r.length, 4);
    for (const c of r) assert.equal(typeof c, 'string');
    assert.ok(!/undefined|NaN|\[object/.test(r.join(' ')), r.join(' | '));
  }
});

// ---------------------------------------------------------------- melakarta

test('melakarta: the textbook check values from the specification', () => {
  const swaras = (n) => melakarta(n).swaras.join(' ');
  assert.equal(swaras(1), 'S R1 G1 M1 P D1 N1');
  assert.equal(swaras(8), 'S R1 G2 M1 P D1 N2');
  assert.equal(swaras(29), 'S R2 G3 M1 P D2 N3');
  assert.equal(swaras(65), 'S R2 G3 M2 P D2 N3');
  assert.equal(swaras(72), 'S R3 G3 M2 P D3 N3');
  assert.equal(melakarta(15).name, 'Mayamalavagowla');
  assert.equal(melakarta(22).name, 'Kharaharapriya');
});

test('melakarta: 72 distinct scales, Ma1 up to 36 and Ma2 from 37, six ragas per chakra', () => {
  assert.equal(MELAKARTA_NAMES.length, 72);
  assert.equal(new Set(MELAKARTA_NAMES).size, 72);
  assert.equal(CHAKRAS.length, 12);
  const scales = new Set();
  for (let n = 1; n <= 72; n++) {
    const m = melakarta(n);
    scales.add(m.semitones.join());
    assert.equal(m.semitones[3], n <= 36 ? 5 : 6, `Ma of ${n}`);
    assert.equal(m.chakra, Math.ceil(n / 6));
    assert.equal(m.chakraName, CHAKRAS[m.chakra - 1]);
    assert.equal(melakartaNumber(m.semitones), n, `round trip of ${n}`);
    assert.deepEqual(m.semitones, [...m.semitones].sort((a, b) => a - b), `notes of ${n} ascend`);
    if (n > 36) assert.deepEqual(m.semitones.filter((_, i) => i !== 3), melakarta(n - 36).semitones.filter((_, i) => i !== 3), `${n} differs from ${n - 36} only in Ma`);
    if (n % 6 !== 1) assert.deepEqual(m.semitones.slice(1, 3), melakarta(n - 1).semitones.slice(1, 3), `chakra pair of ${n}`);
  }
  assert.equal(scales.size, 72);
  assert.equal(melakarta(1).chakraName, 'Indu');
  assert.equal(melakarta(72).chakraName, 'Aditya');
});

test('melakartaNumber rejects scales that are not melakartas', () => {
  assert.equal(melakartaNumber([0, 2, 2, 5, 7, 9, 11]), 0);
  assert.equal(melakartaNumber([0, 2, 4, 4, 7, 9, 11]), 0);
  assert.equal(melakartaNumber([0, 2, 4, 5, 6, 9, 11]), 0);
  assert.equal(melakartaNumber([0, 4, 3, 5, 7, 9, 11]), 0);
});

test('melakarta names follow the Katapayadi code (first syllable = units digit, second = tens)', () => {
  const examples = [
    [1, 'kana', 'ka', 'na'], [8, 'hanu', 'ha', 'na'], [15, 'maya', 'ma', 'ya'], [22, 'khara', 'kha', 'ra'],
    [28, 'hari', 'ha', 'ra'], [29, 'dheera', 'dha', 'ra'], [64, 'vacha', 'va', 'ca'], [65, 'mecha', 'ma', 'ca'], [72, 'rasi', 'ra', 'sa'],
  ];
  for (const [n, prefix, a, b] of examples) {
    assert.equal(katapayadi(a, b), n, `code of ${prefix}`);
    assert.ok(MELAKARTA_NAMES[n - 1].toLowerCase().startsWith(prefix), `${MELAKARTA_NAMES[n - 1]} should start with ${prefix}`);
  }
  assert.equal(katapayadi('ṭa', 'ka'), 11);
  assert.equal(katapayadi('ña', 'ña'), 0);
  assert.equal(KATAPAYADI.length, 10);
  assert.deepEqual(KATAPAYADI.map(([d]) => d).sort(), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test('melakarta rows: number first, chakra and swaras, Western notes and thaat link', () => {
  const mela = rows.filter((r) => r[0] === 'Melakarta');
  mela.forEach((r, i) => assert.ok(r[1].startsWith(`${i + 1} ${MELAKARTA_NAMES[i]}`), r[1]));
  assert.deepEqual(find('Melakarta', '29 ').slice(1), ['29 Dheerasankarabharanam', 'Bana chakra (5) · S R2 G3 M1 P D2 N3', 'C D E F G A B · Hindustani Bilawal thaat']);
  assert.equal(find('Melakarta', '1 ')[3], 'C D♭ D F G A♭ A');
  assert.equal(find('Melakarta', '65 ')[3], 'C D E F♯ G A B · Hindustani Kalyan thaat');
  assert.equal(mela.filter((r) => r[3].includes('Hindustani')).length, 10);
});

// ---------------------------------------------------------------- thaats

test('thaats: the ten Bhatkhande thaats with their komal and tivra notes', () => {
  assert.equal(THAATS.length, 10);
  const expected = {
    Bilawal: 'all shuddha', Khamaj: 'komal Ni', Kafi: 'komal Ga, Ni', Asavari: 'komal Ga, Dha, Ni', Bhairavi: 'komal Re, Ga, Dha, Ni',
    Bhairav: 'komal Re, Dha', Kalyan: 'tivra Ma', Marwa: 'komal Re; tivra Ma', Poorvi: 'komal Re, Dha; tivra Ma', Todi: 'komal Re, Ga, Dha; tivra Ma',
  };
  for (const [name, text] of Object.entries(expected)) assert.equal(alterations(thaat(name)[1]), text, name);
  assert.equal(new Set(THAATS.map((t) => t[1].join())).size, 10);
  for (const [, semitones] of THAATS) assert.equal(semitones.length, 7);
});

test('thaats: Western notes with Sa = C and the Carnatic equivalents', () => {
  assert.equal(westernNotes(thaat('Bilawal')[1]), 'C D E F G A B');
  assert.equal(westernNotes(thaat('Khamaj')[1]), 'C D E F G A B♭');
  assert.equal(westernNotes(thaat('Asavari')[1]), 'C D E♭ F G A♭ B♭');
  assert.equal(westernNotes(thaat('Bhairavi')[1]), 'C D♭ E♭ F G A♭ B♭');
  assert.equal(westernNotes(thaat('Kalyan')[1]), 'C D E F♯ G A B');
  assert.equal(westernNotes(thaat('Todi')[1]), 'C D♭ E♭ F♯ G A♭ B');
  const equivalents = { Bilawal: 29, Khamaj: 28, Kafi: 22, Asavari: 20, Bhairavi: 8, Bhairav: 15, Kalyan: 65, Marwa: 53, Poorvi: 51, Todi: 45 };
  for (const [name, n] of Object.entries(equivalents)) assert.equal(melakartaNumber(thaat(name)[1]), n, name);
  assert.match(find('Thaat', 'Kalyan')[3], /^Lydian · Yaman, Bhoopali · Carnatic melakarta 65 Mechakalyani$/);
  assert.match(rows.find((r) => r[0] === 'Thaat' && r[1] === 'Bhairav')[3], /^No standard Western mode/);
});

test('swaras: twelve notes, Sa and Pa fixed, Western equivalents with Sa = C', () => {
  assert.equal(SWARAS.length, 12);
  assert.deepEqual(SWARAS.map((s) => s[1]), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.equal(westernNotes(SWARAS.map((s) => s[1])), 'C D♭ D E♭ E F F♯ G A♭ A B♭ B');
  assert.equal(find('Swara', 'Sa')[2], 'Tonic (0 semitones) · fixed (achala)');
  assert.equal(find('Swara', 'Pa')[2], '7 semitones above Sa · fixed (achala)');
  assert.equal(find('Swara', 'Re komal')[2], '1 semitone above Sa');
  assert.match(find('Swara', 'Ma tivra')[3], /^Western F♯ \(Sa = C\) · Carnatic M2 Prati Madhyamam$/);
  assert.equal(rows.filter((r) => r[0] === 'Swara' && r[2].includes('fixed')).length, 2);
});

// ---------------------------------------------------------------- shrutis

test('shrutis: 22 in the groups 4-3-2-4-4-3-2 with each swara on the last of its group', () => {
  assert.deepEqual(SHRUTIS.map(([, names]) => names.length), [4, 3, 2, 4, 4, 3, 2]);
  const names = SHRUTIS.flatMap(([, n]) => n);
  assert.equal(names.length, 22);
  assert.equal(new Set(names).size, 22);
  const positions = SHRUTIS.map((_, i) => SHRUTIS.slice(0, i + 1).reduce((a, [, x]) => a + x.length, 0));
  assert.deepEqual(positions, [4, 7, 9, 13, 17, 20, 22]);
  assert.deepEqual(positions.map((p) => names[p - 1]), ['Chandovati', 'Raktika', 'Krodha', 'Marjani', 'Alapini', 'Ramya', 'Kshobhini']);
  assert.equal(find('Shruti', 'Ma:')[2], 'Shrutis 10–13: Vajrika, Prasarini, Priti, Marjani');
  assert.equal(find('Shruti', 'Ni:')[3], 'Ni sits on shruti 22 (Kshobhini)');
  assert.match(find('Shruti', 'All')[2], /^4 \+ 3 \+ 2 \+ 4 \+ 4 \+ 3 \+ 2 = 22 shrutis$/);
});

// ---------------------------------------------------------------- talas

test('talas: matras are the sum of the vibhags', () => {
  const matras = Object.fromEntries(TALAS.map(([name, lengths]) => [name, lengths.reduce((a, b) => a + b, 0)]));
  assert.deepEqual(matras, {
    'Teentaal (Tintal)': 16, Jhaptaal: 10, Ektaal: 12, Chautaal: 12, Rupak: 7, Dadra: 6, Keherwa: 8, Dhamar: 14, Deepchandi: 14, Jhoomra: 14, Tilwada: 16,
  });
  assert.deepEqual(Object.fromEntries(CARNATIC_TALAS.map(([name, lengths]) => [name, lengths.reduce((a, b) => a + b, 0)])), { 'Adi tala': 8, 'Rupaka tala': 6, 'Misra chapu': 7 });
  for (const [name, lengths, marks] of TALAS) assert.equal(marks.split(' ').length, lengths.length, `${name}: one mark per vibhag`);
});

test('talas: sam, tali and khali beats', () => {
  assert.equal(talaMarks([4, 4, 4, 4], 'X 2 0 3'), 'sam 1; tali 5, 13; khali 9');
  assert.equal(talaMarks([2, 3, 2, 3], 'X 2 0 3'), 'sam 1; tali 3, 8; khali 6');
  assert.equal(talaMarks([2, 2, 2, 2, 2, 2], 'X 0 2 0 3 4'), 'sam 1; tali 5, 9, 11; khali 3, 7');
  assert.equal(talaMarks([3, 2, 2], '0 2 3'), 'sam 1 (marked khali); tali 4, 6');
  assert.equal(talaMarks([3, 3], 'X 0'), 'sam 1; khali 4');
  assert.equal(talaMarks([4, 4], 'X 0'), 'sam 1; khali 5');
  assert.equal(talaMarks([5, 2, 3, 4], 'X 2 0 3'), 'sam 1; tali 6, 11; khali 8');
  assert.equal(talaMarks([3, 4, 3, 4], 'X 2 0 3'), 'sam 1; tali 4, 11; khali 8');
  assert.equal(talaMarks([4, 4, 2, 2], 'X 2 3 4'), 'sam 1; tali 5, 9, 11');
});

test('talas: rows carry matras, structure, marks and theka', () => {
  assert.deepEqual(find('Tala', 'Teentaal').slice(2), [
    '16 matras · 4+4+4+4 · X 2 0 3',
    'sam 1; tali 5, 13; khali 9 · theka: Dha Dhin Dhin Dha | Dha Dhin Dhin Dha | Dha Tin Tin Ta | Ta Dhin Dhin Dha · The most common tala',
  ]);
  assert.equal(find('Tala', 'Jhaptaal')[2], '10 matras · 2+3+2+3 · X 2 0 3');
  assert.match(find('Tala', 'Keherwa')[3], /theka: Dha Ge Na Ti \| Na Ka Dhi Na$/);
  assert.match(find('Tala', 'Dadra')[3], /^sam 1; khali 4 · theka: Dha Dhin Na \| Dha Tin Na$/);
  assert.match(find('Tala', 'Rupak')[3], /^sam 1 \(marked khali\); tali 4, 6 · theka: Tin Tin Na \| Dhin Na \| Dhin Na/);
  assert.equal(find('Tala', 'Dhamar')[2], '14 matras · 5+2+3+4 · X 2 0 3');
  assert.deepEqual(find('Tala', 'Adachautal').slice(2), ['14 matras', 'Schools divide the 14 matras and mark claps differently; check your own notes']);
  assert.match(find('Tala', 'Chautaal')[3], /some schools count it like Ektaal/);
  assert.equal(find('Tala', 'Adi tala')[2], '8 beats · 4+2+2 (laghu + drutam + drutam)');
  assert.equal(find('Tala', 'Rupaka tala')[2], '6 beats · 2+4 (drutam + laghu)');
  assert.equal(find('Tala', 'Misra chapu')[2], '7 beats · 3+2+2');
});

test('katapayadi rows list the rule and the ten digits', () => {
  const kata = rows.filter((r) => r[0] === 'Katapayadi');
  assert.equal(kata[0][1], 'Rule');
  assert.match(kata[0][3], /Dhee-ra: dha 9, ra 2 = 29 Dheerasankarabharanam/);
  assert.deepEqual(kata.slice(1).map((r) => r[1]), ['Digit 1', 'Digit 2', 'Digit 3', 'Digit 4', 'Digit 5', 'Digit 6', 'Digit 7', 'Digit 8', 'Digit 9', 'Digit 0']);
  assert.equal(find('Katapayadi', 'Digit 6')[2], 'ca ta ṣa');
  assert.equal(find('Katapayadi', 'Digit 0')[2], 'ña na');
});
