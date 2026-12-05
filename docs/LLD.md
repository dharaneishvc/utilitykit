# Low-Level Design (LLD)

The tool definition contract is in [TOOL-SPEC.md](TOOL-SPEC.md). This document covers the modules that consume it.

## Directory map

```
site/
  index.html            shell: CSP, header/search/settings, nav, main, credit footer
  sw.js                 versioned service worker (precache, cache-first, user-approved update)
  manifest.webmanifest  install metadata and icons/screenshots
  assets/app.css        single stylesheet (themes via light-dark() with a fallback palette, mobile-first)
  src/boot.js           classic script run before first paint: saved theme and text size, and the tool or subject a static page opens on
  src/main.js           entry: start() + PWA/SW registration
  src/catalog.js        generated compact catalogue (id, name, description, topic) for fast startup
  src/search-data.js    generated keywords and unit aliases, fetched after first paint (same version `V` as the catalogue)
  src/categories.js     AREAS and subjects {id, area, name, icon, desc, note?, topics[]}; the ordered topic lists are the only valid `group` values
  src/registry.js       validateTool(), loadCategory() → dynamic import of tools/<cat>.js and its packs
  src/core/             pure logic (Node-testable): engine, expr, format, units, search, share, hindi, route, csv, kit
  src/tools/<cat>.js    tool definitions (export default [...])
  src/tools/<cat>-<topic>.js  optional "packs": more tools for the same category (see below)
  src/lib/<cat>-*.js    heavier pure helpers used by tools; lib/inputs.js: shared input factories; lib/keypad.js: keypad calculator logic
  src/ui/               DOM code (dom.js, render.js, app.js, store.js, about.js, saved.js, wake.js, pwa.js)
tests/unit/             node:test (core + per-category + generic registry fuzz + UI helpers)
tests/e2e/              Playwright (desktop Chrome + Pixel 7; Firefox and iPhone 13 optional)
scripts/                serve.mjs, stats.mjs, gen.mjs, pages.mjs, assets.mjs
dist/                   build output of `npm run build` (git-ignored): site/ plus a static page per tool and subject
```

## Tool packs (registry.js)

A category module can grow large. Rather than one huge file, extra tools for a category live in pack modules named `tools/<category>-<topic>.js` (for example `math-aptitude.js`). Each default-exports an array exactly like a category module and is listed in the `packs` map in `registry.js`. `loadCategory(cat)` and `loadTools()` import the category module and its packs together and validate the combined list, so ids must be unique across them. Packs need no other wiring: search metadata, the generator, the fuzz harness and tests all see them through the registry.

## core/expr.js: safe number parser

`parseNumber(str) → number | NaN`. It uses a tokenizer and a recursive-descent parser (there is **no** `eval`).

- Grammar: `expr := term (('+'|'-') term)*`, `term := unary (('*'|'/'|'%') unary)*`, `unary := '-' unary | power`, `power := atom ('^' unary)?` (right-associative), `atom := number suffix? | '(' expr ')'`.
- Numbers accept grouping `1,00,000` / `1,234,567` / `1_000`, `.5`, and e-notation. A comma must be a thousands separator: the last group has exactly three digits and the groups are uniform (`1,00,000`, `100,000`). Anything else (`1,,2`, `1,`, and decimal commas such as `1,5`, `1,50` or `0,500`) is rejected, because it would otherwise be silently read as a number 10× larger. `numberTip()` turns that rejection into a hint.
- A leading `₹ $ € £ ¥`, `Rs`/`Rs.` or `INR` is ignored, and digits of the Indian scripts, Arabic-Indic, Persian and full-width forms (`२५,००,०००`) are converted to 0-9 by `asciiDigits()`.
- Suffixes (optional space): `k`, `l|lakh|lac`, `cr|crore`, `m|mn`, `b|bn`.
- `%`: postfix (`50%` → 0.5, `200*10%` → 20), or modulo when followed by an operand (`10 % 3` → 1).
- Unicode `− × ÷` are normalised. Input is capped at 200 characters. Division by zero and non-finite results → NaN.

## core/format.js: display formatting

