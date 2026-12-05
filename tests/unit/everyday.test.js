import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { loadTools } from '../../site/src/registry.js';
import { run } from '../../site/src/core/engine.js';
import { convert } from '../../site/src/core/units.js';
import * as Q from '../../site/src/lib/everyday-qr.js';
import * as M from '../../site/src/lib/everyday-money.js';
import * as R from '../../site/src/lib/everyday-random.js';
import { parseWheelOptions } from '../../site/src/tools/everyday.js';

const tools = await loadTools({ cats: ['everyday'], strict: true });
const tool = (id) => tools.find((t) => t.id === id) ?? assert.fail(`missing tool ${id}`);
const out = (id, raw = {}) => {
  const r = run(tool(id), raw);
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out;
};
const val = (id, raw, label) => {
  const rows = out(id, raw).rows;
  const row = label == null ? rows[0] : rows.find((x) => x.label.startsWith(label));
  assert.ok(row, `${id}: no row "${label}"`);
  return row.value;
};
const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol, `${a} ≉ ${b}`);
const err = (id, raw) => assert.equal(run(tool(id), raw).ok, false);
const bitsOf = (qr) => qr.modules.map((r) => r.map((b) => (b ? 1 : 0)).join(''));

// ---- QR encoder ---------------------------------------------------------------------------
test('QR Reed–Solomon matches the ISO 18004 1-M example', () => {
  assert.deepEqual(Q.rsRemainder([32, 91, 11, 120, 209, 114, 220, 77, 67, 64, 236, 17, 236, 17, 236, 17], 10),
    [196, 35, 39, 119, 235, 215, 231, 226, 93, 23]);
});

test('QR format/version info, capacities and alignment positions', () => {
  assert.equal(Q.formatBits('M', 0).toString(2).padStart(15, '0'), '101010000010010');
  assert.equal(Q.formatBits('L', 4).toString(2).padStart(15, '0'), '110011000101111');
  assert.equal(Q.formatBits('H', 7).toString(2).padStart(15, '0'), '000100000111011');
  assert.equal(Q.versionBits(7).toString(2).padStart(18, '0'), '000111110010010100');
  assert.equal(Q.versionBits(40).toString(2).padStart(18, '0'), '101000110001101001');
  const cap = ([v, e]) => Q.byteCapacity(v, e);
  assert.deepEqual([[1, 'L'], [1, 'M'], [1, 'Q'], [1, 'H'], [10, 'M'], [40, 'L'], [40, 'H']].map(cap), [17, 14, 11, 7, 213, 2953, 1273]);
  assert.deepEqual(Q.alignmentPositions(1), []);
  assert.deepEqual(Q.alignmentPositions(7), [6, 22, 38]);
  assert.deepEqual(Q.alignmentPositions(32), [6, 34, 60, 86, 112, 138]);
  assert.deepEqual(Q.alignmentPositions(40), [6, 30, 58, 86, 114, 142, 170]);
});

test('QR matrices match an independent encoder (python-qrcode) bit for bit', () => {
  const hello = ['111111101000101111111', '100000101000101000001', '101110100000001011101', '101110101010101011101', '101110100111001011101',
    '100000100011101000001', '111111101010101111111', '000000001111100000000', '101101110101101001011', '011000010111111101100',
    '000001111101010100011', '101011011001000101010', '100010110110110000101', '000000001011001100101', '111111101011111110000',
    '100000101110010101111', '101110100100101001000', '101110101110001001110', '101110101100100100100', '100000100111011110001',
    '111111101101010100000'];
  assert.deepEqual(bitsOf(Q.encodeQr('HELLO WORLD', { ecl: 'M', mask: 3 })), hello);
  const sha = (qr) => createHash('sha256').update(bitsOf(qr).join('\n')).digest('hex');
  const big = [
    ['A'.repeat(300), 'M', 5, 13, '78eb34e4d9a31d91f61b84b56dd9781aab66a4532d1bbbfb133494fa003e0c07'],
    ['z'.repeat(1200), 'L', 7, 25, '29c1fa0e74c62c7911da32ff49aa8fe8ebfe617988a52ffecee21cbd7f7a2812'],
    ['q'.repeat(2900), 'L', 0, 40, '984fb1417370f3ea206a8d42a0bf953ecd7ede88d45c6eb35ea5d9697d239600'],
  ];
  for (const [text, ecl, mask, version, hash] of big) {
    const qr = Q.encodeQr(text, { ecl, mask });
    assert.equal(qr.version, version);
    assert.equal(sha(qr), hash, `${ecl} mask ${mask} v${version}`);
  }
});

