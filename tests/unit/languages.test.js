import { test } from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/languages.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { VYAKARAN, VYAKARAN_HEAD } from '../../site/src/lib/languages-vyakaran.js';
import { GRAMMAR, GRAMMAR_HEAD } from '../../site/src/lib/languages-grammar.js';
import { PHRASAL, PHRASAL_HEAD, PHRASAL_TYPES } from '../../site/src/lib/languages-phrasal.js';
import { IDIOMS, IDIOMS_HEAD, idiomKey } from '../../site/src/lib/languages-idioms.js';
import { CONFUSED, CONFUSED_HEAD, CONFUSED_KINDS } from '../../site/src/lib/languages-confused.js';

const GROUPS = {
  'english-grammar-rules-sheet': 'English grammar',
  'phrasal-verbs-table': 'English vocabulary',
  'idioms-and-phrases-table': 'English vocabulary',
  'commonly-confused-words-table': 'English vocabulary',
  'hindi-vyakaran-reference': 'Hindi and Sanskrit',
};
const nfc = (s) => s.normalize('NFC');
const tool = (id) => {
  const t = tools.find((x) => x.id === id);
  assert.ok(t, `missing ${id}`);
  return t;
};
const rowsOf = (id) => {
  const t = tool(id);
  return typeof t.rows === 'function' ? t.rows() : t.rows;
};

test('every table sits in a declared topic and has clean metadata and tidy cells', () => {
  for (const [id, group] of Object.entries(GROUPS)) {
    const t = tool(id);
    assert.equal(t.type, 'table');
    assert.equal(t.group, group);
    assert.ok(CATEGORY_BY_ID.languages.topics.includes(t.group), `${t.group} is not a declared languages topic`);
    assert.ok(t.desc.length > 40 && t.desc.length <= 140, `${id}: desc is ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${id}: ${t.keywords.length} keywords`);
    assert.equal(new Set(t.keywords).size, t.keywords.length, `${id}: duplicate keywords`);
    assert.ok(t.note.length > 40, `${id}: note`);
    const rows = rowsOf(id);
    const seen = new Set();
    for (const r of rows) {
      assert.equal(r.length, t.head.length, `${id}: ${r}`);
      for (const c of r) {
        assert.equal(typeof c, 'string');
        assert.ok(c && c === c.trim() && c === nfc(c) && !/[|\n\r\t]/.test(c), `${id}: untidy cell "${c}"`);
      }
      const key = r.slice(0, 2).join('|').toLowerCase();
      assert.ok(!seen.has(key), `${id}: duplicate row ${key}`);
      seen.add(key);
    }
  }
  assert.equal(tools.length, Object.keys(GROUPS).length);
  assert.equal(new Set(tools.map((t) => t.id)).size, tools.length);
});

// Independent syllable and matra counter for Devanagari verse (aksharas, conjuncts, anusvara, halant).
const CONS = '[\\u0915-\\u0939]\\u093C?';
const AKSHARA = new RegExp(`${CONS}\\u094D(?!${CONS})|(?:${CONS}\\u094D)*${CONS}[\\u093E-\\u094C]?[\\u0901-\\u0903]?|[\\u0905-\\u0914][\\u0901-\\u0903]?`, 'gu');
const CLUSTER = new RegExp(`^(?:${CONS}\\u094D)+${CONS}`, 'u');
const HEAVY_MARKS = new Set([...'\u0906\u0908\u090A\u090F\u0910\u0913\u0914\u093E\u0940\u0942\u0947\u0948\u094B\u094C\u0902\u0903']);

function syllables(word) {
  const out = [];
  for (const a of nfc(word).match(AKSHARA) || []) {
    if (a.endsWith('\u094D')) out[out.length - 1].heavy = true;
    else out.push({ text: a, heavy: [...a].some((ch) => HEAVY_MARKS.has(ch)) });
  }
  out.forEach((s, i) => { if (out[i + 1] && CLUSTER.test(out[i + 1].text)) s.heavy = true; });
  return out;
}
const words = (text) => text.split(/[\s,;।॥\-–—]+/u).filter(Boolean);
const matras = (text) => words(text).flatMap(syllables).reduce((n, s) => n + (s.heavy ? 2 : 1), 0);
const lines = (text) => text.split(/[।॥]/u).map((l) => l.trim()).filter(Boolean);
// Cumulative count after each word: a pause (yati) must fall on a word boundary.
const stops = (line, count) => {
  let n = 0;
  return words(line).map((w) => { n += count(w); return n; });
};
const matrasOf = (w) => syllables(w).reduce((n, s) => n + (s.heavy ? 2 : 1), 0);
const aksharasOf = (w) => syllables(w).length;

