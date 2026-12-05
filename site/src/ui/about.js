// About, privacy and help page. Loaded on demand so the home page stays small.

import { h } from './dom.js';

const LINKS = [
  ['LinkedIn', 'https://www.linkedin.com/in/dharaneishvc'],
  ['GitHub', 'https://github.com/dharaneishvc'],
  ['Portfolio', 'https://dharaneishvc.github.io/portfolio/'],
];

const SHORTCUTS = [
  ['Jump to search', ['/', 'Ctrl+K']],
  ['Move through search results', ['↓', '↑']],
  ['Clear the search box, or close the category menu', ['Esc']],
  ['Open this page', ['?']],
];

const MAX_BACKUP = 1_000_000; // bytes

const external = (href, text) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);
const section = (title, ...body) => h('section', { class: 'prose' }, h('h2', null, title), body);

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Backup and restore of favourites, saved results and settings. `data` has counts(), backup() and restore(object). */
function yourData(data) {
  const { fav, saved } = data.counts();
  const status = h('p', { class: 'small muted', role: 'status' });
  const file = h('input', { type: 'file', accept: '.json,application/json', hidden: true, onchange: async (e) => {
    const [chosen] = e.target.files;
    e.target.value = '';
    if (!chosen) return;
    if (chosen.size > MAX_BACKUP) { status.textContent = 'That file is too large to be a UtilityKit backup.'; return; }
    let backup;
    try { backup = JSON.parse(await chosen.text()); } catch { status.textContent = 'That file is not a valid backup.'; return; }
    const counts = data.restore(backup);
    status.textContent = counts ? `Restored ${plural(counts.fav, 'favourite tool')} and ${plural(counts.saved, 'saved result')}.` : 'That file is not a UtilityKit backup.';
  } });
  return section('Your data on this device',
    h('p', null, `${plural(fav, 'favourite tool')} and ${plural(saved, 'saved result')} live in this browser only. Download a backup to keep them or to move them to another phone or computer.`),
    h('div', { class: 'toolbar' },
      h('button', { type: 'button', class: 'btn', onclick: () => data.backup() }, 'Download backup'),
      h('button', { type: 'button', class: 'btn', onclick: () => file.click() }, 'Restore from backup'),
      file),
    status);
}

/** `count` tools in `subjects` subjects; `repo` is the GitHub project address. */
export function viewAbout({ count, subjects, repo, data }) {
  return [
    h('h1', { tabindex: '-1' }, 'About UtilityKit'),
    h('p', { class: 'lead' }, `Free, private converters and calculators for school, college, work and everyday life: ${count} tools in ${subjects} subjects. Everything runs in your browser.`),
    section('Privacy',
      h('ul', null,
        h('li', null, 'No accounts, cookies, analytics or ads, and no third-party requests.'),
        h('li', null, 'Calculations run on your device. After the first visit the app needs no network.'),
        h('li', null, 'Favourites, saved results, recent tools and display settings stay in this browser. Clear them any time in Settings (⚙).'),
        h('li', null, 'Share links keep your inputs after the # in the address, which browsers never send to a server. Tools for passwords and ID numbers keep inputs out of links and cannot be saved.'))),
    data && yourData(data),
    section('Accuracy',
      h('p', null, 'Results are for information and learning, not professional advice. Rates, slabs and rules change and differ by state, so enter current figures yourself and check anything important (money, health, law, safety, exams) with an official source or a qualified professional. UtilityKit is provided as is, without warranty.')),
    section('Keyboard shortcuts',
      h('dl', { class: 'kv' }, SHORTCUTS.map(([what, keys]) => h('div', null,
        h('dt', null, what),
        h('dd', null, keys.map((key) => h('kbd', null, key))))))),
    section('Offline and install',
      h('p', null, 'Open UtilityKit once while online and wait for “Saved for offline use” in Settings (⚙). After that every tool works without a connection. To get an app icon:'),
      h('ul', null,
        h('li', null, h('strong', null, 'Android (Chrome): '), 'menu ⋮ → Install app (or Add to Home screen).'),
        h('li', null, h('strong', null, 'iPhone and iPad (Safari): '), 'Share ⬆ → Add to Home Screen.'),
        h('li', null, h('strong', null, 'Windows, Mac and Linux (Chrome, Edge): '), 'the install icon in the address bar, or menu → Install UtilityKit.')),
      h('p', null, 'New versions are offered as an update and apply only when you choose Reload.')),
    section('Accessibility',
      h('p', null, 'UtilityKit works with a keyboard and screen readers, follows your light or dark theme, reduced-motion and high-contrast settings, and lets you enlarge the text in Settings. If something blocks you, please tell us.')),
    section('Feedback and source code',
      h('p', null, 'Found a wrong result or a missing tool? ', external(`${repo}/issues/new`, 'Open an issue on GitHub'), '. The source code is open under the MIT licence: ', external(repo, 'view it on GitHub'), '.')),
    section('Credits',
      h('p', null, 'Developed by ', h('strong', null, 'Dharaneish V C'), ' · ', LINKS.flatMap(([text, href], i) => [i > 0 && ' · ', external(href, text)]))),
  ];
}
