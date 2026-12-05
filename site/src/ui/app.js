// App controller: routing, views, search UI, settings and keyboard shortcuts.

import { AREAS, CATEGORIES, CATEGORY_BY_ID } from '../categories.js';
import CATALOG, { V as CATALOG_VERSION } from '../catalog.js';
import { loadCategory, expandCatalog, attachSearchData } from '../registry.js';
import { buildIndex, search, MAX_QUERY } from '../core/search.js';
import { fmt, settings } from '../core/format.js';
import { parseHash, homeHref, catHref, toolHref, aboutHref, savedHref, issueHref } from '../core/route.js';
import { h, copy, toast, download } from './dom.js';
import { renderCalc, renderUnits, renderRefTable, renderCustom } from './render.js';
import { createStore, MAX_SAVED_INPUT } from './store.js';
import { createWakeLock } from './wake.js';

const POPULAR = ['length-converter', 'weight-converter', 'temperature-converter', 'area-converter', 'emi-calculator', 'sip-calculator', 'percentage-calculator', 'age-calculator', 'bmi', 'number-to-words-indian', 'gst-calculator', 'compound-interest-calculator', 'date-difference', 'fixed-deposit-calculator', 'cgpa-to-percentage', 'unit-price-comparison'];
const EXAMPLES = ['5 ft to cm', '100 f to c', '1 acre to sq ft', 'EMI', 'BMI', 'age', 'SIP', 'molarity', 'tola', 'resistor'];
const REPO = 'https://github.com/dharaneishvc/utilitykit';

const $ = (id) => document.getElementById(id);
const main = $('main');
const side = $('side');
const q = $('q');
const menu = $('menu');
const desktopNav = matchMedia('(min-width: 1024px)');
const skip = document.querySelector('.skip');
const navBackground = [menu.closest('header'), skip, main, document.querySelector('footer')];

let tools = []; // catalog metadata for every tool (no compute code)
let byId = new Map();
let counts = new Map();
const full = new Map(); // id → loaded tool definition, filled per category on demand
let index = null;
const getIndex = () => (index ??= buildIndex(tools, CATEGORIES));
const idle = window.requestIdleCallback || setTimeout;
// Keywords and unit aliases are a separate file, fetched after first paint; search waits for them.
let searchState = 'idle'; // idle → loading → ready
const searchNeeded = () => (route.view === 'home' && route.params.get('q')) || (route.view === 'tool' && !byId.has(route.id));

function loadSearch() {
  if (searchState !== 'idle') return;
  searchState = 'loading';
  import('../search-data.js').then((m) => {
    if (m.V === CATALOG_VERSION) attachSearchData(tools, m.default);
    else console.warn('Search data does not match the catalog; searching names and descriptions only.');
  }, (e) => console.warn(e)).then(() => {
    searchState = 'ready';
    index = null;
    if (searchNeeded()) { lastHash = null; render(); }
    idle(() => { getIndex(); idle(() => ensure('units', () => false)); });
  });
}
let cleanup = null;
let lastHash = null;
let route = { view: 'home', params: new URLSearchParams() };
let privateInputs = null;
let searchTimer = 0; // pending commitSearch, set while the user is typing
const SEARCH_PAUSE = 100; // ms without typing before the results are updated
const RESULTS_FIRST = 30; // result links drawn at first, and added by each "Show more"
const RESULTS_KEPT = 200; // most results kept for one query
const store = createStore();
const known = (list) => list.map((id) => byId.get(id)).filter(Boolean);

const getFull = (meta) => full.get(meta.id) || null;

const loadFailed = (what) => h('p', { class: 'error', role: 'alert' }, `${what} could not be loaded. Check your connection. `,
  h('button', { type: 'button', class: 'btn small', onclick: () => { lastHash = null; render(); } }, 'Retry'));

/** Load a category's tool code, then re-render if the current view still needs it. */
function ensure(cat, stillNeeded) {
  loadCategory(cat).then((list) => {
    for (const t of list) full.set(t.id, t);
    if (stillNeeded()) { lastHash = null; render(); }
  }, (e) => {
    console.warn(e);
    if (stillNeeded()) main.querySelector('.loading')?.replaceWith(loadFailed('This tool'));
  });
}

