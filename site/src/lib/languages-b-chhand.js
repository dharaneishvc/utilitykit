// Hindi and Sanskrit prosody: split verse into aksharas, mark each laghu or guru, count matras and syllables, and recognise common chhand shapes. Pure functions, no DOM.

import { fail, sum } from '../core/kit.js';

export const MAX_LINES = 40;
const MAX_PARTS = 200;
const LAGHU = '\u0964'; // । (1 matra)
const GURU = '\u093D'; // ऽ (2 matras)

const HALANT = '\u094D';
const NASAL = '\u0902\u0903'; // anusvara and visarga make a syllable guru; chandrabindu (U+0901) changes nothing
const SIGNS = { short: '\u093F\u0941\u0943\u0962\u0946\u094A', long: '\u093E\u0940\u0942\u0944\u0963\u0945\u0947\u0948\u0949\u094B\u094C' };
const VOWELS = { short: '\u0904\u0905\u0907\u0909\u090B\u090C\u090E\u0912', long: '\u0906\u0908\u090A\u090D\u090F\u0910\u0911\u0913\u0914\u0960\u0961\u0950' };
const HA = '\u0939';
const RA = '\u0930';
const WORD = /[\u0900-\u0963\u0971-\u097F]+/g; // letters and signs; danda, double danda and digits end a word
const PART_SPLIT = /[,;|/\u0964\u0965]/;
const isConsonant = (c) => (c >= '\u0915' && c <= '\u0939') || (c >= '\u0958' && c <= '\u095F');

/** One word → aksharas { cons: consonants of the cluster, long, nasal (anusvara or visarga), closed (a dead consonant follows) }. */
export function aksharas(word) {
  const out = [];
  let open = null; // akshara that can still take a vowel sign or a halant
  let joined = false; // the last character was a halant
  const add = (cons, long) => {
    out.push({ cons, long, nasal: false, closed: false });
    return out[out.length - 1];
  };
  for (const c of word) {
    if (isConsonant(c)) {
      if (open && joined) open.cons.push(c);
      else open = add([c], false);
      joined = false;
    } else if (c === HALANT) {
      joined = open !== null;
    } else if (SIGNS.short.includes(c) || SIGNS.long.includes(c)) {
      if (open) open.long = SIGNS.long.includes(c);
      open = null;
      joined = false;
    } else if (VOWELS.short.includes(c) || VOWELS.long.includes(c)) {
      add([], VOWELS.long.includes(c));
      open = null;
      joined = false;
    } else if (NASAL.includes(c) && out.length) {
      out[out.length - 1].nasal = true;
    }
  }
  if (joined && open) { // a word-final halant: the dead consonant closes the syllable before it
    if (open.cons.length > 1) {
      open.cons.pop();
      open.closed = true;
    } else {
      out.pop();
      if (out.length) out[out.length - 1].closed = true;
    }
  }
  return out;
}

// A conjunct makes the syllable before it guru, except ह as its last member (म्ह, न्ह, ल्ह) when hConjunct is on.
const heavy = (cons, hConjunct) => cons.length > 1 && !(hConjunct && cons[cons.length - 1] === HA && cons[cons.length - 2] !== RA);

/** One part (half-line) → { marks: laghu–guru marks, one group per word; matras; syllables }. */
export function scanPart(text, { finalGuru = false, hConjunct = true, crossWord = false } = {}) {
  const words = (text.normalize('NFC').replace(/[\u200C\u200D]/g, '').match(WORD) || []).map(aksharas).filter((w) => w.length);
  words.forEach((word, w) => word.forEach((a, i) => {
    const next = word[i + 1] || (crossWord && words[w + 1] ? words[w + 1][0] : null);
    a.guru = a.long || a.nasal || a.closed || Boolean(next && heavy(next.cons, hConjunct));
  }));
  const flat = words.flat();
  if (finalGuru && flat.length) flat[flat.length - 1].guru = true;
  return {
    marks: words.map((word) => word.map((a) => (a.guru ? GURU : LAGHU)).join('')).join(' '),
    matras: sum(flat.map((a) => (a.guru ? 2 : 1))),
    syllables: flat.length,
  };
}

