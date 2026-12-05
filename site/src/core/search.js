// Client-side search: weighted fields, prefix/substring/typo matching and
// direct unit-conversion answers ("5 kg to lb"). Pure: no DOM access.

import { parseNumber, asciiDigits } from './expr.js';
import { units, unitNames, normUnitName, convert } from './units.js';

// Words that mean nothing on their own in a query ("how to", "up to", "on", "per"): never required and never scored, so "cm to feet"
// cannot favour tools that merely start with "to" (Torque) or contain "and".
const FILLER = new Set(['to', 'in', 'into', 'the', 'a', 'an', 'of', 'for', 'and', 'or', 'from', 'on', 'at', 'by', 'with', 'about', 'up', 'per', 'tool', 'online', 'free', 'how', 'what', 'which', 'is', 'are', 'can', 'do', 'does', 'my', 'me', 'i', 'vs', 'please', 'using', 'get', 'find', 'calculate', 'compute', 'tell', 'show', 'give', 'need', 'want']);
// Words that name the kind of tool: never required, and they score only a tie-breaking tenth, as whole words ("calc" does not pull in
// every "calculator", and a name that merely says "calculator" does not beat one that has the topic word).
const KIND = new Set(['calculator', 'calc', 'converter', 'convert', 'conversion']);
const NUMBER = /^\d+$/;
const QUANTITY = /^\d/;
const HAS_DIGIT = /\d/;
// A match worth listing on its own: a whole word in a name, keyword or unit name, or the start or inside of a name word. Typos and words in passing are less.
const SOLID = 5;
// Added to a tool that lists the query as one of its keywords. It only breaks ties between equal matches, so a generic word that a tool
// merely lists ("soil") never beats a tool that is named for it. (A bonus for converters that have the query as a unit name was tried
// and dropped: it let obscure unit symbols such as "fd" or "rd" beat the tools they are really about, for no net gain.)
const KEYWORD_BONUS = 3;

/** Lower-case, strip accents, keep letters/digits. */
export function norm(s) {
  let t = String(s ?? '').toLowerCase();
  if (/[\u0080-\uffff]/.test(t)) t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return t.replace(/[^a-z0-9µ°²³₹$€£\s]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** The words of a normalised phrase without filler and kind words, so "area of circle" and "circle area calculator" compare as keys. */
const phraseKey = (s) => s.split(' ').filter((w) => !FILLER.has(w) && !KIND.has(w)).join(' ');

/** Optimal-string-alignment distance (transposition = 1 edit), capped at max+1. */
export function editDistance(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev2 = null;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], prev2[j - 2] + 1);
      if (cur[j] < rowMin) rowMin = cur[j];
    }
    if (rowMin > max) return max + 1;
    prev2 = prev;
    prev = cur;
  }
  return prev[b.length];
}

/** True when editDistance(a, b, max) <= max. For max = 1, which covers most typo checks, it compares in place without allocating. */
function within(a, b, max) {
  if (max !== 1) return editDistance(a, b, max) <= max;
  const la = a.length;
  const lb = b.length;
  if (la - lb > 1 || lb - la > 1) return false;
  let i = 0;
  while (i < la && i < lb && a.charCodeAt(i) === b.charCodeAt(i)) i++;
  if (i === la && i === lb) return true;
  if (la === lb) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  return la > lb ? a.slice(i + 1) === b.slice(i) : b.slice(i + 1) === a.slice(i);
}

/** Build the search index once after tools load. */
export function buildIndex(tools, categories = []) {
  const catName = Object.fromEntries(categories.map((c) => [c.id, c.name]));
  const unitMap = new Map();
  const idMap = new Map(); // exact-case unit ids, so 'mW' and 'MW' stay distinct
  const vocab = new Set(); // words of names, descriptions and units: a query word found here is spelled correctly (keywords hold misspellings on purpose)
  const entries = tools.map((tool, order) => {
    const keywords = (tool.keywords || []).map(norm).filter(Boolean);
    const fields = [
      [tool.name, 10, true],
      [keywords.join(' '), 6, false],
      [`${tool.group} ${catName[tool.cat] || ''}`, 3, true],
      [tool.desc, 2, true],
    ];
    if (tool.type === 'units' && tool.units) {
      const names = [];
      for (const u of units(tool)) {
        if (!idMap.has(u.id)) idMap.set(u.id, []);
        idMap.get(u.id).push({ tool, unit: u.id });
        for (const n of unitNames(u)) {
          names.push(n);
          if (!unitMap.has(n)) unitMap.set(n, []);
          unitMap.get(n).push({ tool, unit: u.id });
        }
      }
      fields.push([names.join(' '), 5, true]);
    }
    const words = new Map();
    const texts = fields.map(([s, w, spelled]) => {
      const text = norm(s);
      for (const word of text.split(' ')) {
        if (!word) continue;
        if (spelled) vocab.add(word);
        if ((words.get(word) || 0) < w) words.set(word, w);
      }
      return [text, w];
    });
    // The same words as parallel arrays: scanning them is much cheaper than iterating the Map on every keystroke.
    return { tool, order, words, list: [...words.keys()], weights: [...words.values()], texts, name: norm(tool.name), phrases: new Set(keywords.map(phraseKey)) };
  });
  return { entries, unitMap, idMap, vocab };
}

