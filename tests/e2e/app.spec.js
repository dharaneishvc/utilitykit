import { readFile } from 'node:fs/promises';
import { test, expect, open, isMobile } from './fixtures.js';
import { AREAS, CATEGORIES } from '../../site/src/categories.js';
import CATALOG from '../../site/src/catalog.js';
import { expandCatalog } from '../../site/src/registry.js';

test.describe('home', () => {
  test('renders hero, popular tools, subjects and credit', async ({ page }) => {
    await open(page);
    await expect(page).toHaveTitle(/UtilityKit/);
    await expect(page.locator('h1')).toBeVisible();
    await expect(page.locator('.hero .lead')).toContainText(new RegExp(`\\d+ converters & calculators across ${CATEGORIES.length} subjects`));
    await expect(page.locator('.cat-card')).toHaveCount(CATEGORIES.length);
    expect(await page.locator('.tool-card').count()).toBeGreaterThan(6);
    const foot = page.locator('footer');
    await expect(foot).toContainText('Developed by Dharaneish V C');
    await expect(foot.getByRole('link', { name: 'LinkedIn' })).toHaveAttribute('href', 'https://www.linkedin.com/in/dharaneishvc');
    await expect(foot.locator('a[href="https://github.com/dharaneishvc"]')).toHaveText('GitHub');
    await expect(foot.getByRole('link', { name: 'Portfolio' })).toHaveAttribute('href', 'https://dharaneishvc.github.io/portfolio/');
  });

  test('example chips run a search', async ({ page }) => {
    await open(page);
    await page.locator('.hero .chip').first().click();
    await expect(page.locator('h1.search-title')).toContainText('result');
  });
});

