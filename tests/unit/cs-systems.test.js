import { test } from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/cs-systems.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { run, defaults } from '../../site/src/core/engine.js';
import { sizeText, pagingLayout, tlbAccess, demandPaging, parseSegments, segmentLookups } from '../../site/src/lib/cs-systems-os.js';
import {
  arqTiming, maxWindow, minSeqBits, arqEfficiency, splitNetwork, summariseNetworks, membership,
  durationText, clockText, parseLosses, tcpTrace, rtoTrace, parseSamples, ceilLog2,
} from '../../site/src/lib/cs-systems-net.js';
import {
  parseAddresses, cacheGeometry, addressFields, simulateCache, parseStalls, pipelineStats, psText, bin, boothMultiply, divide,
} from '../../site/src/lib/cs-systems-arch.js';
import {
  parseDims, parseCoins, parseSequence, parsePrices, parseNumbers, matrixChain, coinsMin, greedyCoins, coinsWays, lis, rodCutting, subsetSum,
} from '../../site/src/lib/cs-systems-dp.js';
import { BIGO_ROWS } from '../../site/src/lib/cs-systems-bigo.js';

const byId = Object.fromEntries(tools.map((t) => [t.id, t]));

function calc(id, over = {}) {
  const t = byId[id];
  assert.ok(t, `missing tool ${id}`);
  const raw = { ...defaults(t) };
  for (const [k, v] of Object.entries(over)) {
    assert.ok(k in raw, `${id} has no input ${k}`);
    raw[k] = String(v);
  }
  return run(t, raw);
}
const ok = (id, over) => {
  const r = calc(id, over);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const rows = (id, over) => Object.fromEntries(ok(id, over).rows.map((r) => [r.label, r.value]));
const fails = (id, over, pattern) => {
  const r = calc(id, over);
  assert.equal(r.ok, false, `${id} should reject ${JSON.stringify(over)}`);
  if (pattern) assert.match(r.error, pattern);
};
const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `${a} != ${b}`);

const GROUPS = {
  'paging-virtual-memory-calculator': 'Operating systems',
  'sliding-window-arq-efficiency': 'Computer networks',
  'subnet-splitter-summariser': 'Computer networks',
  'download-time-calculator': 'Computer networks',
  'tcp-congestion-window-trace': 'Computer networks',
  'cache-simulator': 'Computer architecture',
  'pipeline-speedup-hazards': 'Computer architecture',
  'booth-division-steps': 'Computer architecture',
  'dp-classic-problems': 'Algorithms and data structures',
  'big-o-cheat-sheet': 'Algorithms and data structures',
};

test('every cs-systems tool sits in a declared topic of the cs category', () => {
  const topics = CATEGORY_BY_ID.cs.topics;
  for (const t of tools) assert.ok(topics.includes(t.group), `${t.id}: "${t.group}" is not a cs topic`);
  for (const [id, group] of Object.entries(GROUPS)) assert.equal(byId[id]?.group, group, id);
});

test('paging: address split and page-table sizes (32-bit, 4 KB pages, 4-byte entries)', () => {
  const r = rows('paging-virtual-memory-calculator');
  assert.equal(r['Single-level page-table size'], 2 ** 22);
  assert.equal(r['Offset bits'], 12);
  assert.equal(r['Page-number bits'], 20);
  assert.equal(r['Number of pages'], 2 ** 20);
  assert.equal(r['Frame-number bits'], 18);
  assert.equal(r['Number of frames'], 2 ** 18);
  assert.equal(r['Entries per page-table page'], 1024);
  assert.equal(r['Index bits per level'], 10);
  assert.equal(r['Minimum levels needed'], 2);
  assert.equal(r['Outer-table size (2 levels)'], 4096);
  assert.equal(r['Inverted page-table size'], 2 ** 20);
  assert.equal(r['Virtual address space'], 2 ** 32);
  assert.equal(r['Physical memory'], 2 ** 30);
});

test('paging: 64-bit layouts need more levels than the user chose', () => {
  const a = pagingLayout({ vbits: 64, pbits: 40, page: 4096, pte: 8, levels: 4 });
  assert.equal(a.pageBits, 52);
  assert.equal(a.perPage, 512);
  assert.equal(a.indexBits, 9);
  assert.equal(a.minLevels, 6);
  assert.deepEqual(a.levels.map((l) => l.bits), [25, 9, 9, 9]);
  assert.ok(a.levels[0].bytes > 4096);
  const out = ok('paging-virtual-memory-calculator', { vbits: 64, pbits: 40, pte: 8, levels: 4 });
  assert.equal(out.table.rows[0][4], 'No: add a level');
  assert.equal(pagingLayout({ vbits: 32, pbits: 30, page: 4096, pte: 4, levels: 5 }).used, 2);
  assert.equal(sizeText(2 ** 22), '4 MB');
  assert.equal(sizeText(512), '512 bytes');
});

test('paging: single-level table when one level is chosen, and odd entry sizes', () => {
  const a = pagingLayout({ vbits: 32, pbits: 32, page: 4096, pte: 4, levels: 1 });
  assert.equal(a.levels[0].bytes, a.singleBytes);
  const odd = pagingLayout({ vbits: 32, pbits: 32, page: 4096, pte: 6, levels: 2 });
  assert.equal(odd.perPage, 682);
  assert.equal(odd.indexBits, 9);
  assert.equal(odd.minLevels, 3);
});

test('paging: effective access time with a TLB', () => {
  const r = rows('paging-virtual-memory-calculator', { mode: 'tlb' });
  near(r['Effective access time with TLB'], 130);
  assert.equal(r['Effective access time without TLB'], 300);
  near(r['Speedup from the TLB'], 300 / 130);
  const single = tlbAccess({ hit: 80, tlbT: 20, memT: 100, levels: 1 });
  near(single.withTlb, 140);
  assert.equal(single.without, 200);
  near(tlbAccess({ hit: 100, tlbT: 0, memT: 100, levels: 1 }).withTlb, 100);
  near(tlbAccess({ hit: 0, tlbT: 0, memT: 100, levels: 1 }).withTlb, 200);
});

test('paging: demand paging reproduces the Silberschatz example', () => {
  const d = demandPaging({ pf: 0.1, memT: 200, faultMs: 8, slow: 10 });
  near(d.eat, 8199.8);
  near(d.slowdown, 3999.9);
  assert.equal(Math.round(1 / d.pMax), 399990);
  const r = rows('paging-virtual-memory-calculator', { mode: 'demand', memT: 200, pf: 0.1 });
  near(r['Effective access time'], 8199.8);
  assert.equal(r['In other words, one fault in every'], 399990);
  fails('paging-virtual-memory-calculator', { mode: 'demand', memT: 100, faultT: 0.0001 }, /larger than the memory access time/);
});

test('paging: segment table lookups translate or trap', () => {
  const r = rows('paging-virtual-memory-calculator', { mode: 'seg', logical: '2:53 3:852 0:1222 9:1' });
  assert.equal(r['Logical address 2:53'], 4353);
  assert.equal(r['Logical address 3:852'], 4052);
  assert.match(r['Logical address 0:1222'], /Trap: offset 1222 ≥ limit 1000/);
  assert.match(r['Logical address 9:1'], /segment 9 is not in the table/);
  const table = parseSegments('0 1400 1000\n1 6300 400');
  assert.equal(segmentLookups(table, '1:399')[0].physical, 6699);
  assert.ok(segmentLookups(table, '1:400')[0].trap);
  fails('paging-virtual-memory-calculator', { mode: 'seg', segs: '0 100' }, /three whole numbers/);
  fails('paging-virtual-memory-calculator', { mode: 'seg', segs: '0 1 1\n0 2 2' }, /listed twice/);
  fails('paging-virtual-memory-calculator', { mode: 'seg', logical: '2-53' }, /segment:offset/);
});

test('paging: invalid layouts return clear errors', () => {
  fails('paging-virtual-memory-calculator', { page: 3000 }, /power of two/);
  fails('paging-virtual-memory-calculator', { vbits: 8, page: 256 }, /whole virtual address space/);
  fails('paging-virtual-memory-calculator', { pbits: 8, page: 4096 }, /smaller than one page/);
  fails('paging-virtual-memory-calculator', { page: 16, pte: 16 }, /at least two page-table entries/);
});

test('ARQ: stop-and-wait, Go-Back-N and Selective Repeat reference values', () => {
  const r = rows('sliding-window-arq-efficiency');
  near(r['Go-Back-N efficiency (utilisation)'], (7 / 7.25) * 100);
  near(r['Transmission time Tt'], 8);
  near(r['a = Tp ÷ Tt'], 3.125);
  near(r['Cycle time Tt + 2Tp + Tack'], 58);
  assert.equal(r['Frames needed to fill the pipe'], 8);
  assert.equal(r['Bandwidth–delay product (one way)'], 25000);
  assert.equal(r['Largest window the sequence bits allow'], 7);
  assert.equal(r['Fewest sequence bits for this N'], 3);
  near(rows('sliding-window-arq-efficiency', { proto: 'sw' })['Stop-and-wait efficiency (utilisation)'], (1 / 7.25) * 100);
  const table = ok('sliding-window-arq-efficiency').table.rows;
  assert.deepEqual(table.map((x) => x[0]), ['Stop-and-wait', 'Go-Back-N', 'Selective Repeat']);
  assert.deepEqual(table.map((x) => x[1]), [1, 7, 4]);
});

