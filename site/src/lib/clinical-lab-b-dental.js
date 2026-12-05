// Tooth numbering (FDI, Universal, Palmer) with eruption and shedding ages. Static data and its row builder, no DOM access.

// In the order the Universal system counts them; `back` means counting starts at the back of the mouth and runs to the midline.
const QUADRANTS = [
  { code: 'UR', name: 'Upper right', upper: true, back: true },
  { code: 'UL', name: 'Upper left', upper: true, back: false },
  { code: 'LL', name: 'Lower left', upper: false, back: true },
  { code: 'LR', name: 'Lower right', upper: false, back: false },
];

// Permanent teeth counted from the midline: name, eruption in years (upper jaw, lower jaw), note.
const PERMANENT = [
  ['Central incisor', '7–8', '6–7', 'Replaces the primary central incisor'],
  ['Lateral incisor', '8–9', '7–8', 'Replaces the primary lateral incisor'],
  ['Canine', '11–12', '9–10', 'Replaces the primary canine'],
  ['First premolar', '10–11', '10–12', 'Replaces the primary first molar'],
  ['Second premolar', '10–12', '11–12', 'Replaces the primary second molar'],
  ['First molar', '6–7', '6–7', 'No primary predecessor: erupts behind the primary second molar'],
  ['Second molar', '12–13', '11–13', 'No primary predecessor: erupts behind the first molar'],
  ['Third molar (wisdom tooth)', '17–21', '17–21', 'No primary predecessor; may be impacted or never form'],
];

// Primary teeth counted from the midline: name, eruption in months (upper, lower), shedding in years (upper, lower), successor.
const PRIMARY = [
  ['Central incisor', '8–12', '6–10', '6–7', '6–7', 'central incisor'],
  ['Lateral incisor', '9–13', '10–16', '7–8', '7–8', 'lateral incisor'],
  ['Canine', '16–22', '17–23', '10–12', '9–12', 'canine'],
  ['First molar', '13–19', '14–18', '9–11', '9–11', 'first premolar'],
  ['Second molar', '25–33', '23–31', '10–12', '10–12', 'second premolar'],
];

const LETTERS = 'ABCDEFGHIJKLMNOPQRST';

export const TOOTH_HEAD = ['Dentition', 'Jaw and side', 'Tooth', 'FDI', 'Universal', 'Palmer', 'Eruption', 'Shedding or note'];

/** The teeth of a dentition in the order the Universal system counts them, with each quadrant's index. */
const walk = (count) => QUADRANTS.flatMap((q, i) => Array.from({ length: count }, (_, k) => ({ q, i, n: q.back ? count - k : k + 1 })));

export function toothRows() {
  const permanent = walk(PERMANENT.length).map(({ q, i, n }, k) => {
    const [name, upper, lower, note] = PERMANENT[n - 1];
    return ['Permanent', q.name, name, `${i + 1}${n}`, String(k + 1), `${q.code}${n}`, `${q.upper ? upper : lower} years`, note];
  });
  const primary = walk(PRIMARY.length).map(({ q, i, n }, k) => {
    const [name, upperMonths, lowerMonths, upperShed, lowerShed, successor] = PRIMARY[n - 1];
    return ['Primary', q.name, name, `${i + 5}${n}`, LETTERS[k], `${q.code}${LETTERS[n - 1]}`, `${q.upper ? upperMonths : lowerMonths} months`,
      `Shed at ${q.upper ? upperShed : lowerShed} years; replaced by the permanent ${successor}`];
  });
  return [...permanent, ...primary];
}
