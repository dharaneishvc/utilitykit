// Operations maths for business tools: OEE, reliability, takt time, time study, EOQ price breaks, ABC analysis and the newsvendor model. Pure.

import { fail, round, sum } from '../core/kit.js';
import { parseRows } from './finance-core.js';
import { normCdf, normPdf, normInv } from './stats-dist.js';

const EPS = 1e-9;

/** Nakajima's OEE = availability × performance × quality, with the minutes lost to each loss type. */
export function oee({ planned, stops, ideal, total, rejects }) {
  if (stops >= planned) fail('Stops must be shorter than the planned production time');
  if (rejects > total) fail('Rejected parts cannot be more than the parts made');
  const run = planned - stops;
  const idealTime = ideal * total;
  if (idealTime > run * (1 + EPS)) fail('Performance would be above 100%: the parts made need more time at the ideal cycle than the run time. Check the ideal cycle time and the part count.');
  const good = total - rejects;
  const availability = run / planned;
  const performance = Math.min(1, idealTime / run);
  const quality = good / total;
  return {
    run, good, availability, performance, quality,
    oee: availability * performance * quality,
    productive: ideal * good,
    lost: { availability: stops, performance: Math.max(0, run - idealTime), quality: ideal * rejects },
  };
}

/** MTBF, MTTR, inherent availability and the chance of running a mission without failure (exponential life). */
export function reliability({ opHours, failures, repairHours, mission }) {
  const mtbf = opHours / failures;
  const mttr = repairHours / failures;
  return { mtbf, mttr, availability: mtbf / (mtbf + mttr), rate: 1 / mtbf, survival: Math.exp(-mission / mtbf) };
}

/** Takt time, theoretical minimum stations and line efficiency; the line runs at the slower of takt and its bottleneck. */
export function takt({ avail, demand, work, stations, bottleneck }) {
  const time = avail / demand;
  const cycle = Math.max(time, bottleneck);
  if (work > stations * cycle * (1 + EPS)) fail('The work content cannot fit in that many stations with this bottleneck time: add stations or check the longest station time.');
  const efficiency = work / (stations * cycle);
  return {
    time, cycle, efficiency,
    minStations: Math.ceil(work / time - EPS),
    delay: 1 - efficiency,
    capacity: avail / bottleneck,
    meets: bottleneck <= time * (1 + EPS),
  };
}

/** Time study: mean, normal and standard time, and the readings needed for ±5% at 95% confidence (Barnes). */
export function timeStudy(times, ratingPct, allowPct, basis) {
  const n = times.length;
  if (n < 2) fail('Enter at least 2 observed times');
  if (times.some((x) => !(x > 0))) fail('Observed times must be more than zero');
  if (basis === 'working' && allowPct >= 100) fail('An allowance on working time must be below 100%');
  const s = sum(times);
  const s2 = sum(times.map((x) => x * x));
  const mean = s / n;
  const normal = (mean * ratingPct) / 100;
  return {
    n, mean, normal,
    standard: basis === 'working' ? normal / (1 - allowPct / 100) : normal * (1 + allowPct / 100),
    needed: ((40 * Math.sqrt(Math.max(0, n * s2 - s * s))) / s) ** 2,
  };
}

/** Price-break rows "minimum quantity, unit price" as [{ min, price }] sorted by quantity. */
export function parseTiers(text) {
  const tiers = parseRows(text, { label: 'Tier', cols: 2, named: false, min: 2, max: 10 }).map(({ nums: [min, price] }, k) => {
    if (!Number.isInteger(min) || min < 1) fail(`Tier ${k + 1}: the minimum quantity must be a whole number, at least 1`);
    if (!(price > 0)) fail(`Tier ${k + 1}: the unit price must be more than zero`);
    return { min, price };
  }).sort((a, b) => a.min - b.min);
  if (tiers.some((t, k) => k && t.min === tiers[k - 1].min)) fail('Two tiers have the same minimum quantity');
  return tiers;
}

/**
 * EOQ with all-units quantity discounts. Each tier's cost is convex in the order size, so its best whole-number
 * quantity is the EOQ clamped into the tier's range; the cheapest tier wins. holdFor(price) is the holding cost per unit per year.
 */
