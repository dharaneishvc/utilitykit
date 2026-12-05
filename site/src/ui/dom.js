// Minimal DOM helpers (no framework). Never use innerHTML with user data.

const PROPS = new Set(['checked', 'disabled', 'selected', 'textContent', 'readOnly', 'multiple']);

/** Create a DOM node; use the `svg:` prefix for SVG elements. */
export function h(tag, props, ...kids) {
  const el = tag.startsWith('svg:')
    ? document.createElementNS('http://www.w3.org/2000/svg', tag.slice(4))
    : document.createElement(tag);
  let value;
  for (const k in props || {}) {
    const v = props[k];
    if (v == null || v === false) continue;
    if (k === 'style') el.style.cssText = v; // CSSOM, so CSP needs no 'unsafe-inline'
    else if (k === 'value') value = v;
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (PROPS.has(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  append(el, kids);
  // Set value after children so <select> options exist.
  if (value != null) el.value = value;
  return el;
}

function append(el, kids) {
  for (const k of kids) {
    if (k == null || k === false) continue;
    if (Array.isArray(k)) append(el, k);
    else el.append(k instanceof Node ? k : String(k));
  }
}

/** Copy text to the clipboard (with a fallback for non-secure contexts). */
export async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch (clipboardError) {
    const active = document.activeElement;
    const ta = h('textarea', { value: text, readonly: true, style: 'position:fixed;opacity:0' });
    document.body.append(ta);
    try {
      ta.select();
      if (!document.execCommand('copy')) throw new Error('Browser refused clipboard access', { cause: clipboardError });
    } catch (error) {
      console.warn('Could not copy to the clipboard:', clipboardError, error);
      toast('Could not copy to clipboard.');
      return;
    } finally {
      ta.remove();
      if (active instanceof HTMLElement && document.activeElement !== active) active.focus({ preventScroll: true });
    }
  }
  toast('Copied to clipboard');
}

let toastTimer;
export function toast(msg) {
  let el = document.getElementById('toast');
  if (!el) document.body.append((el = h('div', { id: 'toast', role: 'status', 'aria-live': 'polite' })));
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 1600);
}

/** Trigger a file download for generated content (CSV, SVG…). */
export function download(filename, content, type = 'text/plain') {
  const url = URL.createObjectURL(content instanceof Blob ? content : new Blob([content], { type }));
  const a = h('a', { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