/**
 * How well one query token matches an entry: exact word, word prefix, substring, or a typo of a word. `seen` memoises typo checks per
 * word; `typos` is false for a word that is spelled correctly (some tool has it), so "urea" is
 * not taken for a typo of "area".
 */
function tokenScore(e, tok, seen, typos = true) {
  let best = e.words.get(tok) || 0;
  if (best >= 10) return best;
  const { list, weights } = e;
  if (tok.length >= 2) {
    for (let i = 0; i < list.length; i++) if (list[i].startsWith(tok)) best = Math.max(best, weights[i] * 0.75);
  }
  if (!best && tok.length >= 3) for (const [text, w] of e.texts) if (text.includes(tok)) best = Math.max(best, w * 0.5);
  // Numbers are never typos of each other: 1990 is not a misspelling of 1920. Codes such as "rot13" still tolerate typos.
  if (!best && typos && tok.length >= 4 && !NUMBER.test(tok)) {
    const max = tok.length >= 8 ? 2 : 1;
    for (let i = 0; i < list.length; i++) {
      const word = list[i];
      let near = seen.get(word);
      if (near === undefined) seen.set(word, near = word.length >= 3 && within(tok, word, max));
      if (near) best = Math.max(best, weights[i] * 0.35);
    }
  }
  return best;
}

function lookupUnit(index, name) {
  const exact = index.idMap?.get(name.trim()) || [];
  const n = normUnitName(name);
  const tries = [n, n.replace(/es$/, ''), n.replace(/s$/, ''), n.replace(/^sq /, 'square '), n.replace(/^cu /, 'cubic ')];
  for (const t of tries) if (index.unitMap.has(t)) return [...exact, ...index.unitMap.get(t)];
  return exact;
}

const CONV_RE = /^\s*((?:[-−+]?[\d.,_]*\d(?:e[-+]?\d+)?|[-−+]?\.\d+)(?:\s*(?:lakhs?|lacs?|crores?|cr|mn|bn)\b)?)?\s*([^\d\s][^]*?)\s+(?:to|in|into|as|->|→|=)\s+([^]+?)\s*\??$/i;
// Two quantities of one kind added together: "5 ft 10 in to cm", "1 kg 500 g to lb".
const COMPOUND_RE = /^\s*([-−+]?(?:\d[\d.,_]*|\.\d+))\s*([^\d\s]+)\s+(\d[\d.,_]*|\.\d+)\s*([^\d\s]+)\s+(?:to|in|into|as|->|→|=)\s+([^]+?)\s*\??$/i;

/** Longest query that is searched; longer text is cut so pasted or crafted input cannot stall the page. */
export const MAX_QUERY = 200;
const clean = (q) => asciiDigits(String(q ?? '').slice(0, MAX_QUERY));

const DATE_LIKE = /^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}$/;
const PERCENT_OF = /^(?:what\s+is\s+)?([-+]?[\d.,_]+(?:\s*(?:k|lakhs?|lacs?|crores?|cr|mn|bn))?)\s*(?:%|percent|per\s*cent)\s+(of|off)\s+(.+)$/i;
const NUM = '[-+]?[\\d.,_]+(?:\\s*(?:k|lakhs?|lacs?|crores?|cr|mn|bn))?';
const PCT = '(?:%|percent|percentage|per\\s*cent)';
// The first number as a percentage of the second: "what percent is 30 of 120", "30 is what percent of 120", "450 out of 500 percentage".
const SHARE = [
  new RegExp(`^what\\s+${PCT}\\s+is\\s+(${NUM})\\s+of\\s+(${NUM})$`, 'i'),
  new RegExp(`^(${NUM})\\s+is\\s+what\\s+${PCT}\\s+of\\s+(${NUM})$`, 'i'),
  new RegExp(`^(${NUM})\\s+out\\s+of\\s+(${NUM})\\s*(?:as\\s+)?(?:a\\s+)?${PCT}$`, 'i'),
];
const CHANGE_BY = new RegExp(`^(increase|decrease)\\s+(${NUM})\\s+by\\s+(${NUM})\\s*${PCT}$`, 'i');

