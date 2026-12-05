// Builds the site that gets deployed: `npm run build` writes dist/.
//   a copy of site/
//   one static page per tool (/<id>) and per subject (/subject-<id>) with its own title, description, canonical link,
//     social card, structured data and a plain-text summary, so search engines can index it and chat apps can preview it.
//     Each page is the full app: src/boot.js opens it on that tool or subject.
//   sitemap.xml listing every page
// GitHub Pages serves /<id>.html at /<id>, so the files sit next to index.html and every relative URL keeps working.
import { cp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadTools } from '../site/src/registry.js';
import { CATEGORIES, CATEGORY_BY_ID } from '../site/src/categories.js';

const SITE = fileURLToPath(new URL('../site/', import.meta.url));
const DIST = fileURLToPath(new URL('../dist/', import.meta.url));
const RESERVED = new Set(['index', '404', 'assets', 'src', 'sw', 'manifest', 'robots', 'sitemap']);
export const SUBJECT_PREFIX = 'subject-';

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const jsonLd = (o) => JSON.stringify(o).replace(/</g, '\\u003c');
const cut = (s, n) => (s.length <= n ? s : `${s.slice(0, n - 1).trimEnd()}…`);

/** Replace the one match of `re` in the template; fail loudly if index.html changed and the pattern no longer fits. */
function swap(html, re, value) {
  if (!re.test(html)) throw new Error(`site/index.html no longer matches ${re}`);
  return html.replace(re, () => value);
}

/** The site address, taken from the canonical link in index.html (no trailing slash). */
export function originOf(template) {
  const m = /<link rel="canonical" href="([^"]+?)\/?">/.exec(template);
  if (!m) throw new Error('site/index.html has no canonical link');
  return m[1];
}

function render(template, { title, description, url, keywords, ld, body }) {
  let html = template;
  const meta = (name, attr = 'name') => new RegExp(`<meta ${attr}="${name}" content="[^"]*">`);
  html = swap(html, /<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`);
  html = swap(html, meta('description'), `<meta name="description" content="${esc(description)}">`);
  html = swap(html, meta('keywords'), `<meta name="keywords" content="${esc(keywords)}">`);
  html = swap(html, /<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${esc(url)}">`);
  html = swap(html, meta('og:title', 'property'), `<meta property="og:title" content="${esc(title)}">`);
  html = swap(html, meta('og:description', 'property'), `<meta property="og:description" content="${esc(description)}">`);
  html = swap(html, meta('og:url', 'property'), `<meta property="og:url" content="${esc(url)}">`);
  html = swap(html, meta('twitter:title'), `<meta name="twitter:title" content="${esc(title)}">`);
  html = swap(html, meta('twitter:description'), `<meta name="twitter:description" content="${esc(description)}">`);
  html = swap(html, /<script type="application\/ld\+json">[\s\S]*?<\/script>/, `<script type="application/ld+json">${jsonLd(ld)}</script>`);
  return swap(html, /<p class="loading" role="status">Loading tools…<\/p>/, `${body}\n      <p class="loading" role="status">Loading tools…</p>`);
}

const crumbs = (items) => ({
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, url], i) => ({ '@type': 'ListItem', position: i + 1, name, item: url })),
});

/** The page for one tool. `tool` is a full tool definition (with formula and note when it has them). */
export function toolPage(template, origin, tool) {
  const c = CATEGORY_BY_ID[tool.cat];
  const url = `${origin}/${tool.id}`;
  const subjectUrl = `${origin}/${SUBJECT_PREFIX}${c.id}`;
  const description = cut(`${tool.desc} Free, private and works offline.`, 200);
  const keywords = [tool.name, ...(tool.keywords || [])].slice(0, 14).join(', ');
  const also = (tool.keywords || []).slice(0, 12);
  const body = `<article class="prose">
        <p class="small muted"><a href="${SUBJECT_PREFIX}${esc(c.id)}">${esc(c.name)}</a> › ${esc(tool.group)}</p>
        <h1>${esc(tool.name)}</h1>
        <p class="lead">${esc(tool.desc)}</p>${tool.formula ? `\n        <h2>How it works</h2>\n        <pre class="formula">${esc(tool.formula)}</pre>` : ''}${tool.note ? `\n        <p class="note">${esc(tool.note)}</p>` : ''}${also.length ? `\n        <p class="small muted">Also searched as: ${esc(also.join(', '))}.</p>` : ''}
        <p><a href="./#/t/${esc(tool.id)}">Open ${esc(tool.name)}</a></p>
      </article>`;
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebApplication', name: tool.name, url, description: tool.desc, applicationCategory: 'UtilitiesApplication',
        operatingSystem: 'Any', isAccessibleForFree: true, inLanguage: 'en-IN', offers: { '@type': 'Offer', price: '0', priceCurrency: 'INR' },
        isPartOf: { '@type': 'WebSite', name: 'UtilityKit', url: `${origin}/` },
      },
      crumbs([['UtilityKit', `${origin}/`], [c.name, subjectUrl], [tool.name, url]]),
    ],
  };
  return render(template, { title: `${tool.name} · UtilityKit`, description, url, keywords, ld, body });
}

