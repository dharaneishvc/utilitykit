// Indian classical music reference data: swaras, shrutis, thaats, talas, the 72 melakarta ragas and the Katapayadi code.

const WESTERN = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
/** Notes as Western names with Sa = C (equal temperament), from semitones above Sa. */
export const westernNotes = (semitones) => semitones.map((s) => WESTERN[s]).join(' ');

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// [name, semitones above Sa, Carnatic name]
export const SWARAS = [
  ['Sa (shadja)', 0, 'Shadjam'],
  ['Re komal (rishabh)', 1, 'R1 Shuddha Rishabham'],
  ['Re shuddha', 2, 'R2 Chatushruti Rishabham (also G1)'],
  ['Ga komal (gandhar)', 3, 'G2 Sadharana Gandharam (also R3)'],
  ['Ga shuddha', 4, 'G3 Antara Gandharam'],
  ['Ma shuddha (madhyam)', 5, 'M1 Shuddha Madhyamam'],
  ['Ma tivra', 6, 'M2 Prati Madhyamam'],
  ['Pa (panchham)', 7, 'Panchamam'],
  ['Dha komal (dhaivat)', 8, 'D1 Shuddha Dhaivatam'],
  ['Dha shuddha', 9, 'D2 Chatushruti Dhaivatam (also N1)'],
  ['Ni komal (nishad)', 10, 'N2 Kaisiki Nishadam (also D3)'],
  ['Ni shuddha', 11, 'N3 Kakali Nishadam'],
];

// [swara, shruti names]; each swara sits on the last shruti of its group
export const SHRUTIS = [
  ['Sa', ['Tivra', 'Kumudvati', 'Manda', 'Chandovati']],
  ['Re', ['Dayavati', 'Ranjani', 'Raktika']],
  ['Ga', ['Raudri', 'Krodha']],
  ['Ma', ['Vajrika', 'Prasarini', 'Priti', 'Marjani']],
  ['Pa', ['Kshiti', 'Rakta', 'Sandipani', 'Alapini']],
  ['Dha', ['Madanti', 'Rohini', 'Ramya']],
  ['Ni', ['Ugra', 'Kshobhini']],
];

// [name, semitones of Sa Re Ga Ma Pa Dha Ni, Western mode, example ragas]
export const THAATS = [
  ['Bilawal', [0, 2, 4, 5, 7, 9, 11], 'Ionian (major)', 'Alhaiya Bilawal, Deshkar'],
  ['Khamaj', [0, 2, 4, 5, 7, 9, 10], 'Mixolydian', 'Khamaj, Tilak Kamod'],
  ['Kafi', [0, 2, 3, 5, 7, 9, 10], 'Dorian', 'Kafi, Bageshri, Bhimpalasi'],
  ['Asavari', [0, 2, 3, 5, 7, 8, 10], 'Aeolian (natural minor)', 'Asavari, Darbari Kanada'],
  ['Bhairavi', [0, 1, 3, 5, 7, 8, 10], 'Phrygian', 'Bhairavi, Malkauns'],
  ['Bhairav', [0, 1, 4, 5, 7, 8, 11], 'No standard Western mode', 'Bhairav, Ramkali'],
  ['Kalyan', [0, 2, 4, 6, 7, 9, 11], 'Lydian', 'Yaman, Bhoopali'],
  ['Marwa', [0, 1, 4, 6, 7, 9, 11], 'No standard Western mode', 'Marwa, Puriya, Sohini'],
  ['Poorvi', [0, 1, 4, 6, 7, 8, 11], 'No standard Western mode', 'Poorvi, Puriya Dhanashree'],
  ['Todi', [0, 1, 3, 6, 7, 8, 11], 'No standard Western mode', 'Miyan ki Todi, Multani'],
];

const SHUDDHA = [0, 2, 4, 5, 7, 9, 11];
const SWAR_NAMES = ['Sa', 'Re', 'Ga', 'Ma', 'Pa', 'Dha', 'Ni'];

