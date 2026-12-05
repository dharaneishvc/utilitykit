// Operating-system algorithms: CPU scheduling, page replacement, disk scheduling, Banker's, memory fits. Pure.

import { fail } from '../core/kit.js';
import { lines, checkName } from './cs-parse.js';

/** Processes "name arrival burst [priority]", one per line. */
export function parseProcesses(text, { needPriority = false, max = 20 } = {}) {
  const ps = lines(text).map((l, i) => {
    const where = `Line ${i + 1}`;
    const t = l.split(/[\s,]+/).filter(Boolean);
    if (t.length < 3 || t.length > 4) fail(`${where}: enter "name arrival burst" (priority optional 4th)`);
    const num = (s, what, lo, hi) => {
      const n = Number(s);
      if (!Number.isInteger(n) || n < lo || n > hi) fail(`${where}: ${what} must be a whole number from ${lo} to ${hi}`);
      return n;
    };
    return {
      name: checkName(t[0], where),
      at: num(t[1], 'arrival time', 0, 10000),
      bt: num(t[2], 'burst time', 1, 1000),
      pr: t[3] == null ? null : num(t[3], 'priority', -1000, 1000),
    };
  });
  if (!ps.length) fail('Enter at least one process, e.g. "P1 0 5"');
  if (ps.length > max) fail(`At most ${max} processes`);
  const names = new Set(ps.map((p) => p.name));
  if (names.size !== ps.length) fail('Process names must be unique');
  if (needPriority && ps.some((p) => p.pr == null)) fail('Priority scheduling needs a 4th column (priority) on every line');
  return ps;
}

const lexLess = (a, b) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
};

/**
 * Simulate CPU scheduling. algo: fcfs | sjf | srtf | prio-np | prio-p | rr.
 * Returns { gantt: [{ name, start, end }], stats: [{ ct, tat, wt, rt }] } in input order.
 */
export function schedule(ps, algo, { quantum = 2, highFirst = false } = {}) {
  const n = ps.length;
  const rem = ps.map((p) => p.bt);
  const done = Array(n).fill(false);
  const first = Array(n).fill(null);
  const ct = Array(n).fill(0);
  const gantt = [];
  const push = (name, s, e) => {
    const last = gantt[gantt.length - 1];
    if (last && last.name === name && last.end === s) last.end = e;
    else gantt.push({ name, start: s, end: e });
  };
  const prio = (i) => (highFirst ? ps[i].pr : -ps[i].pr);
  const keys = {
    fcfs: (i) => [ps[i].at, i],
    sjf: (i) => [ps[i].bt, ps[i].at, i],
    srtf: (i) => [rem[i], ps[i].at, i],
    'prio-np': (i) => [prio(i), ps[i].at, i],
    'prio-p': (i) => [prio(i), ps[i].at, i],
  };
  let t = 0;
  let left = n;
  const nextArrival = (after) => {
    let m = Infinity;
    for (let i = 0; i < n; i++) if (!done[i] && ps[i].at > after && ps[i].at < m) m = ps[i].at;
    return m;
  };
  const exec = (i, run) => {
    if (first[i] == null) first[i] = t;
    push(ps[i].name, t, t + run);
    t += run;
    rem[i] -= run;
    if (!rem[i]) {
      done[i] = true;
      ct[i] = t;
      left--;
    }
  };

  if (algo === 'rr') {
    const order = ps.map((_, i) => i).sort((a, b) => ps[a].at - ps[b].at || a - b);
    const q = [];
    let k = 0;
    const admit = () => { while (k < n && ps[order[k]].at <= t) q.push(order[k++]); };
    admit();
    while (left) {
      if (!q.length) {
        const nt = ps[order[k]].at;
        push('Idle', t, nt);
        t = nt;
        admit();
        continue;
      }
      const i = q.shift();
      exec(i, Math.min(quantum, rem[i]));
      admit();
      if (!done[i]) q.push(i);
    }
  } else {
    const key = keys[algo] || keys.fcfs;
    const preemptive = algo === 'srtf' || algo === 'prio-p';
    while (left) {
      let best = -1;
      for (let i = 0; i < n; i++) {
        if (done[i] || ps[i].at > t) continue;
        if (best < 0 || lexLess(key(i), key(best))) best = i;
      }
      if (best < 0) {
        const nt = nextArrival(t);
        push('Idle', t, nt);
        t = nt;
        continue;
      }
      exec(best, preemptive ? Math.min(rem[best], nextArrival(t) - t) : rem[best]);
    }
  }
  const stats = ps.map((p, i) => ({ ct: ct[i], tat: ct[i] - p.at, wt: ct[i] - p.at - p.bt, rt: first[i] - p.at }));
  return { gantt, stats };
}

/**
 * Page replacement. algo: fifo | lru | optimal | lfu.
 * Returns { faults, steps: [{ page, frames: [..], hit, victim }] }.
 */
