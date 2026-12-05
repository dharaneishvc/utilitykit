// Classical ciphers: Caesar, ROT13/ROT47, Atbash and Vigenère.

import { fail } from '../core/kit.js';

const txt = (id, label, value, extra = {}) => ({ id, label, type: 'textarea', value, required: true, ...extra });
const line = (id, label, value, extra = {}) => ({ id, label, type: 'text', value, required: true, ...extra });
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
function shiftLetters(s, k) {
  return s.replace(/[a-z]/gi, (c) => {
    const b = c <= 'Z' ? 65 : 97;
    return String.fromCharCode(((c.charCodeAt(0) - b + k) % 26 + 26) % 26 + b);
  });
}
const atbash = (s) => s.replace(/[a-z]/gi, (c) => { const b = c <= 'Z' ? 65 : 97; return String.fromCharCode(25 - (c.charCodeAt(0) - b) + b); });
const rot47 = (s) => s.replace(/[!-~]/g, (c) => String.fromCharCode(33 + ((c.charCodeAt(0) - 33 + 47) % 94)));
function vigenere(s, key, dir) {
  const ks = key.toUpperCase().replace(/[^A-Z]/g, '');
  if (!ks) fail('Key must contain at least one letter A–Z');
  let j = 0;
  return s.replace(/[a-z]/gi, (c) => {
    const k = (ks.charCodeAt(j++ % ks.length) - 65) * dir;
    return shiftLetters(c, k);
  });
}

export default [
  textTool({
    id: 'caesar-cipher', name: 'Caesar cipher', group: 'Cryptography',
    desc: 'Encode or decode text with a Caesar shift cipher, and see all 25 shifts to crack a message.',
    keywords: ['caesar', 'shift cipher', 'encrypt', 'decrypt', 'secret message', 'code breaker', 'cipher wheel'],
    value: 'Meet me at the India Gate',
    extra: [
      { id: 'shift', label: 'Shift', type: 'int', value: 3, min: -25, max: 25 },
      { id: 'mode', label: 'Mode', type: 'select', value: 'enc', options: [['enc', 'Encode'], ['dec', 'Decode']] },
    ],
    fn: (t, { shift, mode }) => ({
      rows: [{ label: mode === 'enc' ? 'Encoded' : 'Decoded', value: shiftLetters(t, mode === 'enc' ? shift : -shift) }],
      table: { head: ['Shift', 'Text'], rows: [...Array(25)].map((_, i) => [i + 1, shiftLetters(t.slice(0, 200), -(i + 1))]), caption: 'All decodings (brute force)' },
    }),
    formula: 'Each letter moves k places along the alphabet, wrapping Z → A: E(x) = (x + k) mod 26. Decoding uses −k.',
  }),

  textTool({
    id: 'rot13', name: 'ROT13 and ROT47', group: 'Cryptography',
    desc: 'Apply ROT13 (letters) or ROT47 (all printable ASCII); applying it twice gives back the original.',
    keywords: ['rot13', 'rot47', 'spoiler', 'obfuscate', 'rotate', 'cipher'],
    value: 'Why did the chicken cross the road?',
    fn: (t) => [{ label: 'ROT13', value: shiftLetters(t, 13) }, { label: 'ROT47', value: rot47(t) }],
    formula: 'ROT13 shifts letters by 13 (half of 26); ROT47 shifts ASCII ! to ~ by 47 (half of 94). Both are their own inverse.',
  }),

  textTool({
    id: 'atbash-cipher', name: 'Atbash cipher', group: 'Cryptography',
    desc: 'Encode or decode with the Atbash cipher, which mirrors the alphabet (A ↔ Z, B ↔ Y).',
    keywords: ['atbash', 'mirror alphabet', 'reverse alphabet cipher', 'hebrew cipher', 'substitution cipher'],
    value: 'Hello World',
    fn: (t) => atbash(t),
    formula: 'Letter at position i (A = 0) becomes letter 25 − i. Applying Atbash twice restores the text.',
  }),

  {
    id: 'vigenere-cipher', name: 'Vigenère cipher', type: 'calc', group: 'Cryptography',
    desc: 'Encrypt or decrypt text with the Vigenère cipher using a keyword.',
    keywords: ['vigenere', 'polyalphabetic', 'keyword cipher', 'encrypt', 'decrypt', 'le chiffre indechiffrable'],
    inputs: [
      txt('text', 'Text', 'Attack at dawn'),
      line('key', 'Keyword', 'LEMON'),
      { id: 'mode', label: 'Mode', type: 'select', value: 'enc', options: [['enc', 'Encrypt'], ['dec', 'Decrypt']] },
    ],
    compute: ({ text, key, mode }) => [{ label: mode === 'enc' ? 'Encrypted' : 'Decrypted', value: vigenere(text, key, mode === 'enc' ? 1 : -1) }],
    formula: 'Cᵢ = (Pᵢ + Kᵢ) mod 26, where the key letters repeat over the message letters only (spaces and punctuation are kept).',
  },
];