/** The page for one subject: its description and every tool by topic, as links. */
export function subjectPage(template, origin, subject, tools) {
  const url = `${origin}/${SUBJECT_PREFIX}${subject.id}`;
  const mine = tools.filter((t) => t.cat === subject.id);
  const description = cut(`${subject.desc} ${mine.length} free tools that work offline.`, 200);
  const sections = subject.topics.map((topic) => {
    const list = mine.filter((t) => t.group === topic);
    return list.length ? `\n        <h2>${esc(topic)}</h2>\n        <ul>${list.map((t) => `<li><a href="${esc(t.id)}">${esc(t.name)}</a></li>`).join('')}</ul>` : '';
  }).join('');
  const body = `<article class="prose">
        <p class="small muted"><a href="./">UtilityKit</a> › ${esc(subject.area)}</p>
        <h1>${esc(subject.name)}</h1>
        <p class="lead">${esc(subject.desc)}</p>${subject.note ? `\n        <p class="callout">${esc(subject.note)}</p>` : ''}${sections}
      </article>`;
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'CollectionPage', name: subject.name, url, description: subject.desc, isPartOf: { '@type': 'WebSite', name: 'UtilityKit', url: `${origin}/` } },
      crumbs([['UtilityKit', `${origin}/`], [subject.name, url]]),
    ],
  };
  return render(template, { title: `${subject.name} · UtilityKit`, description, url, keywords: `${subject.name}, ${subject.topics.slice(0, 10).join(', ')}`, ld, body });
}

export function sitemapXml(origin, paths, date) {
  const rows = paths.map(([path, priority]) => `  <url><loc>${esc(`${origin}/${path}`)}</loc><lastmod>${date}</lastmod><priority>${priority}</priority></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows.join('\n')}\n</urlset>\n`;
}

/** Throws when a tool id would overwrite a real file or be mistaken for a subject page. */
export function checkIds(tools) {
  for (const t of tools) {
    if (RESERVED.has(t.id) || t.id.startsWith(SUBJECT_PREFIX)) throw new Error(`tool id "${t.id}" clashes with a site file or subject page name`);
  }
}

export async function build(out = DIST) {
  const template = await readFile(join(SITE, 'index.html'), 'utf8');
  const origin = originOf(template);
  const tools = await loadTools({ strict: true });
  checkIds(tools);
  await rm(out, { recursive: true, force: true });
  await cp(SITE, out, { recursive: true });
  for (const t of tools) await writeFile(join(out, `${t.id}.html`), toolPage(template, origin, t));
  for (const c of CATEGORIES) await writeFile(join(out, `${SUBJECT_PREFIX}${c.id}.html`), subjectPage(template, origin, c, tools));
  const date = new Date().toISOString().slice(0, 10);
  await writeFile(join(out, 'sitemap.xml'), sitemapXml(origin, [['', '1.0'], ...CATEGORIES.map((c) => [`${SUBJECT_PREFIX}${c.id}`, '0.8']), ...tools.map((t) => [t.id, '0.6'])], date));
  return { tools: tools.length, subjects: CATEGORIES.length, out };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const r = await build();
  console.log(`${r.out}: ${r.tools} tool pages, ${r.subjects} subject pages, sitemap.xml`);
}
