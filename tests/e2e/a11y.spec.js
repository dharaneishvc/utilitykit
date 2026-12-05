import AxeBuilder from '@axe-core/playwright';
import { test, expect, open, isMobile, renderEverything } from './fixtures.js';

// Axe cannot judge what has not been laid out, so these audits draw the whole of every browse page.
test.beforeEach(({ page }) => renderEverything(page));

const PAGES = ['#/', '#/?q=loan', '#/c/finance', '#/c/physics', '#/all', '#/about', '#/saved', '#/t/emi-calculator', '#/t/length-converter', '#/t/function-plotter', '#/t/keypad-calculator', '#/t/nope'];

async function checkPage(page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(', ')}`)).toEqual([]);
}

for (const hash of PAGES) {
  test(`no serious axe violations on ${hash}`, async ({ page }) => {
    if (hash === '#/all') test.setTimeout(90_000);
    await open(page, hash);
    if (hash.startsWith('#/t/') && hash !== '#/t/nope') await expect(page.locator('.tool-body')).toBeVisible();
    await checkPage(page);
  });
}

test('no serious axe violations with settings open and an invalid input', async ({ page }) => {
  await open(page, '#/t/length-converter');
  await page.getByRole('textbox', { name: 'Value', exact: true }).fill('invalid');
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByLabel('Settings and offline app').click();
  await expect(page.getByRole('combobox', { name: 'Theme', exact: true })).toBeVisible();
  await checkPage(page);
});

test('no serious axe violations with the mobile drawer open', async ({ page }, info) => {
  test.skip(!isMobile(info), 'mobile only');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  await page.getByRole('button', { name: 'Subjects' }).tap();
  const drawer = page.getByRole('navigation', { name: 'Subjects' });
  await expect(drawer).toBeInViewport();
  await expect(drawer).toHaveCSS('transition-duration', '0s');
  await checkPage(page);
});

test('dark theme keeps contrast', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await open(page, '#/t/emi-calculator');
  const { violations } = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
  expect(violations.flatMap((v) => v.nodes.map((n) => n.target.join(' ')))).toEqual([]);
});
