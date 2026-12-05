// Theme and layout robustness: the pre-2024 palette fallback, dark-theme printing, high contrast and notch safe areas.
import { test, expect, open } from './fixtures.js';

const VARS = ['bg', 'surface', 'surface-2', 'text', 'muted', 'line', 'accent', 'accent-weak', 'error', 'error-bg', 'warn-bg', 'on-accent', 'ok'];

const palette = (page) => page.evaluate((names) => {
  const out = {};
  for (const name of names) {
    const probe = document.body.appendChild(document.createElement('i'));
    probe.style.backgroundColor = `var(--${name})`;
    out[name] = getComputedStyle(probe).backgroundColor;
    probe.remove();
  }
  return out;
}, VARS);

const setTheme = (page, theme) => page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);

for (const os of ['light', 'dark']) {
  for (const theme of ['system', 'light', 'dark']) {
    test(`fallback palette matches light-dark() (device ${os}, theme ${theme})`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: os });
      await open(page);
      await setTheme(page, theme);
      const modern = await palette(page);
      expect(Object.values(modern).every((c) => /^rgb/.test(c))).toBe(true);

      // Force the fallback block on, as a browser without light-dark() would.
      await page.route('**/*.css', async (route) => {
        const response = await route.fetch();
        const css = (await response.text()).replace('@supports not (color: light-dark(#000, #fff))', '@supports (color: #000)');
        await route.fulfill({ response, body: css });
      });
      await page.reload();
      await expect(page.locator('html.ready')).toHaveCount(1);
      const forced = await page.evaluate(() => [...document.styleSheets].some((s) => [...s.cssRules].some((r) => r.conditionText === '(color: #000)')));
      expect(forced, 'fallback block was switched on').toBe(true);
      await setTheme(page, theme);
      expect(await palette(page)).toEqual(modern);
    });
  }
}

test('printing a dark theme gives dark text on white paper', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await open(page);
  await setTheme(page, 'dark');
  const screen = await page.evaluate(() => getComputedStyle(document.body).color);
  await page.emulateMedia({ media: 'print', colorScheme: 'dark' });
  const print = await page.evaluate(() => ({ color: getComputedStyle(document.body).color, background: getComputedStyle(document.body).backgroundColor }));
  expect(screen).not.toBe('rgb(0, 0, 0)');
  expect(print).toEqual({ color: 'rgb(0, 0, 0)', background: 'rgb(255, 255, 255)' });
});

test('high-contrast mode still marks the current section', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'forced-colors emulation is Chromium-only');
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ forcedColors: 'active' });
  await open(page);
  const current = await page.locator('.side a.active').evaluate((a) => ({ style: getComputedStyle(a).outlineStyle, width: getComputedStyle(a).outlineWidth }));
  expect(current).toEqual({ style: 'solid', width: '2px' });
});

test('content clears a landscape phone notch', async ({ page, browserName }) => {
  test.skip(browserName !== 'chromium', 'safe-area emulation is Chromium-only');
  await page.setViewportSize({ width: 844, height: 390 });
  await open(page);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, left: 47, right: 47, bottom: 21 } });
  const pads = await page.evaluate(() => Object.fromEntries(['.top', 'main', '.foot', '.side'].map((sel) => {
    const s = getComputedStyle(document.querySelector(sel));
    return [sel, { left: parseFloat(s.paddingLeft), right: parseFloat(s.paddingRight), bottom: parseFloat(s.paddingBottom) }];
  })));
  for (const sel of ['.top', 'main', '.foot']) {
    expect(pads[sel].left, `${sel} left`).toBeGreaterThanOrEqual(47);
    expect(pads[sel].right, `${sel} right`).toBeGreaterThanOrEqual(47);
  }
  expect(pads['.side'].left).toBeGreaterThanOrEqual(47);
  expect(pads['.side'].bottom).toBeGreaterThanOrEqual(21);
  expect(pads['.foot'].bottom).toBeGreaterThanOrEqual(21);
});
