// Gestation and incubation dates, live weight from girth and dairy yield calculations. Pure: no DOM access.

import { fail, round } from '../core/kit.js';
import { addDays } from './agriculture-dates.js';

// ---------- gestation and incubation ----------

/** [label, birth event, typical length in days, usual low, usual high]; the range is left out where the texts give none. */
export const SPECIES = {
  cow: ['Cow', 'calving', 283, 279, 290],
  buffalo: ['Buffalo', 'calving', 310, 300, 320],
  goat: ['Goat', 'kidding', 150, 145, 155],
  sheep: ['Sheep', 'lambing', 147, 144, 152],
  pig: ['Pig (sow)', 'farrowing', 114, 111, 117],
  mare: ['Horse (mare)', 'foaling', 340, 320, 360],
  donkey: ['Donkey', 'foaling', 365],
  camel: ['Camel', 'calving', 390],
  dog: ['Dog (bitch)', 'whelping', 63, 58, 68],
  cat: ['Cat (queen)', 'kittening', 65, 63, 67],
  rabbit: ['Rabbit (doe)', 'kindling', 31],
  chicken: ['Chicken egg', 'hatching', 21],
  duck: ['Duck egg', 'hatching', 28],
  muscovy: ['Muscovy duck egg', 'hatching', 35],
  goose: ['Goose egg', 'hatching', 30],
  turkey: ['Turkey egg', 'hatching', 28],
  quail: ['Japanese quail egg', 'hatching', 18, 17, 18],
  guinea: ['Guinea fowl egg', 'hatching', 28],
};
export const isEgg = (id) => SPECIES[id][1] === 'hatching';

/** Days after service on which a non-pregnant female comes back in heat. */
export const RETURN_TO_HEAT = { cow: [18, 24], buffalo: [18, 24], pig: [18, 24], sheep: [16, 19], goat: [18, 22] };

/** [first day for a diagnosis, method, day on which to confirm]. */
export const PREGNANCY_CHECK = {
  cow: [45, 'rectal palpation', 60], buffalo: [45, 'rectal palpation', 60], goat: [30, 'ultrasound', 60], sheep: [30, 'ultrasound', 60],
  pig: [28, 'ultrasound'], dog: [28, 'ultrasound'],
};

export const CANDLING_DAYS = [7, 14];
export const DRY_PERIOD = 60; // days between drying off a cow or buffalo and calving
export const STEAM_UP_DAYS = [21, 14]; // extra feeding in the last 2–3 weeks
export const STOP_TURNING_BEFORE_HATCH = 3;

/** Key dates from the service or egg-setting date `start` (a UTC Date); `own` replaces the typical length in days. */
export function schedule(id, start, own = null) {
  const [label, event, typical, low, high] = SPECIES[id];
  const length = own ?? typical;
  const at = (n) => addDays(start, n);
  const check = PREGNANCY_CHECK[id];
  const heat = RETURN_TO_HEAT[id];
  const dairy = (id === 'cow' || id === 'buffalo') && length > DRY_PERIOD;
  const egg = isEgg(id);
  return {
    label, event, length, due: at(length),
    range: own == null && low != null ? { low, high, from: at(low), to: at(high) } : null,
    check: check ? { day: check[0], method: check[1], date: at(check[0]), confirm: check[2] ? { day: check[2], date: at(check[2]) } : null } : null,
    heat: heat ? { low: heat[0], high: heat[1], from: at(heat[0]), to: at(heat[1]) } : null,
    dryOff: dairy ? at(length - DRY_PERIOD) : null,
    steamUp: dairy ? { from: at(length - STEAM_UP_DAYS[0]), to: at(length - STEAM_UP_DAYS[1]) } : null,
    candling: egg ? CANDLING_DAYS.filter((d) => d < length).map((day) => ({ day, date: at(day) })) : null,
    stopTurning: egg && length > STOP_TURNING_BEFORE_HATCH ? at(length - STOP_TURNING_BEFORE_HATCH) : null,
  };
}

// ---------- live weight ----------

export const LB_PER_KG = 2.2046226218;
const CM_PER_INCH = 2.54;

// Heart girth and body length (cm) accepted, from a kid to a large bull.
export const GIRTH_CM = [40, 260];
export const LENGTH_CM = [30, 220];

