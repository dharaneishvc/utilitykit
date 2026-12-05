// Trip helpers: expense settlement. Pure, no DOM.

/**
 * Settle shared expenses. people: [{ name, paid, weight }]; weight = share units (default 1).
 * Returns { total, shares: [{ name, paid, share, balance }], transfers: [[from, to, amount]] } with the fewest-greedy transfers.
 */
export function settle(people) {
  const total = people.reduce((s, p) => s + p.paid, 0);
  const W = people.reduce((s, p) => s + (p.weight ?? 1), 0);
  const shares = people.map((p) => {
    const share = W ? total * (p.weight ?? 1) / W : 0;
    return { name: p.name, paid: p.paid, share, balance: p.paid - share };
  });
  const cred = shares.filter((p) => p.balance > 0.005).map((p) => ({ n: p.name, a: p.balance })).sort((a, b) => b.a - a.a);
  const debt = shares.filter((p) => p.balance < -0.005).map((p) => ({ n: p.name, a: -p.balance })).sort((a, b) => b.a - a.a);
  const transfers = [];
  let i = 0; let j = 0;
  while (i < debt.length && j < cred.length) {
    const x = Math.min(debt[i].a, cred[j].a);
    transfers.push([debt[i].n, cred[j].n, Math.round(x * 100) / 100]);
    debt[i].a -= x; cred[j].a -= x;
    if (debt[i].a < 0.005) i++;
    if (cred[j].a < 0.005) j++;
  }
  return { total, shares, transfers };
}
