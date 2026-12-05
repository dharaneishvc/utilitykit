// Paging, TLB, demand paging and segment-table arithmetic. Pure: no DOM access.

import { fail } from '../core/kit.js';
import { lines } from './cs-parse.js';

const UNITS = ['bytes', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB'];

/** "4 MB" for a byte count (1 KB = 1024 bytes, as in operating-systems texts). */
export function sizeText(bytes) {
  let u = 0;
  let v = bytes;
  while (v >= 1024 && u < UNITS.length - 1) {
    v /= 1024;
    u++;
  }
  return `${Number(v.toPrecision(6))} ${UNITS[u]}`;
}

/**
 * Split a virtual address into page number and offset, and size the page tables.
 * Inner levels use whole pages of entries; the outermost level takes the remaining bits.
 */
export function pagingLayout({ vbits, pbits, page, pte, levels }) {
  if (page & (page - 1)) fail('Page size must be a power of two, for example 4096');
  const offsetBits = 31 - Math.clz32(page);
  if (offsetBits >= vbits) fail('The page is as large as the whole virtual address space; use a smaller page or more virtual-address bits');
  if (offsetBits >= pbits) fail('Physical memory is smaller than one page; use more physical-address bits or a smaller page');
  const perPage = Math.floor(page / pte);
  if (perPage < 2) fail('A page must hold at least two page-table entries (page size ÷ entry size)');
  const pageBits = vbits - offsetBits;
  const frameBits = pbits - offsetBits;
  const indexBits = 31 - Math.clz32(perPage);
  const minLevels = Math.ceil(pageBits / indexBits);
  const used = Math.min(levels, minLevels);
  const outerBits = pageBits - (used - 1) * indexBits;
  const level = (i) => {
    const bits = i === 0 ? outerBits : indexBits;
    return { level: i + 1, bits, entries: 2 ** bits, bytes: 2 ** bits * pte };
  };
  return {
    offsetBits, pageBits, frameBits, perPage, indexBits, minLevels, used,
    pages: 2 ** pageBits,
    frames: 2 ** frameBits,
    singleBytes: 2 ** pageBits * pte,
    invertedBytes: 2 ** frameBits * pte,
    levels: Array.from({ length: used }, (_, i) => level(i)),
    pteTooSmall: pte * 8 < frameBits,
  };
}

/** Effective access time (ns) with and without a TLB; `levels` page-table accesses on a TLB miss. */
export function tlbAccess({ hit, tlbT, memT, levels }) {
  const h = hit / 100;
  const hitT = tlbT + memT;
  const missT = tlbT + (levels + 1) * memT;
  const withTlb = h * hitT + (1 - h) * missT;
  const without = (levels + 1) * memT;
  return { hitT, missT, withTlb, without, speedup: without / withTlb };
}

/** Demand-paging effective access time (ns), slowdown and the largest fault rate for a slowdown limit. */
export function demandPaging({ pf, memT, faultMs, slow }) {
  const faultNs = faultMs * 1e6;
  if (faultNs <= memT) fail('The page-fault service time must be larger than the memory access time');
  const p = pf / 100;
  const eat = (1 - p) * memT + p * faultNs;
  const pMax = Math.min(1, ((slow / 100) * memT) / (faultNs - memT));
  return { eat, faultNs, slowdown: (eat / memT - 1) * 100, pMax };
}

/** Segment table from lines "segment base limit". */
export function parseSegments(text, { max = 64 } = {}) {
  const ls = lines(text);
  if (!ls.length) fail('Enter the segment table, one segment per line: segment base limit');
  if (ls.length > max) fail(`At most ${max} segments`);
  const seen = new Set();
  return ls.map((l, i) => {
    const t = l.split(/[\s,]+/).filter(Boolean);
    const nums = t.map(Number);
    if (t.length !== 3 || !nums.every((x) => Number.isSafeInteger(x) && x >= 0 && x <= 1e12)) fail(`Line ${i + 1}: enter three whole numbers, "segment base limit"`);
    if (seen.has(nums[0])) fail(`Line ${i + 1}: segment ${nums[0]} is listed twice`);
    seen.add(nums[0]);
    return { seg: nums[0], base: nums[1], limit: nums[2] };
  });
}

/** Look up logical addresses "segment:offset" (separated by spaces or commas) in a segment table. */
export function segmentLookups(table, text, { max = 12 } = {}) {
  const tokens = String(text ?? '').split(/[\s,;]+/).filter(Boolean);
  if (!tokens.length) fail('Enter a logical address as segment:offset, for example 2:53');
  if (tokens.length > max) fail(`At most ${max} logical addresses`);
  return tokens.map((tok) => {
    const m = /^(\d{1,12}):(\d{1,12})$/.exec(tok);
    if (!m) fail(`"${tok.slice(0, 20)}" is not a logical address; write segment:offset, for example 2:53`);
    const [seg, offset] = [Number(m[1]), Number(m[2])];
    const row = table.find((s) => s.seg === seg);
    if (!row) return { seg, offset, trap: `Trap: segment ${seg} is not in the table` };
    if (offset >= row.limit) return { seg, offset, row, trap: `Trap: offset ${offset} ≥ limit ${row.limit}` };
    return { seg, offset, row, physical: row.base + offset };
  });
}