export function eoqTiers(demand, orderCost, holdFor, tiers) {
  const total = (c) => c.purchase + c.ordering + c.holding;
  const rows = tiers.map(({ min, price }, j) => {
    const max = j + 1 < tiers.length ? tiers[j + 1].min - 1 : Infinity;
    const hold = holdFor(price);
    const eoq = Math.sqrt((2 * demand * orderCost) / hold);
    const at = (q) => ({ q, purchase: demand * price, ordering: (demand / q) * orderCost, holding: (q / 2) * hold });
    const best = [Math.floor(eoq), Math.ceil(eoq)].map((q) => at(Math.min(max, Math.max(min, q)))).reduce((a, b) => (total(b) < total(a) ? b : a));
    return { min, max, price, hold, eoq, ...best, total: total(best) };
  });
  const best = rows.reduce((a, b) => (b.total < a.total ? b : a));
  const basic = rows[0];
  return { rows, best, plain: demand * basic.price + Math.sqrt(2 * demand * orderCost * basic.hold) };
}

/** ABC classes by cumulative value: an item is A while the share before it is under cutA (the item crossing the cut stays in A), then B under cutB, else C. */
export function abcAnalysis(items, cutA, cutB) {
  const total = sum(items.map((x) => x.value));
  if (!(total > 0)) fail('The total value must be more than zero');
  const n = items.length;
  const sorted = items.map((x, i) => ({ ...x, i })).sort((a, b) => b.value - a.value || a.i - b.i);
  let cum = 0;
  const rows = sorted.map((x, k) => {
    const before = (cum / total) * 100;
    cum += x.value;
    const cls = before < cutA - EPS ? 'A' : before < cutB - EPS ? 'B' : 'C';
    return { rank: k + 1, name: x.name, value: x.value, share: (x.value / total) * 100, cum: (cum / total) * 100, cumItems: ((k + 1) / n) * 100, cls };
  });
  const classes = ['A', 'B', 'C'].map((cls) => {
    const value = sum(rows.filter((r) => r.cls === cls).map((r) => r.value));
    const count = rows.filter((r) => r.cls === cls).length;
    return { cls, count, itemShare: (count / n) * 100, value, valueShare: (value / total) * 100 };
  });
  // Share of value held by the top 20% of items, interpolated when 20% is not a whole number of items.
  const t = n / 5;
  const k = Math.floor(t);
  const top20 = ((sum(sorted.slice(0, k).map((x) => x.value)) + (t - k) * (sorted[k]?.value ?? 0)) / total) * 100;
  return { total, n, rows, classes, top20 };
}

const MAX_DEMAND = 1e12;

/** Demand scenarios "demand, probability %" as ascending points whose probabilities add up to 1; equal demands are merged. */
export function parseDemand(text) {
  const merged = new Map();
  parseRows(text, { label: 'Scenario', cols: 2, named: false, min: 2, max: 200 }).forEach(({ nums: [demand, pct] }, k) => {
    if (!(demand >= 0)) fail(`Scenario ${k + 1}: demand must be zero or more`);
    if (demand > MAX_DEMAND) fail(`Scenario ${k + 1}: demand is too large`);
    if (!(pct >= 0 && pct <= 100)) fail(`Scenario ${k + 1}: the probability must be between 0 and 100%`);
    merged.set(demand, (merged.get(demand) ?? 0) + pct);
  });
  const total = sum([...merged.values()]);
  if (Math.abs(total - 100) > 0.01) fail(`The probabilities add up to ${round(total, 4)}%: they must add up to 100%`);
  return [...merged].filter(([, pct]) => pct > 0).sort((a, b) => a[0] - b[0]).map(([demand, pct]) => ({ demand, prob: pct / total }));
}

/** Standard normal loss function: the expected excess E[(Z − z)⁺] of a standard normal Z over z. */
export const normalLoss = (z) => normPdf(z) - z * normCdf(-z);

