import { test } from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/languages-b.js';
import { run, defaults } from '../../site/src/core/engine.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { scanPart, scanVerse, aksharas, recogniseMatrik, recogniseVarnik, summarise, MAX_LINES } from '../../site/src/lib/languages-b-chhand.js';

const tool = (id) => {
  const t = tools.find((x) => x.id === id);
  assert.ok(t, `missing ${id}`);
  return t;
};
const go = (id, raw = {}) => run(tool(id), { ...defaults(tool(id)), ...raw });
const row = (out, label) => out.rows.find((r) => r.label === label)?.value;

test('every tool sits in a declared languages topic and has clean metadata', () => {
  assert.deepEqual(Object.fromEntries(tools.map((t) => [t.id, t.group])), {
    'chhand-matra-counter': 'Hindi and Sanskrit',
    'hindi-varnamala-barakhadi-table': 'Hindi and Sanskrit',
    'one-word-substitutions': 'English vocabulary',
    'figures-of-speech-literary-terms-table': 'English vocabulary',
  });
  for (const t of tools) {
    assert.ok(CATEGORY_BY_ID.languages.topics.includes(t.group), `${t.id}: "${t.group}" is not a declared languages topic`);
    assert.ok(t.desc.length > 40 && t.desc.length <= 140, `${t.id}: desc is ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${t.id}: ${t.keywords.length} keywords`);
    assert.equal(new Set(t.keywords).size, t.keywords.length, `${t.id}: duplicate keyword`);
    assert.ok(t.keywords.every((k) => /^[\x20-\x7e]+$/.test(k)), `${t.id}: keywords are matched in Latin letters only`);
  }
});

// ---- chhand-matra-counter -------------------------------------------------------------------

const WORDS = [
  // word, marks, matras (script-based counting)
  ['कमल', '।।।', 3], ['काम', 'ऽ।', 3], ['सत्य', 'ऽ।', 3], ['अंत', 'ऽ।', 3], ['हंस', 'ऽ।', 3], ['हँस', '।।', 2],
  ['क्या', 'ऽ', 2], ['प्रेम', 'ऽ।', 3], ['श्री', 'ऽ', 2], ['क्षमा', '।ऽ', 3], ['शिक्षा', 'ऽऽ', 4], ['कृष्ण', 'ऽ।', 3],
  ['जगत्', '।ऽ', 3], ['विद्वान्', 'ऽऽ', 4], ['सोऽहम्', 'ऽऽ', 4], ['ऋषि', '।।', 2], ['ॐ', 'ऽ', 2], ['पंथी', 'ऽऽ', 4],
  ['प्रातः', 'ऽऽ', 4], ['दुःख', 'ऽ।', 3], ['संस्कृत', 'ऽ।।', 4], ['राष्ट्र', 'ऽ।', 3], ['खजूर', '।ऽ।', 4], ['अर्हता', 'ऽ।ऽ', 5],
];

test('chhand: laghu and guru of single words (long vowel, anusvara, visarga, conjunct, halant)', () => {
  for (const [word, marks, matras] of WORDS) {
    const r = scanPart(word);
    assert.equal(r.marks, marks, word);
    assert.equal(r.matras, matras, word);
  }
});

test('chhand: chandrabindu changes nothing, anusvara and visarga make a syllable guru', () => {
  assert.equal(scanPart('आँख').matras, 3);
  assert.equal(scanPart('अ').matras, 1);
  assert.equal(scanPart('अँ').matras, 1);
  assert.equal(scanPart('अं').matras, 2);
  assert.equal(scanPart('अः').matras, 2);
});

test('chhand: a conjunct ending in ह keeps the previous syllable short unless the option is off', () => {
  assert.equal(scanPart('तुम्हारा').marks, '।ऽऽ');
  assert.equal(scanPart('कन्हैया').matras, 5);
  assert.equal(scanPart('उन्हें').matras, 3);
  assert.equal(scanPart('तुम्हारा', { hConjunct: false }).marks, 'ऽऽऽ');
  assert.equal(scanPart('उन्हें', { hConjunct: false }).matras, 4);
  assert.equal(scanPart('ब्रह्मा').matras, 4, 'ह as the first member (ह्म) is an ordinary conjunct');
  assert.equal(scanPart('अर्हता').marks, 'ऽ।ऽ', 'reph + ह is an ordinary conjunct');
});