test('QR auto mask writes matching format info and fits UTF-8 text', () => {
  const qr = Q.encodeQr('नमस्ते UtilityKit 😀', { ecl: 'Q' });
  const n = qr.size;
  const want = Q.formatBits('Q', qr.mask);
  let a = 0;
  let b = 0;
  const m = qr.modules;
  const first = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  first.forEach(([x, y], i) => { if (m[y][x]) a |= 1 << i; });
  for (let i = 0; i < 8; i++) if (m[8][n - 1 - i]) b |= 1 << i;
  for (let i = 8; i < 15; i++) if (m[n - 15 + i][8]) b |= 1 << i;
  assert.equal(a, want);
  assert.equal(b, want);
  assert.equal(m[n - 8][8], true, 'dark module');
  assert.throws(() => Q.encodeQr('x'.repeat(2954), { ecl: 'L' }), RangeError);
  assert.ok(Q.qrToSvg(qr).startsWith('<svg ') && Q.qrToSvg(qr).includes(`viewBox="0 0 ${n + 8} ${n + 8}"`));
});

test('QR payloads: UPI, Wi-Fi escaping and vCard', () => {
  assert.equal(Q.upiPayload({ vpa: 'shop@okaxis', name: 'Sharma & Sons', amount: '150', note: 'Order #12' }),
    'upi://pay?pa=shop@okaxis&pn=Sharma%20%26%20Sons&am=150.00&cu=INR&tn=Order%20%2312');
  assert.equal(Q.upiPayload({ vpa: 'a.b@ybl' }), 'upi://pay?pa=a.b@ybl&cu=INR');
  for (const amount of ['1,25,000.5', '125,000.50']) {
    assert.match(Q.upiPayload({ vpa: 'a.b@ybl', amount }), /[?&]am=125000\.50&/);
  }
  for (const amount of ['1,,2', ',12', '0.00', '10.005', '-1', '1e3']) {
    assert.throws(() => Q.upiPayload({ vpa: 'a.b@ybl', amount }), /Enter a positive amount/);
  }
  assert.equal(Q.wifiPayload({ ssid: 'My;Net', password: 'p:a\\ss"1,', security: 'WPA' }), 'WIFI:T:WPA;S:My\\;Net;P:p\\:a\\\\ss\\"1\\,;;');
  assert.equal(Q.wifiPayload({ ssid: 'Cafe', security: 'nopass', hidden: true }), 'WIFI:T:nopass;S:Cafe;H:true;;');
  const v = Q.vcardPayload({ name: 'Priya Nair', phone: '+91 98765 43210', org: 'A, B; C' });
  assert.match(v, /^BEGIN:VCARD\r\nVERSION:3\.0\r\nN:Nair;Priya;;;\r\nFN:Priya Nair\r\nORG:A\\, B\\; C\r\nTEL;TYPE=CELL:\+91 98765 43210\r\nEND:VCARD$/);
});