/** Which swaras of a seven-note scale are komal (flat) or tivra (sharp) against all-shuddha. */
export function alterations(semitones) {
  const komal = SWAR_NAMES.filter((_, i) => semitones[i] < SHUDDHA[i]);
  const tivra = SWAR_NAMES.filter((_, i) => semitones[i] > SHUDDHA[i]);
  return [komal.length && `komal ${komal.join(', ')}`, tivra.length && `tivra ${tivra.join(', ')}`].filter(Boolean).join('; ') || 'all shuddha';
}

// [name, vibhag lengths, vibhag marks (X sam, 2 3 4 tali, 0 khali), theka, extra note]
export const TALAS = [
  ['Teentaal (Tintal)', [4, 4, 4, 4], 'X 2 0 3', 'Dha Dhin Dhin Dha | Dha Dhin Dhin Dha | Dha Tin Tin Ta | Ta Dhin Dhin Dha', 'The most common tala'],
  ['Jhaptaal', [2, 3, 2, 3], 'X 2 0 3', 'Dhi Na | Dhi Dhi Na | Ti Na | Dhi Dhi Na', ''],
  ['Ektaal', [2, 2, 2, 2, 2, 2], 'X 0 2 0 3 4', 'Dhin Dhin | DhaGe TiRaKiTa | Tu Na | Kat Ta | DhaGe TiRaKiTa | Dhin Na', ''],
  ['Chautaal', [4, 4, 2, 2], 'X 2 3 4', '', 'Four claps and no khali in the pakhawaj version; some schools count it like Ektaal (2+2+2+2+2+2)'],
  ['Rupak', [3, 2, 2], '0 2 3', 'Tin Tin Na | Dhin Na | Dhin Na', 'Starts on a khali; some books mark sam as X'],
  ['Dadra', [3, 3], 'X 0', 'Dha Dhin Na | Dha Tin Na', ''],
  ['Keherwa', [4, 4], 'X 0', 'Dha Ge Na Ti | Na Ka Dhi Na', ''],
  ['Dhamar', [5, 2, 3, 4], 'X 2 0 3', '', 'Dhrupad tala'],
  ['Deepchandi', [3, 4, 3, 4], 'X 2 0 3', '', 'Used in thumri and light music'],
  ['Jhoomra', [3, 4, 3, 4], 'X 2 0 3', '', 'Slow khayal'],
  ['Tilwada', [4, 4, 4, 4], 'X 2 0 3', 'Dha TiRiKaTa Dhin Dhin | Dha Dha Tin Tin | Ta TiRiKaTa Dhin Dhin | Dha Dha Dhin Dhin', 'Used in khayal'],
];

// [name, beats in each anga, anga names, note]
export const CARNATIC_TALAS = [
  ['Adi tala', [4, 2, 2], 'laghu + drutam + drutam', 'Chaturasra-jati triputa, the most common Carnatic tala: a clap and three finger counts, then a clap and a wave, twice'],
  ['Rupaka tala', [2, 4], 'drutam + laghu', 'Chaturasra-jati rupaka'],
  ['Misra chapu', [3, 2, 2], '', 'Also counted 3 + 4, or as 14 half-beat counts'],
];

const sum = (xs) => xs.reduce((a, b) => a + b, 0);

/** Beat numbers of sam, tali and khali from the vibhag lengths and marks, e.g. [4, 4, 4, 4] and 'X 2 0 3'. */
export function talaMarks(lengths, marks) {
  const start = lengths.map((_, i) => 1 + sum(lengths.slice(0, i)));
  const marked = marks.split(' ');
  const beats = (khali) => start.filter((_, i) => i > 0 && (marked[i] === '0') === khali).join(', ');
  const [tali, khali] = [beats(false), beats(true)];
  return [`sam 1${marked[0] === '0' ? ' (marked khali)' : ''}`, tali && `tali ${tali}`, khali && `khali ${khali}`].filter(Boolean).join('; ');
}

