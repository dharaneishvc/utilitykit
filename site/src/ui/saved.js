// Saved results page. Loaded on demand so the home page stays small.

import { h } from './dom.js';
import { toolHref } from '../core/route.js';

const when = (t) => (t ? new Date(t).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '');

/** `entries` come from store.saved and `byId` finds tool metadata; the callbacks change the store and redraw the page. */
export function viewSaved({ entries, byId, onRemove, onClear }) {
  const items = entries.map((e) => [e, byId.get(e.id)]).filter(([, t]) => t);
  return [
    h('h1', { tabindex: '-1' }, 'Saved results'),
    h('p', { class: 'lead' }, 'Results you saved on this device. Nothing is uploaded. Open one to see its inputs again.'),
    items.length
      ? [
        h('ol', { class: 'results-list' }, items.map(([e, t]) => h('li', { class: 'saved-item' },
          h('a', { class: 'res', href: toolHref(t.id, e.q) },
            h('strong', null, t.name),
            e.s && h('span', { class: 'desc' }, e.s),
            h('span', { class: 'chip' }, when(e.t))),
          h('button', { type: 'button', class: 'btn small', 'aria-label': `Remove saved result for ${t.name}`, onclick: () => onRemove(e) }, 'Remove')))),
        h('p', null, h('button', { type: 'button', class: 'btn', onclick: onClear }, 'Remove all saved results')),
      ]
      : h('p', { class: 'muted' }, 'Nothing saved yet. Use “💾 Save” on a calculator to keep a result here.'),
  ];
}
