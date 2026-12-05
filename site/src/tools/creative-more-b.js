// Music reference tables. Data and derivations live in lib/creative-more-b-indian-music.js.

import { musicRows } from '../lib/creative-more-b-indian-music.js';

export default [
  {
    id: 'indian-classical-music-reference', name: 'Indian classical music reference (swara, thaat, tala, melakarta)', type: 'table', group: 'Music theory and tempo',
    desc: 'Swaras and shrutis, the 10 Hindustani thaats, talas with matras and clap marks, and the 72 Carnatic melakarta ragas.',
    keywords: ['melakarta chart', '72 melakarta ragas', 'hindustani thaats', 'thaat ke swar', 'taal matras', 'teentaal jhaptaal ektaal rupak', 'taal tali khali', 'theka bol', 'swara shruti', 'sargam western notes', 'komal tivra swar', 'katapayadi'],
    head: ['Group', 'Name or number', 'Details', 'Notes'],
    rows: musicRows,
    formula: 'Melakarta number n (1 to 72):\nchakra = ⌈n ÷ 6⌉; the Ri–Ga pair is number ((chakra − 1) mod 6) + 1 of R1G1, R1G2, R1G3, R2G2, R2G3, R3G3\nthe Dha–Ni pair is number ((n − 1) mod 6) + 1 of D1N1, D1N2, D1N3, D2N2, D2N3, D3N3\nMa is M1 for n ≤ 36 and M2 from 37; Sa and Pa never change.\nCheck: 29 Dheerasankarabharanam = R2 G3 M1 D2 N3; 65 Mechakalyani = R2 G3 M2 D2 N3.\nKatapayadi: number = 10 × digit of the second syllable + digit of the first (Dhee-ra: 9 and 2 give 29).',
    note: 'Schools differ on some shruti and tala details (for example how Chautaal is divided and the bols of a theka), so state the tradition you follow. Thaats follow Bhatkhande (Hindustani Sangeet Paddhati) and melakartas follow Venkatamakhin (Chaturdandi Prakashika) and Sambamoorthy (South Indian Music); shruti counts and names follow Bharata’s Natyashastra and Sarngadeva’s Sangita Ratnakara. Western notes use equal temperament with Sa = C, which only approximates the intervals of Indian music.',
  },
];