test.describe('search', () => {
  test('conversion query shows an instant answer and opens the converter', async ({ page }, info) => {
    await open(page);
    const search = page.getByRole('searchbox', { name: 'Search tools' });
    if (isMobile(info)) {
      await expect(page.locator('.search kbd')).toBeHidden();
      await search.tap();
    }
    await search.fill('5 ft to cm');
    const answer = page.locator('a.answer');
    await expect(answer).toContainText('= 152.4');
    await expect(page).toHaveURL(/#\/\?q=5\+ft\+to\+cm/);
    await search.press('Enter');
    await expect(page).toHaveURL(/#\/t\/[\w-]+\?/);
    await expect(page.locator('#in-v')).toHaveValue('5');
    await expect(page.locator('.results .primary output')).toHaveText('152.4');
  });

  test('typo tolerant and keyboard navigable', async ({ page }) => {
    await open(page);
    await page.keyboard.press('/');
    await expect(page.locator('#q')).toBeFocused();
    await page.keyboard.type('lenght');
    await expect(page.locator('a.res').first()).toContainText(/length/i);
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('a.res').first()).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await expect(page.locator('#q')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('#q')).toHaveValue('');
    await expect(page.locator('.hero')).toBeVisible();
  });

  test('no results state suggests categories', async ({ page }) => {
    await open(page, '#/?q=zzqqxxyy');
    await expect(page.locator('h1')).toContainText('No results');
    await expect(page.locator('.cat-card').first()).toBeVisible();
  });

  test('back button restores previous view', async ({ page }) => {
    await open(page, '#/all');
    await page.locator('#q').fill('emi');
    await expect(page.locator('h1.search-title')).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/#\/all$/);
  });

  test('native digits answer a conversion, and the search text is capped', async ({ page }) => {
    await open(page);
    const box = page.getByRole('searchbox', { name: 'Search tools' });
    await expect(box).toHaveAttribute('maxlength', '200');
    await box.fill('१०० c to f');
    await expect(page.locator('a.answer')).toContainText('212');
  });

  test('a crafted very long search link stays responsive', async ({ page }) => {
    await open(page, `#/?q=${encodeURIComponent(`${' '.repeat(100000)}x`)}`);
    await expect(page.locator('h1.search-title')).toBeVisible({ timeout: 5000 });
    expect((await page.locator('#q').inputValue()).length).toBeLessThanOrEqual(200);
    await open(page, `#/?q=${encodeURIComponent('a to '.repeat(40000))}`);
    await expect(page.locator('h1.search-title')).toBeVisible({ timeout: 5000 });
  });
});

test.describe('calculator tool', () => {
  test('live result, validation, share link, reset', async ({ page }) => {
    await open(page, '#/t/emi-calculator');
    const first = page.locator('.form input[inputmode="decimal"]').first();
    const out = page.locator('.results .out');
    await expect(out.locator('.primary')).toBeVisible();
    const before = await out.locator('.primary output').textContent();

    await first.fill('abc');
    await expect(out.locator('.error')).toBeVisible();
    await expect(first).toHaveAttribute('aria-invalid', 'true');

    await first.fill('20 lakh');
    await expect(first).not.toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('.expr').first()).toContainText('20,00,000');
    await expect(out.locator('.primary output')).not.toHaveText(before);
    await expect(page).toHaveURL(/\?.*=20\+lakh/);

    // Shared URL restores state on a fresh load.
    const url = page.url();
    await page.goto('about:blank');
    await page.goto(url);
    await expect(first).toHaveValue('20 lakh');

    await page.getByRole('button', { name: 'Reset' }).click();
    await expect(page.locator('.results .primary output')).toHaveText(before);
  });

  test('typed numbers: currency and native digits work, a decimal comma is explained', async ({ page }) => {
    await open(page, '#/t/emi-calculator');
    const amount = page.locator('.form input[inputmode="decimal"]').first();
    const emi = page.locator('.results .primary output');
    const expected = await emi.textContent();
    await amount.fill('₹25,00,000');
    await expect(page.locator('.expr').first()).toContainText('= 25,00,000');
    await expect(emi).toHaveText(expected);
    await amount.fill('२५,००,०००');
    await expect(emi).toHaveText(expected);
    await amount.fill('2,5');
    await expect(page.getByRole('alert')).toContainText('Use a dot for decimals');
    await expect(amount).toHaveAttribute('aria-invalid', 'true');

    await open(page, '#/t/length-converter');
    await page.locator('#in-v').fill('1,5');
    await expect(page.getByRole('alert')).toContainText('Use a dot for decimals');
  });

  test('touch devices get a ± key, only for fields that accept negatives', async ({ page }, info) => {
    await open(page, '#/t/quadratic-equation-solver');
    const sign = page.locator('.sign');
    await expect(sign).toHaveCount(3);
    if (!isMobile(info)) {
      await expect(sign.first()).toBeHidden();
    } else {
      const c = page.locator('#in-c');
      await expect(c).toHaveValue('-6');
      await sign.nth(2).tap();
      await expect(c).toHaveValue('6');
      await expect(page).toHaveURL(/c=6/);
      await expect(page.getByText('Product of roots')).toBeVisible();
      await sign.nth(2).tap();
      await expect(c).toHaveValue('-6');
      await expect(c).toBeFocused();
    }
    await open(page, '#/t/emi-calculator');
    await expect(sign).toHaveCount(0);

    await open(page, '#/t/temperature-converter');
    await expect(sign).toHaveCount(1);
    if (isMobile(info)) {
      const answer = page.locator('.results .primary output');
      const before = await answer.textContent();
      await sign.tap();
      await expect(page.locator('#in-v')).toHaveValue('-37');
      await expect(answer).not.toHaveText(before);
      await expect(page.getByRole('button', { name: 'Change sign' })).toBeVisible();
    }
  });

  test('how-it-works, breadcrumbs and related tools', async ({ page }) => {
    await open(page, '#/t/emi-calculator');
    await expect(page.locator('nav.crumbs')).toContainText('Home');
    await expect(page.locator('.related .tool-card').first()).toBeVisible();
    await expect(page.locator('.related a[href="#/t/emi-calculator"]')).toHaveCount(0);
    await page.locator('nav.crumbs a').nth(1).click();
    await expect(page).toHaveURL(/#\/c\/finance/);
  });

  test('invalid select params visibly revert to the calculation default', async ({ page }) => {
    await open(page, '#/t/emi-calculator?view=unknown');
    await expect(page.getByRole('combobox', { name: 'Schedule', exact: true })).toHaveValue('yearly');
    await expect(page.locator('.results .primary output')).not.toBeEmpty();
    await expect(page).toHaveURL(/#\/t\/emi-calculator$/);
  });

  test('private inputs are not restored from or written to the address', async ({ page }) => {
    await open(page, '#/t/password-strength?pw=sample-from-address');
    const input = page.getByLabel('Password', { exact: true });
    await expect(input).not.toHaveValue('sample-from-address');
    await expect(page).toHaveURL(/#\/t\/password-strength$/);
    await input.fill('test-only-draft');
    await expect(page.locator('.results .primary output')).not.toBeEmpty();
    await expect(page).toHaveURL(/#\/t\/password-strength$/);
    await page.getByLabel('Settings and offline app').click();
    await page.locator('#set-dp').selectOption('2');
    await expect(input).toHaveValue('test-only-draft');
    await page.reload();
    await expect(input).not.toHaveValue('test-only-draft');

    await open(page, '#/t/aadhaar-validator?v=sample-from-address');
    await expect(page.locator('#in-v')).not.toHaveValue('sample-from-address');
    await page.locator('#in-v').fill('sample-not-an-id');
    await expect(page).toHaveURL(/#\/t\/aadhaar-validator$/);
  });
});

test.describe('unit converter', () => {
  test('swap, expressions and all-units table', async ({ page }) => {
    await open(page, '#/t/length-converter?v=1&from=m&to=cm');
    const out = page.locator('.results .primary output');
    await expect(out).toHaveText('100');
    await page.getByRole('button', { name: 'Swap units' }).click();
    await expect(out).toHaveText('0.01');
    await expect(page).toHaveURL(/from=cm&to=m/);
    await page.locator('#in-v').fill('2*50');
    await expect(out).toHaveText('1');
    await expect(page.locator('.table-wrap tbody tr').first()).toBeVisible();
    await page.locator('#in-v').fill('');
    await expect(page.locator('.results .error')).toBeVisible();
  });

  test('number-format setting regroups output', async ({ page }) => {
    await open(page, '#/t/length-converter?v=1000&from=km&to=cm');
    const out = page.locator('.results .primary output');
    await expect(out).toHaveText('10,00,00,000');
    await page.locator('details.settings summary').click();
    await page.locator('#set-grouping').selectOption('intl');
    await expect(out).toHaveText('100,000,000');
    await page.locator('#set-dp').selectOption('2');
    await expect(out).toHaveText('100,000,000.00');
  });

  test('finite extreme conversions still work and true overflow is explained', async ({ page }) => {
    await open(page, '#/t/length-converter?v=1e308&from=km&to=mi');
    const out = page.locator('.results .primary output');
    await expect(out).toContainText('6.213712');
    await page.getByRole('combobox', { name: 'To unit' }).selectOption('m');
    await expect(page.getByRole('alert')).toContainText('No finite result');
    await expect(out).toHaveCount(0);
    await page.locator('#in-v').fill('1');
    await expect(out).toHaveText('1,000');
  });
});

test.describe('saved on this device', () => {
  test('favourites, recents and settings persist across reloads and clear in one click', async ({ page }) => {
    await open(page, '#/t/bmi');
    const fav = page.getByRole('button', { name: 'Favourite' });
    await expect(fav).toHaveAttribute('aria-pressed', 'false');
    await fav.click();
    await expect(fav).toHaveAttribute('aria-pressed', 'true');
    await open(page, '#/t/emi-calculator');
    await page.getByLabel('Settings and offline app').click();
    await page.locator('#set-grouping').selectOption('intl');
    await page.locator('#set-dp').selectOption('2');
    await page.getByRole('combobox', { name: 'Theme', exact: true }).selectOption('dark');

    await page.goto('./#/');
    await page.reload();
    await expect(page.locator('html.ready')).toHaveCount(1);
    const favs = page.locator('h2', { hasText: 'Favourites' }).locator('+ .grid-cards .tool-card');
    await expect(favs).toHaveCount(1);
    await expect(favs.first()).toHaveAttribute('href', '#/t/bmi');
    await expect(page.getByLabel('Recently used tools').getByRole('link')).toHaveText(['EMI calculator', 'BMI calculator']);
    await expect(page.locator('#set-grouping')).toHaveValue('intl');
    await expect(page.locator('#set-dp')).toHaveValue('2');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

    await open(page, '#/t/length-converter?v=1000&from=km&to=cm');
    await expect(page.locator('.results .primary output')).toHaveText('100,000,000.00');
    await page.getByLabel('Settings and offline app').click();
    await page.getByRole('button', { name: 'Clear saved data' }).click();
    await expect(page.locator('#set-dp')).toHaveValue('auto');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'system');
    expect(await page.evaluate(() => localStorage.getItem('utilitykit:v1'))).toBeNull();
    await open(page);
    await expect(page.getByLabel('Recently used tools')).toHaveCount(0);
  });

  test('corrupt or hostile saved data is ignored', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('utilitykit:v1', '{"fav":["<img src=x onerror=alert(1)>","no-such-tool"],"recent":{},"settings":{"theme":"url(x)"}}'));
    await open(page);
    await expect(page.locator('h2', { hasText: 'Favourites' })).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'system');
  });
});

test.describe('tool actions', () => {
  test('failed clipboard access reports failure and cleans up the fallback field', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { throw new Error('Clipboard unavailable'); } } });
      document.execCommand = () => false;
    });
    await open(page, '#/t/length-converter');
    const button = page.getByRole('button', { name: /Copy link/ });
    await button.focus();
    await button.press('Enter');
    await expect(page.locator('#toast')).toHaveText('Could not copy to clipboard.');
    await expect(page.locator('body > textarea')).toHaveCount(0);
    await expect(button).toBeFocused();
  });

  test('native sharing sends the current calculation, including edited inputs', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'share', { configurable: true, value: async (data) => { window.sharedCalculation = data; } });
    });
    await open(page, '#/t/sleep-calculator');
    await page.locator('#in-cycle').fill('100');
    await expect(page.locator('.results .primary output')).toHaveText('20:15 or 21:55');
    await page.getByRole('button', { name: 'Share', exact: true }).click();
    expect(await page.evaluate(() => window.sharedCalculation)).toEqual({
      title: 'Sleep cycle calculator · UtilityKit', url: page.url(),
    });
    expect(page.url()).toContain('cycle=100');
  });

  test('sharing is optional and cancellation or failure preserves the calculation', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    });
    await open(page, '#/t/length-converter?v=5&from=ft&to=cm');
    const share = page.getByRole('button', { name: 'Share', exact: true });
    await expect(share).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Copy link/ })).toBeVisible();
    for (const name of ['AbortError', 'NotAllowedError']) {
      await page.evaluate((errorName) => {
        Object.defineProperty(navigator, 'share', { configurable: true, value: async () => { throw new DOMException('Share cancelled or unavailable', errorName); } });
      }, name);
      await page.locator('nav.crumbs a').first().click();
      await page.goto('./#/t/length-converter?v=5&from=ft&to=cm');
      await share.click();
      if (name === 'AbortError') await expect(page.locator('#toast')).toHaveCount(0);
      else await expect(page.locator('#toast')).toHaveText('Sharing failed. Use Copy link instead.');
      await expect(page.locator('.results .primary output')).toHaveText('152.4');
    }
  });

  test('reference table filters, restores a shared filter, and downloads the matching CSV', async ({ page }) => {
    await open(page, '#/t/periodic-table');
    const filter = page.getByLabel('Filter');
    const rows = page.locator('.table-wrap tbody tr');
    await expect(rows).toHaveCount(118);
    await filter.fill('Nitrogen');
    await expect(rows).toHaveCount(1);
    await expect(rows).toContainText('Nitrogen');
    await expect(page).toHaveURL(/f=Nitrogen$/);
    await page.reload();
    await expect(filter).toHaveValue('Nitrogen');
    await expect(rows).toHaveCount(1);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'CSV' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('periodic-table.csv');
    const csv = await readFile(await download.path(), 'utf8');
    expect(csv.split('\r\n')).toEqual([
      'Z,Symbol,Name,Atomic weight,Group,Period,Block,Category',
      expect.stringMatching(/^7,N,Nitrogen,/),
    ]);

    await filter.fill('no matching element xyz');
    await expect(page.getByText('No matching rows.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'CSV' })).toHaveCount(0);
    await filter.fill('');
    await expect(rows).toHaveCount(118);
  });

  test('copies the result, table and exact share link', async ({ page, context }, info) => {
    test.skip(info.project.name !== 'desktop', 'uses Chromium clipboard permissions; run once to avoid shared clipboard races');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await open(page, '#/t/length-converter?v=5&from=ft&to=cm');
    const clipboard = () => page.evaluate(() => navigator.clipboard.readText());
    await page.locator('.primary').getByRole('button', { name: 'Copy' }).click();
    await expect.poll(clipboard).toBe('152.4 cm');
    await expect(page.getByText('Copied to clipboard')).toBeVisible();
    await page.getByRole('button', { name: 'Copy all results' }).click();
    await expect.poll(async () => (await clipboard()).replace(/\r\n/g, '\n')).toBe('5 Foot = 152.4 cm\nConversion factor: 1 ft = 30.48 cm');
    await page.locator('.table-block').getByRole('button', { name: 'Copy' }).click();
    await expect.poll(clipboard).toMatch(/^Unit\tSymbol\tValue of 5 ft\r?\n/);
    await page.getByRole('button', { name: /Copy link/ }).click();
    await expect.poll(clipboard).toBe(page.url());
  });

  test('print mode hides app navigation without cutting off the results table', async ({ page }) => {
    await open(page, '#/t/length-converter?v=5&from=ft&to=cm');
    const table = page.getByRole('region', { name: 'All units' });
    await expect(table).toBeVisible();
    await page.emulateMedia({ media: 'print' });
    await expect(page.getByRole('banner')).toBeHidden();
    await expect(page.getByRole('button', { name: /Print/ })).toBeHidden();
    await expect(page.locator('.results .primary output')).toHaveText('152.4');
    await expect(table).toBeVisible();
    await expect(table).toHaveCSS('max-height', 'none');
    await expect(table).toHaveCSS('overflow', 'visible');
  });

  test('stopwatch starts, records a lap, stops and resets', async ({ page }) => {
    await open(page, '#/t/stopwatch');
    const timer = page.getByRole('timer');
    const laps = page.locator('.table-wrap tbody tr');
    await expect(timer).toHaveText('00:00.00');
    await page.getByRole('button', { name: 'Start' }).click();
    await expect(timer).not.toHaveText('00:00.00');
    await page.getByRole('button', { name: 'Lap', exact: true }).click();
    await expect(laps).toHaveCount(1);
    await page.getByRole('button', { name: 'Stop', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
    await page.getByRole('button', { name: 'Reset' }).click();
    await expect(timer).toHaveText('00:00.00');
    await expect(laps).toHaveCount(0);
  });
});

test.describe('interactive tool controls', () => {
  test('countdown rejects invalid durations and settings do not reset a running timer', async ({ page }) => {
    await open(page, '#/t/countdown-timer');
    const timer = page.locator('.custom');
    const minutes = timer.getByRole('spinbutton', { name: 'Minutes' });
    await minutes.fill('0');
    const start = timer.getByRole('button', { name: 'Start', exact: true });
    await expect(start).toBeDisabled();
    await expect(timer).toContainText('Set a duration above');
    await minutes.fill('60');
    await expect(minutes).toHaveAttribute('aria-invalid', 'true');
    await expect(start).toBeDisabled();
    await expect(timer.getByRole('status')).toContainText('Minutes: enter a value from 0 to 59.');
    await minutes.fill('2');
    await start.click();
    await expect(timer.getByRole('button', { name: 'Pause' })).toBeVisible();
    await page.getByLabel('Settings and offline app').click();
    await page.locator('#set-dp').selectOption('2');
    await expect(timer.getByRole('button', { name: 'Pause' })).toBeVisible();
    await expect(minutes).toHaveValue('2');
  });

  test('QR and graph controls show only fields for the selected mode', async ({ page }) => {
    await open(page, '#/t/qr-code-generator');
    const network = page.getByLabel('Network name (SSID)', { exact: true });
    const email = page.getByLabel('Email address', { exact: true });
    await expect(network).toBeHidden();
    await expect(email).toBeHidden();
    await page.locator('.custom select').first().selectOption('wifi');
    await expect(network).toBeVisible();
    await expect(email).toBeHidden();

    await open(page, '#/t/parametric-polar-plotter');
    const y = page.locator('#pp-b');
    await expect(y).toBeHidden();
    await page.locator('#pp-m').selectOption('param');
    await expect(y).toBeVisible();
  });

  test('analog clock renders real SVG hands and rejects invalid time', async ({ page }) => {
    await open(page, '#/t/analog-clock-drawing');
    const clock = page.getByRole('img', { name: 'Analog clock face' });
    await expect(clock).toBeVisible();
    expect(await clock.locator('line').last().evaluate((el) => el instanceof SVGLineElement)).toBe(true);
    const hour = page.getByRole('spinbutton', { name: /Hour/ });
    await hour.fill('24');
    await expect(hour).toHaveAttribute('aria-invalid', 'true');
    await expect(clock).toBeHidden();
    await hour.fill('0');
    await expect(clock).toBeVisible();
    await expect(page.locator('.custom [role="status"]')).toContainText('00:15');
  });
});

test.describe('navigation', () => {
  test('category page lists groups and tools', async ({ page }) => {
    await open(page, '#/c/units');
    await expect(page.locator('h1')).toBeVisible();
    expect(await page.locator('.tool-card').count()).toBeGreaterThan(10);
    await expect(page.locator('.toc .chip').first()).toBeVisible();
  });

  test('A–Z page lists every tool and jumps to a letter', async ({ page }) => {
    await open(page, '#/all');
    const total = Number((await page.locator('h1').textContent()).replace(/\D/g, ''));
    await expect(page.locator('ul.az li')).toHaveCount(total);
    await page.getByRole('navigation', { name: 'Jump to letter' }).getByRole('link', { name: 'T', exact: true }).click();
    await expect(page.locator('#az-T')).toBeInViewport();
    await expect(page.locator('#az-T')).toBeFocused();
    await expect(page).toHaveURL(/#\/all$/);
  });

  test('subjects are grouped into areas, never by class or degree', async ({ page }, info) => {
    await open(page);
    await expect(page.locator('main h2', { hasText: 'Browse by subject' })).toBeVisible();
    await expect(page.locator('main h3.area')).toHaveText(AREAS);
    for (const area of AREAS) {
      const expected = CATEGORIES.filter((c) => c.area === area).map((c) => c.name);
      await expect(page.locator('main section', { has: page.getByRole('heading', { name: area }) }).locator('.cat-card strong')).toHaveText(expected);
    }
    if (isMobile(info)) await page.locator('#menu').tap();
    const menu = page.getByRole('navigation', { name: 'Subjects' });
    for (const area of AREAS) await expect(menu.getByRole('group', { name: area })).toBeVisible();
    const labels = [...(await menu.locator('a').allTextContents()), ...(await page.locator('.cat-card').allTextContents())].join('\n');
    expect(labels).not.toMatch(/class \d|primary school|b\.?tech|b\.?sc\b|m\.?sc\b|\bmba\b|\bjee\b|\bneet\b|study by/i);
  });

  test('unknown routes show a helpful 404', async ({ page }) => {
    await open(page, '#/t/emi-calculatr');
    await expect(page.locator('h1')).toContainText(/not found/i);
    await expect(page.locator('.tool-card').first()).toBeVisible();
    await open(page, '#/c/nope');
    await expect(page.locator('h1')).toContainText(/not found/i);
    await open(page, '#/learn');
    await expect(page.locator('h1')).toHaveText('Page not found');
  });

  test('system theme follows the OS and can be overridden', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'light' });
    await open(page);
    const body = page.locator('body');
    const light = await body.evaluate((el) => getComputedStyle(el).backgroundColor);
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(body).not.toHaveCSS('background-color', light);
    await page.getByLabel('Settings and offline app').click();
    await page.getByRole('combobox', { name: 'Theme', exact: true }).selectOption('light');
    await expect(body).toHaveCSS('background-color', light);
  });

  test('keyboard skip link moves focus without changing the route', async ({ page }) => {
    await open(page);
    const skip = page.getByRole('link', { name: 'Skip to content' });
    await skip.focus();
    await expect(skip).toBeInViewport();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('main')).toBeFocused();
    await expect(page).toHaveURL(/#\/$/);
  });

  test('mobile drawer supports touch, focus, Escape and selecting the current category', async ({ page }, info) => {
    test.skip(!isMobile(info), 'mobile only');
    await open(page);
    const side = page.getByRole('navigation', { name: 'Subjects' });
    const menu = page.locator('#menu');
    const close = side.getByRole('button', { name: 'Close menu' });
    const settings = page.getByLabel('Settings and offline app');
    await expect(side).toBeHidden();
    await settings.focus();
    await page.keyboard.press('Tab');
    await expect(page.locator('#side :focus')).toHaveCount(0);
    await menu.tap();
    await expect(menu).toHaveAttribute('aria-expanded', 'true');
    await expect(side).toBeInViewport();
    await expect(close).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(side.getByRole('link', { name: 'Home', exact: true })).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(close).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    const last = AREAS.flatMap((area) => CATEGORIES.filter((c) => c.area === area)).at(-1);
    await expect(side.getByRole('link', { name: last.name, exact: false })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(close).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(side).toBeHidden();
    await expect(menu).toBeFocused();
    await menu.tap();
    await close.tap();
    await expect(side).toBeHidden();
    await expect(menu).toBeFocused();
    await menu.tap();
    await page.touchscreen.tap(page.viewportSize().width - 8, 100);
    await expect(side).toBeHidden();
    await menu.tap();
    await side.getByRole('link', { name: /Unit converters/ }).tap();
    await expect(page).toHaveURL(/#\/c\/units$/);
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    await menu.tap();
    await side.getByRole('link', { name: /Unit converters/ }).tap();
    await expect(side).toBeHidden();
    await expect(menu).toHaveAttribute('aria-expanded', 'false');
  });

  test('mobile settings stay reachable in narrow portrait and short landscape', async ({ page }, info) => {
    test.skip(!isMobile(info), 'mobile only');
    for (const viewport of [{ width: 320, height: 568 }, { width: 568, height: 320 }, { width: 768, height: 1024 }]) {
      await page.setViewportSize(viewport);
      await open(page, '#/t/emi-calculator');
      await page.getByLabel('Settings and offline app').tap();
      const pop = page.locator('.pop');
      await expect(pop).toBeVisible();
      const bounds = await pop.boundingBox();
      expect(bounds.x).toBeGreaterThanOrEqual(0);
      expect(bounds.x + bounds.width).toBeLessThanOrEqual(viewport.width);
      expect(bounds.y + bounds.height).toBeLessThanOrEqual(viewport.height);
      const theme = page.getByRole('combobox', { name: 'Theme', exact: true });
      await theme.scrollIntoViewIfNeeded();
      await expect(theme).toBeInViewport();
      await theme.selectOption('dark');
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await expect(page.locator('.results .primary output')).not.toBeEmpty();
      await page.getByLabel('Settings and offline app').tap();
    }
  });

  test('desktop sidebar is visible', async ({ page }, info) => {
    test.skip(isMobile(info), 'desktop only');
    await open(page);
    await expect(page.locator('#side')).toBeVisible();
    await expect(page.locator('#menu')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Close menu' })).toBeHidden();
  });

  test('the category drawer is built when first needed, then only re-marked on navigation', async ({ page }, info) => {
    await open(page, '#/c/finance');
    const links = page.locator('#side a');
    const current = page.locator('#side a[aria-current="page"]');
    if (isMobile(info)) {
      await expect(links).toHaveCount(0); // a hidden drawer is not laid out at startup
      await page.locator('#menu').tap();
    }
    await expect(links).toHaveCount(CATEGORIES.length + 3); // every subject, plus Home, All tools and Saved results
    await expect(current).toHaveText(/Finance/);
    await page.evaluate(() => { window.__finance = document.querySelector('#side a[href="#/c/finance"]'); });
    if (isMobile(info)) await page.keyboard.press('Escape');
    for (const [hash, name] of [['#/t/emi-calculator', /Finance/], ['#/c/physics', /Physics/], ['#/all', /All tools/], ['#/', /Home/]]) {
      await page.evaluate((h) => { location.hash = h; }, hash);
      await expect(current).toHaveCount(1);
      await expect(current).toHaveText(name);
    }
    expect(await page.evaluate(() => window.__finance === document.querySelector('#side a[href="#/c/finance"]'))).toBe(true);
  });

  test('tool counts stay whole numbers when decimal places are set', async ({ page }) => {
    const total = new Intl.NumberFormat('en-IN').format(expandCatalog(CATALOG).length);
    await page.addInitScript(() => localStorage.setItem('utilitykit:v1', JSON.stringify({ settings: { dp: '2' } })));
    await open(page);
    await expect(page.locator('.hero .lead')).toContainText(`${total} converters`);
    await expect(page.locator('#q')).toHaveAttribute('placeholder', new RegExp(`^Search ${total} tools`));
    await open(page, '#/all');
    await expect(page.locator('main h1')).toHaveText(`All ${total} tools A–Z`);
    expect(await page.locator('body').innerText()).not.toMatch(/\d\.00 (tools|converters)/);
  });

  test('no horizontal overflow on key pages', async ({ page }) => {
    for (const hash of ['#/', '#/t/emi-calculator', '#/t/length-converter', '#/c/finance', '#/?q=loan', '#/c/physics', '#/about',
      `#/?q=${'x'.repeat(160)}`, `#/t/${'x'.repeat(160)}`]) {
      await open(page, hash);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, hash).toBeLessThanOrEqual(1);
    }
  });
});

test.describe('help, feedback and display options', () => {
  test('the About page opens from the footer and the ? key, and ? still types in a field', async ({ page }) => {
    await open(page);
    await page.getByRole('link', { name: /About, privacy/ }).click();
    await expect(page).toHaveURL(/#\/about$/);
    await expect(page.locator('main h1')).toHaveText('About UtilityKit');
    await expect(page.locator('main h1')).toBeFocused();
    await expect(page).toHaveTitle(/^About & privacy/);
    for (const title of ['Privacy', 'Accuracy', 'Keyboard shortcuts', 'Offline and install', 'Accessibility', 'Feedback and source code', 'Credits']) {
      await expect(page.locator('main h2', { hasText: title })).toHaveCount(1);
    }
    await expect(page.locator('main')).toContainText('Dharaneish V C');
    for (const name of ['LinkedIn', 'GitHub', 'Portfolio']) await expect(page.locator('main').getByRole('link', { name, exact: true })).toHaveAttribute('rel', /noopener/);
    await expect(page.getByRole('link', { name: 'Open an issue on GitHub' })).toHaveAttribute('href', /\/issues\/new$/);

    await open(page, '#/c/finance');
    await page.keyboard.press('?');
    await expect(page).toHaveURL(/#\/about$/);
    await page.locator('#q').focus();
    await page.keyboard.type('a?b');
    await expect(page).toHaveURL(/#\/\?q=a%3Fb$/);
  });

  test('every tool links to a prefilled GitHub issue that carries no inputs', async ({ page }) => {
    await open(page, '#/t/length-converter?v=987654&from=km&to=cm');
    await expect(page.locator('#in-v')).toHaveValue('987654');
    const link = page.getByRole('link', { name: 'Report it on GitHub' });
    const href = await link.getAttribute('href');
    const url = new URL(href);
    expect(url.pathname).toBe('/dharaneishvc/utilitykit/issues/new');
    expect(url.searchParams.get('title')).toBe('Problem with Length converter');
    expect(url.searchParams.get('body')).toMatch(/^Tool: Length converter \(length-converter\)\nPage: http.*\/#\/t\/length-converter\n/);
    expect(href).not.toContain('987654');
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', /noopener/);
  });

  test('back to top appears on long pages and returns to the heading', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, '#/all');
    const top = page.getByRole('button', { name: 'Back to top' });
    await expect(top).toBeHidden();
    await page.evaluate(() => scrollTo(0, 3 * innerHeight));
    await expect(top).toBeVisible();
    await top.click();
    await expect(top).toBeHidden();
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await expect(page.locator('main h1')).toBeFocused();
    await open(page, '#/t/emi-calculator');
    await expect(top).toBeHidden();
  });

  test('text size scales the page, persists, and fits a 320px screen at the largest size', async ({ page }) => {
    const rootSize = () => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    await open(page);
    expect(await rootSize()).toBe(16);
    await page.getByLabel('Settings and offline app').click();
    await page.locator('#set-size').selectOption('xlarge');
    expect(await rootSize()).toBe(20);
    await page.reload();
    await expect(page.locator('html.ready')).toHaveCount(1);
    await expect(page.locator('#set-size')).toHaveValue('xlarge');
    expect(await rootSize()).toBe(20);
    await page.setViewportSize({ width: 320, height: 640 });
    for (const hash of ['#/', '#/t/emi-calculator', '#/t/length-converter', '#/c/finance', '#/c/physics', '#/about']) {
      await open(page, hash);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, hash).toBeLessThanOrEqual(1);
    }
  });

  test('a saved theme and text size are applied before the app code runs', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('utilitykit:v1', JSON.stringify({ settings: { theme: 'dark', size: 'large' } })));
    await page.route('**/src/main.js', (route) => route.fulfill({ contentType: 'text/javascript', body: '' }));
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('./');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('html')).toHaveAttribute('data-size', 'large');
    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(15, 17, 22)');
  });
});