/**
 * Demand model: mean, P(D ≤ q), expected lost sales E[(D − q)⁺] and the smallest order whose in-stock probability reaches a critical ratio.
 * Normal demand is floored at zero, so its mean is μ + σ·L(μ/σ); that only differs from μ when the mean is within about 3 standard deviations of zero.
 */
export function demandModel(d) {
  if (d.kind === 'normal') {
    return {
      mean: d.mean + d.sd * normalLoss(d.mean / d.sd),
      cdf: (q) => normCdf((q - d.mean) / d.sd),
      lost: (q) => d.sd * normalLoss((q - d.mean) / d.sd),
      quantile: (cr) => d.mean + d.sd * normInv(cr),
    };
  }
  if (d.kind === 'uniform') {
    const width = d.hi - d.lo;
    const mean = (d.lo + d.hi) / 2;
    return {
      mean,
      cdf: (q) => Math.min(1, Math.max(0, (q - d.lo) / width)),
      lost: (q) => (q <= d.lo ? mean - q : q >= d.hi ? 0 : (d.hi - q) ** 2 / (2 * width)),
      quantile: (cr) => d.lo + cr * width,
    };
  }
  const cdf = (q) => sum(d.points.filter((p) => p.demand <= q).map((p) => p.prob));
  return {
    mean: sum(d.points.map((p) => p.demand * p.prob)),
    cdf,
    lost: (q) => sum(d.points.map((p) => Math.max(p.demand - q, 0) * p.prob)),
    quantile: (cr) => (d.points.find((p) => cdf(p.demand) >= cr - EPS) ?? d.points[d.points.length - 1]).demand,
  };
}

/**
 * Newsvendor (single-period) model. Underage cost Cu = price − cost + shortage penalty, overage cost Co = cost − salvage and
 * critical ratio CR = Cu ÷ (Cu + Co). `at(q)` gives the expected sales, lost sales, leftover and profit of ordering q; `best` is the
 * better of the two whole numbers around the exact optimum (a demand point itself for a scenario list).
 */
export function newsvendor({ price, cost, salvage, shortage }, demand) {
  const cu = price - cost + shortage;
  const co = cost - salvage;
  if (!(cu > 0)) fail('A sale does not even cover the cost: the price plus any shortage penalty must be above the purchase cost.');
  if (!(co > 0)) fail('The salvage value must be below the purchase cost, otherwise there is no cost to ordering too much.');
  const cr = cu / (cu + co);
  if (!(cr > EPS && cr < 1 - EPS)) fail('The underage and overage costs are too far apart for a sensible order: check the price, cost and salvage value.');
  const model = demandModel(demand);
  if (!(model.mean > 0)) fail('Expected demand must be more than zero.');
  const at = (q) => {
    const lost = model.lost(q);
    const sales = model.mean - lost;
    return { q, lost, sales, leftover: q - sales, inStock: model.cdf(q), fill: sales / model.mean, profit: price * sales + salvage * (q - sales) - cost * q - shortage * lost };
  };
  const exact = Math.max(0, model.quantile(cr));
  const orders = demand.kind === 'discrete' ? [exact] : [Math.floor(exact), Math.ceil(exact)];
  return {
    cu, co, cr, exact, mean: model.mean,
    lowTail: demand.kind === 'normal' ? normCdf(-demand.mean / demand.sd) : 0,
    best: orders.map(at).reduce((a, b) => (b.profit > a.profit ? b : a)),
    at,
  };
}

const niceStep = (x) => {
  const p = 10 ** Math.floor(Math.log10(x));
  const m = x / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
};

/** Order quantities to tabulate: every demand point of a scenario list, else eleven round steps around the best order plus the best itself. */
export function orderGrid(demand, best) {
  if (demand.kind === 'discrete') return demand.points.map((p) => p.demand);
  const step = niceStep(demand.kind === 'normal' ? demand.sd / 2 : (demand.hi - demand.lo) / 20);
  const first = Math.floor(best / step) - 5;
  const grid = Array.from({ length: 11 }, (_, k) => (first + k) * step).filter((q) => q >= 0);
  return [...new Set([...grid, best].map((q) => round(q, 6)))].sort((a, b) => a - b);
}
