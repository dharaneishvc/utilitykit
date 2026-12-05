import { test, expect, open } from './fixtures.js';

test.use({ serviceWorkers: 'allow' });

test('works offline after a single visit, including a new deep link', async ({ page, context }) => {
  test.setTimeout(90_000); // the first visit precaches the whole app (about 500 files), which Firefox takes several seconds to do
  await open(page, '#/t/emi-calculator');
  const result = page.locator('.results .primary output');
  await expect(result).not.toBeEmpty();
  const emi = await result.textContent();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller?.scriptURL), { timeout: 45_000 }).toBe(new URL('sw.js', page.url()).href);
  await page.getByLabel('Settings and offline app').click();
  await expect(page.locator('#offline-status')).toBeVisible();
  await expect(page.locator('#offline-status')).toContainText('Saved for offline use', { timeout: 30_000 });
  await context.setOffline(true);
  await page.reload();
  await expect(result).toHaveText(emi);

  await page.goto('about:blank');
  await open(page, '#/t/sleep-calculator?cycle=100');
  await expect(result).toHaveText('20:15 or 21:55');
  await page.getByRole('searchbox', { name: 'Search tools' }).fill('5 ft to cm');
  await expect(page.locator('a.answer')).toContainText('152.4');
  await page.locator('a.answer').click();
  await expect(result).toHaveText('152.4');
});