test('the matra counter agrees with textbook counts', () => {
  assert.equal(matras('कमल'), 3);
  assert.equal(matras('काम'), 3);
  assert.equal(matras('सत्य'), 3);
  assert.equal(matras('अंत'), 3);
  assert.equal(matras('हँस'), 2);
  assert.equal(matras('जगत्'), 3);
  assert.equal(matras('बड़ा हुआ तो क्या हुआ'), 13);
});

const vyakaran = (term, topic) => {
  const hit = VYAKARAN.filter((r) => nfc(r[1]) === nfc(term) && (!topic || r[0] === nfc(topic)));
  assert.equal(hit.length, 1, `expected one row for ${term}`);
  return hit[0];
};

test('hindi-vyakaran-reference: table shape, topics and size', () => {
  const t = tool('hindi-vyakaran-reference');
  assert.equal(t.head, VYAKARAN_HEAD);
  assert.equal(t.rows, VYAKARAN);
  assert.equal(VYAKARAN_HEAD.length, 5);
  assert.ok(VYAKARAN.length >= 150 && VYAKARAN.length <= 200, `${VYAKARAN.length} rows`);
  const topics = [...new Set(VYAKARAN.map((r) => r[0]))];
  assert.deepEqual(topics, ['वर्ण-विचार', 'उच्चारण स्थान', 'संधि', 'समास', 'कारक', 'रस', 'अलंकार', 'छंद', 'उपसर्ग', 'प्रत्यय', 'वचन', 'लिंग', 'काल', 'वाच्य'].map(nfc));
  assert.ok(/9 ras/.test(t.note) && /8 karak/.test(t.note) && /6 samas/.test(t.note), 'the note names the convention followed');
});

test('hindi-vyakaran-reference: varnamala counts', () => {
  const w = vyakaran('वर्णमाला');
  assert.ok(w[2].includes('52') && w[4].includes('13 स्वर') && w[4].includes('35 व्यंजन') && w[4].includes('= 52'));
  const spash = vyakaran('स्पर्श व्यंजन (25)')[3].split(' · ').map((g) => g.split(': ')[1].split(' '));
  assert.deepEqual(spash.map((g) => g.length), [5, 5, 5, 5, 5]);
  assert.equal(spash.flat().join(''), 'कखगघङचछजझञटठडढणतथदधनपफबभम');
  assert.equal(vyakaran('अंतःस्थ व्यंजन (4)')[3], 'य, र, ल, व');
  assert.equal(vyakaran('ऊष्म व्यंजन (4)')[3], 'श, ष, स, ह');
  for (const x of ['क्ष (क् + ष)', 'त्र (त् + र)', 'ज्ञ (ज् + ञ)', 'श्र (श् + र)']) assert.ok(vyakaran('संयुक्त व्यंजन (4)')[3].includes(nfc(x)), x);
  const places = ['कंठ्य', 'तालव्य', 'मूर्धन्य', 'दंत्य', 'ओष्ठ्य', 'कंठ-तालव्य', 'कंठोष्ठ्य', 'दंतोष्ठ्य', 'नासिक्य'];
  assert.deepEqual(VYAKARAN.filter((r) => r[0] === nfc('उच्चारण स्थान')).map((r) => r[1]), places.map(nfc));
});

test('hindi-vyakaran-reference: places of articulation cover every consonant (nasals twice)', () => {
  const place = new Map();
  for (const r of VYAKARAN.filter((x) => x[0] === nfc('उच्चारण स्थान'))) {
    const letters = r[3].split(', ').flatMap((item) => {
      const varga = item.match(/-वर्ग \(([^)]+)\)/u);
      return varga ? varga[1].split(' ') : [item];
    });
    for (const ch of letters) place.set(ch, [...(place.get(ch) || []), r[1]]);
  }
  for (const ch of 'कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसह') assert.ok(place.has(ch), `${ch} has no place`);
  const only = { ह: 'कंठ्य', व: 'दंतोष्ठ्य', ष: 'मूर्धन्य', श: 'तालव्य', य: 'तालव्य', र: 'मूर्धन्य', ल: 'दंत्य', स: 'दंत्य', क: 'कंठ्य', च: 'तालव्य', ट: 'मूर्धन्य', त: 'दंत्य', प: 'ओष्ठ्य', अ: 'कंठ्य', उ: 'ओष्ठ्य', ऋ: 'मूर्धन्य', ए: 'कंठ-तालव्य', ओ: 'कंठोष्ठ्य' };
  for (const [ch, p] of Object.entries(only)) assert.deepEqual(place.get(ch), [nfc(p)], ch);
  assert.deepEqual(place.get('ण'), ['मूर्धन्य', 'नासिक्य'].map(nfc));
  assert.deepEqual(place.get('म'), ['ओष्ठ्य', 'नासिक्य'].map(nfc));
});

