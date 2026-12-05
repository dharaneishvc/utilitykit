// IPv4 addressing helpers (unsigned 32-bit arithmetic). Pure.

import { fail } from '../core/kit.js';

export function ipToInt(s, label = 'IP address') {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(s ?? '').trim());
  if (!m) fail(`${label}: enter a dotted address such as 192.168.1.10`);
  const o = m.slice(1).map(Number);
  if (o.some((x) => x > 255)) fail(`${label}: each part must be 0–255`);
  return o[0] * 2 ** 24 + o[1] * 65536 + o[2] * 256 + o[3];
}

export const intToIp = (n) => [24, 16, 8, 0].map((s) => (n >>> s) & 255).join('.');
export const toBinary = (n) => [24, 16, 8, 0].map((s) => ((n >>> s) & 255).toString(2).padStart(8, '0')).join('.');
export const prefixMask = (p) => (p === 0 ? 0 : (0xffffffff << (32 - p)) >>> 0);

export function maskToPrefix(m) {
  const p = 32 - Math.log2(((~m) >>> 0) + 1);
  if (!Number.isInteger(p)) fail('Subnet mask must be contiguous 1-bits (e.g. 255.255.255.192)');
  return p;
}

export function ipClass(n) {
  const a = n >>> 24;
  if (a < 128) return { cls: 'A', def: 8 };
  if (a < 192) return { cls: 'B', def: 16 };
  if (a < 224) return { cls: 'C', def: 24 };
  if (a < 240) return { cls: 'D (multicast)', def: null };
  return { cls: 'E (reserved)', def: null };
}

const inNet = (n, base, p) => ((n & prefixMask(p)) >>> 0) === ipToInt(base);

/** Special-purpose block (RFC 1918, 6890 …) or "Public". */
export function ipScope(n) {
  const table = [
    ['0.0.0.0', 8, 'This network (RFC 1122)'], ['10.0.0.0', 8, 'Private (RFC 1918)'], ['100.64.0.0', 10, 'Shared / CGNAT (RFC 6598)'],
    ['127.0.0.0', 8, 'Loopback'], ['169.254.0.0', 16, 'Link-local (APIPA)'], ['172.16.0.0', 12, 'Private (RFC 1918)'],
    ['192.0.2.0', 24, 'Documentation (TEST-NET-1)'], ['192.168.0.0', 16, 'Private (RFC 1918)'], ['198.18.0.0', 15, 'Benchmarking'],
    ['255.255.255.255', 32, 'Limited broadcast'], ['224.0.0.0', 4, 'Multicast'], ['240.0.0.0', 4, 'Reserved'],
  ];
  const hit = table.find(([b, p]) => inNet(n, b, p));
  return hit ? hit[2] : 'Public';
}

/** Parse "a.b.c.d/nn", "a.b.c.d/255.255.255.0", "a.b.c.d 255.255.255.0" or a bare address (classful mask). */
export function parseCidr(s) {
  const parts = String(s ?? '').trim().split(/\s*\/\s*|\s+/).filter(Boolean);
  if (!parts.length || parts.length > 2) fail('Enter an address like 192.168.1.10/26');
  const ip = ipToInt(parts[0]);
  if (parts.length === 1) {
    const { def, cls } = ipClass(ip);
    if (def == null) fail(`Class ${cls} addresses have no default mask; add a prefix such as /24`);
    return { ip, prefix: def, classful: true };
  }
  if (/^\d{1,2}$/.test(parts[1])) {
    const p = Number(parts[1]);
    if (p > 32) fail('Prefix length must be 0–32');
    return { ip, prefix: p, classful: false };
  }
  return { ip, prefix: maskToPrefix(ipToInt(parts[1], 'Subnet mask')), classful: false };
}

export function subnet(ip, p) {
  const mask = prefixMask(p);
  const size = 2 ** (32 - p);
  const net = (ip & mask) >>> 0;
  const bcast = net + size - 1;
  const small = p >= 31;
  return { mask, wildcard: (~mask) >>> 0, size, net, bcast, first: small ? net : net + 1, last: small ? bcast : bcast - 1, hosts: p === 32 ? 1 : p === 31 ? 2 : size - 2 };
}

/** VLSM: largest requirement first, each block aligned to its size. */
export function vlsm(baseIp, p, reqs) {
  const base = subnet(baseIp, p);
  const end = base.net + base.size;
  let cur = base.net;
  const order = reqs.map((r, i) => ({ ...r, i })).sort((a, b) => b.hosts - a.hosts || a.i - b.i);
  const out = order.map((r) => {
    const bits = Math.max(2, Math.ceil(Math.log2(r.hosts + 2)));
    const size = 2 ** bits;
    cur = Math.ceil(cur / size) * size;
    if (bits > 32 - p || cur + size > end) fail(`Not enough space in /${p} for ${r.name} (${r.hosts} hosts) – use a larger network`);
    const s = subnet(cur, 32 - bits);
    cur += size;
    return { ...r, prefix: 32 - bits, ...s };
  });
  return { rows: out, used: cur - base.net, total: base.size };
}
