// Wire colour codes by system, for the wiring colour table. Every row follows IEC 60446 / 60445, BS 7671, the NEC,
// the Canadian Electrical Code or Indian practice; the notes mark what is only common practice.
export const COLOUR_HEAD = ['System or region', 'Phase 1', 'Phase 2', 'Phase 3', 'Neutral', 'Earth', 'Note'];

export const COLOUR_ROWS = [
  ['India, traditional (R-Y-B)', 'Red', 'Yellow', 'Blue', 'Black', 'Green or green-yellow', 'The traditional colours in Indian wiring and still the most common. A single-phase circuit takes one phase colour (often red) as its live wire and black as neutral. Newer work and imported equipment often use the IEC colours, so both schemes can meet in one panel.'],
  ['IEC and EU, three-phase (current)', 'Brown', 'Black', 'Grey', 'Blue', 'Green-yellow', 'The harmonised colours of IEC 60445 (formerly IEC 60446) and CENELEC HD 308; the UK adopted them in 2004. Black is a phase colour here, but it was the neutral in the older schemes.'],
  ['UK and EU, single-phase (current)', 'Brown (live)', '—', '—', 'Blue', 'Green-yellow', 'Fixed wiring and twin-and-earth cable: brown live, blue neutral. The bare earth conductor of twin-and-earth cable is sleeved green-yellow.'],
  ['UK before 2004, three-phase', 'Red', 'Yellow', 'Blue', 'Black', 'Green-yellow', 'Single-phase was red live and black neutral. Blue was a phase colour here but is the neutral now, so check an old installation before touching a blue wire. Earth was plain green in older cables.'],
  ['United States, 120/208 V three-phase', 'Black', 'Red', 'Blue', 'White', 'Green or bare', 'Common practice. The NEC does not set phase colours, but it requires a white or grey neutral and a green, green-yellow or bare earth wire.'],
  ['United States, 277/480 V three-phase', 'Brown', 'Orange', 'Yellow', 'Grey', 'Green or bare', 'Common practice. The neutral is usually grey, to tell it from the white neutral of 120/208 V systems. The high leg of a four-wire delta system must be marked orange.'],
  ['United States, 120/240 V single-phase', 'Black', 'Red', '—', 'White', 'Green or bare', 'Two hot wires: 120 V from each to neutral and 240 V between them. Black and red are common practice, not a rule.'],
  ['Canada, three-phase', 'Red', 'Black', 'Blue', 'White or grey', 'Green or bare', 'Canadian Electrical Code. The phase colours and their order differ from US practice.'],
  ['Flexible cords and plug wiring, current', 'Brown (live)', '—', '—', 'Blue', 'Green-yellow', 'Appliance cords and plugs in the IEC colours (UK flex has used them since the early 1970s).'],
  ['Flexible cords and plug wiring, older', 'Red (live)', '—', '—', 'Black', 'Green', 'Older cords and appliances (UK before about 1970). Still found on some cords and appliances elsewhere, so check before assuming.'],
  ['DC power circuits, IEC colours', 'Positive (L+): brown', 'Negative (L−): grey', '—', 'Mid-wire or earthed pole (M): blue', 'Green-yellow', 'Two-wire unearthed circuit: L+ brown and L− grey. If one pole is earthed, that pole is blue.'],
  ['DC, common practice (solar, battery, vehicle)', 'Positive: red', 'Negative: black', '—', '—', 'Green-yellow or green', 'A habit, not a statutory code. Follow the polarity marking on the cable and the equipment manual.'],
];