// Vowel sandhi worked independently of the table: a + b joined by the textbook rule.
const SIGN = { अ: '', आ: 'ा', इ: 'ि', ई: 'ी', उ: 'ु', ऊ: 'ू', ऋ: 'ृ', ए: 'े', ऐ: 'ै', ओ: 'ो', औ: 'ौ' };
const VOWEL = Object.fromEntries(Object.entries(SIGN).map(([v, s]) => [s, v]));
const YAN = { इ: '्य', ई: '्य', उ: '्व', ऊ: '्व', ऋ: '्र' };
const AYADI = { ए: 'य', ऐ: 'ाय', ओ: 'व', औ: 'ाव' };
function vowelSandhi(a, b) {
  const last = [...a].pop();
  const v1 = VOWEL[last] || 'अ';
  const stem = VOWEL[last] ? a.slice(0, -1) : a;
  const [v2, rest] = [b[0], b.slice(1)];
  if ('अआ'.includes(v1)) {
    if ('अआ'.includes(v2)) return `${stem}ा${rest}`;
    if ('इई'.includes(v2)) return `${stem}े${rest}`;
    if ('उऊ'.includes(v2)) return `${stem}ो${rest}`;
    if (v2 === 'ऋ') return `${stem}र्${rest}`;
    return `${stem}${'एऐ'.includes(v2) ? 'ै' : 'ौ'}${rest}`;
  }
  if ('इई'.includes(v1) && 'इई'.includes(v2)) return `${stem}ी${rest}`;
  if ('उऊ'.includes(v1) && 'उऊ'.includes(v2)) return `${stem}ू${rest}`;
  if (YAN[v1]) return `${stem}${YAN[v1]}${SIGN[v2]}${rest}`;
  return `${stem}${AYADI[v1]}${SIGN[v2]}${rest}`;
}

test('hindi-vyakaran-reference: every vowel-sandhi example follows its rule', () => {
  let checked = 0;
  for (const term of ['दीर्घ स्वर संधि', 'गुण स्वर संधि', 'वृद्धि स्वर संधि', 'यण स्वर संधि', 'अयादि स्वर संधि']) {
    const row = vyakaran(term, 'संधि');
    for (const [, a, b, c] of `${row[3]}; ${row[4]}`.matchAll(/([\u0900-\u097F]+) \+ ([\u0900-\u097F]+) = ([\u0900-\u097F]+)/gu)) {
      assert.equal(nfc(vowelSandhi(nfc(a), nfc(b))), nfc(c), `${term}: ${a} + ${b} = ${c}`);
      checked++;
    }
  }
  assert.ok(checked >= 20, `only ${checked} examples checked`);
  assert.equal(vowelSandhi('हिम', 'आलय'), 'हिमालय');
  assert.equal(vowelSandhi('सु', 'आगत'), 'स्वागत');
});

test('hindi-vyakaran-reference: consonant and visarga sandhi rows carry the standard examples', () => {
  const rows = VYAKARAN.filter((r) => r[0] === nfc('संधि'));
  assert.equal(rows.length, 21);
  const examples = rows.map((r) => r[3]).join('; ');
  for (const x of ['दिक् + गज = दिग्गज', 'वाक् + मय = वाङ्मय', 'जगत् + नाथ = जगन्नाथ', 'सत् + चरित्र = सच्चरित्र', 'उत् + हार = उद्धार', 'सम् + कल्प = संकल्प', 'सम् + मान = सम्मान', 'परि + नाम = परिणाम', 'अभि + सेक = अभिषेक', 'वि + छेद = विच्छेद', 'उद् + पत्ति = उत्पत्ति', 'मनः + बल = मनोबल', 'निः + आशा = निराशा', 'निः + चल = निश्चल', 'निः + रोग = नीरोग', 'प्रातः + काल = प्रातःकाल']) {
    assert.ok(examples.includes(nfc(x)), x);
  }
});

