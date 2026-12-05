# Testing strategy

| Level | Tool | Location | What it proves |
|---|---|---|---|
| Static | ESLint (flat config) | `eslint.config.js` | No unused vars or undefined globals. Bans `innerHTML`, `eval`, `new Function`, `fetch`, direct `localStorage`/`sessionStorage` outside `ui/store.js` (and the pre-paint `boot.js`), and regex lookbehind literals (they break parsing on Safari before 16.4) |
| Unit: core | `node:test` | `tests/unit/core.test.js`, `hindi.test.js`, `share.test.js` | Parser, formatter, engine validation, unit maths, search ranking and typos (filler and kind words, numbers and units as values, two-word and sentence fallbacks, correct words never "corrected", numbers never typos of each other, a name bonus), conversion answers including two quantities (`5 ft 10 in to cm`), arithmetic answers (`calcAnswer`, including `what percent is 30 of 120` and `increase 5000 by 12%`), Hindi word translation, result messages, routes (including the prefilled issue link), CSV escaping |
| Unit: UI helpers | `node:test` | `tests/unit/store.test.js`, `boot.test.js`, `wake.test.js`, `css.test.js`, `keypad.test.js` | On-device store validation (favourites, recents, settings, saved results, backup and restore of hostile files), the pre-paint script against hostile storage and the static-page address rewrite, Wake Lock races and refusals, keypad key handling and evaluation, and CSS rules that cannot be seen in Node (fallback palette matches `light-dark()`, hover only where hovering exists, print palette, 16 px form text) |
| Unit: generated files and pages | `node:test` | `tests/unit/generated.test.js`, `pages.test.js` | `catalog.js`, `search-data.js`, the tool count in `index.html` and the `sw.js` precache are fresh and share one version; every catalogue row matches its tool; the static page for a tool or subject has the right title, canonical link, social tags and structured data, escapes hostile text, and the full build writes one page per tool and subject plus the sitemap |
| Unit: tools | `node:test` | `tests/unit/<category>.test.js`, `<category>-<topic>.test.js` (one per pack) | Known-answer tests against textbook or official reference values for every category and pack |
| Unit: subjects and topics | `node:test` | `tests/unit/categories.test.js` | Every subject has an area; subject, topic and area names describe content (no class, exam or college-major words); every tool's `group` is a declared topic, no topic is empty, and the generated catalogue lists topics in the declared order |
| Contract + fuzz | `node:test` | `tests/unit/registry.test.js` | **Every** tool: valid schema, unique ids, defaults compute, and every input is fuzzed (see below) |
| E2E | Playwright | `tests/e2e/app.spec.js` | Search, subject areas and topics, validation, share links and private drafts, touch and keyboard navigation, 320px portrait, short landscape, tablet settings, theme, CSV/clipboard, print styles, timers, QR/graph mode controls, analog clock, saved data, the About page, report links, text size, back to top and keep-screen-on (with a mocked Wake Lock). Any CSP violation fails a test |
| E2E: features | Playwright | `tests/e2e/features.spec.js` | Copy as message and Share result (and their absence on private tools), saved results (save, reopen with inputs, remove, remove all, hostile data, menu count), backup download and restore (including refused and hostile files), arithmetic and Hindi search, a search typed while the keyword file is still loading, search results (Enter and the arrow keys act on what was just typed, a sentence that no tool matches in full still finds tools, numbers and units in a query, a two-quantity conversion, two words split between tools and a gap that says "No results", "Show more" adds results and keeps focus, the typed query is applied after a pause), the keypad calculator (taps, keyboard, percent, memory, history, scientific keys, every key labelled, errors), the speed maths drill played to the end and wrapped table columns |
| E2E: static pages | Playwright | `tests/e2e/pages.spec.js` | A fresh build served like GitHub Pages: `/emi-calculator` and `/subject-finance` open the app on the tool or subject, shared links keep their inputs, a crawler without JavaScript gets title, description, canonical link, summary and structured data, and the sitemap lists every page |
| E2E: layout | Playwright | `tests/e2e/layout.spec.js` | 16 screen sizes from 320x256 (the 400% zoom size) to 2560x1440, plus largest-text dark mode: no sideways scrolling, nothing sticking out or clipped, touch targets of at least 24 px, text of at least 11.5 px, and a focused field never hidden under the sticky header |
| E2E: display modes | Playwright | `tests/e2e/theme.spec.js` | The fallback palette (forced on) gives the same computed colours as `light-dark()` for every theme and OS setting; dark theme prints dark-on-white; forced-colours keeps the current section marked; landscape notch insets clear the content |
| E2E sweep | Playwright | `tests/e2e/all-tools.spec.js` | Every tool heading and body render without console errors, default-state errors or horizontal page overflow; the mobile sweep runs at 320 CSS pixels |
| Accessibility | axe-core + keyboard E2E | `tests/e2e/a11y.spec.js`, `tests/e2e/app.spec.js` | Checks for serious/critical WCAG 2.1 AA findings on key pages and open/invalid states, dark contrast, skip navigation and drawer focus |
| Offline | Playwright + SW | `tests/e2e/offline.spec.js` | The GitHub Pages-style subpath still loads after one visit and a network cut, including a fresh deep link, saved inputs and conversion search |
| PWA/metadata | Playwright | `tests/e2e/pwa.spec.js` | Manifest, icons and preview dimensions; the install control is shown only when the simulated browser prompt is available |

