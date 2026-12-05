# Tool specification

Every tool is a plain object in `site/src/tools/<category>.js`. Each module's default export is an array of tool objects.
A large category can also have **packs**: extra modules named `site/src/tools/<category>-<topic>.js` that export arrays in the same way and are listed in the `packs` map in `site/src/registry.js`. They load together with the category, and ids must be unique across the category and its packs.
The registry assigns `cat` from the category and validates every tool when it loads.
Tool modules **must not touch the DOM at import time**, because the same file is imported by Node tests.
`site/src/lib/inputs.js` exports small factories (`N`, `I`, `T`, `TA`, `C`, `S`) that build input objects, which keeps definitions short.
After adding, removing, or changing tools, run `npm run gen` to refresh the generated search catalogue and service-worker precache/version; commit those generated changes. The freshness test fails if they are stale.

```js
import { fail, round } from '../core/kit.js';

export default [
  { id: 'emi', name: 'EMI calculator', type: 'calc', group: 'Loans',
    desc: 'Monthly instalment, total interest and total payment for any loan.',
    keywords: ['loan', 'emi', 'home loan', 'car loan', 'instalment'],
    inputs: [
      { id: 'p', label: 'Loan amount', type: 'number', value: 1000000, gt: 0 },
      { id: 'r', label: 'Interest rate', type: 'number', unit: '% p.a.', value: 9, min: 0, max: 100 },
      { id: 'n', label: 'Tenure', type: 'int', unit: 'months', value: 240, min: 1, max: 1200 },
    ],
    compute({ p, r, n }) {
      const i = r / 1200;
      const emi = i ? (p * i * (1 + i) ** n) / ((1 + i) ** n - 1) : p / n;
      return [
        { label: 'Monthly EMI', value: emi, fmt: 'money' },
        { label: 'Total interest', value: emi * n - p, fmt: 'money' },
      ];
    },
    formula: 'EMI = P·i·(1+i)ⁿ / ((1+i)ⁿ − 1), i = annual rate / 12 / 100',
  },
];
```

## Common fields (all types)

| Field | Req | Notes |
|---|---|---|
| `id` | ✔ | Unique across the whole site, in kebab-case. It's used in the URL `#/t/<id>`, so **never rename one after release**. |
| `name` | ✔ | Short title in sentence case: "EMI calculator", "Length converter". |
| `type` | ✔ | One of `calc`, `units`, `table` or `custom`. |
| `group` | ✔ | The tool's topic inside its subject, for example "Loans and debt". It must be one of the topics listed for that subject in `site/src/categories.js` (a unit test enforces this); topics name content, never a class, exam or college major. |
| `desc` | ✔ | One sentence, 140 characters or fewer (a unit test enforces this). It's used for search and for the page description. |
| `keywords` | | Synonyms, abbreviations and Indian/Hindi terms people search for. |
| `formula` | | Text shown under "How it works". Can be multi-line. |
| `note` | | Caveat shown with the result, such as an assumption or "approximation". |

## `type: 'calc'`: form → `compute(values)` → results

Set `shareInputs: false` for credentials or sensitive identifiers. The app will not restore those inputs from a URL or include them in share links, and it hides **Copy as message**, **Share result** and **Save** for the tool, so the inputs never reach the clipboard, the share sheet or storage.

**Inputs** (`inputs: [...]`):

| `type` | Value passed to `compute` | Options |
|---|---|---|
| `number` | `number`. The user can type `1,00,000`, `2.5e3`, `12*3+4`, `5L`, `2cr` or `10k`. | `min`, `max`, `gt`, `lt`, `unit` (suffix), `optional` (blank → `null`) |
| `int` | an integer `number` | same as `number` |
| `select` | `string` (the option value) | `options: ['a','b']` or `[['val','Label'], …]` |
| `checkbox` | `boolean` | |
| `date` | `'YYYY-MM-DD'` | `value: 'today'` means today's date; `optional` |
| `time` | `'HH:MM'` | `optional` |
| `text` / `textarea` | `string` | `required`, `maxLength` (default 2000 for `text`, 100000 for `textarea`; set a smaller limit when the tool only needs a short value), `placeholder` |
| `color` | `'#rrggbb'` | |

Every input takes `id`, `label`, `value` (the default) and an optional `help` hint.
**The engine enforces required/min/max/gt/lt/int before `compute` runs**, so `compute` only needs to check rules across fields.

**Output.** Return an array of rows, or `{ rows, table, note }`:

- Row: `{ label, value, unit?, fmt?, hint? }`. The first row is shown as the main result.
  - `value` must be a `number` or a `string`.
  - `fmt`: `'num'` (default, smart precision), `'int'`, `'money'` (2 decimals), `'pct'` (5 → "5%"), `'sci'`, `'raw'`, or a number of fixed decimals.
- `table: { head: [...], rows: [[...]], caption? }`. A result has at most one table, so a tool that needs two views offers a select. Cells are numbers or strings. Keep tables under about 1000 rows. Long text columns wrap inside the table.
- `note`: an extra string shown under the results.

**Errors.** Use `fail('Message for the user')` from `core/kit.js` for invalid combinations, such as "End date must be after start date".
Never return `NaN`, `Infinity`, `undefined` or `null` values. The engine turns non-finite numbers into a generic error, but explicit messages are better.

**Optional:** `live: false` plus `action: 'Generate'` shows a button instead of recalculating on every keystroke. Use it for random generators.

## `type: 'units'`: unit converter

```js
{ id: 'length', name: 'Length converter', type: 'units', group: 'Common', desc: '…',
  from: 'm', to: 'ft', value: 1,
  units: [
    ['m', 'Metre', 1, ['meter', 'metres', 'meters']],   // [id, label, factor-to-base, aliases]
    ['ft', 'Foot', 0.3048, ['feet', "'"]],
    { id: 'c', label: 'Celsius', to: (x) => x + 273.15, from: (k) => k - 273.15, aliases: ['°c', 'celsius'] },
  ] }
```

`factor` is how many base units make 1 of this unit. Use `{to, from}` objects for affine or inverse scales such as temperature or fuel economy.
Aliases make search answers work ("5 feet to cm"), so include plurals, symbols and common spellings.

## `type: 'table'`: static reference with a filter box

`{ head: ['Symbol', 'Name'], rows: [['H', 'Hydrogen'], …] }`. `rows` can be a function that builds rows lazily.

## `type: 'custom'`: interactive tools (timers, plotter, games)

`render(root, api)` builds the UI inside `root` and can return a cleanup function.
`api` provides `{ h, fmt, results(el, out), copy(text), download(name, content, type), params }`, where `h(tag, props, ...children)` creates elements.
Keep any non-trivial logic in a pure `site/src/lib/<cat>-*.js` module with unit tests, and keep `render` thin.
Never use `innerHTML` with user input.
Set `keepAwake: true` on a timer-style tool to give it a "Keep screen on" toggle (Screen Wake Lock, where the browser supports it); the app takes and releases the lock for you.

## Rules

- **Static only**: no network calls, no storage in tools, and no data that changes over time (rates, tax slabs, prices, state tariffs). Ask the user for any rate.
- Pure and deterministic, apart from random tools and `'today'` defaults.
- Defaults must produce a valid, realistic example.
- Put `max` on any input that drives a loop (months, rows, iterations) so every compute call finishes in under 50 ms.
- Units: use SI or legally defined factors only, and cite exact definitions in comments where useful.
