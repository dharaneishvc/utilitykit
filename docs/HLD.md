# High-Level Design (HLD)

## 1. Goal

One fast, private, **fully static** web app with a broad catalogue of converters and calculators, hosted free on GitHub Pages.

| Requirement | Decision |
|---|---|
| Free hosting, zero ops | Static files on GitHub Pages, deployed by GitHub Actions |
| No live data | Maths, user-supplied rates and reference data. No live rates, tax slabs, state tariffs or directories; review reference assumptions when standards change |
| No server state | No backend, accounts, cookies or analytics. Ordinary tool state is shareable by URL; sensitive inputs stay in tab memory. Favourites, recents, saved results and display settings stay in this browser only, and a backup file moves them to another device |
| Fast, no bloat | Vanilla ES modules, zero runtime dependencies and no framework; a small generator emits the search catalogue and service-worker version |
| Findable | Client-side fuzzy search over names, keywords, descriptions and unit names, plus instant answers ("5 ft to cm", "15% of 240", "12*3+4") and Hindi (Devanagari) queries. A build step adds a static page per tool and subject, so search engines and chat apps can index and preview each one |
| Broad browser support | Mobile-first responsive UI, keyboard navigation, automated accessibility checks on key pages, offline via service worker. Targets current evergreen browsers; newer CSS and JS features have fallbacks (palette without `light-dark()`, no `Intl.Segmenter`, no regex lookbehind) |

## 2. Architecture

```
┌──────────────────────────── Browser ────────────────────────────┐
│ index.html (shell, CSP)                                          │
│   └─ main.js ─► ui/app.js  (router · views · search UI · settings)│
│                   ├─ catalog.js (generated: id, name, desc, topic)│
│                   ├─ search-data.js (generated keywords, fetched  │
│                   │                  after first paint)           │
│                   ├─ ui/render.js (calc/units/table/custom views)│
│                   ├─ ui/about.js · ui/saved.js (loaded on demand)│
│                   ├─ ui/store.js (favourites, recents, saved)     │
│                   ├─ core/*   pure logic: engine, expr, format,   │
│                   │           units, search, share, route, csv    │
│                   └─ registry.js ─► tools/<category>.js on demand │
│                                      └─ lib/*.js (heavier logic)  │
│ sw.js  precache all app files · cache-first · consented updates   │
└──────────────────────────────────────────────────────────────────┘
          ▲ static files                     ▲ CI: lint → unit → e2e → build → deploy
     GitHub Pages  ◄──────────── GitHub Actions (pages.yml)
                                  └─ scripts/pages.mjs: site/ + a page per tool and subject
```

**Layers** (dependencies point downwards only):

1. **Core** (`site/src/core`): pure, DOM-free functions. Runs in Node for unit tests.
2. **Tools** (`site/src/tools`, `site/src/lib`): declarative tool definitions, one module per category plus optional packs (`<category>-<topic>.js`) loaded with it. Tools are data plus a pure `compute()`.
3. **UI** (`site/src/ui`): renders any tool generically from its definition. There are no per-tool pages.

## 3. Key flows

- **Boot**: a tiny classic script (`boot.js`) applies the saved theme and text size before first paint, and opens the app on a tool or subject when the address is one of the static pages (`/emi-calculator`, `/subject-finance`). HTML, CSS and the compact generated catalogue (id, name, description, topic) then paint the shell without importing any calculator. The home view renders first. The keywords and unit aliases (`search-data.js`) are fetched right after first paint, and the search index is built once they arrive (a search typed earlier waits for them). Opening a tool dynamically imports only its category module (and packs).
- **Routing**: hash routes (`#/`, `#/?q=`, `#/c/<subject>`, `#/t/<tool>?inputs`, `#/all`, `#/saved`, `#/about`). These need no server rewrites, so they work on GitHub Pages.
- **Subjects and topics**: `categories.js` is the single description of the structure. The 32 subjects (one lazy-loaded code module each, plus optional packs) are grouped into 8 areas for the menu and home page, and each subject lists its ordered topics. A tool's `group` is one of its subject's topics, so every page is organised by what a tool is about; reference tables live in the subject they belong to (the periodic table in Chemistry, wire gauges in Electrical), not in a catch-all. Nothing is organised by class, exam or college major; those words survive only as search keywords.
- **Calculate**: input event → `engine.run(tool, raw)` → coerce + validate → `compute()` → normalised rows → `render.results()`. Non-default inputs are mirrored to the URL with `history.replaceState` unless the tool handles private input. A result can be copied, copied as a ready-to-paste message (`core/share.js`), shared with the Web Share API, or saved on the device.
- **Search**: catalogue metadata supports discovery without loading tool implementations. Tokens are matched with prefix and edit-distance tolerance against weighted fields. Conversion queries ("5 kg to lb", "5 ft 10 in to cm") and plain arithmetic ("12*3+4", "15% of 240", "what percent is 30 of 120") are answered inline; the matching category is loaded only if full conversion data is needed. Queries typed in Devanagari are translated to the English words the tools are indexed under by a small word list that loads only for such queries.
- **Static pages**: `scripts/pages.mjs` copies `site/` to `dist/` and adds one page per tool (`/<id>`) and per subject (`/subject-<id>`) with its own title, description, canonical link, social card, structured data and a plain-text summary, plus a sitemap. Each is the full app, so `boot.js` opens it on that tool. GitHub Pages serves `/<id>.html` at `/<id>`.
- **Offline/PWA**: the versioned service worker precaches all runtime files and serves them cache-first. Once its install completes, every category can be opened offline, including categories not previously visited. The app is installable from supported browsers; an update is activated only after the user chooses Reload.

## 4. Quality attributes

| Attribute | How |
|---|---|
| Performance | No framework or runtime dependencies; the generated catalogue holds only what the first views need, and keywords load after first paint; category modules are lazy-loaded; the service worker caches runtime files |
| Security | Strict CSP (`script-src 'self'`, `style-src 'self'`; inline styles only via CSSOM), no `innerHTML`/`eval` (lint-enforced), safe expression parser (no `Function`), CSV formula-injection guard, `rel=noopener`, no third-party requests |
| Privacy | No network calls besides the site's own files. Only favourites, recents, saved results and display settings are saved, in two validated on-device keys that **Clear saved data** removes; a backup file is created only when the user asks |
| Accessibility | Semantic landmarks, labelled controls, `aria-live` results, `aria-invalid` errors, skip link, visible focus, reduced-motion, axe checks in CI |
| Reliability | Every tool is fuzzed in CI (boundaries, extremes, emoji, huge text); outputs must be finite and fast |
| Maintainability | Adding a tool means adding one object, then running `npm run gen`. A generic renderer and test harness cover it automatically |

## 5. Out of scope (by design)

Live or jurisdiction-dependent lookups: currency/gold rates, income-tax slabs, GST rate lookups, electricity tariffs, stamp duty, IFSC/PIN directories and holidays. General-purpose PDF, image and media editing and developer workflows are out of scope; educational CS and media-related calculations are in scope.
