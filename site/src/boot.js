// Runs before first paint so a saved theme or text size never flashes the default. It must stay in step
// with the key and choices in ui/store.js (tests/unit/boot.test.js checks this).
try {
  const saved = JSON.parse(localStorage.getItem('utilitykit:v1')).settings;
  if (saved.theme === 'light' || saved.theme === 'dark') document.documentElement.dataset.theme = saved.theme;
  if (saved.size === 'large' || saved.size === 'xlarge') document.documentElement.dataset.size = saved.size;
} catch { /* nothing saved, or storage is blocked: the defaults apply */ }

// A tool's own page (…/emi-calculator) and a subject's page (…/subject-finance) exist for search engines and link
// previews (scripts/pages.mjs). They are the full app, so open it on that tool or subject.
try {
  const m = /^(.*\/)(subject-)?([a-z0-9]+(?:-[a-z0-9]+)*)(?:\.html)?$/.exec(location.pathname);
  if (m && !location.hash && !/^(index|404)$/.test(m[3])) history.replaceState(null, '', `${m[1]}${location.search}#/${m[2] ? 'c' : 't'}/${m[3]}`);
} catch { /* an unusual address or a restricted page: the app opens on the home page */ }
