// pH of strong acids and bases after dilution or mixing (NCERT Class 11 ch 7). Pure: no DOM.

/**
 * Exact [H⁺] and [OH⁻] when `net` mol/L of strong acid (negative: strong base) is left over, from
 * [H⁺] − [OH⁻] = net and [H⁺][OH⁻] = Kw. The root that adds two terms is found first, so a large excess loses no precision.
 */
export function ionConcentrations(net, kw) {
  const root = Math.sqrt(net * net + 4 * kw);
  if (net >= 0) {
    const h = (net + root) / 2;
    return { h, oh: kw / h };
  }
  const oh = (root - net) / 2;
  return { h: kw / oh, oh };
}

/**
 * Mix strong acid and base solutions with `water` (mL), volumes additive. Each part is { acid, n, c, v }:
 * `acid` true for an acid, n = H⁺ or OH⁻ per formula unit, c in mol/L, v in mL. Amounts are in mmol.
 */
export function mixStrong(parts, water, pkw) {
  let acid = 0;
  let base = 0;
  let volume = water;
  for (const p of parts) {
    if (p.acid) acid += p.n * p.c * p.v;
    else base += p.n * p.c * p.v;
    volume += p.v;
  }
  const net = acid - base;
  const conc = net / volume;
  const { h, oh } = ionConcentrations(conc, 10 ** -pkw);
  return { acid, base, net, volume, conc, h, oh, ph: -Math.log10(h), poh: -Math.log10(oh), exact: Math.abs(net) <= 1e-9 * (acid + base) };
}
