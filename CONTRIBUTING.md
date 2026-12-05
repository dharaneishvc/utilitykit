# Contributing

Thanks for helping! UtilityKit stays small and fast by following a few rules.

## Ground rules

1. **Timeless only.** No values that change over time or by state/region (rates, slabs, tariffs, prices, directories). Fixed standards (SI, ISO, IS codes) are fine. Cite the source in `note`.
2. **No runtime dependencies or bundling.** Plain ES modules. Do not add runtime packages. `npm run gen` only refreshes checked-in catalogue and service-worker metadata.
3. **No network; storage only through the store.** No `fetch` or cookies. A tool's inputs live in the URL; favourites, recents, saved results and settings live in two validated `localStorage` keys via `site/src/ui/store.js` (ESLint blocks direct `localStorage`/`sessionStorage`).
4. **Pure tools.** `compute()` is a pure function. No DOM access at import time (tests import tools in Node).
5. **Accessible by default.** Use the generic renderers. Custom tools must use labelled controls and `h()` (never `innerHTML`).

## Workflow

```bash
npm install
npm run dev            # http://localhost:5173
# edit site/src/tools/<category>.js  (see docs/TOOL-SPEC.md)
# or add a pack: site/src/tools/<category>-<topic>.js, then list it in the `packs` map in site/src/registry.js
npm run gen            # refresh the catalogue, search data, the tool count in index.html and the offline precache/version
npm run check          # lint + all unit/fuzz tests
npm run test:e2e       # before opening a PR
npm run build          # optional: dist/ with a static page per tool, as deployed
```

While a category is unfinished, test only your pack with `UK_PACKS=<pack> node --test tests/unit/registry.test.js tests/unit/<pack>.test.js` (it loads just that pack, so other work in progress cannot break it).

## Checklist for a new tool

- [ ] Unique kebab-case `id` (never rename a published id, because links depend on it). It must not be `index`, `404`, `assets`, `src`, `sw`, `manifest`, `robots` or `sitemap`, and must not start with `subject-` (the build writes a page per id)
- [ ] Clear `name`, a one-line `desc` (140 characters or fewer), a `group`, and helpful `keywords` (include Indian terms where natural, e.g. *lakh*, *bigha*)
- [ ] Sensible defaults that produce a result
- [ ] Input bounds (`min`/`max`/`gt`/`int`) instead of manual checks; `fail('message')` for cross-field rules; the factories in `site/src/lib/inputs.js` keep definitions short
- [ ] `formula` and/or `note` explaining the method and source
- [ ] At least 2 known-answer tests in `tests/unit/<category>.test.js` (or `<pack>.test.js`), including an edge case
- [ ] Use one of the subject's topics from `site/src/categories.js` as the tool's `group` (add a topic there only when a standard textbook topic is missing; topics never name a class, exam or college major)
- [ ] Run `npm run gen` and include the generated `site/src/catalog.js`, `site/src/search-data.js`, `site/index.html` and `site/sw.js` changes

## Commit style

Use [Conventional Commits](https://www.conventionalcommits.org/): `feat(finance): add step-up SIP`, `fix(search): rank exact unit matches first`, `test: …`, `docs: …`.