export const CHAKRAS = ['Indu', 'Netra', 'Agni', 'Veda', 'Bana', 'Rutu', 'Rishi', 'Vasu', 'Brahma', 'Disi', 'Rudra', 'Aditya'];

export const MELAKARTA_NAMES = [
  'Kanakangi', 'Ratnangi', 'Ganamurti', 'Vanaspati', 'Manavati', 'Tanarupi',
  'Senavati', 'Hanumatodi', 'Dhenuka', 'Natakapriya', 'Kokilapriya', 'Rupavati',
  'Gayakapriya', 'Vakulabharanam', 'Mayamalavagowla', 'Chakravakam', 'Suryakantam', 'Hatakambari',
  'Jhankaradhwani', 'Natabhairavi', 'Keeravani', 'Kharaharapriya', 'Gourimanohari', 'Varunapriya',
  'Mararanjani', 'Charukesi', 'Sarasangi', 'Harikambhoji', 'Dheerasankarabharanam', 'Naganandini',
  'Yagapriya', 'Ragavardhini', 'Gangeyabhushani', 'Vagadheeswari', 'Shulini', 'Chalanata',
  'Salagam', 'Jalarnavam', 'Jhalavarali', 'Navaneetam', 'Pavani', 'Raghupriya',
  'Gavambhodi', 'Bhavapriya', 'Shubhapantuvarali', 'Shadvidamargini', 'Suvarnangi', 'Divyamani',
  'Dhavalambari', 'Namanarayani', 'Kamavardhini', 'Ramapriya', 'Gamanashrama', 'Vishwambhari',
  'Shamalangi', 'Shanmukhapriya', 'Simhendramadhyamam', 'Hemavati', 'Dharmavati', 'Neetimati',
  'Kantamani', 'Rishabhapriya', 'Latangi', 'Vachaspati', 'Mechakalyani', 'Chitrambari',
  'Sucharitra', 'Jyotiswarupini', 'Dhatuvardhani', 'Nasikabhushani', 'Kosalam', 'Rasikapriya',
];

// Semitones of the Ri–Ga and Dha–Ni pairs, in melakarta order: R1G1 R1G2 R1G3 R2G2 R2G3 R3G3 and D1N1 D1N2 D1N3 D2N2 D2N3 D3N3
const RI_GA = [[1, 2], [1, 3], [1, 4], [2, 3], [2, 4], [3, 4]];
const DHA_NI = [[8, 9], [8, 10], [8, 11], [9, 10], [9, 11], [10, 11]];

/** Melakarta raga number 1–72 (Venkatamakhin's scheme): chakra, swaras and semitones above Sa. */
export function melakarta(n) {
  const chakra = Math.ceil(n / 6);
  const [r, g] = RI_GA[(chakra - 1) % 6];
  const [d, ni] = DHA_NI[(n - 1) % 6];
  const m = n <= 36 ? 5 : 6;
  return {
    n, name: MELAKARTA_NAMES[n - 1], chakra, chakraName: CHAKRAS[chakra - 1],
    semitones: [0, r, g, m, 7, d, ni],
    swaras: ['S', `R${r}`, `G${g - 1}`, `M${m - 4}`, 'P', `D${d - 7}`, `N${ni - 8}`],
  };
}

/** The melakarta number (1–72) of a seven-note scale given in semitones above Sa, or 0 when it is not a melakarta. */
export function melakartaNumber(semitones) {
  const [sa, r, g, m, pa, d, ni] = semitones;
  const rg = RI_GA.findIndex(([x, y]) => x === r && y === g);
  const dn = DHA_NI.findIndex(([x, y]) => x === d && y === ni);
  if (sa !== 0 || pa !== 7 || (m !== 5 && m !== 6) || rg < 0 || dn < 0) return 0;
  return (m === 6 ? 36 : 0) + 6 * rg + dn + 1;
}

