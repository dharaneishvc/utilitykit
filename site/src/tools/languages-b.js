// Languages and grammar, part B: figures of speech, one-word substitutions, Hindi varnamala and the chhand and matra counter. Data and logic live in lib/languages-b-*.js.

import { TA, C, S } from '../lib/inputs.js';
import { scanVerse, summarise, recogniseMatrik, recogniseVarnik } from '../lib/languages-b-chhand.js';
import { VARNAMALA_HEAD, varnamalaRows } from '../lib/languages-b-varnamala.js';
import { ONE_WORD_HEAD, ONE_WORD } from '../lib/languages-b-oneword.js';
import { FIGURES_HEAD, FIGURES } from '../lib/languages-b-figures.js';

const ENGLISH_VOCABULARY = 'English vocabulary';
const HINDI = 'Hindi and Sanskrit';

const VERSE = 'बड़ा हुआ तो क्या हुआ, जैसे पेड़ खजूर।\nपंथी को छाया नहीं, फल लागे अति दूर॥';

export default [
  {
    id: 'chhand-matra-counter', name: 'Chhand and matra counter (laghu–guru)', type: 'calc', group: HINDI,
    desc: 'Count matras and mark laghu (।) and guru (ऽ) per line of Hindi or Sanskrit verse; check doha, sortha, chaupai, rola and anushtup.',
    keywords: ['chhand', 'matra ginti', 'laghu guru', 'doha chaupai', 'matra counter', 'hindi chhand', 'matrik chhand', 'varnik chhand', 'anushtup', 'sanskrit meter', 'prosody', 'chhand pehchan'],
    inputs: [
      TA('text', 'Verse (Devanagari, one line per line)', VERSE, { maxLength: 5000, help: 'Put a comma, danda, / or | at each pause (yati) to split a line into parts. Up to 40 lines.' }),
      S('mode', 'Count', [['matrik', 'Matrik chhand: count matras'], ['varnik', 'Varnik chhand: count syllables and read the laghu–guru pattern']]),
      C('finalGuru', 'Count the last syllable of each part as guru', false),
      C('hConjunct', 'A conjunct ending in ह (म्ह, न्ह, ल्ह) keeps the previous syllable short', true, { help: 'तुम्हारा = ।ऽऽ = 5 matras. Switch off to count it as ऽऽऽ = 6.' }),
      C('crossWord', 'A conjunct at the start of the next word makes the previous syllable guru', false),
    ],
    compute({ text, mode, ...options }) {
      const lines = scanVerse(text, options);
      const s = summarise(lines);
      const matras = [
        { label: 'Matras per line', value: s.matrasPerLine },
        { label: 'Matras per part', value: s.matrasPerPart },
        { label: 'Total matras', value: s.totalMatras, fmt: 'int' },
      ];
      const syllables = [
        { label: 'Syllables per line', value: s.syllablesPerLine },
        { label: 'Syllables per part', value: s.syllablesPerPart },
        { label: 'Total syllables', value: s.totalSyllables, fmt: 'int' },
      ];
      const rows = mode === 'varnik'
        ? [{ label: 'Varnik chhand', ...recogniseVarnik(lines) }, ...syllables, matras[0]]
        : [
          { label: 'Chhand recognised', ...recogniseMatrik(lines) },
          ...matras,
          { label: 'Line endings (last two marks)', value: s.endings, hint: 'A doha line ends in guru + laghu (ऽ।); a harigitika line in laghu + guru (।ऽ).' },
          syllables[0],
        ];
      return {
        rows,
        table: {
          head: ['Line', 'Part', 'Laghu–guru marks', 'Matras', 'Syllables'],
          rows: lines.flatMap((parts, i) => parts.map((p) => [i + 1, p.text, p.marks, p.matras, p.syllables])),
          fmt: ['int', 'raw', 'raw', 'int', 'int'],
          caption: 'Laghu (।) = 1 matra, guru (ऽ) = 2 matras; the marks of one word are written together',
        },
      };
    },
    formula: 'Laghu (।) = 1 matra: a short vowel (अ इ उ ऋ, ि ु ृ) or a bare consonant.\n'
      + 'Guru (ऽ) = 2 matras: a long vowel (आ ई ऊ ए ऐ ओ औ, ा ी ू े ै ो ौ); a syllable with anusvara (ं) or visarga (ः); a short syllable before a conjunct in the same word (सत्य = ऽ।) or before a final halant (जगत् = ।ऽ).\n'
      + 'Chandrabindu (ँ) changes nothing. A word-final consonant counts as 1 (script-based counting, no schwa deletion).\n'
      + 'Matrik chhand: add the matras of each part (doha 13 + 11, sortha and rola 11 + 13, chaupai 16, barvai 12 + 7, harigitika 16 + 12).\n'
      + 'Varnik chhand: count the syllables and read the laghu–guru pattern (anushtup: 4 padas of 8 syllables).',
    note: 'Indicative only. Textbooks differ on conjunct exceptions, final syllables and schwa deletion, and poets take licence, so check the result against your own textbook. Sources: Kamta Prasad Guru, Hindi Vyakaran; Pingala, Chandahshastra; Vrittaratnakara.',
  },
  {
    id: 'hindi-varnamala-barakhadi-table', name: 'Hindi varnamala and barakhadi chart', type: 'table', group: HINDI,
    desc: 'Hindi varnamala: vowels (swar), consonants (vyanjan), matras, barakhadi (ka to gya) and conjunct letters with Roman sounds.',
    keywords: ['hindi varnamala', 'hindi alphabet chart', 'barakhadi chart', 'swar and vyanjan', 'hindi matras list', 'ka kha ga gha chart', 'hindi consonants and vowels', 'hindi alphabet with words', 'sanyukt akshar', 'kakahara', 'barahkhadi', 'devanagari letters'],
    head: VARNAMALA_HEAD,
    rows: varnamalaRows,
    formula: 'Order: swar (vowels), vyanjan (consonants) by varg, matras (vowel signs, shown on क), the barakhadi of every consonant (the letter with all 12 forms: itself, 10 vowel signs, anusvar and visarga) and common conjuncts (sanyukt akshar).\n'
      + 'Roman sounds: capital T, D, N and R mark the tongue-curled (retroflex) sounds ट ठ ड ढ ण ड़ ढ़, so Ta is ट but ta is त; Sh is ष but sh is श. IAST letters are given in brackets.\n'
      + 'A conjunct is half of the first letter joined to the next (क् + ष = क्ष). र् at the start of a conjunct is written as a hook above the next letter (reph, as in कर्म).\n'
      + 'Type a letter, a Roman sound (kaa, kee) or a word in the filter box.',
    note: 'Roman spellings are approximate: Hindi sounds do not map one to one onto English letters, and a final a is usually silent in speech. The order follows the common school varnamala (NCERT Hindi primers, Class 1-3); some books count 11 swar or add ऑ.',
  },
  {
    id: 'one-word-substitutions', name: 'One-word substitutions', type: 'table', group: ENGLISH_VOCABULARY,
    desc: 'One-word substitutes for common phrases (people, places, studies, fears, adjectives) for SSC, bank, CLAT and school English.',
    keywords: ['one word substitution', 'one word for phrase', 'anek shabdon ke liye ek shabd', 'ek shabd', 'english vocabulary', 'ssc english', 'bank exam english', 'clat english', 'ctet english', 'one word substitution list', 'phobia names', 'ology words'],
    head: ONE_WORD_HEAD,
    rows: ONE_WORD,
    formula: 'Phrase = the wordy phrase; One word = its single-word substitute; Notes = the part of speech and the kind of word (person, place, study, fear, ...), with common variants such as US spellings.\n'
      + 'Type a word, part of a phrase or a kind of word (person, place, study, adjective) in the filter box.',
    note: 'Phrases are written in original wording from Oxford and Collins dictionary senses. A few phrases have more than one accepted answer; the common variants are in Notes. UK spellings are used, with the US form shown.',
  },
  {
    id: 'figures-of-speech-literary-terms-table', name: 'Figures of speech and literary terms', type: 'table', group: ENGLISH_VOCABULARY,
    desc: 'Figures of speech, poetic devices, forms, genres and critical terms for school and BA/MA English literature, with examples.',
    keywords: ['figures of speech', 'literary terms', 'simile metaphor', 'poetic devices', 'literary devices', 'types of irony', 'sonnet', 'rhyme scheme', 'english literature glossary', 'ugc net english', 'glossary of literary terms', 'alankar'],
    head: FIGURES_HEAD,
    rows: FIGURES,
    formula: 'Term; Category (figure of speech, sound device, metre, poetic form, genre, dramatic term, narrative technique, movement, critical term); Definition; Example.\n'
      + 'Type a term, a category or a word from a definition in the filter box.',
    note: 'Definitions follow the standard glossaries (Abrams and Harpham, A Glossary of Literary Terms; Cuddon, Dictionary of Literary Terms). Examples are original unless a work is named. Critics draw some boundaries differently, for example between narrative techniques and figures of speech, so check your syllabus.',
  },
];
