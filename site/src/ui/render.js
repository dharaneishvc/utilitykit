// Renderers for each tool type: calc form, unit converter, reference table, custom.

import { h, copy, download, toast } from './dom.js';
import { fmt, alignDecimals } from '../core/format.js';
import { run, defaults, normalize, options } from '../core/engine.js';
import { parseNumber, isExpression, numberTip, flipSign } from '../core/expr.js';
import { units as unitList, convert, unitById } from '../core/units.js';
import { toDelimited } from '../core/csv.js';
import { show, summaryLine, describeInputs, buildMessage } from '../core/share.js';

// Show the evaluated value for expressions, and digit grouping for big plain numbers (25,00,000).
const hintFor = (raw, n) => (Number.isFinite(n) && (isExpression(raw) || (Math.abs(n) >= 1e4 && fmt(n) !== String(raw).trim())) ? `= ${fmt(n)}` : '');

const isNum = (v) => typeof v === 'number';
const LARGE_INPUT = 20000; // characters

const copyBtn = (text, label = 'Copy') =>
  h('button', { type: 'button', class: 'icon-btn', title: label, 'aria-label': label, onclick: () => copy(text()) }, '⧉');

/**
 * Render standard output ({ rows, table, note } or rows array) into `el`.
 * `ctx` ({ title, inputs() }) adds the "Copy as message" and "Share result" actions.
 */
export function results(el, out, ctx) {
  const { rows, table, note } = normalize(out);
  const nodes = [];
  const [first, ...rest] = rows;
  if (first) {
    const text = () => `${show(first.value, first.fmt)}${first.unit ? ` ${first.unit}` : ''}`;
    nodes.push(h('div', { class: 'primary' },
      h('div', { class: 'label' }, first.label),
      h('div', { class: 'value' }, h('output', null, show(first.value, first.fmt)), first.unit && h('span', { class: 'unit' }, ` ${first.unit}`), copyBtn(text)),
      first.hint && h('div', { class: 'hint' }, first.hint)));
  }
  if (rest.length) {
    nodes.push(h('dl', { class: 'kv' }, rest.map((r) => {
      const text = () => `${show(r.value, r.fmt)}${r.unit ? ` ${r.unit}` : ''}`;
      return h('div', null,
        h('dt', null, r.label, r.hint && h('small', null, r.hint)),
        h('dd', null, h('span', null, show(r.value, r.fmt), r.unit && h('span', { class: 'unit' }, ` ${r.unit}`)), copyBtn(text)));
    })));
  }
  const message = ctx && (() => buildMessage({ title: ctx.title, inputs: ctx.inputs(), rows, url: location.href }));
  const canShare = message && typeof navigator.share === 'function';
  if (rest.length || message) {
    nodes.push(h('div', { class: 'toolbar copy-all' },
      rest.length > 0 && h('button', { type: 'button', class: 'btn small', onclick: () => copy(rows.map(summaryLine).join('\n')) }, 'Copy all results'),
      message && h('button', { type: 'button', class: 'btn small', onclick: () => copy(message()) }, 'Copy as message'),
      canShare && h('button', { type: 'button', class: 'btn small', onclick: async () => {
        try {
          await navigator.share({ text: message() });
        } catch (error) {
          if (error.name !== 'AbortError') toast('Sharing failed. Use Copy as message instead.');
        }
      } }, 'Share result')));
  }
  if (table?.rows?.length) nodes.push(renderTable(table.head, table.rows, { caption: table.caption, fmts: table.fmt, name: 'results' }));
  if (note) nodes.push(h('p', { class: 'note' }, note));
  el.replaceChildren(...nodes);
}

