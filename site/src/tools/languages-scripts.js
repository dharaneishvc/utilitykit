// Scripts and codes: Indian script transliteration, ITRANS, Morse, Braille, NATO alphabet and semaphore.

import { fail } from '../core/kit.js';
import { SCRIPTS, transliterate, detectScript, itransToDevanagari, devanagariToItrans, ITRANS_CHART } from '../lib/numbers-script.js';

const txt = (id, label, value, extra = {}) => ({ id, label, type: 'textarea', value, required: true, ...extra });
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
const MORSE = Object.fromEntries(('A .- B -... C -.-. D -.. E . F ..-. G --. H .... I .. J .--- K -.- L .-.. M -- N -. O --- P .--. Q --.- R .-. S ... T - U ..- V ...- W .-- X -..- Y -.-- Z --.. ' +
  '0 ----- 1 .---- 2 ..--- 3 ...-- 4 ....- 5 ..... 6 -.... 7 --... 8 ---.. 9 ----. . .-.-.- , --..-- ? ..--.. \' .----. ! -.-.-- / -..-. ( -.--. ) -.--.- & .-... : ---... ; -.-.-. = -...- + .-.-. - -....- _ ..--.- " .-..-. $ ...-..- @ .--.-.')
  .split(' ').reduce((a, x, i, arr) => (i % 2 ? a : [...a, [x, arr[i + 1]]]), []));
const UNMORSE = Object.fromEntries(Object.entries(MORSE).map(([k, v]) => [v, k]));
const BR_AJ = [1, 3, 9, 25, 17, 11, 27, 19, 10, 26];
const BR_LETTERS = [...BR_AJ, ...BR_AJ.map((b) => b + 4), ...BR_AJ.slice(0, 5).map((b) => b + 36)];
const BR_PUNCT = { ',': 2, ';': 6, ':': 18, '.': 50, '!': 22, '?': 38, '\'': 4, '-': 36 };
const BR = (b) => String.fromCharCode(0x2800 + b);
const BR_NUM = 60;
const BR_CAP = 32;
const NATO = 'Alfa Bravo Charlie Delta Echo Foxtrot Golf Hotel India Juliett Kilo Lima Mike November Oscar Papa Quebec Romeo Sierra Tango Uniform Victor Whiskey X-ray Yankee Zulu'.split(' ');
const NATO_DIGITS = 'Zero One Two Three Four Five Six Seven Eight Nine'.split(' ');
const ICAO_SAY = { 3: 'Tree', 4: 'Fower', 5: 'Fife', 9: 'Niner' };
const SEM_DIRS = ['down', 'low left', 'left', 'high left', 'up', 'high right', 'right', 'low right'];
const SEM = 'A01 B02 C03 D04 E05 F06 G07 H12 I13 J46 K14 L15 M16 N17 O23 P24 Q25 R26 S27 T34 U35 V47 W56 X57 Y36 Z67'.split(' ');
const SEM_MAP = Object.fromEntries(SEM.map((s) => [s[0], [+s[1], +s[2]]]));

