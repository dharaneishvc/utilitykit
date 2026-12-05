// Cryptographically secure random helpers (crypto.getRandomValues). Pure apart from randomness.

const u32 = () => crypto.getRandomValues(new Uint32Array(1))[0];

/** Uniform float in [0, 1) with 53 random bits. */
export const randFloat = () => (u32() * 2 ** 21 + (u32() >>> 11)) / 2 ** 53;

/** Unbiased integer in [0, n). Rejection sampling avoids modulo bias. */
export function randInt(n) {
  if (n <= 1) return 0;
  if (n > 2 ** 32) return Math.floor(randFloat() * n);
  const limit = Math.floor(2 ** 32 / n) * n;
  let x;
  do x = u32(); while (x >= limit);
  return x % n;
}

/** Fisher–Yates shuffle (returns a new array). */
export function shuffle(xs) {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** `count` distinct integers from [0, n) in random order. */
export function sampleDistinct(n, count) {
  if (n <= 4 * count && n <= 1e6) return shuffle(Array.from({ length: n }, (_, i) => i)).slice(0, count);
  const seen = new Set();
  while (seen.size < count) seen.add(randInt(n));
  return shuffle([...seen]);
}

/** Pick an index with probability proportional to weights[i]. */
export function weightedIndex(weights) {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = randFloat() * total;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i];
    if (r < 0) return i;
  }
  return weights.length - 1;
}