const countIn = (cat) => counts.get(cat) || 0;
const countOf = (n) => fmt(n, 'int'); // counts are whole numbers whatever the decimal-places setting is
const setTitle = (t) => { document.title = t ? `${t} · UtilityKit` : 'UtilityKit · Free converters & calculators'; };

function jumpLink(id, label) {
  return h('a', { class: 'chip', href: `#${id}`, onclick: (event) => {
    event.preventDefault();
    const target = $(id);
    target.focus({ preventScroll: true });
    target.scrollIntoView();
  } }, label);
}

function toolCard(t, extra) {
  const c = CATEGORY_BY_ID[t.cat];
  return h('a', { class: 'card tool-card', href: toolHref(t.id) },
    h('strong', null, t.name),
    h('span', { class: 'desc' }, t.desc),
    extra !== false && h('span', { class: 'chip' }, `${c.icon} ${c.name}`));
}

function categoryCard(c) {
  return h('a', { class: 'card cat-card', href: catHref(c.id) },
    h('span', { class: 'icon', 'aria-hidden': 'true' }, c.icon),
    h('strong', null, c.name),
    h('span', { class: 'desc' }, c.desc),
    h('span', { class: 'count' }, `${countIn(c.id)} tools`));
}

// The subject menu is built once and only re-marked on navigation. On phones it is built the first
// time it opens, so startup does not lay out every hidden link.
let sideLinks = null;

function buildSide() {
  const link = (href, icon, label, count) => h('a', { href }, h('span', { 'aria-hidden': 'true' }, icon), label, count != null && h('small', null, count));
  sideLinks = {
    home: link('#/', '🏠', 'Home'),
    all: link('#/all', '🔤', 'All tools', countOf(tools.length)),
    saved: link(savedHref(), '💾', 'Saved results', ''),
    cats: new Map(CATEGORIES.map((c) => [c.id, link(catHref(c.id), c.icon, c.name, countIn(c.id))])),
  };
  side.replaceChildren(
    h('button', { type: 'button', class: 'btn side-close', onclick: () => setNav(false) }, 'Close menu'),
    sideLinks.home, sideLinks.all, sideLinks.saved,
    ...AREAS.map((area, i) => h('div', { role: 'group', 'aria-labelledby': `area-${i}` },
      h('p', { class: 'side-area', id: `area-${i}` }, area),
      CATEGORIES.filter((c) => c.area === area).map((c) => sideLinks.cats.get(c.id)))),
  );
}

