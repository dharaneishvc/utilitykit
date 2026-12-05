// Features added around results and search: share as a message, saved results, backup and restore, Hindi and
// arithmetic search, the keypad calculator, and how search copes while its keyword file is still loading.
import { readFile } from 'node:fs/promises';
import { test, expect, open } from './fixtures.js';

const clipboard = (page) => page.evaluate(() => navigator.clipboard.readText());

test.describe('share a result', () => {
  test('copies a ready-to-paste message with the inputs, the results and the link', async ({ page, context }, info) => {
    test.skip(info.project.name !== 'desktop', 'uses Chromium clipboard permissions; run once to avoid shared clipboard races');
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await open(page, '#/t/emi-calculator?p=500000');
    await page.getByRole('button', { name: 'Copy as message' }).click();
    await expect(page.getByText('Copied to clipboard')).toBeVisible();
    const text = (await clipboard(page)).replace(/\r\n/g, '\n');
    const lines = text.split('\n');
    expect(lines[0]).toBe('EMI calculator');
    expect(lines[1]).toMatch(/^Loan amount 500000 /);
    expect(text).toMatch(/\nMonthly EMI: [\d,.]+/);
    expect(lines.at(-1)).toBe(`UtilityKit: ${page.url()}`);
  });

  test('"Share result" hands the same text to the system share sheet, and a cancelled share is silent', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'share', { configurable: true, value: async (data) => { window.sharedResult = data; } });
    });
    await open(page, '#/t/bmi');
    await page.getByRole('button', { name: 'Share result' }).click();
    const shared = await page.evaluate(() => window.sharedResult);
    expect(Object.keys(shared)).toEqual(['text']);
    expect(shared.text.split('\n')[0]).toBe('BMI calculator');
    expect(shared.text).toContain(`UtilityKit: ${page.url()}`);

    await page.evaluate(() => {
      Object.defineProperty(navigator, 'share', { configurable: true, value: async () => { throw new DOMException('cancelled', 'AbortError'); } });
    });
    await page.getByRole('button', { name: 'Share result' }).click();
    await expect(page.locator('#toast')).toHaveCount(0);
  });

  test('tools that keep their inputs private offer neither message nor save', async ({ page }) => {
    await open(page, '#/t/password-strength');
    await expect(page.locator('.results .primary')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Copy as message' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Share result' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Save/ })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Copy link' })).toBeVisible();
  });
});

