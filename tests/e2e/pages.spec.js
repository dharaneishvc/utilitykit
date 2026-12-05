/* eslint-disable no-empty-pattern -- Playwright hooks need a destructured first argument even when they use no fixture */
import { test, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from '../../scripts/pages.mjs';

// The deployed build adds one static page per tool and subject. Serve a fresh build the way GitHub Pages does
// (/emi-calculator answers with emi-calculator.html) and check the pages work for people and for crawlers.
test.describe.configure({ mode: 'serial' });

const PORT = 5231;
const ORIGIN = `http://localhost:${PORT}/utilitykit`;
let server;
let dir;

test.beforeAll(async ({}, testInfo) => {
  if (testInfo.project.name !== 'desktop') return;
  testInfo.setTimeout(120000); // the build writes about 2,300 files, and a full run has other workers busy
  dir = await mkdtemp(join(tmpdir(), 'uk-e2e-pages-'));
  await build(dir);
  server = spawn(process.execPath, ['scripts/serve.mjs', '--root', dir, '--port', String(PORT), '--base', '/utilitykit/'], { stdio: 'ignore' });
  for (let i = 0; i < 200; i++) { // up to 20 s: the build above and other specs can load the machine
    if (await fetch(`${ORIGIN}/`).then((r) => r.ok, () => false)) return;
    await new Promise((resolve) => { setTimeout(resolve, 100); });
  }
  throw new Error('the page server did not start');
});

test.afterAll(async () => {
  server?.kill();
  if (dir) await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); // Windows can hold a file for a moment
});

test.beforeEach(({}, testInfo) => { test.skip(testInfo.project.name !== 'desktop', 'one server, desktop only'); });

test('a tool address opens the app on that tool', async ({ page }) => {
  await page.goto(`${ORIGIN}/emi-calculator`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/EMI calculator/i);
  await expect(page).toHaveURL(`${ORIGIN}/#/t/emi-calculator`);
  await expect(page).toHaveTitle(/EMI calculator · UtilityKit/i);
  await expect(page.locator('#in-p, #in-principal, input').first()).toBeVisible();
});

test('a subject address opens that subject, and the .html form works too', async ({ page }) => {
  await page.goto(`${ORIGIN}/subject-finance`);
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Finance');
  await expect(page).toHaveURL(`${ORIGIN}/#/c/finance`);
  await page.goto(`${ORIGIN}/bmi.html`);
  await expect(page).toHaveURL(`${ORIGIN}/#/t/bmi`);
});

test('shared links with inputs keep them, and a pretty address with inputs is not rewritten', async ({ page }) => {
  await page.goto(`${ORIGIN}/emi-calculator#/t/emi-calculator?p=500000`);
  await expect(page).toHaveURL(/#\/t\/emi-calculator\?p=500000/);
  await expect(page.locator('#in-p')).toHaveValue('500000');
});

test('without JavaScript a crawler still gets the title, description, canonical link and a summary', async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(`${ORIGIN}/emi-calculator`);
  await expect(page).toHaveTitle(/EMI calculator · UtilityKit/i);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/emi-calculator$/);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /EMI/i);
  await expect(page.locator('main h1')).toHaveText(/EMI calculator/i);
  await expect(page.locator('main a[href="./#/t/emi-calculator"]')).toBeVisible();
  const ld = JSON.parse(await page.locator('script[type="application/ld+json"]').textContent());
  expect(ld['@graph'][0]['@type']).toBe('WebApplication');
  await context.close();
});

test('the sitemap lists the home page, subjects and tools', async ({ request }) => {
  const xml = await (await request.get(`${ORIGIN}/sitemap.xml`)).text();
  expect(xml).toContain('/utilitykit/emi-calculator</loc>');
  expect(xml).toContain('/utilitykit/subject-math</loc>');
  expect((xml.match(/<url>/g) || []).length).toBeGreaterThan(1000);
});