// [digit, consonants]
export const KATAPAYADI = [
  [1, 'ka ṭa pa ya'], [2, 'kha ṭha pha ra'], [3, 'ga ḍa ba la'], [4, 'gha ḍha bha va'], [5, 'ṅa ṇa ma śa'],
  [6, 'ca ta ṣa'], [7, 'cha tha sa'], [8, 'ja da ha'], [9, 'jha dha'], [0, 'ña na'],
];
const DIGIT = Object.fromEntries(KATAPAYADI.flatMap(([digit, letters]) => letters.split(' ').map((c) => [c, digit])));

/** Number coded by the consonants of the first two syllables of a name: the first gives the units digit, the second the tens. */
export const katapayadi = (first, second) => DIGIT[first] + 10 * DIGIT[second];

/** All rows of the reference table: swara, shruti, thaat, tala, melakarta and Katapayadi. */
export function musicRows() {
  const rows = SWARAS.map(([name, s, carnatic]) => [
    'Swara', name,
    `${s === 0 ? 'Tonic (0 semitones)' : `${plural(s, 'semitone')} above Sa`}${s === 0 || s === 7 ? ' · fixed (achala)' : ''}`,
    `Western ${WESTERN[s]} (Sa = C) · Carnatic ${carnatic}`,
  ]);

  let first = 1;
  for (const [swara, names] of SHRUTIS) {
    const last = first + names.length - 1;
    rows.push(['Shruti', `${swara}: ${plural(names.length, 'shruti')}`, `Shrutis ${first}–${last}: ${names.join(', ')}`, `${swara} sits on shruti ${last} (${names.at(-1)})`]);
    first = last + 1;
  }
  rows.push(['Shruti', 'All seven swaras', `${SHRUTIS.map(([, names]) => names.length).join(' + ')} = ${first - 1} shrutis`, 'Names as in Sarngadeva’s Sangita Ratnakara; spellings and the starting shruti vary by school']);

  for (const [name, semitones, mode, ragas] of THAATS) {
    const mela = melakartaNumber(semitones);
    rows.push(['Thaat', name, `${alterations(semitones)} · ${westernNotes(semitones)}`, `${mode} · ${ragas} · Carnatic melakarta ${mela} ${MELAKARTA_NAMES[mela - 1]}`]);
  }

  for (const [name, lengths, marks, theka, extra] of TALAS) {
    rows.push(['Tala', name, `${plural(sum(lengths), 'matra')} · ${lengths.join('+')} · ${marks}`, [talaMarks(lengths, marks), theka && `theka: ${theka}`, extra].filter(Boolean).join(' · ')]);
  }
  rows.push(['Tala', 'Adachautal', '14 matras', 'Schools divide the 14 matras and mark claps differently; check your own notes']);
  for (const [name, lengths, angas, note] of CARNATIC_TALAS) {
    rows.push(['Tala', `${name} (Carnatic)`, `${plural(sum(lengths), 'beat')} · ${lengths.join('+')}${angas && ` (${angas})`}`, note]);
  }

  for (let n = 1; n <= 72; n++) {
    const m = melakarta(n);
    const thaat = THAATS.find(([, semitones]) => melakartaNumber(semitones) === n);
    rows.push(['Melakarta', `${n} ${m.name}`, `${m.chakraName} chakra (${m.chakra}) · ${m.swaras.join(' ')}`, `${westernNotes(m.semitones)}${thaat ? ` · Hindustani ${thaat[0]} thaat` : ''}`]);
  }

  rows.push(['Katapayadi', 'Rule', 'The first two syllables of a melakarta name give its number: the first syllable is the units digit, the second the tens digit', 'Dhee-ra: dha 9, ra 2 = 29 Dheerasankarabharanam. Me-cha: ma 5, ca 6 = 65 Mechakalyani. In a conjunct consonant only the one joined to the vowel counts']);
  for (const [digit, letters] of KATAPAYADI) rows.push(['Katapayadi', `Digit ${digit}`, letters, '']);
  return rows;
}