test('ARQ: Tanenbaum satellite example and loss formulas', () => {
  const t = arqTiming({ frame: 125, rate: 0.05, tp: 250, ack: 0 });
  near(t.tt, 0.02);
  near(arqEfficiency('sw', 1, t.pipe, 0), 20 / 520);
  const pipe = 7.25;
  near(arqEfficiency('gbn', 4, pipe, 0.1), (4 * 0.9) / (pipe * 1.3));
  near(arqEfficiency('gbn', 8, pipe, 0.1), 0.9 / (1 + 6.25 * 0.1));
  near(arqEfficiency('gbn', pipe, pipe, 0.1), arqEfficiency('gbn', pipe + 1e-9, pipe, 0.1), 1e-6);
  near(arqEfficiency('sr', 100, pipe, 0.05), 0.95);
  near(arqEfficiency('sr', 4, pipe, 0.05), (0.95 * 4) / pipe);
  near(arqEfficiency('sw', 1, pipe, 0.2), 0.8 / pipe);
  const withAck = arqTiming({ frame: 1000, rate: 1, tp: 25, ack: 100 });
  near(withAck.cycle, 0.0588);
  assert.equal(arqTiming({ frame: 1000, rate: 1, tp: 0, ack: 0 }).pipe, 1);
});

test('ARQ: window limits and sequence-number bits', () => {
  assert.equal(maxWindow('gbn', 3), 7);
  assert.equal(maxWindow('sr', 3), 4);
  assert.equal(maxWindow('sw', 8), 1);
  assert.equal(minSeqBits('gbn', 7), 3);
  assert.equal(minSeqBits('gbn', 8), 4);
  assert.equal(minSeqBits('sr', 4), 3);
  assert.equal(minSeqBits('sr', 5), 4);
  assert.equal(minSeqBits('sr', 1), 1);
  assert.equal(ceilLog2(1), 0);
  const capped = rows('sliding-window-arq-efficiency', { win: 100, k: 3 });
  assert.equal(capped['Effective window used'], 7);
  assert.equal(capped['Fewest sequence bits for this N'], 7);
  const lossy = rows('sliding-window-arq-efficiency', { proto: 'sr', win: 100, k: 8, p: 5 });
  near(lossy['Selective Repeat efficiency (utilisation)'], 95);
  near(lossy['Efficiency without loss'], 100);
});

test('subnets: equal split, spare subnets and host-based split', () => {
  const four = ok('subnet-splitter-summariser');
  assert.equal(four.rows[0].value, '/26 (255.255.255.192)');
  assert.deepEqual(four.table.rows.map((x) => x[1]), ['192.168.10.0/26', '192.168.10.64/26', '192.168.10.128/26', '192.168.10.192/26']);
  assert.deepEqual(four.table.rows[3].slice(2), ['192.168.10.193', '192.168.10.254', '192.168.10.255']);
  const five = ok('subnet-splitter-summariser', { n: 5 });
  assert.equal(five.table.rows.length, 8);
  assert.equal(five.table.head.at(-1), 'Use');
  assert.deepEqual(five.table.rows.map((x) => x.at(-1)), [...Array(5).fill('Assigned'), ...Array(3).fill('Spare')]);
  assert.equal(rows('subnet-splitter-summariser', { n: 5 })['Spare subnets'], 3);
  assert.equal(rows('subnet-splitter-summariser', { mode: 'hosts', hosts: 30 })['New prefix and mask'], '/27 (255.255.255.224)');
  assert.equal(rows('subnet-splitter-summariser', { mode: 'hosts', hosts: 31 })['New prefix and mask'], '/26 (255.255.255.192)');
  assert.equal(rows('subnet-splitter-summariser', { mode: 'hosts', hosts: 100 })['Usable hosts per subnet'], 126);
  assert.equal(splitNetwork('10.0.0.77/24', { count: 2 }).parent.net, 167772160);
});

test('subnets: /31 and /32 results, clipped tables and errors', () => {
  const p2p = ok('subnet-splitter-summariser', { net: '10.0.0.0/30', n: 2 });
  assert.equal(p2p.rows.find((r) => r.label === 'Usable hosts per subnet').value, 2);
  assert.equal(p2p.table.rows[0][4], '–');
  assert.equal(rows('subnet-splitter-summariser', { net: '10.0.0.0/30', n: 4 })['Usable hosts per subnet'], 1);
  const big = ok('subnet-splitter-summariser', { net: '10.0.0.0/8', n: 4096 });
  assert.equal(big.table.rows.length, 200);
  assert.match(big.note, /first 200 of 4096/);
  assert.match(ok('subnet-splitter-summariser', { net: '192.168.10.77/24' }).note, /host bits of 192\.168\.10\.77 were cleared/);
  fails('subnet-splitter-summariser', { net: '10.0.0.0/30', n: 4096 }, /cannot be split into 4096 subnets/);
  fails('subnet-splitter-summariser', { mode: 'hosts', hosts: 1000 }, /bigger than the \/24 network/);
  fails('subnet-splitter-summariser', { net: '10.0.0.0/33' }, /Prefix length/);
  fails('subnet-splitter-summariser', { net: 'not an address' });
});

test('subnets: route summarisation is exact only when the blocks fill the summary', () => {
  const exact = rows('subnet-splitter-summariser', { mode: 'sum' });
  assert.equal(exact['Summary route'], '192.168.0.0/22');
  assert.equal(exact['Subnet mask'], '255.255.252.0');
  assert.equal(exact['Exact summary?'], 'Yes');
  assert.equal(exact['Wasted addresses'], 0);
  const gap = rows('subnet-splitter-summariser', { mode: 'sum', list: '10.1.0.0/24\n10.1.1.0/24\n10.1.3.0/24' });
  assert.equal(gap['Summary route'], '10.1.0.0/22');
  assert.equal(gap['Addresses in the listed networks'], 768);
  assert.equal(gap['Wasted addresses'], 256);
  assert.equal(gap['Exact summary?'], 'No');
  const odd = summariseNetworks('192.168.1.0/24\n192.168.2.0/24');
  assert.equal(odd.prefix, 22);
  assert.equal(odd.wasted, 512);
  const dup = summariseNetworks('10.0.0.0/25\n10.0.0.0/24');
  assert.equal(dup.prefix, 24);
  assert.equal(dup.listed, 256);
  assert.equal(dup.overlap, true);
  assert.equal(summariseNetworks('0.0.0.0/1\n128.0.0.0/1').prefix, 0);
  fails('subnet-splitter-summariser', { mode: 'sum', list: '10.0.0.0/24' }, /at least 2 networks/);
  fails('subnet-splitter-summariser', { mode: 'sum', list: '10.0.0.0/24\n10.0.1.0/40' }, /Line 2/);
});

test('subnets: membership test shows the AND working', () => {
  const inside = ok('subnet-splitter-summariser', { mode: 'ip' });
  assert.equal(inside.rows[0].value, 'Yes');
  assert.equal(inside.rows.find((r) => r.label.startsWith('Host offset')).value, 77);
  assert.equal(inside.table.rows[2][1], '192.168.10.0');
  const outside = ok('subnet-splitter-summariser', { mode: 'ip', ip: '192.168.11.5' });
  assert.equal(outside.rows[0].value, 'No');
  assert.match(outside.rows[0].hint, /192\.168\.11\.0\/24/);
  assert.equal(membership('10.0.0.0/8', 167772161).inside, true);
  fails('subnet-splitter-summariser', { mode: 'ip', ip: '300.1.1.1' }, /0–255/);
});

test('download time: default file, deadline speed and data in a time', () => {
  const t = rows('download-time-calculator');
  assert.equal(t['Transfer time'], '12 min 38 s');
  assert.equal(t['As h:mm:ss'], '0:12:38');
  near(t['In seconds'], 36e9 / 47.5e6);
  near(t['Effective speed after overhead'], 47.5);
  const table = ok('download-time-calculator').table.rows;
  assert.deepEqual(table.map((x) => x[0]), [2, 10, 50, 100, 500, 1000]);
  near(table[3][2], 36e9 / (100e6 * 0.95));
  const need = rows('download-time-calculator', { mode: 'speed' });
  near(need['Line speed needed'], 36e9 / 1800 / 0.95 / 1e6, 1e-5);
  near(need['Speed the file itself needs'], 20);
  const data = rows('download-time-calculator', { mode: 'data' });
  near(data['Data transferred'], (50e6 * 0.95 * 1800) / 8 / 1e9);
});

test('download time: binary prefixes, byte-based speeds and edge cases', () => {
  near(rows('download-time-calculator', { size: 1, sizeUnit: 'GiB', speed: 8, speedUnit: 'Mbit/s', overhead: 0 })['In seconds'], (2 ** 30 * 8) / 8e6, 1e-5);
  near(rows('download-time-calculator', { size: 1, sizeUnit: 'MB', speed: 1, speedUnit: 'MB/s', overhead: 0 })['In seconds'], 1);
  assert.equal(rows('download-time-calculator', { size: 1, sizeUnit: 'kB', speed: 1, speedUnit: 'Gbit/s', overhead: 0 })['Transfer time'], '8 µs');
  fails('download-time-calculator', { mode: 'speed', h: 0, m: 0, s: 0 }, /longer than zero/);
  fails('download-time-calculator', { overhead: 95 }, /at most 90/);
  assert.equal(durationText(3 * 86400 + 4 * 3600 + 5 * 60), '3 d 4 h 5 min');
  assert.equal(durationText(0.5), '500 ms');
  assert.equal(durationText(40 * 365.25 * 86400), '40 years');
  assert.equal(clockText(90061), '1 d 1:01:01');
});

test('TCP: Reno and Tahoe traces for the default losses', () => {
  const reno = ok('tcp-congestion-window-trace').table.rows;
  assert.deepEqual(reno.slice(0, 6).map((r) => r[1]), [1, 2, 4, 8, 16, 17]);
  assert.equal(reno[4][3], 'Congestion avoidance');
  assert.equal(reno[8][4], 'Triple duplicate ACK: ssthresh → 10, cwnd → 10');
  assert.deepEqual(reno.slice(9, 12).map((r) => [r[1], r[2], r[3]]), [[10, 10, 'Fast recovery'], [11, 10, 'Congestion avoidance'], [12, 10, 'Congestion avoidance']]);
  assert.equal(reno[14][4], 'Timeout: ssthresh → 7, cwnd → 1');
  assert.deepEqual(reno.slice(15, 20).map((r) => r[1]), [1, 2, 4, 7, 8]);
  const tahoe = ok('tcp-congestion-window-trace', { variant: 'tahoe' }).table.rows;
  assert.deepEqual(tahoe.slice(8, 12).map((r) => r[1]), [20, 1, 2, 4]);
  assert.equal(tahoe[9][3], 'Slow start');
  const r = rows('tcp-congestion-window-trace');
  assert.equal(r['Maximum cwnd'], 20);
  assert.equal(r['Final cwnd (round 20)'], 8);
});

