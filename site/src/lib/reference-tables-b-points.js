// Melting and boiling points of common substances at 1 atm (rounded handbook values). Static data; the kelvin columns and the
// state at 25 °C are derived when the rows are built, so they cannot disagree with the degrees Celsius.

export const POINT_HEAD = ['Substance', 'Kind', 'State at 25 °C', 'Melting point (°C)', 'Boiling point (°C)', 'Melting point (K)', 'Boiling point (K)', 'Note'];

const METAL = 'Element (metal)';
const NONMETAL = 'Element (non-metal)';
const COMPOUND = 'Compound';

// { n: substance, kind, mp: melting °C, bp: boiling °C, sub: sublimation °C, state, note }.
// A missing mp or bp means there is none at 1 atm: the note says why (the substance sublimes or decomposes first).
const SUBSTANCES = [
  { n: 'Lithium', kind: METAL, mp: 180.5, bp: 1342 },
  { n: 'Sodium', kind: METAL, mp: 97.8, bp: 883 },
  { n: 'Potassium', kind: METAL, mp: 63.4, bp: 759 },
  { n: 'Magnesium', kind: METAL, mp: 650, bp: 1090 },
  { n: 'Calcium', kind: METAL, mp: 842, bp: 1484 },
  { n: 'Aluminium', kind: METAL, mp: 660.3, bp: 2519 },
  { n: 'Titanium', kind: METAL, mp: 1668, bp: 3287 },
  { n: 'Chromium', kind: METAL, mp: 1907, bp: 2671 },
  { n: 'Iron', kind: METAL, mp: 1538, bp: 2862 },
  { n: 'Nickel', kind: METAL, mp: 1455, bp: 2913 },
  { n: 'Copper', kind: METAL, mp: 1085, bp: 2562 },
  { n: 'Zinc', kind: METAL, mp: 419.5, bp: 907 },
  { n: 'Silver', kind: METAL, mp: 961.8, bp: 2162 },
  { n: 'Tin', kind: METAL, mp: 231.9, bp: 2602 },
  { n: 'Gold', kind: METAL, mp: 1064, bp: 2856 },
  { n: 'Platinum', kind: METAL, mp: 1768, bp: 3825 },
  { n: 'Mercury', kind: METAL, mp: -38.8, bp: 356.7, note: 'The only common metal that is liquid at room temperature' },
  { n: 'Lead', kind: METAL, mp: 327.5, bp: 1749 },
  { n: 'Tungsten', kind: METAL, mp: 3422, bp: 5555, note: 'Highest melting point of any metal' },
  { n: 'Hydrogen', kind: NONMETAL, mp: -259.2, bp: -252.9 },
  { n: 'Helium', kind: NONMETAL, bp: -268.9, note: 'Does not freeze at 1 atm; it solidifies only above about 25 atm' },
  { n: 'Nitrogen', kind: NONMETAL, mp: -210, bp: -195.8 },
  { n: 'Oxygen', kind: NONMETAL, mp: -218.8, bp: -183 },
  { n: 'Fluorine', kind: NONMETAL, mp: -219.7, bp: -188.1 },
  { n: 'Neon', kind: NONMETAL, mp: -248.6, bp: -246.1 },
  { n: 'Chlorine', kind: NONMETAL, mp: -101.5, bp: -34 },
  { n: 'Argon', kind: NONMETAL, mp: -189.4, bp: -185.8 },
  { n: 'Bromine', kind: NONMETAL, mp: -7.2, bp: 58.8, note: 'The only liquid non-metal at room temperature' },
  { n: 'Iodine', kind: NONMETAL, mp: 113.7, bp: 184.3, note: 'Sublimes easily on gentle warming' },
  { n: 'Sulphur', kind: NONMETAL, mp: 115.2, bp: 444.7 },
  { n: 'Phosphorus (white)', kind: NONMETAL, mp: 44.2, bp: 280.5 },
  { n: 'Silicon', kind: 'Element (metalloid)', mp: 1414, bp: 3265 },
  { n: 'Carbon (graphite)', kind: NONMETAL, sub: 3642, note: 'Sublimes at 1 atm; it melts only under very high pressure' },
  { n: 'Water', kind: COMPOUND, mp: 0, bp: 100 },
  { n: 'Hydrogen peroxide', kind: COMPOUND, mp: -0.4, bp: 150.2, note: 'Pure H₂O₂; it decomposes slowly and is sold as a dilute solution' },
  { n: 'Ammonia', kind: COMPOUND, mp: -77.7, bp: -33.3 },
  { n: 'Methane', kind: COMPOUND, mp: -182.5, bp: -161.5 },
  { n: 'Ethane', kind: COMPOUND, mp: -182.8, bp: -88.6 },
  { n: 'Propane', kind: COMPOUND, mp: -187.7, bp: -42.1 },
  { n: 'Butane', kind: COMPOUND, mp: -138.4, bp: -0.5 },
  { n: 'Carbon monoxide', kind: COMPOUND, mp: -205, bp: -191.5 },
  { n: 'Carbon dioxide', kind: COMPOUND, sub: -78.5, note: 'Sublimes at 1 atm (dry ice); it melts only above about 5 atm' },
  { n: 'Methanol', kind: COMPOUND, mp: -97.6, bp: 64.7 },
  { n: 'Ethanol', kind: COMPOUND, mp: -114.1, bp: 78.4 },
  { n: 'Acetone', kind: COMPOUND, mp: -94.7, bp: 56.1 },
  { n: 'Diethyl ether', kind: COMPOUND, mp: -116.3, bp: 34.6 },
  { n: 'Chloroform', kind: COMPOUND, mp: -63.5, bp: 61.2 },
  { n: 'Hexane', kind: COMPOUND, mp: -95.3, bp: 68.7 },
  { n: 'Benzene', kind: COMPOUND, mp: 5.5, bp: 80.1 },
  { n: 'Toluene', kind: COMPOUND, mp: -95, bp: 110.6 },
  { n: 'Acetic acid (glacial)', kind: COMPOUND, mp: 16.6, bp: 117.9, note: 'Freezes into ice-like crystals on a cool day' },
  { n: 'Glycerol', kind: COMPOUND, mp: 17.8, bp: 290, note: 'Decomposes slightly near its boiling point' },
  { n: 'Naphthalene', kind: COMPOUND, mp: 80.3, bp: 218, note: 'Mothballs; it sublimes slowly at room temperature' },
  { n: 'Sodium chloride (common salt)', kind: COMPOUND, mp: 801, bp: 1413 },
  { n: 'Sodium hydroxide', kind: COMPOUND, mp: 318, bp: 1388 },
  { n: 'Silicon dioxide (quartz)', kind: COMPOUND, mp: 1713, bp: 2950 },
  { n: 'Aluminium oxide (alumina)', kind: COMPOUND, mp: 2072, bp: 2977 },
  { n: 'Calcium carbonate (limestone)', kind: COMPOUND, state: 'Solid', note: 'Decomposes on strong heating (about 825 °C or more) into lime and carbon dioxide, so it has no melting or boiling point' },
  { n: 'Sucrose (table sugar)', kind: COMPOUND, state: 'Solid', note: 'Decomposes (caramelises) at about 186 °C before it can boil' },
  { n: 'Paraffin wax', kind: 'Mixture', state: 'Solid', note: 'Melts over a range of about 46 to 68 °C, depending on the grade; it boils above 300 °C' },
];

const kelvin = (c) => Math.round((c + 273.15) * 100) / 100;

/** State of the substance at 25 °C and 1 atm from its points: a gas if it boils or sublimes at or below 25 °C. */
export function stateAt25({ mp, bp, sub, state }) {
  if (state) return state;
  if (sub != null) return sub <= 25 ? 'Gas' : 'Solid';
  if (bp != null && bp <= 25) return 'Gas';
  return mp != null && mp > 25 ? 'Solid' : 'Liquid';
}

export const POINTS = SUBSTANCES.map((s) => {
  const mark = (c) => (s.sub != null ? `${c} (sublimes)` : c);
  const boil = s.sub ?? s.bp;
  return [
    s.n, s.kind, stateAt25(s),
    s.mp ?? '—',
    boil == null ? '—' : mark(boil),
    s.mp == null ? '—' : kelvin(s.mp),
    boil == null ? '—' : mark(kelvin(boil)),
    s.note ?? '',
  ];
});
