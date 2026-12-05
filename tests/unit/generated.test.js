// Generated artefacts must match the sources, and the compact catalog must faithfully describe every tool.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { dataSources, swBlock, replaceBlock, withCount, paths, uniqueKeywords } from '../../scripts/gen.mjs';
import { units, unitNames } from '../../site/src/core/units.js';
import CATALOG, { V as CATALOG_V } from '../../site/src/catalog.js';
import SEARCH, { V as SEARCH_V } from '../../site/src/search-data.js';
import { expandCatalog, attachSearchData, loadTools } from '../../site/src/registry.js';
import { buildIndex, search } from '../../site/src/core/search.js';
import { CATEGORIES } from '../../site/src/categories.js';

const STALE = 'is stale: run `npm run gen`';
const withSearch = () => attachSearchData(expandCatalog(CATALOG), SEARCH);

test('catalog.js, search-data.js, index.html and sw.js are up to date', async () => {
  const sources = await dataSources();
  assert.equal(await readFile(paths.CATALOG, 'utf8'), sources.catalog, `site/src/catalog.js ${STALE}`);
  assert.equal(await readFile(paths.SEARCH, 'utf8'), sources.search, `site/src/search-data.js ${STALE}`);
  const html = await readFile(paths.INDEX, 'utf8');
  assert.equal(html, withCount(html, sources.total), `the tool count in site/index.html ${STALE}`);
  const sw = await readFile(paths.SW, 'utf8');
  assert.equal(sw, replaceBlock(sw, await swBlock(sources)), `site/sw.js precache list ${STALE}`);
});

test('withCount rewrites every quoted tool count and nothing else', () => {
  const html = '<meta content="1,389 free unit converters and calculators"><b>UtilityKit · 5 free converters &amp; x</b> 2 free tools';
  assert.equal(withCount(html, 1711), '<meta content="1,711 free unit converters and calculators"><b>UtilityKit · 1,711 free converters &amp; x</b> 2 free tools');
});

test('the catalog and its search data carry the same version and one row per tool', () => {
  assert.equal(CATALOG_V, SEARCH_V);
  assert.equal(SEARCH.length, expandCatalog(CATALOG).length);
});

test('catalog metadata matches every tool definition', async () => {
  const meta = new Map(withSearch().map((t) => [t.id, t]));
  const tools = await loadTools({ strict: true });
  assert.equal(meta.size, tools.length);
  for (const t of tools) {
    const m = meta.get(t.id);
    assert.ok(m, t.id);
    for (const k of ['cat', 'group', 'name', 'desc', 'type']) assert.equal(m[k], t[k], `${t.id}.${k}`);
    assert.deepEqual(m.keywords, uniqueKeywords(t), `${t.id}.keywords`);
    if (t.type === 'units') {
      const full = units(t);
      assert.deepEqual(m.units.map((u) => u.id), full.map((u) => u.id));
      m.units.forEach((u, i) => assert.deepEqual(new Set(unitNames(u)), new Set(unitNames(full[i])), `${t.id}.${u.id} search names`));
    }
  }
});

