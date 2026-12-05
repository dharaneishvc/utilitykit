import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, toolPage, subjectPage, sitemapXml, checkIds, originOf, SUBJECT_PREFIX } from '../../scripts/pages.mjs';
import { CATEGORIES } from '../../site/src/categories.js';

const template = await readFile(new URL('../../site/index.html', import.meta.url), 'utf8');
const origin = originOf(template);
const fake = {
  id: 'a-b-tool', cat: 'finance', group: 'Loans and debt', name: 'A & B "tool" <x>', desc: 'Adds A & B < C.',
  keywords: ['a&b', '</script><img src=x>'], formula: 'x < y & z', note: 'Check "this".',
};
const count = (html, re) => (html.match(re) || []).length;
const ldOf = (html) => JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1]);

test('a tool page has its own title, description, canonical link, social card and summary', () => {
  const html = toolPage(template, origin, fake);
  assert.match(html, /<title>A &amp; B &quot;tool&quot; &lt;x&gt; · UtilityKit<\/title>/);
  assert.ok(html.includes(`<link rel="canonical" href="${origin}/a-b-tool">`));
  assert.ok(html.includes(`<meta property="og:url" content="${origin}/a-b-tool">`));
  assert.match(html, /<meta name="description" content="Adds A &amp; B &lt; C\. Free, private and works offline\.">/);
  assert.match(html, /<meta property="og:title" content="A &amp; B/);
  assert.match(html, /<meta name="twitter:description" content="Adds A &amp; B/);
  assert.equal(count(html, /<h1>/g), 1);
  assert.ok(html.includes('<pre class="formula">x &lt; y &amp; z</pre>'));
  assert.ok(html.includes('<p class="note">Check &quot;this&quot;.</p>'));
  assert.ok(html.includes('<a href="subject-finance">Finance</a> › Loans and debt'));
  assert.ok(html.includes('href="./#/t/a-b-tool"'));
  assert.ok(html.includes('<p class="loading" role="status">Loading tools…</p>'), 'the app still shows its loading line');
});

test('hostile text cannot break out of the page, the attributes or the structured data', () => {
  const html = toolPage(template, origin, fake);
  assert.equal(count(html, /<\/script><img/g), 0);
  assert.equal(count(html, /<img src=x>/g), 0);
  const ld = ldOf(html);
  assert.equal(ld['@graph'][0].name, fake.name);
  assert.equal(ld['@graph'][1].itemListElement.length, 3);
  assert.equal(count(html, /application\/ld\+json/g), 1);
});

test('a subject page lists its tools by topic and links to their pages', () => {
  const tools = [fake, { ...fake, id: 'second', name: 'Second' }, { ...fake, id: 'other', cat: 'math', name: 'Other' }];
  const finance = CATEGORIES.find((c) => c.id === 'finance');
  const html = subjectPage(template, origin, finance, tools);
  assert.ok(html.includes(`<link rel="canonical" href="${origin}/subject-finance">`));
  assert.match(html, /<title>Finance · UtilityKit<\/title>/);
  assert.ok(html.includes('<h2>Loans and debt</h2>'));
  assert.ok(html.includes('<a href="second">Second</a>') && !html.includes('href="other"'));
  assert.match(html, /2 free tools that work offline/);
  assert.equal(ldOf(html)['@graph'][0]['@type'], 'CollectionPage');
});

test('the sitemap lists every address once, escaped', () => {
  const xml = sitemapXml(origin, [['', '1.0'], ['a&b', '0.6']], '2026-01-01');
  assert.equal(count(xml, /<url>/g), 2);
  assert.ok(xml.includes(`<loc>${origin}/</loc>`) && xml.includes(`<loc>${origin}/a&amp;b</loc>`));
  assert.ok(xml.includes('<lastmod>2026-01-01</lastmod>'));
});

test('tool ids that would overwrite a site file or look like a subject page are refused', () => {
  assert.doesNotThrow(() => checkIds([{ id: 'emi-calculator' }]));
  for (const id of ['index', '404', 'assets', 'src', 'sw', 'manifest', 'robots', 'sitemap', `${SUBJECT_PREFIX}math`]) assert.throws(() => checkIds([{ id }]), /clashes/, id);
});

test('a template that no longer fits is reported instead of producing a page without metadata', () => {
  assert.throws(() => toolPage('<html></html>', origin, fake), /no longer matches/);
  assert.throws(() => originOf('<html></html>'), /canonical/);
});

test('the real build writes a page for every tool and subject, plus a sitemap, without touching site/', async () => {
  const out = await mkdtemp(join(tmpdir(), 'uk-pages-'));
  try {
    const r = await build(out);
    const files = new Set(await readdir(out));
    assert.ok(r.tools > 1000 && r.subjects === CATEGORIES.length);
    for (const c of CATEGORIES) assert.ok(files.has(`${SUBJECT_PREFIX}${c.id}.html`), c.id);
    assert.ok(files.has('index.html') && files.has('sw.js') && files.has('assets') && files.has('src'));
    assert.equal([...files].filter((f) => f.endsWith('.html') && !f.startsWith(SUBJECT_PREFIX) && f !== 'index.html' && f !== '404.html').length, r.tools);
    const sitemap = await readFile(join(out, 'sitemap.xml'), 'utf8');
    assert.equal(count(sitemap, /<url>/g), 1 + r.subjects + r.tools);
    const emi = await readFile(join(out, 'emi-calculator.html'), 'utf8');
    assert.equal(count(emi, /<title>/g), 1);
    assert.equal(count(emi, /<h1>/g), 1);
    assert.ok(emi.includes('rel="canonical"') && emi.includes('src/main.js'));
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});
