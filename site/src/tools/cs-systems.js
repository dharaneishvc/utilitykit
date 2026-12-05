// Operating systems, networks, architecture and algorithm tools. Logic lives in lib/cs-systems-*.js.

import { fail, round, parseList } from '../core/kit.js';
import { N, I, T, TA, S } from '../lib/inputs.js';
import { sizeText, pagingLayout, tlbAccess, demandPaging, parseSegments, segmentLookups } from '../lib/cs-systems-os.js';
import {
  ARQ, arqTiming, maxWindow, minSeqBits, arqEfficiency, splitNetwork, summariseNetworks, membership,
  SIZE_UNITS, SPEED_UNITS, durationText, clockText, parseLosses, tcpTrace, rtoTrace, parseSamples,
} from '../lib/cs-systems-net.js';
import {
  MAPPINGS, parseAddresses, cacheGeometry, addressFields, simulateCache, parseStalls, pipelineStats, psText, bin, boothMultiply, divide,
} from '../lib/cs-systems-arch.js';
import { ipToInt, intToIp, toBinary } from '../lib/cs-net.js';
import {
  parseDims, parseCoins, parseSequence, parsePrices, parseNumbers, matrixChain, coinsMin, greedyCoins, coinsWays, lis, rodCutting, subsetSum,
} from '../lib/cs-systems-dp.js';
import { BIGO_HEAD, BIGO_ROWS } from '../lib/cs-systems-bigo.js';

const OS = 'Operating systems';
const NETWORKS = 'Computer networks';
const ARCH = 'Computer architecture';
const ALGO = 'Algorithms and data structures';

const sig = (x, digits = 6) => Number(x.toPrecision(digits));
const YES_NO = (b) => (b ? 'Yes' : 'No');
const TABLE_ROWS = 200;
const cutNote = (total, what) => (total > TABLE_ROWS ? ` The table shows ${what} 0 to ${TABLE_ROWS - 1}; the result uses all of them.` : '');