## Fuzz harness (registry.test.js)

For each `calc` tool, each input is varied **one at a time** from the defaults:

- numbers: `0, ±1, 0.5, 2, 7, 100, ±1e6, 1e9, 1e-9`, each `min`/`max`/`gt`/`lt` bound and ±1 around it (including invalid values), blank, malformed and non-finite expressions, and formats people paste: a non-breaking space, a zero-width space, native digits (`٥`, `१,००,०००`), a Unicode minus, hex, underscores, brackets, `5%`, `5 lakh`, a decimal comma and `-0`
- selects: every option, blank and an unknown option; checkboxes: both states; colours: black, white, a mid tone
- text: empty, whitespace, `abc`, numbers, lists, emoji + Devanagari + Tamil, a 2000-character string, HTML-like markup, and names every object inherits (`__proto__`, `constructor`, `toString`, `hasOwnProperty`, alone and as lines such as `constructor, 1, 2`), because a lookup table keyed by user text must not treat them as entries
- dates: `1900-01-01`, leap day `2000-02-29`, `2024-12-31`, `2100-12-31`, blank and invalid dates; times: midnight, midday, `23:59`, blank and invalid times

Each run must either succeed or return a friendly `{ ok: false, error }`. It must **never throw**, must finish in under 500 ms, and must never emit `NaN`, `Infinity` or `undefined` in output rows.
`units` tools: every unit round-trips (`a → b → a`), and default units exist. `table` tools: rows match the header width.

Hostile length is covered separately: the engine limits input length by type, the expression parser limits symbols, and unit tests feed 100,000-character strings (runs of spaces, digits, unary minus, `a^b^c…`) to the parsers, the search and the slowest tools, each of which must finish quickly. A pathological case must become a friendly error, never a hang or an uncaught exception.

## Edge cases covered explicitly

Indian grouping (`1,00,000`) and suffixes (`2 lakh`, `1.5cr`); `0.1+0.2` display; division by zero; leap years (`2024-02-29` valid, `2023-02-29` rejected); `-0`; very large and tiny numbers (scientific display); malformed URL params (unknown select values fall back, bad percent-encoding gives the 404 view); CSV formula injection; typo queries (`lenght`); empty search; Back-button history; mobile viewport overflow.

## Commands

```bash
npm run lint                     # static checks
npm run gen                      # refresh generated catalogue, search data, the tool count in index.html and service-worker precache/version
npm run build                    # dist/: site/ plus a static page per tool and subject, and the full sitemap
npm run test:unit                # all unit + fuzz tests (~seconds)
npm run test:coverage            # unit tests with coverage report
$env:TZ='Pacific/Kiritimati'; npm run test:unit   # time zones: date tools default to the browser's local "today" (bash: TZ=Pacific/Kiritimati npm run test:unit)
UK_CATS=finance,units npm run test:unit   # fuzz only some categories (PowerShell: $env:UK_CATS='finance'; npm run test:unit)
UK_PACKS=math-school,math-school-b node --test tests/unit/registry.test.js tests/unit/math-school.test.js   # fuzz only some tool packs, however unfinished the rest are
npx playwright install chromium  # once
npm run test:e2e                 # desktop + mobile E2E
npx playwright test pwa.spec.js  # metadata, manifest, and generated image dimensions
npx playwright test --project=desktop app.spec.js   # subset
npm run test:e2e:ui              # interactive runner
UK_FULL=1 npm run test:e2e       # also run the all-tools sweep on mobile
```

The default projects are desktop Chromium and Pixel 7 emulation. To also run desktop Firefox and an iPhone 13 profile in WebKit:

```bash
npx playwright install firefox webkit
UK_BROWSERS=1 UK_FULL=1 npm run test:e2e
```

In PowerShell: `$env:UK_BROWSERS='1'; $env:UK_FULL='1'; npm run test:e2e`.

The mobile profiles emulate viewport and touch behavior. They do not replace testing on physical phones, including native installation, virtual keyboards and screen readers.
For slower or shared runners, add `-- --workers=3` to reduce contention. The portfolio-wide tool sweep has a per-category timeout, and the A–Z axe check has a separate timeout because it scans the entire catalogue in one view.

CI (`.github/workflows/pages.yml`) runs lint, unit tests and the full desktop/mobile Chromium sweep on pushes to `main` and PRs. It deploys only if everything passes on `main`: the deploy job runs `node scripts/pages.mjs` and publishes `dist/` (the app plus the static pages). On failure, the Playwright HTML report is uploaded as an artifact.
