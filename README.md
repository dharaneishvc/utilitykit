# UtilityKit

**Free, fast, private converters & calculators: one static site, 1,750+ tools across 32+ subjects, works offline.**

🔗 **GitHub Pages URL (after deployment):** https://dharaneishvc.github.io/utilitykit/

Units · sizes · date & time · mathematics · geometry · applied mathematics · statistics · numbers & notation · physics · chemistry · biology · earth & space · computer science · electrical & electronics · mechanical & civil engineering · finance · accounting · economics · business · health · clinical & pharmacy · sports · agriculture · languages & scripts · humanities · education & exams · home & DIY · vehicles & travel · everyday · text tools · music, photo & colour · format validators.

> Developed by **Dharaneish V C** · [LinkedIn](https://www.linkedin.com/in/dharaneishvc) · [GitHub](https://github.com/dharaneishvc) · [Portfolio](https://dharaneishvc.github.io/portfolio/)

---

## Features

- 🔎 **Smart search**: typo-tolerant (`lenght` → Length), keyword and unit-aware, and not thrown by numbers or filler words (`emi 5 lakh 8.5% 20 years` finds the EMI calculator, `gcd and lcm` finds both tools), with **instant answers** (`5 ft to cm`, `5 ft 10 in to cm`, `100 c to f`, `2 lakh sqft to acre`) and **arithmetic in the search box** (`15% of 240`, `30% off 2000`, `what percent is 30 of 120`, `increase 5000 by 12%`, `12*(3+4)`). Hindi (Devanagari) queries such as `क्षेत्रफल` are translated to English keywords. The keyword index loads after the first paint, so the page is interactive immediately.
- 🗂️ **Browse by subject and topic**: 32 subjects in 8 areas (Mathematics & statistics, Natural sciences, Computing & engineering, Business & economics, Health, sports & agriculture, Language, humanities & learning, …), each split into textbook-style topics. Reference tables (times tables, the periodic table, SI units, wire gauges, grammar charts…) sit in the subject they belong to. Nothing is organised by class, exam or college major.
- 🧮 **Expressions everywhere**: number fields accept `12*3+4`, `2^10`, `18%`, `5k`, `2 lakh`, `1.5cr`, `1,00,000`, `₹25,00,000`, `Rs. 5,000` and native digits such as `२५,००,०००`. A decimal comma (`1,5`) is rejected with a hint instead of being misread as 15
- 🔢 **Calculator with keypad**: tap-key calculator with brackets, phone-style percent, memory, previous answer, history, optional scientific keys (degrees or radians) and full keyboard typing.
- 🔗 **Shareable calculations**: bookmark or share ordinary calculator inputs through the URL. Passwords and sensitive identifier checks stay in the current tab and are never included in links, messages or saved results. Custom tools share the tool page, not the current session.
- 📤 **Copy as message and Share result**: turn a result and its inputs into a short plain-text message, or hand it to the phone's share sheet.
- 💾 **Saved results**: keep a calculation with its inputs on this device (`#/saved`), reopen it later, and **download or restore a backup** of favourites and saved results to move them to another device. Nothing is uploaded.
- 🇮🇳 **Indian or international grouping** (`1,00,000` / `100,000`), adjustable decimal places, light/dark theme
- 📋 Copy any result, **copy all results at once as text**, copy tables as TSV, download as CSV, print-friendly pages
- 📱 Mobile-first responsive UI with a **± key on touch devices** for fields that accept negative numbers (phone keypads often lack a minus); ⌨️ keyboard shortcuts (`/` or `Ctrl+K` search, `↑↓` navigate, `Esc` clear, `?` help)
- ✈️ **Offline** after the first visit (service worker)
- ⭐ **Favourites, recent tools and remembered settings**: kept only in this browser (validated `localStorage`), cleared with one click.
- 🔠 **Text size and theme**: Normal, Large or Extra large text and light, dark or system theme, applied before the first paint so nothing flashes.
- ☀️ **Keep screen on** for the timers, stopwatch and breathing tools (Screen Wake Lock, where the browser has it); the choice is remembered.
- 💬 **Report a problem** on every tool opens a prefilled GitHub issue with the tool name and page, never your inputs. An **About, privacy and shortcuts** page (`#/about`, or press `?`) explains how it works and how to install the app on Android, iPhone and desktop. A **back to top** button appears on long pages.
- 🌐 **A real page for every tool and subject**: the deploy step writes a static HTML page per tool and per subject with its own title, description and structured data, plus a full sitemap, so search engines and shared links land on the right tool. Opening one loads the same app.
- 🔒 **Private by design**: no backend, cookies, analytics or accounts. No third-party requests. Strict CSP with no inline scripts or styles
- ♿ Labelled controls, live results, keyboard focus, reduced motion, forced-colours (high contrast) support and safe-area insets for notched phones; axe checks key screens against WCAG 2.1 AA rules in CI
- 🪶 **Zero runtime dependencies**, no framework, no bundler: the browser loads plain ES modules and only the subjects you open

**Deliberately excluded:** live rates, tax-slab or tariff lookups, bank and PIN directories, and general-purpose PDF, image, or media editing. Calculations use supplied inputs or named reference data. Published standards and example assumptions can still change; verify them before relying on a result.

## Browser support

UtilityKit targets current evergreen browsers (Chrome and Edge, Firefox, Safari including iOS). Newer features have fallbacks: the colour palette without `light-dark()`, text statistics without `Intl.Segmenter`, whole-word replace without regex lookbehind, and viewport units without `dvh`. ESLint rejects regex-lookbehind literals because they stop a whole module from parsing before Safari 16.4. Browsers older than about 2022 are not in the test matrix, and native iOS keypads, installation and screen readers are not covered by the automated tests.

## Run locally

The site is plain static files, so running it needs **no `npm install`**: the dev server uses only Node's built-in modules.

**1. Install [Node.js](https://nodejs.org) 22 or newer** (once). Check it with:

```bash
node --version
```

**2. Get the code and open the folder:**

```bash
git clone https://github.com/dharaneishvc/utilitykit.git
cd utilitykit
```

**3. Start the server:**

```bash
npm run dev
```

**4. Open http://localhost:5173** in a browser. Press `Ctrl+C` in the terminal to stop the server.

To use another port, run `npm run dev -- --port 8080` (then open http://localhost:8080).

No Node? Python works too: `python -m http.server -d site 5173`. Opening `site/index.html` directly from disk (`file://`) does **not** work, because browsers block ES modules and the service worker there.

### Develop and test (optional)

Only needed if you change tools or want to run the checks:

```bash
npm install                        # ESLint and Playwright (creates node_modules/)
npx playwright install chromium    # one-time browser download for the E2E tests
npm run gen                        # after changing site files, including HTML or tool definitions
npm run check                      # lint + unit tests (fast)
npm run test:e2e                   # browser tests (desktop and mobile)
```

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Localhost-only static server for `site/` (`--port 8080` to change the port) |
| `npm run lint` | ESLint (also bans `innerHTML`, `eval`, `fetch` and direct storage access outside `ui/store.js`) |
| `npm run test:unit` | Core and tool unit tests plus a fuzz/contract test of **every** tool |
| `npm run test:coverage` | Unit tests with coverage |
| `npx playwright install chromium` | One-time browser download for E2E |
| `npm run test:e2e` | Chromium desktop and Pixel 7 emulation; see the [testing guide](docs/TESTING.md) for the full mobile sweep and optional Firefox/WebKit |
| `npm run test:e2e:ui` | Interactive Playwright UI |
| `npm test` | Unit + E2E |
| `npm run check` | Lint + unit (fast pre-commit check) |
| `npm run stats` | Tool counts per category |
| `npm run gen` | Regenerate the compact catalogue, search keywords and service-worker precache/version after changes in `site/` |
| `npm run build` | Write the deployable site to `dist/`: `site/` plus a static HTML page per tool and subject and a full sitemap (the Pages workflow runs this) |
| `npm run assets` | Render favicon, PWA icons, social preview and install screenshots (Playwright Chromium required) |

Limit the fuzz harness to some categories: `UK_CATS=finance,units npm run test:unit` (PowerShell: `$env:UK_CATS='finance,units'; npm run test:unit`), or to specific tool packs while developing one: `UK_PACKS=finance-more npm run test:unit`.

## Deploy to GitHub Pages

```bash
git init
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin https://github.com/dharaneishvc/utilitykit.git
git push -u origin main
```

Then, on GitHub, go to **Settings → Pages → Build and deployment → Source: GitHub Actions**.
The workflow [`.github/workflows/pages.yml`](.github/workflows/pages.yml) runs lint → unit → E2E, builds the static per-tool pages into `dist/` with `node scripts/pages.mjs`, and publishes `dist/` on every push to `main`. Pull requests are tested but not deployed.
If you publish under a different owner or repository name, update the canonical/social URLs, sitemap, robots file and 404 redirect for the new URL.

## Project structure

```
site/                 ← the app; scripts/pages.mjs copies it to dist/ and adds the per-tool pages
  index.html          shell (CSP, header, search, settings, footer)
  sw.js               versioned offline service worker
  manifest.webmanifest install metadata
  assets/             app.css, icons, social preview, install screenshots
  src/boot.js         tiny classic script: applies the saved theme and text size before first paint
                      and turns a static tool-page address into the app's hash route
  src/core/           pure logic: expression parser, formatter, engine, units, search, Hindi
                      query translation, share messages, routing, CSV
  src/catalog.js      generated compact metadata (id, name, description) loaded at startup
  src/search-data.js  generated keywords and unit aliases, fetched after the first paint
  src/categories.js   the 32 subjects, their areas and their ordered topics
  src/tools/          lazy-loaded tool definitions: one module per subject, plus optional
                      <subject>-<topic>.js "packs" listed in registry.js that load with it
  src/lib/            heavier helpers used by tools (inputs.js has the shared input factories)
  src/ui/             DOM rendering (h() helper, generic renderers, app shell, the lazy About and
                      Saved pages, on-device store, wake lock)
tests/unit/           node:test suites
tests/e2e/            Playwright specs
docs/                 HLD, LLD, TOOL-SPEC, TESTING
scripts/              dev server, stats, catalogue/service-worker generator, static page builder, image generators
```

## Documentation

- [High-level design](docs/HLD.md): goals, architecture, quality attributes
- [Low-level design](docs/LLD.md): module APIs, algorithms, error policy
- [Tool spec](docs/TOOL-SPEC.md): how to define a tool (calc / units / table / custom)
- [Testing](docs/TESTING.md): strategy, fuzz harness, edge cases, commands
- [Contributing](CONTRIBUTING.md)

## Add a tool in 30 seconds

```js
// site/src/tools/everyday.js
{
  id: 'tip-split', name: 'Tip & bill splitter', type: 'calc', group: 'Money',
  desc: 'Split a bill with tip between people', keywords: ['restaurant', 'share'],
  inputs: [
    { id: 'bill', label: 'Bill', type: 'number', value: 1200, min: 0 },
    { id: 'tip', label: 'Tip', type: 'number', value: 10, min: 0, unit: '%' },
    { id: 'n', label: 'People', type: 'int', value: 3, gt: 0 },
  ],
  compute: ({ bill, tip, n }) => [
    { label: 'Each pays', value: bill * (1 + tip / 100) / n, fmt: 'money' },
    { label: 'Total', value: bill * (1 + tip / 100), fmt: 'money' },
  ],
}
```

The UI, search, URL state and the fuzz tests pick it up automatically. Add a known-answer test in `tests/unit/<category>.test.js`, then run `npm run gen` so the compact catalogue and offline precache remain fresh.

## Offline install and updates

Open the site once while online and wait for the offline-ready indicator; the service worker precaches the complete app, including every category's tools. On supported browsers, use **Install** in the settings panel or the browser's install control. A new deployment is offered as an update and is applied when you choose **Reload**. The app makes no third-party requests and tool calculations continue to work offline.

## Disclaimer

Results are for information only. Verify anything critical (medical, financial, structural) with a qualified professional.

## License

[MIT](LICENSE) © Dharaneish V C
