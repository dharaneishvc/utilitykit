// Voting methods on ranked ballots: plurality, two-round runoff, instant runoff (IRV), Borda, Condorcet, Copeland and approval.

import { fail } from '../core/kit.js';
import { parseNumber } from '../core/expr.js';
import { fmt } from '../core/format.js';
import { plural, andList } from './humanities-text.js';

export const MAX_CANDIDATES = 12;
export const MAX_LINES = 50;
const MAX_COUNT = 1e9;
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const range = (n) => Array.from({ length: n }, (_, i) => i);
const leaders = (values, ids = range(values.length)) => {
  const top = Math.max(...ids.map((i) => values[i]));
  return ids.filter((i) => values[i] === top);
};
const byValue = (values) => range(values.length).sort((a, b) => values[b] - values[a] || a - b);

/** Lines "count: A > B > C" (count optional, partial rankings allowed) into { names, ballots: [{ count, rank }] }. */
export function parseBallots(text) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) fail('Enter the ballots, one group per line, such as "42: A > B > C".');
  if (lines.length > MAX_LINES) fail(`Enter at most ${MAX_LINES} ballot lines.`);
  const names = [];
  const ballots = lines.map((line, i) => {
    const m = /^([\d.,_]+)\s*[:×*]\s*(.*)$/.exec(line);
    const count = m ? parseNumber(m[1]) : 1;
    if (!(Number.isInteger(count) && count >= 1 && count <= MAX_COUNT)) fail(`Line ${i + 1}: the number of voters must be a whole number from 1 to ${MAX_COUNT}.`);
    const rank = (m ? m[2] : line).split('>').map((s) => {
      const name = s.trim().replace(/\s+/g, ' ');
      if (!name) fail(`Line ${i + 1}: a candidate name is missing next to ">".`);
      if (/[,;=:]/.test(name) || name.length > 40) fail(`Line ${i + 1}: write "voters: A > B > C", separating the candidates with ">" only; names have no commas or colons and at most 40 characters.`);
      let k = names.indexOf(name);
      if (k < 0) k = names.push(name) - 1;
      if (names.length > MAX_CANDIDATES) fail(`Enter at most ${MAX_CANDIDATES} candidates.`);
      return k;
    });
    if (new Set(rank).size < rank.length) fail(`Line ${i + 1}: a candidate appears twice on one ballot.`);
    return { count, rank };
  });
  if (names.length < 2) fail('Enter at least two different candidates.');
  return { names, ballots };
}

/** M[i][j] = voters who rank i above j; a ranked candidate beats every unranked one, and two unranked ones tie. */
export function pairwise(ballots, n) {
  const M = range(n).map(() => Array(n).fill(0));
  for (const { count, rank } of ballots) {
    const pos = Array(n).fill(n);
    rank.forEach((c, i) => { pos[c] = i; });
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (pos[i] < pos[j]) M[i][j] += count;
  }
  return M;
}

export function plurality(ballots, n) {
  const counts = Array(n).fill(0);
  for (const { count, rank } of ballots) counts[rank[0]] += count;
  return { counts, winners: leaders(counts) };
}

/** Head-to-head between a and b: { pair, votes: [for a, for b], winners }. */
function duel(M, [a, b]) {
  return { pair: [a, b], votes: [M[a][b], M[b][a]], winners: M[a][b] === M[b][a] ? [a, b] : [M[a][b] > M[b][a] ? a : b] };
}

/** Two rounds: a first-round majority wins outright, otherwise the top two meet. A tie for a runoff place gives several duels. */
export function runoff(ballots, n, M) {
  const { counts } = plurality(ballots, n);
  const order = byValue(counts);
  if (counts[order[0]] * 2 > sum(counts)) return { counts, outright: true, winners: [order[0]], duels: [] };
  const lead = leaders(counts);
  const pairs = lead.length === 1
    ? order.filter((c) => counts[c] === counts[order[1]]).map((c) => [order[0], c])
    : lead.flatMap((a, i) => lead.slice(i + 1).map((b) => [a, b]));
  const duels = pairs.map((p) => duel(M, p));
  return { counts, outright: false, duels, winners: [...new Set(duels.flatMap((d) => d.winners))].sort((a, b) => a - b) };
}

