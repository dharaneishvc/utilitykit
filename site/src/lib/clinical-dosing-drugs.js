// Dose arithmetic behind the infusion, dose-volume and local anaesthetic tools. Pure: no DOM access.
import { fail } from '../core/kit.js';

/** An input that only some modes use: blank is a user error when the mode needs it. */
export const need = (value, what) => value ?? fail(`Enter ${what}`);

/** Round to `p` significant digits so results stay readable at any magnitude. */
export const sig = (x, p = 4) => Number(x.toPrecision(p));

const MASS_STEPS = [['g', 1e6], ['mg', 1e3], ['mcg', 1]];

/** Micrograms as a readable [value, unit] pair: 20800 → [20.8, 'mg']. */
export function scaleMass(mcg) {
  const [unit, base] = MASS_STEPS.find(([, b]) => mcg >= b) ?? MASS_STEPS[2];
  return [sig(mcg / base), unit];
}

const pad = (n) => String(n).padStart(2, '0');

/** 19.1 → "19 h 6 min"; 0.75 → "45 min"; 50 → "2 d 2 h". */
export function hoursText(hours) {
  const min = Math.round(hours * 60);
  if (min < 60) return `${min} min`;
  const [d, h, m] = [Math.floor(min / 1440), Math.floor((min % 1440) / 60), min % 60];
  if (d) return `${d} d ${h} h`;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** Clock time "HH:MM" after `hours` from `start` ("HH:MM"), with the number of days added: "03:07 (+1 day)". */
export function clockAfter(start, hours) {
  const [h, m] = start.split(':').map(Number);
  const total = Math.round(h * 60 + m + hours * 60);
  const days = Math.floor(total / 1440);
  const t = ((total % 1440) + 1440) % 1440;
  return `${pad(Math.floor(t / 60))}:${pad(t % 60)}${days ? ` (+${days} day${days > 1 ? 's' : ''})` : ''}`;
}

// ---- Infusion pump rate ----

// Micrograms (mass) or units per labelled unit: the base for mass is the microgram.
export const AMOUNT_UNITS = { mg: { kind: 'mass', base: 1000 }, mcg: { kind: 'mass', base: 1 }, g: { kind: 'mass', base: 1e6 }, units: { kind: 'units', base: 1 } };

export const DOSE_UNITS = {
  'mcg/kg/min': { kind: 'mass', base: 1, kg: true, min: true },
  'mcg/min': { kind: 'mass', base: 1, min: true },
  'mcg/kg/h': { kind: 'mass', base: 1, kg: true },
  'mg/kg/h': { kind: 'mass', base: 1000, kg: true },
  'mg/min': { kind: 'mass', base: 1000, min: true },
  'mg/h': { kind: 'mass', base: 1000 },
  'g/h': { kind: 'mass', base: 1e6 },
  'units/kg/h': { kind: 'units', base: 1, kg: true },
  'units/min': { kind: 'units', base: 1, min: true },
  'units/h': { kind: 'units', base: 1 },
  'mU/min': { kind: 'units', base: 0.001, min: true },
};

const KIND_NAME = { mass: 'mg, mcg or g', units: 'units' };

/** Base units per hour delivered by one unit of the dose (per kg and per minute folded in). */
const hourly = (u, wt) => u.base * (u.kg ? wt : 1) * (u.min ? 60 : 1);

export const MAX_PUMP_RATE = 1000; // mL/h
export const MIN_PUMP_RATE = 0.01; // mL/h

/**
 * Pump rate, dose and bag life for a drug in a bag.
 * mode 'rate': dose → rate; 'dose': rate → dose; 'last': bag life at a given rate.
 * Concentration and the hourly amount are in mcg (mass) or units, as `kind` says.
 */
export function infusion({ mode, amount, aunit, vol, wt, dose, dunit, rate }) {
  const a = AMOUNT_UNITS[aunit];
  const u = DOSE_UNITS[dunit];
  if (a.kind !== u.kind) fail(`A dose in ${dunit} needs the drug amount in ${KIND_NAME[u.kind]}, not ${aunit}. Change the amount unit or the dose unit.`);
  if (u.kg) need(wt, 'the patient weight (this dose is per kg)');
  const conc = (amount * a.base) / vol;
  const mlh = mode === 'rate' ? (need(dose, 'the dose') * hourly(u, wt)) / conc : need(rate, 'the pump rate');
  if (mlh > MAX_PUMP_RATE) fail(`This works out to ${Math.round(mlh).toLocaleString('en-IN')} mL/h, more than a drug infusion pump delivers (${MAX_PUMP_RATE} mL/h). Check the dose, its unit and the bag strength.`);
  if (mlh < MIN_PUMP_RATE) fail(`This works out to under ${MIN_PUMP_RATE} mL/h, too slow for any pump. Check the dose, its unit and the bag strength, or use a more dilute bag.`);
  const perHour = mlh * conc;
  return { conc, mlh, perHour, dose: perHour / hourly(u, wt), hours: vol / mlh, kind: u.kind };
}

// ---- Dose, volume and strength ----

const DRUG_UNITS = { mcg: { kind: 'mass', base: 1 }, mg: { kind: 'mass', base: 1000 }, g: { kind: 'mass', base: 1e6 }, units: { kind: 'units', base: 1 }, mEq: { kind: 'mEq', base: 1 } };

/** Convert an amount between two drug units of the same kind (mass, units or mEq). */
export function convertDrugUnit(x, from, to) {
  const [a, b] = [DRUG_UNITS[from], DRUG_UNITS[to]];
  if (a.kind !== b.kind) fail(`${from} cannot be converted to ${to}: the order and the stock must use the same kind of unit (mg, mcg and g interconvert; units and mEq stand alone).`);
  return (x * a.base) / b.base;
}

/** Desired over have times quantity: how much of the stock (mL or tablets) holds the ordered dose. */
export const desiredOverHave = ({ ordered, ounit, have, hunit, per }) => (convertDrugUnit(ordered, ounit, hunit) / have) * per;

/** Powder vial (`vial` in `vunit`) made up with diluent: concentration per mL, volume to draw and doses per vial. `final` blank means the diluent added. */
export function reconstitution({ vial, vunit, added, final, ordered, ounit }) {
  const finalVol = final ?? added;
  if (!(finalVol > 0)) fail('Enter the final volume after reconstitution, or the diluent added');
  if (finalVol < added) fail('The final volume cannot be less than the diluent added');
  const conc = vial / finalVol;
  const dose = convertDrugUnit(ordered, ounit, vunit);
  return { conc, draw: dose / conc, doses: vial / dose, displacement: finalVol - added, finalVol, assumed: final == null };
}

/** Ratio strength 1 : x means 1 g in x mL. */
export const ratioStrength = (x) => ({ pct: 100 / x, mgPerMl: 1000 / x, mcgPerMl: 1e6 / x });

// ---- Local anaesthetics ----

// Strength %, maximum mg/kg, absolute ceiling in mg and the epinephrine dilution (1 : x) of each preset (Malamed, Handbook of Local Anesthesia).
export const ANAESTHETICS = {
  'lido-epi': { name: 'Lidocaine 2% with epinephrine 1:100,000', pct: 2, mgkg: 7, cap: 500, epi: 100000 },
  lido: { name: 'Lidocaine 2% plain', pct: 2, mgkg: 4.4, cap: 300 },
  'artic-epi': { name: 'Articaine 4% with epinephrine 1:100,000', pct: 4, mgkg: 7, cap: 500, epi: 100000 },
  mepi: { name: 'Mepivacaine 3% plain', pct: 3, mgkg: 6.6, cap: 400 },
  prilo: { name: 'Prilocaine 4% plain', pct: 4, mgkg: 8, cap: 600 },
  'bupi-epi': { name: 'Bupivacaine 0.5% with epinephrine 1:200,000', pct: 0.5, mgkg: 1.3, cap: 90, epi: 200000 },
};

/** Maximum dose, cartridges and the epinephrine limit; `epi` is the dilution x of 1 : x (or 0 for none). */
export function localAnaesthetic({ pct, mgkg, cap, wt, cart, epi, epimax }) {
  const mgPerMl = pct * 10;
  const mgPerCart = mgPerMl * cart;
  const byWeight = mgkg * wt;
  const maxMg = Math.min(byWeight, cap);
  const epiPerCart = epi ? (1000 / epi) * cart : 0;
  const cartsByDose = maxMg / mgPerCart;
  const cartsByEpi = epiPerCart ? epimax / epiPerCart : Infinity;
  const carts = Math.min(cartsByDose, cartsByEpi);
  const limit = cartsByEpi < cartsByDose ? 'Epinephrine ceiling' : byWeight > cap ? 'Absolute ceiling (mg)' : 'Weight (mg/kg)';
  return { mgPerMl, mgPerCart, byWeight, maxMg, maxMl: maxMg / mgPerMl, epiPerCart, cartsByDose, cartsByEpi, carts, whole: Math.floor(carts + 1e-9), limit };
}
