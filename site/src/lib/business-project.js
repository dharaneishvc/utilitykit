// Project maths for business tools: earned value management. Pure.

import { fail } from '../core/kit.js';

/** Earned value metrics. `etcBottom` is the bottom-up estimate to complete, used by the 'bottom' method only. */
export function evm({ bac, pv, ev, ac, method, etcBottom }) {
  if (ev > bac) fail('Earned value cannot be more than the budget at completion');
  if (pv > bac) fail('Planned value cannot be more than the budget at completion');
  const cpi = ev / ac;
  const spi = ev / pv;
  if ((method === 'cpi' || method === 'both') && !(cpi > 0)) fail('Earned value is zero, so CPI is zero and this method cannot forecast: choose another EAC method');
  if (method === 'bottom' && etcBottom == null) fail('Enter the bottom-up estimate to complete (ETC) for this method');
  const eac = {
    cpi: () => bac / cpi,
    budget: () => ac + (bac - ev),
    both: () => ac + (bac - ev) / (cpi * spi),
    bottom: () => ac + etcBottom,
  }[method]();
  return {
    cpi, spi, eac,
    cv: ev - ac,
    sv: ev - pv,
    etc: eac - ac,
    vac: bac - eac,
    tcpiBudget: bac > ac ? (bac - ev) / (bac - ac) : null,
    tcpiEac: eac > ac ? (bac - ev) / (eac - ac) : null,
    complete: (ev / bac) * 100,
    spent: (ac / bac) * 100,
  };
}
