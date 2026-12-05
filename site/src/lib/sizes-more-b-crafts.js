// Knitting needle, crochet hook and yarn weight sizes: Craft Yarn Council standards and the old British wire-gauge
// numbers that Indian wool shops still use ("number 8, 10, 12").

const NA = '—';
const range = (a, b) => (a === b ? String(a) : `${a}–${b}`);
const span = ([lo, hi], unit = '') => (hi === Infinity ? `${lo}${unit} and larger` : `${range(lo, hi)}${unit}`);

// [mm, US size, old UK or Indian number]
export const NEEDLES = [
  [1.5, '000', '17'], [1.75, '00', '15'], [2, '0', '14'], [2.25, '1', '13'], [2.5, '1½', NA], [2.75, '2', '12'],
  [3, '2½', '11'], [3.25, '3', '10'], [3.5, '4', NA], [3.75, '5', '9'], [4, '6', '8'], [4.5, '7', '7'],
  [5, '8', '6'], [5.5, '9', '5'], [6, '10', '4'], [6.5, '10½', '3'], [7, NA, '2'], [7.5, NA, '1'],
  [8, '11', '0'], [9, '13', '00'], [10, '15', '000'], [12.75, '17', NA], [15, '19', NA], [19, '35', NA], [25, '50', NA],
];

// [mm, US letter-number]
export const HOOKS = [
  [2.25, 'B-1'], [2.75, 'C-2'], [3.25, 'D-3'], [3.5, 'E-4'], [3.75, 'F-5'], [4, 'G-6'], [4.5, '7'], [5, 'H-8'],
  [5.5, 'I-9'], [6, 'J-10'], [6.5, 'K-10½'], [8, 'L-11'], [9, 'M/N-13'], [10, 'N/P-15'], [15, 'P/Q'], [16, 'Q'], [19, 'S'],
];

// [short name, category, other names, knit stitches per 4 in, needle mm range, needle US, hook mm range, hook US, extra note]
export const YARNS = [
  ['lace', 'Lace (0)', 'fingering, 10-count crochet thread', '33–40', [1.5, 2.25], '000–1', [2.25, 2.25], 'B-1', 'Lace gauge varies, so follow the pattern; steel hooks of 1.4–1.6 mm suit thread'],
  ['fingering', 'Super fine (1)', 'sock, fingering, baby', '27–32', [2.25, 3.25], '1–3', [2.25, 3.5], 'B-1 to E-4'],
  ['sport', 'Fine (2)', 'sport, baby', '23–26', [3.25, 3.75], '3–5', [3.5, 4.5], 'E-4 to 7'],
  ['DK', 'Light (3)', 'DK, light worsted', '21–24', [3.75, 4.5], '5–7', [4.5, 5.5], '7 to I-9'],
  ['worsted', 'Medium (4)', 'worsted, aran, afghan', '16–20', [4.5, 5.5], '7–9', [5.5, 6.5], 'I-9 to K-10½'],
  ['chunky', 'Bulky (5)', 'chunky, craft, rug', '12–15', [5.5, 8], '9–11', [6.5, 9], 'K-10½ to M-13'],
  ['super chunky', 'Super bulky (6)', 'super chunky, roving', '7–11', [8, 12.75], '11–17', [9, 15], 'M-13 to Q'],
  ['jumbo', 'Jumbo (7)', 'jumbo, roving', '6 or fewer', [12.75, Infinity], '17 and larger', [15, Infinity], 'Q and larger'],
];

const NEEDLE_NOTES = { 12.75: 'Some makers sell US 17 as 12.5 mm', 15: 'Some makers sell US 19 as 16 mm' };
const HOOK_NOTES = { 4: 'G-6 is 4.25 mm in some brands' };

// Positions of the needle and hook mm ranges in a YARNS row
const NEEDLE_RANGE = 4;
const HOOK_RANGE = 6;

/** Short names of the yarn weights whose recommended needle (or hook) range includes this size. */
export function yarnsFor(mm, which = NEEDLE_RANGE) {
  return YARNS.filter((y) => mm >= y[which][0] && mm <= y[which][1]).map((y) => y[0]);
}

/** First–last old UK number over the needles inside a mm range ('—' when none has one). */
export function oldNumbers([lo, hi]) {
  const nums = NEEDLES.filter(([mm, , uk]) => mm >= lo && mm <= hi && uk !== NA).map(([, , uk]) => uk);
  return nums.length > 1 ? range(nums[0], nums.at(-1)) : nums[0] ?? NA;
}

function noteFor(mm, which, extra) {
  const yarns = yarnsFor(mm, which);
  return [yarns.length && `Typical yarn: ${yarns.join(', ')}`, extra].filter(Boolean).join('. ');
}

export function craftRows() {
  return [
    ...NEEDLES.map(([mm, us, uk]) => ['Knitting needle', mm, us, uk, noteFor(mm, NEEDLE_RANGE, NEEDLE_NOTES[mm])]),
    ...HOOKS.map(([mm, us]) => ['Crochet hook', mm, us, NA, noteFor(mm, HOOK_RANGE, HOOK_NOTES[mm])]),
    ...YARNS.map(([, label, names, sts, needle, needleUs, hook, hookUs, extra]) => [
      'Yarn weight (needle size)', span(needle), needleUs, oldNumbers(needle),
      [`${label}: ${names}`, `${sts} stitches per 4 in (10 cm)`, `hook ${span(hook, ' mm')} (${hookUs})`, extra].filter(Boolean).join(' · '),
    ]),
  ];
}