test('TCP: receiver window, minimum ssthresh and loss parsing', () => {
  const rw = ok('tcp-congestion-window-trace', { rwnd: 12 });
  assert.equal(rw.table.head.at(-1), 'Window sent (MSS)');
  assert.deepEqual(rw.table.rows.slice(3, 7).map((r) => r.at(-1)), [8, 12, 12, 12]);
  assert.equal(rw.table.rows[8][4], 'Triple duplicate ACK: ssthresh → 6, cwnd → 6');
  const trace = tcpTrace({ variant: 'tahoe', cwnd0: 1, ssthresh: 2, rwnd: 0, rounds: 4, losses: parseLosses('2:timeout', 4) });
  assert.deepEqual(trace.map((x) => [x.cwnd, x.ssthresh]), [[1, 2], [2, 2], [1, 2], [2, 2]]);
  assert.deepEqual([...parseLosses('3 : 3dup; 5:TO', 10)], [[3, 'dup'], [5, 'timeout']]);
  assert.equal(parseLosses('', 5).size, 0);
  const initial = tcpTrace({ variant: 'reno', cwnd0: 20, ssthresh: 16, rwnd: 0, rounds: 3, losses: new Map() });
  assert.deepEqual(initial.map((x) => x.cwnd), [20, 21, 22]);
  fails('tcp-congestion-window-trace', { losses: '25:timeout' }, /outside rounds 1 to 20/);
  fails('tcp-congestion-window-trace', { losses: '5:lost' }, /write round:event/);
  fails('tcp-congestion-window-trace', { losses: '5:timeout, 5:3dup' }, /two loss events/);
});

test('TCP: RTO estimation follows RFC 6298', () => {
  const t = rtoTrace([100, 120], 0.125, 0.25);
  assert.deepEqual(t[0], { r: 100, srtt: 100, rttvar: 50, rto: 300 });
  near(t[1].rttvar, 42.5);
  near(t[1].srtt, 102.5);
  near(t[1].rto, 272.5);
  assert.deepEqual(parseSamples(''), []);
  const r = rows('tcp-congestion-window-trace');
  assert.equal(r['RTO after each sample'].split(', ')[0], '300');
  near(r['Retransmission timeout (RTO)'], 225.91, 1e-4);
  assert.equal(calc('tcp-congestion-window-trace', { samples: '' }).out.rows.some((x) => x.label.includes('RTO')), false);
  fails('tcp-congestion-window-trace', { samples: '100, -5' }, /positive numbers/);
  fails('tcp-congestion-window-trace', { samples: '100, abc' }, /not a number/);
});

const cacheRun = (addrs, o) => {
  const full = { map: 'set', size: 64, block: 8, ways: 2, policy: 'lru', abits: 16, ...o };
  const g = cacheGeometry(full);
  return { g, ...simulateCache(parseAddresses(addrs, full.abits), g, full) };
};

test('cache: default trace, field widths and storage', () => {
  const r = rows('cache-simulator');
  assert.equal(r.Hits, 7);
  assert.equal(r.Misses, 6);
  near(r['Hit ratio'], (7 / 13) * 100, 1e-5);
  assert.equal(r['Compulsory misses'], 6);
  assert.equal(r['Conflict or capacity misses'], 0);
  assert.deepEqual([r['Offset bits'], r['Index bits'], r['Tag bits']], [3, 2, 11]);
  assert.deepEqual([r['Cache lines'], r.Sets], [8, 4]);
  assert.equal(r['Total cache storage'], 8 * (1 + 11 + 64));
  assert.equal(r['Final contents of set 0'], 'block 8 (tag 2), block 0 (tag 0)');
  const t = ok('cache-simulator').table.rows;
  assert.equal(t.length, 13);
  assert.deepEqual(t.map((x) => x[6][0]), ['M', 'H', 'M', 'H', 'M', 'H', 'M', 'H', 'M', 'H', 'H', 'M', 'H']);
  assert.equal(t[11][7], 'block 4 (addresses 32–39)');
  assert.equal(t[8][2], '00000000001 | 00 | 000');
  assert.equal(addressFields(64, cacheGeometry({ map: 'full', size: 64, block: 8, ways: 1, abits: 8 }), 8), '01000 | – | 000');
});

test('cache: Patterson and Hennessy direct-mapped example (8 one-byte blocks)', () => {
  const r = cacheRun('22, 26, 22, 26, 16, 3, 16, 18', { map: 'direct', size: 8, block: 1, abits: 5 });
  assert.deepEqual([r.hits, r.misses, r.compulsory], [3, 5, 5]);
  assert.equal(r.rows[7].evicted, 26);
  assert.deepEqual(r.final, [[0, [16]], [2, [18]], [3, [3]], [6, [22]]]);
  assert.deepEqual(r.rows.map((x) => x.index), [6, 2, 6, 2, 0, 3, 0, 2]);
});

test('cache: mapping and policy change the miss counts (blocks 0, 8, 0, 6, 8 in a 4-line cache)', () => {
  const misses = (map, policy) => cacheRun('0 8 0 6 8', { map, size: 4, block: 1, ways: 2, policy, abits: 4 });
  assert.equal(misses('direct', 'lru').misses, 5);
  assert.equal(misses('set', 'lru').misses, 4);
  assert.equal(misses('set', 'fifo').misses, 3);
  assert.equal(misses('full', 'lru').misses, 3);
  assert.equal(misses('full', 'fifo').misses, 3);
  const direct = misses('direct', 'lru');
  assert.deepEqual([direct.compulsory, direct.other], [3, 2]);
  assert.equal(misses('full', 'lru').g.sets, 1);
  assert.equal(misses('full', 'lru').g.indexBits, 0);
  assert.equal(rows('cache-simulator', { addrs: '0 8 0 6 8', map: 'direct', size: 4, block: 1, abits: 4 })['Conflict or capacity misses'], 2);
});

test('cache: hex addresses, set-contents cap and input errors', () => {
  assert.deepEqual(parseAddresses('0x10, 0X1f 31;5', 8), [16, 31, 31, 5]);
  const many = Array.from({ length: 200 }, (_, i) => i).join(' ');
  const big = ok('cache-simulator', { addrs: many, map: 'direct', size: 2 ** 20, block: 1, abits: 32 });
  assert.equal(big.rows.filter((x) => x.label.startsWith('Final contents')).length, 32);
  assert.equal(big.rows.at(-1).value, '168 further sets hold blocks');
  assert.equal(big.table.rows.length, 200);
  fails('cache-simulator', { addrs: '0, abc' }, /not an address/);
  fails('cache-simulator', { addrs: '-1' }, /not an address/);
  fails('cache-simulator', { addrs: '70000' }, /does not fit in 16 bits/);
  fails('cache-simulator', { addrs: Array(201).fill(1).join(' ') }, /at most 200/);
  fails('cache-simulator', { size: 48 }, /power of two/);
  fails('cache-simulator', { block: 12 }, /power of two/);
  fails('cache-simulator', { block: 128 }, /cannot be larger/);
  fails('cache-simulator', { ways: 3 }, /power of two/);
  fails('cache-simulator', { ways: 16 }, /only 8 lines/);
  fails('cache-simulator', { size: 1024, block: 1, map: 'direct', abits: 8 }, /too short/);
  assert.equal(rows('cache-simulator', { ways: 16, map: 'direct' })['Sets'], 8);
});

test('pipeline: default timing, speedup and CPI', () => {
  const r = rows('pipeline-speedup-hazards');
  near(r['Speedup without stalls'], 1e6 / (1004 * 270), 1e-5);
  near(r['Speedup limit as n → ∞'], 1000 / 270, 1e-5);
  near(r.Efficiency, (1e6 / (1004 * 270) / 5) * 100, 1e-5);
  assert.equal(r['Non-pipelined cycle time'], 1000);
  assert.equal(r['Pipelined cycle time'], 270);
  assert.equal(r['Time for 1000 instructions, pipelined'], 1004 * 270);
  assert.equal(r['Time for 1000 instructions, not pipelined'], 1e6);
  near(r['Pipelined clock frequency'], 1000 / 270, 1e-5);
  near(r['CPI with stalls'], 1.85);
  assert.equal(r['Execution time with stalls'], (4 + 1850) * 270);
  near(r['Speedup with stalls'], 1e6 / 500580, 1e-5);
  near(r['Balanced-stage bound k ÷ CPI'], 5 / 1.85, 1e-5);
  const table = ok('pipeline-speedup-hazards').table.rows;
  assert.deepEqual(table.map((x) => x[0]), ['Load-use hazard', 'Branch misprediction', 'Cache miss', 'Total']);
  assert.deepEqual(table.map((x) => x[3]), [0.15, 0.3, 0.4, 0.85]);
  near(table[2][4], (0.4 / 0.85) * 100, 1e-6);
});