test('chhand: last-syllable and cross-word options', () => {
  assert.equal(scanPart('कमल').marks, '।।।');
  assert.equal(scanPart('कमल', { finalGuru: true }).marks, '।।ऽ');
  assert.equal(scanPart('अब स्वर').matras, 4);
  assert.equal(scanPart('अब स्वर', { crossWord: true }).matras, 5);
  assert.equal(scanPart('अब स्वर', { crossWord: true }).marks, '।ऽ ।।');
  assert.equal(scanPart('अब तुम्हारा', { crossWord: true }).marks, '।। ।ऽऽ', 'ह-conjunct exception also holds across words');
});

test('chhand: aksharas split clusters and vowels, ignore stray signs, ZWJ and avagraha', () => {
  assert.deepEqual(aksharas('क्या').map((a) => a.cons.length), [2]);
  assert.deepEqual(aksharas('राष्ट्र').map((a) => a.cons.length), [1, 3]);
  assert.equal(aksharas('जगत्').length, 2);
  assert.equal(aksharas('जगत्')[1].closed, true);
  assert.equal(aksharas('ा').length, 0);
  assert.equal(scanPart('क\u094D\u200Dष').syllables, 1);
  assert.equal(scanPart('सोऽहम्').syllables, 2);
  assert.equal(scanPart('abc १२३ ।').syllables, 0);
  assert.equal(scanPart('ड\u093C').matras, scanPart('\u095D').matras, 'precomposed and decomposed nukta letters count alike');
});

test('chhand: any Devanagari code point, alone or between common signs, scans cleanly', () => {
  for (let cp = 0x900; cp < 0x980; cp++) {
    for (const edge of ['क', '\u094D', '\u093E', '\u0902']) {
      const r = scanPart(`${edge}${String.fromCodePoint(cp)}${edge}`);
      assert.ok(r.matras >= r.syllables && r.matras <= 2 * r.syllables, `U+${cp.toString(16)} next to ${edge}`);
      assert.equal(r.marks.replace(/ /g, '').length, r.syllables);
    }
  }
});

const VERSES = {
  kabir: ['बड़ा हुआ तो क्या हुआ, जैसे पेड़ खजूर।\nपंथी को छाया नहीं, फल लागे अति दूर॥', 'Doha: 13 + 11 on both lines'],
  rahim: ['रहिमन धागा प्रेम का, मत तोड़ो चटकाय।\nटूटे पे फिर ना जुड़े, जुड़े गाँठ परि जाय॥', 'Doha: 13 + 11 on both lines'],
  chaupai: ['जय हनुमान ज्ञान गुन सागर।\nजय कपीस तिहुँ लोक उजागर॥', 'Chaupai: 16 matras in every part'],
  sortha: ['कुंद इंदु सम देह, उमा रमन करुना अयन।\nजाहि दीन पर नेह, करउ कृपा मर्दन मयन॥', 'Sortha or rola: 11 + 13 on both lines'],
  rola: ['नीलांबर परिधान, हरित पट पर सुंदर है।\nसूर्य-चंद्र युग मुकुट, मेखला रत्नाकर है॥', 'Sortha or rola: 11 + 13 on both lines'],
  barvai: ['प्रेम प्रीति को बिरवा, चले लगाय।\nसींचन की सुधि लीजो, मुरझि न जाय॥', 'Barvai: 12 + 7 on both lines'],
  harigitika: ['कहती हुई यों उत्तरा के, नेत्र जल से भर गए।\nहिम के कणों से पूर्ण मानो, हो गए पंकज नए॥', 'Harigitika: 16 + 12 on both lines'],
};

test('chhand: textbook verses are recognised from their matras', () => {
  for (const [name, [text, want]] of Object.entries(VERSES)) {
    assert.equal(recogniseMatrik(scanVerse(text)).value, want, name);
  }
});

test('chhand: matras of the Kabir doha, part by part, with the laghu–guru marks', () => {
  const lines = scanVerse(VERSES.kabir[0]);
  assert.deepEqual(lines.map((l) => l.map((p) => p.matras)), [[13, 11], [13, 11]]);
  assert.equal(lines[0][0].marks, '।ऽ ।ऽ ऽ ऽ ।ऽ');
  assert.equal(lines[0][1].marks, 'ऽऽ ऽ। ।ऽ।');
  assert.equal(lines[0][0].text, 'बड़ा हुआ तो क्या हुआ');
  assert.deepEqual(lines.map((l) => l.map((p) => p.syllables)), [[8, 7], [7, 8]]);
  const s = summarise(lines);
  assert.equal(s.matrasPerLine, '24, 24');
  assert.equal(s.matrasPerPart, '13 + 11, 13 + 11');
  assert.equal(s.totalMatras, 48);
  assert.equal(s.endings, 'ऽ।, ऽ।');
});