`settings = { grouping: 'in'|'intl', dp: 'auto'|n }` is mutated by the settings panel; `ui/store.js` saves the choice on this device.
`fmt(v, kind)`, where kind is `num` (default) | `int` | `money` (2 dp) | `pct` | `sci` | `raw` | a number of decimal places.
In auto mode, numbers use 12 significant digits (which hides `0.1+0.2` noise). Values ≥ 1e15 or < 1e-6 are shown as `a × 10ⁿ`.
Indian grouping is done with `Intl.NumberFormat('en-IN')`, and international grouping with `en-US`.

## core/engine.js: tool runner

```
coerce(tool, raw) → typed values  (throws UserError on invalid input)
run(tool, raw)   → { ok: true, values, out: { rows, table?, note? } } | { ok: false, error }
```

- Per-type coercion: `number`/`int` use `parseNumber` plus `min`/`max`/`gt`/`lt`/integer checks. `select` falls back to the default when the value is unknown (URL tampering). `date` must be strict `YYYY-MM-DD` and round-trip. `time` is `HH:MM`. Text is capped by `maxLength` (default 2 000 for `text`, 100 000 for `textarea`).
- Resource limits: a stack overflow, an invalid array or string length, or an oversized regular expression raised while computing becomes `{ ok: false, error: 'This input is too large or too deeply nested for this tool.' }`. Other exceptions still propagate. The expression parser (`lib/math-expr.js`) also rejects more than 500 symbols, which bounds recursion depth.
- `optional: true` numeric inputs become `null` when empty.
- The output is normalised. Any non-finite numeric row value becomes `{ ok: false, error: 'No valid result…' }`, so the UI never prints `NaN`.
- `UserError` (thrown via `fail(msg)`) becomes a friendly error. Any other exception propagates (it is a bug and the tests will catch it).

## core/units.js: unit conversion

Units are either `[id, label, factor, aliases?]` (linear: `base = x·factor`) or `{ id, label, to(x), from(base) }` (affine/non-linear, e.g. temperature, gauges, dB).
`convert(tool, x, from, to)` normally converts through the base unit. For a linear pair, it uses the ratio directly when the intermediate would overflow or lose precision in the subnormal range. The all-units table includes only finite values; an undefined or out-of-range selected pair shows an inline error.

## core/search.js: search index

- The app expands the generated `catalog.js` at startup (names and descriptions only). Right after first paint it imports `search-data.js` (keywords and unit aliases, one row per catalogue row in the same order) and attaches it with `attachSearchData()`. The two files carry the same version `V`; a mismatch makes the app ignore the search data and search names and descriptions only. `buildIndex()` runs once the data has arrived, in idle time. A search typed before that shows "Loading search…" and answers as soon as the data is in.
- `buildIndex(tools, cats)` builds one entry per tool, with normalised fields and weights (name 10, unit names 5, keywords 6, group + category 3, description 2). It also builds `unitMap` (unit name/alias → [{ tool, unit }]) for instant answers.
- Category implementations are dynamically imported on demand. A metadata-only conversion match is completed after its category loads.
- Token score uses the best match per field: exact word (×1) > prefix (×0.75, for 2 or more characters) > substring (×0.5, for 3 or more characters) > fuzzy OSA distance ≤ 1 (for 4 or more characters) or ≤ 2 (for 8 or more) (×0.35). Fuzzy matching is off for a word that a tool spells that way (`index.vocab`: the words of names, descriptions, groups and unit names, not keywords, which hold misspellings on purpose), so `urea` is never taken for `area`. Numbers never match each other as typos (1990 is not 1920), while codes such as `rot13` still do.
- Query words fall into four kinds:
  - Filler (`to`, `in`, `of`, `on`, `by`, `with`, `up`, `per`, `how`, `what`, `calculate`, `find`, `out` in `out of`, and similar): never required and never scored, so `cm to feet and inches` cannot favour a tool that merely starts with "to" (Torque) or contains "and".
  - Kind (`calculator`, `calc`, `converter`, `convert`, `conversion`): optional, and a whole-word match counts a tenth, so a name that merely says "calculator" does not beat one that has the topic word.
  - Values: a token that starts with a digit (`5`, `8.5%` → `8` and `5`, `70kg`), the unit right after a number when some converter has it (`5 lakh`, `10 years`, `5000 per month`), and a code with digits or a word after a number that no tool has at all (`ff5733`, `12 lpa`). A value never has to match and only breaks ties, where a tool names it as a whole word (`3 phase`, `555 timer`). A query made only of values, fillers and kinds is searched as typed.
  - Words: everything else, all required.