test('pipeline: textbook identities and edge cases', () => {
  const p = pipelineStats({ delays: [150, 120, 160, 140], latch: 5, n: 1000, stalls: [] });
  assert.equal(p.tNp, 570);
  assert.equal(p.tP, 165);
  assert.equal(p.total, 1003 * 165);
  near(p.speedup, 570000 / (1003 * 165));
  assert.equal(p.slowStage, 3);
  const equal = pipelineStats({ delays: [1, 1, 1, 1, 1], latch: 0, n: 1e9, stalls: [] });
  near(equal.speedup, 5, 1e-6);
  near(pipelineStats({ delays: [2, 2, 2, 2, 2], latch: 0, n: 100, stalls: [] }).speedup, (100 * 5) / 104);
  near(pipelineStats({ delays: [1, 1, 1, 1, 1], latch: 0, n: 1000, stalls: [{ freq: 0.75, penalty: 1 }] }).bound, 5 / 1.75);
  assert.match(ok('pipeline-speedup-hazards', { n: 1 }).note, /below 1/);
  const none = ok('pipeline-speedup-hazards', { stalls: '' });
  assert.equal(none.table, undefined);
  assert.equal(none.rows.some((x) => x.label.includes('CPI')), false);
  assert.equal(psText(271080), '271.08 ns');
  assert.equal(psText(500), '500 ps');
  assert.equal(psText(2.5e12), '2.5 s');
});

test('pipeline: stall-source parsing and input errors', () => {
  assert.deepEqual(parseStalls('Branch 0.1 3\nLoad use, 0.2, 1'), [{ name: 'Branch', freq: 0.1, penalty: 3 }, { name: 'Load use', freq: 0.2, penalty: 1 }]);
  assert.deepEqual(parseStalls('Stage 2 stall, 0.5, 2'), [{ name: 'Stage 2 stall', freq: 0.5, penalty: 2 }]);
  assert.deepEqual(parseStalls(''), []);
  fails('pipeline-speedup-hazards', { stalls: 'Branch, 0.1' }, /Line 1/);
  fails('pipeline-speedup-hazards', { stalls: '0.1, 3' }, /Line 1/);
  fails('pipeline-speedup-hazards', { stalls: 'Branch, -0.1, 3' }, /between 0 and 10/);
  fails('pipeline-speedup-hazards', { stalls: 'Branch, 0.1, 99999' }, /penalty/);
  fails('pipeline-speedup-hazards', { delays: '200' }, /at least 2 numbers/);
  fails('pipeline-speedup-hazards', { delays: '200, 0' }, /above 0/);
  fails('pipeline-speedup-hazards', { delays: Array(21).fill(10).join(',') }, /at most 20/);
  fails('pipeline-speedup-hazards', { delays: '10, x' }, /not a number/);
});

test('Booth: the 5-bit example 7 × −3 and its register trace', () => {
  const r = ok('booth-division-steps');
  assert.equal(r.rows[0].value, -21);
  assert.equal(r.rows[1].value, '11111 01011');
  assert.equal(r.rows.find((x) => x.label === 'Additions and subtractions').value, 3);
  assert.equal(r.rows.find((x) => x.label === 'M and −M').value, '00111 and 11001');
  assert.match(r.note, /needs more than 5 bits/);
  assert.deepEqual(r.table.rows.map((x) => [x[3], x[4], x[5]]), [
    ['00000', '11101', 0], ['11100', '11110', 1], ['00001', '11111', 0], ['11101', '01111', 1], ['11110', '10111', 1], ['11111', '01011', 1],
  ]);
  assert.deepEqual(r.table.rows.map((x) => x[1]), ['', '1 0', '0 1', '1 0', '1 1', '1 1']);
  assert.equal(r.table.rows[1][2], 'A ← A − M; ASR');
  const small = boothMultiply(3, 2, 4, 2);
  assert.equal(small.product, 6);
  assert.equal(small.fitsN, true);
  assert.equal(small.bitsN, '0110');
  assert.equal(small.bits2n, '00000110');
});

test('Booth radix-4 recodes the multiplier in pairs', () => {
  const r = ok('booth-division-steps', { algo: 'booth4' });
  assert.equal(r.rows[0].value, -21);
  assert.equal(r.rows[1].label, 'Product in 12 bits (A then Q)');
  assert.equal(r.rows[1].value, '111111 101011');
  assert.match(r.note, /even width, so the registers are 6 bits/);
  assert.deepEqual(r.table.rows.map((x) => x[1]), ['', '0 1 0', '1 1 0', '1 1 1']);
  assert.deepEqual(r.table.rows.map((x) => x[2]), ['A = 0, Q = multiplier, Q−1 = 0', 'A ← A + M; ASR by 2', 'A ← A − M; ASR by 2', 'No add; ASR by 2']);
  assert.equal(boothMultiply(7, -3, 6, 4).width, 6);
  assert.equal(boothMultiply(-32, 31, 6, 4).product, -992);
});

test('Booth: every operand pair of 3 to 6 bits multiplies correctly in both radices', () => {
  for (const radix of [2, 4]) {
    for (let n = 3; n <= 6; n++) {
      for (let x = -(2 ** (n - 1)); x < 2 ** (n - 1); x++) {
        for (let y = -(2 ** (n - 1)); y < 2 ** (n - 1); y++) {
          const b = boothMultiply(x, y, n, radix);
          assert.equal(b.product, x * y + 0, `${radix}: ${x} × ${y} (${n} bits)`);
          assert.equal(b.fitsN, x * y >= -(2 ** (n - 1)) && x * y < 2 ** (n - 1));
        }
      }
    }
  }
  assert.equal(boothMultiply(-8, -8, 4, 2).product, 64);
  assert.equal(boothMultiply(-8, -8, 4, 2).bits2n, '01000000');
});

test('division: restoring and non-restoring agree with integer division for every operand pair', () => {
  for (const restoring of [true, false]) {
    for (let n = 1; n <= 6; n++) {
      for (let x = 0; x < 2 ** n; x++) {
        for (let y = 1; y < 2 ** n; y++) {
          const d = divide(x, y, n, restoring);
          assert.deepEqual([d.quotient, d.remainder], [Math.floor(x / y), x % y], `${restoring}: ${x} ÷ ${y} (${n} bits)`);
        }
      }
    }
  }
});

test('division: 8 ÷ 3 in four bits (Hamacher example) in both methods', () => {
  const nr = divide(8, 3, 4, false);
  assert.deepEqual(nr.rows.map((x) => x.a), ['00000', '11110', '11111', '00001', '11111', '00010']);
  assert.deepEqual(nr.rows.map((x) => x.q), ['1000', '0000', '0000', '0001', '0010', '0010']);
  assert.deepEqual([nr.quotient, nr.remainder, nr.ops, nr.correction], [2, 2, 5, true]);
  const rs = divide(8, 3, 4, true);
  assert.deepEqual([rs.quotient, rs.remainder, rs.restores, rs.ops], [2, 2, 3, 7]);
  const r = rows('booth-division-steps', { algo: 'restoring', x: 8, y: 3, bits: 4 });
  assert.equal(r.Quotient, 2);
  assert.equal(r.Remainder, 2);
  assert.equal(r.Check, '3 × 2 + 2 = 8');
  assert.equal(r['Restores (A ← A + M)'], 3);
  const n = rows('booth-division-steps', { algo: 'nonrestoring', x: 8, y: 3, bits: 4 });
  assert.match(n['Final correction'], /^Yes/);
  assert.equal(rows('booth-division-steps', { algo: 'nonrestoring', x: 9, y: 3, bits: 4 })['Final correction'].startsWith('No'), true);
  assert.equal(bin(-1, 5), '11111');
  assert.equal(bin(5, 3), '101');
});

test('Booth and division: range and operand errors', () => {
  fails('booth-division-steps', { x: 20 }, /Multiplicand = 20 does not fit in 5 bits \(-16 to 15\)/);
  fails('booth-division-steps', { y: -17 }, /Multiplier/);
  fails('booth-division-steps', { x: 16, algo: 'booth4' }, /does not fit/);
  fails('booth-division-steps', { algo: 'restoring' }, /divisor of 1 or more/);
  fails('booth-division-steps', { algo: 'restoring', x: 7, y: 0 }, /divisor of 1 or more/);
  fails('booth-division-steps', { algo: 'nonrestoring', x: 40, y: 3 }, /fit in 5 bits \(0 to 31\)/);
  assert.ok(ok('booth-division-steps', { x: -16, y: -16 }).rows[0].value === 256);
});

// ---------------------------------------------------------------- dp-classic-problems

const DP = 'dp-classic-problems';
const dpRows = (over) => rows(DP, over);
const dpTable = (over) => ok(DP, over).table;

// Small deterministic generator so the brute-force comparisons are repeatable.
function lcg(seed) {
  let s = seed;
  return (n) => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return Math.floor((s / 4294967296) * n);
  };
}

// Cost of every parenthesisation of Ai…Aj, written out in full (a different method from the DP).
function allCosts(p, i, j) {
  if (i === j) return [0];
  const out = [];
  for (let k = i; k < j; k++) {
    for (const a of allCosts(p, i, k)) for (const b of allCosts(p, k + 1, j)) out.push(a + b + p[i - 1] * p[k] * p[j]);
  }
  return out;
}

// Evaluates a printed parenthesisation such as ((A1(A2A3))A4) and returns its scalar-multiplication cost.
function orderCost(order, p) {
  let pos = 0;
  const parse = () => {
    if (order[pos] === 'A') {
      const [token, i] = /^A(\d+)/.exec(order.slice(pos));
      pos += token.length;
      return { r: p[i - 1], c: p[i], cost: 0 };
    }
    pos++;
    const left = parse();
    const right = parse();
    pos++;
    return { r: left.r, c: right.c, cost: left.cost + right.cost + left.r * left.c * right.c };
  };
  return parse().cost;
}

