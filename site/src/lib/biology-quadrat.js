// Quadrat (phytosociology) statistics: density, frequency, abundance, A/F ratio and importance value index. Pure: no DOM access.
import { fail, sum } from '../core/kit.js';

const MAX_SPECIES = 60;
const MAX_QUADRATS = 100;

const lines = (text) => text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
const cells = (line) => line.replace(/[\s,;]+$/, '').split(/[,;\t]/).map((c) => c.trim());

function amount(cell, what) {
  const n = Number(cell);
  if (cell === '' || !Number.isFinite(n) || n < 0 || n > 1e9) fail(`${what}: "${cell.slice(0, 20)}" is not a number from 0 to 1e9`);
  return n;
}

/** Parse "Species, count in Q1, Q2, …" lines into { species: [{ name, counts }], quadrats }. */
export function parseQuadratCounts(text) {
  const rows = lines(text);
  if (!rows.length) fail('Enter one line per species: "Species, count in Q1, Q2, …"');
  if (rows.length > MAX_SPECIES) fail(`Enter at most ${MAX_SPECIES} species`);
  const species = rows.map((line) => {
    const [name, ...counts] = cells(line);
    if (!name || !counts.length) fail(`Could not read "${line.slice(0, 30)}": use "Species, count in Q1, Q2, …"`);
    return { name, counts: counts.map((c) => amount(c, `Count for ${name}`)) };
  });
  const quadrats = species[0].counts.length;
  if (quadrats < 2 || quadrats > MAX_QUADRATS) fail(`Enter counts for 2 to ${MAX_QUADRATS} quadrats`);
  const seen = new Set();
  for (const { name, counts } of species) {
    if (seen.has(name.toLowerCase())) fail(`"${name}" appears twice`);
    seen.add(name.toLowerCase());
    if (counts.length !== quadrats) fail(`"${name}" has ${counts.length} counts but "${species[0].name}" has ${quadrats}: give every species a count for every quadrat (0 when absent)`);
  }
  return { species, quadrats };
}

/** Parse "Species, basal area per individual" lines into a Map name → area; null when blank. Every species needs one. */
export function parseBasalAreas(text, species) {
  const rows = lines(text);
  if (!rows.length) return null;
  const names = new Map(species.map((s) => [s.name.toLowerCase(), s.name]));
  const basal = new Map();
  for (const line of rows) {
    const [name, value, ...extra] = cells(line);
    if (!name || value === undefined || extra.length) fail(`Could not read "${line.slice(0, 30)}": use "Species, basal area per individual"`);
    if (!names.has(name.toLowerCase())) fail(`Basal area given for "${name}", which is not in the counts`);
    basal.set(names.get(name.toLowerCase()), amount(value, `Basal area for ${name}`));
  }
  const missing = species.find((s) => !basal.has(s.name));
  if (missing) fail(`Add a basal area for "${missing.name}", or clear the basal-area box to skip dominance`);
  return basal;
}

/** Whitford (1949): abundance/frequency (frequency in %) below 0.025 is regular, up to 0.05 random, above it contagious. */
export const distributionPattern = (af) => (af === null ? 'Not recorded' : af < 0.025 ? 'Regular' : af <= 0.05 ? 'Random' : 'Contagious');

/** Per-species density, frequency, abundance, relative values and IVI; `basal` (Map) adds relative dominance. */
export function analyseQuadrats({ species, quadrats }, area, basal = null) {
  const rows = species.map(({ name, counts }) => {
    const n = sum(counts);
    const occupied = counts.filter((c) => c > 0).length;
    const frequency = (100 * occupied) / quadrats;
    const abundance = occupied ? n / occupied : 0;
    return {
      name, n, density: n / (quadrats * area), frequency, abundance,
      af: occupied ? abundance / frequency : null,
      dominance: basal ? n * basal.get(name) : 0,
    };
  });
  const total = (key) => sum(rows.map((r) => r[key]));
  const totals = { n: total('n'), density: total('density'), frequency: total('frequency'), dominance: total('dominance') };
  if (!(totals.n > 0)) fail('Every count is zero: record at least one individual');
  if (basal && !(totals.dominance > 0)) fail('Every basal area is zero: give at least one recorded species a basal area above zero');
  for (const r of rows) {
    r.pattern = distributionPattern(r.af);
    r.rd = (100 * r.n) / totals.n;
    r.rf = (100 * r.frequency) / totals.frequency;
    r.rdom = basal ? (100 * r.dominance) / totals.dominance : null;
    r.ivi = r.rd + r.rf + (r.rdom ?? 0);
  }
  return { rows, totals };
}
