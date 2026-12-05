// Network calculations: ARQ efficiency, subnet splitting and summarising, transfer time, TCP congestion window and RTO. Pure.

import { fail, UserError, round, parseList } from '../core/kit.js';
import { lines } from './cs-parse.js';
import { parseCidr, subnet, prefixMask } from './cs-net.js';

export const ceilLog2 = (x) => {
  let b = 0;
  while (2 ** b < x) b++;
  return b;
};

/* ---------- Stop-and-wait, Go-Back-N and Selective Repeat ---------- */

export const ARQ = {
  sw: 'Stop-and-wait',
  gbn: 'Go-Back-N',
  sr: 'Selective Repeat',
};

/** Timing of one frame: Tt = L / R, cycle = Tt + 2·Tp + Tack, pipe = cycle / Tt (all times in seconds). */
export function arqTiming({ frame, rate, tp, ack }) {
  const bps = rate * 1e6;
  const tt = (frame * 8) / bps;
  const tpS = tp / 1000;
  const tack = (ack * 8) / bps;
  const cycle = tt + 2 * tpS + tack;
  return { bps, tt, tp: tpS, tack, a: tpS / tt, cycle, pipe: cycle / tt };
}

/** Largest window the k-bit sequence field allows (Go-Back-N: 2^k − 1, Selective Repeat: 2^(k−1)). */
export const maxWindow = (proto, k) => (proto === 'sw' ? 1 : proto === 'gbn' ? 2 ** k - 1 : 2 ** (k - 1));

/** Fewest sequence-number bits that allow window n. */
export const minSeqBits = (proto, n) => (proto === 'sw' ? 1 : Math.max(1, ceilLog2(proto === 'gbn' ? n + 1 : 2 * n)));

/** Steady-state utilisation for window n, pipe size W* = cycle ÷ Tt and frame-loss probability q (textbook model). */
export function arqEfficiency(proto, n, pipe, q) {
  if (proto === 'sw') return (1 - q) / pipe;
  if (proto === 'gbn') return n >= pipe ? (1 - q) / (1 + (pipe - 1) * q) : (n * (1 - q)) / (pipe * (1 - q + n * q));
  return (1 - q) * Math.min(1, n / pipe);
}

/* ---------- Subnets ---------- */

const atLine = (i, fn) => {
  try {
    return fn();
  } catch (e) {
    if (e instanceof UserError) fail(`Line ${i + 1}: ${e.message}`);
    throw e;
  }
};

/** Split a network into `count` equal subnets or into subnets of `hosts` usable addresses. Lists at most `cap` subnets. */
export function splitNetwork(text, { count = null, hosts = null }, cap = 200) {
  const { ip, prefix } = parseCidr(text);
  const parent = subnet(ip, prefix);
  const newPrefix = count != null ? prefix + ceilLog2(count) : 32 - ceilLog2(hosts + 2);
  if (newPrefix > 32) fail(`A /${prefix} network cannot be split into ${count} subnets (that would need a /${newPrefix} prefix)`);
  if (newPrefix < prefix) fail(`${hosts} usable hosts need a /${newPrefix} block, which is bigger than the /${prefix} network`);
  const total = 2 ** (newPrefix - prefix);
  const size = 2 ** (32 - newPrefix);
  const subnets = Array.from({ length: Math.min(total, cap) }, (_, i) => subnet(parent.net + i * size, newPrefix));
  return { parent, given: ip, prefix, newPrefix, borrowed: newPrefix - prefix, total, size, subnets, spare: count != null ? total - count : 0 };
}

/** Smallest single prefix covering every listed network, and how exactly it fits them. */
export function summariseNetworks(text, { min = 2, max = 64 } = {}) {
  const ls = lines(text);
  if (ls.length < min) fail(`Enter at least ${min} networks, one per line`);
  if (ls.length > max) fail(`At most ${max} networks`);
  const blocks = ls.map((l, i) => {
    const { ip, prefix } = atLine(i, () => parseCidr(l));
    return { prefix, ...subnet(ip, prefix) };
  });
  const lo = Math.min(...blocks.map((b) => b.net));
  const hi = Math.max(...blocks.map((b) => b.bcast));
  const prefix = Math.clz32((lo ^ hi) >>> 0);
  let listed = 0;
  let end = -1;
  for (const b of [...blocks].sort((x, y) => x.net - y.net)) {
    if (b.bcast > end) listed += b.bcast - Math.max(b.net, end + 1) + 1;
    end = Math.max(end, b.bcast);
  }
  const covered = 2 ** (32 - prefix);
  const sum = blocks.reduce((a, b) => a + b.size, 0);
  return { blocks, summary: subnet(lo, prefix), prefix, covered, listed, wasted: covered - listed, exact: covered === listed, overlap: sum > listed };
}

/** IP-in-network test with the AND working. */
export function membership(netText, ip) {
  const { ip: net, prefix } = parseCidr(netText);
  const s = subnet(net, prefix);
  const masked = (ip & prefixMask(prefix)) >>> 0;
  return { subnet: s, prefix, inside: masked === s.net, masked, offset: ip - s.net };
}