/** Instant runoff: drop the candidate with the fewest first preferences until one has more than half of the live ballots. */
export function irv(ballots, n) {
  const active = new Set(range(n));
  const rounds = [];
  const ties = [];
  for (;;) {
    const counts = Array(n).fill(0);
    for (const { count, rank } of ballots) {
      const c = rank.find((x) => active.has(x));
      if (c !== undefined) counts[c] += count;
    }
    const live = [...active];
    const round = { counts: live.map((c) => [c, counts[c]]) };
    rounds.push(round);
    const top = leaders(counts, live);
    if (counts[top[0]] * 2 > sum(live.map((c) => counts[c])) || live.length === 1) return { rounds, ties, winners: top, final: round.counts };
    const fewest = Math.min(...live.map((c) => counts[c]));
    const low = live.filter((c) => counts[c] === fewest);
    if (low.length === live.length) return { rounds, ties, winners: live, final: round.counts };
    // Ties for elimination: the fewer votes in the latest earlier round where they differed, then the last listed.
    let pool = low;
    for (let r = rounds.length - 2; r >= 0 && pool.length > 1; r--) {
      const before = (c) => rounds[r].counts.find(([k]) => k === c)[1];
      const least = Math.min(...pool.map(before));
      pool = pool.filter((c) => before(c) === least);
    }
    round.out = pool.at(-1);
    if (low.length > 1) ties.push({ round: rounds.length, names: low, out: round.out, byEarlierRound: pool.length === 1 });
    active.delete(round.out);
  }
}

/** Borda points n−1 … 0 by rank; unranked candidates share the points left over equally. */
export function borda(ballots, n) {
  const points = Array(n).fill(0);
  for (const { count, rank } of ballots) {
    rank.forEach((c, i) => { points[c] += count * (n - 1 - i); });
    for (const c of range(n)) if (!rank.includes(c)) points[c] += (count * (n - rank.length - 1)) / 2;
  }
  return { points, winners: leaders(points) };
}

/** Pairwise wins minus losses (a tie counts 0), and the Condorcet winner if one candidate beats every rival. */
export function copeland(M) {
  const n = M.length;
  const others = (i) => range(n).filter((j) => j !== i);
  const scores = range(n).map((i) => sum(others(i).map((j) => Math.sign(M[i][j] - M[j][i]))));
  return { scores, winners: leaders(scores), condorcet: range(n).find((i) => others(i).every((j) => M[i][j] > M[j][i])) };
}

/** Each voter approves their top k ranked candidates. */
export function approval(ballots, n, k) {
  const counts = Array(n).fill(0);
  for (const { count, rank } of ballots) for (const c of rank.slice(0, k)) counts[c] += count;
  return { counts, winners: leaders(counts) };
}

const signed = (x) => (x > 0 ? `+${x}` : x < 0 ? `−${-x}` : '0');