- With values and two or more words, tools are ranked by how many words they have, each weighted by how rare it is among tools (`ln(1 + tools / (1 + tools containing the word))`), and the stronger half is kept, so a rare topic word beats generic ones (`split 2400 among 5 people`, `moles in 10 g of water`). `partial` is set when no tool has every word.
- Otherwise every word is required (AND). When no tool, or up to three, have every word, tools that have most of them follow the exact matches, and `partial` is set when there are no exact matches. For two words these are the tools that have either word, rarity-weighted as above, but only if each word is a real word of some tool (a name, keyword or unit word, `entry.words` weight ≥ 5), not a typo or a piece of a longer word: `gcd and lcm` and `plaster quantity` work, while `stamp duty` (no tool has "stamp") shows "No results" rather than time stamps and duty cycles. For three or more words they are the tools that match at least half of them and at least two (`drug dose by weight`, `how to calculate compound interest for my grandmother`). A tool listed this way needs one solid match (score ≥ 5: a name, keyword or unit word, or the start or inside of a name word), so garbled words alone find nothing.
- Every result gets a bonus for a name equal to (+30), starting with (+15) or containing from the start of a word (+8) the query, and +3 for listing the query as a keyword (the key ignores filler, kind and value words, so `mean of 4 8 15` is the keyword `mean`). Ties keep the catalogue order, which lists the main tools of a group first. A bonus for converters that have the query as a unit name was tried and dropped: on a benchmark that types every keyword of every tool, it helped `kg` but let obscure unit symbols (`fd`, `rd`, `hz`) beat the tools they are really about.
- `conversionAnswer` matches `^(number)? (unit) (to|in|into|as|->|=) (unit)$`. It tries plural and `sq`/`cu` variants, and requires both units to belong to the same tool. That tool is always included and ranked first. It also matches two quantities of one kind (`5 ft 10 in to cm`, `1 kg 500 g to lb`, `2 hr 30 min to sec`): the second is converted to the first unit and added, and the answer carries `parts` for display and `x` as the total in the first unit for the link into the converter. Offset units (temperatures), the same unit twice and mixed kinds give no answer.
- `calcAnswer` answers plain arithmetic typed into the search box (`12*3+4`, `(45 × 12) ÷ 3`, `2^10`) and the phrases `15% of 240`, `30% off 2000`, `what percent is 30 of 120` (also `30 is what percent of 120` and `450 out of 500 percentage`, answered with a `%` unit) and `increase 5000 by 12%` / `decrease 800 by 15%`, using `parseNumber`. A zero divisor or a missing number gives no answer. Dates such as `2024-12-31` are not arithmetic. It returns `{ value, expr, unit? }`; `expr` opens in the Basic calculator, and a test checks that it gives the same value there. `search()` returns `{ answer, calc, results }`.

## core/hindi.js: Devanagari queries

`translate(query)` turns a query containing Devanagari into the English words the tools are indexed under, using a list of about 300 common words (for example `प्रतिशत` → percentage, `ब्याज` → interest, `फुट` → feet, `से` → to). Spelling variants collapse (nukta, joiners, chandrabindu → anusvara), common plural endings are dropped, Latin words and digits (including Devanagari digits) pass through, and unknown words are ignored. The module is imported only when a query contains Devanagari.

## core/share.js: result messages

`buildMessage({ title, inputs, rows, url })` builds the text behind "Copy as message" and "Share result": the tool name, a one-line summary of the typed inputs (`describeInputs`, which uses select labels and shortens long text), up to eight result lines and the link. Tools with `shareInputs: false` never offer these actions or Save.

## core/route.js

`parseHash(hash) → { view: 'home'|'cat'|'tool'|'all'|'saved'|'about'|'missing', id?, params: URLSearchParams }`. A malformed percent-encoding gives `missing`.
`toolHref(id, params)` omits empty params, so URLs stay short. `issueHref(repo, tool, page)` builds the prefilled GitHub "new issue" link: it carries the tool name, id and the page address without inputs or a hash, and never the calculation.

## ui/render.js: generic renderers

| Type | Renderer | URL params |
|---|---|---|
| `calc` | Form generated from `inputs`, live results (or an action button if `live: false`), "= value" hint for expressions, Reset | each non-default input id, unless `shareInputs: false` |
| `units` | Value + from ⇄ to, factor line, all-units table | `v`, `from`, `to` |
| `table` | Filterable reference table with Copy (TSV) / CSV download | `f` |
| `custom` | `tool.render(root, api)`, where `api = { h, fmt, results, copy, download, params }`. Returns an optional cleanup function | tool-defined |

