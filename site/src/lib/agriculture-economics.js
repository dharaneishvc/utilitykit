// Cost-of-cultivation concepts (A1 to C3) and farm income measures. Amounts are ₹ per hectare. Pure: no DOM access.

const VARIABLE = ['hlab', 'blab', 'mach', 'seed', 'fert', 'manure', 'pp', 'irri', 'misc'];

/**
 * Cost A1 to C3 from the typed figures `v` (see the tool inputs).
 * Interest on working capital runs on the variable costs for half the crop duration; interest on owned fixed capital for the whole duration.
 */
export function costConcepts(v) {
  const variable = VARIABLE.reduce((s, k) => s + v[k], 0);
  const wcInterest = (variable * (v.wcr / 100) * (v.months / 12)) / 2;
  const fcInterest = v.fixcap * (v.fcr / 100) * (v.months / 12);
  const a1 = variable + v.dep + v.tax + wcInterest;
  const b1 = a1 + fcInterest;
  const b2 = b1 + v.rentv + v.rentp;
  const c2 = b2 + v.famlab;
  return { variable, wcInterest, fcInterest, a1, a2: a1 + v.rentp, b1, b2, c1: b1 + v.famlab, c2, c3: (c2 * (100 + v.mgr)) / 100 };
}

/** Gross returns and the income measures: farm business income, family labour income and farm investment income. */
export function incomes(v, k) {
  const gross = v.yield * v.price + v.byprod;
  const fbi = gross - k.a2;
  return { gross, fbi, fli: gross - k.b2, fii: fbi - v.famlab };
}

/** Cost per quintal of the main product (cost less by-product value) and the yield that just covers the cost at the typed price. */
export function breakEven(v, cost) {
  const net = cost - v.byprod;
  return { perQuintal: net / v.yield, yield: Math.max(0, net / v.price) };
}
