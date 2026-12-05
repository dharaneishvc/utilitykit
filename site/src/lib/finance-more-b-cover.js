// Life cover needed, by the human life value and the needs analysis methods. Pure: no DOM access.

import { fail, sum } from '../core/kit.js';
import { parseRows } from './finance-core.js';
import { LIMIT, growingPv } from './finance-more-b-annuity.js';

export const MAX_GOALS = 10;
export const MAX_YEARS = 60;

/** "goal, cost today, years from now" lines; the list may be empty. */
export function parseGoals(text) {
  return parseRows(text, { label: 'Goal', cols: 2, max: MAX_GOALS, min: 0 }).map(({ name, nums: [cost, years] }, k) => {
    if (!(cost > 0 && cost <= 1e12)) fail(`Goal ${k + 1}: the cost today must be a number above 0 and at most 1e12`);
    if (!(years >= 0 && years <= MAX_YEARS)) fail(`Goal ${k + 1}: years from now must be a number from 0 to ${MAX_YEARS}`);
    return { name, cost, years };
  });
}

/**
 * Cover needed by two methods; percentages are in %. Human life value: the present value of the part of the income the family
 * depends on until retirement. Needs analysis: the present value of the household expenses (rising with inflation), plus loans,
 * goals (today's cost inflated to the goal date) and final expenses, less assets and existing cover. Both discount at `returnRate`.
 */
export function lifeCover({ income, yearsToRetire, replacePct, incomeGrowth, expense, supportYears, inflation, returnRate, loans, goals, finalExp, assets, existingCover }) {
  const r = returnRate / 100;
  const g = inflation / 100;
  const hlv = growingPv((income * replacePct) / 100, r, incomeGrowth / 100, yearsToRetire);
  const expenses = growingPv(expense, r, g, supportYears);
  const goalRows = goals.map((x) => ({ ...x, future: x.cost * (1 + g) ** x.years, pv: x.cost * ((1 + g) / (1 + r)) ** x.years }));
  const goalsPv = sum(goalRows.map((x) => x.pv));
  const need = expenses + loans + goalsPv + finalExp;
  if (![hlv, need, ...goalRows.map((x) => x.future)].every((x) => x < LIMIT)) fail('These figures are too large to show: lower the income, the growth or the number of years');
  return { hlv, expenses, goals: goalRows, goalsPv, need, additional: Math.max(0, need - assets - existingCover), hlvAdditional: Math.max(0, hlv - existingCover) };
}
