// Keynesian income determination with a linear consumption function C = a + b(Y − T) and autonomous spending. Pure.

import { fail, round } from '../core/kit.js';

/**
 * Equilibrium of Y = C + I + G + NX with lump-sum taxes T. `at(Y)` gives consumption, saving and aggregate demand at any income;
 * the break-even income is where saving is zero (consumption equals disposable income).
 */
export function keynesian({ a, mpc, invest, govt, tax, netExp }) {
  const k = 1 / (1 - mpc);
  const injections = invest + govt + netExp;
  const auto = a - mpc * tax + injections;
  const y = auto * k;
  if (y < 0) fail('Equilibrium income would be negative because autonomous spending is below zero: lower the taxes or net imports, or raise consumption, investment or government spending.');
  if (y < tax) fail('The lump-sum taxes are larger than the equilibrium income, so disposable income would be negative: lower the taxes.');
  const at = (income) => {
    const c = a + mpc * (income - tax);
    return { income, c, s: income - tax - c, ad: c + injections, excess: c + injections - income };
  };
  return { k, taxMultiplier: -mpc * k, auto, injections, y, eq: at(y), breakEven: a * k + tax, at };
}

/**
 * Gap against a full-employment income Yf. The gap in aggregate demand, (1 − b) × the income shortfall, is also the change in
 * autonomous spending needed; a lump-sum tax change does the same job with the tax multiplier −b/(1 − b).
 */
export function employmentGap(y, yf, mpc) {
  const shortfall = yf - y;
  const none = Math.abs(shortfall) <= 1e-9 * Math.max(1, Math.abs(y));
  const gap = Math.abs(shortfall) * (1 - mpc);
  return { shortfall, kind: none ? 'none' : shortfall > 0 ? 'deflationary' : 'inflationary', gap, taxChange: gap / mpc };
}

/** Incomes to tabulate: eleven whole steps around the equilibrium plus any special incomes, ascending. */
export function incomeWindow(y, step, specials = []) {
  const first = Math.max(0, Math.floor(y / step) - 5);
  const grid = Array.from({ length: 11 }, (_, k) => (first + k) * step);
  return [...new Set([...grid, y, ...specials].map((v) => round(v, 6)))].sort((p, q) => p - q);
}