test('hindi-vyakaran-reference: six samas, eight karak, nine ras plus two', () => {
  const samas = VYAKARAN.filter((r) => r[0] === nfc('समास')).map((r) => r[1]);
  for (const s of ['अव्ययीभाव', 'तत्पुरुष', 'कर्मधारय', 'द्विगु', 'द्वंद्व', 'बहुव्रीहि']) assert.ok(samas.includes(nfc(s)), s);
  assert.equal(samas.filter((s) => s.startsWith(nfc('तत्पुरुष: '))).length, 6);
  assert.equal(samas.filter((s) => s.startsWith(nfc('द्वंद्व: '))).length, 3);
  const karak = VYAKARAN.filter((r) => r[0] === nfc('कारक') && r[1].includes(nfc(' कारक (')));
  assert.deepEqual(karak.map((r) => r[1].match(/\(([^)]+)\)/u)[1]), ['प्रथमा', 'द्वितीया', 'तृतीया', 'चतुर्थी', 'पंचमी', 'षष्ठी', 'सप्तमी', 'संबोधन'].map(nfc));
  assert.deepEqual(karak.map((r) => r[1].split(' ')[0]), ['कर्ता', 'कर्म', 'करण', 'संप्रदान', 'अपादान', 'संबंध', 'अधिकरण', 'संबोधन'].map(nfc));
  const bhav = { 'शृंगार': 'रति', 'हास्य': 'हास', 'करुण': 'शोक', 'रौद्र': 'क्रोध', 'वीर': 'उत्साह', 'भयानक': 'भय', 'बीभत्स': 'जुगुप्सा', 'अद्भुत': 'विस्मय', 'शांत': 'निर्वेद', 'वात्सल्य': 'वत्सलता', 'भक्ति': 'देव-विषयक रति' };
  for (const [name, b] of Object.entries(bhav)) {
    const rows = VYAKARAN.filter((r) => r[0] === nfc('रस') && r[1].startsWith(nfc(`${name} रस`)));
    assert.ok(rows.length >= 1, name);
    for (const r of rows) assert.ok(r[2].startsWith(nfc(`स्थायी भाव: ${b}`)), `${name}: ${r[2]}`);
  }
  assert.ok(vyakaran('संचारी (व्यभिचारी) भाव')[2].includes('33'));
});

test('hindi-vyakaran-reference: gana table matches the yamataraajabhaanasalagaa rule', () => {
  const row = vyakaran('गण', 'छंद');
  const shape = (word) => syllables(word).map((s) => (s.heavy ? 'ऽ' : '।')).join('');
  assert.ok(row[2].includes('यमाताराजभानसलगा'));
  // Each gana is the mnemonic letter plus the two that follow it.
  const mnemonic = syllables('यमाताराजभानसलगा').map((s) => (/[\u093E\u0940\u0942]/u.test(s.text) ? 'ऽ' : '।'));
  const names = ['यगण', 'मगण', 'तगण', 'रगण', 'जगण', 'भगण', 'नगण', 'सगण'];
  const examples = row[3].split(' · ').map((x) => x.split(' '));
  assert.equal(examples.length, 8);
  examples.forEach(([name, mark, word], i) => {
    assert.equal(name, nfc(names[i]));
    assert.equal(mark, mnemonic.slice(i, i + 3).join(''), name);
    assert.equal(shape(word), mark, `${name}: ${word}`);
  });
});

// Each metre: matras per line, and the matra count at which the line pauses (yati).
const METRES = {
  'दोहा': { lines: [24, 24], yati: 13 },
  'सोरठा': { lines: [24, 24], yati: 11 },
  'रोला': { lines: [24, 24], yati: 11 },
  'चौपाई': { lines: [16, 16] },
  'हरिगीतिका': { lines: [28, 28], yati: 16 },
  'बरवै': { lines: [19, 19], yati: 12 },
  'कुंडलिया': { lines: [24, 24], yati: 13 },
  'गीतिका': { lines: [26, 26], yati: 14 },
};

test('hindi-vyakaran-reference: every verse example scans to the matras its metre claims', () => {
  for (const [term, m] of Object.entries(METRES)) {
    const row = vyakaran(term, 'छंद');
    const ls = lines(row[3]);
    assert.equal(ls.length, m.lines.length, term);
    ls.forEach((l, i) => {
      assert.equal(matras(l), m.lines[i], `${term}: "${l}"`);
      if (m.yati) assert.ok(stops(l, matrasOf).includes(m.yati), `${term}: no pause after ${m.yati} matras in "${l}"`);
    });
  }
  assert.ok(vyakaran('दोहा', 'छंद')[2].includes('13-13') && vyakaran('दोहा', 'छंद')[2].includes('11-11'));
  assert.ok(vyakaran('सोरठा', 'छंद')[2].includes('11-11') && vyakaran('सोरठा', 'छंद')[2].includes('13-13'));
  assert.ok(vyakaran('चौपाई', 'छंद')[2].includes('16 मात्राएँ'));
});

test('hindi-vyakaran-reference: sortha is the doha reversed and doha halves are 13 + 11', () => {
  const half = (term) => lines(vyakaran(term, 'छंद')[3])[0].split(',').map(matras);
  assert.deepEqual(half('दोहा'), [13, 11]);
  assert.deepEqual(half('कुंडलिया'), [13, 11]);
  assert.deepEqual(half('गीतिका'), [14, 12]);
  assert.deepEqual(lines(vyakaran('सोरठा', 'छंद')[3])[0].split(',').map(matras), [11, 13]);
  assert.deepEqual(lines(vyakaran('बरवै', 'छंद')[3])[0].split(',').map(matras), [12, 7]);
});