test('matrix chain: the default and the CLRS 15.2 example with the optimal parenthesisation', () => {
  const r = dpRows({ problem: 'chain' });
  assert.equal(r['Minimum scalar multiplications'], 26000);
  assert.equal(r['Optimal parenthesisation'], '((A1(A2A3))A4)');
  assert.equal(r['Cost multiplying left to right'], 48000);
  assert.equal(r['Possible parenthesisations'], 5);
  assert.equal(r.Matrices, 'A1 40×20, A2 20×30, A3 30×10, A4 10×30');
  const t = dpTable({ problem: 'chain' });
  assert.deepEqual(t.head, ['i \\ j', '1', '2', '3', '4']);
  assert.deepEqual(t.rows[0], ['1', '0', '24000 (k=1)', '14000 (k=1)', '26000 (k=3)']);
  assert.deepEqual(t.rows[3], ['4', '', '', '', '0']);
  const clrs = matrixChain([30, 35, 15, 5, 10, 20, 25]);
  assert.equal(clrs.cost, 15125);
  assert.equal(clrs.order, '((A1(A2A3))((A4A5)A6))');
  assert.deepEqual(clrs.m[1].slice(1), [0, 15750, 7875, 9375, 11875, 15125]);
  assert.deepEqual(clrs.m[2].slice(2), [0, 2625, 4375, 7125, 10500]);
  assert.deepEqual(clrs.m[3].slice(3), [0, 750, 2500, 5375]);
  assert.deepEqual(clrs.m[4].slice(4), [0, 1000, 3500]);
  assert.deepEqual([clrs.s[1][2], clrs.s[1][3], clrs.s[1][4], clrs.s[1][6], clrs.s[2][5], clrs.s[4][6]], [1, 1, 3, 3, 3, 5]);
  assert.equal(matrixChain([10, 30, 5, 60]).cost, 4500);
  assert.equal(matrixChain([10, 20, 30]).cost, 6000);
  assert.deepEqual([matrixChain([5, 7]).cost, matrixChain([5, 7]).order, matrixChain([5, 7]).orders], [0, 'A1', 1]);
});

test('matrix chain: equals the cheapest of all parenthesisations and the printed order costs the same', () => {
  const next = lcg(3);
  for (let round = 0; round < 80; round++) {
    const p = Array.from({ length: 2 + next(7) }, () => 1 + next(40));
    const all = allCosts(p, 1, p.length - 1);
    const c = matrixChain(p);
    assert.equal(c.cost, Math.min(...all), p.join());
    assert.equal(c.orders, all.length);
    assert.equal(orderCost(c.order, p), c.cost, `${c.order} for ${p}`);
    assert.equal(c.leftToRight, p.slice(2).reduce((t, x, k) => t + p[0] * p[k + 1] * x, 0));
  }
  const big = Array.from({ length: 16 }, (_, i) => 10 + i);
  assert.equal(matrixChain(big).orders, 2674440);
  assert.equal(matrixChain(big.map(() => 10000)).cost, 14 * 10000 ** 3);
});

// ----- coin change
const bruteMin = (coins, a) => (a === 0 ? 0 : Math.min(Infinity, ...coins.filter((c) => c <= a).map((c) => 1 + bruteMin(coins, a - c))));
const bruteWays = (coins, a, i = 0) => {
  if (a === 0) return 1;
  if (i === coins.length) return 0;
  let total = 0;
  for (let used = 0; used <= a; used += coins[i]) total += bruteWays(coins, a - used, i + 1);
  return total;
};
// Partitions of n into parts of size at most k: p(n, k) = p(n, k − 1) + p(n − k, k).
function partitions(n, k, memo = new Map()) {
  if (n === 0) return 1n;
  if (n < 0 || k === 0) return 0n;
  const key = `${n},${k}`;
  if (!memo.has(key)) memo.set(key, partitions(n, k - 1, memo) + partitions(n - k, k, memo));
  return memo.get(key);
}

test('coin change: fewest coins, the greedy comparison and impossible amounts', () => {
  const r = dpRows({ problem: 'coins-min' });
  assert.equal(r['Minimum number of coins'], 2);
  assert.equal(r['Coins used'], '6 + 5');
  assert.equal(r['Greedy, largest coin first'], '3 coins: 9 + 1 + 1');
  const lc = dpRows({ problem: 'coins-min', coins: '1, 2, 5', amount: 11 });
  assert.equal(lc['Minimum number of coins'], 3);
  assert.equal(lc['Coins used'], '5 + 5 + 1');
  assert.equal(lc['Greedy, largest coin first'], '3 coins: 5 + 5 + 1');
  assert.equal(dpRows({ problem: 'coins-min', coins: '2', amount: 3 })['Minimum number of coins'], 'Not possible');
  const zero = dpRows({ problem: 'coins-min', amount: 0 });
  assert.deepEqual([zero['Minimum number of coins'], zero['Coins used'], zero['Greedy, largest coin first']], [0, 'none', '0 coins: none']);
  const stuck = dpRows({ problem: 'coins-min', coins: '3, 4', amount: 6 });
  assert.equal(stuck['Greedy, largest coin first'], 'Gets stuck');
  assert.equal(stuck['Coins used'], '3 + 3');
  assert.equal(greedyCoins([1, 5, 10, 25], 63).join(), '25,25,10,1,1,1');
  assert.deepEqual(dpTable({ problem: 'coins-min' }).rows[11], [11, 2, 5, 6]);
  assert.deepEqual(dpTable({ problem: 'coins-min' }).rows[0], [0, 0, '–', '–']);
});

test('coin change: number of combinations (LeetCode 518, SICP change counting, partitions)', () => {
  const w = (over) => dpRows({ problem: 'coins-ways', ...over })['Number of ways'];
  assert.equal(w({}), 6);
  assert.equal(w({ coins: '1, 2, 5', amount: 5 }), 4);
  assert.equal(w({ coins: '2', amount: 3 }), 0);
  assert.equal(w({ coins: '10', amount: 10 }), 1);
  assert.equal(w({ coins: '1, 5, 10, 25, 50', amount: 100 }), 292);
  assert.equal(w({ amount: 0 }), 1);
  assert.equal(String(w({ coins: '1, 2, 3, 4, 5, 6, 7, 8, 9, 10', amount: 1000 })), String(partitions(1000, 10)));
  const t = dpTable({ problem: 'coins-ways' });
  assert.deepEqual(t.head, ['Amount', 'Coins up to 1', 'Coins up to 5', 'Coins up to 6', 'Coins up to 9']);
  assert.deepEqual(t.rows[11], ['11', '1', '3', '5', '6']);
  assert.equal(coinsWays([1, 2, 5], 5).ways[5], 4n);
  const next = lcg(9);
  for (let round = 0; round < 120; round++) {
    const coins = [...new Set(Array.from({ length: 1 + next(4) }, () => 1 + next(9)))].sort((a, b) => a - b);
    const amount = next(15);
    assert.equal(coinsMin(coins, amount).min[amount], bruteMin(coins, amount), `${coins} / ${amount}`);
    assert.equal(Number(coinsWays(coins, amount).ways[amount]), bruteWays(coins, amount), `${coins} / ${amount}`);
    const used = coinsMin(coins, amount).used;
    if (used.length) assert.equal(used.reduce((a, b) => a + b, 0), amount);
  }
});

test('coin change: the table is capped at 200 amounts and the note says so', () => {
  assert.equal(dpTable({ problem: 'coins-min', amount: 199 }).rows.length, 200);
  assert.ok(!/0 to 199/.test(ok(DP, { problem: 'coins-min', amount: 199 }).note));
  assert.equal(dpTable({ problem: 'coins-min', amount: 1000 }).rows.length, 200);
  assert.match(ok(DP, { problem: 'coins-min', amount: 1000 }).note, /amounts 0 to 199/);
  assert.equal(dpRows({ problem: 'coins-min', amount: 1000 })['Minimum number of coins'], 112);
  assert.equal(dpTable({ problem: 'coins-ways', amount: 1000 }).rows.length, 200);
});

// ----- longest increasing subsequence
function bruteLis(a) {
  let best = 0;
  let total = 0;
  for (let mask = 1; mask < 1 << a.length; mask++) {
    const xs = a.filter((_, i) => mask & (1 << i));
    if (!xs.every((x, i) => i === 0 || xs[i - 1] < x)) continue;
    if (xs.length > best) [best, total] = [xs.length, 1];
    else if (xs.length === best) total++;
  }
  return { best, total };
}

test('longest increasing subsequence: textbook sequences, strictness and a brute-force check', () => {
  const r = dpRows({ problem: 'lis' });
  assert.equal(r['Length of the longest increasing subsequence'], 5);
  assert.equal(r['One longest increasing subsequence'], '10, 22, 33, 50, 60');
  assert.equal(r['Number of longest increasing subsequences'], 2);
  assert.deepEqual(dpTable({ problem: 'lis' }).rows.map((x) => x[2]), [1, 2, 1, 3, 2, 4, 4, 5]);
  assert.deepEqual(dpTable({ problem: 'lis' }).rows[7], [8, 60, 5, 6]);
  assert.equal(lis([10, 22, 9, 33, 21, 50, 41, 60, 80]).best, 6);
  assert.equal(lis([3, 10, 2, 1, 20]).best, 3);
  assert.equal(lis([50, 3, 10, 7, 40, 80]).best, 4);
  assert.deepEqual(lis([5, 4, 3, 2, 1]), { len: [1, 1, 1, 1, 1], prev: [-1, -1, -1, -1, -1], best: 1, chain: [0], total: 5 });
  assert.equal(lis([2, 2, 2]).best, 1);
  assert.equal(lis([1, 2, 2, 3]).best, 3);
  assert.equal(lis([1, 2, 2, 3]).total, 2);
  assert.equal(dpRows({ problem: 'lis', seq: '-1, -0.5, 0, 0.25' })['One longest increasing subsequence'], '-1, -0.5, 0, 0.25');
  assert.equal(dpRows({ problem: 'lis', seq: '7' })['Length of the longest increasing subsequence'], 1);
  const next = lcg(17);
  for (let round = 0; round < 150; round++) {
    const a = Array.from({ length: 1 + next(11) }, () => next(7));
    const got = lis(a);
    assert.deepEqual({ best: got.best, total: got.total }, bruteLis(a), a.join());
    assert.equal(got.chain.length, got.best);
    assert.ok(got.chain.every((idx, i) => i === 0 || (idx > got.chain[i - 1] && a[idx] > a[got.chain[i - 1]])));
  }
});