/** Everything the tool shows: one row per method and the pairwise table with Copeland scores. */
export function votingReport(text, k) {
  const { names, ballots } = parseBallots(text);
  const n = names.length;
  if (k >= n) fail(`With ${n} candidates, each voter can approve 1 to ${n - 1} of them.`);
  const total = sum(ballots.map((b) => b.count));
  const M = pairwise(ballots, n);
  const pl = plurality(ballots, n);
  const ro = runoff(ballots, n, M);
  const ir = irv(ballots, n);
  const bo = borda(ballots, n);
  const co = copeland(M);
  const ap = approval(ballots, n, k);

  const and = (ids) => andList(ids.map((i) => names[i]));
  const win = (ids, detail) => (ids.length === 1 ? `${and(ids)} (${detail})` : `Tie: ${and(ids)} (${detail})`);
  const listed = (values) => byValue(values).map((i) => `${names[i]} ${fmt(values[i])}`).join(' · ');
  // A decisive duel reads "58–42 over A" (short: the winner is named elsewhere); otherwise both names are given.
  const duelText = ({ pair: [a, b], votes: [va, vb] }, short) => {
    const [w, l, vw, vl] = va >= vb ? [a, b, va, vb] : [b, a, vb, va];
    if (va === vb) return `${names[a]} and ${names[b]} tied ${fmt(va)}–${fmt(vb)}`;
    return short ? `${fmt(vw)}–${fmt(vl)} over ${names[l]}` : `${names[w]} ${fmt(vw)}–${fmt(vl)} over ${names[l]}`;
  };
  const lastRound = byValue(ir.final.map(([, v]) => v)).map((i) => ir.final[i]);
  const irvDetail = ir.winners.length > 1 ? 'tied in the last round' : lastRound.length === 1 ? 'last candidate standing'
    : lastRound.length === 2 ? `${fmt(lastRound[0][1])}–${fmt(lastRound[1][1])} over ${names[lastRound[1][0]]}` : `${fmt(lastRound[0][1])} of ${fmt(sum(lastRound.map(([, v]) => v)))} continuing ballots`;
  const roundNote = (t) => ` (tied for fewest with ${and(t.names.filter((c) => c !== t.out))}; ${t.byEarlierRound ? 'fewer votes in an earlier round' : 'last listed'})`;
  const roundsText = ir.rounds.map((r, i) => {
    const tie = ir.ties.find((t) => t.round === i + 1);
    return `Round ${i + 1}: ${r.counts.map(([c, v]) => `${names[c]} ${fmt(v)}`).join(', ')}${r.out == null ? '' : ` → ${names[r.out]} out${tie ? roundNote(tie) : ''}`}`;
  }).join(' · ');
  const runoffValue = ro.outright ? `${names[ro.winners[0]]} (first-round majority, no runoff needed)`
    : ro.duels.length === 1 ? win(ro.winners, duelText(ro.duels[0], true))
      : `${ro.winners.length === 1 ? and(ro.winners) : `Undecided: ${and(ro.winners)}`} (tie for a runoff place: ${ro.duels.map((d) => duelText(d)).join('; ')})`;
  const winners = [...new Set([pl.winners, ro.winners, ir.winners, bo.winners, co.winners, ap.winners, co.condorcet == null ? [] : [co.condorcet]].flat())].sort((a, b) => a - b);

  const rows = [
    {
      label: 'Winners under the rules', hint: `${plural(total, 'voter')}, ${n} candidates`,
      value: winners.length === 1 ? `${names[winners[0]]} wins under every rule` : `${winners.length} different winners: ${and(winners)}`,
    },
    { label: 'Plurality (most first preferences)', value: win(pl.winners, fmt(pl.counts[pl.winners[0]])), hint: listed(pl.counts) },
    { label: 'Two-round runoff', value: runoffValue, hint: `First round: ${listed(pl.counts)}` },
    { label: 'Instant runoff (IRV, ranked choice)', value: win(ir.winners, irvDetail), hint: roundsText },
    { label: 'Borda count', value: win(bo.winners, plural(bo.points[bo.winners[0]], 'point')), hint: listed(bo.points) },
    {
      label: 'Condorcet winner', hint: 'Beats every rival head to head',
      value: co.condorcet == null ? 'None: no candidate beats every rival' : `${names[co.condorcet]} (beats ${range(n).filter((j) => j !== co.condorcet).map((j) => `${names[j]} ${fmt(M[co.condorcet][j])}–${fmt(M[j][co.condorcet])}`).join(', ')})`,
    },
    { label: 'Copeland (wins minus losses)', value: win(co.winners, signed(co.scores[co.winners[0]])), hint: byValue(co.scores).map((i) => `${names[i]} ${signed(co.scores[i])}`).join(' · ') },
    { label: `Approval (top ${k} choice${k === 1 ? '' : 's'})`, value: win(ap.winners, plural(ap.counts[ap.winners[0]], 'approval')), hint: listed(ap.counts) },
  ];
  const order = byValue(co.scores);
  return {
    rows,
    table: {
      caption: 'Head to head: voters who prefer the row candidate to the column candidate',
      head: ['Candidate', ...order.map((j) => names[j]), 'Copeland score'],
      rows: order.map((i) => [names[i], ...order.map((j) => (i === j ? '—' : M[i][j])), co.scores[i]]),
    },
  };
}