test('chhand: parts may sit on separate lines or share one line, and a half-written pattern is not claimed', () => {
  const oneEach = scanVerse('बड़ा हुआ तो क्या हुआ\nजैसे पेड़ खजूर\nपंथी को छाया नहीं\nफल लागे अति दूर');
  assert.equal(recogniseMatrik(oneEach).value, 'Doha: 13 + 11 matras in turn');
  assert.equal(recogniseMatrik(scanVerse('बड़ा हुआ तो क्या हुआ, जैसे पेड़ खजूर')).value, 'Doha: 13 + 11 on the line');
  assert.match(recogniseMatrik(scanVerse('बड़ा हुआ तो क्या हुआ जैसे पेड़ खजूर')).value, /^No standard chhand/);
  assert.match(recogniseMatrik(scanVerse('बड़ा हुआ तो क्या हुआ, जैसे पेड़')).value, /^No standard chhand/);
});

test('chhand: parts split at comma, semicolon, danda, double danda, slash and pipe; empty parts and verse numbers are dropped', () => {
  const lines = scanVerse('राम, राम; राम। राम॥ राम / राम | राम ॥ १२ ॥\n\n   \nabc');
  assert.equal(lines.length, 1);
  assert.equal(lines[0].length, 7);
  assert.ok(lines[0].every((p) => p.text === 'राम' && p.matras === 3));
});

test('chhand: anushtup is recognised from 8-syllable padas (Gita 2.47) and the pada marks follow the pathya rule', () => {
  const text = 'कर्मण्येवाधिकारस्ते मा फलेषु कदाचन।\nमा कर्मफलहेतुर्भूर्मा ते सङ्गोऽस्त्वकर्मणि॥';
  const lines = scanVerse(text);
  assert.deepEqual(lines.map((l) => l.map((p) => p.syllables)), [[16], [16]]);
  assert.equal(recogniseVarnik(lines).value, 'Anushtup: 4 × 8 syllables');
  assert.equal(recogniseVarnik(scanVerse(`${text}\n${text}`)).value, 'Anushtup: 2 shlokas of 4 × 8 syllables');
  assert.equal(recogniseVarnik(scanVerse('कर्मण्येवाधिकारस्ते, मा फलेषु कदाचन')).value, 'Not an anushtup');
  assert.equal(lines[0][0].marks, 'ऽऽऽऽ।ऽऽऽ ऽ ।ऽ। ।ऽ।।');
  const padas = lines.flatMap((l) => l.flatMap((p) => {
    const marks = p.marks.replace(/ /g, '');
    return [marks.slice(0, 8), marks.slice(8)];
  }));
  padas.forEach((pada, i) => {
    assert.equal(pada.length, 8);
    assert.equal(pada[4], '।', `pada ${i + 1}: 5th syllable laghu`);
    assert.equal(pada[5], 'ऽ', `pada ${i + 1}: 6th syllable guru`);
    assert.equal(pada[6], i % 2 === 0 ? 'ऽ' : '।', `pada ${i + 1}: 7th syllable`);
  });
});

test('chhand-matra-counter tool: defaults give the Kabir doha as 13 + 11 on both lines', () => {
  const r = go('chhand-matra-counter');
  assert.ok(r.ok, r.error);
  assert.equal(r.out.rows[0].label, 'Chhand recognised');
  assert.equal(r.out.rows[0].value, 'Doha: 13 + 11 on both lines');
  assert.equal(row(r.out, 'Matras per line'), '24, 24');
  assert.equal(row(r.out, 'Matras per part'), '13 + 11, 13 + 11');
  assert.equal(row(r.out, 'Total matras'), 48);
  assert.equal(row(r.out, 'Line endings (last two marks)'), 'ऽ।, ऽ।');
  assert.deepEqual(r.out.table.head, ['Line', 'Part', 'Laghu–guru marks', 'Matras', 'Syllables']);
  assert.deepEqual(r.out.table.rows[0], [1, 'बड़ा हुआ तो क्या हुआ', '।ऽ ।ऽ ऽ ऽ ।ऽ', 13, 8]);
  assert.deepEqual(r.out.table.rows[3], [2, 'फल लागे अति दूर', '।। ऽऽ ।। ऽ।', 11, 8]);
  assert.equal(r.out.table.rows.length, 4);
});

