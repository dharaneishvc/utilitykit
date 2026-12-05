import { UserError, fail, round } from '../core/kit.js';
import { fmt } from '../core/format.js';
import { indianWords } from '../lib/numbers-words.js';
import { parseExpenses, settle, breakdown, inrDenoms, INR_NOTES, INR_COINS, friendLoan } from '../lib/everyday-money.js';
import {
  charsets, generatePassword, passwordEntropy, generatePassphrase, passphraseEntropy, WORDS,
  estimateStrength, strengthLabel, humanDuration, randomInt,
} from '../lib/everyday-random.js';
import { encodeQr, qrToSvg, wifiPayload, vcardPayload, upiPayload } from '../lib/everyday-qr.js';
import { isUpiId } from '../lib/validators-check.js';

// ---- shared helpers -------------------------------------------------------------------------
const num = (id, label, value, extra = {}) => ({ id, label, type: 'number', value, ...extra });
const int = (id, label, value, extra = {}) => ({ id, label, type: 'int', value, ...extra });
const check = (id, label, value = false) => ({ id, label, type: 'checkbox', value });
const sel = (id, label, value, options) => ({ id, label, type: 'select', value, options });
const rupees = (paise) => `₹${fmt(paise / 100, 'money')}`;
const rs = (x) => `₹${fmt(x, Number.isInteger(x) ? 'int' : 'money')}`;
const inWords = (r) => {
  const n = Math.round(r);
  return n > 0 && n < 1e15 ? `Rupees ${indianWords(BigInt(n)).replace(/\b\w/g, (c) => c.toUpperCase())} Only` : '—';
};

function denomTable(parts) {
  return { head: ['Denomination', 'Count', 'Value (₹)'], rows: parts.map((p) => [p.label, p.count, p.total]) };
}

function weightedShares(people, text) {
  if (people.length < 2) fail('Add at least two people, one per line');
  const weights = new Map(people.map((p) => [p.name.toLowerCase(), 1]));
  const seen = new Set();
  for (const [i, raw] of String(text ?? '').split(/\r?\n/).entries()) {
    const line = raw.trim();
    if (!line) continue;
    const match = /^(.+?)\s+(\d+(?:\.\d+)?)$/.exec(line);
    if (!match) fail(`Share weight line ${i + 1}: enter a person and positive weight, e.g. "Asha 1.5"`);
    const key = match[1].trim().toLowerCase();
    const weight = Number(match[2]);
    if (!weights.has(key)) fail(`Share weight line ${i + 1}: "${match[1].trim()}" is not in the people list`);
    if (seen.has(key)) fail(`Share weight line ${i + 1}: duplicate person`);
    if (!Number.isFinite(weight) || weight <= 0 || weight > 1000) fail(`Share weight line ${i + 1}: weight must be above 0 and at most 1000`);
    weights.set(key, weight);
    seen.add(key);
  }
  const total = people.reduce((a, p) => a + p.paid, 0);
  if (total <= 0) fail('Enter what each person paid');
  const totalWeight = people.reduce((a, p) => a + weights.get(p.name.toLowerCase()), 0);
  const allocations = people.map((p, i) => {
    const exact = total * weights.get(p.name.toLowerCase()) / totalWeight;
    return { name: p.name, paid: p.paid, share: Math.floor(exact), remainder: exact - Math.floor(exact), order: i };
  });
  const leftover = total - allocations.reduce((a, p) => a + p.share, 0);
  [...allocations].sort((a, b) => b.remainder - a.remainder || a.order - b.order)
    .slice(0, leftover).forEach((p) => { p.share++; });
  const rows = allocations.map(({ name, paid, share }) => ({ name, paid, share, balance: paid - share }));
  const debt = rows.filter((p) => p.balance < 0).map((p) => ({ name: p.name, amt: -p.balance }));
  const cred = rows.filter((p) => p.balance > 0).map((p) => ({ name: p.name, amt: p.balance }));
  const transfers = [];
  for (;;) {
    const d = debt.filter((p) => p.amt > 0).sort((a, b) => b.amt - a.amt)[0];
    const c = cred.filter((p) => p.amt > 0).sort((a, b) => b.amt - a.amt)[0];
    if (!d || !c) break;
    const amount = Math.min(d.amt, c.amt);
    transfers.push({ from: d.name, to: c.name, amount });
    d.amt -= amount;
    c.amt -= amount;
  }
  return { total, rows, transfers };
}

export function parseWheelOptions(text) {
  const options = [];
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const match = /^(.*?)\s+\*\s*(\d+)$/.exec(line);
    const label = (match ? match[1] : line).trim();
    const count = match ? Number(match[2]) : 1;
    if (!label) fail('Weighted options need a name before "* count"');
    if (!Number.isSafeInteger(count) || count < 1 || count > 100) fail(`"${line}": use a whole-number weight from 1 to 100`);
    if (options.length + count > 200) fail('Use at most 200 wheel slices');
    for (let i = 0; i < count; i++) options.push(label);
  }
  return options;
}

// ---- gaming ---------------------------------------------------------------------------------
// Degrees turned per mouse count at sensitivity 1 ("yaw"). Values used by the games' engines.
const GAMES = [
  ['cs2', 'CS2 / CS:GO / Apex Legends / TF2 (0.022)', 0.022],
  ['valorant', 'Valorant (0.07)', 0.07],
  ['overwatch', 'Overwatch 2 (0.0066)', 0.0066],
  ['cod', 'Call of Duty MW/Warzone, legacy (0.0066)', 0.0066],
  ['quake', 'Quake Champions / Quake Live (0.022)', 0.022],
  ['custom', 'Custom yaw…', 0],
];
const gameOpts = GAMES.map(([v, l]) => [v, l]);
const yawOf = (game, custom) => {
  if (game !== 'custom') return GAMES.find((g) => g[0] === game)[2];
  if (custom == null) fail('Enter the custom yaw (degrees per count at sensitivity 1)');
  return custom;
};
const cm360 = (yaw, sens, dpi) => (360 / (yaw * sens * dpi)) * 2.54;

// ---- custom-tool helpers --------------------------------------------------------------------
const field = (h, label, ctl, extra = {}) => h('label', { class: extra.check ? 'field check' : 'field' }, extra.check ? [ctl, h('span', { class: 'lbl' }, label)] : [h('span', { class: 'lbl' }, label), ctl]);

