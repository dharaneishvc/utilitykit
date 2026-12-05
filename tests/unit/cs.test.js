import test from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run } from '../../site/src/core/engine.js';
import { decodeFloat, floatBits, hammingEncode, hammingDecode, mod2Divide } from '../../site/src/lib/cs-data.js';
import { schedule, pageReplace, diskSchedule, bankersSafety, allocateMemory } from '../../site/src/lib/cs-os.js';
import { parseCidr, subnet, vlsm, ipScope } from '../../site/src/lib/cs-net.js';
import { dijkstra, lcs, catalan, hashInsert } from '../../site/src/lib/cs-algo.js';
import { parseRelation, closure, candidateKeys, normalForm } from '../../site/src/lib/cs-theory.js';
import { modPow, modInverse, extendedEuclid, playfair, hill, railFence, columnar } from '../../site/src/lib/cs-crypto.js';

const tools = await loadTools({ cats: ['cs'], strict: true });
const byId = new Map(tools.map((t) => [t.id, t]));
const out = (id, input = {}) => {
  const tool = byId.get(id);
  assert.ok(tool, `Missing CS tool ${id}`);
  const result = run(tool, input);
  assert.ok(result.ok, `${id} failed: ${result.error}`);
  return result.out;
};
const value = (id, input, label = '') => {
  const result = out(id, input);
  const rows = result.rows ?? result;
  const row = label ? rows.find((r) => r.label === label) : rows[0];
  assert.ok(row, `${id}: missing result row "${label}"`);
  return row.value;
};
const bad = (id, input) => assert.equal(run(byId.get(id), input).ok, false, `${id} should reject ${JSON.stringify(input)}`);
const close = (actual, expected, tolerance = 1e-9) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≉ ${expected}`);

test('data representation calculators and IEEE reference values', () => {
  assert.equal(decodeFloat(floatBits(-12.375, 'single'), 'single').hex, 'C1460000');
  assert.equal(value('ieee754-float-converter', { x: '-12.375' }, 'Hex'), '0xC1460000');
  assert.equal(value('bcd-excess3-gray-code', { x: '259' }, 'Gray code'), '110000010');
  assert.equal(value('signed-number-representations', { x: '-13' }, "2's complement"), '1111 0011');
  assert.equal(value('signed-number-representations', { x: '-13' }, "2's complement hex"), '0xF3');
  assert.equal(value('signed-number-representations', { mode: 'dec', x: '0xF3' }, "2's complement"), '−13');
  assert.equal(value('signed-number-representations', { mode: 'dec', x: '0xF3' }, 'Hex pattern'), '0xF3');
  assert.equal(value('character-encoding-bytes', { s: 'Aé€😀' }, 'UTF-8 bytes'), 10);
  assert.equal(value('character-encoding-bytes', { s: 'Aé€😀' }, 'UTF-16 bytes'), 10);
  bad('bcd-excess3-gray-code', { from: 'bcd', x: '1010' });
  bad('signed-number-representations', { x: '128', n: '8' });
  bad('signed-number-representations', { mode: 'dec', x: '0x100', n: '8' });
});

test('coding theory encoders, checksums and entropy', () => {
  assert.equal(value('parity-bit-calculator', { bits: '1011001' }, 'Parity bit'), '0');
  assert.equal(value('hamming-code', { bits: '1011' }, 'Code word'), '0110011');
  assert.equal(hammingDecode('0110111').corrected, '0110011');
  assert.equal(hammingEncode('1011').code, '0110011');
  const crc = mod2Divide('1101000', '1011');
  assert.equal(crc.remainder, '001');
  assert.equal(value('crc-calculator', { data: '1101', gen: '1011' }, 'CRC (remainder)'), '001');
  assert.equal(value('internet-checksum', { words: '0001 FFFE' }, 'Checksum'), '0x0000');
  close(value('huffman-coding', { data: 'a 45\nb 13\nc 12\nd 16\ne 9\nf 5' }, 'Average code length'), 2.24);
  close(value('shannon-entropy', { data: '0.5, 0.25, 0.125, 0.125' }), 1.75);
  assert.equal(value('run-length-encoding', { mode: 'enc', text: 'AAABB' }, 'Encoded'), '3A2B');
  assert.equal(value('run-length-encoding', { mode: 'dec', text: '3A2B' }, 'Decoded'), 'AAABB');
  bad('hamming-code', { mode: 'dec', bits: '10' });
  bad('crc-calculator', { data: '101', gen: 'x^33+1' });
});

test('OS scheduling, replacement, disk, safety and allocation references', () => {
  const sched = schedule([{ name: 'P1', at: 0, bt: 5 }, { name: 'P2', at: 1, bt: 3 }, { name: 'P3', at: 2, bt: 1 }], 'fcfs');
  assert.deepEqual(sched.stats.map((x) => x.ct), [5, 8, 9]);
  close(value('cs-cpu-scheduling', { algo: 'fcfs' }, 'Makespan'), 9);
  close(value('cs-cpu-scheduling', { algo: 'prio-np', processes: 'P1 0 3 2\nP2 0 1 1' }, 'Average waiting time'), 0.5);
  assert.equal(pageReplace([1, 2, 1, 3], 2, 'fifo').faults, 3);
  assert.equal(value('cs-page-replacement', { refs: '1, 2, 1, 3', frames: '2' }, 'Page faults'), 3);
  assert.equal(diskSchedule([10, 20, 30], 15, 100, 'fcfs').total, 25);
  close(value('cs-disk-scheduling', { reqs: '10, 20, 30', head: '15', size: '100' }, 'Total head movement'), 25);
  const safe = bankersSafety([[0], [1]], [[1], [0]], [1]);
  assert.equal(safe.safe, true);
  assert.equal(value('cs-bankers-algorithm', {}, 'State'), 'Safe');
  assert.equal(allocateMemory([100, 500, 200, 300, 600], [212, 417, 112, 426], 'first').rows.filter((x) => x.block != null).length, 3);
  assert.equal(value('cs-memory-allocation', {}, 'Allocated processes'), '3 / 4');
  assert.equal(value('cs-memory-allocation', { blocks: '100, 500', procs: '212', variable: false }, 'Internal fragmentation'), 288);
  bad('cs-cpu-scheduling', { algo: 'prio-np', processes: 'P1 0 5' });
});

test('architecture formulas match standard references', () => {
  close(value('cs-cache-amat', {}, 'Average access time'), 2.2);
  close(value('cs-cpu-cpi', {}, 'Average CPI'), 1.6);
  close(value('cs-amdahl-law', {}, 'Speedup'), 1 / (0.1 + 0.9 / 8));
  close(value('cs-amdahl-law', {}, 'Scaled speedup (Gustafson)'), 7.3);
  close(value('cs-amdahl-law', {}, 'Scaled efficiency'), 91.25);
  close(value('cs-amdahl-law', { serial: '0', cores: '64' }, 'Scaled speedup (Gustafson)'), 64);
  close(value('cs-amdahl-law', { serial: '100', cores: '64' }, 'Scaled speedup (Gustafson)'), 1);
  close(value('cs-amdahl-law', { serial: '5', cores: '1' }, 'Scaled speedup (Gustafson)'), 1);
  assert.equal(value('cs-cache-address-breakdown', {}, 'Block offset'), 52);
  assert.equal(value('cs-cache-address-breakdown', {}, 'Set index'), 8);
  bad('cs-cache-address-breakdown', { cache: '3000' });
});

test('networking CIDR, VLSM and delay references', () => {
  const parsed = parseCidr('192.168.1.130/26');
  const s = subnet(parsed.ip, parsed.prefix);
  assert.equal(s.net, 3232235904);
  assert.equal(s.bcast, 3232235967);
  assert.equal(value('cs-ipv4-subnet-calculator', { cidr: '192.168.1.130/26' }, 'Network address'), '192.168.1.128');
  assert.equal(value('cs-ipv4-subnet-calculator', { cidr: '192.168.1.130/26' }, 'Usable addresses'), 62);
  assert.equal(ipScope(4294967295), 'Limited broadcast');
  const plan = vlsm(parseCidr('10.0.0.0/24').ip, 24, [{ name: 'A', hosts: 100 }, { name: 'B', hosts: 50 }]);
  assert.deepEqual(plan.rows.map((x) => x.prefix), [25, 26]);
  assert.equal(value('cs-vlsm-subnet-planner', { reqs: 'Office 100\nLab 50\nWiFi 20' }, 'Addresses reserved'), 224);
  close(value('cs-network-transmission-delay', {}, 'Transmission delay'), 0.00012);
  bad('cs-ipv4-subnet-calculator', { cidr: '192.168.1.10/33' });
  bad('cs-vlsm-subnet-planner', { base: '10.0.0.0/28', reqs: 'LAN 100' });
});

test('algorithm, graph and data-structure references', () => {
  assert.equal(value('cs-complexity-growth', { n: '100' }, 'Input size'), 100);
  assert.ok(out('cs-complexity-growth', { n: '100' }).table.rows.find((r) => r[0] === 'O(n²)')[2].includes('10,000'));
  assert.equal(value('cs-master-theorem', {}, 'Asymptotic solution'), 'Θ(n log n)');
  assert.equal(value('cs-sorting-trace', { values: '8, 3, 5, 1' }, 'Sorted values'), '1, 3, 5, 8');
  assert.equal(value('cs-binary-search', { values: '2, 5, 8, 12, 16, 23, 38', target: '12' }), 'Found at index 3 (position 4)');
  assert.equal(value('cs-expression-notation', { expr: '(2 + 3) * 4' }, 'Evaluated value'), 20);
  assert.equal(value('cs-hanoi-solver', { n: '4' }, 'Minimum moves'), 15);
  const graph = parseGraphForTest();
  assert.deepEqual(dijkstra(graph, 0, false).dist, [0, 3, 2, 8]);
  assert.equal(value('cs-graph-algorithm-tracer', { algo: 'dijkstra', graph: 'A B 4\nA C 2\nC B 1\nB D 5\nC D 8', directed: true }, 'Source'), 'A');
  assert.equal(value('cs-graph-algorithm-tracer', { algo: 'topo', graph: 'A B\nA C\nB D\nC D', start: 'A', directed: true }, 'Topological order'), 'A → B → C → D');
  assert.equal(value('cs-graph-algorithm-tracer', { algo: 'topo', graph: 'X Y\nY Z', directed: true }, 'Topological order'), 'X → Y → Z');
  assert.equal(value('cs-graph-algorithm-tracer', { algo: 'floyd', graph: 'A B 4\nB C 2', start: 'A', directed: true }, 'Nodes'), 'A, B, C');
  assert.equal(value('cs-graph-algorithm-tracer', { algo: 'kruskal', graph: 'A B 1\nB C 2\nA C 5', start: 'A' }, 'Forest weight'), 3);
  assert.equal(value('cs-graph-algorithm-tracer', { algo: 'bellman', graph: 'A B 4\nA C 2\nC B 1\nB D 5\nC D 8', directed: true }, 'Source'), 'A');
  assert.equal(value('cs-dynamic-programming', { algo: 'knapsack' }, 'Maximum value'), 12);
  assert.equal(lcs('ABCBDAB', 'BDCABA').length, 4);
  assert.equal(value('cs-hash-table-trace', {}, 'Keys inserted'), 7);
  assert.equal(hashInsert([10, 22], 11, 'linear').rows[0].slot, 10);
  assert.equal(value('cs-binary-tree-traversals', {}, 'Node count'), 6);
  bad('cs-binary-search', { values: '4, 2, 1' });
  bad('cs-graph-algorithm-tracer', { algo: 'dijkstra', graph: 'A B -1', directed: true });
});

function parseGraphForTest() {
  return {
    nodes: ['A', 'B', 'C', 'D'],
    edges: [{ u: 0, v: 1, w: 4 }, { u: 0, v: 2, w: 2 }, { u: 2, v: 1, w: 1 }, { u: 1, v: 3, w: 5 }, { u: 2, v: 3, w: 8 }],
  };
}

test('database theory and automata references', () => {
  const rel = parseRelation('ABCDE', 'A -> BC\nCD -> E\nB -> D');
  assert.equal(closure(1, rel.fds).c, rel.all);
  assert.deepEqual(candidateKeys(rel), [1]);
  assert.equal(normalForm(rel).nf, '2NF');
  assert.equal(value('cs-functional-dependencies', {}, 'Candidate keys'), '{ A }');
  assert.equal(value('cs-functional-dependencies', {}, 'Highest normal form (assuming 1NF)'), '2NF');
  assert.equal(value('cs-dfa-simulator', {}, 'Result'), 'Accepted');
  bad('cs-functional-dependencies', { fds: 'A -> Z' });
  bad('cs-dfa-simulator', { transitions: 'q0 0 q1\nq0 0 q0' });
});

test('educational cryptography matches small textbook examples', () => {
  assert.equal(modPow(7n, 13n, 23n), 20n);
  assert.equal(modInverse(7n, 23n), 10n);
  const eg = extendedEuclid(-30n, 0n);
  assert.equal(eg.gcd, 30n);
  assert.equal(-30n * eg.x, eg.gcd);
  assert.equal(value('cs-modular-arithmetic', {}, 'Result'), '20');
  assert.equal(value('cs-modular-arithmetic', { op: 'inverse' }, 'Modular inverse'), '10');
  assert.match(value('cs-modular-arithmetic', { op: 'primitive', a: '5', m: '23' }, 'Result'), /primitive root/);
  assert.equal(value('cs-modular-arithmetic', { op: 'egcd', a: '30', b: '18' }, 'gcd(a, b)'), '6');
  assert.equal(value('cs-rsa-key-demo', {}, 'Ciphertext c = mᵉ mod n'), '2790');
  assert.equal(value('cs-rsa-key-demo', {}, 'Decrypted message cᵈ mod n'), '65');
  assert.equal(value('cs-classical-cipher-lab', {}, 'Ciphertext'), 'Dwwdfn dw gdzq!');
  assert.equal(value('cs-classical-cipher-lab', { cipher: 'vigenere', text: 'ATTACKATDAWN', key: 'LEMON' }, 'Ciphertext'), 'LXFOPVEFRNHR');
  assert.equal(value('cs-classical-cipher-lab', { cipher: 'hill', text: 'ACT', key: '6,24,1,13,16,10,20,17,15' }, 'Ciphertext'), 'POH');
  assert.equal(playfair('instruments', 'monarchy').result, 'GATLMZCLRQXA');
  assert.equal(hill('ACT', [[6, 24, 1], [13, 16, 10], [20, 17, 15]]).result, 'POH');
  assert.equal(railFence('WEAREDISCOVEREDFLEEATONCE', 3), 'WECRLTEERDSOEEFEAOCAIVDEN');
  const transposed = columnar('WEAREDISCOVEREDFLEEATONCE', 'ZEBRAS').result;
  assert.equal(transposed, 'EVLNACDTESEAROFODEECWIREE');
  assert.equal(columnar(transposed, 'ZEBRAS', true).result, 'WEAREDISCOVEREDFLEEATONCE');
  assert.equal(catalan(5).toString(), '42');
  bad('cs-modular-arithmetic', { op: 'inverse', a: '6', m: '15' });
  bad('cs-rsa-key-demo', { p: '61', q: '61' });
  bad('cs-classical-cipher-lab', { cipher: 'columnar', key: '' });
});
