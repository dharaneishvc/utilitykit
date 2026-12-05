// Renders the PNG icons and the social preview image from the SVG/HTML sources: `npm run assets`.
// Needs the Playwright Chromium used for E2E (`npx playwright install chromium`). Re-run after
// changing site/assets/icon.svg, scripts/brand/* or when the tool count changes a lot.
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import CATALOG from '../site/src/catalog.js';
import { expandCatalog } from '../site/src/registry.js';

const root = new URL('../', import.meta.url);
const out = (f) => fileURLToPath(new URL(`site/assets/${f}`, root));
const svg = (f) => readFile(fileURLToPath(new URL(f, root)), 'utf8');

const browser = await chromium.launch();
const page = await browser.newPage();

async function png(source, size, file, transparent) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>*{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${source}`);
  await page.screenshot({ path: out(file), omitBackground: transparent });
}

const icon = await svg('site/assets/icon.svg');
const maskable = await svg('scripts/brand/icon-maskable.svg');
await png(icon, 32, 'favicon-32.png', true);
await png(icon, 192, 'icon-192.png', true);
await png(icon, 512, 'icon-512.png', true);
await png(maskable, 512, 'icon-maskable-512.png', false);
await png(maskable, 180, 'apple-touch-icon.png', false); // iOS applies its own rounded mask

const total = expandCatalog(CATALOG).length;
const count = total.toLocaleString('en-IN');
const html = (await readFile(fileURLToPath(new URL('scripts/brand/og.html', root)), 'utf8')).replace('{{COUNT}}', count);
await page.setViewportSize({ width: 1200, height: 630 });
await page.setContent(html.replace('../../site/assets/icon.svg', `data:image/svg+xml,${encodeURIComponent(icon)}`));
await page.screenshot({ path: out('og.png') });

// Install-dialog screenshots of the real app (served locally; service worker off).
const PORT = 5198;
const server = spawn(process.execPath, [fileURLToPath(new URL('scripts/serve.mjs', root)), '--port', String(PORT)], { stdio: 'ignore' });
try {
  for (const [file, size, hash] of [['screenshot-wide.png', { width: 1280, height: 800 }, '#/'], ['screenshot-narrow.png', { width: 412, height: 915 }, '#/t/emi-calculator']]) {
    const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: 1, serviceWorkers: 'block', locale: 'en-IN', colorScheme: 'light' });
    const p = await ctx.newPage();
    for (let i = 0; ; i++) {
      try { await p.goto(`http://127.0.0.1:${PORT}/${hash}`); break; } catch (e) { if (i > 50) throw e; await new Promise((r) => setTimeout(r, 100)); }
    }
    await p.waitForSelector('html.ready');
    await p.waitForSelector('main h1');
    if (hash.startsWith('#/t/')) await p.waitForSelector('.results .primary output');
    await p.screenshot({ path: out(file) });
    await ctx.close();
  }
} finally {
  server.kill();
}

await browser.close();
console.log(`icons + og.png written (${count} tools)`);