Errors are shown with `role="alert"`, and the matching field gets `aria-invalid="true"`.
Number fields that accept negatives (no `min`/`gt` of 0 or more) get a **±** button (`flipSign()` in `core/expr.js`). CSS shows it only for coarse pointers, because phone numeric keypads often have no minus key. A result set with more than one row gets a **Copy all results** button that copies one `label: value unit` line per row; every calculator and converter result also gets **Copy as message** and, where the browser has the Web Share API, **Share result** (see `core/share.js`). Tools with `shareInputs: false` get neither. A paste of more than 20 000 characters is recalculated after a 300 ms pause, so typing stays responsive. In tables, text columns with sentence-length cells wrap (`td.w`) instead of forcing a sideways scroll.

## ui/app.js: shell controller

- `render(force)` is idempotent per hash. It runs the previous view's cleanup, picks a view, replaces `main` children, re-marks the side nav, and manages focus/scroll (the search box keeps focus while typing).
- The subject menu is built once and only re-marked (`active`, `aria-current`) on navigation; its subjects sit under labelled area groups, after Home, All tools and Saved results (with a count). Desktop builds it at start; phones build it the first time it opens, so a hidden menu is never laid out at startup. The home page repeats the areas as "Browse by subject". A subject page lists its topics, in the order declared in `categories.js`, as jump links followed by one section per topic. Search text is limited to 200 characters (`MAX_QUERY`).
- Counts of tools use integer formatting, so the decimal-places setting never turns "1,389" into "1,389.00".
- Search typing uses `replaceState` on home and `pushState` elsewhere, so Back returns to the previous page. While the keyword file is loading the search view shows "Loading search…"; Devanagari queries load `core/hindi.js` first; an arithmetic query shows its answer above the results.
- Keyboard: `/` or `Ctrl/⌘+K` focuses search; `↑`/`↓` move through results; `Enter` opens the first result; `Esc` clears the search or closes the drawer; `?` (outside a field and outside the keypad calculator's display) opens the About page.
- Settings: the default grouping is Indian if any `navigator.languages` entry ends with `-IN`. Theme and text size are set via `data-theme` and `data-size` on `<html>` (the root font size is scaled, so every rem-based size follows). Saved choices override these defaults. `boot.js` applies a saved theme and size before first paint; `tests/unit/boot.test.js` keeps its accepted values identical to `store.js`.
- Lazy pages: `ui/about.js` (privacy, accuracy, backup and restore, shortcuts, offline and install help for Android, iPhone and desktop, accessibility, feedback, credits) and `ui/saved.js` (saved results) are imported on first visit by `viewPage()`, which shows "Loading…" and redraws when the code arrives.
- Report a problem: every tool page links to a prefilled GitHub issue (see `issueHref`). A back-to-top button appears after 1.5 screens of scrolling and respects reduced motion.
- Keep screen on: a tool with `keepAwake: true` (timers, stopwatch, breathing) gets a "Keep screen on" toggle when the browser has the Screen Wake Lock API. `ui/wake.js` takes the lock, releases it on leaving the page, and takes it again when the page becomes visible, because browsers drop it while hidden. A refused request is silent. The choice is stored as the `awake` setting.
- Privacy: `shareInputs: false` ignores incoming params and strips them from the address. In-memory edits survive formatting changes, but not navigation to a different tool or reload.
- Storage (`ui/store.js`): two `localStorage` keys. `utilitykit:v1` = `{ fav, recent, settings }` and `utilitykit:saved:v1` = the saved results `[{ id, q, s, t }]` (tool id, input query string, one-line summary, time). Saved results have their own key so a tab running an older version can never drop them. Everything is validated on read and on import (tool-ID pattern, allowed setting values, caps of 100 favourites, 8 recents, 60 saved results, 1,500 characters of inputs and 200 of summary per saved result). Read before writes to avoid restoring data another tab cleared. Blocked or full storage falls back to memory. `exportData()` and `importData()` back the backup file (`{ app: 'UtilityKit', version: 1, … }`, at most 1 MB): a restore replaces the data after the same validation, and a file that is not a UtilityKit backup changes nothing.

## Keypad calculator (tools/math-keypad.js, lib/keypad.js)

A `custom` tool. `lib/keypad.js` is pure: `press(state, key)` edits the expression text (operators replace each other, `−` may follow `× ÷ ^`, a decimal point and leading zeros are tidied, a name never merges with the next one, `±` toggles the sign of the last number, backspace removes a whole function name), `evalText(text, { ans, mem, angle })` evaluates it with `lib/math-expr.js` (unclosed brackets are closed, a dangling operator is ignored, `200 + 10%` means 220 as on a phone), and `equals()` returns the new state and the history entry. The tool file only draws the keys, the display, the memory and history, and listens to the keyboard on the display (which `ui/app.js` treats as an editing field, so `/` and `?` stay with the calculator).

## assets/app.css: compatibility and display modes

- The palette is declared once with `light-dark()`. A `@supports not (color: light-dark(...))` block repeats it for browsers from before 2024, for system, light and dark themes. `tests/unit/css.test.js` keeps the two in step, and `tests/e2e/theme.spec.js` forces the fallback on and compares computed colours.
- Hover styles sit inside `@media (hover: hover)` so touch screens never keep a stuck hover. Printing always uses a light palette. Forced-colours mode keeps the current-page marker as an outline. `viewport-fit=cover` plus `env(safe-area-inset-*)` padding keeps content clear of notches in landscape; `100dvh` has a `100vh` fallback.
- Form controls stay at 16 px or larger so iOS does not zoom on focus.
- JavaScript features newer than the target browsers have fallbacks (`Intl.Segmenter`, regex lookbehind). ESLint rejects lookbehind regex literals, which break parsing of a whole module on Safari before 16.4.

## sw.js: offline support

`npm run gen` creates the compact catalogue and the search data, refreshes the tool count quoted in `index.html`'s description and social tags, and updates a generated block in `sw.js` with the precache file list and a content-hash version. The worker precaches the complete runtime on install and serves listed same-origin GETs cache-first; therefore all categories are available offline after the initial cache install, even if they were never opened. On deploy, a new hash creates a new cache. The waiting worker is activated only after the user selects Reload in the update prompt; activation deletes older UtilityKit caches. A navigation to any address of the site (including the static pages `/emi-calculator`) is answered with the cached shell, whose `boot.js` opens the right tool, so the static pages work offline too.

`ui/pwa.js` registers the worker only on secure contexts (or localhost), reports offline readiness, exposes installation where supported, and presents waiting updates. `manifest.webmanifest` and the generated PNG/SVG assets provide install and sharing metadata.

## scripts/pages.mjs: static pages for search engines and link previews

`npm run build` writes `dist/`: a copy of `site/`, one `<tool-id>.html` per tool and one `subject-<id>.html` per subject, and a full `sitemap.xml`. Each page is `index.html` with its own title, description, canonical link, Open Graph and Twitter tags, `WebApplication` (tools) or `CollectionPage` (subjects) structured data with a breadcrumb, and a short plain-text body inside `<main>`: the description, the formula and note, the search terms people use, and a link into the app (for a subject, every tool by topic). The app replaces that body as soon as it starts, and `boot.js` rewrites the address to the hash route, so people get the normal app and crawlers get indexable text. All text is escaped; the build refuses a tool id that would overwrite a site file or look like a subject page. The deploy workflow runs it and publishes `dist/`; `tests/unit/pages.test.js` and `tests/e2e/pages.spec.js` (which serves a build the way GitHub Pages does) cover it.

## Generated files and assets

- After changing any tool definition, run `npm run gen` and commit the updated `src/catalog.js`, `src/search-data.js`, the tool count in `index.html` and the service-worker generated block. `tests/unit/generated.test.js` checks freshness and that the catalogue and search data share one version.
- After changing the icon/brand source or major catalogue count, run `npm run assets` to render the favicon, PWA icons, Open Graph card, and install screenshots. This requires the installed Playwright Chromium browser.
- Do not manually edit `src/catalog.js`, `src/search-data.js`, the tool count in `index.html` or the generated block in `sw.js`.

## Error-handling policy

| Source | Handling |
|---|---|
| Invalid user input | `UserError` → inline message, `aria-invalid` |
| Impossible maths (overflow, ÷0) | non-finite → generic "No valid result" |
| Tool bug (TypeError…) | propagates → console error → caught by unit and E2E tests |
| Module load failure | "Failed to load tools" message in `main` |