// ----- rod cutting
function bruteRod(prices, n) {
  if (n === 0) return 0;
  let best = 0;
  for (let k = 1; k <= Math.min(n, prices.length); k++) best = Math.max(best, prices[k - 1] + bruteRod(prices, n - k));
  return best;
}

test('rod cutting: CLRS 15.1 prices, the cut list and a brute-force check', () => {
  const r = dpRows({ problem: 'rod' });
  assert.equal(r['Maximum revenue'], 22);
  assert.equal(r.Pieces, '2 + 6');
  assert.equal(r['Revenue without cutting'], 20);
  const clrs = rodCutting([1, 5, 8, 9, 10, 17, 17, 20, 24, 30]);
  assert.deepEqual(clrs.r.slice(1), [1, 5, 8, 10, 13, 17, 18, 22, 25, 30]);
  assert.deepEqual(clrs.first.slice(1), [1, 2, 3, 2, 2, 6, 1, 2, 3, 10]);
  assert.deepEqual(clrs.cuts(9), [3, 6]);
  assert.deepEqual(clrs.cuts(10), [10]);
  assert.equal(dpRows({ problem: 'rod', prices: '3, 5, 8, 9, 10, 17, 17, 20' })['Maximum revenue'], 24);
  assert.equal(dpRows({ problem: 'rod', prices: '3, 5, 8, 9, 10, 17, 17, 20' }).Pieces, '1 + 1 + 1 + 1 + 1 + 1 + 1 + 1');
  assert.equal(dpRows({ problem: 'rod', prices: '0.1, 0.2, 0.3' })['Maximum revenue'], 0.3);
  assert.deepEqual(dpTable({ problem: 'rod' }).rows[7], [8, 20, 22, 2, '2 + 6']);
  assert.equal(dpRows({ problem: 'rod', prices: '5' }).Pieces, '1');
  const next = lcg(21);
  for (let round = 0; round < 100; round++) {
    const prices = Array.from({ length: 1 + next(10) }, () => next(30));
    const n = prices.length;
    const got = rodCutting(prices);
    assert.equal(got.r[n], bruteRod(prices, n), prices.join());
    assert.equal(got.cuts(n).reduce((a, b) => a + b, 0), n);
    assert.equal(got.cuts(n).reduce((t, k) => t + prices[k - 1], 0), got.r[n]);
  }
});

// ----- subset sum
test('subset sum: GfG and LeetCode 416 examples, counts by position and a brute-force check', () => {
  const r = dpRows({ problem: 'subset' });
  assert.equal(r['A subset adds up to the target'], 'Yes');
  assert.equal(r['One such subset'], '4 + 5');
  assert.equal(r['Number of such subsets'], 2);
  const no = dpRows({ problem: 'subset', target: 30 });
  assert.deepEqual([no['A subset adds up to the target'], no['One such subset'], no['Number of such subsets']], ['No', 'none', 0]);
  const zero = dpRows({ problem: 'subset', target: 0 });
  assert.deepEqual([zero['A subset adds up to the target'], zero['One such subset'], zero['Number of such subsets']], ['Yes', 'the empty set', 1]);
  const lc = dpRows({ problem: 'subset', nums: '1, 5, 11, 5', target: 11 });
  assert.equal(lc['Number of such subsets'], 2);
  assert.equal(subsetSum([2, 2], 2).count[2], 2);
  assert.equal(subsetSum([5], 3).count[3], 0);
  assert.deepEqual(dpTable({ problem: 'subset' }).rows[9], [9, 'Yes', 2, '5 (from 4)']);
  assert.deepEqual(dpTable({ problem: 'subset' }).rows[1], [1, 'No', 0, '–']);
  assert.equal(dpTable({ problem: 'subset', target: 1000 }).rows.length, 200);
  assert.match(ok(DP, { problem: 'subset', target: 1000 }).note, /sums 0 to 199/);
  const next = lcg(33);
  for (let round = 0; round < 120; round++) {
    const nums = Array.from({ length: 1 + next(11) }, () => 1 + next(12));
    const target = next(40);
    const got = subsetSum(nums, target);
    const counts = Array(target + 1).fill(0);
    for (let mask = 0; mask < 1 << nums.length; mask++) {
      const total = nums.reduce((t, x, i) => t + (mask & (1 << i) ? x : 0), 0);
      if (total <= target) counts[total]++;
    }
    assert.deepEqual(got.count, counts, nums.join());
    if (counts[target]) {
      assert.equal(got.subset.reduce((a, b) => a + b, 0), target);
      const pool = [...nums];
      for (const x of got.subset) {
        const at = pool.indexOf(x);
        assert.ok(at >= 0, 'the subset uses each number at most as often as it appears');
        pool.splice(at, 1);
      }
    } else assert.deepEqual(got.subset, []);
  }
});

test('dp classics: bad input is rejected and unused inputs may be blank', () => {
  fails(DP, { dims: '5' }, /Dimensions: enter at least 2 numbers/);
  fails(DP, { dims: Array.from({ length: 17 }, () => 5).join() }, /at most 16/);
  fails(DP, { dims: '5, 0, 3' }, /between 1 and 10000/);
  fails(DP, { dims: '5, 2.5, 3' }, /not a whole number/);
  fails(DP, { dims: 'a, b' }, /not a number/);
  fails(DP, { problem: 'coins-min', coins: '' }, /Coins: enter at least 1 number/);
  fails(DP, { problem: 'coins-min', coins: '1, 5, 5' }, /every coin value must be different/);
  fails(DP, { problem: 'coins-min', coins: '0, 5' }, /between 1 and 1000000/);
  fails(DP, { problem: 'coins-min', coins: '1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11' }, /at most 10/);
  fails(DP, { problem: 'coins-min', amount: '' }, /Enter the amount/);
  fails(DP, { problem: 'coins-ways', amount: 1001 }, /at most 1000/);
  fails(DP, { problem: 'lis', seq: Array.from({ length: 61 }, (_, i) => i).join() }, /at most 60/);
  fails(DP, { problem: 'lis', seq: '' }, /Sequence: enter at least 1 number/);
  fails(DP, { problem: 'rod', prices: '1, -2' }, /between 0/);
  fails(DP, { problem: 'rod', prices: Array.from({ length: 41 }, () => 1).join() }, /at most 40/);
  fails(DP, { problem: 'subset', nums: '3, 0, 2' }, /between 1 and 1000000/);
  fails(DP, { problem: 'subset', nums: Array.from({ length: 31 }, () => 1).join() }, /at most 30/);
  fails(DP, { problem: 'subset', target: '' }, /Enter the target sum/);
  assert.equal(parseDims('5, 7').length, 2);
  assert.deepEqual(parseCoins('9, 1, 5'), [1, 5, 9]);
  assert.deepEqual(parseSequence('3, -1.5'), [3, -1.5]);
  assert.deepEqual(parsePrices('0, 2'), [0, 2]);
  assert.deepEqual(parseNumbers('4 5;6'), [4, 5, 6]);
  const sample = { chain: { dims: '2, 3, 4' }, 'coins-min': { coins: '1, 3', amount: 4 }, 'coins-ways': { coins: '1, 3', amount: 4 }, lis: { seq: '1, 2' }, rod: { prices: '1, 2' }, subset: { nums: '1, 2', target: 3 } };
  for (const [problem, own] of Object.entries(sample)) {
    ok(DP, { problem, dims: '', coins: '', amount: '', seq: '', prices: '', nums: '', target: '', ...own });
  }
});

// ---------------------------------------------------------------- big-o-cheat-sheet

const BIGO = byId['big-o-cheat-sheet'];
const bigo = (name) => {
  const row = BIGO_ROWS.find((r) => r[1] === name);
  assert.ok(row, `missing Big-O row "${name}"`);
  return row.slice(2);
};
const TIME = /^(–|[OΘ]\(.+\)( amortised)?|depends on the gaps)$/;

test('big-o table: layout, nine categories and complexity notation', () => {
  assert.equal(BIGO.type, 'table');
  assert.deepEqual(BIGO.head, ['Category', 'Algorithm or operation', 'Best', 'Average', 'Worst', 'Space', 'Notes']);
  assert.equal(BIGO.rows, BIGO_ROWS);
  const counts = {};
  for (const row of BIGO_ROWS) {
    assert.equal(row.length, BIGO.head.length, row[1]);
    for (const cell of row) assert.ok(typeof cell === 'string' && cell.length > 0 && cell === cell.trim(), `${row[1]}: empty or untrimmed cell`);
    counts[row[0]] = (counts[row[0]] ?? 0) + 1;
    for (const t of row.slice(2, 5)) assert.match(t, TIME, `${row[1]}: "${t}"`);
    assert.match(row[5], /^(–|O\(.+\))$/, `${row[1]}: space "${row[5]}"`);
  }
  assert.deepEqual(counts, {
    Sorting: 11, Searching: 5, 'Linear data structures': 16, 'Trees and heaps': 22, 'Hash tables': 5, 'Graph algorithms': 15,
    'Dynamic programming': 10, 'String matching': 5, Recurrences: 17,
  });
  assert.equal(new Set(BIGO_ROWS.map((r) => r[1])).size, BIGO_ROWS.length, 'every algorithm or operation appears once');
  const ordered = BIGO_ROWS.map((r) => r[0]).filter((c, i, all) => c !== all[i - 1]);
  assert.deepEqual(ordered, Object.keys(counts), 'rows of a category stay together');
});

test('big-o table: best ≤ average ≤ worst wherever the three can be compared', () => {
  const rank = ['O(1)', 'O(log log n)', 'O(log n)', 'O(√n)', 'O(n)', 'O(n log n)', 'O(n log² n)', 'O(n²)', 'O(n³)'];
  let checked = 0;
  for (const [, name, best, average, worst] of BIGO_ROWS) {
    const known = [best, average, worst].map((c) => rank.indexOf(c.replace(' amortised', ''))).filter((r) => r >= 0);
    assert.deepEqual(known, [...known].sort((a, b) => a - b), `${name}: ${best} / ${average} / ${worst}`);
    if (known.length === 3) checked++;
  }
  assert.ok(checked >= 40, `only ${checked} rows compared`);
});

