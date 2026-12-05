// DuPont decomposition of return on equity, with sustainable and internal growth (dupont-sustainable-growth). Pure: no DOM access.

import { fail } from '../core/kit.js';

/** b·r ÷ (1 − b·r) on closing or average values, b·r on opening values; null when b·r reaches 1 (growth is not defined). */
const growth = (r, b, opening) => (opening ? r * b : r * b < 1 ? (r * b) / (1 - r * b) : null);

/**
 * Three-step and five-step DuPont ratios as fractions, plus payout, retention, sustainable and internal growth.
 * ebt and ebit (both needed for the five-step form) and dividends (for the growth rates) may be null.
 */
export function dupont({ ni, sales, assets, equity, ebt, ebit, dividends, opening }) {
  if (equity > assets) fail('Equity cannot be more than total assets (assets = liabilities + equity)');
  const margin = ni / sales;
  const turnover = sales / assets;
  const multiplier = assets / equity;
  const roa = margin * turnover;
  const roe = roa * multiplier;
  const out = { margin, turnover, multiplier, roa, roe, five: null, payout: null, retention: null, sgr: null, igr: null };
  if (ebt != null && ebit != null) {
    if (ebt === 0 || ebit === 0) fail('Profit before tax and EBIT cannot be zero for the five-step analysis; clear them to skip it');
    const tax = ni / ebt;
    const interest = ebt / ebit;
    const ebitMargin = ebit / sales;
    out.five = { tax, interest, ebitMargin, roe: tax * interest * ebitMargin * turnover * multiplier };
  }
  if (dividends != null && ni > 0) {
    out.payout = dividends / ni;
    out.retention = 1 - out.payout;
    out.sgr = growth(roe, out.retention, opening);
    out.igr = growth(roa, out.retention, opening);
  }
  return out;
}