test.describe('keep screen on', () => {
  // A stand-in for the Screen Wake Lock API that counts the locks currently held.
  const mockWakeLock = () => {
    window.__wake = { requests: 0, held: 0 };
    Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: {
      request: async () => {
        window.__wake.requests++;
        window.__wake.held++;
        const listeners = [];
        let released = false;
        return {
          addEventListener: (_, fn) => listeners.push(fn),
          release: async () => {
            if (released) return;
            released = true;
            window.__wake.held--;
            for (const fn of listeners) fn();
          },
        };
      },
    } });
  };
  const held = (page) => page.evaluate(() => window.__wake.held);

  test('timers hold the screen awake, remember the choice and let go when you leave', async ({ page }) => {
    await page.addInitScript(mockWakeLock);
    await open(page, '#/t/countdown-timer');
    const toggle = page.getByRole('button', { name: 'Keep screen on' });
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => held(page)).toBe(1);

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => held(page)).toBe(0);

    await page.reload();
    await expect(page.locator('html.ready')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Keep screen on' })).toHaveAttribute('aria-pressed', 'false');
    expect(await held(page)).toBe(0);

    await page.getByRole('button', { name: 'Keep screen on' }).click();
    await expect.poll(() => held(page)).toBe(1);
    await page.evaluate(() => { location.hash = '#/t/emi-calculator'; });
    await expect(page.locator('main h1')).toHaveText('EMI calculator');
    await expect.poll(() => held(page)).toBe(0);
    await expect(page.getByRole('button', { name: 'Keep screen on' })).toHaveCount(0);

    await page.evaluate(() => { location.hash = '#/t/stopwatch'; });
    await expect(page.getByRole('button', { name: 'Keep screen on' })).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => held(page)).toBe(1);
    await page.evaluate(() => { location.hash = '#/'; });
    await expect.poll(() => held(page)).toBe(0);
  });

  test('tools that do not need it never ask for the lock', async ({ page }) => {
    await page.addInitScript(mockWakeLock);
    await open(page, '#/t/bmi');
    await expect(page.locator('main h1')).toHaveText('BMI calculator');
    expect(await page.evaluate(() => window.__wake.requests)).toBe(0);
    await expect(page.getByRole('button', { name: 'Keep screen on' })).toHaveCount(0);
  });

  test('browsers without Wake Lock support see no switch and the timer still works', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: undefined }));
    await open(page, '#/t/pomodoro-timer');
    await expect(page.locator('main h1')).toHaveText('Pomodoro timer');
    await expect(page.getByRole('button', { name: 'Keep screen on' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Start' }).click();
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
  });
});
