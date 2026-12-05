// Pay and provident-fund arithmetic: gratuity, CTC breakup, HRA exemption, leave encashment and EPF corpus. Pure: no DOM access.
// Every statutory figure (days, divisors, ceilings, rates) is an argument; no rule is fixed here.

import { fail } from '../core/kit.js';

/** Gratuity: `days` days of wages for each year of service; a part-year above `roundAbove` months counts as a full year. */
export function gratuity({ wage, years, months, days, divisor, roundAbove, cap }) {
  const counted = years + (roundAbove != null && months > roundAbove ? 1 : 0);
  const perYear = (wage * days) / divisor;
  const full = perYear * counted;
  return { counted, perYear, full, payable: cap == null ? full : Math.min(full, cap) };
}

/**
 * Annual CTC breakup. Basic is a share of CTC, HRA a share of basic, PF a share of monthly basic (limited to `pfCap`
 * when given, the same for employer and employee) and the employer's gratuity provision a share of basic.
 */
export function ctcBreakup({ ctc, basicPct, hraPct, pfPct, pfCap, gratPct, variable, otherCost }) {
  const basic = (ctc * basicPct) / 100;
  const hra = (basic * hraPct) / 100;
  const pfMonthly = (Math.min(basic / 12, pfCap ?? Infinity) * pfPct) / 100;
  const gratuityCost = (basic * gratPct) / 100;
  const gross = ctc - variable - 12 * pfMonthly - gratuityCost - otherCost;
  if (gross <= 0) fail('Variable pay, employer PF, gratuity and other costs leave nothing for the monthly salary');
  const special = gross - basic - hra;
  if (special < 0) fail('Basic and HRA are more than the fixed pay left after PF, gratuity and other costs: lower the basic or HRA percentage');
  return { basic, hra, special, gross, pfMonthly, gratuityCost };
}

/**
 * House-rent allowance exemption: the least of the HRA received, `cityPct` of salary (basic plus DA) and the rent paid above `rentPct`
 * of salary, all over the same `months`. `least` is 0, 1 or 2 for the limit that sets the exemption (the first on a tie).
 */
export function hraExemption({ basic, hra, rent, cityPct, rentPct, months }) {
  const limits = [hra * months, (basic * months * cityPct) / 100, Math.max(0, (rent - (basic * rentPct) / 100) * months)];
  const exempt = Math.min(...limits);
  return { limits, exempt, taxable: limits[0] - exempt, least: limits.indexOf(exempt) };
}

/** Cash for unused leave: `days` at pay ÷ divisor a day, limited to `cap` days when given. */
export function leaveEncashment({ pay, days, divisor, cap }) {
  const paid = cap == null ? days : Math.min(days, cap);
  const daily = pay / divisor;
  return { daily, paid, over: days - paid, amount: daily * paid };
}

/**
 * Provident-fund corpus year by year. Each month's interest is on the running balance (contributions land at month end)
 * and is credited at year end; wages rise by `raisePct` every year. The employer's EPF share is its total rate on the
 * wage less the pension share, which is `epsPct` of the wage up to `epsCeiling`.
 */
export function epfCorpus({ wage, empPct, erPct, epsPct, epsCeiling, opening, ratePct, years, raisePct }) {
  const share = (w) => {
    const eps = (Math.min(w, epsCeiling ?? Infinity) * epsPct) / 100;
    return { employee: (w * empPct) / 100, employer: (w * erPct) / 100 - eps, eps };
  };
  if (share(wage).employer < 0) fail('The pension (EPS) share is more than the whole employer contribution: raise the employer % or lower the EPS %');
  let balance = opening;
  let w = wage;
  const total = { employee: 0, employer: 0, eps: 0, interest: 0 };
  const rows = [];
  for (let year = 1; year <= years; year++) {
    const { employee, employer, eps } = share(w);
    let running = balance;
    let interest = 0;
    for (let month = 0; month < 12; month++) {
      interest += (running * ratePct) / 1200;
      running += employee + employer;
    }
    balance = running + interest;
    total.employee += 12 * employee;
    total.employer += 12 * employer;
    total.eps += 12 * eps;
    total.interest += interest;
    rows.push({ year, wage: w, contribution: 12 * (employee + employer), interest, balance });
    w *= 1 + raisePct / 100;
  }
  return { balance, total, rows, lastWage: rows.at(-1).wage };
}
