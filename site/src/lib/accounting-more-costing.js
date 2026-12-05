// Costing and management accounting: break-even with a sales mix and relevant-cost decisions. Pure: no DOM access.

import { fail } from '../core/kit.js';

/**
 * Break-even for several products sold in a constant mix.
 * products: [{ name, price, vc, mix }]; basis 'units' (mix = units in a package) or 'value' (mix = share of sales value).
 * A value mix is turned into units per package (share ÷ price), so both bases use the same package arithmetic.
 */
export function multiBreakEven(products, basis, fixed, target = 0) {
  const units = products.map((p) => (basis === 'value' ? p.mix / p.price : p.mix));
  const sum = (f) => products.reduce((a, p, i) => a + units[i] * f(p), 0);
  const packageUnits = units.reduce((a, u) => a + u, 0);
  const packageSales = sum((p) => p.price);
  const packageContribution = sum((p) => p.price - p.vc);
  if (!(packageSales > 0)) fail('Give at least one product a mix above zero');
  if (!(packageContribution > 0)) fail('At this mix the weighted contribution is zero or negative, so there is no break-even point');
  const pv = packageContribution / packageSales;
  const beSales = fixed / pv;
  const packages = beSales / packageSales;
  return {
    pv: pv * 100,
    avgPrice: packageSales / packageUnits,
    avgVc: (packageSales - packageContribution) / packageUnits,
    avgContribution: packageContribution / packageUnits,
    beSales,
    beUnits: packageUnits * packages,
    targetSales: (fixed + target) / pv,
    rows: products.map((p, i) => ({
      name: p.name,
      units: units[i] * packages,
      sales: units[i] * packages * p.price,
      contribution: units[i] * packages * (p.price - p.vc),
      share: ((units[i] * p.price) / packageSales) * 100,
    })),
  };
}

/** Relevant cost of making against buying: avoidable fixed cost and the contribution of freed capacity count. */
export function makeOrBuy({ qty, buyPrice, makeVc, avoidFixed, altUse }) {
  const make = qty * makeVc + avoidFixed;
  const buy = qty * buyPrice - altUse;
  const gap = buyPrice - makeVc;
  return {
    make,
    buy,
    saving: Math.abs(make - buy),
    decision: Math.abs(make - buy) < 0.005 ? 'either' : make < buy ? 'make' : 'buy',
    indifference: gap > 0 ? (avoidFixed + altUse) / gap : null,
    maxBuyPrice: makeVc + (avoidFixed + altUse) / qty,
  };
}

/** Incremental analysis of a special order; units beyond the spare capacity displace regular sales. */
export function specialOrder({ orderQty, offerPrice, orderVc, extraFixed, spare, lostContribution }) {
  const revenue = orderQty * offerPrice;
  const displaced = Math.max(0, orderQty - spare);
  const cost = orderQty * orderVc + extraFixed + displaced * lostContribution;
  return { revenue, cost, profit: revenue - cost, minPrice: cost / orderQty, displaced };
}

/** Shut-down test for a segment: only the avoidable fixed costs matter. */
export function shutdown({ segSales, segVc, avoidFixedSeg, unavoidFixedSeg }) {
  const contribution = segSales - segVc;
  const benefit = contribution - avoidFixedSeg;
  return {
    contribution,
    benefit,
    profit: benefit - unavoidFixedSeg,
    closeLevel: contribution > 0 ? (avoidFixedSeg * segSales) / contribution : null,
  };
}