test.describe('saved results', () => {
  test('save a result, find it on the Saved page with its inputs, then remove it', async ({ page }) => {
    await open(page, '#/t/emi-calculator?p=500000');
    await page.getByRole('button', { name: /Save/ }).click();
    await expect(page.locator('#toast')).toHaveText('Result saved on this device');
    await open(page, '#/saved');
    const item = page.locator('.saved-item');
    await expect(item).toHaveCount(1);
    await expect(item.locator('strong')).toHaveText('EMI calculator');
    await expect(item.locator('.desc')).toContainText('Monthly EMI');
    await item.locator('a.res').click();
    await expect(page).toHaveURL(/#\/t\/emi-calculator\?p=500000/);
    await expect(page.locator('#in-p')).toHaveValue('500000');

    await page.goto('./#/saved');
    await page.getByRole('button', { name: 'Remove saved result for EMI calculator' }).click();
    await expect(page.getByText('Nothing saved yet.')).toBeVisible();
  });

  test('saving the same inputs again keeps one entry, and "Clear saved data" removes everything', async ({ page }) => {
    await open(page, '#/t/bmi');
    const save = page.getByRole('button', { name: /Save/ });
    await save.click();
    await save.click();
    await open(page, '#/saved');
    await expect(page.locator('.saved-item')).toHaveCount(1);
    await page.getByLabel('Settings and offline app').click();
    await page.getByRole('button', { name: 'Clear saved data' }).click();
    expect(await page.evaluate(() => [localStorage.getItem('utilitykit:v1'), localStorage.getItem('utilitykit:saved:v1')])).toEqual([null, null]);
    await open(page, '#/saved');
    await expect(page.getByText('Nothing saved yet.')).toBeVisible();
  });

  test('"Remove all" asks first and honours the answer', async ({ page }) => {
    await open(page, '#/t/bmi');
    await page.getByRole('button', { name: /Save/ }).click();
    await open(page, '#/saved');
    const answers = [false, true]; // refuse the first prompt, accept the second
    page.on('dialog', (dialog) => (answers.shift() ? dialog.accept() : dialog.dismiss()));
    await page.getByRole('button', { name: 'Remove all saved results' }).click();
    await expect(page.locator('.saved-item')).toHaveCount(1);
    await page.getByRole('button', { name: 'Remove all saved results' }).click();
    await expect(page.getByText('Nothing saved yet.')).toBeVisible();
  });

  test('hostile or corrupt saved data is ignored', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('utilitykit:saved:v1', JSON.stringify([
      { id: '<img src=x onerror=alert(1)>', q: '', s: 'x' }, { id: 'no-such-tool', q: 'a=1', s: 'ghost' }, { id: 'bmi', q: 'h=170', s: '<b>bold</b>' }, 'junk', null,
    ])));
    await open(page, '#/saved');
    await expect(page.locator('.saved-item')).toHaveCount(1);
    await expect(page.locator('.saved-item .desc')).toHaveText('<b>bold</b>');
    await expect(page.locator('.saved-item b')).toHaveCount(0);
  });

  test('the menu shows how many results are saved', async ({ page }, info) => {
    await open(page, '#/t/bmi');
    await page.getByRole('button', { name: /Save/ }).click();
    if (info.project.use.isMobile) await page.getByRole('button', { name: 'Subjects' }).click();
    await expect(page.locator('#side a[href="#/saved"]')).toContainText('1');
  });
});

test.describe('backup and restore', () => {
  test('download a backup, clear everything, restore it', async ({ page }) => {
    await open(page, '#/t/bmi');
    await page.getByRole('button', { name: 'Favourite' }).click();
    await page.getByRole('button', { name: /Save/ }).click();
    await open(page, '#/about');
    await expect(page.getByText('1 favourite tool and 1 saved result live in this browser only')).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download backup' }).click()]);
    expect(download.suggestedFilename()).toMatch(/^utilitykit-backup-\d{4}-\d{2}-\d{2}\.json$/);
    const raw = await readFile(await download.path(), 'utf8');
    const backup = JSON.parse(raw);
    expect(backup).toMatchObject({ app: 'UtilityKit', version: 1, fav: ['bmi'], recent: ['bmi'] });
    expect(backup.saved).toHaveLength(1);

    await page.getByLabel('Settings and offline app').click();
    await page.getByRole('button', { name: 'Clear saved data' }).click();
    await page.locator('input[type=file]').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(raw) });
    await expect(page.getByRole('status').filter({ hasText: 'Restored' })).toHaveText('Restored 1 favourite tool and 1 saved result.');
    await open(page, '#/saved');
    await expect(page.locator('.saved-item strong')).toHaveText('BMI calculator');
    await open(page);
    await expect(page.locator('h2', { hasText: 'Favourites' })).toBeVisible();
  });

  test('files that are not a UtilityKit backup are refused and change nothing', async ({ page }) => {
    await open(page, '#/t/bmi');
    await page.getByRole('button', { name: 'Favourite' }).click();
    await open(page, '#/about');
    const file = page.locator('input[type=file]');
    const status = page.getByRole('status').filter({ hasText: /backup/ });
    await file.setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('not json at all') });
    await expect(status).toHaveText('That file is not a valid backup.');
    await file.setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"Other","version":1,"fav":["emi-calculator"]}') });
    await expect(status).toHaveText('That file is not a UtilityKit backup.');
    await file.setInputFiles({ name: 'big.json', mimeType: 'application/json', buffer: Buffer.alloc(1_100_000, 32) });
    await expect(status).toHaveText('That file is too large to be a UtilityKit backup.');
    await open(page);
    await expect(page.locator('h2', { hasText: 'Favourites' }).locator('+ .grid-cards .tool-card')).toHaveCount(1);
  });

  test('a hostile backup restores only what passes validation', async ({ page }) => {
    await open(page, '#/about');
    const hostile = { app: 'UtilityKit', version: 1, fav: ['<script>', 'bmi'], settings: { theme: 'url(x)', size: 'large' }, saved: [{ id: 'bad id', q: '' }, { id: 'bmi', q: 'h=170', s: 'S' }] };
    await page.locator('input[type=file]').setInputFiles({ name: 'h.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(hostile)) });
    await expect(page.getByRole('status').filter({ hasText: 'Restored' })).toHaveText('Restored 1 favourite tool and 1 saved result.');
    await expect(page.locator('html')).toHaveAttribute('data-size', 'large');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'system');
  });
});