test('chhand-matra-counter tool: varnik mode counts syllables and flags anushtup', () => {
  const doha = go('chhand-matra-counter', { mode: 'varnik' });
  assert.ok(doha.ok, doha.error);
  assert.equal(doha.out.rows[0].label, 'Varnik chhand');
  assert.equal(doha.out.rows[0].value, 'Not an anushtup');
  assert.equal(row(doha.out, 'Syllables per part'), '8 + 7, 7 + 8');
  assert.equal(row(doha.out, 'Total syllables'), 30);
  const gita = go('chhand-matra-counter', { mode: 'varnik', text: 'कर्मण्येवाधिकारस्ते मा फलेषु कदाचन। मा कर्मफलहेतुर्भूर्मा ते सङ्गोऽस्त्वकर्मणि॥' });
  assert.equal(gita.out.rows[0].value, 'Anushtup: 4 × 8 syllables');
  assert.equal(row(gita.out, 'Syllables per part'), '16 + 16');
  assert.equal(row(gita.out, 'Syllables per line'), '32');
});

test('chhand-matra-counter tool: the three conventions change the count as described', () => {
  const text = 'तुम्हारा तुम्हारा तुम्हारा घर, अब स्वर स्वर स्वर स्वर';
  const total = (raw) => row(go('chhand-matra-counter', { text, ...raw }).out, 'Total matras');
  assert.equal(total({}), 17 + 10, 'तुम्हारा counts 5 three times, घर 2 | अब 2 and स्वर 2 four times');
  assert.equal(total({ hConjunct: '' }), 27 + 3, 'each तुम्हारा becomes 6');
  assert.equal(total({ crossWord: '1' }), 27 + 4, 'अब and the first three स्वर gain a matra before the next conjunct');
  assert.equal(total({ finalGuru: '1' }), 27 + 2, 'one extra matra at the end of each part');
});

test('chhand-matra-counter tool: input errors are explained and the limits hold', () => {
  for (const text of ['', 'bada hua to kya hua', '१२३ ॥', '😀']) {
    const r = go('chhand-matra-counter', { text });
    assert.equal(r.ok, false);
    assert.match(r.error, /Devanagari|required/);
  }
  const many = Array.from({ length: MAX_LINES + 1 }, () => 'राम राम').join('\n');
  assert.match(go('chhand-matra-counter', { text: many }).error, /at most 40 lines/);
  assert.ok(go('chhand-matra-counter', { text: many.split('\n').slice(0, MAX_LINES).join('\n') }).ok);
  const parts = Array.from({ length: 5 }, () => Array.from({ length: 41 }, () => 'रा').join(', ')).join('\n');
  assert.match(go('chhand-matra-counter', { text: parts }).error, /Too many parts/);
});

// ---- hindi-varnamala-barakhadi-table --------------------------------------------------------

const rowsOf = (id) => {
  const t = tool(id);
  return typeof t.rows === 'function' ? t.rows() : t.rows;
};
const VARNAMALA = 'hindi-varnamala-barakhadi-table';
const cps = (s) => [...s].map((c) => c.codePointAt(0).toString(16).padStart(4, '0')).join(' ');

test('varnamala: every row is clean, normalised, unique and shaped like the head', () => {
  const t = tool(VARNAMALA);
  const rows = rowsOf(VARNAMALA);
  assert.equal(t.type, 'table');
  assert.ok(rows.length >= 140 && rows.length <= 160, `${rows.length} rows`);
  for (const r of rows) {
    assert.equal(r.length, t.head.length, r[0]);
    for (const c of r) assert.ok(c && c === c.trim() && c === c.normalize('NFC') && !/\s{2}|undefined|NaN/.test(c), `bad cell "${c}" in ${r[0]}`);
    assert.ok(!/[\u0900-\u097F]/.test(r[1]), `${r[0]}: the Roman sound has Devanagari in it`);
    assert.match(r[3], /^[\u0900-\u097F]+ \([a-z]+\)$/, `${r[0]}: example word`);
  }
  assert.equal(new Set(rows.map((r) => r[0])).size, rows.length, 'a letter or sign appears twice');
});

