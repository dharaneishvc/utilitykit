// Number reference charts: Roman numerals and number names.

import { NUMBER_HEAD, NUMBER_ROWS } from '../lib/reference-tables-b-numbers.js';



export function toRoman(n) {
  const map = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let out = '';
  for (const [v, s] of map) while (n >= v) { out += s; n -= v; }
  return out;
}

const table = (id, name, group, desc, keywords, head, rows, extra) => ({ id, name, type: 'table', group, desc, keywords, head, rows, ...extra });

export default [
  {
    id: 'roman-numeral-chart', name: 'Roman numerals chart', type: 'table', group: 'Numeral systems and bases',
    desc: 'Roman numerals from 1 to 100 plus hundreds and thousands up to 3999.',
    keywords: ['roman numerals', 'roman numbers', 'roman chart', 'i v x l c d m', 'mmxxv'],
    head: ['Number', 'Roman numeral'],
    rows: () => [...Array.from({ length: 100 }, (_, i) => i + 1), 150, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 1500, 2000, 2500, 3000, 3999].map((n) => [n, toRoman(n)]),
    note: 'Symbols: I = 1, V = 5, X = 10, L = 50, C = 100, D = 500, M = 1000. A smaller symbol before a larger one is subtracted (IV = 4).',
  },

  table('number-names-chart-1-100', 'Number names chart 1 to 100 (English and Hindi)', 'Number-to-words conversion',
    'Numbers 1 to 100 with English words, Hindi words (Devanagari and Roman), Roman numerals and ordinals, plus hundreds, lakh and crore.',
    ['numbers 1 to 100 in words', 'hindi numbers 1 to 100', 'number names chart', 'ginti 1 se 100', '1 to 100 in hindi and english', 'spelling of numbers', 'roman numerals 1 to 100', 'number names in english', 'hindi ginti', 'sankhya naam'],
    NUMBER_HEAD, NUMBER_ROWS,
    { fmt: ['int'],
      note: 'The English and Hindi words are made by the same code as the number-to-words converter, so the two always agree. Hindi has a separate word for every number from 1 to 99. Roman numerals stop at 3999, so the larger rows show a dash. 1,00,000 is a lakh and 1,00,00,000 a crore.' }),
];