/** Shared QR preview: canvas + info line + PNG/SVG download buttons. */
function qrPanel(h, download, copy, name) {
  const canvas = h('canvas', { width: 256, height: 256, role: 'img', 'aria-label': 'QR code' });
  const info = h('p', { class: 'muted' });
  const err = h('p', { role: 'alert' });
  let current = null;
  let payload = '';
  const pngBtn = h('button', { type: 'button', class: 'btn primary', onclick: () => current && canvas.toBlob((b) => b && download(`${name}.png`, b)) }, 'Download PNG');
  const svgBtn = h('button', { type: 'button', class: 'btn', onclick: () => current && download(`${name}.svg`, qrToSvg(current), 'image/svg+xml') }, 'Download SVG');
  const copyBtn = h('button', { type: 'button', class: 'btn', onclick: () => payload && copy(payload) }, 'Copy encoded text');
  const el = h('div', { class: 'card' },
    h('div', { class: 'canvas-wrap', style: 'max-width:320px;margin:0 auto;background:#fff' }, canvas), info, err,
    h('div', { class: 'toolbar' }, pngBtn, svgBtn, copyBtn));
  function show(text, ecl = 'M', problem = '') {
    payload = text;
    current = null;
    err.textContent = problem;
    const ctx = canvas.getContext('2d');
    if (problem || !text) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      info.textContent = problem ? '' : 'Fill in the fields to create the code.';
      [pngBtn, svgBtn, copyBtn].forEach((b) => { b.disabled = true; });
      return;
    }
    try {
      current = encodeQr(text, { ecl });
    } catch (e) {
      err.textContent = e.message;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      [pngBtn, svgBtn, copyBtn].forEach((b) => { b.disabled = true; });
      return;
    }
    const border = 4;
    const n = current.size + border * 2;
    const scale = Math.max(4, Math.floor(1024 / n));
    canvas.width = canvas.height = n * scale;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#000000';
    for (let y = 0; y < current.size; y++) for (let x = 0; x < current.size; x++) if (current.modules[y][x]) ctx.fillRect((x + border) * scale, (y + border) * scale, scale, scale);
    info.textContent = `Version ${current.version} (${current.size}×${current.size} modules), error correction ${current.ecl}, mask ${current.mask}, ${new TextEncoder().encode(text).length} bytes`;
    [pngBtn, svgBtn, copyBtn].forEach((b) => { b.disabled = false; });
  }
  return { el, show };
}

const ECL_OPTS = [['L', 'L – 7% recovery (smallest)'], ['M', 'M – 15% recovery'], ['Q', 'Q – 25% recovery'], ['H', 'H – 30% recovery (most robust)']];

const PARTY_NOTE = 'Rule-of-thumb estimates from common catering guidance. Adjust for your crowd, the weather and how many other dishes are served.';

