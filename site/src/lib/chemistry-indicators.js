// pH of common substances and the colours of acid-base indicators. Pure data, no DOM.
// NCERT Science Class 7 ch. 5 and Class 10 ch. 2, CISCE Class 8-10 chemistry; indicator ranges are the usual textbook transition ranges.
// Values are typical: real samples vary with brand, concentration, temperature and age.

const NONE = '—';

// item, type, transition range, colour below the range (acid), colour above the range (base), note
const INDICATORS = [
  ['Blue litmus', 'Indicator', '4.5–8.3', 'Turns red', 'Stays blue', 'Tests for an acid; litmus solution is purple when neutral'],
  ['Red litmus', 'Indicator', '4.5–8.3', 'Stays red', 'Turns blue', 'Tests for a base'],
  ['Phenolphthalein', 'Indicator', '8.2–10.0', 'Colourless', 'Pink', 'Fades again above about pH 12; suits titrations of weak acids with strong bases'],
  ['Methyl orange', 'Indicator', '3.1–4.4', 'Red', 'Yellow', 'Orange in between; suits titrations of weak bases with strong acids'],
  ['Methyl red', 'Indicator', '4.4–6.2', 'Red', 'Yellow', 'Orange in between'],
  ['Bromothymol blue', 'Indicator', '6.0–7.6', 'Yellow', 'Blue', 'Green when neutral, near pH 7'],
  ['Bromocresol green', 'Indicator', '3.8–5.4', 'Yellow', 'Blue', 'Green in between'],
  ['Bromophenol blue', 'Indicator', '3.0–4.6', 'Yellow', 'Blue', 'Green in between'],
  ['Phenol red', 'Indicator', '6.8–8.4', 'Yellow', 'Red', 'Orange in between; used in swimming-pool test kits'],
  ['Thymol blue', 'Indicator', '1.2–2.8', 'Red', 'Yellow', 'Changes again from yellow to blue between pH 8.0 and 9.6'],
  ['Thymolphthalein', 'Indicator', '9.3–10.5', 'Colourless', 'Blue', 'For titrations that end at a high pH'],
  ['Congo red', 'Indicator', '3.0–5.0', 'Blue-violet', 'Red', 'One of the oldest synthetic indicators'],
  ['Turmeric (haldi)', 'Natural indicator', 'about 7.4–8.6', 'Yellow', 'Reddish-brown', 'Turmeric paper or a stain turns red with soap or lime water'],
  ['China rose (hibiscus) petals', 'Natural indicator', NONE, 'Dark pink (magenta)', 'Green', 'NCERT Class 10 activity; the change is gradual, not sharp'],
  ['Red cabbage extract', 'Natural indicator', 'about 1–13', 'Red to pink', 'Blue, then green and yellow in strong base', 'Purple when neutral; many colours over the whole scale'],
  ['Onion', 'Olfactory indicator', NONE, 'Smell stays', 'Smell is lost', 'Chopped onion on cloth strips; the smell fades in sodium hydroxide'],
  ['Vanilla essence', 'Olfactory indicator', NONE, 'Smell stays', 'Smell is lost', 'The sweet smell fades in sodium hydroxide'],
];

// Universal indicator colour for each integer pH, as on the usual school chart (brands differ slightly).
const BANDS = [
  { colour: 'red', max: 2, range: '0–2', nature: 'Strongly acidic', note: 'Strong acids, battery acid, gastric juice, lemon juice' },
  { colour: 'orange', max: 4, range: '3–4', nature: 'Acidic', note: 'Vinegar, cola, orange juice, tomato juice' },
  { colour: 'yellow', max: 6, range: '5–6', nature: 'Weakly acidic', note: 'Coffee, rain water, urine' },
  { colour: 'green', max: 7, range: '7', nature: NONE, note: 'Neutral: pure water; blood and milk are nearly neutral' },
  { colour: 'blue', max: 9, range: '8–9', nature: 'Weakly basic', note: 'Sea water, baking soda solution, toothpaste' },
  { colour: 'indigo', max: 11, range: '10–11', nature: 'Basic', note: 'Soap solution, milk of magnesia, washing soda solution' },
  { colour: 'violet', max: 14, range: '12–14', nature: 'Strongly basic', note: 'Violet or purple: bleach, lime water, sodium hydroxide solution' },
];

/** Colour of universal indicator at a pH, from the nearest whole pH. */
export const universalColour = (ph) => {
  const whole = Math.round(ph);
  return BANDS.find((b) => whole <= b.max).colour;
};

const bandRows = BANDS.map((b) => [
  `Universal indicator, ${b.colour} band`, 'Universal indicator', b.range,
  b.max < 7 ? b.nature : NONE, b.max > 7 ? b.nature : NONE, b.note,
]);