test('varnamala: 13 swar in the school order, then the 33 consonants by varg', () => {
  const rows = rowsOf(VARNAMALA);
  assert.deepEqual(rows.slice(0, 13).map((r) => r[0]), ['अ', 'आ', 'इ', 'ई', 'उ', 'ऊ', 'ऋ', 'ए', 'ऐ', 'ओ', 'औ', 'अं', 'अः']);
  assert.deepEqual(rows.slice(0, 13).map((r) => r[1].split(' ')[0]), ['a', 'aa', 'i', 'ee', 'u', 'oo', 'ri', 'e', 'ai', 'o', 'au', 'am', 'ah']);
  const vyanjan = rows.filter((r) => r[2].startsWith('Vyanjan: '));
  assert.equal(vyanjan.length, 33 + 4 + 7);
  assert.deepEqual(vyanjan.slice(0, 33).map((r) => r[0]).join(''), 'कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसह');
  const groups = vyanjan.slice(0, 33).map((r) => r[2].replace('Vyanjan: ', '').split(' ')[0]);
  const counts = Object.fromEntries([...new Set(groups)].map((g) => [g, groups.filter((x) => x === g).length]));
  assert.deepEqual(counts, { ka: 5, cha: 5, Ta: 5, ta: 5, pa: 5, antastha: 4, ushma: 4 });
  assert.deepEqual(vyanjan.slice(33, 37).map((r) => cps(r[0])), ['0915 094d 0937', '0924 094d 0930', '091c 094d 091e', '0936 094d 0930']);
  assert.deepEqual(vyanjan.slice(37, 39).map((r) => r[0]), ['ड\u093C', 'ढ\u093C']);
});

test('varnamala: sounds of the letters and spot checks', () => {
  const sound = (letter) => rowsOf(VARNAMALA).find((r) => r[0] === letter)?.[1];
  assert.equal(sound('क'), 'ka');
  assert.equal(sound('ट'), 'Ta (ṭa)');
  assert.equal(sound('त'), 'ta');
  assert.equal(sound('श'), 'sha (śa)');
  assert.equal(sound('ष'), 'Sha (ṣa)');
  assert.equal(sound('क्ष'), 'ksha (kṣa)');
  assert.equal(sound('ज्ञ'), 'gya (jña)');
  assert.equal(sound('ड़'), 'Ra (ṛa)');
  assert.equal(sound('ऋ'), 'ri (ṛ)');
  assert.equal(sound('ज़'), 'za');
  assert.equal(sound('स्थ'), 'stha');
});

test('varnamala: the matras on क and the signs come in textbook order and each example word contains the sign', () => {
  const rows = rowsOf(VARNAMALA);
  const matras = rows.filter((r) => /^(Matra|Anusvar ◌|Visarga ◌|Chandrabindu|Halant)/.test(r[2]));
  const signs = ['\u093E', '\u093F', '\u0940', '\u0941', '\u0942', '\u0943', '\u0947', '\u0948', '\u094B', '\u094C', '\u0949', '\u0902', '\u0903', '\u0901', '\u094D'];
  assert.equal(matras.length, signs.length);
  matras.forEach((r, i) => {
    assert.equal(r[0], `क${signs[i]}`, r[2]);
    assert.ok(r[2].includes(`◌${signs[i]}`), `${r[0]}: type names the sign`);
    assert.ok(r[3].includes(signs[i]), `${r[0]}: example word ${r[3]} lacks the sign`);
  });
  assert.deepEqual(matras.slice(0, 5).map((r) => r[1]), ['kaa (kā)', 'ki', 'kee (kī)', 'ku', 'koo (kū)']);
});

test('varnamala: a barakhadi row for 33 consonants, 4 conjunct letters and ड़ ढ़, each with the 12 forms', () => {
  const rows = rowsOf(VARNAMALA).filter((r) => r[2].startsWith('Barakhadi'));
  assert.equal(rows.length, 33 + 4 + 2);
  const signs = ['', '\u093E', '\u093F', '\u0940', '\u0941', '\u0942', '\u0947', '\u0948', '\u094B', '\u094C', '\u0902', '\u0903'];
  const forms = (r) => r[0].split(' ');
  for (const r of rows) {
    const base = forms(r)[0];
    assert.equal(forms(r).length, 12, base);
    assert.equal(r[1].split(' ').length, 12, base);
    assert.deepEqual(forms(r), signs.map((s) => base + s), base);
    assert.equal(r[2], `Barakhadi: ${base} with the 12 forms`);
  }
  const ka = rows[0];
  assert.equal(ka[0], 'क का कि की कु कू के कै को कौ कं कः');
  assert.equal(ka[1], 'ka kaa ki kee ku koo ke kai ko kau kam kah');
  const gya = rows.find((r) => r[0].startsWith('ज्ञ '));
  assert.equal(gya[0], 'ज्ञ ज्ञा ज्ञि ज्ञी ज्ञु ज्ञू ज्ञे ज्ञै ज्ञो ज्ञौ ज्ञं ज्ञः');
  assert.equal(gya[1], 'gya gyaa gyi gyee gyu gyoo gye gyai gyo gyau gyam gyah');
  const ra = rows.find((r) => r[1].startsWith('Ra '));
  assert.equal(cps(forms(ra)[1]), '0921 093c 093e', 'the nukta comes before the vowel sign');
  assert.equal(rows.find((r) => r[0].startsWith('ट '))[1], 'Ta Taa Ti Tee Tu Too Te Tai To Tau Tam Tah');
});