/** Table with copy-as-TSV and CSV download actions. */
export function renderTable(head, rows, { caption, fmts = [], name = 'table' } = {}) {
  const out = rows.map((r) => r.map((c, i) => show(c, fmts[i])));
  // Sentence-length text columns wrap instead of forcing a sideways scroll.
  const long = head.map((_, i) => rows.some((r) => typeof r[i] === 'string' && r[i].length > 28));
  head.forEach((_, i) => {
    if ((fmts[i] ?? 'num') !== 'num' || !rows.every((r) => isNum(r[i]))) return;
    alignDecimals(out.map((r) => r[i])).forEach((s, j) => { out[j][i] = s; });
  });
  return h('div', { class: 'table-block' },
    h('div', { class: 'toolbar' },
      caption && h('strong', { class: 'caption' }, caption),
      h('span', { class: 'muted small' }, `${rows.length} row${rows.length === 1 ? '' : 's'}`),
      h('button', { type: 'button', class: 'btn small', onclick: () => copy(toDelimited(head, out, '\t')) }, 'Copy'),
      h('button', { type: 'button', class: 'btn small', onclick: () => download(`${name}.csv`, toDelimited(head, out), 'text/csv') }, 'CSV')),
    h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': caption || 'Results table' },
      h('table', null,
        h('thead', null, h('tr', null, head.map((c) => h('th', { scope: 'col' }, c)))),
        h('tbody', null, out.map((r, j) => h('tr', null, r.map((s, i) => h('td', { class: isNum(rows[j][i]) ? 'n' : long[i] ? 'w' : null }, s))))))));
}

function inputEl(input, raw, onInput) {
  const id = `in-${input.id}`;
  const descriptions = [input.unit && `${id}-unit`, input.help && `${id}-help`].filter(Boolean);
  const common = {
    id, name: input.id, oninput: onInput, onchange: onInput,
    'aria-labelledby': `${id}-label`, 'aria-describedby': descriptions.join(' ') || null,
  };
  switch (input.type) {
    case 'select':
      return h('select', { ...common, value: raw }, options(input).map((o) => h('option', { value: o.value }, o.label)));
    case 'checkbox':
      return h('input', { ...common, type: 'checkbox', checked: raw === '1' || raw === 'true' });
    case 'textarea':
      return h('textarea', { ...common, rows: input.rows || 5, placeholder: input.placeholder, spellcheck: 'false', value: raw });
    case 'date': case 'time': case 'color':
      return h('input', { ...common, type: input.type, value: raw });
    case 'number': case 'int':
      return h('input', { ...common, type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: input.placeholder, value: raw });
    default:
      return h('input', { ...common, type: 'text', placeholder: input.placeholder, autocomplete: 'off', spellcheck: 'false', value: raw });
  }
}

/** Build URL params containing only values that differ from defaults. */
function diffParams(base, raw) {
  const p = {};
  for (const k in raw) if (raw[k] !== base[k]) p[k] = raw[k];
  return p;
}

/** True unless the input cannot be negative (min or gt of at least 0). */
const acceptsNegative = (input) => !((input.min != null && input.min >= 0) || (input.gt != null && input.gt >= 0));

/** A ± button for touch keypads, which often have no minus key. CSS shows it only on coarse pointers. */
function signButton(field) {
  return h('button', { type: 'button', class: 'btn sign', title: 'Change sign', 'aria-label': 'Change sign', onclick: () => {
    field.value = flipSign(field.value);
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.focus();
  } }, '±');
}

