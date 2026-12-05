// Bibliometrics: h, g, i-index, m-quotient and e-index from citation counts; journal impact factor; Bradford zones.

import { fail, parseList } from '../core/kit.js';

export const MAX_PAPERS = 2000;
const MAX_CITES = 1e9;
const TABLE_ROWS = 200;
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const isqrt = (n) => {
  let r = Math.floor(Math.sqrt(n));
  while (r * r > n) r--;
  while ((r + 1) * (r + 1) <= n) r++;
  return r;
};

/** Whole numbers of at least `min`, separated by commas, spaces or lines. */
export function parseCounts(text, { label, min }) {
  const xs = parseList(text, { min: 1, label });
  if (xs.length > MAX_PAPERS) fail(`${label}: enter at most ${MAX_PAPERS} numbers.`);
  const bad = xs.find((x) => !Number.isInteger(x) || x < min || x > MAX_CITES);
  if (bad !== undefined) fail(`${label}: every number must be a whole number from ${min} to ${MAX_CITES}; "${bad}" is not.`);
  return xs;
}

/** h (Hirsch), g (Egghe, padding with zero-cited papers if needed), i-k, m-quotient and e-index (Zhang). */
export function authorIndices(cites, years, k) {
  const sorted = [...cites].sort((a, b) => b - a);
  const cumulative = sorted.map((_, i) => sum(sorted.slice(0, i + 1)));
  const total = cumulative.at(-1);
  const h = sorted.filter((c, i) => c >= i + 1).length;
  let g = cumulative.reduce((best, c, i) => (c >= (i + 1) ** 2 ? i + 1 : best), 0);
  g = Math.max(g, isqrt(total));
  const core = h ? cumulative[h - 1] : 0;
  return {
    sorted, cumulative, total, h, g, core, papers: sorted.length,
    iIndex: sorted.filter((c) => c >= k).length, m: h / years, e: Math.sqrt(core - h * h), mean: total / sorted.length,
  };
}

/** Rows and table for the author mode. */
export function authorOutput(cites, years, k) {
  const r = authorIndices(cites, years, k);
  const shown = Math.min(r.papers, TABLE_ROWS);
  return {
    rows: [
      { label: 'h-index', value: r.h, fmt: 'int', hint: `${r.h} papers have at least ${r.h} citations each` },
      { label: 'g-index', value: r.g, fmt: 'int', hint: `The top ${r.g} papers together have at least ${r.g}² = ${r.g * r.g} citations` },
      { label: `i${k}-index`, value: r.iIndex, fmt: 'int', hint: `Papers with at least ${k} citations` },
      { label: 'm-quotient (h ÷ years)', value: r.m, fmt: 3 },
      { label: 'Papers', value: r.papers, fmt: 'int' },
      { label: 'Total citations', value: r.total, fmt: 'int' },
      { label: 'Mean citations per paper', value: r.mean, fmt: 2 },
      { label: 'h-core citations', value: r.core, fmt: 'int', hint: 'Citations to the h most cited papers' },
      { label: 'e-index', value: r.e, fmt: 2, hint: 'Citations of the h-core beyond the h² needed for h; √(h-core citations − h²)' },
    ],
    table: {
      caption: r.papers > shown ? `The ${shown} most cited of ${r.papers} papers` : 'Papers ranked by citations',
      head: ['Rank', 'Citations', 'Cumulative citations', 'Rank²'],
      rows: r.sorted.slice(0, shown).map((c, i) => [i + 1, c, r.cumulative[i], (i + 1) ** 2]),
    },
  };
}

/** Rows for the journal impact factor, with and without self-citations. */
export function impactOutput(citations, items, selfCites) {
  if (selfCites != null && selfCites > citations) fail('Self-citations cannot be more than the total citations.');
  const rows = [{ label: 'Journal impact factor', value: citations / items, fmt: 3, hint: `${citations} citations ÷ ${items} citable items` }];
  if (selfCites != null) {
    rows.push({ label: 'Without self-citations', value: (citations - selfCites) / items, fmt: 3 });
    rows.push({ label: 'Self-citation share', value: citations ? (selfCites / citations) * 100 : 0, fmt: 'pct' });
  }
  return { rows, note: 'Impact factor of year Y = citations received in Y by items published in Y−1 and Y−2 ÷ citable items published in those two years. The database that supplies the counts decides what is citable.' };
}

/** Bradford (1934): rank journals by yield and cut where the cumulative articles are closest to each equal share. */
export function bradford(yields, zones) {
  const sorted = [...yields].sort((a, b) => b - a);
  const n = sorted.length;
  if (n < zones) fail(`Enter at least ${zones} journals for ${zones} zones.`);
  const cumulative = sorted.map((_, i) => sum(sorted.slice(0, i + 1)));
  const total = cumulative[n - 1];
  const cuts = [0];
  for (let z = 1; z < zones; z++) {
    const target = (total * z) / zones;
    let best = cuts[z - 1] + 1;
    for (let i = best; i <= n - (zones - z); i++) if (Math.abs(cumulative[i - 1] - target) < Math.abs(cumulative[best - 1] - target)) best = i;
    cuts.push(best);
  }
  cuts.push(n);
  const parts = Array.from({ length: zones }, (_, z) => {
    const journals = cuts[z + 1] - cuts[z];
    const articles = sum(sorted.slice(cuts[z], cuts[z + 1]));
    return { journals, articles };
  });
  return { sorted, total, parts, multiplier: parts[1].journals / parts[0].journals };
}

export function bradfordOutput(yields, zones) {
  const r = bradford(yields, zones);
  const ratios = r.parts.slice(1).map((p, z) => p.journals / r.parts[z].journals);
  return {
    rows: [
      { label: 'Journals in each zone', value: r.parts.map((p) => p.journals).join(' : '), hint: 'Zone 1 is the core: the most productive journals' },
      { label: 'Bradford multiplier', value: r.multiplier, fmt: 2, hint: 'Journals in zone 2 ÷ journals in zone 1' },
      ratios.length > 1 && { label: 'Ratios of successive zones', value: ratios.map((x) => x.toFixed(2)).join(' : ') },
      { label: 'Articles in each zone', value: r.parts.map((p) => p.articles).join(' : ') },
      { label: 'Journals and articles', value: `${r.sorted.length} journals, ${r.total} articles` },
    ],
    table: {
      caption: `Bradford zones, each close to one ${zones === 2 ? 'half' : `1/${zones}`} of the articles`,
      head: ['Zone', 'Journals', 'Articles', 'Share of articles', 'Mean articles per journal'],
      rows: r.parts.map((p, z) => [`Zone ${z + 1}`, p.journals, p.articles, Math.round((p.articles / r.total) * 1000) / 10, Math.round((p.articles / p.journals) * 100) / 100]),
    },
    note: 'Bradford’s law of scattering: the journals fall into zones that each yield about the same number of articles, with journal counts roughly in the ratio 1 : n : n², and so on.',
  };
}
