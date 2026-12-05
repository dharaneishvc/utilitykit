// Indian polity numericals: value of votes in the electoral college, the STV (Droop) quota and parliamentary majorities.
// Every constitutional constant is an input, so the arithmetic stays valid if a rule or a census figure changes.

import { fail } from '../core/kit.js';
import { fmt } from '../core/format.js';

/** Value of an MLA's vote: whole multiples of `divisor` in population ÷ members, plus one if the remainder is at least half the divisor. */
export function mlaVote(pop, members, divisor) {
  const multiples = Math.floor(pop / (members * divisor));
  const left = pop - multiples * divisor * members; // remainder × members, kept as an integer
  const bump = 2 * left >= divisor * members;
  return { quotient: pop / members, multiples, remainder: left / members, bump, value: multiples + (bump ? 1 : 0) };
}

/** Value of an MP's vote: the MLA total ÷ MPs, a fraction above one-half counting as one and other fractions dropped. */
export function mpVote(mlaTotal, mps) {
  const whole = Math.floor(mlaTotal / mps);
  const bump = 2 * (mlaTotal - whole * mps) > mps;
  const value = whole + (bump ? 1 : 0);
  const mpTotal = value * mps;
  const college = mlaTotal + mpTotal;
  return { exact: mlaTotal / mps, bump, value, mpTotal, college, win: Math.floor(college / 2) + 1 };
}

/** Droop quota ⌊V·w ÷ (S + 1)⌋ + 1 for a single transferable vote count, and the whole votes needed to reach it. */
export function stvQuota(voters, seats, weight) {
  const total = voters * weight;
  const quota = Math.floor(total / (seats + 1)) + 1;
  return { total, quota, votesNeeded: Math.ceil(quota / weight) };
}

/** The majorities of a House. Fractions are compared with whole numbers, so nothing depends on rounding. */
export function majorities({ strength, vacant, present, abstain, num, den, quorumDiv }) {
  const effective = strength - vacant;
  if (present > effective) fail(`Members present (${fmt(present)}) cannot be more than the strength less vacancies (${fmt(effective)}).`);
  const voting = present - abstain;
  if (voting < 1) fail('At least one member must be present and voting: abstentions cannot be all of those present.');
  if (num > den) fail('The special majority fraction cannot be more than 1: use a numerator no larger than the denominator.');
  const more = (n) => Math.floor(n / 2) + 1;
  const absolute = more(strength);
  const special = Math.max(Math.ceil((voting * num) / den), absolute);
  return { voting, simple: more(voting), absolute, effective: more(effective), special, twoThirds: Math.ceil((voting * num) / den), quorum: Math.ceil(strength / quorumDiv) };
}

/** Rows for the chosen mode. */
export function polityRows(v) {
  if (v.mode === 'mla') {
    const r = mlaVote(v.pop, v.mlas, v.divisor);
    return [
      { label: 'Value of one MLA’s vote', value: r.value, fmt: 'int', hint: `${fmt(r.multiples)} multiples of ${fmt(v.divisor)}${r.bump ? ', plus 1 because the remainder is at least half of the divisor' : ', and the remainder is less than half of the divisor, so nothing is added'}` },
      { label: 'Population ÷ elected members', value: r.quotient },
      { label: `Whole multiples of ${fmt(v.divisor)}`, value: r.multiples, fmt: 'int' },
      { label: 'Remainder', value: r.remainder, hint: r.bump ? `at least ${fmt(v.divisor / 2)}, so one vote is added` : `less than ${fmt(v.divisor / 2)}, so nothing is added` },
      { label: 'Total value of this Assembly’s votes', value: r.value * v.mlas, fmt: 'int' },
    ];
  }
  if (v.mode === 'mp') {
    const r = mpVote(v.mlaTotal, v.mps);
    return [
      { label: 'Value of one MP’s vote', value: r.value, fmt: 'int', hint: `${fmt(v.mlaTotal)} ÷ ${fmt(v.mps)} = ${fmt(Math.round(r.exact * 100) / 100)}: ${r.bump ? 'a fraction above one-half counts as one' : 'a fraction of one-half or less is dropped'}` },
      { label: 'Total value of all MPs’ votes', value: r.mpTotal, fmt: 'int' },
      { label: 'Electoral college total', value: r.college, fmt: 'int', hint: 'MLAs’ votes plus MPs’ votes' },
      { label: 'More than half of the college', value: r.win, fmt: 'int', hint: 'The least value that is more than half of the total' },
    ];
  }
  if (v.mode === 'stv') {
    const r = stvQuota(v.voters, v.seats, v.weight);
    return [
      { label: 'Quota (Droop)', value: r.quota, fmt: 'int', hint: `⌊${fmt(r.total)} ÷ (${v.seats} + 1)⌋ + 1` },
      { label: 'Total value of the valid votes', value: r.total, fmt: 'int', hint: `${fmt(v.voters)} votes of value ${fmt(v.weight)} each` },
      { label: 'First-preference votes needed', value: r.votesNeeded, fmt: 'int', hint: `${fmt(r.votesNeeded)} × ${fmt(v.weight)} = ${fmt(r.votesNeeded * v.weight)}, which reaches the quota` },
    ];
  }
  const m = majorities({ strength: v.strength, vacant: v.vacant, present: v.present, abstain: v.abstain, num: v.specialNum, den: v.specialDen, quorumDiv: v.quorumDiv });
  const frac = `${v.specialNum}/${v.specialDen}`;
  return [
    { label: 'Simple majority', value: m.simple, fmt: 'int', hint: `More than half of ${fmt(m.voting)} members present and voting` },
    { label: 'Absolute majority', value: m.absolute, fmt: 'int', hint: `More than half of the total strength, ${fmt(v.strength)}` },
    { label: 'Effective majority', value: m.effective, fmt: 'int', hint: `More than half of the strength less vacancies, ${fmt(v.strength - v.vacant)}` },
    { label: 'Special majority', value: m.special, fmt: 'int', hint: `At least ${frac} of ${fmt(m.voting)} present and voting (${fmt(m.twoThirds)}), and at least an absolute majority (${fmt(m.absolute)})` },
    { label: 'Quorum', value: m.quorum, fmt: 'int', hint: `One-${v.quorumDiv === 10 ? 'tenth' : `${v.quorumDiv}th`} of the strength, rounded up` },
  ];
}