test('varnamala: conjunct examples contain the conjunct, and the common ones are present', () => {
  const rows = rowsOf(VARNAMALA);
  const conj = rows.filter((r) => r[2] === 'Sanyukt akshar (conjunct)');
  assert.ok(conj.length >= 35);
  for (const r of conj) {
    assert.ok(r[0].includes('\u094D') && [...r[0]].length >= 3, `${r[0]} is not a conjunct`);
    assert.ok(r[3].includes(r[0]), `${r[0]}: example word ${r[3]} does not contain it`);
  }
  const has = (letter) => conj.some((r) => r[0] === letter);
  for (const letter of ['क्क', 'च्च', 'त्य', 'द्ध', 'प्र', 'स्त', 'ष्ट', 'र्म']) assert.ok(has(letter), letter);
  for (const r of rows.filter((x) => x[2].startsWith('Vyanjan: ') && !x[2].includes('nukta'))) assert.ok(r[3].includes(r[0]) || r[0].length === 1, r[0]);
});

// ---- one-word-substitutions -----------------------------------------------------------------

const ONE_WORD = 'one-word-substitutions';

// one word → a fragment its phrase must contain, so a shifted or mistyped pair is caught
const PAIRS = {
  philanthropist: 'loves mankind', misanthrope: 'hates mankind', misogynist: 'hates women', bibliophile: 'loves books', atheist: 'not believe',
  agnostic: 'cannot be known', somnambulist: 'in his sleep', insomniac: 'cannot sleep', cannibal: 'human flesh', polyglot: 'many languages',
  emigrant: 'leaves his country', immigrant: 'comes to a foreign country', mercenary: 'for money', nomad: 'no fixed home', tyrant: 'cruelly',
  democracy: 'by the people', autocracy: 'single ruler', monarchy: 'king or a queen', oligarchy: 'small group', plutocracy: 'the rich',
  theocracy: 'religious leaders', bureaucracy: 'officials', aristocracy: 'nobility',
  regicide: 'king or a queen', patricide: 'father', matricide: 'mother', fratricide: 'brother', infanticide: 'baby', suicide: 'oneself', genocide: 'whole race',
  hydrophobia: 'water', acrophobia: 'heights', claustrophobia: 'closed', agoraphobia: 'open or crowded', xenophobia: 'foreigners', arachnophobia: 'spiders',
  ornithology: 'birds', entomology: 'insects', etymology: 'origin', numismatics: 'coins', graphology: 'handwriting', archaeology: 'ancient remains', meteorology: 'weather',
  paediatrician: 'children', dermatologist: 'skin', cardiologist: 'heart', ophthalmologist: 'eye', gynaecologist: 'women', psychiatrist: 'mental',
  aviary: 'birds', apiary: 'bees', aquarium: 'fish', monastery: 'monks', convent: 'nuns', cemetery: 'buried', crematorium: 'cremated', mint: 'coins', granary: 'grain', hangar: 'aircraft',
  invisible: 'cannot be seen', inaudible: 'cannot be heard', illegible: 'cannot be read', incorrigible: 'corrected', inevitable: 'avoided', invincible: 'defeated',
  insatiable: 'satisfied', ephemeral: 'short time', obsolete: 'no longer in use', omnipresent: 'everywhere', omnipotent: 'unlimited power', omniscient: 'knows everything',
  omnivorous: 'plants and animals', herbivorous: 'only plants', carnivorous: 'flesh', ambidextrous: 'both hands', edible: 'can be eaten', fragile: 'easily broken',
  eulogy: 'praise', elegy: 'mourning', lullaby: 'baby', soliloquy: 'alone on the stage', anthology: 'collection', antidote: 'poison', pension: 'retired', ransom: 'release', pilgrimage: 'holy place',
};