// item, type, pH as written, pH used for the colours, note
const SUBSTANCES = [
  ['Hydrochloric acid, 1 mol/L', 'Strong acid or base', '0', 0, 'A strong acid is fully ionised, so pH = −log₁₀ of its concentration'],
  ['Hydrochloric acid, 0.1 mol/L', 'Strong acid or base', '1', 1, 'Ten times more dilute, one pH unit higher'],
  ['Gastric juice', 'Common substance', '1.5–2', 1.75, 'Hydrochloric acid made by the stomach; antacids neutralise the excess'],
  ['Lemon juice', 'Common substance', '2.0–2.6', 2.3, 'Citric acid'],
  ['Cola drink', 'Common substance', 'about 2.5', 2.5, 'Phosphoric and carbonic acids; sours the mouth and attacks tooth enamel'],
  ['Vinegar', 'Common substance', '2.4–3.4', 2.9, 'About 5% acetic acid'],
  ['Acetic acid, 0.1 mol/L', 'Weak acid or base', '2.9', 2.9, 'A weak acid is only slightly ionised, so it is far less acidic than 0.1 mol/L HCl'],
  ['Orange juice', 'Common substance', '3.3–4.2', 3.75, 'Citric acid'],
  ['Tomato juice', 'Common substance', '4.0–4.6', 4.3, 'Citric and malic acids'],
  ['Curd (dahi)', 'Common substance', '4.0–4.6', 4.3, 'Lactic acid made by bacteria'],
  ['Acid rain', 'Common substance', 'below 5.6', 5, 'Dissolved SO₂ and nitrogen oxides lower the pH below that of normal rain'],
  ['Black coffee', 'Common substance', 'about 5', 5, 'Weak organic acids'],
  ['Human skin', 'Common substance', 'about 5.5', 5.5, 'Slightly acidic surface that discourages germs'],
  ['Normal rain water', 'Common substance', 'about 5.6', 5.6, 'Dissolved carbon dioxide forms carbonic acid'],
  ['Urine', 'Common substance', 'about 6', 6, 'Varies with diet, between about 4.5 and 8'],
  ['Milk', 'Common substance', '6.4–6.8', 6.6, 'Turns more acidic as it sours'],
  ['Saliva', 'Common substance', '6.2–7.4', 6.8, 'Slightly acidic to neutral'],
  ['Pure water', 'Common substance', '7.0', 7, 'At 25 °C; pure water is neutral at every temperature but its pH is 6.1 at 100 °C'],
  ['Blood', 'Common substance', '7.35–7.45', 7.4, 'Held almost constant by buffers; a change of 0.4 is serious'],
  ['Sea water', 'Common substance', 'about 8.1', 8.1, 'Slightly basic from dissolved carbonates'],
  ['Baking soda solution', 'Common substance', 'about 8.3', 8.3, 'Sodium hydrogencarbonate is a weak base; the 0.1 mol/L value'],
  ['Toothpaste', 'Common substance', '8–9', 8.5, 'Mildly basic to neutralise the acids of the mouth'],
  ['Soap solution', 'Common substance', '9–10', 9.5, 'Soap is the salt of a weak acid and a strong base'],
  ['Milk of magnesia', 'Common substance', 'about 10.5', 10.5, 'Magnesium hydroxide, an antacid'],
  ['Ammonia solution, 0.1 mol/L', 'Weak acid or base', '11.1', 11.1, 'A weak base; household ammonia cleaner is stronger, about pH 11–12'],
  ['Washing soda solution', 'Common substance', '11–11.6', 11.3, 'Sodium carbonate; the 0.1 mol/L value is about 11.6'],
  ['Household ammonia', 'Common substance', '11–12', 11.5, 'Cleaning solution; irritating to eyes and lungs'],
  ['Bleach', 'Common substance', '11–13', 12, 'Sodium hypochlorite solution; corrosive and toxic if mixed with acids'],
  ['Lime water', 'Common substance', 'about 12.4', 12.4, 'Saturated calcium hydroxide solution at 25 °C'],
  ['Sodium hydroxide, 0.1 mol/L', 'Strong acid or base', '13', 13, 'A strong base; handle with care, it burns skin'],
  ['Sodium hydroxide, 1 mol/L', 'Strong acid or base', '14', 14, 'A strong base; the scale runs beyond 0 to 14 for stronger solutions'],
];

const substanceRow = ([item, type, text, ph, note]) => {
  const uic = `universal indicator ${universalColour(ph)}`;
  const litmus = ph < 6.5 ? `${ph < 4.5 ? 'Turns' : 'Turns slightly'} blue litmus red` : ph > 7.5 ? `${ph > 8.3 ? 'Turns' : 'Turns slightly'} red litmus blue` : null;
  return [item, type, text, ph < 6.5 ? `${litmus}; ${uic}` : NONE, ph > 7.5 ? `${litmus}; ${uic}` : NONE, litmus ? note : `Neutral or nearly neutral: little change in litmus; ${uic}. ${note}`];
};

export const ACID_BASE_ROWS = [...INDICATORS, ...bandRows, ...SUBSTANCES.map(substanceRow)];
