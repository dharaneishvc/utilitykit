// Reactivity series of metals and displacement reactions (NCERT Class 10 ch 3, activities 3.9 to 3.12). Pure: no DOM.

import { CATION_BY_ID, ANION_BY_ID, makeIon, crissCross, pretty } from './chemistry-ions.js';
import { balance } from './chemistry-formula.js';

const gold = makeIon('Au3', 'Au', 'gold(III)', 3);

// symbol, name, ion in its salts, colour of the ion in water, what the free metal looks like, cold water, steam, dilute acid, usual extraction.
const metal = (symbol, name, ion, colour, deposit, ...rest) => ({ symbol, name, ion, colour, deposit, rest });
const none = 'No reaction';

/** Most to least reactive, as in NCERT Class 10: K > Na > Ca > Mg > Al > Zn > Fe > Pb > (H) > Cu > Hg > Ag > Au. */
export const METALS = [
  metal('K', 'Potassium', CATION_BY_ID.K, 'colourless', null, 'Violent: hydrogen burns with a lilac flame, KOH forms', 'Explosive', 'Explosive: not safe to try', 'Electrolysis of molten KCl'),
  metal('Na', 'Sodium', CATION_BY_ID.Na, 'colourless', null, 'Violent: hydrogen catches fire, NaOH forms', 'Explosive', 'Explosive: not safe to try', 'Electrolysis of molten NaCl'),
  metal('Ca', 'Calcium', CATION_BY_ID.Ca, 'colourless', null, 'Reacts: hydrogen bubbles make the metal float, Ca(OH)₂ forms', 'Vigorous', 'Vigorous: CaCl₂ + H₂', 'Electrolysis of molten CaCl₂'),
  metal('Mg', 'Magnesium', CATION_BY_ID.Mg, 'colourless', 'grey magnesium', 'No reaction in cold water; reacts with hot water: Mg(OH)₂ + H₂', 'Burns with a dazzling white flame: MgO + H₂', 'Vigorous: MgCl₂ + H₂', 'Electrolysis of molten MgCl₂'),
  metal('Al', 'Aluminium', CATION_BY_ID.Al, 'colourless', 'grey aluminium', 'No reaction (the oxide layer protects it)', 'Reacts: Al₂O₃ + H₂', 'Reacts, slowly at first: AlCl₃ + H₂', 'Electrolysis of molten alumina (Al₂O₃) with cryolite'),
  metal('Zn', 'Zinc', CATION_BY_ID.Zn, 'colourless', 'grey zinc', none, 'Reacts: ZnO + H₂', 'Moderate: ZnCl₂ + H₂', 'Roast the ore to ZnO, then reduce with carbon'),
  metal('Fe', 'Iron', CATION_BY_ID.Fe2, 'pale green', 'dark grey iron', none, 'Reacts: Fe₃O₄ + H₂', 'Slow: FeCl₂ + H₂', 'Reduce the oxide with carbon (blast furnace)'),
  metal('Pb', 'Lead', CATION_BY_ID.Pb, 'colourless', 'grey lead (feathery crystals)', none, none, 'Very slow: a coat of PbCl₂ or PbSO₄ forms', 'Roast galena (PbS) to PbO, then reduce with carbon'),
  metal('Cu', 'Copper', CATION_BY_ID.Cu2, 'blue', 'reddish-brown copper', none, none, 'No reaction with dilute HCl or H₂SO₄', 'Heat Cu₂S in air (self-reduction)'),
  metal('Hg', 'Mercury', CATION_BY_ID.Hg, 'colourless', 'silvery droplets of mercury', none, none, none, 'Roast cinnabar (HgS) to HgO, then heat the HgO'),
  metal('Ag', 'Silver', CATION_BY_ID.Ag, 'colourless', 'shiny silver crystals', none, none, none, 'Found free (native); also from Ag₂S ore'),
  metal('Au', 'Gold', gold, 'yellow', 'fine gold-coloured powder', none, none, none, 'Found free (native)'),
];
export const METAL_BY_SYMBOL = Object.fromEntries(METALS.map((m) => [m.symbol, m]));

/** Rows of the series table, with hydrogen between lead and copper as the reference point. */
export function seriesRows() {
  const rows = METALS.map((m, i) => [i + 1, m.name, m.symbol, ...m.rest]);
  rows.splice(METALS.findIndex((m) => m.symbol === 'Cu'), 0, ['', 'Hydrogen (reference, not a metal)', '(H)', '—', '—', '—', '—']);
  return rows;
}