/* ---------- Transfer time ---------- */

export const SIZE_UNITS = { kB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12, KiB: 2 ** 10, MiB: 2 ** 20, GiB: 2 ** 30, TiB: 2 ** 40 };
export const SPEED_UNITS = { 'kbit/s': 1e3, 'Mbit/s': 1e6, 'Gbit/s': 1e9, 'kB/s': 8e3, 'MB/s': 8e6, 'GB/s': 8e9 };

/** "12 min 38 s", "3 d 4 h 5 min", "0.5 s" or "2.4 years". */
export function durationText(sec) {
  if (sec < 1e-3) return `${round(sec * 1e6, 3)} µs`;
  if (sec < 1) return `${round(sec * 1e3, 3)} ms`;
  if (sec < 60) return `${round(sec, 2)} s`;
  if (sec >= 365.25 * 86400) return `${round(sec / (365.25 * 86400), 2)} years`;
  const t = Math.round(sec);
  const parts = [[Math.floor(t / 86400), 'd'], [Math.floor((t % 86400) / 3600), 'h'], [Math.floor((t % 3600) / 60), 'min'], [t % 60, 's']];
  return parts.filter(([v]) => v).map(([v, u]) => `${v} ${u}`).join(' ');
}

/** h:mm:ss, with a day count when needed. */
export function clockText(sec) {
  const t = Math.round(sec);
  const p = (n) => String(n).padStart(2, '0');
  const d = Math.floor(t / 86400);
  const hms = `${Math.floor((t % 86400) / 3600)}:${p(Math.floor((t % 3600) / 60))}:${p(t % 60)}`;
  return d ? `${d} d ${hms}` : hms;
}

/* ---------- TCP congestion control ---------- */

const EVENTS = [[/^(?:3dup|3dupacks?|dup|dupacks?|triple|tripledup)$/i, 'dup'], [/^(?:timeout|to|rto)$/i, 'timeout']];

/** "9:3dup, 15:timeout" → Map(round → 'dup' | 'timeout'). */
export function parseLosses(text, rounds) {
  const out = new Map();
  for (const tok of String(text ?? '').replace(/\s*:\s*/g, ':').split(/[\s,;]+/).filter(Boolean)) {
    const m = /^(\d{1,6}):(.+)$/.exec(tok);
    const kind = m && EVENTS.find(([re]) => re.test(m[2]))?.[1];
    if (!kind) fail(`Loss "${tok.slice(0, 20)}": write round:event, for example 9:3dup or 15:timeout`);
    const t = Number(m[1]);
    if (t < 1 || t > rounds) fail(`Loss at round ${t} is outside rounds 1 to ${rounds}`);
    if (out.has(t)) fail(`Round ${t} has two loss events; give each round at most one`);
    out.set(t, kind);
  }
  return out;
}

/** One row per round trip. A loss in round t changes the window used in round t + 1. */
export function tcpTrace({ variant, cwnd0, ssthresh, rwnd, rounds, losses }) {
  const rows = [];
  let cwnd = cwnd0;
  let ss = ssthresh;
  let recovering = false;
  for (let t = 1; t <= rounds; t++) {
    const sent = rwnd ? Math.min(cwnd, rwnd) : cwnd;
    const phase = recovering ? 'Fast recovery' : cwnd < ss ? 'Slow start' : 'Congestion avoidance';
    const loss = losses.get(t);
    const row = { t, cwnd, ssthresh: ss, phase, sent, event: '' };
    rows.push(row);
    recovering = false;
    if (!loss) {
      cwnd = cwnd < ss ? Math.min(2 * cwnd, ss) : cwnd + 1;
      continue;
    }
    ss = Math.max(Math.floor(sent / 2), 2);
    const fast = loss === 'dup' && variant === 'reno';
    cwnd = fast ? ss : 1;
    recovering = fast;
    row.event = `${loss === 'dup' ? 'Triple duplicate ACK' : 'Timeout'}: ssthresh → ${ss}, cwnd → ${cwnd}`;
  }
  return rows;
}

/** RFC 6298 smoothed RTT, variation and timeout after each sample. */
export function rtoTrace(samples, alpha, beta) {
  let srtt = null;
  let rttvar = null;
  return samples.map((r) => {
    if (srtt == null) {
      srtt = r;
      rttvar = r / 2;
    } else {
      rttvar = (1 - beta) * rttvar + beta * Math.abs(srtt - r);
      srtt = (1 - alpha) * srtt + alpha * r;
    }
    return { r, srtt, rttvar, rto: srtt + 4 * rttvar };
  });
}

export function parseSamples(text, max = 50) {
  if (!String(text ?? '').trim()) return [];
  const xs = parseList(text, { label: 'RTT samples' });
  if (xs.length > max) fail(`RTT samples: enter at most ${max} values`);
  if (xs.some((x) => !(x > 0) || x > 1e9)) fail('RTT samples must be positive numbers in milliseconds');
  return xs;
}
