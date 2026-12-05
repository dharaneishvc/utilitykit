// Human development and poverty measures for economics tools: the UNDP HDI, the Alkire-Foster MPI and the FGT poverty indices. Pure.

import { fail, round, sum } from '../core/kit.js';

const clamp01 = (x) => Math.min(1, Math.max(0, x));
/** 'high' above the top goalpost, 'low' below the bottom one, else null. */
const capped = (x) => (x > 1 ? 'high' : x < 0 ? 'low' : null);

/**
 * UNDP human development index (method since 2010). Each dimension index is capped to 0–1: life expectancy and schooling are linear
 * between their goalposts, income is linear in the logarithm of GNI per person, and education is the mean of the expected and
 * mean years of schooling indices. The HDI is the geometric mean of the three dimension indices.
 */
export function hdi({ le, eys, mys, gni, leMin, leMax, eysMax, mysMax, gniMin, gniMax }) {
  if (!(leMax > leMin)) fail('The life expectancy maximum must be above its minimum');
  if (!(gniMax > gniMin)) fail('The GNI maximum must be above its minimum');
  const raw = {
    health: (le - leMin) / (leMax - leMin),
    eys: eys / eysMax,
    mys: mys / mysMax,
    income: (Math.log(gni) - Math.log(gniMin)) / (Math.log(gniMax) - Math.log(gniMin)),
  };
  const health = clamp01(raw.health);
  const eysIndex = clamp01(raw.eys);
  const mysIndex = clamp01(raw.mys);
  const income = clamp01(raw.income);
  const education = (eysIndex + mysIndex) / 2;
  return {
    health, eysIndex, mysIndex, education, income,
    value: Math.cbrt(health * education * income),
    caps: { health: capped(raw.health), eys: capped(raw.eys), mys: capped(raw.mys), income: capped(raw.income) },
  };
}

/** Human development band of an HDI, judged on the value rounded to three decimals as UNDP publishes it; `cuts` are the lower limits of medium, high and very high. */
export function hdiBand(value, [medium, high, veryHigh]) {
  const shown = round(value, 3);
  return shown < medium ? 'Low' : shown < high ? 'Medium' : shown < veryHigh ? 'High' : 'Very high';
}

/** Multidimensional poverty index (Alkire and Foster): headcount ratio H times the intensity A among the poor. */
export function mpi({ people, poor, intensity }) {
  if (poor > people) fail('The number of poor people cannot be more than the number of people');
  const h = poor / people;
  const a = intensity / 100;
  return { h, a, value: h * a };
}

/**
 * Foster-Greer-Thorbecke poverty measures for incomes below the poverty line z: the headcount ratio (α = 0), the poverty gap
 * index (α = 1, the mean of (z − y) ÷ z over everyone, counting zero for the non-poor) and the squared poverty gap (α = 2).
 * The income-gap ratio is the mean shortfall of the poor as a share of the line.
 */
export function fgt(incomes, line) {
  const gaps = incomes.map((y) => (y < line ? (line - y) / line : 0));
  const poor = incomes.filter((y) => y < line).length;
  const n = incomes.length;
  const gap = sum(gaps) / n;
  return { n, poor, gaps, headcount: poor / n, gap, squared: sum(gaps.map((g) => g * g)) / n, incomeGap: poor ? sum(gaps) / poor : 0 };
}