/** Verse text → lines of parts [{ text, marks, matras, syllables }]; a part ends at a comma, semicolon, danda, / or |. */
export function scanVerse(text, options) {
  const lines = String(text).split(/\r?\n/)
    .map((line) => line.split(PART_SPLIT).map((part) => ({ text: part.trim().normalize('NFC'), ...scanPart(part, options) })).filter((p) => p.syllables))
    .filter((parts) => parts.length);
  if (!lines.length) fail('Enter some verse in Devanagari (Hindi or Sanskrit), one line per line. Roman letters are not counted.');
  if (lines.length > MAX_LINES) fail(`Enter at most ${MAX_LINES} lines of verse (you have ${lines.length}).`);
  const parts = lines.flat().length;
  if (parts > MAX_PARTS) fail(`Too many parts (${parts}); the limit is ${MAX_PARTS}. Use fewer commas and dandas or fewer lines.`);
  return lines;
}

const SHAPES = [
  { name: 'Doha', pattern: [13, 11], hint: 'A doha has four charan: two lines of 13 + 11 matras. The 11-matra part of each line ends in guru + laghu (ऽ।).' },
  { name: 'Sortha or rola', pattern: [11, 13], hint: 'A sortha is a doha reversed (two lines of 11 + 13, rhyme at the end of the 11-matra parts). A rola has four lines of 24 matras (11 + 13).' },
  { name: 'Chaupai', pattern: [16], hint: 'A chaupai has four charan of 16 matras; a charan should not end in jagan (।ऽ।) or tagan (ऽऽ।).' },
  { name: 'Barvai', pattern: [12, 7], hint: 'A barvai has four charan of 12, 7, 12 and 7 matras; the 7-matra charan ends in guru + laghu (ऽ।).' },
  { name: 'Harigitika', pattern: [16, 12], hint: 'A harigitika has 28 matras per line (16 + 12) and each line ends in laghu + guru (।ऽ).' },
];

const fits = (counts, pattern) => counts.length % pattern.length === 0 && counts.every((n, i) => n === pattern[i % pattern.length]);

function place(pattern, lines) {
  if (pattern.length === 1) return ' matras in every part';
  if (!lines.every((parts) => parts.length === pattern.length)) return ' matras in turn';
  return lines.length === 1 ? ' on the line' : lines.length === 2 ? ' on both lines' : ' on every line';
}

/** Name the chhand when the matras of the parts follow one of the usual patterns. */
export function recogniseMatrik(lines) {
  const counts = lines.flat().map((p) => p.matras);
  const shape = SHAPES.find((s) => fits(counts, s.pattern));
  if (!shape) {
    return {
      value: 'No standard chhand matched',
      hint: 'Doha 13 + 11, sortha or rola 11 + 13, chaupai 16, barvai 12 + 7, harigitika 16 + 12. Mark each pause (yati) with a comma or danda so the parts are counted separately.',
    };
  }
  return { value: `${shape.name}: ${shape.pattern.join(' + ')}${place(shape.pattern, lines)}`, hint: shape.hint };
}

/** Anushtup (shloka) is the one varnik chhand checked: every part holds whole padas of 8 syllables, 32 per shloka. */
export function recogniseVarnik(lines) {
  const counts = lines.flat().map((p) => p.syllables);
  const total = sum(counts);
  if (counts.every((n) => n % 8 === 0) && total % 32 === 0) {
    const shlokas = total / 32;
    return {
      value: shlokas > 1 ? `Anushtup: ${shlokas} shlokas of 4 × 8 syllables` : 'Anushtup: 4 × 8 syllables',
      hint: 'In the usual (pathya) anushtup the 5th syllable of every pada is laghu and the 6th guru; the 7th is guru in padas 1 and 3 and laghu in padas 2 and 4.',
    };
  }
  return { value: 'Not an anushtup', hint: 'An anushtup shloka has four padas of 8 syllables (32 in all). Mark each pada or half-shloka with a danda, comma or /.' };
}

/** Totals and per-line summaries shown as result rows. */
export function summarise(lines) {
  const parts = lines.flat();
  const line = (key) => lines.map((l) => sum(l.map((p) => p[key]))).join(', ');
  const part = (key) => lines.map((l) => l.map((p) => p[key]).join(' + ')).join(', ');
  return {
    matrasPerLine: line('matras'),
    matrasPerPart: part('matras'),
    syllablesPerLine: line('syllables'),
    syllablesPerPart: part('syllables'),
    totalMatras: sum(parts.map((p) => p.matras)),
    totalSyllables: sum(parts.map((p) => p.syllables)),
    endings: lines.map((l) => l[l.length - 1].marks.replace(/ /g, '').slice(-2)).join(', '),
  };
}