test('one-word-substitutions: about 150 clean rows of phrase, one word and note', () => {
  const t = tool(ONE_WORD);
  const rows = rowsOf(ONE_WORD);
  assert.equal(t.type, 'table');
  assert.deepEqual(t.head, ['Phrase', 'One word', 'Notes (part of speech)']);
  assert.ok(rows.length >= 120 && rows.length <= 160, `${rows.length} rows`);
  for (const [phrase, word, note] of rows) {
    for (const c of [phrase, word, note]) assert.ok(c && c === c.trim() && !/\s{2}|[|\n]|undefined/.test(c), `bad cell "${c}"`);
    assert.match(phrase, /^[A-Z][^.]*[a-z]$/, `${word}: phrase`);
    assert.match(word, /^[a-z]+$/, `${word}: one word`);
    assert.match(note, /^(noun \((person|government|killing|fear|study|doctor|place|writing and speech|other)\)|adjective)(; [A-Za-z ]+)?$/, `${word}: note "${note}"`);
  }
  assert.equal(new Set(rows.map((r) => r[0].toLowerCase())).size, rows.length, 'duplicate phrase');
  assert.equal(new Set(rows.map((r) => r[1])).size, rows.length, 'duplicate one word');
});

test('one-word-substitutions: every standard pair is matched to the right phrase', () => {
  const rows = rowsOf(ONE_WORD);
  for (const [word, fragment] of Object.entries(PAIRS)) {
    const row = rows.find((r) => r[1] === word);
    assert.ok(row, `missing ${word}`);
    assert.ok(row[0].toLowerCase().includes(fragment), `${word}: "${row[0]}" should mention "${fragment}"`);
  }
});

test('one-word-substitutions: parts of speech, variants and groups', () => {
  const rows = rowsOf(ONE_WORD);
  const note = (word) => rows.find((r) => r[1] === word)[2];
  assert.equal(note('philanthropist'), 'noun (person)');
  assert.equal(note('misanthrope'), 'noun (person); also misanthropist');
  assert.equal(note('paediatrician'), 'noun (doctor); US spelling pediatrician');
  assert.equal(note('invisible'), 'adjective');
  assert.equal(note('ambidextrous'), 'adjective', 'a person described by an adjective is still an adjective');
  assert.equal(note('hydrophobia'), 'noun (fear)');
  assert.equal(note('ornithology'), 'noun (study)');
  assert.equal(note('aviary'), 'noun (place)');
  const count = (pos) => rows.filter((r) => r[2].startsWith(pos)).length;
  assert.ok(count('noun (person)') >= 25 && count('adjective') >= 25 && count('noun (study)') >= 15 && count('noun (place)') >= 12);
});

// ---- figures-of-speech-literary-terms-table -------------------------------------------------

const FIGURES = 'figures-of-speech-literary-terms-table';
const CATEGORIES = ['Figure of speech', 'Sound device', 'Metre', 'Poetic form', 'Genre', 'Dramatic term', 'Narrative technique', 'Movement', 'Critical term'];

test('figures-of-speech-literary-terms-table: about 150 clean rows in nine categories, no term twice', () => {
  const t = tool(FIGURES);
  const rows = rowsOf(FIGURES);
  assert.equal(t.type, 'table');
  assert.deepEqual(t.head, ['Term', 'Category', 'Definition', 'Example']);
  assert.ok(rows.length >= 130 && rows.length <= 170, `${rows.length} rows`);
  for (const [term, category, definition, example] of rows) {
    for (const c of [term, category, definition, example]) assert.ok(c && c === c.trim() && !/\s{2}|[|\n]|undefined/.test(c), `bad cell "${c}" in ${term}`);
    assert.ok(CATEGORIES.includes(category), `${term}: category "${category}"`);
    assert.match(term, /^[A-Z]/, term);
    assert.ok(definition.endsWith('.') && definition.length >= 25 && definition.length <= 180, `${term}: definition`);
    assert.ok(example.length >= 8 && example.length <= 130, `${term}: example`);
  }
  assert.equal(new Set(rows.map((r) => r[0].toLowerCase())).size, rows.length, 'a term appears twice');
  const count = (c) => rows.filter((r) => r[1] === c).length;
  assert.ok(count('Figure of speech') >= 30 && count('Sound device') >= 10 && count('Metre') >= 10 && count('Poetic form') >= 20 && count('Genre') >= 18);
  assert.ok(count('Dramatic term') >= 10 && count('Narrative technique') >= 15 && count('Movement') >= 10 && count('Critical term') >= 12);
  assert.deepEqual([...new Set(rows.map((r) => r[1]))], CATEGORIES, 'categories are grouped in this order');
});