/** A measurement in cm from `x` in cm or inches, kept inside the range `[lo, hi]` cm that the formulas are meant for. */
export function centimetres(x, unit, name, [lo, hi]) {
  const cm = unit === 'in' ? x * CM_PER_INCH : x;
  if (cm < lo || cm > hi) fail(`${name} of ${round(cm, 1)} cm is outside ${lo} to ${hi} cm: check the measurement and the unit`);
  return cm;
}

/** Schaeffer divisors for girth² × length with cm and kg (the same as ÷ 300, or ÷ 400 for pigs, in inches and lb); the sheep and goat figure is the cattle one. */
const SCHAEFFER_DIVISOR = { cattle: 10840, small: 10840, pig: 14400 };

/** Weights (kg) above which an estimate is unusually heavy for the animal, which points to a wrong species or unit. */
export const HEAVY_KG = { cattle: 1500, small: 200, pig: 450 };

/** Live weight (kg) from heart girth and body length in cm. Crevat's formula, 80 × girth³ (m), is for cattle and ignores the length. */
export function liveWeight({ species, method, girth, length, divisor }) {
  if (method === 'crevat') {
    if (species !== 'cattle') fail('Crevat’s formula is for cattle and buffalo only: choose Schaeffer or a custom divisor');
    return 80 * (girth / 100) ** 3;
  }
  return (girth ** 2 * length) / (method === 'custom' ? divisor : SCHAEFFER_DIVISOR[species]);
}

/** The formula behind an estimate, in words. */
export function weightFormula({ species, method, divisor }) {
  if (method === 'crevat') return '80 × girth³, with the girth in m (Crevat)';
  const custom = method === 'custom';
  return `girth² × length ÷ ${custom ? divisor : SCHAEFFER_DIVISOR[species]}, in cm and kg${custom ? '' : ' (Schaeffer)'}`;
}

// ---------- dairy ----------

/** Standardise milk of `fm` % fat to `target` % by adding a stream of `fadd` % fat (skim milk or cream); amounts in kg. */
export function standardise({ milk, fm, target, fadd }) {
  if (fm === target) return { add: 0, final: milk, fat: fm, stream: null, milkParts: 0, addParts: 0 };
  const lower = fm > target;
  if (lower && fadd >= target) fail('To lower the fat, the stream you add must have less fat than the target (skim milk)');
  if (!lower && fadd <= target) fail('To raise the fat, the stream you add must have more fat than the target (cream)');
  const add = (milk * (fm - target)) / (target - fadd);
  return {
    add, final: milk + add, fat: (milk * fm + add * fadd) / (milk + add),
    stream: lower ? 'Skim milk' : 'Cream', milkParts: Math.abs(target - fadd), addParts: Math.abs(fm - target),
  };
}

/** Cream and skim milk from the fat balance, and the butter made from the cream (fat % of milk, skim, cream and butter; loss as % of the cream fat). */
export function creamAndButter({ milk, fm, fs, fc, loss, bf }) {
  if (!(fs < fm && fm < fc)) fail('The fat must rise from skim milk to milk to cream: skim fat below milk fat below cream fat');
  const cream = (milk * (fm - fs)) / (fc - fs);
  const fat = (cream * fc) / 100;
  return { cream, skim: milk - cream, fat, butter: (fat * (1 - loss / 100)) / (bf / 100) };
}

/** Van Slyke cheese yield in kg per 100 kg milk (fat and casein % of milk, fat recovery %, cheese moisture %). */
export function cheeseYield({ fm, casein, frec, moist }) {
  const y = (((frec / 100) * fm + casein - 0.1) * 1.09) / (1 - moist / 100);
  if (!(y > 0)) fail('The fat and casein are too low to make any cheese or paneer');
  return y;
}

/** Overrun % from the weight of a litre of mix and of a litre of ice cream (kg), with the litres made per 100 L of mix. */
export function overrun(mixw, icw) {
  if (icw > mixw) fail('A litre of ice cream cannot weigh more than a litre of the mix');
  return { pct: ((mixw - icw) / icw) * 100, litres: (100 * mixw) / icw, mixFor100: (100 * icw) / mixw };
}
