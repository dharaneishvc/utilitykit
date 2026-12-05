// Limiting factor analysis for one scarce resource (limiting-factor-product-mix). Pure: no DOM access.

const EPS = 1e-9;

/**
 * Plan output to maximise contribution when one resource is scarce.
 * products: [{ name, price, vc, per, demand }] where per is the resource used per unit and demand the most that can be sold.
 * Products are ranked by contribution per unit of the resource; those with no positive contribution are not made.
 * Returns { items (input order, with unit, ratio, rank, planned), contribution, used, left, shadow, unmet }.
 * The shadow price is the ratio of the product that the resource runs out on (the next one when it runs out exactly).
 */
export function planMix(products, available, whole = false) {
  const items = products.map((p, index) => {
    const unit = p.price - p.vc;
    const ratio = unit <= 0 ? null : p.per > 0 ? unit / p.per : Infinity;
    return { ...p, index, unit, ratio, rank: null, planned: 0 };
  });
  const ranked = items.filter((x) => x.ratio != null).sort((a, b) => b.ratio - a.ratio || a.index - b.index);
  ranked.forEach((x, k) => { x.rank = k + 1; });
  let left = available;
  let shadow = 0;
  for (const x of ranked) {
    const need = x.demand * x.per;
    if (need <= left + EPS * Math.max(1, left)) {
      x.planned = x.demand;
      left -= need;
      continue;
    }
    x.planned = whole ? Math.floor(left / x.per + EPS) : left / x.per;
    left -= x.planned * x.per;
    shadow = x.ratio;
    break;
  }
  left = Math.max(0, left);
  return {
    items,
    contribution: items.reduce((a, x) => a + x.planned * x.unit, 0),
    used: available - left,
    left,
    shadow,
    unmet: ranked.filter((x) => x.demand - x.planned > EPS * Math.max(1, x.demand)).map((x) => ({ name: x.name, units: x.demand - x.planned })),
  };
}