// Metals that react with cold water, so they cannot be used in a salt solution.
const WATER_FIRST = new Set(['K', 'Na', 'Ca']);
// Salts that are insoluble or only slightly soluble in water (metal | anion id).
const POOR_SOLUBILITY = { 'Ag|Cl': 'insoluble', 'Pb|SO4': 'insoluble', 'Pb|Cl': 'only sparingly soluble', 'Ag|SO4': 'only slightly soluble', 'Ca|SO4': 'only slightly soluble' };

const ordinal = (n) => (n === 1 ? '1st' : n === 2 ? '2nd' : n === 3 ? '3rd' : `${n}th`);
const term = (coef, formula) => `${coef > 1 ? coef : ''}${pretty(formula)}`;
const lower = (m) => m.name.toLowerCase();
const rank = (m) => `${m.symbol} is ${ordinal(METALS.indexOf(m) + 1)}`;

/** What happens to the colour of the solution of B's salt when A takes its place. */
const colourChange = (from, to) => (from === to ? `The solution stays ${from}` : `The ${from} solution ${to === 'colourless' ? 'fades to colourless' : `turns ${to}`}`);

/**
 * Does metal `a` displace metal `b` from its salt with `anionId`? Returns the verdict, equations, observation and cautions.
 * A reacts when it is above B in the series; K, Na and Ca react with the water of the solution first.
 */
export function displacement(aSymbol, bSymbol, anionId) {
  const a = METAL_BY_SYMBOL[aSymbol];
  const b = METAL_BY_SYMBOL[bSymbol];
  const anion = ANION_BY_ID[anionId];
  const saltB = crissCross(b.ion, anion);
  const saltA = crissCross(a.ion, anion);
  const same = a === b;
  const reacts = METALS.indexOf(a) < METALS.indexOf(b);
  const waterFirst = reacts && WATER_FIRST.has(a.symbol);
  const result = {
    same, reacts, waterFirst,
    verdict: !reacts ? 'No' : waterFirst ? 'Yes, but the metal reacts with water first' : 'Yes',
    reason: same ? 'the same metal on both sides, so there is nothing to displace'
      : reacts ? `${a.name} is above ${b.name} in the reactivity series`
        : `${a.name} is below ${b.name} in the reactivity series, so it cannot push it out of its salt`,
    order: `${same ? rank(a) : `${rank(a)} and ${rank(b)}`} of 12 (K is the most reactive)`,
    cautions: [],
  };
  if (!reacts) {
    result.equation = `${pretty(a.symbol)} + ${saltB.text} → no reaction`;
    result.word = `${lower(a)} + ${saltB.name} → no reaction`;
    result.observation = 'No visible change: no reaction takes place';
    if (WATER_FIRST.has(a.symbol)) result.cautions.push(`${a.name} would still react with the water of the solution`);
    return result;
  }
  const { coefs } = balance(`${a.symbol} + ${saltB.formula} = ${saltA.formula} + ${b.symbol}`);
  result.equation = `${term(coefs[0], a.symbol)} + ${term(coefs[1], saltB.formula)} → ${term(coefs[2], saltA.formula)} + ${term(coefs[3], b.symbol)}`;
  result.word = `${lower(a)} + ${saltB.name} → ${saltA.name} + ${lower(b)}`;
  if (waterFirst) {
    const hydroxide = crissCross(a.ion, ANION_BY_ID.OH).formula;
    const w = balance(`${a.symbol} + H2O = ${hydroxide} + H2`).coefs;
    result.water = `${term(w[0], a.symbol)} + ${term(w[1], 'H2O')} → ${term(w[2], hydroxide)} + ${term(w[3], 'H2')}`;
    result.observation = `${a.name} fizzes in the water and gives off hydrogen, so the salt metal is not cleanly displaced`;
  } else {
    result.observation = `${colourChange(b.colour, a.colour)}; a deposit of ${b.deposit} forms on the ${lower(a)}`;
  }
  for (const [metalSym, which, salt] of [[b.symbol, 0, saltB], [a.symbol, 1, saltA]]) {
    const poor = POOR_SOLUBILITY[`${metalSym}|${anionId}`];
    if (poor) result.cautions.push(`${salt.text} is ${poor} in water${which ? ': it coats the metal and slows the reaction' : ', so a useful solution cannot be made; use the nitrate'}`);
  }
  if (b.symbol === 'Au' && anionId !== 'Cl') result.cautions.push('Gold(III) sulphate and nitrate are not common reagents; gold salts are usually the chloride');
  return result;
}
