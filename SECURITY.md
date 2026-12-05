# Security

UtilityKit is a static site: no backend, accounts, cookies, analytics or third-party requests.

## Safeguards

- **CSP**: `default-src 'self'`, no inline scripts or styles, `object-src 'none'`, `form-action 'none'`. E2E tests fail on any CSP violation. The only classic script is the same-origin `boot.js`: it reads the validated settings key, sets two attributes on `<html>`, and on a static tool or subject page rewrites the address to the matching hash route (the path segment must match `[a-z0-9-]+`, so nothing else can reach `history.replaceState`).
- **No HTML injection**: the DOM is built with `h()`/`textContent`. Lint bans `innerHTML`, `outerHTML`, `eval` and `new Function`.
- **Safe maths**: the expression parser is hand-written and never calls `eval`. The same parser answers arithmetic typed into the search box and drives the keypad calculator.
- **Exports**: CSV/TSV cells that could run as spreadsheet formulas get a `'` prefix. Only plain numbers are left as they are.
- **On-device data**: favourites, recent tools, saved results and settings use two `localStorage` keys. Both are re-validated on every load (tool-id pattern, allowed values, size caps) and removed by **Clear saved data**. A backup file is created only when you press **Download backup**. **Restore from backup** accepts only a UtilityKit backup of at most 1 MB, runs it through the same validation, and never evaluates its content.
- **Links**: external links use `rel="noopener noreferrer"`. The "report a problem" link contains only the tool name, id and the page address without your inputs.
- **Private inputs**: passwords and sensitive identifiers are not read from or written to URLs, and those tools offer neither **Copy as message**, **Share result** nor **Save**, so their inputs and results never reach the clipboard, the share sheet or storage. Other calculation inputs are shareable; check a link or a copied message before forwarding it. An update does not erase links or history created by older versions.
- **Static pages**: `npm run build` escapes every tool and subject text before it enters a page or its structured data (`<` is escaped inside JSON-LD), and refuses a tool id that would overwrite a site file.
- **Hostile input**: single-line text is limited to 2,000 characters (textareas 100,000), the expression parser accepts at most 500 symbols, search text is capped at 200 characters, and stack or regex-size errors become friendly messages. Unit tests feed 100,000-character strings to the slowest paths, and a crafted link cannot stall the page. The fuzz over every tool also feeds the names every object inherits (`__proto__`, `constructor`) and pasted number formats.
- **Regular expressions**: *Find and replace* refuses a pattern that repeats a group that already repeats, such as `(a+)+$`, the classic shape of catastrophic backtracking, so a shared link cannot freeze the tab with it.
- **Numbers**: a comma is accepted only as a thousands separator, so a decimal comma (`1,5`) is rejected with a hint instead of being silently read as 15.
- **CI**: least-privilege `GITHUB_TOKEN` (read-only by default, and the deploy job adds only `pages` and `id-token`) and `persist-credentials: false`. Every action is pinned to a commit hash, with its version in a comment. Pages deployment runs only after lint and tests pass.
- **404 page**: `404.html` has its own CSP (`default-src 'none'`, same-origin stylesheet and icon only) and no inline style or script; it forwards to the app.

## Known limits

- **Regular expressions in *Find and replace*** run in the page. The guard above stops the common catastrophic shapes, but overlapping alternations such as `(a|a)+` are not detected, so a pathological pattern can still make the tab slow for the person who runs it; open links from people you trust.
- **GitHub Pages cannot send response headers.** The CSP is delivered in a `<meta>` tag, which cannot carry `frame-ancestors`, so other sites can embed the app in a frame. The app has no accounts or server-side actions, which limits what clickjacking could do.

## Reporting

Please report vulnerabilities privately via [GitHub security advisories](https://github.com/dharaneishvc/utilitykit/security/advisories/new) rather than a public issue.