test('figures-of-speech-literary-terms-table: every term a syllabus expects is present, in the right category', () => {
  const rows = rowsOf(FIGURES);
  const want = {
    'Figure of speech': ['Simile', 'Metaphor', 'Personification', 'Hyperbole', 'Oxymoron', 'Verbal irony', 'Situational irony', 'Dramatic irony', 'Paradox', 'Antithesis', 'Euphemism', 'Apostrophe', 'Synecdoche', 'Metonymy', 'Pun', 'Zeugma', 'Conceit', 'Pathetic fallacy'],
    'Sound device': ['Alliteration', 'Assonance', 'Consonance', 'Onomatopoeia', 'Rhyme', 'Internal rhyme', 'Slant rhyme', 'Refrain'],
    Metre: ['Iamb', 'Trochee', 'Anapaest', 'Dactyl', 'Spondee', 'Iambic pentameter', 'Caesura', 'Enjambment'],
    'Poetic form': ['Sonnet', 'Petrarchan sonnet', 'Shakespearean sonnet', 'Ode', 'Elegy', 'Ballad', 'Epic', 'Blank verse', 'Free verse', 'Rhyme scheme', 'Haiku', 'Limerick', 'Villanelle', 'Ghazal'],
    Genre: ['Tragedy', 'Comedy', 'Tragicomedy', 'Satire', 'Bildungsroman', 'Epistolary novel', 'Allegory', 'Fable', 'Autobiography'],
    'Dramatic term': ['Hamartia', 'Catharsis', 'Hubris', 'Soliloquy', 'Aside', 'Deus ex machina'],
    'Narrative technique': ['Stream of consciousness', 'Unreliable narrator', 'Point of view', 'Flashback', 'Foreshadowing', 'In medias res', 'Symbol', 'Imagery', 'Tone', 'Mood'],
    Movement: ['Renaissance', 'Romanticism', 'Realism', 'Modernism', 'Postmodernism'],
    'Critical term': ['Structuralism', 'Post-structuralism', 'Deconstruction', 'Postcolonialism', 'Intertextuality', 'Subaltern'],
  };
  for (const [category, terms] of Object.entries(want)) {
    for (const term of terms) assert.equal(rows.find((r) => r[0] === term)?.[1], category, term);
  }
});

test('figures-of-speech-literary-terms-table: definitions of the key forms state their rules correctly', () => {
  const def = (term) => rowsOf(FIGURES).find((r) => r[0] === term)[2];
  assert.match(def('Simile'), /"like" or "as"/);
  assert.match(def('Metaphor'), /without "like" or "as"/);
  assert.match(def('Sonnet'), /14-line.*iambic pentameter/);
  assert.match(def('Petrarchan sonnet'), /abbaabba.*cdecde or cdcdcd.*after line 8/);
  assert.match(def('Shakespearean sonnet'), /Three quatrains and a couplet.*abab cdcd efef gg/);
  assert.match(def('Terza rima'), /aba bcb cdc.*Dante/);
  assert.match(def('Villanelle'), /19-line.*five tercets and a quatrain.*two refrains and two rhymes/);
  assert.match(def('Haiku'), /three short lines.*5, 7 and 5/);
  assert.match(def('Limerick'), /five-line.*aabba/);
  assert.match(def('Iambic pentameter'), /five iambs \(ten syllables\)/);
  assert.match(def('Iamb'), /unstressed then one stressed/);
  assert.match(def('Trochee'), /stressed then one unstressed/);
  assert.match(def('Anapaest'), /two unstressed syllables then one stressed/);
  assert.match(def('Dactyl'), /one stressed then two unstressed/);
  assert.match(def('Line length'), /monometer 1, dimeter 2, trimeter 3, tetrameter 4, pentameter 5, hexameter 6.*heptameter 7/);
  assert.match(def('Blank verse'), /Unrhymed.*iambic pentameter/);
  assert.match(def('Hamartia'), /Aristotle/);
  assert.match(def('Three unities'), /one action.*one place.*one day/);
  assert.match(def('Verbal irony'), /opposite of what is meant/);
  assert.match(def('Dramatic irony'), /audience knows something a character does not/);
  assert.match(def('Heroic couplet'), /iambic pentameter.*Dryden and Pope/);
});