export default [
  {
    id: 'paging-virtual-memory-calculator', name: 'Paging and virtual memory calculator', type: 'calc', group: OS,
    desc: 'Page-table size, address split, TLB effective access time, demand-paging EAT and segment-table lookup from bits, page size and hit ratios.',
    keywords: ['paging calculator', 'page table size', 'virtual memory', 'tlb effective access time', 'demand paging eat', 'multilevel paging', 'logical to physical address', 'segmentation', 'page fault rate', 'operating system numericals', 'gate os', 'virtual address bits'],
    inputs: [
      S('mode', 'Calculate', [['addr', 'Address bits and page-table size'], ['tlb', 'Effective access time with TLB'], ['demand', 'Demand paging and page faults'], ['seg', 'Segment table lookup']]),
      I('vbits', 'Virtual address', 32, { unit: 'bits', min: 8, max: 64, help: 'Address mode' }),
      I('pbits', 'Physical address', 30, { unit: 'bits', min: 8, max: 64, help: 'Address mode; 30 bits = 1 GB of memory' }),
      I('page', 'Page size', 4096, { unit: 'bytes', min: 16, max: 2 ** 30, help: 'Address mode; a power of two' }),
      I('pte', 'Page-table entry size', 4, { unit: 'bytes', min: 1, max: 64, help: 'Address mode' }),
      I('levels', 'Page-table levels', 2, { min: 1, max: 5, help: 'Address mode; in TLB mode, the memory accesses of a page walk' }),
      N('hit', 'TLB hit ratio', 90, { unit: '%', min: 0, max: 100, help: 'TLB mode' }),
      N('tlbT', 'TLB lookup time', 10, { unit: 'ns', min: 0, max: 1e9, help: 'TLB mode; 0 if the textbook ignores it' }),
      N('memT', 'Memory access time', 100, { unit: 'ns', gt: 0, max: 1e9, help: 'TLB and demand-paging modes' }),
      N('pf', 'Page-fault rate', 0.01, { unit: '% of references', min: 0, max: 100, help: 'Demand-paging mode' }),
      N('faultT', 'Page-fault service time', 8, { unit: 'ms', gt: 0, max: 1e6, help: 'Demand-paging mode' }),
      N('slow', 'Acceptable slowdown', 10, { unit: '%', gt: 0, max: 1e6, help: 'Demand-paging mode' }),
      TA('segs', 'Segment table (segment base limit)', '0 1400 1000\n1 6300 400\n2 4300 400\n3 3200 1100\n4 4700 1000', { maxLength: 3000, help: 'Segment mode: one segment per line' }),
      T('logical', 'Logical address (segment:offset)', '2:53', { maxLength: 100, help: 'Segment mode; several addresses may be separated by spaces' }),
    ],
    compute({ mode, vbits, pbits, page, pte, levels, hit, tlbT, memT, pf, faultT, slow, segs, logical }) {
      if (mode === 'tlb') {
        const t = tlbAccess({ hit, tlbT, memT, levels });
        const h = round(hit / 100, 6);
        return [
          { label: 'Effective access time with TLB', value: t.withTlb, unit: 'ns', hint: `${h} × ${round(t.hitT, 6)} + ${round(1 - h, 6)} × ${round(t.missT, 6)}` },
          { label: 'Effective access time without TLB', value: t.without, unit: 'ns', hint: `(${levels} + 1) × ${memT}` },
          { label: 'Speedup from the TLB', value: t.speedup },
          { label: 'TLB hit time', value: t.hitT, unit: 'ns', hint: 'TLB lookup + one memory access' },
          { label: 'TLB miss time', value: t.missT, unit: 'ns', hint: `TLB lookup + ${levels} page-table access${levels > 1 ? 'es' : ''} + one memory access` },
        ];
      }
      if (mode === 'demand') {
        const d = demandPaging({ pf, memT, faultMs: faultT, slow });
        return [
          { label: 'Effective access time', value: d.eat, unit: 'ns', hint: `(1 − p) × ${memT} + p × ${round(d.faultNs, 3)} ns, p = ${round(pf / 100, 12)}` },
          { label: 'Slowdown over a fault-free access', value: d.slowdown, fmt: 'pct' },
          { label: `Largest fault rate for a ${slow}% slowdown`, value: d.pMax * 100, unit: '% of references', hint: 'p = s × m ÷ (fault time − m)' },
          { label: 'In other words, one fault in every', value: round(1 / d.pMax, 0), unit: 'references', fmt: 'int' },
        ];
      }
      if (mode === 'seg') {
        const table = parseSegments(segs);
        const looks = segmentLookups(table, logical);
        return {
          rows: looks.map((l) => ({
            label: `Logical address ${l.seg}:${l.offset}`,
            value: l.trap ?? l.physical,
            fmt: 'raw',
            hint: l.physical == null ? undefined : `base ${l.row.base} + offset ${l.offset}, limit ${l.row.limit}`,
          })),
          table: { head: ['Segment', 'Base', 'Limit', 'Last valid address'], rows: table.map((s) => [s.seg, s.base, s.limit, s.limit ? s.base + s.limit - 1 : '–']), fmt: ['raw', 'raw', 'raw', 'raw'] },
          note: 'Educational estimate: a reference is valid only when the offset is below the limit; otherwise the hardware traps to the operating system.',
        };
      }
      const a = pagingLayout({ vbits, pbits, page, pte, levels });
      const sized = (bytes) => ({ unit: 'bytes', fmt: 'int', hint: sizeText(bytes) });
      return {
        rows: [
          { label: 'Single-level page-table size', value: a.singleBytes, ...sized(a.singleBytes), hint: `2^${a.pageBits} entries × ${pte} bytes = ${sizeText(a.singleBytes)}` },
          { label: 'Offset bits', value: a.offsetBits, fmt: 'int' },
          { label: 'Page-number bits', value: a.pageBits, fmt: 'int' },
          { label: 'Number of pages', value: a.pages, fmt: 'int', hint: `2^${a.pageBits}` },
          { label: 'Frame-number bits', value: a.frameBits, fmt: 'int' },
          { label: 'Number of frames', value: a.frames, fmt: 'int', hint: `2^${a.frameBits}` },
          { label: 'Entries per page-table page', value: a.perPage, fmt: 'int', hint: `${page} ÷ ${pte}` },
          { label: 'Index bits per level', value: a.indexBits, fmt: 'int', hint: `log₂(${a.perPage})` },
          { label: 'Minimum levels needed', value: a.minLevels, fmt: 'int', hint: `⌈${a.pageBits} ÷ ${a.indexBits}⌉` },
          { label: `Outer-table size (${a.used} level${a.used > 1 ? 's' : ''})`, value: a.levels[0].bytes, ...sized(a.levels[0].bytes) },
          { label: 'Inverted page-table size', value: a.invertedBytes, ...sized(a.invertedBytes), hint: `${sizeText(a.invertedBytes)}: one entry per frame` },
          { label: 'Virtual address space', value: 2 ** vbits, ...sized(2 ** vbits) },
          { label: 'Physical memory', value: 2 ** pbits, ...sized(2 ** pbits) },
        ],
        table: {
          head: ['Level', 'Index bits', 'Entries', 'Table size', 'Fits in one page?'],
          rows: a.levels.map((l) => [l.level, l.bits, l.entries, sizeText(l.bytes), l.bytes <= page ? 'Yes' : 'No: add a level']),
          fmt: ['raw', 'raw', 'int'],
        },
        note: [
          levels > a.minLevels && `Only ${a.minLevels} level${a.minLevels > 1 ? 's are' : ' is'} needed; extra levels add nothing.`,
          a.pteTooSmall && `A ${pte}-byte entry has ${pte * 8} bits, fewer than the ${a.frameBits} bits of a frame number.`,
          'Educational estimate: byte addressing, one entry per page, and 1 KB = 1024 bytes.',
        ].filter(Boolean).join(' '),
      };
    },
    formula: 'Offset bits = log₂(page size); page-number bits = virtual bits − offset bits.\nSingle-level table = 2^(page-number bits) × entry size; levels = ⌈page-number bits ÷ log₂(page ÷ entry size)⌉.\nEAT with TLB = h(t + m) + (1 − h)(t + (L + 1)m), where L is the number of page-walk accesses.\nDemand paging: EAT = (1 − p)m + p·T_fault; largest p = (s × m) ÷ (T_fault − m).\nSegment: physical address = base + offset, valid only when offset < limit.',
    note: 'Educational estimate. The TLB lookup is not overlapped with the page walk; enter 0 ns when your textbook ignores the TLB time.',
  },
  {
    id: 'sliding-window-arq-efficiency', name: 'Sliding-window and ARQ efficiency calculator', type: 'calc', group: NETWORKS,
    desc: 'Stop-and-wait, Go-Back-N and Selective Repeat utilisation, window size, sequence bits and throughput from link delay and frame size.',
    keywords: ['sliding window protocol', 'go back n', 'selective repeat', 'stop and wait efficiency', 'link utilization', 'window size', 'sequence number bits', 'arq throughput', 'bandwidth delay product', 'data link layer', 'gate cn'],
    inputs: [
      S('proto', 'Protocol', Object.entries(ARQ), 'gbn'),
      N('frame', 'Frame size', 1000, { unit: 'bytes', gt: 0, max: 1e9 }),
      N('rate', 'Link rate', 1, { unit: 'Mbit/s', gt: 0, max: 1e9 }),
      N('tp', 'One-way propagation delay', 25, { unit: 'ms', min: 0, max: 1e6 }),
      N('ack', 'ACK frame size', 0, { unit: 'bytes', min: 0, max: 1e9, help: '0 ignores the ACK transmission time' }),
      I('win', 'Window size N', 7, { min: 1, max: 1e6, help: 'Go-Back-N and Selective Repeat' }),
      I('k', 'Sequence-number field', 3, { unit: 'bits', min: 1, max: 32 }),
      N('p', 'Frame-loss probability', 0, { unit: '%', min: 0, max: 99.99 }),
    ],
    compute({ proto, frame, rate, tp, ack, win, k, p }) {
      const t = arqTiming({ frame, rate, tp, ack });
      const q = p / 100;
      const wanted = (id) => (id === 'sw' ? 1 : win);
      const used = (id) => Math.min(wanted(id), maxWindow(id, k));
      const eta = (id, loss) => arqEfficiency(id, used(id), t.pipe, loss);
      const n = used(proto);
      const ms = (s) => sig(s * 1000);
      return {
        rows: [
          { label: `${ARQ[proto]} efficiency (utilisation)`, value: sig(eta(proto, q) * 100), fmt: 'pct', hint: p ? `with ${p}% frame loss` : 'no frame loss' },
          { label: 'Throughput', value: sig(eta(proto, q) * rate), unit: 'Mbit/s' },
          { label: 'Efficiency without loss', value: sig(eta(proto, 0) * 100), fmt: 'pct' },
          { label: 'Transmission time Tt', value: ms(t.tt), unit: 'ms', hint: 'frame bits ÷ link rate' },
          { label: 'Propagation delay Tp', value: tp, unit: 'ms' },
          { label: 'a = Tp ÷ Tt', value: sig(t.a) },
          { label: 'Cycle time Tt + 2Tp + Tack', value: ms(t.cycle), unit: 'ms' },
          { label: 'Frames needed to fill the pipe', value: Math.ceil(t.pipe - 1e-9), fmt: 'int', hint: `cycle ÷ Tt = ${sig(t.pipe)}` },
          { label: 'Bandwidth–delay product (one way)', value: sig(t.bps * t.tp), unit: 'bits', hint: 'link rate × Tp' },
          { label: 'Largest window the sequence bits allow', value: maxWindow(proto, k), fmt: 'int', hint: proto === 'sw' ? 'Stop-and-wait sends one frame at a time' : proto === 'gbn' ? `2^${k} − 1` : `2^(${k} − 1)` },
          { label: 'Effective window used', value: n, fmt: 'int', hint: n < wanted(proto) ? `N = ${win} is capped by the ${k}-bit sequence field` : undefined },
          { label: 'Fewest sequence bits for this N', value: minSeqBits(proto, wanted(proto)), fmt: 'int' },
        ],
        table: {
          head: ['Protocol', 'Window used', 'Efficiency without loss (%)', 'Efficiency with loss (%)', 'Throughput (Mbit/s)', 'Sequence bits for N'],
          rows: Object.entries(ARQ).map(([id, name]) => [name, used(id), sig(eta(id, 0) * 100), sig(eta(id, q) * 100), sig(eta(id, q) * rate), minSeqBits(id, wanted(id))]),
        },
      };
    },
    formula: 'Tt = L ÷ R, a = Tp ÷ Tt, pipe W* = (Tt + 2Tp + Tack) ÷ Tt (= 1 + 2a when the ACK is ignored).\nStop-and-wait: η = (1 − p) ÷ W*.\nGo-Back-N: η = min(1, N ÷ W*); with loss and N ≥ W*, (1 − p) ÷ (1 + (W* − 1)p); with N < W*, N(1 − p) ÷ (W*(1 − p + Np)).\nSelective Repeat: η = (1 − p)·min(1, N ÷ W*).\nWindow limits: Go-Back-N N ≤ 2^k − 1; Selective Repeat N ≤ 2^(k−1).',
    note: 'Educational estimate: steady-state model with equal frames, no timer effects and no piggybacked ACKs.',
  },
  {
    id: 'subnet-splitter-summariser', name: 'Subnet splitter and CIDR summariser', type: 'calc', group: NETWORKS,
    desc: 'Split a network into equal subnets, summarise networks into one CIDR route, or test whether an IP lies inside a network.',
    keywords: ['subnet divider', 'divide network into subnets', 'flsm', 'supernetting', 'route summarisation', 'cidr aggregation', 'summary route', 'ip in subnet', 'how many subnets', 'borrowed bits', 'subnet table', 'ccna'],
    inputs: [
      S('mode', 'Task', [['n', 'Split into N equal subnets'], ['hosts', 'Split by hosts per subnet'], ['sum', 'Summarise networks (supernet)'], ['ip', 'Is this IP in the network?']]),
      T('net', 'Network (CIDR)', '192.168.10.0/24', { maxLength: 40, help: 'Split and membership modes' }),
      I('n', 'Number of subnets', 4, { min: 2, max: 4096, help: 'Split into N subnets' }),
      I('hosts', 'Usable hosts per subnet', 30, { min: 1, max: 16777214, help: 'Split by hosts' }),
      TA('list', 'Networks to summarise', '192.168.0.0/24\n192.168.1.0/24\n192.168.2.0/24\n192.168.3.0/24', { maxLength: 3000, help: 'Summarise mode: one CIDR per line' }),
      T('ip', 'IP address', '192.168.10.77', { maxLength: 40, help: 'Membership mode' }),
    ],
    compute({ mode, net, n, hosts, list, ip }) {
      const addr = (x) => intToIp(x);
      if (mode === 'sum') {
        const s = summariseNetworks(list);
        return {
          rows: [
            { label: 'Summary route', value: `${addr(s.summary.net)}/${s.prefix}` },
            { label: 'Subnet mask', value: addr(s.summary.mask) },
            { label: 'Addresses covered by the summary', value: s.covered, fmt: 'int' },
            { label: 'Addresses in the listed networks', value: s.listed, fmt: 'int', hint: s.overlap ? 'overlapping networks are counted once' : undefined },
            { label: 'Exact summary?', value: YES_NO(s.exact) },
            { label: 'Wasted addresses', value: s.wasted, fmt: 'int' },
          ],
          table: {
            head: ['#', 'Network/prefix', 'First address', 'Last address', 'Addresses'],
            rows: s.blocks.map((b, i) => [i + 1, `${addr(b.net)}/${b.prefix}`, addr(b.net), addr(b.bcast), b.size]),
            fmt: ['raw', 'raw', 'raw', 'raw', 'int'],
          },
          note: s.exact ? 'The summary covers exactly the listed networks.' : 'The summary also covers addresses that are not listed; advertise it only if they are unused or routed elsewhere.',
        };
      }
      if (mode === 'ip') {
        const target = ipToInt(ip, 'IP address');
        const m = membership(net, target);
        const bits = (x) => toBinary(x);
        return {
          rows: [
            { label: `Is ${addr(target)} in ${addr(m.subnet.net)}/${m.prefix}?`, value: YES_NO(m.inside), hint: m.inside ? undefined : `It belongs to ${addr(m.masked)}/${m.prefix}` },
            { label: 'Network address', value: addr(m.subnet.net) },
            { label: 'Broadcast address', value: addr(m.subnet.bcast) },
            m.inside && { label: 'Host offset from the network address', value: m.offset, fmt: 'int' },
          ],
          table: {
            head: ['Step', 'Dotted decimal', 'Binary'],
            rows: [['IP address', addr(target), bits(target)], ['Subnet mask', addr(m.subnet.mask), bits(m.subnet.mask)], ['IP AND mask', addr(m.masked), bits(m.masked)], ['Network address', addr(m.subnet.net), bits(m.subnet.net)]],
          },
          note: 'An address is inside the network when (IP AND mask) equals the network address.',
        };
      }
      const r = splitNetwork(net, mode === 'n' ? { count: n } : { hosts });
      const first = r.subnets[0];
      const small = r.newPrefix >= 31;
      return {
        rows: [
          { label: 'New prefix and mask', value: `/${r.newPrefix} (${addr(first.mask)})` },
          { label: 'Bits borrowed', value: r.borrowed, fmt: 'int', hint: mode === 'n' ? `⌈log₂ ${n}⌉ = ${r.newPrefix - r.prefix}` : `host bits = ⌈log₂(${hosts} + 2)⌉ = ${32 - r.newPrefix}` },
          { label: 'Subnets', value: r.total, fmt: 'int', hint: `from ${addr(r.parent.net)}/${r.prefix}` },
          { label: 'Addresses per subnet', value: r.size, fmt: 'int' },
          { label: 'Usable hosts per subnet', value: first.hosts, fmt: 'int', hint: small ? 'point-to-point convention' : undefined },
          r.spare > 0 && { label: 'Spare subnets', value: r.spare, fmt: 'int', hint: `${n} requested, ${r.total} made` },
        ],
        table: {
          head: ['#', 'Network/prefix', 'First host', 'Last host', 'Broadcast', ...(r.spare ? ['Use'] : [])],
          rows: r.subnets.map((s, i) => [i + 1, `${addr(s.net)}/${r.newPrefix}`, addr(s.first), addr(s.last), small ? '–' : addr(s.bcast), ...(r.spare ? [i < n ? 'Assigned' : 'Spare'] : [])]),
          fmt: ['raw'],
        },
        note: [
          r.given !== r.parent.net && `The host bits of ${addr(r.given)} were cleared: the network is ${addr(r.parent.net)}/${r.prefix}.`,
          r.total > r.subnets.length && `The table shows the first ${r.subnets.length} of ${r.total} subnets.`,
          'IPv4 only; /31 and /32 use point-to-point conventions. Use the VLSM planner for unequal subnets.',
        ].filter(Boolean).join(' '),
      };
    },
    formula: 'Borrowed bits b = ⌈log₂ n⌉; new prefix = p + b; subnet size = 2^(32 − new prefix).\nBy hosts: host bits h = ⌈log₂(hosts + 2)⌉; prefix = 32 − h.\nSummary route: the longest common leading bits of the lowest and highest address of all networks.\nMembership: (IP AND mask) = network address.',
    note: 'IPv4 only; /31 and /32 follow the point-to-point conventions of RFC 3021.',
  },
  {
    id: 'download-time-calculator', name: 'Download and transfer time calculator', type: 'calc', group: NETWORKS,
    desc: 'Time to download or upload a file from its size and speed, or the speed or size that fits a deadline, with protocol overhead.',
    keywords: ['download time calculator', 'file transfer time', 'upload time', 'how long to download', 'internet speed calculator', 'mbps to mb/s', 'bandwidth calculator', 'data transfer time', 'broadband download time', 'file size and speed', 'download kitna time lagega'],
    inputs: [
      S('mode', 'Calculate', [['time', 'Time for a file'], ['speed', 'Speed needed for a deadline'], ['data', 'Data that fits in a time']]),
      N('size', 'File size', 4.5, { gt: 0, max: 1e12 }),
      S('sizeUnit', 'Size unit', Object.keys(SIZE_UNITS), 'GB'),
      N('speed', 'Line speed', 50, { gt: 0, max: 1e12 }),
      S('speedUnit', 'Speed unit', Object.keys(SPEED_UNITS), 'Mbit/s'),
      N('overhead', 'Overhead', 5, { unit: '%', min: 0, max: 90, help: 'Protocol headers, Wi-Fi and retransmissions' }),
      I('h', 'Deadline hours', 0, { min: 0, max: 10000, help: 'Deadline modes' }),
      I('m', 'Deadline minutes', 30, { min: 0, max: 59 }),
      I('s', 'Deadline seconds', 0, { min: 0, max: 59 }),
    ],
    compute({ mode, size, sizeUnit, speed, speedUnit, overhead, h, m, s }) {
      const bits = size * SIZE_UNITS[sizeUnit] * 8;
      const eff = 1 - overhead / 100;
      const bps = speed * SPEED_UNITS[speedUnit];
      const secs = h * 3600 + m * 60 + s;
      const mbps = (x) => sig(x / 1e6);
      const MBps = (x) => sig(x / 8e6);
      const speeds = [2, 10, 50, 100, 500, 1000];
      if (mode === 'time') {
        const t = bits / (bps * eff);
        return {
          rows: [
            { label: 'Transfer time', value: durationText(t) },
            { label: 'As h:mm:ss', value: clockText(t) },
            { label: 'In seconds', value: sig(t) },
            { label: 'Effective speed after overhead', value: mbps(bps * eff), unit: 'Mbit/s', hint: `${MBps(bps * eff)} MB/s` },
          ],
          table: { head: ['Speed (Mbit/s)', 'Time', 'Seconds'], rows: speeds.map((v) => { const x = bits / (v * 1e6 * eff); return [v, durationText(x), sig(x)]; }) },
          note: `Time for the same file at other speeds, with ${overhead}% overhead.`,
        };
      }
      if (secs <= 0) fail('Enter a deadline longer than zero: hours, minutes or seconds');
      if (mode === 'speed') {
        const need = bits / secs / eff;
        return {
          rows: [
            { label: 'Line speed needed', value: mbps(need), unit: 'Mbit/s', hint: `${MBps(need)} MB/s` },
            { label: 'Speed the file itself needs', value: mbps(bits / secs), unit: 'Mbit/s', hint: 'before the overhead' },
            { label: 'Deadline', value: durationText(secs) },
          ],
          table: { head: ['Deadline', 'Line speed (Mbit/s)', 'Line speed (MB/s)'], rows: [60, 600, 3600, 6 * 3600, 86400].map((d) => { const x = bits / d / eff; return [durationText(d), mbps(x), MBps(x)]; }) },
          note: `Line speed needed to move this file at ${overhead}% overhead, for other deadlines.`,
        };
      }
      const bytes = (bps * eff * secs) / 8;
      return {
        rows: [
          { label: 'Data transferred', value: sig(bytes / 1e9), unit: 'GB', hint: `${sig(bytes / 2 ** 30)} GiB` },
          { label: 'In megabytes', value: sig(bytes / 1e6), unit: 'MB' },
          { label: 'Effective speed after overhead', value: mbps(bps * eff), unit: 'Mbit/s', hint: `${MBps(bps * eff)} MB/s` },
          { label: 'Time', value: durationText(secs) },
        ],
        table: { head: ['Speed (Mbit/s)', 'Data (GB)', 'Data (GiB)'], rows: speeds.map((v) => { const x = (v * 1e6 * eff * secs) / 8; return [v, sig(x / 1e9), sig(x / 2 ** 30)]; }) },
        note: `Data moved in the same time at other speeds, with ${overhead}% overhead.`,
      };
    },
    formula: 'time = size in bits ÷ (speed in bit/s × (1 − overhead)); 1 byte = 8 bits.\nkB, MB, GB, TB are powers of 1000; KiB, MiB, GiB, TiB are powers of 1024 (IEC 80000-13).',
    note: 'Real downloads vary with congestion, server limits and Wi-Fi quality; treat this as an estimate.',
  },
  {
    id: 'tcp-congestion-window-trace', name: 'TCP congestion window trace and RTO estimation', type: 'calc', group: NETWORKS,
    desc: 'cwnd and ssthresh per round trip for TCP Tahoe and Reno with timeouts or triple duplicate ACKs, plus RTT and RTO estimation.',
    keywords: ['tcp congestion control', 'slow start', 'congestion avoidance', 'tcp tahoe reno', 'cwnd ssthresh', 'aimd', 'fast recovery', 'congestion window trace', 'rto calculation', 'jacobson karels', 'gate cn'],
    inputs: [
      S('variant', 'TCP variant', [['tahoe', 'Tahoe'], ['reno', 'Reno']], 'reno'),
      I('cwnd0', 'Initial cwnd', 1, { unit: 'MSS', min: 1, max: 1000 }),
      I('ssthresh', 'Initial ssthresh', 16, { unit: 'MSS', min: 2, max: 10000 }),
      I('rwnd', 'Receiver window', 0, { unit: 'MSS', min: 0, max: 100000, help: '0 means unlimited' }),
      I('rounds', 'Round trips to trace', 20, { min: 1, max: 100 }),
      T('losses', 'Losses (round:event)', '9:3dup, 15:timeout', { required: false, maxLength: 300, help: 'Events: 3dup (triple duplicate ACK) or timeout' }),
      I('mss', 'Segment size (MSS)', 1460, { unit: 'bytes', min: 1, max: 65535 }),
      N('rtt', 'Round-trip time', 100, { unit: 'ms', gt: 0, max: 1e9 }),
      T('samples', 'RTT samples for the RTO (optional)', '100, 120, 90, 150, 110', { required: false, maxLength: 500, help: 'Milliseconds, separated by commas' }),
      N('alpha', 'α (SRTT gain)', 0.125, { min: 0, max: 1 }),
      N('beta', 'β (RTTVAR gain)', 0.25, { min: 0, max: 1 }),
    ],
    compute({ variant, cwnd0, ssthresh, rwnd, rounds, losses, mss, rtt, samples, alpha, beta }) {
      const rows = tcpTrace({ variant, cwnd0, ssthresh, rwnd, rounds, losses: parseLosses(losses, rounds) });
      const rto = rtoTrace(parseSamples(samples), alpha, beta);
      const last = rto[rto.length - 1];
      const meanSent = rows.reduce((a, r) => a + r.sent, 0) / rows.length;
      const ms2 = (x) => round(x, 2);
      return {
        rows: [
          { label: 'Maximum cwnd', value: Math.max(...rows.map((r) => r.cwnd)), unit: 'MSS', fmt: 'int' },
          { label: `Final cwnd (round ${rounds})`, value: rows[rows.length - 1].cwnd, unit: 'MSS', fmt: 'int' },
          { label: 'Average throughput', value: sig((meanSent * mss * 8) / (rtt * 1000)), unit: 'Mbit/s', hint: 'mean window × MSS × 8 ÷ RTT' },
          last && { label: 'Final smoothed RTT (SRTT)', value: ms2(last.srtt), unit: 'ms' },
          last && { label: 'Final RTT variation (RTTVAR)', value: ms2(last.rttvar), unit: 'ms' },
          last && { label: 'Retransmission timeout (RTO)', value: ms2(last.rto), unit: 'ms', hint: 'SRTT + 4 × RTTVAR' },
          last && { label: 'RTO after each sample', value: rto.map((r) => ms2(r.rto)).join(', '), hint: 'ms' },
        ],
        table: {
          head: ['RTT', 'cwnd (MSS)', 'ssthresh (MSS)', 'Phase', 'Event (effect on the next round)', ...(rwnd ? ['Window sent (MSS)'] : [])],
          rows: rows.map((r) => [r.t, r.cwnd, r.ssthresh, r.phase, r.event || '–', ...(rwnd ? [r.sent] : [])]),
        },
        note: 'One round trip per row, no per-ACK window inflation. Slow start doubles cwnd up to ssthresh, then adds one MSS per round. On a loss ssthresh = max(⌊window ÷ 2⌋, 2); a timeout (and Tahoe on triple duplicate ACKs) restarts at cwnd = 1, Reno resumes at ssthresh.',
      };
    },
    formula: 'Slow start: cwnd doubles each RTT until ssthresh. Congestion avoidance: cwnd + 1 MSS per RTT.\nTimeout: ssthresh = max(⌊cwnd ÷ 2⌋, 2), cwnd = 1. Triple duplicate ACK: Tahoe acts like a timeout; Reno sets cwnd = ssthresh (fast recovery).\nRTO (RFC 6298): first sample SRTT = R, RTTVAR = R ÷ 2; then RTTVAR = (1 − β)RTTVAR + β|SRTT − R|, SRTT = (1 − α)SRTT + αR, RTO = SRTT + 4 RTTVAR.',
    note: 'Textbook model of RFC 5681 and RFC 6298; NewReno, SACK and CUBIC are not modelled, and the 1-second minimum RTO is not applied.',
  },
  {
    id: 'cache-simulator', name: 'Cache memory simulator', type: 'calc', group: ARCH,
    desc: 'Hit or miss trace for direct-mapped, set-associative and fully associative caches with LRU or FIFO, plus tag, index and bit counts.',
    keywords: ['cache simulator', 'direct mapped cache', 'set associative cache', 'fully associative cache', 'cache hit and miss', 'lru cache', 'fifo replacement', 'tag bits', 'cache lines', 'cache mapping', 'coa', 'gate cs'],
    inputs: [
      TA('addrs', 'Byte addresses (decimal or 0x hex)', '0, 4, 8, 12, 16, 20, 24, 28, 32, 0, 4, 64, 0', { maxLength: 4000, help: 'Separated by commas or spaces; up to 200 addresses' }),
      S('map', 'Mapping', Object.entries(MAPPINGS), 'set'),
      I('size', 'Cache size', 64, { unit: 'bytes', min: 1, max: 2 ** 30, help: 'A power of two' }),
      I('block', 'Block size', 8, { unit: 'bytes', min: 1, max: 2 ** 20, help: 'A power of two' }),
      I('ways', 'Ways per set', 2, { min: 1, max: 1024, help: 'Set-associative only; a power of two' }),
      S('policy', 'Replacement policy', [['lru', 'LRU (least recently used)'], ['fifo', 'FIFO (oldest fill)']]),
      I('abits', 'Address width', 16, { unit: 'bits', min: 4, max: 32 }),
    ],
    compute({ addrs, map, size, block, ways, policy, abits }) {
      const g = cacheGeometry({ map, size, block, ways, abits });
      const list = parseAddresses(addrs, abits);
      const s = simulateCache(list, g, { block, policy });
      const total = list.length;
      const blockText = (b) => `block ${b} (tag ${Math.floor(b / g.sets)})`;
      const finals = s.final.slice(0, 32);
      return {
        rows: [
          { label: 'Hit ratio', value: round((s.hits / total) * 100, 4), fmt: 'pct', hint: `${s.hits} hits and ${s.misses} misses in ${total} accesses` },
          { label: 'Hits', value: s.hits, fmt: 'int' },
          { label: 'Misses', value: s.misses, fmt: 'int' },
          { label: 'Miss ratio', value: round((s.misses / total) * 100, 4), fmt: 'pct' },
          { label: 'Compulsory misses', value: s.compulsory, fmt: 'int', hint: 'first reference to the block' },
          { label: 'Conflict or capacity misses', value: s.other, fmt: 'int', hint: 'the block was seen before but was evicted' },
          { label: 'Offset bits', value: g.offsetBits, fmt: 'int', hint: `log₂ ${block} bytes per block` },
          { label: 'Index bits', value: g.indexBits, fmt: 'int', hint: `log₂ ${g.sets} set${g.sets > 1 ? 's' : ''}` },
          { label: 'Tag bits', value: g.tagBits, fmt: 'int', hint: `${abits} − ${g.indexBits} − ${g.offsetBits}` },
          { label: 'Cache lines', value: g.lines, fmt: 'int', hint: `${size} ÷ ${block}` },
          { label: 'Sets', value: g.sets, fmt: 'int', hint: `${g.lines} lines ÷ ${g.ways} way${g.ways > 1 ? 's' : ''}` },
          { label: 'Total cache storage', value: g.storageBits, unit: 'bits', fmt: 'int', hint: `${g.lines} × (1 valid + ${g.tagBits} tag + ${8 * block} data) = ${sizeText(g.storageBits / 8)}` },
          ...finals.map(([i, blocks]) => ({ label: `Final contents of set ${i}`, value: blocks.map(blockText).join(', '), hint: 'next victim first' })),
          s.final.length > finals.length && { label: 'More sets', value: `${s.final.length - finals.length} further sets hold blocks` },
        ],
        table: {
          head: ['#', 'Address', 'Binary (tag | index | offset)', 'Block', 'Set', 'Tag', 'Result', 'Evicted block', 'Set after access (next victim first)'],
          rows: s.rows.map((r, i) => [
            i + 1, r.addr, addressFields(r.addr, g, abits), r.block, r.index, r.tag,
            r.hit ? 'Hit' : `Miss (${r.first ? 'compulsory' : 'conflict or capacity'})`,
            r.evicted == null ? '–' : `block ${r.evicted} (addresses ${r.evicted * block}–${(r.evicted + 1) * block - 1})`,
            r.after.join(', '),
          ]),
          fmt: ['raw', 'raw', 'raw', 'raw', 'raw', 'raw'],
        },
        note: 'Read-only reference stream: write policies are not modelled. LRU moves a block to the end of its set on every hit; FIFO ignores hits. A tag is block number ÷ sets, rounded down.',
      };
    },
    formula: 'block = ⌊address ÷ block size⌋; set = block mod S; tag = ⌊block ÷ S⌋, with S = cache size ÷ (block size × ways) sets (1 set when fully associative, one line per set when direct-mapped).\nOffset bits = log₂(block size); index bits = log₂(S); tag bits = address bits − index bits − offset bits.\nStorage = lines × (1 valid bit + tag bits + 8 × block size).\nA miss is compulsory when the block was never referenced before; otherwise it is a conflict or capacity miss.',
    note: 'Educational estimate of the textbook cache model; real caches add dirty bits, replacement state and write buffers.',
  },
  {
    id: 'pipeline-speedup-hazards', name: 'Pipeline speedup, stalls and CPI', type: 'calc', group: ARCH,
    desc: 'Instruction-pipeline clock, speedup, efficiency and CPI with stall cycles from data hazards, branches and cache misses.',
    keywords: ['pipeline speedup', 'pipelining calculator', 'pipeline hazards', 'stall cycles', 'cpi with stalls', 'branch penalty', 'pipeline efficiency', 'throughput', 'data hazard', 'structural hazard', 'coa', 'gate cs'],
    inputs: [
      T('delays', 'Stage delays (ps)', '200, 150, 250, 200, 200', { maxLength: 300, help: '2 to 20 stages, separated by commas' }),
      N('latch', 'Pipeline-register delay per stage', 20, { unit: 'ps', min: 0, max: 1e6 }),
      I('n', 'Instructions', 1000, { min: 1, max: 1e9 }),
      TA('stalls', 'Stall sources: name, frequency per instruction, penalty cycles', 'Load-use hazard, 0.15, 1\nBranch misprediction, 0.10, 3\nCache miss, 0.02, 20', { required: false, maxLength: 2000, help: 'Optional; one source per line' }),
    ],
    compute({ delays, latch, n, stalls }) {
      const d = parseList(delays, { min: 2, label: 'Stage delays' });
      if (d.length > 20) fail('Enter at most 20 stage delays');
      if (d.some((x) => !(x > 0) || x > 1e6)) fail('Each stage delay must be above 0 and at most 1000000 ps');
      const list = parseStalls(stalls);
      const p = pipelineStats({ delays: d, latch, n, stalls: list });
      const t = (ps) => ({ value: ps, unit: 'ps', hint: psText(ps) });
      return {
        rows: [
          { label: 'Speedup without stalls', value: sig(p.speedup), hint: `${n} × ${p.tNp} ps ÷ ((${p.k} + ${n} − 1) × ${p.tP} ps)` },
          { label: 'Speedup limit as n → ∞', value: sig(p.limit), hint: `${p.tNp} ps ÷ ${p.tP} ps` },
          { label: 'Efficiency', value: sig(p.efficiency * 100), fmt: 'pct', hint: 'speedup ÷ number of stages' },
          { label: 'Stages (k)', value: p.k, fmt: 'int' },
          { label: 'Non-pipelined cycle time', ...t(p.tNp), hint: `sum of the stage delays, ${psText(p.tNp)}` },
          { label: 'Pipelined cycle time', ...t(p.tP), hint: `slowest stage ${p.slowStage} (${p.slowest} ps) + ${latch} ps register` },
          { label: 'Pipelined clock frequency', value: sig(p.ghz), unit: 'GHz' },
          { label: `Time for ${n} instructions, pipelined`, ...t(p.total), hint: `(${p.k} + ${n} − 1) cycles, ${psText(p.total)}` },
          { label: `Time for ${n} instructions, not pipelined`, ...t(p.serial) },
          { label: 'Throughput, pipelined', value: sig(p.mips), unit: 'MIPS' },
          list.length > 0 && { label: 'CPI with stalls', value: round(p.cpi, 9), hint: `1 + ${round(p.stallsPerInstr, 9)} stall cycles per instruction` },
          list.length > 0 && { label: 'Execution time with stalls', ...t(p.withStalls), hint: `(${p.k} − 1 + ${n} × CPI) cycles, ${psText(p.withStalls)}` },
          list.length > 0 && { label: 'Speedup with stalls', value: sig(p.speedupStalls) },
          list.length > 0 && { label: 'Balanced-stage bound k ÷ CPI', value: sig(p.bound), hint: 'speedup limit when the stages are equal and the register delay is zero' },
        ],
        table: list.length ? {
          head: ['Stall source', 'Frequency per instruction', 'Penalty (cycles)', 'Stall cycles per instruction', 'Share of the stalls (%)'],
          rows: [
            ...list.map((s) => [s.name, s.freq, s.penalty, round(s.freq * s.penalty, 9), p.stallsPerInstr ? round(((s.freq * s.penalty) / p.stallsPerInstr) * 100, 4) : 0]),
            ['Total', '', '', round(p.stallsPerInstr, 9), p.stallsPerInstr ? 100 : 0],
          ],
          fmt: ['raw', 'num', 'num', 'num', 'num'],
        } : undefined,
        note: [
          p.speedup < 1 && 'Speedup is below 1: the register delay outweighs the gain from pipelining.',
          'Educational estimate: stalls do not overlap and the pipeline fill of k − 1 cycles is added once. The cycle-by-cycle pipeline diagram is not drawn.',
        ].filter(Boolean).join(' '),
      };
    },
    formula: 'Non-pipelined cycle = Σ stage delays; pipelined cycle = slowest stage + register delay.\nTime for n instructions: pipelined (k + n − 1) cycles; not pipelined n × Σ delays.\nSpeedup = n·T_np ÷ ((k + n − 1)·T_p); limit as n → ∞ is T_np ÷ T_p; efficiency = speedup ÷ k.\nCPI = 1 + Σ(frequencyᵢ × penaltyᵢ); balanced stages give speedup = k ÷ CPI.',
    note: 'Educational estimate; real processors overlap many stalls.',
  },
  {
    id: 'booth-division-steps', name: 'Booth multiplication and binary division steps', type: 'calc', group: ARCH,
    desc: 'Step-by-step Booth (radix-2 and radix-4) multiplication and restoring or non-restoring division with A, Q and M registers.',
    keywords: ['booth algorithm', 'booth multiplication calculator', 'modified booth', 'radix 4 booth', 'restoring division', 'non restoring division', 'signed binary multiplication', 'a q m registers', 'binary division steps', 'coa'],
    inputs: [
      S('algo', 'Algorithm', [['booth2', 'Booth radix-2'], ['booth4', 'Booth radix-4 (modified)'], ['restoring', 'Restoring division'], ['nonrestoring', 'Non-restoring division']]),
      I('x', 'Multiplicand M, or dividend', 7, { min: -32768, max: 65535 }),
      I('y', 'Multiplier Q, or divisor', -3, { min: -32768, max: 65535, help: 'Division needs a dividend of 0 or more and a divisor above 0' }),
      I('bits', 'Register width n', 5, { unit: 'bits', min: 3, max: 16 }),
    ],
    compute({ algo, x, y, bits }) {
      if (algo === 'booth2' || algo === 'booth4') {
        const r = boothMultiply(x, y, bits, algo === 'booth4' ? 4 : 2);
        const last = r.rows[r.rows.length - 1];
        const cycles = r.rows.length - 1;
        return {
          rows: [
            { label: 'Product', value: r.product, fmt: 'int', hint: `${x} × ${y}` },
            { label: `Product in ${2 * r.width} bits (A then Q)`, value: `${last.a} ${last.q}` },
            { label: `Low ${bits} bits of the product (Q)`, value: r.bitsN, hint: r.fitsN ? 'This is the whole product' : `Not the whole product: it needs more than ${bits} bits, so read A and Q together` },
            { label: 'M and −M', value: `${bin(x, r.width)} and ${bin(-x, r.width)}`, hint: `${r.width}-bit two's complement` },
            { label: 'Multiplier Q', value: bin(y, r.width) },
            { label: 'Additions and subtractions', value: r.ops, fmt: 'int', hint: `${cycles} cycles` },
          ],
          table: {
            head: ['Step', algo === 'booth4' ? 'Q1 Q0 Q−1' : 'Q0 Q−1', 'Operation', 'A', 'Q', 'Q−1'],
            rows: r.rows.map((s) => [s.step, s.seen, s.op, s.a, s.q, s.qm]),
            fmt: ['raw', 'raw', 'raw', 'raw', 'raw', 'raw'],
          },
          note: [
            r.width > bits && `Radix-4 needs an even width, so the registers are ${r.width} bits.`,
            !r.fitsN && `The product needs more than ${bits} bits, so it does not fit in Q alone: the result is the ${2 * r.width}-bit A Q pair.`,
            'Registers show two\'s-complement bits after each cycle. ASR copies the sign bit of A.',
          ].filter(Boolean).join(' '),
        };
      }
      const restoring = algo === 'restoring';
      const r = divide(x, y, bits, restoring);
      return {
        rows: [
          { label: 'Quotient', value: r.quotient, fmt: 'int', hint: `${bin(r.quotient, bits)} in binary` },
          { label: 'Remainder', value: r.remainder, fmt: 'int', hint: `${bin(r.remainder, bits)} in binary` },
          { label: 'Check', value: `${y} × ${r.quotient} + ${r.remainder} = ${y * r.quotient + r.remainder}`, hint: `dividend ${x}` },
          { label: 'Additions and subtractions', value: r.ops, fmt: 'int' },
          restoring
            ? { label: 'Restores (A ← A + M)', value: r.restores, fmt: 'int', hint: 'cycles where A − M was negative' }
            : { label: 'Final correction', value: r.correction ? 'Yes: A was negative, so M was added back' : 'No: A was not negative' },
        ],
        table: { head: ['Step', 'Operation', 'A', 'Q'], rows: r.rows.map((s) => [s.step, s.op, s.a, s.q]), fmt: ['raw', 'raw', 'raw', 'raw'] },
        note: `Unsigned ${bits}-bit division: Q holds the dividend and becomes the quotient, A has ${bits + 1} bits and ends as the remainder.`,
      };
    },
    formula: 'Booth radix-2: look at Q0 Q−1: 10 → A ← A − M, 01 → A ← A + M, 00 or 11 → nothing; then arithmetic shift right (A, Q, Q−1); n cycles.\nRadix-4: look at Q1 Q0 Q−1 → 0, ±M or ±2M, then shift right by two; n ÷ 2 cycles.\nRestoring division: shift (A, Q) left, A ← A − M; if A < 0 restore A and set Q0 = 0, otherwise Q0 = 1.\nNon-restoring: shift left, then A ← A − M if A ≥ 0 or A ← A + M if A < 0; Q0 = 1 when A ≥ 0; at the end add M if A < 0.',
    note: 'Educational model with a fixed register width; the tool reports when an operand does not fit or the product overflows n bits.',
  },
  {
    id: 'dp-classic-problems', name: 'Classic dynamic programming problems', type: 'calc', group: ALGO,
    desc: 'Matrix-chain multiplication, coin change, longest increasing subsequence, rod cutting and subset sum with DP tables and the optimal choice.',
    keywords: ['matrix chain multiplication', 'coin change problem', 'longest increasing subsequence', 'lis', 'rod cutting problem', 'subset sum', 'dynamic programming table', 'optimal parenthesization', 'minimum number of coins', 'daa', 'interview questions', 'knapsack variants'],
    inputs: [
      S('problem', 'Problem', [['chain', 'Matrix chain multiplication'], ['coins-min', 'Coin change: minimum coins'], ['coins-ways', 'Coin change: number of ways'], ['lis', 'Longest increasing subsequence'], ['rod', 'Rod cutting'], ['subset', 'Subset sum']]),
      T('dims', 'Matrix dimensions p0, p1, …, pn', '40, 20, 30, 10, 30', { required: false, maxLength: 200, help: 'Matrix chain: matrix Ai is p(i−1) × p(i); 2 to 16 whole numbers' }),
      T('coins', 'Coin values', '1, 5, 6, 9', { required: false, maxLength: 200, help: 'Coin change: up to 10 different positive whole numbers, each usable any number of times' }),
      I('amount', 'Amount', 11, { min: 0, max: 1000, optional: true, help: 'Coin change' }),
      T('seq', 'Sequence', '10, 22, 9, 33, 21, 50, 41, 60', { required: false, maxLength: 600, help: 'Longest increasing subsequence: up to 60 numbers' }),
      T('prices', 'Prices of lengths 1, 2, …, n', '1, 5, 8, 9, 10, 17, 17, 20', { required: false, maxLength: 400, help: 'Rod cutting: the rod has length n, the number of prices' }),
      T('nums', 'Numbers', '3, 34, 4, 12, 5, 2', { required: false, maxLength: 400, help: 'Subset sum: up to 30 positive whole numbers, each usable once' }),
      I('target', 'Target sum', 9, { min: 0, max: 1000, optional: true, help: 'Subset sum' }),
    ],
    compute({ problem, dims, coins, amount, seq, prices, nums, target }) {
      const raw = (head) => head.map(() => 'raw');
      if (problem === 'chain') {
        const p = parseDims(dims);
        const c = matrixChain(p);
        const idx = Array.from({ length: c.n }, (_, i) => i + 1);
        return {
          rows: [
            { label: 'Minimum scalar multiplications', value: c.cost, fmt: 'int', hint: 'm[1, n] of the table' },
            { label: 'Optimal parenthesisation', value: c.order },
            { label: 'Cost multiplying left to right', value: c.leftToRight, fmt: 'int', hint: '((A1 A2) A3) … An' },
            { label: 'Possible parenthesisations', value: c.orders, fmt: 'int', hint: `Catalan number C(${c.n - 1})` },
            { label: 'Matrices', value: idx.map((i) => `A${i} ${p[i - 1]}×${p[i]}`).join(', ') },
          ],
          table: {
            head: ['i \\ j', ...idx.map(String)],
            rows: idx.map((i) => [String(i), ...idx.map((j) => (j < i ? '' : j === i ? '0' : `${c.m[i][j]} (k=${c.s[i][j]})`))]),
            caption: 'm[i, j]: fewest scalar multiplications for Ai … Aj, with the best split k in brackets',
          },
          note: 'A p × q matrix times a q × r matrix costs p·q·r scalar multiplications. Ties take the smallest split k. The product itself is the same whatever the order.',
        };
      }
      if (problem === 'coins-min' || problem === 'coins-ways') {
        if (amount === null) fail('Enter the amount');
        const c = parseCoins(coins);
        const limit = Math.min(amount + 1, TABLE_ROWS);
        const amounts = Array.from({ length: limit }, (_, a) => a);
        if (problem === 'coins-ways') {
          const w = coinsWays(c, amount);
          const total = w.ways[amount];
          const head = ['Amount', ...c.map((x) => `Coins up to ${x}`)];
          return {
            rows: [
              { label: 'Number of ways', value: total <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(total) : String(total), fmt: 'int', hint: total === 0n ? 'No combination of these coins makes the amount' : `combinations of ${c.join(', ')} that make ${amount}` },
            ],
            table: { head, rows: amounts.map((a) => [String(a), ...w.stages.map((stage) => String(stage[a]))]), fmt: raw(head), caption: 'Ways to make each amount, after each coin is added in turn' },
            note: `Each combination counts once, whatever the order (1 + 5 is the same as 5 + 1); coins are added one at a time, smallest first.${cutNote(amount + 1, 'amounts')}`,
          };
        }
        const r = coinsMin(c, amount);
        const best = r.min[amount];
        const greedy = greedyCoins(c, amount);
        const head = ['Amount', 'Fewest coins', 'Last coin', 'Previous amount'];
        return {
          rows: Number.isFinite(best) ? [
            { label: 'Minimum number of coins', value: best, fmt: 'int' },
            { label: 'Coins used', value: r.used.join(' + ') || 'none' },
            { label: 'Greedy, largest coin first', value: greedy ? `${greedy.length} coin${greedy.length === 1 ? '' : 's'}: ${greedy.join(' + ') || 'none'}` : 'Gets stuck', hint: greedy ? (greedy.length === best ? 'Same as the optimum here' : 'Worse than the optimum') : 'It cannot reach the amount, but the DP does' },
          ] : [{ label: 'Minimum number of coins', value: 'Not possible', hint: `No combination of these coins makes ${amount}` }],
          table: { head, rows: amounts.map((a) => [a, Number.isFinite(r.min[a]) ? r.min[a] : '–', r.last[a] || '–', r.last[a] ? a - r.last[a] : '–']), fmt: raw(head), caption: 'min[a] = 1 + min(min[a − c]) over the coins c that fit' },
          note: `Each coin can be used any number of times. Greedy is optimal only for some coin systems.${cutNote(amount + 1, 'amounts')}`,
        };
      }
      if (problem === 'lis') {
        const a = parseSequence(seq);
        const r = lis(a);
        const head = ['Index', 'Value', 'LIS ending here', 'Previous index'];
        return {
          rows: [
            { label: 'Length of the longest increasing subsequence', value: r.best, fmt: 'int' },
            { label: 'One longest increasing subsequence', value: r.chain.map((i) => a[i]).join(', ') },
            { label: 'Number of longest increasing subsequences', value: r.total, fmt: 'int', hint: 'counted by position' },
          ],
          table: { head, rows: a.map((x, i) => [i + 1, x, r.len[i], r.prev[i] < 0 ? '–' : r.prev[i] + 1]), fmt: raw(head), caption: 'L[i] = 1 + max L[j] over j < i with a[j] < a[i]' },
          note: 'Strictly increasing; the elements need not be next to each other. When several longest subsequences exist, the one whose last element comes first is shown.',
        };
      }
      if (problem === 'rod') {
        const price = parsePrices(prices);
        const n = price.length;
        const r = rodCutting(price);
        const head = ['Length', 'Price', 'Best revenue', 'First piece', 'Cuts'];
        return {
          rows: [
            { label: 'Maximum revenue', value: sig(r.r[n], 12), hint: `rod of length ${n}` },
            { label: 'Pieces', value: r.cuts(n).join(' + '), hint: r.cuts(n).length === 1 ? 'Sold uncut' : `${r.cuts(n).length - 1} cut${r.cuts(n).length === 2 ? '' : 's'}` },
            { label: 'Revenue without cutting', value: price[n - 1] },
          ],
          table: { head, rows: price.map((x, i) => [i + 1, x, sig(r.r[i + 1], 12), r.first[i + 1], r.cuts(i + 1).join(' + ')]), fmt: raw(head), caption: 'r[i] = max over k of p[k] + r[i − k]' },
          note: 'Pieces of any length 1 to n can be sold, each length as often as you like, and cutting is free. When pieces tie, the shortest first piece is shown.',
        };
      }
      if (target === null) fail('Enter the target sum');
      const x = parseNumbers(nums);
      const s = subsetSum(x, target);
      const found = s.count[target] > 0;
      const limit = Math.min(target + 1, TABLE_ROWS);
      const head = ['Sum', 'Reachable', 'Subsets', 'First reached by adding'];
      return {
        rows: [
          { label: 'A subset adds up to the target', value: found ? 'Yes' : 'No' },
          { label: 'One such subset', value: found ? s.subset.join(' + ') || 'the empty set' : 'none' },
          { label: 'Number of such subsets', value: s.count[target], fmt: 'int', hint: 'counted by position' },
        ],
        table: {
          head,
          rows: Array.from({ length: limit }, (_, t) => [t, s.count[t] ? 'Yes' : 'No', s.count[t], s.first[t] < 0 ? (t === 0 ? 'nothing' : '–') : `${x[s.first[t]]} (from ${t - x[s.first[t]]})`]),
          fmt: raw(head),
          caption: 'reach[s] = reach[s] or reach[s − x] for each number x in turn',
        },
        note: `Each number is used at most once. Numbers larger than the target never help.${cutNote(target + 1, 'sums')}`,
      };
    },
    formula: 'Matrix chain: m[i,j] = min over i ≤ k < j of m[i,k] + m[k+1,j] + p(i−1)·p(k)·p(j).\nFewest coins: min[0] = 0 and min[a] = 1 + min of min[a − c] over coins c ≤ a.\nNumber of ways: ways[0] = 1; for each coin c in turn, ways[a] += ways[a − c] (coins outermost, so order is ignored).\nLongest increasing subsequence: L[i] = 1 + max L[j] over j < i with a[j] < a[i].\nRod cutting: r[i] = max over 1 ≤ k ≤ i of p[k] + r[i − k].\nSubset sum: reach[0] = true; for each number x, reach[s] = reach[s] or reach[s − x], with s running from the target down to x.',
  },
      {
        id: 'big-o-cheat-sheet', name: 'Big-O complexity cheat sheet', type: 'table', group: ALGO,
        desc: 'Best, average and worst time plus space complexity of common sorting, searching, data-structure, graph, string and DP algorithms.',
        keywords: ['big o cheat sheet', 'time complexity table', 'sorting algorithms complexity', 'data structure complexity', 'space complexity', 'best average worst case', 'algorithm complexity chart', 'dsa notes', 'interview preparation', 'gate cs', 'o(n log n)', 'big oh notation'],
        head: BIGO_HEAD,
        rows: BIGO_ROWS,
        note: 'Textbook cases only: no constant factors, caches or hardware effects. Times are O(…) bounds, and Θ(…) for the recurrences. A dash means no best case is usually quoted. Space is the extra memory of an algorithm or the storage of a data structure. n = input size, V and E = vertices and edges, m and n = pattern and text lengths, k = key range, d = digits, b = base, σ = alphabet size, α = load factor (hash tables) or the inverse Ackermann function (union–find).',
        formula: 'Master theorem, T(n) = aT(n/b) + f(n), compare f(n) with n^(log_b a):\nf(n) smaller by a polynomial factor → Θ(n^(log_b a)); the same order → Θ(n^(log_b a) log n); larger by a polynomial factor (with a·f(n/b) ≤ c·f(n), c < 1) → Θ(f(n)).',
      },
];