export function renderCalc(tool, params, root, onParams) {
  const base = defaults(tool);
  const raw = { ...base };
  for (const i of tool.inputs || []) if (params.has(i.id)) raw[i.id] = params.get(i.id);

  const out = h('div', { class: 'out', 'aria-live': 'polite' });
  const hints = {};
  let pending = 0;
  const fields = (tool.inputs || []).map((input) => {
    const onInput = (e) => {
      const t = e.target;
      raw[input.id] = input.type === 'checkbox' ? (t.checked ? '1' : '') : t.value;
      if (tool.live === false) onParams(diffParams(base, raw));
      else if (raw[input.id].length > LARGE_INPUT) {
        // A huge paste is recalculated after a short pause so typing stays responsive.
        clearTimeout(pending);
        pending = setTimeout(() => { if (out.isConnected) update(); }, 300);
      } else update();
    };
    const el = inputEl(input, raw[input.id], onInput);
    if (input.type === 'select' && el.selectedIndex === -1) el.value = raw[input.id] = base[input.id];
    const numeric = input.type === 'number' || input.type === 'int';
    if (numeric) hints[input.id] = h('span', { class: 'expr', 'aria-hidden': 'true' });
    const check = input.type === 'checkbox';
    const label = h(check ? 'span' : 'label', { id: `${el.id}-label`, class: 'lbl', for: check ? null : el.id }, input.label || input.id);
    const help = input.help && h('small', { id: `in-${input.id}-help`, class: 'muted' }, input.help);
    if (check) return h('label', { class: 'field check' }, el, label, help);
    return h('div', { class: `field${input.type === 'textarea' ? ' wide' : ''}` },
      label,
      h('span', { class: 'ctl' }, el, numeric && acceptsNegative(input) && signButton(el), input.unit && h('span', { id: `${el.id}-unit`, class: 'suffix' }, input.unit), hints[input.id]),
      help);
  });

  function update() {
    clearTimeout(pending);
    for (const i of tool.inputs || []) {
      const hint = hints[i.id];
      if (hint) {
        const v = raw[i.id];
        const n = parseNumber(v);
        hint.textContent = hintFor(v, n);
      }
    }
    let r;
    try {
      r = run(tool, raw);
    } catch (e) {
      console.error(e);
      r = { ok: false, error: 'Something went wrong with these inputs. Please check them.' };
    }
    for (const f of root.querySelectorAll('[aria-invalid]')) f.removeAttribute('aria-invalid');
    if (r.ok) results(out, r.out, tool.shareInputs === false ? undefined : { title: tool.name, inputs: () => describeInputs(tool, raw) });
    else {
      const bad = (tool.inputs || []).find((i) => r.error.startsWith(i.label || i.id));
      if (bad) root.querySelector(`#in-${CSS.escape(bad.id)}`)?.setAttribute('aria-invalid', 'true');
      out.replaceChildren(h('p', { class: 'error', role: 'alert' }, r.error));
    }
    onParams(diffParams(base, raw));
  }

  const form = h('form', { class: 'form', novalidate: true, onsubmit: (e) => { e.preventDefault(); update(); } },
    fields,
    h('div', { class: 'toolbar' },
      tool.live === false && h('button', { type: 'submit', class: 'btn primary' }, tool.action || 'Calculate'),
      h('button', { type: 'button', class: 'btn', onclick: () => { root.replaceChildren(); renderCalc(tool, new URLSearchParams(), root, onParams); } }, 'Reset')));
  root.append(h('div', { class: 'tool-grid' }, h('section', { class: 'panel', 'aria-label': 'Inputs' }, form), h('section', { class: 'panel results', 'aria-label': 'Results' }, out)));
  update();
}