// ---- money --------------------------------------------------------------------------------
test('expense splitter settles balances with at most n−1 payments', () => {
  const people = M.parseExpenses('Asha 4200\nRavi: ₹1,500 + 650\nmeera\nKiran 2300\nasha 100');
  assert.deepEqual(people.map((p) => [p.name, p.paid]), [['Asha', 430000], ['Ravi', 215000], ['meera', 0], ['Kiran', 230000]]);
  const s = M.settle(people);
  assert.ok(s.transfers.length <= 3);
  const bal = new Map(s.rows.map((r) => [r.name, r.balance]));
  for (const t of s.transfers) { bal.set(t.from, bal.get(t.from) + t.amount); bal.set(t.to, bal.get(t.to) - t.amount); }
  assert.ok([...bal.values()].every((b) => b === 0), 'everyone settled');
  assert.equal(s.rows.reduce((a, r) => a + r.share, 0), s.total);
  // 3 people, ₹100 total: shares 33.34 / 33.33 / 33.33
  assert.deepEqual(M.settle([{ name: 'A', paid: 10000 }, { name: 'B', paid: 0 }, { name: 'C', paid: 0 }]).rows.map((r) => r.share), [3334, 3333, 3333]);
  assert.match(val('expense-splitter', { list: 'A 300\nB 0\nC 0' }), /B pays A ₹100\.00\nC pays A ₹100\.00/);
  const weighted = out('expense-splitter', { list: 'A 300\nB 0\nC 0', shares: 'A 2\nB 1\nC 1' });
  assert.equal(weighted.table.rows.map((r) => r[2]).join(', '), '150, 75, 75');
  assert.match(weighted.rows.find((r) => r.label === 'Payments needed').value, /B pays A ₹75\.00\nC pays A ₹75\.00/);
  assert.deepEqual(parseWheelOptions('Biryani * 3\nDosa'), ['Biryani', 'Biryani', 'Biryani', 'Dosa']);
  assert.deepEqual(parseWheelOptions('A * 3\nB * 2').sort(), ['A', 'A', 'A', 'B', 'B']);
  assert.throws(() => parseWheelOptions('A * 0'), /weight from 1 to 100/);
  err('expense-splitter', { list: 'Only 500' });
  err('expense-splitter', { list: '500\nB 2' });
  err('expense-splitter', { list: 'A 100\nB 0', shares: 'Nobody 2' });
});

test('expense splitter rejects absurdly long lines instead of stalling', () => {
  const t0 = performance.now();
  err('expense-splitter', { list: `A ${'1'.repeat(15000)}x` });
  assert.ok(performance.now() - t0 < 500);
});

test('cash tools: breakdown, change, counter, shagun, tip, loan', () => {
  const b = M.breakdown(18760, M.inrDenoms());
  assert.deepEqual(b.parts.map((p) => [p.value, p.count]), [[500, 37], [200, 1], [50, 1], [10, 1]]);
  assert.equal(val('change-calculator', { bill: '1365', paid: '2000' }), 635);
  assert.equal(val('change-calculator', { bill: '1365', paid: '2000' }, 'Give back'), '1 × ₹500, 1 × ₹100, 1 × ₹20, 1 × ₹10, 1 × ₹5');
  assert.equal(val('change-calculator', { bill: '500', paid: '200' }), 300);
  const zero = Object.fromEntries(tool('note-coin-counter').inputs.map((i) => [i.id, '0']));
  assert.equal(val('note-coin-counter', { ...zero, n500: '2', n100: '3', c1: '4' }), 1304);
  assert.equal(M.shagun(1850, 100, true), 1901);
  assert.equal(M.shagun(500, 100, true), 501);
  assert.equal(M.shagun(2000, 1000, true), 2001);
  // ₹2 per ₹100 per month on ₹10,000 for 6 months 15 days = 10000 × 0.02 × 6.5
  near(val('loan-between-friends', { p: '10000', rate: '2', unit: 'rs100', months: '6', days: '15', type: 'simple' }), 1300, 1e-6);
  near(val('loan-between-friends', { p: '10000', rate: '12', unit: 'pa', months: '12', days: '0', type: 'compound' }), 10000 * (1.01 ** 12 - 1), 1e-6);
  err('loan-between-friends', { months: '0', days: '0' });
});