export function pageReplace(refs, frames, algo) {
  const slots = Array(frames).fill(null);
  const loaded = new Map();
  const used = new Map();
  const freq = new Map();
  let faults = 0;
  const steps = refs.map((p, t) => {
    let victim = null;
    const hit = slots.includes(p);
    if (hit) {
      used.set(p, t);
      freq.set(p, freq.get(p) + 1);
    } else {
      faults++;
      let s = slots.indexOf(null);
      if (s < 0) {
        const nextUse = (x) => {
          const k = refs.indexOf(x, t + 1);
          return k < 0 ? Infinity : k;
        };
        const score = {
          fifo: (x) => [loaded.get(x)],
          lru: (x) => [used.get(x)],
          optimal: (x) => [-nextUse(x), loaded.get(x)],
          lfu: (x) => [freq.get(x), loaded.get(x)],
        }[algo];
        victim = slots.reduce((a, b) => (lexLess(score(b), score(a)) ? b : a));
        s = slots.indexOf(victim);
      }
      slots[s] = p;
      loaded.set(p, t);
      used.set(p, t);
      freq.set(p, 1);
    }
    return { page: p, frames: slots.slice(), hit, victim };
  });
  return { faults, steps };
}

/**
 * Disk scheduling. algo: fcfs | sstf | scan | cscan | look | clook; dir: 'up' | 'down'.
 * Returns { order (requests served), path: [{ from, to, jump }], total }.
 */
export function diskSchedule(reqs, head, size, algo, dir = 'up', countJump = true) {
  const path = [];
  let cur = head;
  const go = (to, jump = false) => {
    if (to !== cur || !jump) path.push({ from: cur, to, jump });
    cur = to;
  };
  const order = [];
  const serve = (r) => { go(r); order.push(r); };
  if (algo === 'fcfs') reqs.forEach(serve);
  else if (algo === 'sstf') {
    const pending = reqs.slice();
    while (pending.length) {
      let bi = 0;
      for (let i = 1; i < pending.length; i++) if (Math.abs(pending[i] - cur) < Math.abs(pending[bi] - cur)) bi = i;
      serve(pending.splice(bi, 1)[0]);
    }
  } else {
    const up = dir === 'up';
    const asc = reqs.slice().sort((a, b) => a - b);
    const ahead = up ? asc.filter((r) => r >= head) : asc.filter((r) => r <= head).reverse();
    const behind = up ? asc.filter((r) => r < head) : asc.filter((r) => r > head);
    const end = up ? size - 1 : 0;
    const other = up ? 0 : size - 1;
    ahead.forEach(serve);
    if (behind.length) {
      if (algo === 'scan') {
        go(end);
        (up ? behind.reverse() : behind).forEach(serve);
      } else if (algo === 'look') (up ? behind.reverse() : behind).forEach(serve);
      else if (algo === 'cscan') {
        go(end);
        go(other, true);
        (up ? behind : behind.reverse()).forEach(serve);
      } else {
        const seq = up ? behind : behind.reverse();
        go(seq[0], true);
        order.push(seq[0]);
        seq.slice(1).forEach(serve);
      }
    }
  }
  const total = path.reduce((a, s) => a + (s.jump && !countJump ? 0 : Math.abs(s.to - s.from)), 0);
  return { order, path, total };
}

/** Banker's safety algorithm (scans P0…Pn-1 in repeated passes). */
export function bankersSafety(alloc, need, avail) {
  const n = alloc.length;
  const work = avail.slice();
  const finish = Array(n).fill(false);
  const seq = [];
  const steps = [];
  let progress = true;
  while (progress) {
    progress = false;
    for (let i = 0; i < n; i++) {
      if (finish[i] || need[i].some((x, j) => x > work[j])) continue;
      const before = work.slice();
      alloc[i].forEach((x, j) => { work[j] += x; });
      finish[i] = true;
      seq.push(i);
      steps.push({ i, before, after: work.slice() });
      progress = true;
    }
  }
  return { safe: finish.every(Boolean), seq, steps, finish };
}

/**
 * Contiguous memory allocation. strategy: first | best | worst | next.
 * variable=true splits holes (dynamic partitions); false = one process per fixed partition.
 */
export function allocateMemory(blocks, procs, strategy, variable = true) {
  const holes = blocks.map((size) => ({ size, free: size, used: false }));
  let last = 0;
  const rows = procs.map((s) => {
    const fits = (h) => (variable ? h.free >= s : !h.used && h.size >= s);
    const m = holes.length;
    let pick = -1;
    const scan = strategy === 'next' ? Array.from({ length: m }, (_, k) => (last + k) % m) : holes.map((_, k) => k);
    for (const k of scan) {
      if (!fits(holes[k])) continue;
      if (pick < 0) pick = k;
      else if (strategy === 'best' && holes[k].free < holes[pick].free) pick = k;
      else if (strategy === 'worst' && holes[k].free > holes[pick].free) pick = k;
      if (pick >= 0 && (strategy === 'first' || strategy === 'next')) break;
    }
    if (pick < 0) return { s, block: null };
    const h = holes[pick];
    const before = h.free;
    h.free = (variable ? h.free : h.size) - s;
    h.used = true;
    last = pick;
    return { s, block: pick, before, after: h.free };
  });
  return { rows, holes };
}