test('big-o table: sorting rows match CLRS, Sedgewick and Weiss', () => {
  const same3 = (x) => [x, x, x];
  const spot = {
    'Bubble sort': ['O(n)', 'O(n²)', 'O(n²)', 'O(1)'],
    'Selection sort': [...same3('O(n²)'), 'O(1)'],
    'Insertion sort': ['O(n)', 'O(n²)', 'O(n²)', 'O(1)'],
    'Merge sort': [...same3('O(n log n)'), 'O(n)'],
    'Quick sort': ['O(n log n)', 'O(n log n)', 'O(n²)', 'O(log n)'],
    'Heap sort': [...same3('O(n log n)'), 'O(1)'],
    'Shell sort': ['O(n log n)', 'depends on the gaps', 'O(n²)', 'O(1)'],
    'Counting sort': [...same3('O(n + k)'), 'O(n + k)'],
    'Radix sort (LSD)': [...same3('O(d(n + b))'), 'O(n + b)'],
    'Bucket sort': ['O(n + k)', 'O(n + k)', 'O(n²)', 'O(n + k)'],
    Timsort: ['O(n)', 'O(n log n)', 'O(n log n)', 'O(n)'],
  };
  assert.deepEqual(Object.keys(spot), BIGO_ROWS.filter((r) => r[0] === 'Sorting').map((r) => r[1]));
  for (const [name, expected] of Object.entries(spot)) assert.deepEqual(bigo(name).slice(0, 4), expected, name);
  for (const name of ['Bubble sort', 'Insertion sort', 'Merge sort', 'Counting sort', 'Radix sort (LSD)', 'Bucket sort', 'Timsort']) assert.match(bigo(name)[4], /Stable/, name);
  for (const name of ['Selection sort', 'Quick sort', 'Heap sort', 'Shell sort']) assert.match(bigo(name)[4], /not stable/, name);
});

test('big-o table: searching, structure, graph, DP and string rows match the textbooks', () => {
  const same3 = (x) => [x, x, x];
  const spot = {
    'Linear search': ['O(1)', 'O(n)', 'O(n)', 'O(1)'],
    'Binary search': ['O(1)', 'O(log n)', 'O(log n)', 'O(1)'],
    'Interpolation search': ['O(1)', 'O(log log n)', 'O(n)', 'O(1)'],
    'Jump search': ['O(1)', 'O(√n)', 'O(√n)', 'O(1)'],
    'Hash table lookup': ['O(1)', 'O(1)', 'O(n)', 'O(n)'],
    'Dynamic array: append': ['O(1)', 'O(1) amortised', 'O(n)', 'O(n)'],
    'Binary heap: build from n items': [...same3('O(n)'), 'O(1)'],
    'Binary heap: insert': ['O(1)', 'O(1)', 'O(log n)', 'O(n)'],
    'Binary search tree: search': ['O(1)', 'O(log n)', 'O(n)', 'O(n)'],
    'AVL tree: search': ['O(1)', 'O(log n)', 'O(log n)', 'O(n)'],
    'Union–find: find or union': ['–', 'O(α(n)) amortised', 'O(α(n)) amortised', 'O(n)'],
    'Hash table: search': ['O(1)', 'O(1)', 'O(n)', 'O(n)'],
    'Dijkstra: array': [...same3('O(V²)'), 'O(V)'],
    'Dijkstra: binary heap': [...same3('O((V + E) log V)'), 'O(V)'],
    'Dijkstra: Fibonacci heap': [...same3('O(E + V log V)'), 'O(V)'],
    'Bellman–Ford': ['O(E)', 'O(VE)', 'O(VE)', 'O(V)'],
    'Floyd–Warshall': [...same3('O(V³)'), 'O(V²)'],
    Kruskal: [...same3('O(E log E)'), 'O(E + V)'],
    'Edmonds–Karp (max flow)': [...same3('O(VE²)'), 'O(V + E)'],
    'Longest common subsequence (LCS)': [...same3('O(mn)'), 'O(mn)'],
    'Matrix-chain multiplication': [...same3('O(n³)'), 'O(n²)'],
    'Travelling salesman, bitmask DP (Held–Karp)': [...same3('O(n² 2ⁿ)'), 'O(n 2ⁿ)'],
    'Naive (brute force)': ['O(n)', 'O(n)', 'O(nm)', 'O(1)'],
    'Knuth–Morris–Pratt (KMP)': [...same3('O(n + m)'), 'O(m)'],
    'Rabin–Karp': ['O(n + m)', 'O(n + m)', 'O(nm)', 'O(1)'],
    'Boyer–Moore': ['O(n/m)', 'O(n)', 'O(nm)', 'O(m + σ)'],
  };
  for (const [name, expected] of Object.entries(spot)) assert.deepEqual(bigo(name).slice(0, 4), expected, name);
  for (const name of ['Stack: push, pop, peek', 'Queue: enqueue, dequeue, front', 'Deque: insert or delete at either end', 'Circular queue: enqueue, dequeue']) {
    assert.deepEqual(bigo(name).slice(0, 4), ['O(1)', 'O(1)', 'O(1)', 'O(n)'], name);
  }
});

// Recurrences by exponent: n = 2^k, T(1) = 1, T(2^k) = a·T(2^(k−1)) + f(2^k).
const byPower = (a, f) => (k) => {
  let t = 1;
  for (let i = 1; i <= k; i++) t = a * t + f(2 ** i);
  return t;
};
// Memoised T(x) = T(x·p) + T(x·q) + x with T(x) = 1 for x ≤ 1, for splits that are fractions of x.
function splitting(p, q) {
  return (n) => {
    const memo = new Map();
    const T = (i, j) => {
      const x = n * p ** i * q ** j;
      if (x <= 1) return 1;
      const key = `${i},${j}`;
      if (!memo.has(key)) memo.set(key, T(i + 1, j) + T(i, j + 1) + x);
      return memo.get(key);
    };
    return T(0, 0);
  };
}
const stepping = (first, next) => (n) => {
  let [a, b] = [first, first];
  for (let i = 2; i <= n; i++) [a, b] = [b, next(a, b, i)];
  return n < 2 ? first : b;
};
// [row, solution, T(n), growth F(n), small n, large n]
const RECURRENCES = [
  ['T(n) = T(n/2) + 1', 'Θ(log n)', (n) => byPower(1, () => 1)(Math.log2(n)), (n) => Math.log2(n), 2 ** 40, 2 ** 80],
  ['T(n) = T(n/2) + n', 'Θ(n)', (n) => byPower(1, (x) => x)(Math.log2(n)), (n) => n, 2 ** 40, 2 ** 80],
  ['T(n) = 2T(n/2) + 1', 'Θ(n)', (n) => byPower(2, () => 1)(Math.log2(n)), (n) => n, 2 ** 40, 2 ** 80],
  ['T(n) = 2T(n/2) + n', 'Θ(n log n)', (n) => byPower(2, (x) => x)(Math.log2(n)), (n) => n * Math.log2(n), 2 ** 40, 2 ** 80],
  ['T(n) = 2T(n/2) + n log n', 'Θ(n log² n)', (n) => byPower(2, (x) => x * Math.log2(x))(Math.log2(n)), (n) => n * Math.log2(n) ** 2, 2 ** 40, 2 ** 80],
  ['T(n) = 2T(n/2) + n²', 'Θ(n²)', (n) => byPower(2, (x) => x * x)(Math.log2(n)), (n) => n * n, 2 ** 40, 2 ** 80],
  ['T(n) = 3T(n/2) + n', 'Θ(n^1.585)', (n) => byPower(3, (x) => x)(Math.log2(n)), (n) => n ** Math.log2(3), 2 ** 40, 2 ** 80],
  ['T(n) = 4T(n/2) + n', 'Θ(n²)', (n) => byPower(4, (x) => x)(Math.log2(n)), (n) => n * n, 2 ** 40, 2 ** 80],
  ['T(n) = 7T(n/2) + n²', 'Θ(n^2.807)', (n) => byPower(7, (x) => x * x)(Math.log2(n)), (n) => n ** Math.log2(7), 2 ** 40, 2 ** 80],
  ['T(n) = 8T(n/2) + n²', 'Θ(n³)', (n) => byPower(8, (x) => x * x)(Math.log2(n)), (n) => n ** 3, 2 ** 40, 2 ** 80],
  ['T(n) = T(n − 1) + 1', 'Θ(n)', stepping(1, (a, b) => b + 1), (n) => n, 1000, 100000],
  ['T(n) = T(n − 1) + n', 'Θ(n²)', stepping(1, (a, b, i) => b + i), (n) => n * n, 1000, 100000],
  ['T(n) = T(n − 1) + T(n − 2) + 1', 'Θ(φⁿ)', stepping(1, (a, b) => a + b + 1), (n) => ((1 + Math.sqrt(5)) / 2) ** n, 40, 70],
  ['T(n) = 2T(n − 1) + 1', 'Θ(2ⁿ)', stepping(1, (a, b) => 2 * b + 1), (n) => 2 ** n, 20, 50],
  ['T(n) = T(n/3) + T(2n/3) + n', 'Θ(n log n)', splitting(1 / 3, 2 / 3), (n) => n * Math.log(n), 1e5, 1e12],
  ['T(n) = T(n/5) + T(7n/10) + n', 'Θ(n)', splitting(1 / 5, 7 / 10), (n) => n, 1e5, 1e12],
  ['T(n) = T(√n) + 1', 'Θ(log log n)', (n) => { let t = 1; for (let x = n; x > 2; x = Math.sqrt(x)) t++; return t; }, (n) => Math.log2(Math.log2(n)), 2 ** 32, 2 ** 512],
];
// T(n)/F(n) must settle to a constant: the same within 25% between a large n and a much larger one.
const settles = (T, F, small, large) => Math.abs(T(large) / F(large) / (T(small) / F(small)) - 1) < 0.25;

