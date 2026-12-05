// Historical years: BCE and CE arithmetic (no year zero), centuries, millennia and the same year in other eras.

/** Astronomical year number: 1 CE = 1, 1 BCE = 0, 2 BCE = −1 (ISO 8601 and Meeus). */
export const toAstro = (year, era) => (era === 'BCE' ? 1 - year : year);
export const fromAstro = (a) => (a >= 1 ? { year: a, era: 'CE' } : { year: 1 - a, era: 'BCE' });
const yearText = ({ year, era }) => `${year} ${era}`;
const signed = (n) => `${n < 0 ? '−' : ''}${Math.abs(n)}`;

export const ordinal = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

/** Years covered by block number `n` of `size` years in an era: the 4th century BCE is 400–301 BCE. */
export function blockSpan(n, size, era) {
  const [lo, hi] = [(n - 1) * size + 1, n * size];
  return era === 'BCE' ? `${hi}–${lo} BCE` : `${lo}–${hi} CE`;
}
export const centuryOf = (year) => Math.ceil(year / 100);
export const millenniumOf = (year) => Math.ceil(year / 1000);
const centuryText = (year, era) => `${ordinal(centuryOf(year))} century ${era} (${blockSpan(centuryOf(year), 100, era)})`;
const millenniumText = (year, era) => `${ordinal(millenniumOf(year))} millennium ${era} (${blockSpan(millenniumOf(year), 1000, era)})`;
/** "1940s CE" with its span; decade 0 covers years 1–9, because there is no year zero. */
export function decadeText(year, era) {
  const start = Math.floor(year / 10) * 10;
  const [lo, hi] = [Math.max(start, 1), start + 9];
  return `${start}s ${era} (${era === 'BCE' ? `${hi}–${lo} BCE` : `${lo}–${hi} CE`})`;
}

// Era year = astronomical year + offset. `after` applies from the era's new year to the end of the CE year, `before` from 1 January until it.
export const ERAS = [
  { name: 'Kali Yuga', after: 3102, before: 3101, note: 'Traditional epoch 3102 BCE; the year changes about March–April' },
  { name: 'Vikram Samvat', after: 57, before: 56, note: 'Year changes at Chaitra (March–April), or at Kartika (October–November) in Gujarat' },
  { name: 'Shaka (Saka)', after: -78, before: -79, note: 'Year changes at Chaitra, about 22 March in the Indian national calendar' },
  { name: 'Gupta era', after: -319, before: -320, note: 'Epoch about 319–320 CE' },
  { name: 'Harsha era', after: -606, before: -607, note: 'Counted from the accession of Harsha in 606 CE' },
  { name: 'Bengali San (Bangabda)', after: -593, before: -594, note: 'Year changes in mid-April (Pohela Boishakh)' },
  { name: 'Kollam era', after: -824, before: -825, note: 'Year changes at Chingam, in August–September' },
  { name: 'Nepal Sambat', after: -879, before: -880, note: 'Year changes in October–November, after Diwali' },
  { name: 'Buddha Nirvana (Sri Lanka, Myanmar)', after: 544, before: 543, note: 'Counted from the Buddha’s parinirvana; the dating is debated' },
  { name: 'Thai Buddhist era', after: 543, before: 543, note: 'One value for the whole Gregorian year since 1941' },
  { name: 'Vira Nirvana (Jain)', after: 527, before: 526, note: 'Year changes the day after Diwali' },
  { name: 'Seleucid era', after: 312, before: 311, note: 'Autumn or spring new year, depending on the tradition' },
  { name: 'Ab urbe condita (Rome)', after: 753, before: 753, note: 'Counted from Varro’s date for the founding of Rome' },
  { name: 'Holocene', after: 10000, before: 10000, note: 'CE year plus 10 000' },
  { name: 'Japanese kōki', after: 660, before: 660, note: 'Imperial count from the legendary accession of Emperor Jimmu' },
  { name: 'Minguo (Republic of China)', after: -1911, before: -1911, note: 'Year 1 is 1912; used in Taiwan' },
  { name: 'Juche (North Korea)', after: -1911, before: -1911, note: 'Year 1 is 1912' },
];

const offsetText = (n) => `${n < 0 ? '−' : '+'}${Math.abs(n)}`;

/** Rows [era, year(s) in the era, offset used, note] for astronomical year `a`. */
export function eraRows(a) {
  const show = (v) => (v < 1 ? 'before the era' : String(v));
  return ERAS.map((e) => {
    const [x, y] = [show(a + e.after), show(a + e.before)];
    return [e.name, x === y ? x : `${x} / ${y}`, e.after === e.before ? offsetText(e.after) : `${offsetText(e.after)} / ${offsetText(e.before)}`, e.note];
  });
}

/** Rows (and the era table) for the chosen mode of the tool. */
export function historyOutput(v) {
  const first = { year: v.y1, era: v.e1 };
  const a1 = toAstro(v.y1, v.e1);
  if (v.mode === 'between') {
    const second = { year: v.y2, era: v.e2 };
    const a2 = toAstro(v.y2, v.e2);
    const elapsed = Math.abs(a2 - a1);
    return {
      rows: [
        { label: 'Years between', value: elapsed, fmt: 'raw', unit: elapsed === 1 ? 'year' : 'years', hint: a1 === a2 ? 'Both dates are the same year' : `${yearText(a1 < a2 ? first : second)} is the earlier date` },
        { label: 'Astronomical year numbers', value: `${signed(a1)} and ${signed(a2)}`, hint: 'Year 0 is 1 BCE, so the difference is the second number minus the first' },
        { label: 'Centuries', value: `${centuryText(v.y1, v.e1)} and ${centuryText(v.y2, v.e2)}` },
      ],
    };
  }
  if (v.mode === 'add') {
    const sign = v.dir === 'later' ? 1 : -1;
    const result = a1 + sign * v.n;
    const r = fromAstro(result);
    return {
      rows: [
        { label: 'Result', value: yearText(r), hint: `${yearText(first)} ${sign > 0 ? '+' : '−'} ${v.n} years` },
        { label: 'Astronomical year numbers', value: `${signed(a1)} ${sign > 0 ? '+' : '−'} ${v.n} = ${signed(result)}` },
        { label: 'Century of the result', value: centuryText(r.year, r.era) },
        { label: 'Decade of the result', value: decadeText(r.year, r.era) },
      ],
    };
  }
  if (v.mode === 'century') {
    const rows = [
      { label: 'Century', value: centuryText(v.y1, v.e1), hint: `Of the year ${yearText(first)}` },
      { label: 'Millennium', value: millenniumText(v.y1, v.e1) },
      { label: 'Decade', value: decadeText(v.y1, v.e1) },
    ];
    if (v.century != null) rows.push({ label: `${ordinal(v.century)} century ${v.e1}`, value: blockSpan(v.century, 100, v.e1), hint: `In the ${millenniumText((v.century - 1) * 100 + 1, v.e1)}` });
    return { rows };
  }
  return {
    rows: [{ label: 'Year', value: yearText(first), hint: `Astronomical year number ${signed(a1)}` }],
    table: { caption: `${yearText(first)} in other eras`, head: ['Era', 'Year in era (after / before its new year)', 'Offset from the astronomical year', 'Note'], rows: eraRows(a1) },
  };
}
