// Smoke-renders every tool in the real browser: heading, inputs/results present, no runtime errors.
// One SPA session per category keeps it fast (hash navigation, no reloads).
import { test, expect, open, isMobile } from './fixtures.js';
import { CATEGORIES } from '../../site/src/categories.js';
import CATALOG from '../../site/src/catalog.js';
import { expandCatalog } from '../../site/src/registry.js';

const catalog = expandCatalog(CATALOG);

test.describe.configure({ mode: 'parallel' });

for (const cat of CATEGORIES) {
  test(`every ${cat.id} tool renders`, async ({ page }, info) => {
    test.skip(isMobile(info) && !process.env.UK_FULL, 'desktop covers the sweep; set UK_FULL=1 for mobile too');
    test.setTimeout(120_000);
    if (isMobile(info)) await page.setViewportSize({ width: 320, height: 568 });
    await open(page, `#/c/${cat.id}`);
    const tools = catalog.filter((tool) => tool.cat === cat.id);
    const listed = await page.locator('.tool-card').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
    expect(listed.sort()).toEqual(tools.map(({ id }) => `#/t/${id}`).sort());
    const problems = [];
    for (const { id, name } of tools) {
      await page.evaluate((hash) => new Promise((resolve) => {
        window.addEventListener('hashchange', () => resolve(), { once: true });
        location.hash = hash;
      }), `#/t/${id}`);
      const body = page.locator('.tool-body');
      await expect(body).toBeVisible();
      const state = await body.evaluate((el) => {
        const heading = el.closest('main').querySelector('h1');
        const { scrollWidth, clientWidth } = document.documentElement;
        const errors = [...el.querySelectorAll('.error')].filter((node) => node.getClientRects().length);
        return {
          heading: heading?.textContent,
          headingVisible: heading?.getClientRects().length > 0 && getComputedStyle(heading).visibility === 'visible',
          hasContent: (el.querySelector('.custom') || el).childElementCount > 0,
          overflow: scrollWidth - clientWidth,
          errors: errors.map((node) => node.textContent),
        };
      });
      if (state.heading !== name || !state.headingVisible || !state.hasContent) problems.push(`${id}: missing heading or body`);
      if (state.overflow > 1) problems.push(`${id}: ${state.overflow}px horizontal page overflow`);
      for (const error of state.errors) problems.push(`${id}: ${error}`);
    }
    expect(problems).toEqual([]);
  });
}
