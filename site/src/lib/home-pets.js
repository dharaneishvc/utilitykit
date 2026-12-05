// Pet age in human years. Pure helper, no DOM.

// AVMA chart (human-equivalent years) for dogs by adult weight class, ages 1–16.
export const DOG_AGE = {
  s: [15, 24, 28, 32, 36, 40, 44, 48, 52, 56, 60, 64, 68, 72, 76, 80],
  m: [15, 24, 28, 32, 36, 42, 47, 51, 56, 60, 65, 69, 74, 78, 83, 87],
  l: [15, 24, 28, 32, 36, 45, 50, 55, 61, 66, 72, 77, 82, 88, 93, 99],
  g: [12, 22, 31, 38, 45, 49, 56, 64, 71, 79, 86, 93, 100, 107, 114, 121],
};

/** Human-equivalent age. Dogs: AVMA chart, linear between years (0→0); cats: 15, 24, then +4 per year. */
export function petHumanAge(species, size, years) {
  if (species === 'cat') return years <= 1 ? 15 * years : years <= 2 ? 15 + 9 * (years - 1) : 24 + 4 * (years - 2);
  const t = DOG_AGE[size] || DOG_AGE.m;
  if (years <= 1) return t[0] * years;
  if (years >= 16) return t[15] + (t[15] - t[14]) * (years - 16);
  const i = Math.floor(years);
  return t[i - 1] + (t[i] - t[i - 1]) * (years - i);
}
