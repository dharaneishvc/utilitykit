// URL ⇄ route mapping (hash-based so GitHub Pages needs no server rewrites). Pure.

/** '#/t/emi?p=5' → { view: 'tool', id: 'emi', params } */
export function parseHash(hash) {
  const s = String(hash || '').replace(/^#\/?/, '');
  const q = s.indexOf('?');
  const path = q < 0 ? s : s.slice(0, q);
  const params = new URLSearchParams(q < 0 ? '' : s.slice(q + 1));
  let parts;
  try {
    parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  } catch {
    return { view: 'missing', params };
  }
  if (!parts.length) return { view: 'home', params };
  if (parts.length === 2 && parts[0] === 'c') return { view: 'cat', id: parts[1], params };
  if (parts.length === 2 && parts[0] === 't') return { view: 'tool', id: parts[1], params };
  if (parts.length === 1 && parts[0] === 'all') return { view: 'all', params };
  if (parts.length === 1 && parts[0] === 'about') return { view: 'about', params };
  if (parts.length === 1 && parts[0] === 'saved') return { view: 'saved', params };
  return { view: 'missing', params };
}

const qs = (params) => {
  const s = new URLSearchParams(params).toString();
  return s ? `?${s}` : '';
};

export const homeHref = (q) => (q ? `#/${qs({ q })}` : '#/');
export const catHref = (id) => `#/c/${encodeURIComponent(id)}`;
export const toolHref = (id, params) => `#/t/${encodeURIComponent(id)}${params ? qs(params) : ''}`;
export const aboutHref = () => '#/about';
export const savedHref = () => '#/saved';

/** A new-issue link on GitHub, prefilled with the tool. `page` is the address without inputs or hash. */
export function issueHref(repo, tool, page) {
  const body = `Tool: ${tool.name} (${tool.id})\nPage: ${page}${toolHref(tool.id)}\n\nWhat went wrong, and what did you expect?\n`;
  return `${repo}/issues/new?title=${encodeURIComponent(`Problem with ${tool.name}`)}&body=${encodeURIComponent(body)}`;
}
