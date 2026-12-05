// Price of gold jewellery from weight, purity and the day's rate. Pure: no DOM access.
// The rate, making charge, wastage and GST are always arguments.

/** [carat, BIS hallmark fineness in parts of pure gold per 1000]; carat ÷ 24 is the theoretical value. */
export const PURITIES = [[24, 999], [23, 958], [22, 916], [20, 833], [18, 750], [14, 585]];

/**
 * Pure gold = weight × fineness ÷ 1000, valued at the rate per gram of pure gold. Wastage is a share of the weight, valued the same way.
 * The making charge is a share of the gold value (`percent`), an amount per gram (`gram`) or a flat amount; GST applies to the whole invoice value.
 */
export function goldPrice({ wt, fineness, rate, mtype, mk, wst, stone, gst }) {
  const pure = (wt * fineness) / 1000;
  const gold = pure * rate;
  const wastage = (gold * wst) / 100;
  const making = mtype === 'percent' ? (gold * mk) / 100 : mtype === 'gram' ? mk * wt : mk;
  const subtotal = gold + making + wastage + stone;
  const tax = (subtotal * gst) / 100;
  const total = subtotal + tax;
  return { pure, gold, making, wastage, stone, subtotal, tax, total, perGram: total / wt, makingShare: (making / total) * 100 };
}