export function renderUnits(tool, params, root, onParams) {
  const list = unitList(tool);
  const pick = (id, fallback) => (unitById(tool, id) ? id : fallback);
  const st = {
    v: params.get('v') ?? String(tool.value ?? 1),
    from: pick(params.get('from'), pick(tool.from, list[0].id)),
    to: pick(params.get('to'), pick(tool.to, list[1].id)),
  };
  const opts = () => list.map((u) => h('option', { value: u.id }, `${u.label} (${u.id})`));
  const val = h('input', { id: 'in-v', type: 'text', inputmode: 'decimal', autocomplete: 'off', value: st.v, oninput: (e) => { st.v = e.target.value; update(); } });
  const from = h('select', { id: 'in-from', 'aria-label': 'From unit', value: st.from, onchange: (e) => { st.from = e.target.value; update(); } }, opts());
  const to = h('select', { id: 'in-to', 'aria-label': 'To unit', value: st.to, onchange: (e) => { st.to = e.target.value; update(); } }, opts());
  const swap = h('button', { type: 'button', class: 'btn swap', title: 'Swap units', 'aria-label': 'Swap units', onclick: () => { [st.from, st.to] = [st.to, st.from]; from.value = st.from; to.value = st.to; update(); } }, '⇄');
  const hint = h('span', { class: 'expr', 'aria-hidden': 'true' });
  const out = h('div', { class: 'out', 'aria-live': 'polite' });
  const all = h('div');

  function update() {
    const x = parseNumber(st.v);
    hint.textContent = hintFor(st.v, x);
    onParams({ v: st.v, from: st.from, to: st.to });
    if (!Number.isFinite(x)) {
      val.setAttribute('aria-invalid', 'true');
      out.replaceChildren(h('p', { class: 'error', role: 'alert' }, `Enter a valid number (expressions like 12*3 or 5k work too). ${numberTip(st.v)}`.trim()));
      all.replaceChildren();
      return;
    }
    val.removeAttribute('aria-invalid');
    const a = unitById(tool, st.from);
    const b = unitById(tool, st.to);
    const y = convert(tool, x, a.id, b.id);
    const one = convert(tool, 1, a.id, b.id);
    if (Number.isFinite(y)) {
      results(out, [
        { label: `${fmt(x)} ${a.label} =`, value: y, unit: b.id },
        { label: 'Conversion factor', value: !a.to && !b.to ? `1 ${a.id} = ${fmt(one)} ${b.id}` : `${a.label} → ${b.label} (non-proportional scale)` },
      ], { title: tool.name, inputs: () => '' });
    } else {
      out.replaceChildren(h('p', { class: 'error', role: 'alert' }, 'No finite result for this value and unit pair. Try a different value or unit.'));
    }
    const rows = list.map((u) => [u.label, u.id, convert(tool, x, a.id, u.id)]).filter((r) => Number.isFinite(r[2]));
    all.replaceChildren(renderTable(['Unit', 'Symbol', `Value of ${fmt(x)} ${a.id}`], rows, { caption: 'All units', name: tool.id }));
  }

  root.append(h('div', { class: 'tool-grid' },
    h('section', { class: 'panel', 'aria-label': 'Inputs' },
      h('div', { class: 'form' },
        h('div', { class: 'field' }, h('label', { class: 'lbl', for: 'in-v' }, 'Value'), h('span', { class: 'ctl' }, val, signButton(val), hint)),
        h('div', { class: 'units-row' },
          h('label', { class: 'field', for: 'in-from' }, h('span', { class: 'lbl' }, 'From'), from),
          swap,
          h('label', { class: 'field', for: 'in-to' }, h('span', { class: 'lbl' }, 'To'), to)))),
    h('section', { class: 'panel results', 'aria-label': 'Results' }, out)), all);
  update();
}

export function renderRefTable(tool, params, root, onParams) {
  const rows = typeof tool.rows === 'function' ? tool.rows() : tool.rows;
  const holder = h('div');
  const filter = h('input', { id: 'in-filter', type: 'search', placeholder: `Filter ${rows.length} rows…`, value: params.get('f') || '', oninput: () => update() });
  function update() {
    const q = filter.value.trim().toLowerCase();
    onParams(q ? { f: filter.value } : {});
    const shown = q ? rows.filter((r) => r.some((c) => String(c).toLowerCase().includes(q))) : rows;
    holder.replaceChildren(shown.length ? renderTable(tool.head, shown, { name: tool.id, fmts: tool.fmt }) : h('p', { class: 'muted' }, 'No matching rows.'));
  }
  root.append(h('label', { class: 'field', for: 'in-filter' }, h('span', { class: 'lbl' }, 'Filter'), filter), holder);
  update();
}

export function renderCustom(tool, params, root) {
  const box = h('div', { class: 'custom' });
  root.append(box);
  try {
    const cleanup = tool.render(box, { h, fmt, results, copy, download, params });
    return typeof cleanup === 'function' ? cleanup : null;
  } catch (e) {
    console.error(e);
    box.replaceChildren(h('p', { class: 'error', role: 'alert' }, 'This tool failed to load.'));
    return null;
  }
}