function markSide() {
  const mark = (a, active) => {
    a.classList.toggle('active', active);
    if (active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  };
  mark(sideLinks.home, route.view === 'home' && !route.params.get('q'));
  mark(sideLinks.all, route.view === 'all');
  mark(sideLinks.saved, route.view === 'saved');
  sideLinks.saved.querySelector('small').textContent = store.saved.length ? countOf(store.saved.length) : '';
  const cat = route.view === 'cat' ? route.id : route.view === 'tool' ? byId.get(route.id)?.cat : null;
  for (const [id, a] of sideLinks.cats) mark(a, id === cat);
}

function ensureSide() {
  if (!sideLinks) buildSide();
  markSide();
}

// Mobile builds the drawer lazily (see setNav); desktop shows it permanently.
function renderSide() {
  if (sideLinks || desktopNav.matches) ensureSide();
}

// Browse pages draw a section below the fold only when it scrolls near (see `.defer` in app.css). Until then the section stands in
// with a height hint: its rows times the row height, for the number of grid or text columns this screen is likely to have.
const mainWidth = () => (desktopNav.matches ? Math.min(innerWidth, 1320) - 284 : innerWidth) - 28;
const cardColumns = () => Math.max(1, Math.floor((mainWidth() + 10) / 240));
const listColumns = () => Math.max(1, Math.floor((mainWidth() - 1) / 276));

/**
 * Props for a deferred section of `count` items laid out in `cols` columns, `rowPx` per row plus `extra` for its heading. The last
 * section of a page is never deferred: it sits against the footer, and a jump to the bottom must not move the footer as it draws.
 */
function deferred(count, cols, rowPx, extra, last = false) {
  return last ? {} : { class: 'defer', style: `contain-intrinsic-size: auto ${Math.round(extra + Math.ceil(count / cols) * rowPx)}px` };
}

function viewHome() {
  setTitle('');
  const favs = known(store.fav);
  const recent = known(store.recent);
  return [
    h('section', { class: 'hero' },
      h('h1', { tabindex: '-1' }, 'Every everyday calculation, one fast page.'),
      h('p', { class: 'lead' }, `${countOf(tools.length)} converters & calculators across ${CATEGORIES.length} subjects. Works offline. No sign-up, no tracking.`),
      h('div', { class: 'chips', 'aria-label': 'Example searches' }, 'Try:', EXAMPLES.map((e) => h('a', { class: 'chip', href: homeHref(e) }, e)))),
    favs.length && [h('h2', null, '★ Favourites'), h('div', { class: 'grid-cards' }, favs.map((t) => toolCard(t)))],
    recent.length && [h('h2', null, 'Recently used'), h('div', { class: 'chips', 'aria-label': 'Recently used tools' }, recent.map((t) => h('a', { class: 'chip', href: toolHref(t.id) }, t.name)))],
    h('h2', null, 'Popular'),
    h('div', { class: 'grid-cards' }, POPULAR.map((id) => byId.get(id)).filter(Boolean).map((t) => toolCard(t))),
    h('h2', null, 'Browse by subject'),
    AREAS.map((area, i) => h('section', { 'aria-label': area, ...deferred(CATEGORIES.filter((c) => c.area === area).length, cardColumns(), 160, 50, i === AREAS.length - 1) },
      h('h3', { class: 'area' }, area),
      h('div', { class: 'grid-cards' }, CATEGORIES.filter((c) => c.area === area).map(categoryCard)))),
  ];
}

const DEVANAGARI = /[\u0900-\u097f]/;
let hindi = null; // the Hindi word list, fetched the first time a query contains Devanagari

function loadHindi() {
  if (hindi) return;
  hindi = { pending: true, translate: (s) => s }; // also the fallback if the file cannot be fetched
  import('../core/hindi.js').then((m) => { hindi = m; }, (e) => { console.warn(e); hindi.pending = false; }).then(() => {
    if (searchNeeded()) { lastHash = null; render(); }
  });
}

function viewSearch(query) {
  setTitle(`Search: ${query}`);
  const needsHindi = DEVANAGARI.test(query);
  if (needsHindi) loadHindi();
  if (searchState !== 'ready' || (needsHindi && hindi.pending)) {
    loadSearch();
    return [h('h1', { tabindex: '-1', class: 'search-title' }, `Searching for “${query}”…`), h('p', { class: 'loading', role: 'status' }, 'Loading search…')];
  }
  const { answer, calc, results, total, partial } = search(getIndex(), needsHindi ? hindi.translate(query) : query, { getFull, limit: RESULTS_KEPT });
  const nodes = [h('h1', { tabindex: '-1', class: 'search-title' }, !results.length && calc ? `Result for “${query}”` : `${total ? countOf(total) : 'No'} result${total === 1 ? '' : 's'} for “${query}”`)];
  if (partial) nodes.push(h('p', { class: 'muted' }, 'No tool matches every word, so these are the closest matches.'));
  if (answer?.pending) ensure(answer.tool.cat, () => (route.params.get('q') || '').trim().slice(0, MAX_QUERY) === query);
  else if (answer) {
    const params = { v: String(answer.x), from: answer.from, to: answer.to };
    const given = (answer.parts || [[answer.x, answer.from]]).map(([v, u]) => `${fmt(v)} ${u}`).join(' ');
    nodes.push(h('a', { class: 'answer res', href: toolHref(answer.tool.id, params) },
      h('span', { class: 'big' }, `${given} = ${fmt(answer.y)} ${answer.to}`),
      h('span', { class: 'muted' }, `${answer.tool.name} →`)));
  }
  if (calc) {
    nodes.push(h('a', { class: 'answer res', href: toolHref('basic-calculator', { expr: calc.expr }) },
      h('span', { class: 'big' }, `= ${fmt(calc.value)}${calc.unit || ''}`),
      h('span', { class: 'muted' }, 'Open in the Basic calculator →')));
  }
  if (results.length) {
    const item = ({ tool }) => h('li', null, h('a', { class: 'res', href: toolHref(tool.id) },
      h('strong', null, tool.name),
      h('span', { class: 'desc' }, tool.desc),
      h('span', { class: 'chip' }, `${CATEGORY_BY_ID[tool.cat].icon} ${CATEGORY_BY_ID[tool.cat].name} · ${tool.group}`)));
    const list = h('ol', { class: 'results-list' }, results.slice(0, RESULTS_FIRST).map(item));
    const foot = h('p', { class: 'more' });
    let shown = list.children.length;
    // Only the best few are drawn per keystroke; the rest are added in place so focus stays where the user is.
    const drawFoot = () => {
      if (shown < results.length) {
        foot.replaceChildren(h('button', { type: 'button', class: 'btn', onclick: () => {
          const added = results.slice(shown, shown + RESULTS_FIRST).map(item);
          list.append(...added);
          shown += added.length;
          drawFoot();
          added[0].querySelector('a').focus();
        } }, `Show ${Math.min(RESULTS_FIRST, results.length - shown)} more`));
      } else if (total > shown) foot.replaceChildren(h('span', { class: 'muted' }, `Showing the best ${countOf(shown)} of ${countOf(total)}. Add a word to narrow it down.`));
      else foot.replaceChildren();
    };
    drawFoot();
    nodes.push(list, foot);
  } else if (!calc) {
    nodes.push(h('p', null, 'Try fewer or different words, a unit symbol ("kg to lb"), or browse a subject:'),
      h('div', { class: 'grid-cards' }, CATEGORIES.map(categoryCard)));
  }
  return nodes;
}

function viewCategory(c) {
  setTitle(c.name);
  const groups = new Map();
  for (const t of tools) if (t.cat === c.id) (groups.get(t.group) || groups.set(t.group, []).get(t.group)).push(t);
  return [
    h('nav', { class: 'crumbs', 'aria-label': 'Breadcrumb' }, h('a', { href: '#/' }, 'Home'), ' › ', h('span', null, c.area), ' › ', h('span', null, c.name)),
    h('h1', { tabindex: '-1' }, h('span', { 'aria-hidden': 'true' }, `${c.icon} `), c.name),
    h('p', { class: 'lead' }, c.desc),
    c.note && h('p', { class: 'callout' }, c.note),
    groups.size ? h('div', { class: 'toc chips' }, [...groups.keys()].map((g, i) => jumpLink(`g${i}`, g))) : null,
    [...groups].map(([g, list], i, all) => h('section', deferred(list.length, cardColumns(), 112, 70, i === all.length - 1),
      h('h2', { id: `g${i}`, tabindex: '-1' }, g, h('small', null, ` ${list.length}`)),
      h('div', { class: 'grid-cards' }, list.map((t) => toolCard(t, false))))),
    !groups.size && h('p', { class: 'muted' }, 'No tools in this subject yet.'),
  ];
}

function viewAll() {
  setTitle('All tools A–Z');
  const sorted = [...tools].sort((a, b) => a.name.localeCompare(b.name));
  const letters = new Map();
  for (const t of sorted) {
    const l = /[a-z]/i.test(t.name[0]) ? t.name[0].toUpperCase() : '#';
    (letters.get(l) || letters.set(l, []).get(l)).push(t);
  }
  return [
    h('h1', { tabindex: '-1' }, `All ${countOf(tools.length)} tools A–Z`),
    h('nav', { class: 'toc chips', 'aria-label': 'Jump to letter' }, [...letters.keys()].map((l) => jumpLink(`az-${l}`, l))),
    [...letters].map(([l, list], i, all) => h('section', deferred(list.length, listColumns(), 36, 60, i === all.length - 1),
      h('h2', { id: `az-${l}`, tabindex: '-1' }, l),
      h('ul', { class: 'az' }, list.map((t) => h('li', null, h('a', { href: toolHref(t.id) }, t.name), h('small', { class: 'muted' }, ` · ${CATEGORY_BY_ID[t.cat].name}`)))))),
  ];
}

function viewTool(t, params) {
  setTitle(t.name);
  const c = CATEGORY_BY_ID[t.cat];
  const body = h('div', { class: 'tool-body' });
  const shareInputs = t.shareInputs !== false;
  let stop = null;
  const onParams = (p) => {
    if (!shareInputs) privateInputs = p;
    const hash = toolHref(t.id, shareInputs ? p : undefined);
    if (hash !== location.hash) history.replaceState(null, '', hash);
    lastHash = location.hash;
  };
  if (t.type === 'calc') renderCalc(t, shareInputs ? params : new URLSearchParams(privateInputs ?? undefined), body, onParams);
  else if (t.type === 'units') renderUnits(t, params, body, onParams);
  else if (t.type === 'table') renderRefTable(t, params, body, onParams);
  else stop = renderCustom(t, params, body);

  // Timer-style tools can keep the screen awake; the choice is remembered on this device.
  const wake = t.keepAwake ? createWakeLock() : null;
  const awake = Boolean(wake?.supported) && store.settings.awake !== 'off';
  wake?.set(awake);
  cleanup = () => { stop?.(); wake?.set(false); };
  const awakeBtn = wake?.supported && h('button', { type: 'button', class: 'btn small toggle', 'aria-pressed': String(awake), onclick: () => {
    const on = awakeBtn.getAttribute('aria-pressed') !== 'true';
    awakeBtn.setAttribute('aria-pressed', String(on));
    wake.set(on);
    store.setSetting('awake', on ? 'on' : 'off');
    toast(on ? 'The screen will stay on while this page is open' : 'The screen can sleep normally');
  } }, '☀ Keep screen on');

  const favBtn = h('button', { type: 'button', class: 'btn small fav', 'aria-pressed': String(store.isFav(t.id)), onclick: () => {
    const on = store.toggleFav(t.id);
    favBtn.setAttribute('aria-pressed', String(on));
    toast(on ? 'Added to favourites' : 'Removed from favourites');
  } }, h('span', { 'aria-hidden': 'true' }), 'Favourite');
  // Saves the tool, its inputs (from the address) and the headline result; tools that keep inputs private cannot be saved.
  const saveBtn = (t.type === 'calc' || t.type === 'units') && shareInputs && h('button', { type: 'button', class: 'btn small', onclick: () => {
    const primary = main.querySelector('.primary');
    const text = (selector) => primary?.querySelector(selector)?.textContent ?? '';
    const label = text('.label');
    const summary = primary ? `${label}${/[=:]$/.test(label) ? '' : ':'} ${text('output')}${text('.unit')}`.trim() : '';
    const q = location.hash.split('?')[1] ?? '';
    if (q.length > MAX_SAVED_INPUT) { toast('These inputs are too long to save'); return; }
    const ok = store.saveResult({ id: t.id, q, s: summary });
    if (ok && sideLinks) markSide();
    toast(ok ? 'Result saved on this device' : 'Could not save on this device');
  } }, '💾 Save');
  const related = [...tools.filter((x) => x.cat === t.cat && x.group === t.group && x.id !== t.id), ...tools.filter((x) => x.cat === t.cat && x.group !== t.group)].slice(0, 8);
  return [
    h('nav', { class: 'crumbs', 'aria-label': 'Breadcrumb' }, h('a', { href: '#/' }, 'Home'), ' › ', h('a', { href: catHref(c.id) }, c.name), ' › ', h('span', null, t.group)),
    h('div', { class: 'tool-head' },
      h('h1', { tabindex: '-1' }, t.name),
      h('div', { class: 'toolbar' },
        favBtn,
        saveBtn,
        awakeBtn,
        typeof navigator.share === 'function' && h('button', { type: 'button', class: 'btn small', onclick: async () => {
          try {
            await navigator.share({ title: `${t.name} · UtilityKit`, url: location.href });
          } catch (error) {
            if (error.name === 'AbortError') return;
            console.warn('Sharing calculation failed:', error);
            toast('Sharing failed. Use Copy link instead.');
          }
        } }, 'Share'),
        h('button', { type: 'button', class: 'btn small', onclick: () => copy(location.href) }, '🔗 Copy link'),
        h('button', { type: 'button', class: 'btn small', onclick: () => print() }, '🖨 Print'))),
    h('p', { class: 'lead' }, t.desc),
    c.note && h('p', { class: 'callout' }, c.note),
    !shareInputs && h('p', { class: 'callout' }, 'Inputs stay in this tab and are not included in share links.'),
    body,
    (t.formula || t.note) && h('section', { class: 'how' },
      h('h2', null, 'How it works'),
      t.formula && h('pre', { class: 'formula' }, t.formula),
      t.note && h('p', { class: 'note' }, t.note)),
    h('p', { class: 'small muted report' }, 'Spotted a mistake or have a suggestion? ',
      h('a', { href: issueHref(REPO, t, location.href.split('#')[0]), target: '_blank', rel: 'noopener noreferrer' }, 'Report it on GitHub'), '.'),
    related.length && h('section', { class: 'related' }, h('h2', null, 'Related tools'), h('div', { class: 'grid-cards' }, related.map((x) => toolCard(x, false)))),
  ];
}

function viewLoading(meta) {
  setTitle(meta.name);
  const c = CATEGORY_BY_ID[meta.cat];
  ensure(meta.cat, () => route.view === 'tool' && route.id === meta.id);
  return [
    h('nav', { class: 'crumbs', 'aria-label': 'Breadcrumb' }, h('a', { href: '#/' }, 'Home'), ' › ', h('a', { href: catHref(c.id) }, c.name), ' › ', h('span', null, meta.group)),
    h('h1', { tabindex: '-1' }, meta.name),
    h('p', { class: 'lead' }, meta.desc),
    h('p', { class: 'loading', role: 'status' }, 'Loading…'),
  ];
}

const PAGES = { about: () => import('./about.js'), saved: () => import('./saved.js') };
const pages = {}; // view name → loaded module

/** A page whose code is fetched on first visit; `show(module)` builds it, and the view redraws once the code arrives. */
function viewPage(name, title, heading, show) {
  setTitle(title);
  if (pages[name]) return show(pages[name]);
  PAGES[name]().then((m) => {
    pages[name] = m;
    if (route.view === name) { lastHash = null; render(); }
  }, (e) => {
    console.warn(e);
    if (route.view === name) main.querySelector('.loading')?.replaceWith(loadFailed('This page'));
  });
  return [h('h1', { tabindex: '-1' }, heading), h('p', { class: 'loading', role: 'status' }, 'Loading…')];
}

const viewAbout = () => viewPage('about', 'About & privacy', 'About UtilityKit', (m) => m.viewAbout({
  count: countOf(tools.length),
  subjects: CATEGORIES.length,
  repo: REPO,
  data: {
    counts: () => ({ fav: store.fav.length, saved: store.saved.length }),
    backup: () => download(`utilitykit-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(store.exportData(), null, 2), 'application/json'),
    restore: (backup) => {
      const counts = store.importData(backup);
      if (counts) { applySettings(); if (sideLinks) markSide(); }
      return counts;
    },
  },
}));

const viewSaved = () => viewPage('saved', 'Saved results', 'Saved results', (m) => m.viewSaved({
  entries: store.saved,
  byId,
  onRemove: (e) => { store.removeSaved(e.id, e.q); lastHash = null; render(); },
  onClear: () => {
    if (confirm('Remove all saved results from this device?')) { store.clearSaved(); lastHash = null; render(); }
  },
}));

function viewMissing(what) {
  setTitle('Not found');
  if (what && searchState === 'idle') loadSearch();
  const guess = what && searchState === 'ready' ? search(getIndex(), what.replace(/-/g, ' ')).results.slice(0, 6) : [];
  return [
    h('h1', { tabindex: '-1' }, 'Page not found'),
    h('p', null, what ? `There is no tool called “${what}”.` : 'That page does not exist.', ' ', h('a', { href: '#/' }, 'Go home'), ' or search above.'),
    guess.length && h('div', { class: 'grid-cards' }, guess.map((r) => toolCard(r.tool))),
  ];
}

/** Render the current hash. `force` re-renders even when the hash did not change. */
function render(force = false) {
  if (!force && location.hash === lastHash) return;
  const prev = route;
  const wasSearch = prev.view === 'home' && prev.params.get('q');
  lastHash = location.hash;
  route = parseHash(location.hash);
  const changedView = prev.view !== route.view || prev.id !== route.id;
  if (changedView) privateInputs = null;
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  setNav(false);

  const query = route.view === 'home' ? (route.params.get('q') || '').trim().slice(0, MAX_QUERY) : '';
  if (document.activeElement !== q) q.value = query;
  let nodes;
  if (query) nodes = viewSearch(query);
  else if (route.view === 'home') nodes = viewHome();
  else if (route.view === 'all') nodes = viewAll();
  else if (route.view === 'about') nodes = viewAbout();
  else if (route.view === 'saved') nodes = viewSaved();
  else if (route.view === 'cat') {
    nodes = Object.hasOwn(CATEGORY_BY_ID, route.id) ? viewCategory(CATEGORY_BY_ID[route.id]) : viewMissing(route.id);
  } else if (route.view === 'tool') {
    const meta = byId.get(route.id);
    if (meta && changedView) store.visit(meta.id);
    nodes = !meta ? viewMissing(route.id) : full.has(meta.id) ? viewTool(full.get(meta.id), route.params) : viewLoading(meta);
  } else nodes = viewMissing('');
  main.replaceChildren(...[nodes].flat(Infinity).filter(Boolean));
  renderSide();

  // Keep focus in the search box while typing; otherwise move focus to the new heading.
  const typing = document.activeElement === q && (query || wasSearch);
  if (!typing && !force) {
    if (prev.view !== route.view || route.view !== 'home') window.scrollTo(0, 0);
    main.querySelector('h1')?.focus({ preventScroll: true });
  }
}

function onSearchInput() {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(commitSearch, SEARCH_PAUSE);
}

/**
 * Apply the typed query: update the address and the results. It runs once typing pauses, so the typed character paints first and
 * fast typing renders once, not per key; keys that act on the results call it at once. Browsers rate-limit history writes, so a
 * refusal falls back to location.replace and never leaves the page showing stale results.
 */
function commitSearch() {
  clearTimeout(searchTimer);
  searchTimer = 0;
  const target = homeHref(q.value.trim() ? q.value : '');
  try {
    if (route.view === 'home') history.replaceState(null, '', target);
    else history.pushState(null, '', target);
  } catch (e) {
    console.warn(e);
    location.replace(target);
    return;
  }
  render();
}

/** Bring the results up to date with what is typed, if a pause is still pending. */
function flushSearch() {
  if (searchTimer) commitSearch();
}

function bindKeys() {
  document.addEventListener('keydown', (e) => {
    const t = e.target;
    if (document.body.classList.contains('nav-open')) {
      if (e.key === 'Escape') {
        e.preventDefault();
        setNav(false);
      } else if (e.key === 'Tab') {
        e.preventDefault();
        const items = [...side.querySelectorAll('button, a[href]')];
        const i = items.indexOf(t);
        const next = i < 0 ? (e.shiftKey ? items.length - 1 : 0)
          : (i + (e.shiftKey ? -1 : 1) + items.length) % items.length;
        items[next].focus();
      }
      return;
    }
    const editing = t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || Boolean(t.closest?.('.kp-display'));
    if (e.key === '?' && !editing && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      location.hash = aboutHref();
      return;
    }
    if ((e.key === '/' && !editing) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
      e.preventDefault();
      q.focus();
      q.select();
      return;
    }
    if (e.key === 'Escape') {
      if (t === q && (q.value || searchTimer)) { q.value = ''; commitSearch(); }
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (t === q) flushSearch();
      const links = [...main.querySelectorAll('a.res')];
      if (!links.length) return;
      const i = links.indexOf(t);
      if (t === q && e.key === 'ArrowDown') { e.preventDefault(); links[0].focus(); }
      else if (i >= 0) {
        e.preventDefault();
        if (e.key === 'ArrowDown') links[Math.min(i + 1, links.length - 1)].focus();
        else if (i === 0) q.focus();
        else links[i - 1].focus();
      }
    }
  });
}

function setNav(open) {
  open = open && !desktopNav.matches;
  if (open === document.body.classList.contains('nav-open')) return;
  if (open) ensureSide();
  document.body.classList.toggle('nav-open', open);
  menu.setAttribute('aria-expanded', String(open));
  for (const el of navBackground) el.inert = open;
  if (open) side.querySelector('.side-close').focus();
  else if (!desktopNav.matches) menu.focus({ preventScroll: true });
}

/** A back-to-top button that appears once the page is more than a screen and a half long. */
function bindTop() {
  const btn = $('top');
  let queued = false;
  const sync = () => { queued = false; btn.hidden = scrollY < innerHeight * 1.5; };
  addEventListener('scroll', () => {
    if (!queued) { queued = true; requestAnimationFrame(sync); }
  }, { passive: true });
  btn.onclick = () => {
    scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    main.querySelector('h1')?.focus({ preventScroll: true });
  };
}

let applySettings = () => {}; // set by bindSettings; re-reads the stored settings into the page

function bindSettings() {
  const grouping = $('set-grouping');
  const dp = $('set-dp');
  const theme = $('set-theme');
  const size = $('set-size');
  // Saved choices win; otherwise grouping follows the browser locale.
  const langs = navigator.languages?.length ? navigator.languages : [navigator.language || 'en-IN'];
  const defaults = { grouping: langs.some((l) => /-IN$/i.test(l)) ? 'in' : 'intl', dp: 'auto', theme: 'system', size: 'normal' };
  const apply = () => {
    const s = { ...defaults, ...store.settings };
    settings.grouping = grouping.value = s.grouping;
    settings.dp = dp.value = s.dp;
    theme.value = s.theme;
    size.value = s.size;
    document.documentElement.dataset.theme = s.theme;
    document.documentElement.dataset.size = s.size;
  };
  applySettings = apply;
  const redraw = () => {
    if (route.view === 'tool' && full.get(route.id)?.type === 'custom') {
      main.querySelector('.fav')?.setAttribute('aria-pressed', String(store.isFav(route.id)));
    } else {
      render(true);
    }
  };
  apply();
  for (const el of [grouping, dp, theme, size]) {
    el.onchange = () => {
      store.setSetting(el.id.slice(4), el.value);
      apply();
      if (el === grouping || el === dp) redraw();
    };
  }
  $('clear-data').onclick = () => {
    const cleared = store.clear();
    apply();
    redraw();
    toast(cleared ? 'Favourites, saved results and settings cleared' : 'Could not clear data saved in this browser.');
  };
  menu.onclick = () => setNav(true);
  $('scrim').onclick = () => setNav(false);
  side.addEventListener('click', (e) => { if (e.target.closest('a')) setNav(false); });
  desktopNav.addEventListener('change', () => { setNav(false); renderSide(); });
  // Hash routing owns '#…', so the skip link moves focus instead of navigating.
  skip.onclick = (e) => { e.preventDefault(); main.focus(); };
}

export async function start() {
  bindSettings();
  bindKeys();
  bindTop();
  q.maxLength = MAX_QUERY;
  q.addEventListener('input', onSearchInput);
  q.closest('form').addEventListener('submit', (e) => {
    e.preventDefault();
    flushSearch();
    main.querySelector('a.res')?.click();
  });
  tools = expandCatalog(CATALOG);
  byId = new Map(tools.map((t) => [t.id, t]));
  counts = new Map(CATEGORIES.map((c) => [c.id, 0]));
  for (const tool of tools) counts.set(tool.cat, (counts.get(tool.cat) || 0) + 1);
  q.placeholder = `Search ${countOf(tools.length)} tools · try “5 ft to cm”`;
  // Moving to another address (a link, back or forward) supersedes anything typed but not yet applied.
  const navigated = () => { clearTimeout(searchTimer); searchTimer = 0; render(); };
  addEventListener('hashchange', navigated);
  addEventListener('popstate', navigated);
  render(true);
  main.querySelector('h1')?.focus({ preventScroll: true });
  document.documentElement.classList.add('ready');
  // Fetch the search data once the first view is painted and the page has loaded (so it never stretches the load event);
  // the unit converters are warmed after it. A query typed or opened earlier starts the fetch at once, from viewSearch.
  if (document.readyState === 'complete') idle(loadSearch);
  else addEventListener('load', () => idle(loadSearch), { once: true });
}