/**
 * Plain arithmetic typed into the search box: "12*3+4", "(45 × 12) ÷ 3", "15% of 240", "30% off 2000", "what percent is 30 of 120",
 * "increase 5000 by 12%". Returns { value, expr, unit? } (expr is ready for the Basic calculator) or null.
 * Dates such as 2024-12-31 are not arithmetic.
 */
export function calcAnswer(q) {
  const s = clean(q).trim();
  const m = PERCENT_OF.exec(s);
  if (m) {
    const pct = parseNumber(m[1]);
    const base = parseNumber(m[3]);
    if (!Number.isFinite(pct) || !Number.isFinite(base)) return null;
    const part = (base * pct) / 100;
    const off = m[2].toLowerCase() === 'off';
    const value = off ? base - part : part;
    return Number.isFinite(value) ? { value, expr: off ? `${m[3]} − ${m[3]} × ${m[1]}%` : `${m[3]} × ${m[1]}%` } : null;
  }
  for (const re of SHARE) {
    const share = re.exec(s);
    if (!share) continue;
    const value = (parseNumber(share[1]) / parseNumber(share[2])) * 100;
    return Number.isFinite(value) ? { value, expr: `${share[1]} ÷ ${share[2]} × 100`, unit: '%' } : null;
  }
  const change = CHANGE_BY.exec(s);
  if (change) {
    const base = parseNumber(change[2]);
    const pct = parseNumber(change[3]);
    const up = change[1].toLowerCase() === 'increase';
    const value = base + (up ? 1 : -1) * ((base * pct) / 100);
    return Number.isFinite(value) ? { value, expr: `${change[2]} ${up ? '+' : '−'} ${change[2]} × ${change[3]}%` } : null;
  }
  if (!/\d/.test(s) || !/[-+*/×÷^%()−]/.test(s) || DATE_LIKE.test(s)) return null;
  const value = parseNumber(s);
  return Number.isFinite(value) ? { value, expr: s } : null;
}

/**
 * Detect "<number>? <unit> to <unit>" (or two quantities, "5 ft 10 in to cm") and compute the answer if the units share a converter.
 * The index may hold metadata-only entries (catalog); `getFull(entry)` returns the loaded tool
 * with conversion factors, or null when its category is not loaded yet (answer has pending: true).
 * A two-quantity answer carries `parts` ([[5, 'ft'], [10, 'in']]) and `x` as the total in the first unit.
 */
export function conversionAnswer(index, q, getFull = (t) => t) {
  const s = clean(q);
  return compoundAnswer(index, s, getFull) || singleAnswer(index, s, getFull);
}

function compoundAnswer(index, s, getFull) {
  const m = COMPOUND_RE.exec(s);
  if (!m) return null;
  const x1 = parseNumber(m[1]);
  const x2 = parseNumber(m[3]);
  if (!Number.isFinite(x1) || !Number.isFinite(x2)) return null;
  const seconds = lookupUnit(index, m[4]);
  const tos = lookupUnit(index, m[5]);
  for (const a of lookupUnit(index, m[2])) {
    const b = seconds.find((t) => t.tool === a.tool && t.unit !== a.unit);
    const to = tos.find((t) => t.tool === a.tool);
    if (!b || !to) continue;
    const full = getFull(a.tool);
    if (!full) return { tool: a.tool, x: x1, from: a.unit, to: to.unit, y: null, pending: true };
    // Adding quantities only makes sense for scaled units; temperatures and the like have an offset.
    if (convert(full, 0, a.unit, to.unit) !== 0 || convert(full, 0, b.unit, a.unit) !== 0) continue;
    const x = x1 + convert(full, x2, b.unit, a.unit);
    const y = convert(full, x, a.unit, to.unit);
    if (Number.isFinite(x) && Number.isFinite(y)) return { tool: a.tool, x, from: a.unit, to: to.unit, y, parts: [[x1, a.unit], [x2, b.unit]] };
  }
  return null;
}

function singleAnswer(index, s, getFull) {
  const m = CONV_RE.exec(s);
  if (!m) return null;
  const x = m[1] ? parseNumber(m[1]) : 1;
  if (!Number.isFinite(x)) return null;
  const froms = lookupUnit(index, m[2]);
  const tos = lookupUnit(index, m[3]);
  for (const a of froms) {
    const b = tos.find((t) => t.tool === a.tool);
    if (b) {
      const full = getFull(a.tool);
      if (!full) return { tool: a.tool, x, from: a.unit, to: b.unit, y: null, pending: true };
      const y = convert(full, x, a.unit, b.unit);
      if (Number.isFinite(y)) return { tool: a.tool, x, from: a.unit, to: b.unit, y };
    }
  }
  return null;
}