export default [
  {
    id: 'indian-script-transliteration', name: 'Indian script transliteration', type: 'calc', group: 'Scripts and codes',
    desc: 'Convert text between Devanagari, Bengali, Gurmukhi, Gujarati, Odia, Tamil, Telugu, Kannada and Malayalam scripts.',
    keywords: ['transliteration', 'lipi', 'script converter', 'hindi to tamil', 'tamil to hindi', 'devanagari', 'bengali', 'telugu', 'kannada', 'malayalam', 'gujarati', 'gurmukhi', 'odia', 'lipyantaran'],
    inputs: [
      txt('text', 'Text in any Indian script', 'नमस्ते भारत'),
      { id: 'to', label: 'Convert to', type: 'select', value: 'tamil', options: SCRIPTS.map(([id, label]) => [id, label]) },
    ],
    compute({ text, to }) {
      const src = detectScript(text);
      if (!src) fail('No Indian-script letters found. Type or paste text in Devanagari, Tamil, Bengali …');
      return {
        rows: [{ label: 'Result', value: transliterate(text, to) }, { label: 'Detected script', value: SCRIPTS.find((s) => s[0] === src)[1] }],
        table: { head: ['Script', 'Text'], rows: SCRIPTS.map(([id, label]) => [label, transliterate(text.slice(0, 300), id)]) },
      };
    },
    formula: 'Brahmi-derived scripts share one Unicode layout, so each letter maps to the same position in the target block. Missing letters fall back to the nearest sound (e.g. Tamil has no ख, so க is used).',
    note: 'This is letter-for-letter script conversion, not translation. Tamil output loses aspiration and voicing (क, ख, ग, घ → க).',
  },

  {
    id: 'itrans-converter', name: 'ITRANS ↔ Devanagari', type: 'calc', group: 'Scripts and codes',
    desc: 'Type Hindi, Marathi or Sanskrit in Latin letters using ITRANS and get Devanagari, or convert Devanagari back to ITRANS.',
    keywords: ['itrans', 'hindi typing', 'romanized hindi', 'sanskrit typing', 'devanagari converter', 'phonetic typing', 'english to hindi letters'],
    inputs: [
      txt('text', 'Text', 'namaste bhaarata | saMskRRitam'),
      { id: 'dir', label: 'Direction', type: 'select', value: 'auto', options: [['auto', 'Auto-detect'], ['to-dev', 'ITRANS → Devanagari'], ['to-itrans', 'Devanagari → ITRANS']] },
    ],
    compute({ text, dir }) {
      const toItrans = dir === 'to-itrans' || (dir === 'auto' && /[\u0900-\u097f]/.test(text));
      return {
        rows: [{ label: toItrans ? 'ITRANS' : 'Devanagari', value: toItrans ? devanagariToItrans(text) : itransToDevanagari(text) }],
        table: { head: ['Devanagari', 'ITRANS'], rows: ITRANS_CHART, caption: 'ITRANS scheme (case-sensitive)' },
      };
    },
    formula: 'Longest-match parsing of ITRANS tokens. A consonant takes the inherent "a"; a consonant followed by another gets a virama (्). Use "_" to separate letters that would otherwise combine (k_h = क्ह).',
  },

  textTool({
    id: 'morse-code', name: 'Morse code translator', group: 'Scripts and codes',
    desc: 'Translate text to International Morse code and Morse code back to text.',
    keywords: ['morse', 'morse code', 'dots and dashes', 'sos', 'telegraph', 'cw', 'ham radio', 'decode morse' , 'Morse code chart', 'morse chart'],
    value: 'SOS Help',
    fn(t) {
      if (/^[.\-\s/|_·−]+$/.test(t)) {
        const words = t.trim().replace(/·/g, '.').replace(/[−_]/g, '-').split(/\s*[/|]\s*|\s{3,}/);
        const bad = [];
        const out = words.map((w) => w.split(/\s+/).filter(Boolean).map((c) => UNMORSE[c] ?? (bad.push(c), '#')).join('')).join(' ');
        return [{ label: 'Text', value: out }, bad.length && { label: 'Unknown codes', value: bad.join(' ') }];
      }
      const skipped = new Set();
      const out = t.toUpperCase().trim().split(/\s+/).map((w) => [...w].map((c) => MORSE[c] ?? (skipped.add(c), '')).filter(Boolean).join(' ')).filter(Boolean).join(' / ');
      if (!out) fail('Nothing to translate: use letters A–Z, digits and common punctuation');
      return [{ label: 'Morse code', value: out }, skipped.size && { label: 'Skipped characters', value: [...skipped].join(' ') }];
    },
    formula: 'Letters are separated by a space and words by " / ". Timing: dot = 1 unit, dash = 3, gap inside a letter = 1, between letters = 3, between words = 7.',
  }),

  textTool({
    id: 'braille-converter', name: 'Braille converter', group: 'Scripts and codes',
    desc: 'Convert English text to Unicode Braille (grade 1, uncontracted) and Braille back to text.',
    keywords: ['braille', 'braille translator', 'blind', 'tactile', 'six dot', 'unicode braille', 'grade 1' , 'Braille alphabet chart', 'braille chart', 'braille alphabet', 'dots'],
    value: 'Hello 2026!',
    fn(t) {
      if (/^[\u2800-\u28ff\s]+$/.test(t)) {
        let out = '';
        let caps = false;
        let num = false;
        for (const ch of t) {
          const b = ch.charCodeAt(0) - 0x2800;
          if (/\s/.test(ch) || b === 0) { out += ' '; num = false; continue; }
          if (b === BR_CAP) { caps = true; continue; }
          if (b === BR_NUM) { num = true; continue; }
          if (b === 0x30) { num = false; continue; }
          const li = BR_LETTERS.indexOf(b);
          if (num && li >= 0 && li < 10) { out += String((li + 1) % 10); continue; }
          num = false;
          const p = Object.keys(BR_PUNCT).find((k) => BR_PUNCT[k] === b);
          const c = li >= 0 ? String.fromCharCode(97 + li) : p ?? '?';
          out += caps ? c.toUpperCase() : c;
          caps = false;
        }
        return [{ label: 'Text', value: out }];
      }
      let out = '';
      let num = false;
      const skipped = new Set();
      for (const ch of t) {
        const lo = ch.toLowerCase();
        if (/\d/.test(ch)) {
          if (!num) out += BR(BR_NUM);
          num = true;
          out += BR(BR_AJ[(+ch + 9) % 10]);
          continue;
        }
        if (/[a-z]/.test(lo)) {
          if (num && lo <= 'j') out += BR(0x30); // letter sign (dots 56) after a number
          num = false;
          out += (ch !== lo ? BR(BR_CAP) : '') + BR(BR_LETTERS[lo.charCodeAt(0) - 97]);
        } else if (/\s/.test(ch)) { num = false; out += ch === '\n' ? '\n' : BR(0); } else if (ch in BR_PUNCT) { num = false; out += BR(BR_PUNCT[ch]); } else skipped.add(ch);
      }
      if (!out.trim()) fail('Nothing to convert: use English letters, digits and . , ; : ! ? \' -');
      return [{ label: 'Braille', value: out }, skipped.size && { label: 'Skipped characters', value: [...skipped].join(' ') }];
    },
    formula: 'Each cell has dots 1–6. a–j use the top four dots; k–t add dot 3; u–z add dots 3 and 6 (w is special). ⠼ marks numbers (a–j = 1–0) and ⠠ marks a capital.',
  }),

  textTool({
    id: 'nato-phonetic-alphabet', name: 'NATO phonetic alphabet', group: 'Scripts and codes',
    desc: 'Spell out text with the NATO/ICAO phonetic alphabet: Alfa, Bravo, Charlie …',
    keywords: ['nato alphabet', 'phonetic alphabet', 'alpha bravo charlie', 'icao', 'spelling alphabet', 'radio alphabet', 'call sign' , 'NATO phonetic alphabet', 'alfa bravo charlie', 'icao alphabet'],
    value: 'PNR 4XK9',
    fn(t) {
      const parts = [...t.toUpperCase()].filter((c) => !/\s/.test(c));
      const rows = parts.map((c) => (/[A-Z]/.test(c) ? [c, NATO[c.charCodeAt(0) - 65], ''] : /\d/.test(c) ? [c, NATO_DIGITS[+c], ICAO_SAY[c] ? `say "${ICAO_SAY[c]}"` : ''] : [c, c, '']));
      if (!rows.some((r) => r[0] !== r[1])) fail('Enter letters or digits to spell');
      return {
        rows: [{ label: 'Spelled out', value: rows.map((r) => r[1]).join(' ') }],
        table: { head: ['Character', 'Code word', 'Radio pronunciation'], rows: rows.slice(0, 500) },
      };
    },
  }),

  textTool({
    id: 'semaphore-flags', name: 'Flag semaphore', group: 'Scripts and codes',
    desc: 'Show the flag semaphore arm positions for each letter of a message.',
    keywords: ['semaphore', 'flag signals', 'semaphore alphabet', 'navy flags', 'scouts', 'signalling'],
    value: 'SOS',
    fn(t) {
      const rows = [];
      let numeric = false;
      for (const c of t.toUpperCase()) {
        if (/\s/.test(c)) { rows.push(['(space)', 'down', 'down']); continue; }
        let k = c;
        if (/\d/.test(c)) {
          if (!numeric) rows.push(['(numerals sign)', 'up', 'high right']);
          numeric = true;
          k = c === '0' ? 'K' : String.fromCharCode(64 + +c);
        } else if (numeric && SEM_MAP[c]) { rows.push(['(letters sign J)', 'up', 'right']); numeric = false; }
        const p = SEM_MAP[k];
        if (p) rows.push([c, SEM_DIRS[p[0]], SEM_DIRS[p[1]]]);
      }
      if (!rows.some((r) => r[0].length === 1)) fail('Enter letters A–Z or digits');
      return {
        rows: [{ label: 'Signals', value: rows.filter((r) => r[0].length === 1).length, fmt: 'int' }],
        table: { head: ['Character', 'Flag 1', 'Flag 2'], rows: rows.slice(0, 500) },
      };
    },
    formula: 'Each flag points to one of 8 directions. A–G: one flag down, the other moves clockwise; later letters combine two raised positions. Digits 1–9, 0 reuse A–I, K after the numerals sign.',
    note: 'Positions are as seen by someone facing the signaller (low left = the observer’s lower left).',
  }),
];