// ---- random -------------------------------------------------------------------------------
test('randomInt is uniform and passwords honour the options', () => {
  const counts = new Array(6).fill(0);
  for (let i = 0; i < 60000; i++) counts[R.randomInt(6)]++;
  for (const c of counts) assert.ok(Math.abs(c - 10000) < 600, `bucket ${c}`); // > 6σ
  const sets = R.charsets({ lower: true, upper: false, digits: true, symbols: false, noAmbiguous: true });
  for (let i = 0; i < 200; i++) {
    const p = R.generatePassword(sets, 12, true);
    assert.match(p, /^[a-z2-9]{12}$/);
    assert.match(p, /\d/);
    assert.doesNotMatch(p, /[lo10]/);
  }
  near(R.passwordEntropy(['ab', 'cd'], 3, false), 6);
  near(R.passwordEntropy(['ab', 'cd'], 3, true), Math.log2(64 - 8 - 8), 1e-12); // exclude all-from-one-set strings
  assert.equal(new Set(R.WORDS).size, R.WORDS.length);
  assert.ok(R.WORDS.length >= 512 && R.WORDS.every((w) => /^[a-z]{2,9}$/.test(w)));
  const pp = R.generatePassphrase({ words: 6, sep: '.', capitalize: true });
  assert.equal(pp.split('.').length, 6);
  assert.ok(pp.split('.').every((w) => /^[A-Z][a-z]+$/.test(w)));
  const o = out('password-generator', { mode: 'password', length: '20', count: '3' });
  assert.equal(o.table.rows.length, 3);
  assert.equal(o.rows[0].value.length, 20);
  near(o.rows[1].value, 20 * Math.log2(87), 0.5);
  err('password-generator', { mode: 'password', lower: '', upper: '', digits: '', symbols: '' });
});

test('password strength flags weak patterns', () => {
  assert.equal(val('password-strength', { pw: 'password' }), 'Very weak');
  assert.equal(val('password-strength', { pw: 'Password123' }), 'Very weak');
  assert.equal(val('password-strength', { pw: 'aaaaaaaaaaaa' }), 'Very weak');
  assert.match(val('password-strength', { pw: 'abcd1234xyz' }, 'Warnings'), /sequences/);
  assert.equal(val('password-strength', { pw: 'k7#Qv!2pZ@m9Lw' }), 'Very strong');
  assert.equal(val('password-strength', { pw: 'mango7' }), 'Weak');
  assert.equal(R.humanDuration(0.2), 'less than a second');
  assert.equal(R.humanDuration(7200), '2 hours');
  assert.deepEqual(R.parseOptions('a, b ,, c'), ['a', 'b', 'c']);
  assert.deepEqual(R.parseOptions('x\n\n y \nz'), ['x', 'y', 'z']);
});

// ---- planners, counters, gaming -----------------------------------------------------------
test('pizza, age difference, sensitivity and frame time', () => {
  assert.equal(val('pizza-value-comparison', { unit: 'in', d1: '8', p1: '200', d2: '16', p2: '600', d3: '', p3: '' }), 'Pizza 2 (16 ″)');
  err('pizza-value-comparison', { d3: '12', p3: '' });
  near(val('mouse-sensitivity-converter', { from: 'cs2', sens: '2', dpi: '400', to: 'valorant', dpi2: '' }), 0.6286);
  near(val('mouse-sensitivity-converter', { from: 'cs2', sens: '2', dpi: '400', to: 'overwatch', dpi2: '800' }), 3.3333);
  near(val('mouse-sensitivity-converter', { from: 'cs2', sens: '1', dpi: '800' }, 'cm per'), 51.95, 0.01);
  err('mouse-sensitivity-converter', { from: 'custom', yawFrom: '' });
  assert.equal(val('edpi-calculator', { dpi: '1600', sens: '0.25', game: 'valorant' }), 400);
  near(val('edpi-calculator', { dpi: '800', sens: '1', game: 'cs2', target: '1200' }, 'Sensitivity for'), 1.5);
  const t = tool('fps-frame-time');
  near(convert(t, 144, 'fps', 'ms'), 1000 / 144);
  near(convert(t, 16.6667, 'ms', 'fps'), 60, 1e-3);
});