test('hindi-vyakaran-reference: syllable-counted metres (savaiya, kavitt, anushtup)', () => {
  const count = (text) => words(text).reduce((n, w) => n + aksharasOf(w), 0);
  assert.equal(count(vyakaran('सवैया', 'छंद')[3].replace(/।$/u, '')), 23);
  const kavitt = vyakaran('कवित्त (मनहरण घनाक्षरी)', 'छंद')[3].replace(/।$/u, '');
  assert.equal(count(kavitt), 31);
  assert.deepEqual(kavitt.split(',').map(count), [16, 15]);
  const [p1, p2] = lines(vyakaran('अनुष्टुप् (श्लोक)', 'छंद')[3])[0].split(/ (?=मा फलेषु)/u);
  const pada = (p) => words(p).flatMap(syllables);
  assert.equal(pada(p1).length, 8);
  assert.equal(pada(p2).length, 8);
  for (const [p, seventh] of [[p1, true], [p2, false]]) {
    const s = pada(p);
    assert.ok(!s[4].heavy && s[5].heavy && s[6].heavy === seventh, p);
  }
});

test('hindi-vyakaran-reference: prefixes and suffixes carry the textbook examples', () => {
  const up = VYAKARAN.filter((r) => r[0] === nfc('उपसर्ग'));
  for (const u of ['प्र', 'परा', 'अप', 'सम्', 'अनु', 'अव', 'निस्/निर्', 'दुस्/दुर्', 'वि', 'आ', 'नि', 'अधि', 'अपि', 'अति', 'सु', 'उत्/उद्', 'अभि', 'प्रति', 'परि', 'उप']) assert.ok(up.some((r) => r[1] === nfc(u)), u);
  const pra = up.find((r) => r[1] === nfc('प्र'));
  assert.ok(pra[3].includes('प्रबल') && pra[4].includes('प्रणाम'));
  const upa = VYAKARAN.filter((r) => r[0] === nfc('प्रत्यय') && /प्रत्यय$/u.test(r[1]));
  assert.deepEqual(upa.slice(0, 3).map((r) => r[1]), ['प्रत्यय', 'कृत् प्रत्यय', 'तद्धित प्रत्यय'].map(nfc));
});

test('hindi-vyakaran-reference: tense and voice rows give the standard sub-types', () => {
  assert.ok(vyakaran('भूतकाल')[4] === 'छह भेद');
  assert.ok(vyakaran('वर्तमान काल')[4] === 'तीन भेद');
  assert.ok(vyakaran('भविष्यत् काल')[4] === 'तीन भेद');
  for (const k of ['सामान्य', 'आसन्न', 'पूर्ण', 'अपूर्ण', 'संदिग्ध', 'हेतुहेतुमद्']) assert.ok(vyakaran('भूतकाल')[3].includes(`${nfc(k)}:`), k);
  assert.deepEqual(VYAKARAN.filter((r) => r[0] === nfc('वाच्य')).map((r) => r[1]), ['कर्तृवाच्य', 'कर्मवाच्य', 'भाववाच्य'].map(nfc));
});

const GRAMMAR_TOPICS = ['Articles', 'Determiners', 'Prepositions: time', 'Prepositions: place', 'Prepositions: fixed', 'Modal verbs', 'Subject-verb agreement', 'Conditionals', 'Question tags', 'Punctuation', 'Capital letters', 'Gerund and infinitive', 'Pronouns', 'Adjectives and adverbs', 'Nouns', 'Relative pronouns', 'Conjunctions', 'Sentence structure'];

// A common-mistake cell holds one or two "wrong → right" pairs separated by "; " (a pair may itself contain "; ").
const pairs = (cell) => {
  const cut = cell.split(' → ').length === 3 ? cell.indexOf('; ', cell.indexOf(' → ')) : cell.length;
  return [cell.slice(0, cut), cell.slice(cut + 2)].filter(Boolean).map((p) => p.split(' → '));
};

test('english-grammar-rules-sheet: shape and topics', () => {
  const t = tool('english-grammar-rules-sheet');
  assert.equal(t.head, GRAMMAR_HEAD);
  assert.equal(t.rows, GRAMMAR);
  assert.deepEqual(GRAMMAR_HEAD, ['Topic', 'Rule', 'Example', 'Common mistake']);
  assert.ok(GRAMMAR.length >= 80 && GRAMMAR.length <= 200, `${GRAMMAR.length} rows`);
  assert.deepEqual([...new Set(GRAMMAR.map((r) => r[0]))], GRAMMAR_TOPICS);
  assert.ok(!GRAMMAR.some((r) => /tense|passive|reported|irregular/i.test(r[0])), 'those have their own tables');
});