test('index.html modulepreloads exactly the static import graph of main.js (no waterfall)', async () => {
  const site = new URL('../../site/', import.meta.url);
  const seen = new Set();
  const visit = async (rel) => {
    if (seen.has(rel)) return;
    seen.add(rel);
    const src = await readFile(new URL(rel, site), 'utf8');
    for (const [, spec] of src.matchAll(/^\s*(?:import|export)\b[^'"]*?from\s*'(\.[^']+)'|^\s*import\s*'(\.[^']+)'/gm)) {
      if (spec) await visit(new URL(spec, new URL(rel, site)).href.slice(site.href.length));
    }
  };
  await visit('src/main.js');
  const html = await readFile(new URL('index.html', site), 'utf8');
  const preloads = new Set([...html.matchAll(/rel="modulepreload" href="([^"]+)"/g)].map((m) => m[1]));
  assert.deepEqual([...preloads].sort(), [...seen].sort());
});

test('metadata-only index finds tools and defers conversion until the tool is loaded', async () => {
  const metas = withSearch();
  const ix = buildIndex(metas, CATEGORIES);
  assert.ok(search(ix, 'emi').results.some((r) => r.tool.id === 'emi-calculator'));
  const pending = search(ix, '5 ft to cm', { getFull: () => null }).answer;
  assert.equal(pending.pending, true);
  assert.equal(pending.tool.cat, 'units');
  const full = new Map((await loadTools({ cats: ['units'], strict: true })).map((t) => [t.id, t]));
  const ans = search(ix, '5 ft to cm', { getFull: (m) => full.get(m.id) || null }).answer;
  assert.ok(Math.abs(ans.y - 152.4) < 1e-9);
});

test('without the search data the index still finds tools by name and description', () => {
  const ix = buildIndex(expandCatalog(CATALOG), CATEGORIES);
  assert.ok(search(ix, 'emi calculator').results.some((r) => r.tool.id === 'emi-calculator'));
  assert.equal(search(ix, '5 ft to cm').answer, null);
});

test('search aliases for removed duplicate tools resolve to their retained tools', () => {
  const ix = buildIndex(withSearch(), CATEGORIES);
  for (const [query, id] of [
    ['butter converter', 'cups-to-grams'],
    ['loan amortization schedule', 'emi-calculator'],
    ['twos complement', 'signed-number-representations'],
    ['IST UTC converter', 'utc-offset-converter'],
  ]) {
    assert.ok(search(ix, query).results.some((r) => r.tool.id === id), `${query} should find ${id}`);
  }
});

test('the exact name of a tool finds it first (every 5th tool of the catalogue)', () => {
  const metas = withSearch();
  const ix = buildIndex(metas, CATEGORIES);
  metas.forEach((m, i) => {
    if (i % 5 === 0) assert.equal(search(ix, m.name).results[0]?.tool.id, m.id, `searching "${m.name}"`);
  });
});

test('everyday queries, with numbers, units, filler and typos, put the intended tool at or near the top', () => {
  const ix = buildIndex(withSearch(), CATEGORIES);
  // [query, expected tool, the lowest rank that is still acceptable (default: first)]
  const cases = [
    ['emi 5 lakh 8.5% 20 years', 'emi-calculator'], ['home loan emi', 'emi-calculator'], ['emi on 20 lakh for 15 years at 9%', 'emi-calculator'],
    ['sip 5000 per month 12% 10 years', 'sip-calculator'], ['gst 18% on 1000', 'gst-calculator'], ['what is 18% gst on 2500', 'gst-calculator'],
    ['hra 25000 rent 15000', 'hra-exemption-calculator'], ['ppf 1.5 lakh 15 years', 'long-term-savings-ppf'], ['sukanya samriddhi', 'long-term-savings-ppf'],
    ['fd 2 lakh 7% 3 years', 'fixed-deposit-calculator'], ['kisan vikas patra', 'fixed-deposit-calculator'],
    ['compound interest 1 lakh 8% 5 years', 'compound-interest-calculator'], ['simple interest 10000 5% 3 years', 'simple-interest-calculator'],
    ['income tax 12 lakh', 'income-tax-slab-calculator'], ['tip 15% 2400', 'tip-calculator'], ['discount 20% on 1500', 'discount-calculator', 3],
    ['split 2400 among 5 people', 'bill-split-calculator', 10], ['gratuity calculator', 'gratuity-calculator'], ['ctc to in hand', 'ctc-to-in-hand-salary-calculator'],
    ['cm to feet and inches', 'length-converter'], ['bigha to acre', 'indian-land-converter'], ['marla to sq ft', 'indian-land-converter'],
    ['cooking measurements', 'cooking-volume-converter'], ['lenght', 'length-converter'], ['temprature', 'temperature-converter'],
    ['gcd and lcm', 'lcm-calculator'], ['gcd and lcm', 'gcd-hcf-calculator', 3], ['npv irr', 'npv-calculator', 4], ['npv irr', 'irr-calculator', 4],
    ['mean of 4 8 15 16 23 42', 'mean-median-mode'], ['20 factorial', 'factorial-calculator'], ['10 choose 3', 'combination-calculator'], ['nCr 10 3', 'combination-calculator'],
    ['quadratic equation solver', 'quadratic-equation-solver'], ['area of circle radius 5', 'circle-calculator'], ['volume of cylinder radius 3 height 10', 'cylinder-calculator'],
    ['prime numbers up to 100', 'prime-number-checker', 2], ['prime numbers up to 100', 'hundred-chart-explorer', 2], ['binary to decimal', 'number-base-converter', 5], ['convert #ff5733 to rgb', 'color-converter'],
    ['percentage calculator', 'percentage-calculator'], ['age calculator 1990', 'age-calculator'], ['cgpa 8.5 to percentage', 'cgpa-to-percentage'],
    ['molar mass of nacl', 'molar-mass'], ['moles in 10 g of water', 'mole-mass-particles'], ['bernoulli', 'bernoulli-equation'], ['ohms law', 'ohms-law'],
    ['resistors in parallel', 'resistor-series-parallel'], ['555 timer', 'timer-555'], ['3 phase power 400v 10a', 'three-phase-power', 4],
    ['rot13', 'rot13'], ['ro13 and rot47', 'rot13'], ['bmi 70 kg 175 cm', 'bmi'], ['drug dose by weight', 'dose-by-weight', 3],
    ['urea per acre', 'fertilizer-npk'], ['plaster quantity', 'plaster-calculator'],
  ];
  for (const [query, id, max = 1] of cases) {
    const rank = search(ix, query).results.findIndex((r) => r.tool.id === id) + 1;
    assert.ok(rank >= 1 && rank <= max, `"${query}" should rank ${id} ${max === 1 ? 'first' : `in the top ${max}`}, but it is ${rank ? `number ${rank}` : 'missing'}`);
  }
});