test('big-o table: every recurrence solution is confirmed by evaluating the recurrence', () => {
  assert.deepEqual(RECURRENCES.map((r) => r[0]), BIGO_ROWS.filter((r) => r[0] === 'Recurrences').map((r) => r[1]));
  for (const [name, solution, T, F, small, large] of RECURRENCES) {
    assert.deepEqual(bigo(name).slice(0, 3), [solution, solution, solution], name);
    assert.ok(settles(T, F, small, large), `${name} is not ${solution}`);
  }
  // The check has teeth: wrong classes are rejected.
  const mergeSort = RECURRENCES[3][2];
  assert.ok(!settles(mergeSort, (n) => n, 2 ** 40, 2 ** 80));
  assert.ok(!settles(mergeSort, (n) => n * n, 2 ** 40, 2 ** 80));
  assert.ok(!settles(RECURRENCES[8][2], (n) => n ** 3, 2 ** 40, 2 ** 80));
  assert.ok(!settles(RECURRENCES[14][2], (n) => n, 1e5, 1e12));
});

// Comparison counts of the textbook algorithms, to check the growth claims against running code.
const ascending = (n) => Array.from({ length: n }, (_, i) => i);
const descending = (n) => ascending(n).reverse();
const shuffled = (n, seed) => {
  const a = ascending(n);
  const next = lcg(seed);
  for (let i = n - 1; i > 0; i--) {
    const j = next(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const swap = (a, i, j) => ([a[i], a[j]] = [a[j], a[i]]);
const SORTS = {
  bubble(a) {
    let cmp = 0;
    for (let end = a.length - 1; end > 0; end--) {
      let swapped = false;
      for (let i = 0; i < end; i++) {
        cmp++;
        if (a[i] > a[i + 1]) {
          swap(a, i, i + 1);
          swapped = true;
        }
      }
      if (!swapped) break;
    }
    return cmp;
  },
  selection(a) {
    let cmp = 0;
    for (let i = 0; i < a.length - 1; i++) {
      let min = i;
      for (let j = i + 1; j < a.length; j++) {
        cmp++;
        if (a[j] < a[min]) min = j;
      }
      swap(a, i, min);
    }
    return cmp;
  },
  insertion(a) {
    let cmp = 0;
    for (let i = 1; i < a.length; i++) {
      const x = a[i];
      let j = i - 1;
      for (; j >= 0; j--) {
        cmp++;
        if (a[j] <= x) break;
        a[j + 1] = a[j];
      }
      a[j + 1] = x;
    }
    return cmp;
  },
  merge(a) {
    let cmp = 0;
    const sort = (xs) => {
      if (xs.length < 2) return xs;
      const [l, r] = [sort(xs.slice(0, xs.length >> 1)), sort(xs.slice(xs.length >> 1))];
      const out = [];
      let [i, j] = [0, 0];
      while (i < l.length && j < r.length) {
        cmp++;
        out.push(l[i] <= r[j] ? l[i++] : r[j++]);
      }
      return out.concat(l.slice(i), r.slice(j));
    };
    a.splice(0, a.length, ...sort(a));
    return cmp;
  },
  quick(a) {
    let cmp = 0;
    const sort = (lo, hi) => {
      if (lo >= hi) return;
      let i = lo;
      for (let j = lo + 1; j <= hi; j++) {
        cmp++;
        if (a[j] < a[lo]) swap(a, ++i, j);
      }
      swap(a, lo, i);
      sort(lo, i - 1);
      sort(i + 1, hi);
    };
    sort(0, a.length - 1);
    return cmp;
  },
  heap(a) {
    let cmp = 0;
    const sift = (start, n) => {
      let i = start;
      for (;;) {
        let big = i;
        for (const child of [2 * i + 1, 2 * i + 2]) {
          if (child < n) {
            cmp++;
            if (a[child] > a[big]) big = child;
          }
        }
        if (big === i) return;
        swap(a, i, big);
        i = big;
      }
    };
    for (let i = (a.length >> 1) - 1; i >= 0; i--) sift(i, a.length);
    for (let end = a.length - 1; end > 0; end--) {
      swap(a, 0, end);
      sift(0, end);
    }
    return cmp;
  },
  shell(a) {
    let cmp = 0;
    for (let gap = a.length >> 1; gap > 0; gap >>= 1) {
      for (let i = gap; i < a.length; i++) {
        const x = a[i];
        let j = i;
        for (; j >= gap; j -= gap) {
          cmp++;
          if (a[j - gap] <= x) break;
          a[j] = a[j - gap];
        }
        a[j] = x;
      }
    }
    return cmp;
  },
};
const comparisons = (name, input) => SORTS[name]([...input]);
const nLogN = (n) => n * Math.log2(n);

test('big-o table: sorting growth measured on running code', () => {
  const n = 2048;
  const half = (n * (n - 1)) / 2;
  const sorted = ascending(n);
  const reverse = descending(n);
  const random = shuffled(n, 5);
  // Best cases: bubble (with the flag) and insertion are linear on sorted input, selection never is.
  assert.equal(comparisons('bubble', sorted), n - 1);
  assert.equal(comparisons('insertion', sorted), n - 1);
  assert.equal(comparisons('selection', sorted), half);
  // Worst case: quadratic for bubble and insertion (reverse), and for quick sort on sorted input with a first-element pivot.
  assert.equal(comparisons('bubble', reverse), half);
  assert.equal(comparisons('insertion', reverse), half);
  assert.equal(comparisons('selection', reverse), half);
  assert.equal(comparisons('quick', sorted), half);
  // Average case: insertion about n²/4; quick sort about 1.39 n log₂ n; both far from their worst case.
  const insertion = comparisons('insertion', random);
  assert.ok(insertion > 0.2 * n * n && insertion < 0.3 * n * n, `insertion ${insertion}`);
  const quick = comparisons('quick', random);
  assert.ok(quick > 1.0 * nLogN(n) && quick < 1.6 * nLogN(n), `quick ${quick}`);
  // Merge sort and heap sort stay within a constant times n log n on every input.
  for (const input of [sorted, reverse, random]) {
    const merge = comparisons('merge', input);
    assert.ok(merge >= 0.45 * nLogN(n) && merge <= nLogN(n), `merge ${merge}`);
    const heap = comparisons('heap', input);
    assert.ok(heap >= 0.8 * nLogN(n) && heap <= 2.2 * nLogN(n), `heap ${heap}`);
  }
  // Shell sort with Shell's gaps: n log n on sorted input, but quadratic on the classic worst case.
  const sh = comparisons('shell', sorted);
  assert.ok(sh > 0.8 * nLogN(n) && sh < 1.1 * nLogN(n), `shell ${sh}`);
  const worst = (m) => Array.from({ length: m }, (_, i) => (i % 2 ? (i - 1) / 2 : m / 2 + i / 2));
  const growth = comparisons('shell', worst(2048)) / comparisons('shell', worst(1024));
  assert.ok(growth > 3.6 && growth < 4.4, `shell worst-case growth ${growth}`);
  for (const name of Object.keys(SORTS)) {
    const a = [...random];
    SORTS[name](a);
    assert.deepEqual(a, sorted, `${name} sorts`);
  }
});

test('big-o table: search and string-matching counts measured on running code', () => {
  // Binary search: at most floor(log2 n) + 1 probes, one when the target is in the middle.
  const n = 1023;
  const probes = (target) => {
    let [lo, hi, count] = [0, n - 1, 0];
    while (lo <= hi) {
      count++;
      const mid = (lo + hi) >> 1;
      if (mid === target) return count;
      if (mid < target) lo = mid + 1;
      else hi = mid - 1;
    }
    return count;
  };
  const all = ascending(n).map(probes);
  assert.equal(Math.max(...all), 10);
  assert.equal(Math.min(...all), 1);
  // Jump search: about 2√n comparisons at worst.
  const size = 10000;
  const step = Math.floor(Math.sqrt(size));
  const jumpCount = (target) => {
    let [count, block] = [0, 0];
    while (block + step < size) {
      count++;
      if (block + step - 1 >= target) break;
      block += step;
    }
    for (let i = block; i < Math.min(block + step, size); i++) {
      count++;
      if (i === target) break;
    }
    return count;
  };
  const worstJump = Math.max(...ascending(size).map(jumpCount));
  assert.ok(worstJump > 1.8 * Math.sqrt(size) && worstJump <= 2 * Math.sqrt(size) + 2, `jump ${worstJump}`);
  // Naive matching: n − m + 1 comparisons at best, (n − m + 1)·m at worst; KMP never needs more than 2n.
  const [text, m] = ['a'.repeat(1000), 10];
  const naive = (pattern) => {
    let count = 0;
    for (let s = 0; s + m <= text.length; s++) {
      for (let i = 0; i < m; i++) {
        count++;
        if (text[s + i] !== pattern[i]) break;
      }
    }
    return count;
  };
  assert.equal(naive(`b${'a'.repeat(m - 1)}`), 1000 - m + 1);
  assert.equal(naive(`${'a'.repeat(m - 1)}b`), (1000 - m + 1) * m);
  const kmp = (t, p) => {
    const fail = [0];
    for (let i = 1, k = 0; i < p.length; i++) {
      while (k && p[i] !== p[k]) k = fail[k - 1];
      if (p[i] === p[k]) k++;
      fail[i] = k;
    }
    let count = 0;
    for (let i = 0, k = 0; i < t.length; i++) {
      for (;;) {
        count++;
        if (t[i] === p[k]) {
          k++;
          break;
        }
        if (k === 0) break;
        k = fail[k - 1];
      }
      if (k === p.length) k = fail[k - 1];
    }
    return count;
  };
  assert.ok(kmp(text, `${'a'.repeat(m - 1)}b`) <= 2 * text.length);
  assert.ok(kmp('ab'.repeat(500), `${'ab'.repeat(5)}c`) <= 2 * 1000);
});
