// Text tools: clean, count, sort and transform text, and word play.

import { fail, round } from '../core/kit.js';
import { nestedRepeat } from '../lib/numbers-regex.js';

const txt = (id, label, value, extra = {}) => ({ id, label, type: 'textarea', value, required: true, ...extra });
const line = (id, label, value, extra = {}) => ({ id, label, type: 'text', value, required: true, ...extra });
const check = (id, label, value = false) => ({ id, label, type: 'checkbox', value });
const lines = (s) => s.split(/\r?\n/);
const segments = (s, granularity) => (typeof Intl.Segmenter === 'function' ? [...new Intl.Segmenter(undefined, { granularity }).segment(s)] : null);
const graphemes = (s) => segments(s, 'grapheme')?.map((g) => g.segment) ?? [...s];
const wordList = (s) => segments(s, 'word')?.filter((w) => w.isWordLike).map((w) => w.segment) ?? (s.match(/[\p{L}\p{N}\p{M}]+(?:['’.,][\p{L}\p{N}\p{M}]+)*/gu) ?? []);
const sentenceCount = (s) => (segments(s, 'sentence')?.map((x) => x.segment) ?? s.match(/[\s\S]+?(?:[.!?।॥](?=\s|$)|$)/g) ?? []).filter((x) => /[\p{L}\p{N}]/u.test(x)).length;
const LOOKBEHIND = (() => { try { return Boolean(new RegExp('(?<!a)b')); } catch { return false; } })();
const yesNo = (b) => (b ? 'Yes' : 'No');
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
function textTool({ fn, extra = [], value, label = 'Text', maxLength, ...rest }) {
  return {
    type: 'calc', ...rest,
    inputs: [txt('text', label, value, { maxLength }), ...extra],
    compute(v) {
      const out = fn(v.text, v);
      return typeof out === 'string' ? [{ label: 'Result', value: out }] : out;
    },
  };
}
function pigWord(w) {
  const lower = w.toLowerCase();
  const cl = /^[aeiou]/.test(lower) ? '' : /^(?:[^aeiouy]*qu|[^aeiouy]+|y)/.exec(lower)[0];
  const out = !cl ? `${lower}way` : `${lower.slice(cl.length)}${cl}ay`;
  if (w === w.toUpperCase() && w.length > 1) return out.toUpperCase();
  return w[0] === w[0].toUpperCase() ? cap(out) : out;
}
const FLIP = Object.fromEntries([...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,?!()[]{}<>_&\'";'].map((c, i) =>
  [c, [...'ɐqɔpǝɟƃɥᴉɾʞlɯuodbɹsʇnʌʍxʎz∀ꓭƆꓷƎℲ⅁HIſꓘ˥WNOԀῸꓤS⊥∩ΛMX⅄Z0ƖᄅƐㄣϛ9ㄥ86˙\'¿¡)(][}{><‾⅋,„؛'][i]]));
const FANCY = [
  ['Bold', 0x1d400, 0x1d7ce], ['Italic', 0x1d434, 0, { h: 0x210e }], ['Bold italic', 0x1d468], ['Script', 0x1d49c, 0, { B: 0x212c, E: 0x2130, F: 0x2131, H: 0x210b, I: 0x2110, L: 0x2112, M: 0x2133, R: 0x211b, e: 0x212f, g: 0x210a, o: 0x2134 }],
  ['Bold script', 0x1d4d0], ['Fraktur', 0x1d504, 0, { C: 0x212d, H: 0x210c, I: 0x2111, R: 0x211c, Z: 0x2128 }], ['Bold fraktur', 0x1d56c],
  ['Double-struck', 0x1d538, 0x1d7d8, { C: 0x2102, H: 0x210d, N: 0x2115, P: 0x2119, Q: 0x211a, R: 0x211d, Z: 0x2124 }],
  ['Sans-serif', 0x1d5a0, 0x1d7e2], ['Sans-serif bold', 0x1d5d4, 0x1d7ec], ['Sans-serif italic', 0x1d608], ['Sans-serif bold italic', 0x1d63c], ['Monospace', 0x1d670, 0x1d7f6],
];
function fancy(s, [, base, digits, holes = {}]) {
  return s.replace(/[A-Za-z0-9]/g, (c) => {
    if (holes[c]) return String.fromCodePoint(holes[c]);
    const code = c.charCodeAt(0);
    if (code <= 57) return digits ? String.fromCodePoint(digits + code - 48) : c;
    return String.fromCodePoint(base + (code >= 97 ? 26 + code - 97 : code - 65));
  });
}
const SMALL_CAPS = 'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ';
const EXTRA_STYLES = [
  ['Circled', (s) => s.replace(/[A-Za-z1-9]/g, (c) => String.fromCodePoint(c <= '9' ? 0x2460 + +c - 1 : c <= 'Z' ? 0x24b6 + c.charCodeAt(0) - 65 : 0x24d0 + c.charCodeAt(0) - 97)).replace(/0/g, '⓪')],
  ['Fullwidth', (s) => s.replace(/[!-~]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0)).replace(/ /g, '\u3000')],
  ['Small caps', (s) => s.replace(/[a-z]/gi, (c) => SMALL_CAPS[c.toLowerCase().charCodeAt(0) - 97])],
  ['Strikethrough', (s) => graphemes(s).map((g) => (g.trim() ? `${g}\u0336` : g)).join('')],
  ['Underline', (s) => graphemes(s).map((g) => `${g}\u0332`).join('')],
];
const letterKey = (s) => [...s.toLowerCase().normalize('NFC')].filter((c) => /[\p{L}\p{N}]/u.test(c));

export default [
  textTool({
    id: 'case-converter', name: 'Case converter', group: 'Text processing',
    desc: 'Change text to UPPER, lower, Title, Sentence, camelCase, snake_case, kebab-case and more.',
    keywords: ['uppercase', 'lowercase', 'title case', 'sentence case', 'camel case', 'snake case', 'kebab case', 'capitalize', 'change case'],
    value: 'the quick brown fox jumps over the lazy dog. it was fast!',
    fn(t) {
      const words = t.match(/[\p{L}\p{N}]+/gu) || [];
      const lw = words.map((w) => w.toLowerCase());
      const join = (sep, f = (w) => w) => lw.map(f).join(sep);
      let i = 0;
      return [
        { label: 'UPPER CASE', value: t.toUpperCase() },
        { label: 'lower case', value: t.toLowerCase() },
        { label: 'Title Case', value: t.toLowerCase().replace(/(^|[^\p{L}\p{N}'’])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()) },
        { label: 'Sentence case', value: t.toLowerCase().replace(/(^\s*|[.!?]\s+)(\p{L})/gu, (_, a, b) => a + b.toUpperCase()) },
        { label: 'camelCase', value: lw.map((w, k) => (k ? cap(w) : w)).join('') },
        { label: 'PascalCase', value: join('', cap) },
        { label: 'snake_case', value: join('_') },
        { label: 'kebab-case', value: join('-') },
        { label: 'CONSTANT_CASE', value: join('_').toUpperCase() },
        { label: 'aLtErNaTiNg', value: t.replace(/\p{L}/gu, (c) => (i++ % 2 ? c.toUpperCase() : c.toLowerCase())) },
        { label: 'iNVERSE', value: [...t].map((c) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase())).join('') },
      ];
    },
  }),

  textTool({
    id: 'text-reverse', name: 'Text reverser', group: 'Text processing',
    desc: 'Reverse text by characters, words or lines, keeping emoji and Indian-script letters intact.',
    keywords: ['reverse text', 'backwards', 'mirror text', 'reverse words', 'reverse string', 'ulta'],
    value: 'Hello world\nनमस्ते दुनिया',
    fn: (t) => [
      { label: 'Characters reversed', value: graphemes(t).reverse().join('') },
      { label: 'Word order reversed', value: lines(t).map((l) => l.split(/(\s+)/).reverse().join('')).join('\n') },
      { label: 'Each word reversed', value: t.replace(/\S+/g, (w) => graphemes(w).reverse().join('')) },
      { label: 'Line order reversed', value: lines(t).reverse().join('\n') },
    ],
    note: 'Reverses whole graphemes (letter + vowel signs, emoji), so Indian scripts and emoji stay readable.',
  }),

  textTool({
    id: 'remove-extra-spaces', name: 'Remove extra spaces and line breaks', group: 'Text processing',
    desc: 'Clean text: collapse repeated spaces, trim lines, delete blank lines or join everything into one line.',
    keywords: ['remove spaces', 'trim', 'whitespace', 'remove line breaks', 'clean text', 'join lines', 'double spaces', 'pdf copy paste'],
    value: '  This   text  was\n\n\ncopied   from a PDF   \n  with   extra   spaces. ',
    extra: [check('collapse', 'Collapse repeated spaces', true), check('trim', 'Trim each line', true), check('blank', 'Remove blank lines', true), check('join', 'Join all lines into one')],
    fn(t, { collapse, trim, blank, join }) {
      let ls = lines(t);
      if (collapse) ls = ls.map((l) => l.replace(/[ \t\u00a0]+/g, ' '));
      if (trim) ls = ls.map((l) => l.trim());
      if (blank) ls = ls.filter((l) => l.trim());
      let out = join ? ls.map((l) => l.trim()).filter(Boolean).join(' ') : ls.join('\n');
      if (join && collapse) out = out.replace(/ {2,}/g, ' ');
      return [
        { label: 'Cleaned text', value: out },
        { label: 'Characters removed', value: t.length - out.length, fmt: 'int' },
      ];
    },
  }),

  textTool({
    id: 'word-counter', name: 'Word and character counter', group: 'Text processing',
    desc: 'Count words, characters, sentences, paragraphs and lines, with the most frequent words.',
    keywords: ['word count', 'character count', 'letter count', 'sentence count', 'paragraph count', 'char counter', 'essay length', 'shabd ginti'],
    value: 'UtilityKit counts words in any language. यह हिंदी भी गिनता है! Short sentences are easy to read.',
    fn(t) {
      const words = wordList(t);
      const freq = new Map();
      for (const w of words) { const k = w.toLowerCase(); freq.set(k, (freq.get(k) || 0) + 1); }
      const top = [...freq].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10);
      const sentences = sentenceCount(t);
      const chars = graphemes(t).length;
      return {
        rows: [
          { label: 'Words', value: words.length, fmt: 'int' },
          { label: 'Characters', value: chars, fmt: 'int' },
          { label: 'Characters (no spaces)', value: graphemes(t.replace(/\s/g, '')).length, fmt: 'int' },
          { label: 'Sentences', value: sentences, fmt: 'int' },
          { label: 'Paragraphs', value: t.split(/\n\s*\n/).filter((p) => p.trim()).length, fmt: 'int' },
          { label: 'Lines', value: lines(t).length, fmt: 'int' },
          { label: 'Unique words', value: freq.size, fmt: 'int' },
          { label: 'Average word length', value: words.length ? round(words.reduce((a, w) => a + graphemes(w).length, 0) / words.length, 1) : 0, unit: 'characters' },
        ],
        table: top.length ? { head: ['Word', 'Count'], rows: top, caption: 'Most frequent words' } : undefined,
      };
    },
    formula: 'Words and sentences use Unicode text segmentation (Intl.Segmenter), so Hindi, Tamil and other scripts are counted correctly.',
  }),

  {
    id: 'reading-time', name: 'Reading and speaking time', type: 'calc', group: 'Text processing',
    desc: 'Estimate how long a text takes to read silently or speak aloud, from its word count.',
    keywords: ['reading time', 'speech time', 'speaking time', 'words per minute', 'wpm', 'presentation length', 'speech length'],
    inputs: [
      txt('text', 'Text', 'Paste your article, speech or script here to estimate how long it takes to read and to speak aloud.'),
      { id: 'read', label: 'Reading speed', type: 'number', unit: 'wpm', value: 238, min: 50, max: 1500 },
      { id: 'speak', label: 'Speaking speed', type: 'number', unit: 'wpm', value: 130, min: 50, max: 400 },
    ],
    compute({ text, read, speak }) {
      const words = wordList(text).length;
      if (!words) fail('Text has no words');
      const mmss = (min) => { const s = Math.round(min * 60); return `${Math.floor(s / 60)} min ${s % 60} s`; };
      return [
        { label: 'Reading time', value: mmss(words / read) },
        { label: 'Speaking time', value: mmss(words / speak) },
        { label: 'Words', value: words, fmt: 'int' },
      ];
    },
    formula: 'Time = words ÷ words-per-minute.',
    note: '238 wpm is the average adult silent-reading speed for English non-fiction (Brysbaert, 2019); 120–150 wpm is a typical speech pace.',
  },

  textTool({
    id: 'sort-lines', name: 'Sort lines', group: 'Text processing',
    desc: 'Sort lines alphabetically, in natural number order, by length, or reverse them.',
    keywords: ['sort lines', 'alphabetical order', 'sort list', 'a to z', 'natural sort', 'order lines'],
    value: 'banana\nApple\nitem 10\nitem 2\ncherry',
    extra: [
      { id: 'order', label: 'Order', type: 'select', value: 'az', options: [['az', 'A → Z (natural)'], ['za', 'Z → A (natural)'], ['len', 'Shortest first'], ['lenr', 'Longest first'], ['rev', 'Reverse current order']] },
      check('ci', 'Ignore case', true), check('blank', 'Remove blank lines', true),
    ],
    fn(t, { order, ci, blank }) {
      let ls = lines(t);
      if (blank) ls = ls.filter((l) => l.trim());
      const col = new Intl.Collator(undefined, { numeric: true, sensitivity: ci ? 'base' : 'variant', caseFirst: 'upper' });
      if (order === 'az' || order === 'za') ls.sort(col.compare);
      if (order === 'za' || order === 'rev') ls.reverse();
      if (order === 'len') ls.sort((a, b) => a.length - b.length || col.compare(a, b));
      if (order === 'lenr') ls.sort((a, b) => b.length - a.length || col.compare(a, b));
      return [{ label: 'Sorted', value: ls.join('\n') }, { label: 'Lines', value: ls.length, fmt: 'int' }];
    },
  }),

  textTool({
    id: 'remove-duplicate-lines', name: 'Remove duplicate lines', group: 'Text processing',
    desc: 'Delete repeated lines from a list, keeping the first occurrence and the original order.',
    keywords: ['remove duplicates', 'dedupe', 'unique lines', 'duplicate remover', 'distinct', 'list cleaner'],
    value: 'apple\nBanana\napple\nbanana\ncherry',
    extra: [check('ci', 'Ignore case'), check('trim', 'Ignore leading/trailing spaces', true), check('blank', 'Remove blank lines', true)],
    fn(t, { ci, trim, blank }) {
      const seen = new Map();
      const out = [];
      for (const l of lines(t)) {
        if (blank && !l.trim()) continue;
        let k = trim ? l.trim() : l;
        if (ci) k = k.toLowerCase();
        seen.set(k, (seen.get(k) || 0) + 1);
        if (seen.get(k) === 1) out.push(l);
      }
      const dups = [...seen].filter(([, c]) => c > 1);
      return {
        rows: [{ label: 'Unique lines', value: out.join('\n') }, { label: 'Duplicates removed', value: [...seen.values()].reduce((a, c) => a + c - 1, 0), fmt: 'int' }],
        table: dups.length ? { head: ['Repeated line', 'Times'], rows: dups.slice(0, 200) } : undefined,
      };
    },
  }),

  {
    id: 'find-and-replace', name: 'Find and replace', type: 'calc', group: 'Text processing',
    desc: 'Find and replace words or patterns in text, with case, whole-word and regular-expression options.',
    keywords: ['find replace', 'search replace', 'substitute', 'regex replace', 'replace all', 'text replace'],
    inputs: [
      txt('text', 'Text', 'The colour of the sky. Colour matters.'),
      line('find', 'Find', 'colour'),
      { id: 'rep', label: 'Replace with', type: 'text', value: 'color' },
      check('cs', 'Match case'), check('word', 'Whole words only'), check('re', 'Regular expression ($1 for groups)'),
    ],
    compute({ text, find, rep, cs, word, re }) {
      if (re && nestedRepeat(find)) fail('This pattern repeats a group that already repeats, such as (a+)+, which can freeze the browser. Simplify it, for example a+ instead of (a+)+.');
      let src = re ? find : find.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (word) src = LOOKBEHIND ? `(?<![\\p{L}\\p{N}_])(?:${src})(?![\\p{L}\\p{N}_])` : `\\b(?:${src})\\b`;
      let rx;
      try { rx = new RegExp(src, `gu${cs ? '' : 'i'}`); } catch (e) { fail(`Invalid pattern: ${e.message}`); }
      const count = [...text.matchAll(rx)].length;
      const out = text.replace(rx, re ? rep : () => rep);
      return [{ label: 'Result', value: out }, { label: 'Replacements', value: count, fmt: 'int' }];
    },
  },

  {
    id: 'line-prefix-suffix', name: 'Add prefix/suffix to lines', type: 'calc', group: 'Text processing',
    desc: 'Add text before and after every line, e.g. quotes, commas, bullets or line numbers.',
    keywords: ['add prefix', 'add suffix', 'wrap lines', 'quote lines', 'number lines', 'bullet list', 'csv list', 'line numbers'],
    inputs: [
      txt('text', 'Lines', 'apple\nbanana\ncherry'),
      { id: 'pre', label: 'Prefix', type: 'text', value: '{n}. "', help: '{n} = line number' },
      { id: 'suf', label: 'Suffix', type: 'text', value: '",' },
      check('skip', 'Skip blank lines', true),
    ],
    compute({ text, pre, suf, skip }) {
      let n = 0;
      const out = lines(text).map((l) => (skip && !l.trim() ? l : (n++, `${pre}${l}${suf}`.replace(/\{n\}/g, String(n))))).join('\n');
      return [{ label: 'Result', value: out }, { label: 'Lines changed', value: n, fmt: 'int' }];
    },
  },

  textTool({
    id: 'pig-latin', name: 'Pig Latin translator', group: 'Word play',
    desc: 'Translate English text into Pig Latin: "hello world" → "ellohay orldway".',
    keywords: ['pig latin', 'igpay atinlay', 'word game', 'kids language', 'secret language'],
    value: 'Hello world, this is quite fun',
    fn: (t) => t.replace(/[A-Za-z]+/g, pigWord),
    formula: 'Words starting with a vowel get "way". Otherwise the leading consonants (with "qu") move to the end and "ay" is added.',
  }),

  textTool({
    id: 'upside-down-text', name: 'Upside-down text', group: 'Word play',
    desc: 'Flip text upside down with look-alike Unicode characters (ɥǝllo ʍoɹlp).',
    keywords: ['upside down', 'flip text', 'rotate text', 'australian text', 'reverse text', 'funny text'],
    value: 'Hello world!',
    fn: (t) => graphemes(t).reverse().map((c) => FLIP[c] ?? c).join(''),
  }),

  textTool({
    id: 'fancy-text', name: 'Fancy Unicode text', group: 'Word play',
    desc: 'Style text as bold, italic, script, fraktur, double-struck, monospace, circled or small caps for social bios.',
    keywords: ['fancy text', 'font generator', 'bold text', 'italic text', 'instagram font', 'cursive', 'stylish name', 'unicode font', 'whatsapp font'],
    value: 'UtilityKit 2026',
    maxLength: 2000,
    fn(t) {
      const styles = [...FANCY.map((f) => [f[0], fancy(t, f)]), ...EXTRA_STYLES.map(([n, f]) => [n, f(t)])];
      return { rows: [{ label: 'Bold', value: styles[0][1] }], table: { head: ['Style', 'Text'], rows: styles } };
    },
    note: 'These are Unicode symbols, not fonts: screen readers and search may not read them as normal letters.',
  }),

  textTool({
    id: 'palindrome-checker', name: 'Palindrome checker', group: 'Word play',
    desc: 'Check whether a word, phrase or number reads the same backwards, ignoring spaces and punctuation.',
    keywords: ['palindrome', 'reads same backwards', 'malayalam', 'racecar', 'level', 'mirror word'],
    value: 'Was it a car or a cat I saw?',
    maxLength: 5000,
    extra: [check('strict', 'Exact match (keep case, spaces and punctuation)')],
    fn(t, { strict }) {
      const g = strict ? graphemes(t) : graphemes(t.toLowerCase()).filter((c) => /[\p{L}\p{N}]/u.test(c));
      if (!g.length) fail('Enter some letters or digits');
      const ok = g.join('') === [...g].reverse().join('');
      let best = [0, 1];
      for (let c = 0; c < g.length && best[1] < g.length; c++) {
        for (const [l0, r0] of [[c, c], [c, c + 1]]) {
          let l = l0, r = r0;
          while (l >= 0 && r < g.length && g[l] === g[r]) { l--; r++; }
          if (r - l - 1 > best[1]) best = [l + 1, r - l - 1];
        }
      }
      return [
        { label: 'Palindrome?', value: yesNo(ok) },
        { label: 'Compared text', value: g.join('') },
        { label: 'Longest palindrome inside', value: g.slice(best[0], best[0] + best[1]).join('') },
      ];
    },
  }),

  {
    id: 'anagram-checker', name: 'Anagram checker', type: 'calc', group: 'Word play',
    desc: 'Check whether two words or phrases are anagrams (use exactly the same letters).',
    keywords: ['anagram', 'same letters', 'word puzzle', 'rearrange letters', 'listen silent'],
    inputs: [line('a', 'First word or phrase', 'Listen'), line('b', 'Second word or phrase', 'Silent')],
    compute({ a, b }) {
      const ka = letterKey(a);
      const kb = letterKey(b);
      if (!ka.length || !kb.length) fail('Both entries need at least one letter or digit');
      const count = (k) => k.reduce((m, c) => m.set(c, (m.get(c) || 0) + 1), new Map());
      const ca = count(ka);
      const cb = count(kb);
      const diff = [...new Set([...ca.keys(), ...cb.keys()])].sort()
        .map((c) => [c, ca.get(c) || 0, cb.get(c) || 0]).filter(([, x, y]) => x !== y);
      return {
        rows: [
          { label: 'Anagrams?', value: yesNo(!diff.length) },
          { label: 'Letters (sorted)', value: `${[...ka].sort().join('')} | ${[...kb].sort().join('')}` },
        ],
        table: diff.length ? { head: ['Letter', 'In first', 'In second'], rows: diff } : undefined,
      };
    },
    formula: 'Both phrases are lower-cased, spaces and punctuation removed, and the letter counts compared.',
  },
];
