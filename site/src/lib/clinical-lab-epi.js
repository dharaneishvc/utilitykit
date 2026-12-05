// Disease-frequency measures and their 95% confidence intervals: pure helpers. No DOM access.
import { fail } from '../core/kit.js';
import { fmt } from '../core/format.js';

const Z = 1.96;

/** Wilson score interval for `x` events among `n`, as proportions (exactly 0 or 1 at the ends when x is 0 or n). */
export function wilson(x, n, z = Z) {
  const p = x / n;
  const z2 = z * z;
  const scale = 1 + z2 / n;
  const centre = (p + z2 / (2 * n)) / scale;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / scale;
  return [x === 0 ? 0 : Math.max(0, centre - half), x === n ? 1 : Math.min(1, centre + half)];
}

/** Interval for a rate: rate × exp(± z ÷ √cases), or the exact Poisson upper limit −ln(0.025) ÷ person-time when there are no cases. */
export function rateInterval(cases, personTime, z = Z) {
  if (cases === 0) return [0, -Math.log(0.025) / personTime];
  const rate = cases / personTime;
  const factor = Math.exp(z / Math.sqrt(cases));
  return [rate / factor, rate * factor];
}

/** Prevalence from incidence rate × mean duration: P ≈ I × D when rare, exactly P ÷ (1 − P) = I × D. */
export const prevalenceFromRate = (rate, duration) => {
  const odds = rate * duration;
  return { approx: odds, exact: odds / (1 + odds) };
};

const sig = (x, digits = 4) => Number(x.toPrecision(digits));
const text = (x, digits = 4) => fmt(sig(x, digits));
const span = (lo, hi) => `${text(lo, 3)} to ${text(hi, 3)}`;

/** Result, 95% interval, working and meaning of x out of n, scaled to `k`; `over` is the error for x > n. `tagged` puts the measure's name in front of the support rows. */
function shareRows(name, x, n, k, unit, meaning, over, tagged = false) {
  if (x > n) fail(over);
  const [lo, hi] = wilson(x, n);
  const label = (word) => (tagged ? `${name}: ${word}` : word.replace(/^./, (c) => c.toUpperCase()));
  return [
    { label: name, value: sig((x / n) * k), unit },
    { label: label('95% confidence interval'), value: span(lo * k, hi * k), unit, hint: 'Wilson score interval' },
    { label: label('working'), value: `${fmt(x)} ÷ ${fmt(n)} × ${fmt(k)} = ${text((x / n) * k)}` },
    { label: label('meaning'), value: meaning },
  ];
}

const MEANING = {
  prevalence: 'Stock, not flow: the share of the population that has the disease at one time (point prevalence) or over a period.',
  risk: 'Risk: the chance that a person free of the disease at the start develops it during the follow-up period.',
  rate: 'Flow: new cases per unit of person-time, which allows for people followed for different lengths of time.',
  attack: 'Cumulative incidence among the exposed in an outbreak.',
  secondary: 'Spread from a case to its susceptible contacts (the primary case is not counted among them).',
  fatality: 'Severity: the share of people with the disease who die of it (a proportion, not a rate).',
  mortality: 'The share of all deaths that are due to this cause (a proportion, not a risk).',
  duration: 'In a steady state, prevalence grows with both the incidence and the mean duration of the disease.',
};

/** Rows for one of the six measures; `v` holds the form values (cases, pop, persontime, deaths, total, contacts, secondary, duration, scale). */
export function frequencyRows(mode, v) {
  const k = Number(v.scale);
  const per = `per ${fmt(k)}`;
  const tooMany = 'Cases cannot be more than the population';
  switch (mode) {
    case 'prevalence':
      return shareRows('Prevalence', v.cases, v.pop, k, `${per} population`, MEANING.prevalence, tooMany);
    case 'risk':
      return shareRows('Cumulative incidence (risk)', v.cases, v.pop, k, `${per} at risk`, MEANING.risk, 'New cases cannot be more than the persons at risk');
    case 'attack':
      return [
        ...shareRows('Attack rate', v.cases, v.pop, 100, '%', MEANING.attack, 'Ill persons cannot be more than the persons exposed', true),
        ...shareRows('Secondary attack rate', v.secondary, v.contacts, 100, '%', MEANING.secondary, 'Secondary cases cannot be more than the susceptible contacts', true),
      ];
    case 'fatality':
      if (v.cases === 0) fail('Case fatality needs at least one case');
      return [
        ...shareRows('Case fatality rate', v.deaths, v.cases, 100, '%', MEANING.fatality, 'Deaths from the disease cannot be more than its cases', true),
        ...shareRows('Proportional mortality', v.deaths, v.total, 100, '%', MEANING.mortality, 'Deaths from the disease cannot be more than deaths from all causes', true),
      ];
    default: {
      const rate = v.cases / v.persontime;
      const [lo, hi] = rateInterval(v.cases, v.persontime);
      const unit = `${per} person-years`;
      const interval = { label: '95% confidence interval', hint: v.cases === 0 ? 'Exact Poisson upper limit, as there are no cases' : 'Rate × exp(± 1.96 ÷ √cases); rough when there are fewer than about 10 cases' };
      const working = `${fmt(v.cases)} ÷ ${fmt(v.persontime)} person-years = ${text(rate * k)} ${unit}`;
      if (mode === 'rate') {
        return [
          { label: 'Incidence rate', value: sig(rate * k), unit },
          { ...interval, value: span(lo * k, hi * k), unit },
          { label: 'Working', value: working },
          { label: 'Meaning', value: MEANING.rate },
        ];
      }
      const { approx, exact } = prevalenceFromRate(rate, v.duration);
      const [exactLo, exactHi] = [lo, hi].map((r) => prevalenceFromRate(r, v.duration).exact);
      return [
        { label: 'Prevalence (exact)', value: sig(exact * k), unit: `${per} population` },
        { ...interval, value: span(exactLo * k, exactHi * k), unit: `${per} population`, hint: 'From the interval of the incidence rate' },
        { label: 'Prevalence (approximation I × D)', value: sig(approx * k), unit: `${per} population`, hint: 'Close to the exact value only when prevalence is below about 10%' },
        { label: 'Incidence rate', value: sig(rate * k), unit },
        { label: 'Working', value: `I = ${working}; P ÷ (1 − P) = I × D = ${text(rate)} × ${fmt(v.duration)} years = ${text(rate * v.duration)}` },
        { label: 'Meaning', value: MEANING.duration },
      ];
    }
  }
}