/**
 * Search tools. Returns { answer, calc, results, total, partial }: a unit conversion, plain arithmetic, the best `limit` matching tools
 * and how many matched in all.
 * - Filler words ("how to", "on", "up to") are never required and never scored. Words that name the kind of tool ("calculator",
 *   "converter") are optional and count a tenth, as whole words, so a name that merely says "calculator" does not beat one with the topic word.
 * - A number and the unit right after it ("5", "8.5%", "70kg", "5 lakh", "10 years") are values to compute with, not words to find: they
 *   never have to match, and they only break ties where a tool names them ("3 phase", "555 timer"). So "emi 5 lakh 8.5% 20 years"
 *   finds the EMI calculator. A query made only of such values is searched as typed.
 * - With values and two or more other words, tools are ranked by how many of the words they have, each weighted by how rare it is, so a
 *   rare topic word beats generic ones ("split 2400 among 5 people", "moles in 10 g of water"). `partial` means no tool has them all.
 * - Otherwise every word is required. When no tool, or only a few (up to three), have every word, the tools that have most of them
 *   follow, and `partial` is set when there are no exact matches: for two words the tools that have either, if each is a real word of
 *   some tool ("gcd and lcm"); for three or more the tools that match at least half of them and at least two ("drug dose by weight").
 *   A tool listed this way needs one solid match (a name, keyword or unit), so garbled words alone find nothing.
 * - A word that some tool spells that way is not corrected into another ("urea" is not "area"). Keywords do not count here, because they
 *   hold common misspellings on purpose.
 * - A tool that lists the query as one of its keywords (ignoring filler, kind and value words) wins ties: "mean of 4 8 15" favours the
 *   tool with the keyword "mean".
 */
