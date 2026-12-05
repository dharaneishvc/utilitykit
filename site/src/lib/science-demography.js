// Demography: fertility (TFR, GRR, NRR), infant and maternal mortality, standardised death rates and abridged life tables. Pure: no DOM access.
import { fail, parseList, sum } from '../core/kit.js';

/** A list of numbers (exactly `count` of them when given) with each value inside the bounds. */
export function parseSeries(text, label, { count, min = 0, max = Infinity, gt = false } = {}) {
  const xs = parseList(text, { label });
  if (count != null && xs.length !== count) fail(`${label}: enter exactly ${count} values, not ${xs.length}`);
  for (const x of xs) {
    if (gt ? !(x > min) : x < min) fail(`${label}: every value must be ${gt ? 'greater than' : 'at least'} ${min}`);
    if (x > max) fail(`${label}: every value must be at most ${max}`);
  }
  return xs;
}

// ---- Fertility ----

export const AGE_GROUPS = ['15–19', '20–24', '25–29', '30–34', '35–39', '40–44', '45–49'];
const MID_AGES = [17.5, 22.5, 27.5, 32.5, 37.5, 42.5, 47.5];

/**
 * Fertility measures from seven 5-year age-specific fertility rates (births per 1000 women a year),
 * the sex ratio at birth (males per female) and, optionally, survival ratios from birth to each group (L/l₀ per year of age).
 */
export function fertility(asfr, srb, surv) {
  const total = sum(asfr);
  const tfr = (5 * total) / 1000;
  const daughters = (i) => (surv ? (5 * asfr[i] * surv[i]) / 1000 / (1 + srb) : null);
  return {
    tfr,
    grr: tfr / (1 + srb),
    nrr: surv ? sum(asfr.map((_, i) => daughters(i))) : null,
    meanAge: total > 0 ? sum(asfr.map((f, i) => f * MID_AGES[i])) / total : null,
    perGroup: asfr.map((f, i) => ({ group: AGE_GROUPS[i], mid: MID_AGES[i], asfr: f, births: (5 * f) / 1000, daughters: daughters(i) })),
  };
}

// ---- Mortality ----

/** Infant, neonatal, post-neonatal and under-five mortality rates (per 1000 live births) and the maternal mortality ratio (per 100 000). */
export function mortalityRates({ births, infant, neonatal, under5, maternal }) {
  if (neonatal > infant) fail('Neonatal deaths (first 28 days) cannot exceed infant deaths (first year)');
  if (infant > under5) fail('Infant deaths cannot exceed under-five deaths');
  if (under5 > births) fail('Under-five deaths cannot exceed live births');
  if (maternal > births) fail('Maternal deaths cannot exceed live births');
  const per = (x, k) => (x / births) * k;
  return { imr: per(infant, 1000), nmr: per(neonatal, 1000), pnmr: per(infant - neonatal, 1000), u5mr: per(under5, 1000), mmr: per(maternal, 1e5) };
}

// ---- Standardised death rates ----

/** Crude, direct and indirect standardised death rates (per 1000) and the SMR from age-group counts of a study and a standard population. */
export function standardise(pop, deaths, stdPop, stdDeaths) {
  if (deaths.some((d, i) => d > pop[i]) || stdDeaths.some((d, i) => d > stdPop[i])) fail('Deaths cannot exceed the population in any age group');
  const rates = deaths.map((d, i) => (d / pop[i]) * 1000);
  const stdRates = stdDeaths.map((d, i) => (d / stdPop[i]) * 1000);
  const expectedByGroup = stdRates.map((r, i) => (r * pop[i]) / 1000);
  const expected = sum(expectedByGroup);
  if (!(expected > 0)) fail('The standard population has no deaths, so the expected deaths are zero and the SMR is undefined');
  const stdCrude = (sum(stdDeaths) / sum(stdPop)) * 1000;
  const smr = (sum(deaths) / expected) * 100;
  return {
    rates, stdRates, expectedByGroup, expected, smr, stdCrude,
    crude: (sum(deaths) / sum(pop)) * 1000,
    direct: sum(rates.map((m, i) => m * stdPop[i])) / sum(stdPop),
    indirect: (smr / 100) * stdCrude,
  };
}

// ---- Abridged life table ----

export const LIFE_AGES = ['0', '1–4', ...Array.from({ length: 16 }, (_, i) => `${5 * (i + 1)}–${5 * (i + 1) + 4}`), '85+'];
const WIDTHS = [1, 4, ...Array(16).fill(5)]; // the open last group has no width

/** Index of the life-table age group that starts at exact age `age` (0, 1, or a multiple of 5 up to 85). */
export const groupAt = (age) => (age < 5 ? age : age / 5 + 1);

/**
 * Life table for ages 0, 1–4, 5–9 … 80–84, 85+ from 19 central death rates mx, or from probabilities qx for the first 18 groups.
 * Either way the last value is the death rate m of the open 85+ group. a0 and a1 are the mean years lived in the first year and in ages 1–4 by those who die there.
 */
export function lifeTable(values, { fromQ = false, radix = 100000, a0 = 0.1, a1 = 1.5 } = {}) {
  const last = WIDTHS.length;
  const a = [a0, a1, ...Array(16).fill(2.5)];
  const m = [];
  const q = [];
  values.forEach((v, i) => {
    if (i === last) {
      m.push(v);
      q.push(1);
      return;
    }
    const n = WIDTHS[i];
    const prob = fromQ ? v : (n * v) / (1 + (n - a[i]) * v);
    if (!(prob < 1)) fail(fromQ ? `Age ${LIFE_AGES[i]}: the probability q must be below 1` : `Age ${LIFE_AGES[i]}: the death rate is too high for this interval (everyone would die in it)`);
    q.push(prob);
    m.push(fromQ ? v / (n - (n - a[i]) * v) : v);
  });
  if (!(m[last] > 0)) fail('The death rate of the open 85+ group must be greater than 0');
  const l = [radix];
  for (let i = 0; i < last; i++) l.push(l[i] * (1 - q[i]));
  const d = l.map((x, i) => (i === last ? x : x - l[i + 1]));
  const person = l.map((x, i) => (i === last ? x / m[last] : WIDTHS[i] * l[i + 1] + a[i] * d[i]));
  const t = Array(person.length);
  let acc = 0;
  for (let i = last; i >= 0; i--) t[i] = acc += person[i];
  return { ages: LIFE_AGES, widths: [...WIDTHS, null], m, q, l, d, L: person, T: t, e: t.map((x, i) => x / l[i]) };
}