export default [
  // ---- Money ----------------------------------------------------------------------------------
  {
    id: 'expense-splitter', name: 'Split expenses (who owes whom)', type: 'calc', group: 'Cash and shared expenses',
    desc: 'Enter what each person paid for a trip or dinner and get the fewest payments to settle up equally.',
    keywords: ['split expenses', 'splitwise', 'who owes whom', 'trip expenses', 'settle up', 'group expenses', 'hisab', 'share bill', 'roommate expenses' , 'Trip expense splitter', 'trip cost splitter', 'trip expense split', 'group trip cost'],
    inputs: [{
      id: 'list', label: 'Who paid what (one person per line)', type: 'textarea', required: true, maxLength: 20000,
      value: 'Asha 4200\nRavi 1500 + 650\nMeera 0\nKiran 2300',
      help: 'Name then amount. Add amounts with +. Include people who paid nothing (amount 0 or just the name).',
    }, {
      id: 'shares', label: 'Share weights (optional; blank = equal)', type: 'textarea', optional: true, maxLength: 10000,
      value: '', help: 'One person and positive weight per line, e.g. "Asha 1.5". People omitted here keep weight 1.',
    }],
    compute({ list, shares }) {
      const people = parseExpenses(list);
      const s = String(shares ?? '').trim() ? weightedShares(people, shares) : settle(people);
      return {
        rows: [
          { label: 'Payments needed', value: s.transfers.length ? s.transfers.map((t) => `${t.from} pays ${t.to} ${rupees(t.amount)}`).join('\n') : 'Everyone is already square', fmt: 'raw' },
          { label: 'Total spent', value: s.total / 100, fmt: 'money', unit: '₹' },
          String(shares ?? '').trim()
            ? { label: 'Share method', value: 'Weighted (see per-person shares)' }
            : { label: 'Fair share each', value: round(s.share / 100, 2), fmt: 'money', unit: '₹' },
          { label: 'People', value: s.rows.length, fmt: 'int' },
        ],
        table: {
          head: ['Person', 'Paid (₹)', 'Share (₹)', 'Gets back (+) / owes (−) (₹)'],
          rows: s.rows.map((r) => [r.name, r.paid / 100, r.share / 100, r.balance / 100]),
        },
      };
    },
    formula: 'Share = total ÷ number of people (in paise; any leftover paise go to the first people listed).\nBalance = paid − share. Exactly matching debts are paired first, then the person who owes most pays the person owed most, repeatedly.\nThis needs at most (people − 1) payments.',
  },
  
  {
    id: 'loan-between-friends', name: 'Loan between friends (interest)', type: 'calc', group: 'Cash and shared expenses',
    desc: 'Work out simple or monthly-compounded interest on a personal loan, including "₹2 per ₹100 per month" rates.',
    keywords: ['interest calculator', 'personal loan friend', 'rupee interest', 'byaj', 'vyaj', '2 rupees interest', 'per 100 per month', 'hand loan', 'simple interest'],
    inputs: [
      num('p', 'Amount lent', 50000, { gt: 0, max: 1e12, unit: '₹' }),
      num('rate', 'Interest rate', 1.5, { min: 0, max: 100 }),
      sel('unit', 'Rate is', 'rs100', [['rs100', '₹ per ₹100 per month (rupee interest)'], ['pm', '% per month'], ['pa', '% per year']]),
      int('months', 'Months', 10, { min: 0, max: 1200 }),
      int('days', 'Extra days', 15, { min: 0, max: 29 }),
      sel('type', 'Interest type', 'simple', [['simple', 'Simple interest'], ['compound', 'Compounded monthly']]),
    ],
    compute({ p, rate, unit, months, days, type }) {
      if (!months && !days) fail('Enter the loan period in months and/or days');
      const r = friendLoan(p, rate, unit, months, days, type);
      return [
        { label: 'Interest', value: r.interest, fmt: 'money', unit: '₹' },
        { label: 'Total to repay', value: r.total, fmt: 'money', unit: '₹' },
        { label: 'Period', value: `${months} month${months === 1 ? '' : 's'} ${days} day${days === 1 ? '' : 's'} (${fmt(round(r.t, 4))} months)` },
        { label: 'Monthly rate', value: r.r * 100, fmt: 'pct' },
        { label: type === 'compound' ? 'Effective yearly rate' : 'Yearly rate (simple)', value: (type === 'compound' ? (1 + r.r) ** 12 - 1 : r.r * 12) * 100, fmt: 'pct' },
        { label: 'Interest per month (simple)', value: p * r.r, fmt: 'money', unit: '₹' },
      ];
    },
    formula: '"₹x per ₹100 per month" = x% per month = 12x% per year (simple).\nSimple: interest = P × r × (months + days ÷ 30).\nCompound: P × (1 + r)^months × (1 + r × days ÷ 30).',
    note: 'Extra days are counted as a fraction of a 30-day month, as is common for hand loans.',
  },
  {
    id: 'note-coin-counter', name: '₹ note and coin counter', type: 'calc', group: 'Cash and shared expenses',
    desc: 'Count cash by denomination: enter how many ₹500, ₹200, ₹100… notes and coins you have to get the total.',
    keywords: ['cash counter', 'note counter', 'denomination counter', 'currency counter', 'money count', 'cash tally', 'galla', 'coin counter'],
    inputs: [
      ...INR_NOTES.map((v) => int(`n${v}`, `₹${v} notes`, { 500: 12, 200: 5, 100: 8, 50: 3, 20: 4, 10: 6 }[v] ?? 0, { min: 0, max: 1e7 })),
      ...INR_COINS.map((v) => int(`c${v}`, `₹${v} coins`, { 10: 3, 5: 4, 2: 2, 1: 5 }[v] ?? 0, { min: 0, max: 1e7 })),
    ],
    compute(v) {
      const lines = [
        ...INR_NOTES.map((d) => [`₹${d} note`, d, v[`n${d}`]]),
        ...INR_COINS.map((d) => [`₹${d} coin`, d, v[`c${d}`]]),
      ].filter((x) => x[2] > 0);
      const total = lines.reduce((a, [, d, c]) => a + d * c, 0);
      const notes = INR_NOTES.reduce((a, d) => a + v[`n${d}`], 0);
      const coins = INR_COINS.reduce((a, d) => a + v[`c${d}`], 0);
      return {
        rows: [
          { label: 'Total cash', value: total, fmt: 'int', unit: '₹' },
          { label: 'In words', value: inWords(total) },
          { label: 'Notes', value: notes, fmt: 'int' },
          { label: 'Coins', value: coins, fmt: 'int' },
        ],
        table: { head: ['Denomination', 'Count', 'Value (₹)'], rows: lines.map(([l, d, c]) => [l, c, d * c]) },
      };
    },
    note: '₹2000 notes were withdrawn from circulation in 2023 but remain legal tender.',
  },
  {
    id: 'cash-denomination-breakdown', name: 'Cash denomination breakdown', type: 'calc', group: 'Cash and shared expenses',
    desc: 'Break an amount into the fewest ₹ notes and coins, e.g. for salaries, gifts or a cash withdrawal slip.',
    keywords: ['denomination breakdown', 'note breakdown', 'cash breakdown', 'how many notes', 'salary cash', 'currency denomination', 'change breakdown'],
    inputs: [
      num('amount', 'Amount', 18760, { gt: 0, max: 1e11, unit: '₹' }),
      check('coins', 'Use coins (₹20, ₹10, ₹5, ₹2, ₹1)', true),
      check('n2000', 'Use ₹2000 notes (withdrawn, still legal tender)', false),
    ],
    compute({ amount, coins, n2000 }) {
      const b = breakdown(amount, inrDenoms({ coins, notes2000: n2000 }));
      const paise = round((amount - Math.floor(amount)) * 100, 0);
      return {
        rows: [
          { label: 'Notes and coins needed', value: b.pieces, fmt: 'int' },
          ...b.parts.map((p) => ({ label: p.label, value: `${fmt(p.count, 'int')} × ₹${p.value} = ${rs(p.total)}` })),
          b.left > 0 && { label: 'Left over (needs coins)', value: b.left, fmt: 'int', unit: '₹' },
          paise > 0 && paise < 100 && { label: 'Paise not covered', value: paise, fmt: 'int', unit: 'paise' },
        ],
        table: denomTable(b.parts),
      };
    },
    formula: 'Greedy: take as many of the largest note as fit, then the next. For Indian denominations this always gives the fewest pieces.',
  },
  {
    id: 'change-calculator', name: 'Change calculator', type: 'calc', group: 'Cash and shared expenses',
    desc: 'Enter the bill and the cash given to see the change due and which notes and coins to hand back.',
    keywords: ['change calculator', 'return change', 'balance to return', 'cash change', 'shop change', 'cashier', 'kitna wapas'],
    inputs: [
      num('bill', 'Bill amount', 1365, { min: 0, max: 1e11, unit: '₹' }),
      num('paid', 'Cash received', 2000, { min: 0, max: 1e11, unit: '₹' }),
    ],
    compute({ bill, paid }) {
      const diff = round(paid - bill, 2);
      if (diff < 0) return [{ label: 'Still to pay', value: -diff, fmt: 'money', unit: '₹' }];
      if (diff === 0) return [{ label: 'Change due', value: 0, fmt: 'money', unit: '₹' }, { label: 'Note', value: 'Exact amount paid' }];
      const r = Math.round(diff);
      const b = breakdown(r, inrDenoms());
      return {
        rows: [
          { label: 'Change due', value: diff, fmt: 'money', unit: '₹' },
          r !== diff && { label: 'Rounded to whole rupees', value: r, fmt: 'int', unit: '₹' },
          { label: 'Give back', value: b.parts.map((p) => `${p.count} × ₹${p.value}`).join(', ') || '—' },
          { label: 'Pieces', value: b.pieces, fmt: 'int' },
        ],
        table: denomTable(b.parts),
      };
    },
  },
  

  // ---- Generators -----------------------------------------------------------------------------
  {
    id: 'password-generator', name: 'Password and passphrase generator', type: 'calc', group: 'Passwords and QR codes',
    desc: 'Generate strong random passwords or memorable passphrases in your browser with a secure random generator.',
    keywords: ['password generator', 'random password', 'strong password', 'passphrase', 'diceware', 'secure password', 'generate password'],
    live: false, action: 'Generate',
    inputs: [
      sel('mode', 'Type', 'password', [['password', 'Random characters'], ['passphrase', 'Passphrase (words)']]),
      int('length', 'Password length', 16, { min: 4, max: 128 }),
      check('lower', 'Lowercase a–z', true), check('upper', 'Uppercase A–Z', true),
      check('digits', 'Digits 0–9', true), check('symbols', 'Symbols !@#$…', true),
      check('noAmb', 'Avoid look-alikes (I l 1 O 0 o)', false), check('each', 'At least one of each selected type', true),
      int('words', 'Passphrase words', 5, { min: 3, max: 12 }),
      sel('sep', 'Word separator', '-', [['-', 'Hyphen -'], [' ', 'Space'], ['.', 'Dot .'], ['_', 'Underscore _'], ['', 'None']]),
      check('cap', 'Capitalise words', false), check('digit', 'Add a digit to one word', false),
      int('count', 'How many', 5, { min: 1, max: 20 }),
    ],
    compute(v) {
      let make;
      let bits;
      if (v.mode === 'passphrase') {
        make = () => generatePassphrase({ words: v.words, sep: v.sep, capitalize: v.cap, digit: v.digit });
        bits = passphraseEntropy(v.words, v.digit);
      } else {
        const sets = charsets({ lower: v.lower, upper: v.upper, digits: v.digits, symbols: v.symbols, noAmbiguous: v.noAmb });
        if (!sets.length) fail('Tick at least one character type');
        if (v.each && v.length < sets.length) fail(`Length must be at least ${sets.length} to include every selected type`);
        make = () => generatePassword(sets, v.length, v.each);
        bits = passwordEntropy(sets, v.length, v.each);
      }
      const list = Array.from({ length: v.count }, make);
      return {
        rows: [
          { label: v.mode === 'passphrase' ? 'Passphrase' : 'Password', value: list[0], fmt: 'raw' },
          { label: 'Entropy', value: round(bits, 1), unit: 'bits' },
          { label: 'Strength', value: strengthLabel(bits) },
          { label: 'Average time to guess at 10¹² guesses/s', value: humanDuration(2 ** (bits - 1) / 1e12) },
        ],
        table: { head: ['#', 'Generated'], rows: list.map((p, i) => [i + 1, p]) },
      };
    },
    formula: `Each character (or word) is chosen uniformly with crypto.getRandomValues and rejection sampling (no modulo bias).\nEntropy = log₂(number of possible results): length × log₂(pool size), reduced exactly when every type must appear; passphrases use ${WORDS.length} words, so log₂(${WORDS.length}) ≈ ${round(Math.log2(WORDS.length), 2)} bits per word.`,
    note: 'Generated on your device; nothing is sent or stored. Use a password manager to keep them.',
  },
  {
    id: 'password-strength', name: 'Password strength meter', type: 'calc', group: 'Passwords and QR codes',
    desc: 'Estimate how strong a password is, how long it could take to crack, and what makes it weak.',
    shareInputs: false,
    keywords: ['password strength', 'password checker', 'how strong is my password', 'password entropy', 'crack time', 'password meter'],
    inputs: [{ id: 'pw', label: 'Password', type: 'text', value: 'Monsoon-Chai-2024!', required: true, maxLength: 1000, help: 'Checked only in your browser' }],
    compute({ pw }) {
      const s = estimateStrength(pw);
      return [
        { label: 'Strength', value: strengthLabel(s.bits) },
        { label: 'Estimated entropy', value: round(s.bits, 1), unit: 'bits' },
        { label: 'Offline attack (10¹⁰ guesses/s)', value: humanDuration(2 ** (s.bits - 1) / 1e10) },
        { label: 'Online attack (10 guesses/s)', value: humanDuration(2 ** (s.bits - 1) / 10) },
        { label: 'Length', value: [...pw].length, fmt: 'int', unit: 'characters' },
        { label: 'Character pool', value: s.pool, fmt: 'int', hint: 'a–z 26, A–Z 26, 0–9 10, symbols 33, other 100' },
        { label: 'Warnings', value: s.warnings.length ? s.warnings.join('; ') : 'None found' },
      ];
    },
    formula: 'Entropy ≈ effective length × log₂(pool). Repeated characters and keyboard/alphabet sequences count as a fraction of a character, years cost 2 characters, and very common passwords are scored as a short-list guess.\nTime = half the search space ÷ guesses per second.',
    note: 'A rough estimate. Real attackers also use leaked-password lists and patterns, so treat "Fair" as weak for important accounts.',
  },
  {
    id: 'upi-qr-code', name: 'UPI payment QR code', type: 'custom', group: 'Passwords and QR codes',
    desc: 'Make a UPI QR code for your UPI ID with name, amount and note, generated fully offline in your browser.',
    keywords: ['upi qr', 'upi qr code generator', 'payment qr', 'gpay qr', 'phonepe qr', 'paytm qr', 'bhim qr', 'upi link', 'collect payment'],
    render(root, { h, download, copy }) {
      const vpa = h('input', { type: 'text', value: 'shopname@okaxis', autocomplete: 'off', spellcheck: 'false' });
      const name = h('input', { type: 'text', value: 'Sharma General Store', maxlength: '99' });
      const amount = h('input', { type: 'text', inputmode: 'decimal', value: '', placeholder: 'Optional – payer enters' });
      const note = h('input', { type: 'text', value: '', maxlength: '80', placeholder: 'Optional' });
      const link = h('p', { class: 'mono', style: 'word-break:break-all' });
      const qr = qrPanel(h, download, copy, 'upi-qr');
      function update() {
        const id = vpa.value.trim();
        let text = '';
        let problem = '';
        if (!isUpiId(id)) {
          problem = 'Enter a valid UPI ID like name@bank.';
        } else {
          try {
            text = upiPayload({ vpa: id, name: name.value, amount: amount.value, note: note.value });
          } catch (error) {
            if (!(error instanceof UserError)) throw error;
            problem = error.message;
          }
        }
        link.textContent = text;
        qr.show(text, 'M', problem);
      }
      for (const el of [vpa, name, amount, note]) el.addEventListener('input', update);
      root.append(
        h('div', { class: 'grid-auto' }, field(h, 'UPI ID (VPA)', vpa), field(h, 'Payee name', name), field(h, 'Amount (₹)', amount), field(h, 'Note', note)),
        qr.el, link,
        h('p', { class: 'muted' }, 'Test by scanning with your own UPI app before printing. The code only contains the link above; nothing is sent anywhere.'),
      );
      update();
    },
    formula: 'Encodes upi://pay?pa=<UPI ID>&pn=<name>&am=<amount>&cu=INR&tn=<note> (NPCI UPI deep-link format) as a QR code, error correction M.',
  },
  {
    id: 'qr-code-generator', name: 'QR code generator (text, URL, Wi-Fi, contact)', type: 'custom', group: 'Passwords and QR codes',
    desc: 'Create QR codes for links, text, Wi-Fi logins and contact cards offline, and download them as PNG or SVG.',
    keywords: ['qr code generator', 'qr code', 'wifi qr', 'vcard qr', 'contact qr', 'url to qr', 'text to qr', 'qr download svg', 'free qr code'],
    render(root, { h, download, copy }) {
      const type = h('select', {}, ...[['text', 'Text or URL'], ['wifi', 'Wi-Fi network'], ['contact', 'Contact card (vCard)'], ['phone', 'Phone number'], ['email', 'Email']].map(([v, l]) => h('option', { value: v }, l)));
      const ecl = h('select', { value: 'M' }, ...ECL_OPTS.map(([v, l]) => h('option', { value: v }, l)));
      ecl.value = 'M';
      const inp = (props) => h('input', { type: 'text', autocomplete: 'off', ...props });
      const f = {
        text: h('textarea', { rows: '3', maxlength: '4000' }, ''),
        ssid: inp({ value: 'HomeWiFi' }), pass: inp({ value: '' }), sec: h('select', {}, ...[['WPA', 'WPA/WPA2/WPA3'], ['WEP', 'WEP'], ['nopass', 'None (open)']].map(([v, l]) => h('option', { value: v }, l))),
        hidden: h('input', { type: 'checkbox' }),
        name: inp({ value: 'Priya Nair' }), org: inp({ value: '' }), phone: inp({ value: '+91 98765 43210', inputmode: 'tel' }), email: inp({ value: '' }), url: inp({ value: '' }),
        tel: inp({ value: '+91 98765 43210', inputmode: 'tel' }), to: inp({ value: 'hello@example.com', inputmode: 'email' }), subject: inp({ value: '' }),
      };
      f.text.value = 'https://example.com';
      const groups = {
        text: h('div', {}, field(h, 'Text or link', f.text)),
        wifi: h('div', { class: 'grid-auto' }, field(h, 'Network name (SSID)', f.ssid), field(h, 'Password', f.pass), field(h, 'Security', f.sec), field(h, 'Hidden network', f.hidden, { check: true })),
        contact: h('div', { class: 'grid-auto' }, field(h, 'Name', f.name), field(h, 'Phone', f.phone), field(h, 'Email', f.email), field(h, 'Organisation', f.org), field(h, 'Website', f.url)),
        phone: h('div', {}, field(h, 'Phone number', f.tel)),
        email: h('div', { class: 'grid-auto' }, field(h, 'Email address', f.to), field(h, 'Subject (optional)', f.subject)),
      };
      const qr = qrPanel(h, download, copy, 'qr-code');
      function payload() {
        switch (type.value) {
          case 'wifi':
            if (!f.ssid.value) return ['', 'Enter the network name.'];
            if (f.sec.value !== 'nopass' && !f.pass.value) return ['', 'Enter the Wi-Fi password, or choose "None".'];
            return [wifiPayload({ ssid: f.ssid.value, password: f.pass.value, security: f.sec.value, hidden: f.hidden.checked })];
          case 'contact':
            if (!f.name.value.trim()) return ['', 'Enter a name.'];
            return [vcardPayload({ name: f.name.value, org: f.org.value, phone: f.phone.value, email: f.email.value, url: f.url.value })];
          case 'phone': {
            const t = f.tel.value.replace(/[^\d+]/g, '');
            return t ? [`tel:${t}`] : ['', 'Enter a phone number.'];
          }
          case 'email':
            if (!/^[^\s@]+@[^\s@]+$/.test(f.to.value.trim())) return ['', 'Enter a valid email address.'];
            return [`mailto:${f.to.value.trim()}${f.subject.value ? `?subject=${encodeURIComponent(f.subject.value)}` : ''}`];
          default:
            return [f.text.value];
        }
      }
      function update() {
        for (const [k, g] of Object.entries(groups)) g.hidden = k !== type.value;
        const [text, problem = ''] = payload();
        qr.show(text, ecl.value, problem);
      }
      root.append(h('div', { class: 'grid-auto' }, field(h, 'Content type', type), field(h, 'Error correction', ecl)), ...Object.values(groups), qr.el);
      root.addEventListener('input', update);
      root.addEventListener('change', update);
      update();
      return () => { root.removeEventListener('input', update); root.removeEventListener('change', update); };
    },
    formula: 'QR Code (ISO/IEC 18004) in byte mode with UTF-8 text, versions 1–40, Reed–Solomon error correction and the lowest-penalty mask.\nWi-Fi: WIFI:T:<security>;S:<name>;P:<password>;; with \\ ; , : " escaped. Contacts use vCard 3.0.',
  },
  {
    id: 'decision-wheel', name: 'Decision wheel (spin to pick)', type: 'custom', group: 'Counters and random picks',
    desc: 'Type the options, spin the wheel and let a fair random pick decide: lunch spots, turns, prizes or chores.',
    keywords: ['decision wheel', 'spin the wheel', 'random picker', 'wheel of names', 'random choice', 'lucky draw', 'name picker', 'wheel spinner' , 'Spinner wheel picker', 'spinner wheel', 'random wheel', 'prize wheel', 'wheel picker'],
    render(root, { h }) {
      const COLORS = ['#e4572e', '#29335c', '#f3a712', '#669bbc', '#a8c686', '#8e5572', '#2a9d8f', '#e9c46a', '#264653', '#f4a261'];
      const ta = h('textarea', { rows: '6', maxlength: '8000' });
      ta.value = 'Biryani\nDosa\nPizza\nChole bhature\nNoodles\nThali';
      const removeBox = h('input', { type: 'checkbox' });
      const canvas = h('canvas', { width: 600, height: 600, role: 'img', 'aria-label': 'Decision wheel' });
      const out = h('p', { class: 'big', role: 'status', 'aria-live': 'polite' }, ' ');
      const spinBtn = h('button', { type: 'button', class: 'btn primary', onclick: spin }, 'Spin');
      let angle = 0;
      let raf = 0;
      let optionError = '';
      const opts = () => {
        try {
          const hadError = Boolean(optionError);
          optionError = '';
          if (hadError) out.textContent = ' ';
          return parseWheelOptions(ta.value);
        }
        catch (error) { optionError = error.message; out.textContent = optionError; return []; }
      };
      function draw() {
        const list = opts();
        const ctx = canvas.getContext('2d');
        const W = canvas.width;
        const R = W / 2 - 10;
        ctx.clearRect(0, 0, W, W);
        if (!list.length) return;
        const seg = (2 * Math.PI) / list.length;
        list.forEach((label, i) => {
          ctx.beginPath();
          ctx.moveTo(W / 2, W / 2);
          ctx.arc(W / 2, W / 2, R, angle + i * seg, angle + (i + 1) * seg);
          ctx.closePath();
          ctx.fillStyle = COLORS[i % COLORS.length];
          if (list.length % COLORS.length === 1 && i === list.length - 1 && i > 0) ctx.fillStyle = COLORS[1];
          ctx.fill();
          ctx.save();
          ctx.translate(W / 2, W / 2);
          ctx.rotate(angle + (i + 0.5) * seg);
          ctx.fillStyle = '#fff';
          ctx.font = `600 ${list.length > 24 ? 14 : 22}px system-ui, sans-serif`;
          ctx.textAlign = 'right';
          ctx.textBaseline = 'middle';
          ctx.fillText(label.length > 22 ? `${label.slice(0, 21)}…` : label, R - 16, 0);
          ctx.restore();
        });
        ctx.beginPath();
        ctx.fillStyle = '#222';
        ctx.moveTo(W / 2 - 16, 2);
        ctx.lineTo(W / 2 + 16, 2);
        ctx.lineTo(W / 2, 38);
        ctx.fill();
      }
      function spin() {
        const list = opts();
        if (optionError) return;
        if (list.length < 2) { out.textContent = 'Add at least two options, one per line.'; return; }
        cancelAnimationFrame(raf);
        const k = randomInt(list.length);
        const seg = (2 * Math.PI) / list.length;
        const jitter = (randomInt(1000) / 1000 - 0.5) * 0.7;
        const base = -Math.PI / 2 - (k + 0.5 + jitter) * seg;
        const start = angle;
        const end = base + 2 * Math.PI * Math.ceil((start + 10 * Math.PI - base) / (2 * Math.PI));
        const reduce = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        const dur = reduce ? 0 : 4200;
        const t0 = performance.now();
        spinBtn.disabled = true;
        out.textContent = '…';
        const step = (now) => {
          const t = dur ? Math.min(1, (now - t0) / dur) : 1;
          angle = start + (end - start) * (1 - (1 - t) ** 3);
          draw();
          if (t < 1) { raf = requestAnimationFrame(step); return; }
          angle = end % (2 * Math.PI);
          spinBtn.disabled = false;
          out.textContent = `🎯 ${list[k]}`;
          if (removeBox.checked) { ta.value = list.filter((_, i) => i !== k).join('\n'); draw(); }
        };
        raf = requestAnimationFrame(step);
      }
      ta.addEventListener('input', draw);
      root.append(
        h('div', { class: 'grid-auto' }, field(h, 'Options (one per line)', ta), h('div', {}, field(h, 'Remove the winner after each spin', removeBox, { check: true }), h('div', { class: 'toolbar' }, spinBtn), out)),
        h('div', { class: 'canvas-wrap', style: 'max-width:420px;margin:0 auto' }, canvas),
        h('p', { class: 'muted' }, 'Add one option per line. Give an option extra slices with “name * 3”. The winner is chosen with a cryptographically secure random number before the wheel starts.'),
      );
      draw();
      return () => cancelAnimationFrame(raf);
    },
  },

  // ---- Planners -------------------------------------------------------------------------------
  {
    id: 'party-food-quantity', name: 'Party food and drink quantity', type: 'calc', group: 'Food and party planning',
    desc: 'Estimate snacks, main course, soft drinks, water and ice for a house party or get-together.',
    keywords: ['party food calculator', 'how much food for party', 'snacks per person', 'drinks per person', 'ice per person', 'birthday party food', 'house party'],
    inputs: [
      int('adults', 'Adults', 20, { min: 0, max: 10000 }),
      int('kids', 'Children (count as half)', 6, { min: 0, max: 10000 }),
      num('hours', 'Party length', 4, { gt: 0, max: 24, unit: 'hours' }),
      sel('meal', 'Food served', 'meal', [['snacks', 'Snacks / starters only'], ['meal', 'Starters + full meal']]),
      int('drinkers', 'Adults drinking alcohol', 0, { min: 0, max: 10000 }),
      check('hot', 'Hot weather (more drinks and ice)', true),
    ],
    compute({ adults, kids, hours, meal, drinkers, hot }) {
      if (drinkers > adults) fail('Adults drinking alcohol cannot exceed the number of adults');
      const g = adults + kids / 2;
      if (g <= 0) fail('Add at least one guest');
      const people = adults + kids;
      const extraH = Math.max(0, hours - 1);
      const pieces = meal === 'meal' ? 4 + 2 * Math.min(extraH, 2) : 6 + 4 * extraH;
      const hotF = hot ? 1.25 : 1;
      const softL = people * (0.5 + 0.25 * extraH) * hotF;
      const drinks = drinkers ? drinkers * (2 + extraH) : 0;
      return {
        rows: [
          { label: 'Starter / snack pieces', value: Math.ceil(g * pieces), fmt: 'int', hint: `${pieces} per adult` },
          meal === 'meal' && { label: 'Cooked rice / biryani', value: round(g * 0.2, 1), unit: 'kg', hint: '200 g per adult' },
          meal === 'meal' && { label: 'Rotis / naans', value: Math.ceil(g * 3), fmt: 'int' },
          meal === 'meal' && { label: 'Curries and dal (total)', value: round(g * 0.3, 1), unit: 'kg', hint: '300 g per adult across all dishes' },
          meal === 'meal' && { label: 'Dessert portions', value: Math.ceil(people * 1.1), fmt: 'int' },
          { label: 'Soft drinks and juice', value: round(softL, 1), unit: 'litres' },
          { label: 'Drinking water', value: round(people * (0.5 + 0.25 * hours) * hotF, 1), unit: 'litres' },
          { label: 'Ice', value: round(people * (hot ? 1 : 0.5), 1), unit: 'kg' },
          drinks > 0 && { label: 'Alcoholic drinks (servings)', value: Math.ceil(drinks), fmt: 'int', hint: '2 in the first hour, then 1 per hour' },
          drinks > 0 && { label: '…as 650 ml beer bottles (if all beer)', value: Math.ceil((drinks * 330) / 650), fmt: 'int' },
          drinks > 0 && { label: '…as 750 ml wine/spirit bottles', value: `${Math.ceil(drinks / 5)} wine (5 glasses each) or ${Math.ceil(drinks / 12)} spirits (≈12 × 60 ml pegs)` },
          { label: 'Plates / cups / napkins', value: `${Math.ceil(people * 1.5)} / ${Math.ceil(people * 3)} / ${Math.ceil(people * 3)}` },
        ],
      };
    },
    formula: 'Children count as half an adult for food.\nSnacks only: 6 pieces in the first hour, 4 per hour after. With a meal: 4 pieces plus 2 per extra hour (up to 2 hours).\nSoft drinks: 0.5 L per person in the first hour, 0.25 L per hour after (+25% in hot weather). Ice: 0.5–1 kg per person.',
    note: PARTY_NOTE,
  },
  {
    id: 'wedding-food-quantity', name: 'Wedding food quantity per guest', type: 'calc', group: 'Food and party planning',
    desc: 'Estimate cooked quantities for an Indian wedding buffet: starters, rice, rotis, curries, dal, sweets and drinks.',
    keywords: ['wedding food calculator', 'catering quantity', 'food per guest', 'shaadi khana', 'buffet quantity', 'reception food', 'caterer estimate'],
    inputs: [
      int('guests', 'Adult guests', 300, { min: 1, max: 100000 }),
      int('kids', 'Children (count as half)', 40, { min: 0, max: 100000 }),
      int('gravies', 'Main-course curries (excluding dal)', 3, { min: 1, max: 8 }),
      int('sweets', 'Sweet dishes', 2, { min: 0, max: 6 }),
      check('starters', 'Starters served', true),
      check('nonveg', 'Non-veg dishes included', false),
      int('buffer', 'Safety margin', 10, { min: 0, max: 50, unit: '%' }),
    ],
    compute({ guests, kids, gravies, sweets, starters, nonveg, buffer }) {
      const g = (guests + kids / 2) * (1 + buffer / 100);
      const perCurry = gravies <= 2 ? 0.15 : gravies <= 4 ? 0.1 : 0.08;
      const rows = [
        { label: 'Guests to cater for', value: Math.ceil(g), fmt: 'int', hint: 'Adults + half the children + margin' },
        starters && { label: 'Starter pieces', value: Math.ceil(g * 6), fmt: 'int', hint: '6 per guest' },
        { label: 'Cooked rice / pulao / biryani', value: round(g * 0.15, 1), unit: 'kg', hint: '150 g per guest (≈ 60 g raw)' },
        { label: 'Rotis / naans / puris', value: Math.ceil(g * 2.5), fmt: 'int' },
        { label: 'Each curry', value: round(g * perCurry, 1), unit: 'kg', hint: `${Math.round(perCurry * 1000)} g per guest per curry` },
        nonveg && { label: 'Chicken/mutton (raw, with bone)', value: round(g * 0.15, 1), unit: 'kg', hint: '150 g per guest' },
        { label: 'Dal', value: round(g * 0.1, 1), unit: 'kg', hint: '100 g cooked per guest' },
        { label: 'Raita / curd', value: round(g * 0.08, 1), unit: 'kg' },
        { label: 'Salad', value: round(g * 0.05, 1), unit: 'kg' },
        sweets > 0 && { label: 'Each sweet dish', value: round(g * (sweets === 1 ? 0.1 : 0.06), 1), unit: 'kg', hint: 'or 2 pieces per guest per sweet' },
        { label: 'Ice cream', value: round(g * 0.1, 1), unit: 'litres' },
        { label: 'Drinking water', value: Math.ceil(g * 1), fmt: 'int', unit: 'litres' },
        { label: 'Soft drinks / welcome drinks', value: round(g * 0.3, 1), unit: 'litres' },
      ];
      return rows;
    },
    formula: 'Per guest (cooked): rice 150 g, 2.5 rotis, curries 300 g in total split between dishes, dal 100 g, raita 80 g, salad 50 g, sweets ~120 g in total, ice cream 100 ml, water 1 L.\nChildren count as half a guest; the safety margin covers extra guests and second helpings.',
    note: PARTY_NOTE,
  },
  {
    id: 'pizza-value-comparison', name: 'Pizza size value comparison', type: 'calc', group: 'Food and party planning',
    desc: 'Compare pizza sizes and prices by area to find which one gives the most pizza per rupee.',
    keywords: ['pizza calculator', 'pizza size comparison', 'which pizza is better value', 'pizza area', 'medium vs large pizza', 'price per square inch'],
    inputs: [
      sel('unit', 'Size in', 'in', [['in', 'inches'], ['cm', 'centimetres']]),
      num('d1', 'Pizza 1 diameter', 7, { gt: 0, max: 200 }), num('p1', 'Pizza 1 price', 249, { gt: 0, max: 1e7, unit: '₹' }),
      num('d2', 'Pizza 2 diameter', 10, { gt: 0, max: 200 }), num('p2', 'Pizza 2 price', 459, { gt: 0, max: 1e7, unit: '₹' }),
      num('d3', 'Pizza 3 diameter', 12, { gt: 0, max: 200, optional: true }), num('p3', 'Pizza 3 price', 699, { gt: 0, max: 1e7, unit: '₹', optional: true }),
    ],
    compute({ unit, d1, p1, d2, p2, d3, p3 }) {
      if ((d3 == null) !== (p3 == null)) fail('Enter both size and price for pizza 3, or leave both blank');
      const list = [[d1, p1], [d2, p2], ...(d3 != null ? [[d3, p3]] : [])].map(([d, p], i) => {
        const area = (Math.PI * d * d) / 4;
        return { i: i + 1, d, p, area, per: p / area };
      });
      const best = list.reduce((a, b) => (b.per < a.per ? b : a));
      const small = Math.min(...list.map((x) => x.area));
      const u = unit === 'in' ? 'sq in' : 'sq cm';
      return {
        rows: [
          { label: 'Best value', value: `Pizza ${best.i} (${fmt(best.d)} ${unit === 'in' ? '″' : 'cm'})` },
          ...list.map((x) => ({ label: `Pizza ${x.i} price per ${u}`, value: round(x.per, 2), fmt: 'money', unit: '₹' })),
          { label: `Pizza 2 vs pizza 1 area`, value: `${fmt(round(list[1].area / list[0].area, 2))}× the pizza for ${fmt(round(p2 / p1, 2))}× the price` },
        ],
        table: { head: ['Pizza', `Diameter (${unit})`, `Area (${u})`, 'Price (₹)', `₹ per ${u}`, 'Size vs smallest'], rows: list.map((x) => [x.i, x.d, round(x.area, 1), x.p, round(x.per, 2), `${fmt(round(x.area / small, 2))}×`]) },
      };
    },
    formula: 'Area = π × d² ÷ 4. Doubling the diameter gives 4× the pizza. Value = price ÷ area (lower is better).',
  },

  // ---- Counters -------------------------------------------------------------------------------
  {
    id: 'tally-counter', name: 'Tally counter', type: 'custom', group: 'Counters and random picks',
    desc: 'A big on-screen click counter for people, laps, rounds or stock, with keyboard shortcuts and a custom step.',
    keywords: ['tally counter', 'click counter', 'clicker', 'people counter', 'counter online', 'head count', 'japa counter', 'rep counter'],
    render(root, { h, copy }) {
      let count = 0;
      const history = [];
      const big = h('div', { class: 'big mono', style: 'font-size:4.5rem;text-align:center', 'aria-live': 'polite' }, '0');
      const stepIn = h('input', { type: 'number', value: '1', min: '1', max: '1000', step: '1', style: 'max-width:8em' });
      const step = () => Math.min(1000, Math.max(1, Math.round(+stepIn.value) || 1));
      const set = (n) => { history.push(count); if (history.length > 1000) history.shift(); count = n; big.textContent = fmt(count, 'int'); };
      const inc = () => set(count + step());
      const dec = () => set(count - step());
      const onKey = (e) => {
        if (e.target.closest?.('input, textarea, select, button')) return;
        if (e.code === 'Space' || e.key === 'ArrowUp' || e.key === '+' || e.key === '=') { e.preventDefault(); inc(); } else if (e.key === 'ArrowDown' || e.key === '-') { e.preventDefault(); dec(); } else if (e.key === 'z' && (e.ctrlKey || e.metaKey) && history.length) { e.preventDefault(); count = history.pop(); big.textContent = fmt(count, 'int'); }
      };
      root.append(
        h('div', { class: 'card' }, big,
          h('div', { class: 'toolbar', style: 'justify-content:center' },
            h('button', { type: 'button', class: 'btn primary', style: 'font-size:1.6rem;min-width:5em', onclick: inc }, '+'),
            h('button', { type: 'button', class: 'btn', style: 'font-size:1.6rem;min-width:3em', onclick: dec }, '−'))),
        h('div', { class: 'toolbar' }, field(h, 'Step', stepIn),
          h('button', { type: 'button', class: 'btn', onclick: () => { if (history.length) { count = history.pop(); big.textContent = fmt(count, 'int'); } } }, 'Undo'),
          h('button', { type: 'button', class: 'btn', onclick: () => set(0) }, 'Reset'),
          h('button', { type: 'button', class: 'btn', onclick: () => copy(String(count)) }, 'Copy')),
        h('p', { class: 'muted' }, 'Keyboard: Space / ↑ / + to count up, ↓ / − to count down, Ctrl+Z to undo. The count resets if you leave the page.'),
      );
      document.addEventListener('keydown', onKey);
      return () => document.removeEventListener('keydown', onKey);
    },
  },
  {
    id: 'scoreboard', name: 'Scoreboard', type: 'custom', group: 'Counters and random picks',
    desc: 'Simple scoreboard for 2–6 teams or players with +1/+2/+3, undo and editable names, for games and quizzes.',
    keywords: ['scoreboard', 'score keeper', 'score counter', 'quiz scoreboard', 'game score', 'carrom score', 'cricket score', 'points table'],
    render(root, { h, copy }) {
      const teams = [{ name: 'Team A', score: 0 }, { name: 'Team B', score: 0 }];
      const undo = [];
      const board = h('div', { class: 'grid-auto' });
      const add = (i, d) => { undo.push([i, teams[i].score]); teams[i].score += d; paint(); };
      function paint() {
        const top = Math.max(...teams.map((t) => t.score));
        board.replaceChildren(...teams.map((t, i) => {
          const nameIn = h('input', { type: 'text', value: t.name, maxlength: '30', 'aria-label': `Name of team ${i + 1}` });
          nameIn.addEventListener('input', () => { t.name = nameIn.value; });
          return h('div', { class: 'card' }, nameIn,
            h('div', { class: 'big mono', style: `font-size:3.5rem;text-align:center${t.score === top && top > 0 ? ';color:var(--accent, #0a7)' : ''}`, 'aria-live': 'polite' }, String(t.score)),
            h('div', { class: 'toolbar', style: 'justify-content:center' },
              ...[1, 2, 3].map((d) => h('button', { type: 'button', class: d === 1 ? 'btn primary' : 'btn', onclick: () => add(i, d) }, `+${d}`)),
              h('button', { type: 'button', class: 'btn', onclick: () => add(i, -1) }, '−1')));
        }));
      }
      root.append(board,
        h('div', { class: 'toolbar' },
          h('button', { type: 'button', class: 'btn', onclick: () => { const u = undo.pop(); if (u && teams[u[0]]) { teams[u[0]].score = u[1]; paint(); } } }, 'Undo'),
          h('button', { type: 'button', class: 'btn', onclick: () => { if (teams.length < 6) { teams.push({ name: `Team ${String.fromCharCode(65 + teams.length)}`, score: 0 }); paint(); } } }, 'Add team'),
          h('button', { type: 'button', class: 'btn', onclick: () => { if (teams.length > 2) { teams.pop(); undo.length = 0; paint(); } } }, 'Remove last team'),
          h('button', { type: 'button', class: 'btn', onclick: () => { teams.forEach((t) => { t.score = 0; }); undo.length = 0; paint(); } }, 'Reset scores'),
          h('button', { type: 'button', class: 'btn', onclick: () => copy(teams.map((t) => `${t.name}: ${t.score}`).join('\n')) }, 'Copy scores')));
      paint();
    },
  },
  

  // ---- Gaming ---------------------------------------------------------------------------------
  {
    id: 'mouse-sensitivity-converter', name: 'Mouse sensitivity converter', type: 'calc', group: 'PC gaming',
    desc: 'Convert mouse sensitivity between CS2, Valorant, Overwatch 2, Apex and more so your aim feels the same.',
    keywords: ['sensitivity converter', 'sens converter', 'cs2 to valorant', 'valorant to cs2', 'cm/360', 'mouse sensitivity', 'overwatch sens', 'apex sens'],
    inputs: [
      sel('from', 'From game', 'cs2', gameOpts),
      num('sens', 'Sensitivity', 1.5, { gt: 0, max: 1e4 }),
      num('dpi', 'Mouse DPI', 800, { gt: 0, max: 1e5 }),
      sel('to', 'To game', 'valorant', gameOpts),
      num('dpi2', 'New DPI (blank = same)', null, { gt: 0, max: 1e5, optional: true }),
      num('yawFrom', 'Custom yaw – from game', null, { gt: 0, max: 100, optional: true, help: 'Degrees per count at sensitivity 1' }),
      num('yawTo', 'Custom yaw – to game', null, { gt: 0, max: 100, optional: true }),
    ],
    compute({ from, sens, dpi, to, dpi2, yawFrom, yawTo }) {
      const y1 = yawOf(from, yawFrom);
      const y2 = yawOf(to, yawTo);
      const d2 = dpi2 ?? dpi;
      const s2 = (sens * y1 * dpi) / (y2 * d2);
      const cm = cm360(y1, sens, dpi);
      return [
        { label: 'New sensitivity', value: round(s2, 4) || s2 },
        { label: 'cm per 360°', value: round(cm, 2), unit: 'cm' },
        { label: 'Inches per 360°', value: round(cm / 2.54, 2), unit: 'in' },
        { label: 'eDPI (from)', value: round(sens * dpi, 2) },
        { label: 'eDPI (to)', value: round(s2 * d2, 2) },
      ];
    },
    formula: 'Angle per count = yaw × sensitivity. Same feel when yaw₁ × sens₁ × DPI₁ = yaw₂ × sens₂ × DPI₂.\ncm/360 = 360 ÷ (yaw × sens × DPI) × 2.54.\nHip-fire only; scoped/ADS multipliers differ by game.',
  },
  {
    id: 'edpi-calculator', name: 'eDPI calculator', type: 'calc', group: 'PC gaming',
    desc: 'Calculate eDPI (DPI × sensitivity) and cm/360 to compare your aim settings with other players.',
    keywords: ['edpi', 'edpi calculator', 'effective dpi', 'valorant edpi', 'cs2 edpi', 'dpi sensitivity', 'cm/360'],
    inputs: [
      num('dpi', 'Mouse DPI', 800, { gt: 0, max: 1e5 }),
      num('sens', 'In-game sensitivity', 0.35, { gt: 0, max: 1e4 }),
      sel('game', 'Game (for cm/360)', 'valorant', gameOpts),
      num('yaw', 'Custom yaw', null, { gt: 0, max: 100, optional: true }),
      num('target', 'Target eDPI (optional)', null, { gt: 0, max: 1e7, optional: true }),
    ],
    compute({ dpi, sens, game, yaw, target }) {
      const y = yawOf(game, yaw);
      const cm = cm360(y, sens, dpi);
      return [
        { label: 'eDPI', value: round(dpi * sens, 2) },
        { label: 'cm per 360°', value: round(cm, 2), unit: 'cm' },
        { label: 'Inches per 360°', value: round(cm / 2.54, 2), unit: 'in' },
        target != null && { label: `Sensitivity for eDPI ${fmt(target)} at ${fmt(dpi)} DPI`, value: round(target / dpi, 4) || target / dpi },
      ];
    },
    formula: 'eDPI = DPI × sensitivity. eDPI only compares players within the same game; use cm/360 across games.',
  },
  {
    id: 'fps-frame-time', name: 'FPS ↔ frame time', type: 'units', group: 'PC gaming',
    desc: 'Convert frames per second to frame time in milliseconds and back, e.g. 144 FPS = 6.94 ms per frame.',
    keywords: ['fps to ms', 'frame time', 'ms to fps', 'refresh rate', 'hz to ms', 'frametime', '60 fps ms', '144 hz'],
    from: 'fps', to: 'ms', value: 144,
    units: [
      { id: 'fps', label: 'Frames per second (FPS / Hz)', to: (x) => 1 / x, from: (s) => 1 / s, aliases: ['fps', 'hz', 'hertz', 'frames per second', 'refresh rate'] },
      ['ms', 'Frame time (milliseconds)', 1e-3, ['millisecond', 'milliseconds', 'frame time']],
      ['us', 'Frame time (microseconds)', 1e-6, ['µs', 'microsecond', 'microseconds']],
      ['s', 'Frame time (seconds)', 1, ['second', 'seconds', 'sec']],
      { id: 'fpm', label: 'Frames per minute', to: (x) => 60 / x, from: (s) => 60 / s, aliases: ['frames per minute'] },
    ],
    formula: 'Frame time (ms) = 1000 ÷ FPS. 30 FPS = 33.3 ms, 60 = 16.7 ms, 120 = 8.33 ms, 144 = 6.94 ms, 240 = 4.17 ms.',
  },
];