export function search(index, q, { limit = 60, getFull } = {}) {
  q = clean(q);
  const nq = norm(q);
  if (!nq) return { answer: null, calc: null, results: [], total: 0, partial: false };
  const answer = conversionAnswer(index, q, getFull);
  const calc = answer ? null : calcAnswer(q);
  const toks = [...new Set(nq.split(' '))];
  // "out" is filler in "out of" ("450 out of 500").
  const fillers = new Set(toks.filter((t, i) => FILLER.has(t) || (t === 'out' && toks[i + 1] === 'of')));
  const required = toks.filter((t) => !fillers.has(t) && !KIND.has(t));
  const seen = new Map(toks.map((t) => [t, new Map()]));
  const typos = new Set(toks.filter((t) => !index.vocab?.has(t)));
  // A word right after a number is a unit ("5 lakh", "10 years") when a converter has it, as opposed to a topic ("18% gst", "3 phase").
  const afterNumber = (t) => {
    let i = toks.indexOf(t) - 1;
    if (toks[i] === 'per') i--;
    return i >= 0 && QUANTITY.test(toks[i]);
  };
  const unknown = (t) => !index.entries.some((e) => tokenScore(e, t, seen.get(t), typos.has(t)) > 0);
  // Values: numbers, the units after them, and codes or words after a number that no tool has ("ff5733", "12 lpa"). Not words to find.
  const soft = new Set(required.filter((t) => QUANTITY.test(t) || (afterNumber(t) && lookupUnit(index, t).length > 0)));
  for (const t of required) if (!soft.has(t) && (HAS_DIGIT.test(t) || afterNumber(t)) && unknown(t)) soft.add(t);
  const hard = required.filter((t) => !soft.has(t));
  const must = hard.length ? hard : required.length ? required : toks;
  // A query made only of optional words ("to", "calculator") is searched as typed.
  const live = required.length ? toks.filter((t) => !fillers.has(t)) : toks;
  const kinds = new Set(required.length ? live.filter((t) => KIND.has(t)) : []);
  const values = new Set([...soft].filter((t) => !must.includes(t)));
  // A value nobody has to match only breaks ties, and only where a tool names it (name, keywords, unit names) as a whole word.
  // A kind word ("calculator") is a tenth of a word, as a whole word only.
  const rate = (e, t) => {
    if (values.has(t)) {
      const s = e.words.get(t) || 0;
      return s >= 5 ? s / 100 : 0;
    }
    if (kinds.has(t)) return (e.words.get(t) || 0) / 10;
    return tokenScore(e, t, seen.get(t), typos.has(t));
  };

  // Tools that have every word of `req`.
  const matchAll = (req) => {
    const out = [];
    for (const e of index.entries) {
      let score = 0;
      let ok = true;
      for (const t of live) {
        const s = rate(e, t);
        if (!s && req.includes(t)) { ok = false; break; }
        score += s;
      }
      if (!ok && !(answer && answer.tool === e.tool)) continue;
      out.push({ tool: e.tool, name: e.name, score, order: e.order, hits: 0 });
    }
    return out;
  };

  // Tools matching at least half of the words `req` (and at least two), with how many they matched. A tool needs one solid match
  // (name, keyword or unit), not only typos and words in passing.
  const matchHalf = (req) => {
    const need = Math.max(2, Math.ceil(req.length / 2));
    const out = [];
    for (const e of index.entries) {
      let score = 0;
      let hits = 0;
      let solid = false;
      for (const t of live) {
        const s = rate(e, t);
        score += s;
        if (s && req.includes(t)) {
          hits++;
          if (s >= SOLID) solid = true;
        }
      }
      if (hits >= need && solid) out.push({ tool: e.tool, name: e.name, score, order: e.order, hits });
    }
    return out;
  };

  // Tools matching any of `words`, each word weighted by how rare it is among tools, keeping the stronger half: a rare word
  // ("plaster", "split") outweighs common ones ("quantity", "among"). With `all`, every word has to be a real word of some tool (a name,
  // keyword or unit), not a typo or a piece of a longer word, so "stamp duty" does not turn into time stamps and duty cycles.
  // A tool needs one solid match, as above. `full` marks the tools that match every word.
  const matchAny = (words, all) => {
    const entries = index.entries;
    if (all && words.some((t) => !entries.some((e) => (e.words.get(t) || 0) >= SOLID))) return [];
    const rows = entries.map((e) => words.map((t) => rate(e, t)));
    const count = words.map((t, k) => rows.filter((r) => r[k]).length);
    const weight = count.map((c) => Math.log(1 + entries.length / (1 + c)));
    const found = [];
    rows.forEach((r, i) => {
      let score = 0;
      let hits = 0;
      r.forEach((s, k) => { if (s) { score += s * weight[k]; hits++; } });
      if (hits && r.some((s) => s >= SOLID)) found.push({ tool: entries[i].tool, name: entries[i].name, score, order: entries[i].order, hits: 0, full: hits === words.length });
    });
    const best = found.reduce((m, r) => Math.max(m, r.score), 0);
    return found.filter((r) => r.score >= best / 2);
  };

  let scored;
  let partial = false;
  if (values.size && must.length >= 2) {
    // Numbers beside two or more words usually describe a situation ("moles in 10 g of water"), so rank by coverage, not by AND.
    scored = matchAny(must, false);
    partial = !scored.some((r) => r.full);
  } else {
    scored = matchAll(must);
    if (must.length >= 2 && !answer && scored.length <= 3) {
      // No tool, or only a few, have every word ("drug dose by weight"): the tools that have most of them follow the exact matches.
      const near = must.length === 2 ? matchAny(must, true) : matchHalf(must);
      if (scored.length) {
        const have = new Set(scored.map((r) => r.tool));
        for (const r of scored) r.hits += 1000;
        scored.push(...near.filter((r) => !have.has(r.tool)));
      } else {
        scored = near;
        partial = true;
      }
    }
  }
  // A tool named exactly like the query, or starting with it or containing it from the start of a word, comes first.
  for (const r of scored) r.score += r.name === nq ? 30 : r.name.startsWith(nq) ? 15 : ` ${r.name}`.includes(` ${nq}`) ? 8 : 0;
  // A tool that lists the query as one of its keywords wins ties. The key leaves out filler, kind and value words:
  // "mean of 4 8 15" is the keyword "mean".
  const keys = [...new Set([required.join(' '), hard.join(' ')].filter(Boolean))];
  for (const r of scored) if (keys.some((key) => index.entries[r.order].phrases.has(key))) r.score += KEYWORD_BONUS;
  if (answer) {
    const row = scored.find((r) => r.tool === answer.tool);
    if (row) row.score += 100;
    else {
      const e = index.entries.find((x) => x.tool === answer.tool);
      scored.push({ tool: answer.tool, name: e.name, score: 100, order: e.order, hits: 0 });
    }
  }
  scored.sort((a, b) => b.hits - a.hits || b.score - a.score || a.order - b.order);
  return { answer, calc, results: scored.slice(0, limit).map(({ tool, score }) => ({ tool, score })), total: scored.length, partial: partial && !answer && scored.length > 0 };
}
