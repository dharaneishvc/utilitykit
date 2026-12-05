// Layout robustness from a 320 px phone (and the WCAG 400% zoom size) up to a 2560 px monitor: no sideways
// scrolling, nothing sticking out of the screen or clipped by its own box, usable touch targets, readable
// text, and a focused field that is not hidden under the sticky header.
import { test, expect, open, renderEverything } from './fixtures.js';

const VIEWPORTS = [
  [320, 256, 'WCAG 400% zoom'], [320, 568, 'small phone'], [360, 740, 'Android phone'], [375, 667, 'iPhone SE'],
  [390, 844, 'iPhone 14'], [430, 932, 'large phone'], [568, 320, 'small phone, landscape'], [740, 360, 'phone, landscape'],
  [768, 1024, 'tablet, portrait'], [820, 1180, 'large tablet'], [1024, 768, 'tablet, landscape'], [1180, 820, 'large tablet, landscape'],
  [1280, 800, 'laptop'], [1440, 900, 'desktop'], [1920, 1080, 'full HD'], [2560, 1440, 'QHD'],
];

const PAGES = [
  '#/', '#/?q=loan', '#/?q=5+ft+to+cm', '#/?q=12*3%2B4', '#/?q=zzzzqx', '#/?q=5+ft+10+in+to+cm', '#/?q=what+percent+is+30+of+120',
  '#/?q=123456789012+ft+98765432109876543210+in+to+cm', '#/c/finance', '#/c/physics', '#/c/units', '#/c/clinical', '#/c/sports',
  '#/c/humanities', '#/c/languages', '#/all', '#/about', '#/saved',
  '#/t/emi-calculator', '#/t/length-converter', '#/t/periodic-table', '#/t/z-table', '#/t/stopwatch', '#/t/function-plotter',
  '#/t/qr-code-generator', '#/t/triangle-centres-calculator', '#/t/matrix-calculator', '#/t/keypad-calculator',
  '#/t/tenses-chart-with-passive-voice', '#/no-such-page',
];

/** Runs inside the page; returns a list of human-readable problems. */
function audit() {
  const vw = document.documentElement.clientWidth;
  const problems = [];
  const label = (el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).join('.')}` : ''}`;
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
  };
  const insideScroller = (el) => {
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      if (['auto', 'scroll', 'hidden', 'clip'].includes(getComputedStyle(p).overflowX)) return true;
    }
    return false;
  };
  const doc = document.documentElement;
  if (doc.scrollWidth > vw + 1) problems.push(`the page scrolls sideways by ${doc.scrollWidth - vw}px`);

  for (const el of document.querySelectorAll('header *, main *, footer *')) {
    if (el.closest('.skip') || !shown(el)) continue;
    const r = el.getBoundingClientRect();
    if ((r.right > vw + 1 || r.left < -1) && !insideScroller(el)) problems.push(`${label(el)} spans ${Math.round(r.left)}..${Math.round(r.right)} on a ${vw}px screen`);
    const s = getComputedStyle(el);
    if ((s.overflowX === 'hidden' || s.overflowX === 'clip') && el.scrollWidth > el.clientWidth + 1 && !el.matches('.canvas-wrap, input')) { // a text field scrolls long text by design
      problems.push(`${label(el)} clips ${el.scrollWidth - el.clientWidth}px of its content`);
    }
    if (el.matches('button, select, textarea, summary, .btn, .icon-btn, input:not([type="checkbox"]), a.chip, .field.check') && (r.width < 24 || r.height < 24)) {
      problems.push(`${label(el)} is a ${Math.round(r.width)}x${Math.round(r.height)} touch target (24x24 minimum)`);
    }
    const ownText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (ownText && parseFloat(s.fontSize) < 11.5) problems.push(`${label(el)} text is ${s.fontSize}`);
  }
  const header = document.querySelector('header.top');
  if (header && header.getBoundingClientRect().height > innerHeight * 0.46) problems.push(`the sticky header takes ${Math.round(header.getBoundingClientRect().height)}px of a ${innerHeight}px screen`);
  const layout = document.querySelector('.layout');
  if (layout && layout.getBoundingClientRect().width > 1321) problems.push(`the content is ${Math.round(layout.getBoundingClientRect().width)}px wide (1320 maximum)`);
  return problems;
}

async function sweep(page, label) {
  await renderEverything(page); // the audit inspects every element, so nothing may be left unlaid-out below the fold
  const failures = [];
  for (const hash of PAGES) {
    await open(page, hash);
    await expect(page.locator('main h1').first()).toBeVisible();
    const problems = await page.evaluate(audit);
    if (problems.length) failures.push(`${hash}\n    ${[...new Set(problems)].slice(0, 6).join('\n    ')}`);
  }
  expect(failures, `${label}\n${failures.join('\n')}`).toEqual([]);
}

test.describe('layout across screen sizes', () => {
  test.describe.configure({ timeout: 180_000 });
  test.beforeEach(async ({ page: _page }, info) => test.skip(info.project.name !== 'desktop', 'resizes the viewport itself; one project is enough'));

  for (const [width, height, name] of VIEWPORTS) {
    test(`${width}x${height} (${name})`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await sweep(page, `${width}x${height}`);
    });
  }

  for (const [width, height] of [[320, 568], [768, 1024], [1280, 800]]) {
    test(`${width}x${height} with the largest text and dark theme`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: 'dark' });
      await page.addInitScript(() => localStorage.setItem('utilitykit:v1', JSON.stringify({ settings: { size: 'xlarge', theme: 'dark' } })));
      await page.setViewportSize({ width, height });
      await sweep(page, `${width}x${height} xlarge dark`);
    });
  }

  test('a focused field is never hidden under the sticky header', async ({ page }) => {
    for (const [width, height] of [[320, 256], [568, 320], [390, 844], [1280, 800]]) {
      await page.setViewportSize({ width, height });
      await open(page, '#/t/emi-calculator');
      const headerBottom = await page.evaluate(() => document.querySelector('header.top').getBoundingClientRect().bottom);
      for (const which of ['first', 'last']) {
        const field = page.locator('.panel .form :is(input, select)')[which]();
        await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
        await field.focus();
        const top = await field.evaluate((el) => el.getBoundingClientRect().top);
        expect(top, `${which} field at ${width}x${height}`).toBeGreaterThanOrEqual(headerBottom - 1);
      }
    }
  });
});