test.describe('search', () => {
  test('arithmetic is answered in the search box and opens in the Basic calculator', async ({ page }) => {
    await open(page, '#/?q=' + encodeURIComponent('12*3+4'));
    const answer = page.locator('a.answer');
    await expect(answer).toContainText('= 40');
    await answer.click();
    await expect(page).toHaveURL(/#\/t\/basic-calculator\?expr=/);
    await expect(page.locator('.results .primary output')).toHaveText('40');
  });

  test('percent phrases work, and plain words or dates are not treated as sums', async ({ page }) => {
    await open(page, '#/?q=' + encodeURIComponent('15% of 240'));
    await expect(page.locator('a.answer')).toContainText('= 36');
    await open(page, '#/?q=' + encodeURIComponent('30% off 2000'));
    await expect(page.locator('a.answer')).toContainText('= 1,400');
    await open(page, '#/?q=' + encodeURIComponent('what percent is 30 of 120'));
    await expect(page.locator('a.answer')).toContainText('= 25%');
    await open(page, '#/?q=' + encodeURIComponent('increase 5000 by 12%'));
    await expect(page.locator('a.answer')).toContainText('= 5,600');
    await page.locator('a.answer').click();
    await expect(page).toHaveURL(/#\/t\/basic-calculator\?expr=/);
    await expect(page.locator('.results .primary output')).toHaveText('5,600');
    await open(page, '#/?q=' + encodeURIComponent('2024-12-31'));
    await expect(page.locator('a.answer')).toHaveCount(0);
    await open(page, '#/?q=emi');
    await expect(page.locator('a.answer')).toHaveCount(0);
  });

  test('Hindi words find the tools, and a Hindi conversion gets an instant answer', async ({ page }) => {
    await open(page, '#/?q=' + encodeURIComponent('प्रतिशत कैलकुलेटर'));
    await expect(page.locator('a.res').first()).toContainText(/percent/i);
    await open(page, '#/?q=' + encodeURIComponent('सरल ब्याज'));
    await expect(page.locator('a.res').first()).toContainText(/interest/i);
    await open(page, '#/?q=' + encodeURIComponent('५ फुट से सेमी'));
    await expect(page.locator('a.answer')).toContainText('= 152.4');
    await open(page, '#/?q=' + encodeURIComponent('अज्ञातशब्द'));
    await expect(page.locator('h1.search-title')).toContainText('No results');
  });

  test('a search typed before the keyword file arrives waits for it, then answers', async ({ page }) => {
    await page.route('**/src/search-data.js', async (route) => {
      await new Promise((resolve) => { setTimeout(resolve, 900); });
      await route.continue();
    });
    // Firefox and WebKit hold the load event until the keyword file arrives, so do not wait for it.
    await page.goto('./#/?q=emi', { waitUntil: 'commit' });
    await expect(page.locator('html.ready')).toHaveCount(1);
    await expect(page.getByText('Loading search…')).toBeVisible();
    await expect(page.locator('a.res').first()).toContainText(/emi/i);
    await expect(page.getByText('Loading search…')).toHaveCount(0);
  });
});

test.describe('keypad calculator', () => {
  const key = (page, name) => page.getByRole('button', { name, exact: true });
  const result = (page) => page.locator('.kp-result');

  test('taps build the sum, "=" answers it, and the history can be reused', async ({ page }) => {
    await open(page, '#/t/keypad-calculator');
    for (const k of ['7', 'Multiply', '8']) await key(page, k).click();
    await expect(page.locator('.kp-expr')).toHaveText('7×8');
    await expect(result(page)).toHaveText('= 56');
    await key(page, 'Equals').click();
    await expect(result(page)).toHaveText('56');
    await expect(page.locator('.kp-expr')).toHaveText('7×8 =');
    await expect(page.locator('.kp-history li')).toHaveCount(1);
    await key(page, 'Add').click();
    await key(page, '4').click();
    await key(page, 'Equals').click();
    await expect(result(page)).toHaveText('60');
    await page.locator('.kp-hist').last().click();
    await expect(page.locator('.kp-expr')).toHaveText('56');
    await key(page, 'Clear all').click();
    await expect(page.locator('.kp-expr')).toHaveText('0');
    await page.getByRole('button', { name: 'Clear history' }).click();
    await expect(page.locator('.kp-history-box')).toBeHidden();
  });

  test('brackets, percent, the previous answer and memory behave like a phone calculator', async ({ page }) => {
    await open(page, '#/t/keypad-calculator');
    for (const k of ['2', '0', '0', 'Add', '1', '0', 'Percent']) await key(page, k).click();
    await expect(result(page)).toHaveText('= 220');
    await key(page, 'Equals').click();
    await key(page, 'Multiply').click();
    await key(page, '2').click();
    await key(page, 'Equals').click();
    await expect(result(page)).toHaveText('440');
    await key(page, 'Clear all').click();
    await key(page, 'Previous answer').click();
    await key(page, 'Add').click();
    await key(page, '1').click();
    await expect(result(page)).toHaveText('= 441');

    await key(page, 'Clear all').click();
    await key(page, '5').click();
    await page.getByRole('button', { name: 'Add to memory' }).click();
    await expect(page.locator('.kp-mem')).toHaveText('M = 5');
    await key(page, 'Clear all').click();
    await page.getByRole('button', { name: 'Recall memory' }).click();
    await key(page, 'Add').click();
    await key(page, '1').click();
    await key(page, 'Equals').click();
    await expect(result(page)).toHaveText('6');
    await page.getByRole('button', { name: 'Clear memory' }).click();
    await expect(page.locator('.kp-mem')).toHaveText('');
  });

  test('scientific keys can be shown, and the angle unit changes the answer', async ({ page }) => {
    await open(page, '#/t/keypad-calculator');
    await expect(key(page, 'Sine')).toBeHidden();
    await page.getByRole('button', { name: 'Scientific keys' }).click();
    await expect(key(page, 'Sine')).toBeVisible();
    for (const k of ['Sine', '3', '0', 'Close bracket']) await key(page, k).click();
    await expect(result(page)).toHaveText('= 0.5');
    await page.getByRole('button', { name: /^Angle unit/ }).click();
    await expect(result(page)).not.toHaveText('= 0.5');
    await key(page, 'Clear all').click();
    for (const k of ['Square root', '1', '6', 'Equals']) await key(page, k).click();
    await expect(result(page)).toHaveText('4');
    await key(page, 'Clear all').click();
    for (const k of ['e to the power', '1', 'Close bracket']) await key(page, k).click();
    await expect(result(page)).toHaveText('= 2.7182818285');
  });

  test('every key shows a visible label, including both brackets', async ({ page }) => {
    await open(page, '#/t/keypad-calculator');
    await page.getByRole('button', { name: 'Scientific keys' }).click();
    const labels = await page.locator('.kp-key').evaluateAll((els) => els.map((el) => el.textContent.trim()));
    expect(labels.length).toBeGreaterThan(35);
    expect(labels.filter((t) => !t)).toEqual([]);
    expect(labels).toContain('(');
    expect(labels).toContain(')');
    await key(page, 'Open bracket').click();
    await expect(page.locator('.kp-expr')).toHaveText('(');
  });

  test('typing on the keyboard works and does not trigger the page shortcuts', async ({ page }) => {
    await open(page, '#/t/keypad-calculator');
    await page.locator('.kp-display').focus();
    await page.keyboard.type('2+3');
    await page.keyboard.press('Enter');
    await expect(result(page)).toHaveText('5');
    await page.keyboard.type('/');
    await expect(page.locator('.kp-expr')).toHaveText('5÷');
    await expect(page.locator('#q')).not.toBeFocused();
    await page.keyboard.type('?');
    await expect(page).toHaveURL(/#\/t\/keypad-calculator/);
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Escape');
    await expect(page.locator('.kp-expr')).toHaveText('0');
  });

  test('a mistake shows a message instead of a result, and typing carries on', async ({ page }) => {
    await open(page, '#/t/keypad-calculator');
    for (const k of ['1', 'Divide', '0', 'Equals']) await key(page, k).click();
    await expect(result(page)).toContainText('divide by zero');
    await key(page, 'Clear all').click();
    await key(page, '9').click();
    await expect(result(page)).toHaveText('');
  });
});

test.describe('search results', () => {
  test('pressing Enter right after typing opens the best match for everything typed', async ({ page }) => {
    await open(page);
    await page.locator('#q').click();
    await page.keyboard.type('emi calculator');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#\/t\/emi-calculator/);
  });

  test('arrow keys act on the latest typed query, not a stale list', async ({ page }) => {
    await open(page);
    await page.locator('#q').click();
    await page.keyboard.type('lenght');
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('a.res').first()).toBeFocused();
    await expect(page.locator('a.res').first()).toContainText(/length/i);
    await expect(page).toHaveURL(/#\/\?q=lenght/);
  });

  test('a sentence that no tool matches in full still finds the tools matching most of it', async ({ page }) => {
    await open(page);
    await page.locator('#q').fill('how to calculate compound interest for my grandmother');
    await expect(page.getByText('No tool matches every word')).toBeVisible();
    await expect(page.locator('a.res').first()).toContainText(/compound interest/i);
  });

  test('numbers and their units are not search words: "emi 5 lakh 8.5% 20 years" finds the EMI calculator', async ({ page }) => {
    await open(page);
    await page.locator('#q').fill('emi 5 lakh 8.5% 20 years');
    await expect(page.locator('a.res').first()).toContainText(/emi calculator/i);
    await expect(page.getByText('No tool matches every word')).toHaveCount(0);
    await expect(page.locator('h1.search-title')).not.toContainText('No results');
  });

  test('two quantities are added in the instant answer: "5 ft 10 in to cm" gives 177.8 cm and opens the converter with the total', async ({ page }) => {
    await open(page);
    await page.locator('#q').fill('5 ft 10 in to cm');
    const answer = page.locator('a.answer');
    await expect(answer).toContainText('5 ft 10 in = 177.8 cm');
    await expect(page.locator('a.res').first()).toContainText(/length converter/i);
    await answer.click();
    await expect(page).toHaveURL(/#\/t\/length-converter\?/);
    await expect(page.locator('#in-v')).toHaveValue(/^5\.8333/);
    await expect(page.locator('.results .primary output')).toHaveText('177.8');
  });

  test('two words that no tool has together show the tools that have either: "gcd and lcm"; a gap such as "stamp duty" says so', async ({ page }) => {
    await open(page);
    await page.locator('#q').fill('gcd and lcm');
    await expect(page.getByText('No tool matches every word')).toBeVisible();
    await expect(page.locator('a.res').filter({ hasText: /GCD/ }).first()).toBeVisible();
    await expect(page.locator('a.res').filter({ hasText: /^LCM calculator/ }).first()).toBeVisible();
    await page.locator('#q').fill('stamp duty');
    await expect(page.locator('h1.search-title')).toContainText('No results');
    await expect(page.locator('.cat-card').first()).toBeVisible();
  });

  test('long lists show 30 results at first, and "Show more" adds the next ones without losing focus', async ({ page }) => {
    await open(page, '#/?q=calculator');
    const links = page.locator('ol.results-list a.res');
    await expect(links).toHaveCount(30);
    await expect(page.locator('h1.search-title')).toHaveText(/^[\d,]+ results for/);
    await page.getByRole('button', { name: /^Show 30 more$/ }).click();
    await expect(links).toHaveCount(60);
    await expect(links.nth(30)).toBeFocused();
    await expect(page.getByRole('button', { name: /^Show \d+ more$/ })).toBeVisible();
  });

  test('a typed query is applied after a pause and stays in the address', async ({ page }) => {
    await open(page);
    await page.locator('#q').click();
    await page.keyboard.type('emi');
    await expect(page).toHaveURL(/#\/\?q=emi$/);
    await expect(page.locator('h1.search-title')).toContainText('“emi”');
    await page.keyboard.press('Escape');
    await expect(page.locator('#q')).toHaveValue('');
    await expect(page).toHaveURL(/#\/$/);
    await expect(page.locator('.hero')).toBeVisible();
  });
});

test.describe('speed maths drill', () => {
  test('a round runs to the end, then lists the missed questions', async ({ page }) => {
    await open(page, '#/t/speed-maths-drill');
    const answer = page.getByRole('textbox', { name: 'Your answer' });
    await expect(answer).toBeDisabled();
    await page.getByRole('combobox', { name: 'Number of questions' }).selectOption('10');
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await expect(page.getByRole('status').first()).toContainText('Question 1 of 10');
    await expect(answer).toBeFocused();
    for (let i = 0; i < 10; i++) {
      await answer.fill('zz');
      await page.keyboard.press('Enter');
    }
    await expect(page.locator('.big')).toHaveText('Finished');
    await expect(answer).toBeDisabled();
    await expect(page.getByText('0 / 10')).toBeVisible();
    await expect(page.getByText('Revise these')).toBeVisible();
    await expect(page.locator('.table-wrap tbody tr')).toHaveCount(10);
  });
});

test.describe('long pages', () => {
  test('subject sections are drawn as they scroll near, and a topic jump link still lands on its heading and cards', async ({ page }) => {
    await open(page, '#/c/math');
    const sections = page.locator('main section');
    const deferred = page.locator('main section.defer');
    const total = await sections.count();
    expect(total).toBeGreaterThan(5);
    expect(await deferred.count()).toBe(total - 1); // the last section sits against the footer and is always drawn
    await expect(deferred.first()).toHaveCSS('content-visibility', 'auto');
    const chips = page.locator('.toc a.chip');
    const jump = chips.nth(total - 2); // the last topic that is deferred
    const topic = (await jump.textContent()).trim();
    await jump.click();
    const heading = sections.nth(total - 2).getByRole('heading', { level: 2 });
    await expect(heading).toContainText(topic);
    await expect(heading).toBeFocused();
    await expect(heading).toBeInViewport();
    await expect(sections.nth(total - 2).locator('a.card').first()).toBeVisible();
    await chips.last().click();
    await expect(sections.last().getByRole('heading', { level: 2 })).toBeInViewport();
  });

  test('the A to Z page jumps to a letter and the first letter is still there when scrolling back', async ({ page }) => {
    await open(page, '#/all');
    await page.locator('nav[aria-label="Jump to letter"] a', { hasText: /^Y$/ }).click();
    await expect(page.locator('#az-Y')).toBeInViewport();
    await expect(page.locator('#az-Y + ul a').first()).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.locator('#az-A + ul a').first()).toBeVisible();
  });

  test('printing draws every section', async ({ page }) => {
    await open(page, '#/');
    await page.emulateMedia({ media: 'print' });
    const sections = page.locator('main section.defer');
    expect(await sections.count()).toBe(7); // the eighth area, against the footer, is never deferred
    for (let i = 0; i < 7; i++) await expect(sections.nth(i)).toHaveCSS('content-visibility', 'visible');
  });
});

test.describe('reference tables', () => {
  test('long text columns wrap instead of forcing a sideways scroll', async ({ page }) => {
    await open(page, '#/t/tenses-chart-with-passive-voice');
    await expect(page.locator('td.w').first()).toBeVisible();
    const wrapped = page.locator('td.w');
    expect(await wrapped.count()).toBeGreaterThan(3);
    await expect(wrapped.first()).toHaveCSS('white-space', 'normal');
  });
});
