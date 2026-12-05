// Shared Playwright fixtures: every test fails on uncaught page errors or console errors.
import { test as base, expect } from '@playwright/test';

export const test = base.extend({
  page: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
    await page.addInitScript(() => document.addEventListener('securitypolicyviolation', (e) => console.error(`CSP violation: ${e.violatedDirective} ${e.blockedURI}`)));
    await use(page);
    expect(errors, 'no runtime errors').toEqual([]);
  },
});

export { expect };

/** Navigate to a hash route and wait until the app has rendered. */
export async function open(page, hash = '#/') {
  await page.goto(`./${hash}`);
  await expect(page.locator('html.ready')).toHaveCount(1);
}

export const isMobile = (testInfo) => testInfo.project.use.isMobile === true;

/**
 * Browse pages draw sections below the fold only when they scroll near (content-visibility on `.defer`). A sweep that inspects every
 * element, such as the layout and accessibility audits, calls this before navigating so that nothing is skipped.
 */
export const renderEverything = (page) => page.addInitScript(() => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync('.defer { content-visibility: visible !important; }');
  document.adoptedStyleSheets = [sheet];
});
