import { fail } from '../core/kit.js';

export function exponentialPopulation(n0, rate, time) {
  if (!(n0 > 0) || !Number.isFinite(n0) || !Number.isFinite(rate) || !Number.isFinite(time)) fail('Initial population, growth rate and elapsed time must be finite');
  const exponent = rate * time;
  if (exponent > 700) fail('Population is too large to represent — reduce the rate or time');
  const population = n0 * Math.exp(exponent);
  if (!Number.isFinite(population)) fail('Population is too large to represent');
  return population;
}

export function logisticPopulation(n0, capacity, rate, time) {
  if (![n0, capacity, rate, time].every(Number.isFinite)) fail('Population, carrying capacity, rate and time must be finite');
  if (!(n0 > 0) || !(capacity > n0)) fail('Carrying capacity must be greater than the positive initial population');
  if (rate < 0 || time < 0) fail('Growth rate and elapsed time cannot be negative');
  const ratio = (capacity - n0) / n0;
  const population = capacity / (1 + ratio * Math.exp(-rate * time));
  return { population, growthRate: rate * population * (1 - population / capacity) };
}

export function parseSpeciesCounts(text) {
  const lines = String(text ?? '').split(/[\n;,]+/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length) fail('Enter species and counts, one per line');
  if (lines.length > 50) fail('Enter no more than 50 species');
  const counts = new Map();
  for (const line of lines) {
    const match = /^(.+?)\s*(?:[:=]\s*|\s+)(\d+(?:\.\d+)?(?:e[+-]?\d+)?)$/i.exec(line);
    if (!match) fail(`Could not read "${line.slice(0, 30)}" — use "Species A 12"`);
    const name = match[1].trim();
    const count = Number(match[2]);
    if (!name || !Number.isFinite(count) || count < 0) fail(`Count for "${name}" must be a non-negative number`);
    const combined = (counts.get(name) || 0) + count;
    if (!Number.isFinite(combined)) fail(`Combined count for "${name}" is too large`);
    counts.set(name, combined);
  }
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  if (!Number.isFinite(total)) fail('Total abundance is too large');
  if (total <= 0) fail('At least one species count must be greater than 0');
  return [...counts];
}

export function diversityIndices(species) {
  if (!species.every(([, count]) => Number.isFinite(count) && count >= 0)) fail('Species abundances must be finite, non-negative counts');
  const total = species.reduce((sum, [, count]) => sum + count, 0);
  if (!(total > 0) || !Number.isFinite(total)) fail('Total abundance must be finite and greater than 0');
  const proportions = species.map(([, count]) => count / total).filter((p) => p > 0);
  const shannon = -proportions.reduce((sum, p) => sum + p * Math.log(p), 0);
  const simpson = 1 - proportions.reduce((sum, p) => sum + p * p, 0);
  return {
    total,
    richness: proportions.length,
    shannon,
    simpson,
    evenness: proportions.length > 1 ? shannon / Math.log(proportions.length) : 0,
  };
}
