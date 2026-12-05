// Perfect squares and cubes: the smallest multiplier or divisor that makes one, roots from prime factors, nearest neighbours. Pure: no DOM access.

const MAX_SAFE = BigInt(Number.MAX_SAFE_INTEGER);

/** A BigInt as a number when it is exact, otherwise as its digits. */
export const bigValue = (b) => (b <= MAX_SAFE ? Number(b) : String(b));

const product = (fs) => fs.reduce((v, [p, e]) => v * BigInt(p) ** BigInt(e), 1n);

/** Largest r with r^k ≤ n for k = 2 or 3 and n up to 1e12 (every power here is exact in doubles). */
export function integerRoot(n, k) {
  let r = Math.floor(n ** (1 / k));
  while (r ** k > n) r--;
  while ((r + 1) ** k <= n) r++;
  return r;
}

/** Prime to the power needed to make its exponent e a multiple of k. */
export const missingExponent = (e, k) => (k - (e % k)) % k;

/**
 * n as a k-th power (k = 2 square, 3 cube) from its prime factors fs = [[p, e], …].
 * Multiplying by Π p^((k − e mod k) mod k) or dividing by Π p^(e mod k) makes every exponent a multiple of k.
 */
export function powerFacts(n, fs, k) {
  const power = (list) => ({ fs: list, value: product(list), rootFs: list.map(([p, e]) => [p, e / k]) });
  const grown = power(fs.map(([p, e]) => [p, e + missingExponent(e, k)]));
  const shrunk = power(fs.map(([p, e]) => [p, e - (e % k)]).filter(([, e]) => e > 0));
  for (const x of [grown, shrunk]) x.root = product(x.rootFs);
  const r = integerRoot(n, k);
  const perfect = r ** k === n;
  const near = (root) => (root >= 1 ? { root, power: root ** k, gap: Math.abs(root ** k - n) } : null);
  return {
    k,
    perfect,
    root: r,
    multiplier: product(fs.map(([p, e]) => [p, missingExponent(e, k)])),
    grown,
    divisor: product(fs.map(([p, e]) => [p, e % k])),
    shrunk,
    below: near(perfect ? r - 1 : r),
    above: near(r + 1),
    rootDigits: Math.ceil(String(n).length / k),
  };
}