// Whole-phrase match, so "She sings beautiful" is not found inside "She sings beautifully".
const contains = (text, phrase) => new RegExp(`(?:^|\\W)${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\W|$)`).test(text);

test('english-grammar-rules-sheet: every common mistake is a wrong → right pair that the example does not repeat', () => {
  for (const [topic, rule, example, mistake] of GRAMMAR) {
    const ps = pairs(mistake);
    assert.ok(ps.length >= 1 && ps.length <= 2, mistake);
    for (const [wrong, right, ...extra] of ps) {
      assert.ok(wrong && right && !extra.length, `${topic}: ${mistake}`);
      assert.notEqual(wrong, right, mistake);
      assert.ok(!contains(example, wrong), `${topic}: the example repeats the mistake "${wrong}"`);
    }
    assert.ok(rule.length > 15 && example.length > 3, rule);
  }
});

test('english-grammar-rules-sheet: question-tag examples follow the polarity rule', () => {
  const NEGATIVE = /\b(not|never|nobody|nothing|hardly|seldom|scarcely|rarely)\b|n't\b/i;
  let checked = 0;
  for (const row of GRAMMAR.filter((r) => r[0] === 'Question tags')) {
    for (const sentence of row[2].match(/[^?]+\?/g)) {
      const cut = sentence.lastIndexOf(', ');
      const [statement, tag] = [sentence.slice(0, cut), sentence.slice(cut + 2, -1)];
      if (/^(will you|shall we)$/.test(tag)) continue;
      assert.notEqual(NEGATIVE.test(statement), /n't\b/.test(tag), sentence);
      checked++;
    }
  }
  assert.ok(checked >= 10, `${checked} tags checked`);
  assert.ok(GRAMMAR.some((r) => r[0] === 'Question tags' && r[2] === "I am late, aren't I?"));
});

test('english-grammar-rules-sheet: conditionals run from zero to third with the textbook patterns', () => {
  const rows = GRAMMAR.filter((r) => r[0] === 'Conditionals');
  ['Zero', 'First', 'Second', 'Third'].forEach((n, i) => assert.ok(rows[i][1].startsWith(`${n} conditional: `), n));
  assert.ok(rows[0][1].includes('present simple, present simple'));
  assert.ok(rows[1][1].includes('will + base verb'));
  assert.ok(rows[2][1].includes('past simple, would + base verb'));
  assert.ok(rows[3][1].includes('past perfect, would have + past participle'));
  assert.match(rows[1][2], /^If it rains, we will stay at home\.$/);
  assert.match(rows[2][2], /If I had a car, I would drive\./);
  assert.match(rows[3][2], /^If she had studied, she would have passed\.$/);
});

test('english-grammar-rules-sheet: agreement, article and preposition rows carry the standard examples', () => {
  const find = (topic, start) => {
    const hit = GRAMMAR.filter((r) => r[0] === topic && r[1].startsWith(start));
    assert.equal(hit.length, 1, start);
    return hit[0];
  };
  assert.ok(find('Articles', 'Use a before a consonant sound')[2].includes('an hour') && find('Articles', 'Use a before a consonant sound')[2].includes('a university'));
  assert.ok(find('Subject-verb agreement', 'A number of')[2].includes('A number of students are') && find('Subject-verb agreement', 'A number of')[2].includes('The number of students is'));
  assert.ok(find('Subject-verb agreement', 'With either')[2].includes('Neither the teacher nor the students were'));
  assert.ok(find('Prepositions: time', 'Since gives')[2].includes('since 2015'));
  assert.ok(find('Conjunctions', 'No sooner')[3].endsWith('than it rained'));
  assert.ok(find('Gerund and infinitive', 'In look forward to')[2].includes('meeting'));
  assert.ok(find('Modal verbs', 'A modal verb')[3].includes('She must to go → She must go'));
});

const IRREGULAR_FORMS = {
  blow: ['blew'], bite: ['bit', 'bitten'], break: ['broke'], bring: ['brought'], build: ['built'], catch: ['caught'], come: ['came'], die: ['dying'], do: ['did', 'does'], eat: ['ate'], fall: ['fell'],
  get: ['got', 'gets'], find: ['found'], give: ['gave'], go: ['went'], grow: ['grew'], hang: ['hung'], have: ['has', 'had'], hold: ['held'], keep: ['kept'], know: ['knew'], leave: ['left'], make: ['made'],
  pay: ['paid'], run: ['ran'], sell: ['sold'], sleep: ['slept'], stand: ['stood'], stick: ['stuck'], take: ['took'], throw: ['threw'], wake: ['woke'], wear: ['wore', 'worn'], write: ['wrote'],
};
const verbForms = (v) => [v, `${v}s`, `${v}es`, `${v}ed`, `${v}d`, `${v}ing`, `${v.slice(0, -1)}ing`, `${v.slice(0, -1)}ied`, `${v}${v.at(-1)}ed`, ...(IRREGULAR_FORMS[v] || [])];
const OBJECT_PRONOUN = '(?:it|them|him|her|me|us|you)';

test('phrasal-verbs-table: shape, order, types and Hindi column', () => {
  const t = tool('phrasal-verbs-table');
  assert.equal(t.head, PHRASAL_HEAD);
  assert.equal(t.rows, PHRASAL);
  assert.deepEqual(PHRASAL_HEAD, ['Phrasal verb', 'Meaning', 'Example sentence', 'Type', 'Hindi meaning']);
  assert.deepEqual(PHRASAL_TYPES, ['Separable', 'Inseparable', 'Intransitive']);
  assert.ok(PHRASAL.length >= 130 && PHRASAL.length <= 200, `${PHRASAL.length} rows`);
  const verbs = PHRASAL.map((r) => r[0]);
  assert.deepEqual([...verbs].sort(), verbs, 'sorted A to Z');
  assert.equal(new Set(verbs).size, verbs.length);
  for (const r of PHRASAL) {
    assert.ok(PHRASAL_TYPES.includes(r[3]), `${r[0]}: ${r[3]}`);
    assert.ok(/[\u0900-\u097F]/u.test(r[4]) && !/[A-Za-z]/.test(r[4]), `${r[0]}: Hindi meaning "${r[4]}"`);
    assert.ok(/^[A-Z].*[.!?]$/.test(r[2]), `${r[0]}: example "${r[2]}"`);
  }
  for (const [v, type] of [['give up', 'Separable'], ['look after', 'Inseparable'], ['put off', 'Separable'], ['carry out', 'Separable'], ['turn down', 'Separable'], ['run into', 'Inseparable'], ['get along with', 'Inseparable'], ['call off', 'Separable'], ['bring up', 'Separable'], ['come across', 'Inseparable']]) {
    assert.equal(PHRASAL.find((r) => r[0] === v)?.[3], type, v);
  }
});

test('phrasal-verbs-table: three-word verbs are inseparable and each example uses its verb and particles correctly', () => {
  for (const [pv, , example, type] of PHRASAL) {
    const [verb, ...particles] = pv.replace(/ \(.*\)$/, '').split(' ');
    const text = example.toLowerCase();
    assert.ok(new RegExp(`\\b(?:${verbForms(verb).join('|')})\\b`).test(text), `${pv}: the example does not use the verb`);
    for (const p of particles) assert.ok(new RegExp(`\\b${p}\\b`).test(text), `${pv}: the example lacks "${p}"`);
    if (particles.length === 2) assert.equal(type, 'Inseparable', pv);
    const forms = verbForms(verb).join('|');
    const [first] = particles;
    if (type === 'Separable') assert.ok(!new RegExp(`\\b(?:${forms})\\s+${first}\\s+${OBJECT_PRONOUN}\\b`).test(text), `${pv}: a pronoun object must go in the middle`);
    if (type === 'Inseparable') assert.ok(!new RegExp(`\\b(?:${forms})\\s+${OBJECT_PRONOUN}\\s+${first}\\b`).test(text), `${pv}: the verb and particle cannot be split`);
  }
});

const letters = (s) => s.toLowerCase().replace(/['’]/g, '').replace(/[^a-z]+/g, ' ').trim();

test('idioms-and-phrases-table: shape, A-to-Z order, Hindi column and the idioms named in the spec', () => {
  const t = tool('idioms-and-phrases-table');
  assert.equal(t.head, IDIOMS_HEAD);
  assert.equal(t.rows, IDIOMS);
  assert.deepEqual(IDIOMS_HEAD, ['Idiom or phrase', 'Meaning', 'Example sentence', 'Hindi meaning or muhavara']);
  assert.ok(IDIOMS.length >= 180 && IDIOMS.length <= 240, `${IDIOMS.length} rows`);
  const keys = IDIOMS.map((r) => idiomKey(r[0]));
  assert.deepEqual([...keys].sort(), keys, 'sorted A to Z ignoring a, an, the');
  assert.equal(new Set(keys).size, keys.length);
  for (const [idiom, meaning, example, hindi] of IDIOMS) {
    assert.ok(/[\u0900-\u097F]/u.test(hindi) && !/[A-Za-z]/.test(hindi), `${idiom}: Hindi "${hindi}"`);
    assert.ok(/^[A-Z].*[.!?]$/.test(example), `${idiom}: example "${example}"`);
    assert.ok(/^[a-z]/.test(meaning) && !meaning.endsWith('.'), `${idiom}: meaning "${meaning}"`);
  }
  for (const idiom of ['a blessing in disguise', 'break the ice', 'cost an arm and a leg', 'once in a blue moon', 'a piece of cake', 'the ball is in your court', 'under the weather']) {
    assert.ok(IDIOMS.some((r) => r[0] === idiom), idiom);
  }
  assert.equal(IDIOMS.find((r) => r[0] === 'a piece of cake')[3], 'बाएँ हाथ का खेल');
  assert.equal(IDIOMS.find((r) => r[0] === 'kill two birds with one stone')[3], 'एक पंथ दो काज');
});

test('idioms-and-phrases-table: every example uses the idiom in its fixed form (only the verb tense may change)', () => {
  const PLACEHOLDER = new Set(['ones', 'someone', 'someones']);
  for (const [idiom, , example] of IDIOMS) {
    const text = letters(example);
    for (const token of letters(idiom).split(' ').filter((w) => w.length >= 4 && !PLACEHOLDER.has(w))) {
      const forms = [...verbForms(token), token.slice(0, 4)];
      assert.ok(new RegExp(`\\b(?:${forms.join('|')})`).test(text), `${idiom}: "${token}" is missing from "${example}"`);
    }
  }
});

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Whole-word match that treats an apostrophe as part of the word; inflect allows -s, -ed, -ing style endings and y → ies/ied.
const hasWord = (text, word, inflect = false) => {
  const stem = inflect && /^[a-z]{4,}$/.test(word) ? `(?:${escapeRe(word)}[a-z]{0,3}|${escapeRe(word.slice(0, -1))}ie[sd])` : escapeRe(word);
  return new RegExp(`(?:^|[^\\w'])${stem}(?![\\w'])`, 'i').test(text);
};
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

test('commonly-confused-words-table: shape, order, kinds and the pairs named in the spec', () => {
  const t = tool('commonly-confused-words-table');
  assert.equal(t.head, CONFUSED_HEAD);
  assert.equal(t.rows, CONFUSED);
  assert.deepEqual(CONFUSED_HEAD, ['Word 1', 'Meaning 1', 'Example 1', 'Word 2', 'Meaning 2', 'Example 2', 'Kind']);
  assert.deepEqual(CONFUSED_KINDS, ['Homophone', 'Paronym', 'Usage']);
  assert.ok(CONFUSED.length >= 140 && CONFUSED.length <= 180, `${CONFUSED.length} rows`);
  const pairKeys = CONFUSED.map((r) => `${r[0]}|${r[3]}`);
  assert.equal(new Set(pairKeys).size, pairKeys.length, 'duplicate pair');
  const sorted = [...CONFUSED].sort((a, b) => cmp(a[0], b[0]) || cmp(a[3], b[3]));
  assert.deepEqual(CONFUSED.map((r) => r[0]), sorted.map((r) => r[0]), 'sorted A to Z by word 1');
  const kinds = Object.fromEntries(CONFUSED_KINDS.map((k) => [k, CONFUSED.filter((r) => r[6] === k).length]));
  assert.equal(Object.values(kinds).reduce((a, b) => a + b, 0), CONFUSED.length, 'unknown kind');
  assert.ok(kinds.Homophone >= 50 && kinds.Paronym >= 50 && kinds.Usage >= 20, JSON.stringify(kinds));
  const kindOf = (a, b) => CONFUSED.find((r) => r[0] === a && r[3] === b)?.[6];
  assert.equal(kindOf('affect', 'effect'), 'Paronym');
  assert.equal(kindOf('accept', 'except'), 'Paronym');
  assert.equal(kindOf('stationary', 'stationery'), 'Homophone');
  assert.equal(kindOf('principal', 'principle'), 'Homophone');
  assert.equal(kindOf('fewer', 'less'), 'Usage');
});

test('commonly-confused-words-table: each example uses its own word and never the other one', () => {
  const problems = [];
  for (const [w1, m1, e1, w2, m2, e2] of CONFUSED) {
    for (const [word, other, example, meaning] of [[w1, w2, e1, m1], [w2, w1, e2, m2]]) {
      if (!hasWord(example, word, true)) problems.push(`${word}: the example "${example}" does not use it`);
      if (hasWord(example, other)) problems.push(`${word}: the example "${example}" also uses "${other}"`);
      if (!/^[A-Z].*[.!?]$/.test(example)) problems.push(`${word}: example "${example}"`);
      if (!meaning || meaning.endsWith('.')) problems.push(`${word}: meaning "${meaning}"`);
    }
    if (w1.toLowerCase() === w2.toLowerCase()) problems.push(`${w1}: pair of one word`);
  }
  assert.deepEqual(problems, []);
});
