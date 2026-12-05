// Tap-key calculator. Key handling and evaluation live in lib/keypad.js; this file only draws the keys.

import { press, equals, evalText, resultText } from '../lib/keypad.js';

const MAX_HISTORY = 30;

// [key, accessible name, extra class]; keys with no name are read as written.
const MAIN = [
  ['AC', 'Clear all', 'kp-clear'], ['⌫', 'Backspace'], ['%', 'Percent'], ['÷', 'Divide', 'kp-op'],
  ['7'], ['8'], ['9'], ['×', 'Multiply', 'kp-op'],
  ['4'], ['5'], ['6'], ['−', 'Subtract', 'kp-op'],
  ['1'], ['2'], ['3'], ['+', 'Add', 'kp-op'],
  ['(', 'Open bracket'], ['0'], ['.', 'Decimal point'], [')', 'Close bracket'],
  ['±', 'Change sign'], ['Ans', 'Previous answer'], ['=', 'Equals', 'kp-eq'],
];
const SCIENTIFIC = [
  ['sin(', 'Sine'], ['cos(', 'Cosine'], ['tan(', 'Tangent'], ['π', 'Pi'],
  ['asin(', 'Inverse sine'], ['acos(', 'Inverse cosine'], ['atan(', 'Inverse tangent'], ['e', 'Euler number e'],
  ['ln(', 'Natural logarithm'], ['log(', 'Logarithm base 10'], ['sqrt(', 'Square root'], ['²', 'Square'],
  ['^', 'Power'], ['1/x', 'Reciprocal'], ['!', 'Factorial'], ['exp(', 'e to the power'],
];
const KEYBOARD = { '*': '×', x: '×', X: '×', '/': '÷', '-': '−', Enter: '=', Backspace: '⌫', Escape: 'AC', Delete: 'AC', p: 'π' };
const TYPED = new Set([...'0123456789.+()%!^=']);
const LABELS = { 'sqrt(': '√', '²': 'x²', '^': 'xʸ', 'asin(': 'sin⁻¹', 'acos(': 'cos⁻¹', 'atan(': 'tan⁻¹', 'exp(': 'eˣ' };
// Function keys show their name without the bracket; the bracket key itself must keep it.
const label = (k) => LABELS[k] ?? (k.length > 1 ? k.replace(/\($/, '') : k);

export default [
  {
    id: 'keypad-calculator', name: 'Calculator with keypad', type: 'custom', group: 'Arithmetic',
    desc: 'Tap-key calculator with brackets, percent, memory, answer recall, history and optional scientific keys.',
    keywords: ['calculator', 'keypad calculator', 'scientific calculator', 'online calculator', 'tap calculator', 'basic calculator', 'casio calculator', 'calculator with history', 'memory calculator', 'ganak', 'hisab'],
    formula: '200 + 10% means 200 plus 10% of 200 (220), as on a phone calculator; elsewhere % divides by 100. Unclosed brackets are closed for you. Ans is the last answer and M the memory.',
    render(root, { h, fmt, copy }) {
      let state = { text: '', fresh: false };
      let last = null; // the entry just evaluated
      let ans = 0;
      let mem = 0;
      let angle = 'deg';
      let error = '';
      const history = [];
      const ctx = () => ({ ans, mem, angle });

      const exprEl = h('div', { class: 'kp-expr mono' });
      const resultEl = h('output', { class: 'kp-result', 'aria-live': 'polite' });
      const memEl = h('span', { class: 'kp-mem muted small', 'aria-live': 'polite' });
      const display = h('div', {
        class: 'kp-display', tabindex: '0', role: 'group',
        'aria-label': 'Calculator display. Type on your keyboard: Enter calculates, Backspace deletes, Escape clears.',
      }, exprEl, resultEl);
      const historyEl = h('ol', { class: 'kp-history', 'aria-label': 'History' });
      const historyBox = h('div', { class: 'kp-history-box', hidden: true },
        h('div', { class: 'toolbar' },
          h('strong', null, 'History'),
          h('button', { type: 'button', class: 'btn small', onclick: () => { history.length = 0; draw(); } }, 'Clear history')),
        historyEl);

      function draw() {
        exprEl.textContent = state.fresh && last ? `${last.expr} =` : state.text || '0';
        const live = state.fresh ? null : evalText(state.text, ctx());
        let shown = '';
        if (error) shown = error;
        else if (state.fresh && last) shown = fmt(last.value);
        else if (live?.ok && !/^−?\d*\.?\d*$/.test(state.text)) shown = `= ${fmt(live.value)}`;
        resultEl.textContent = shown;
        resultEl.classList.toggle('kp-error', Boolean(error));
        memEl.textContent = mem ? `M = ${fmt(mem)}` : '';
        historyBox.hidden = !history.length;
        historyEl.replaceChildren(...history.map((e) => h('li', null,
          h('button', { type: 'button', class: 'kp-hist', onclick: () => { state = { text: resultText(e.value), fresh: false }; error = ''; draw(); display.focus({ preventScroll: true }); } },
            h('span', { class: 'mono muted' }, e.expr), ' = ', h('strong', null, fmt(e.value))))));
      }

      function key(k) {
        error = '';
        if (k === '=') {
          const r = equals(state, ctx());
          if (r.error) error = r.error;
          else {
            state = r.state;
            last = r.entry;
            ans = r.entry.value;
            history.unshift(r.entry);
            history.length = Math.min(history.length, MAX_HISTORY);
          }
        } else state = press(state, k);
        draw();
      }

      // The value M+ and M− use: the result just shown, or what the typed text evaluates to.
      const current = () => (state.fresh && last ? last.value : evalText(state.text, ctx()).value);
      function memory(op) {
        error = '';
        if (op === 'MR') return key('M');
        if (op === 'MC') mem = 0;
        else {
          const v = current();
          if (v === undefined) error = 'Type a number first';
          else mem += op === 'M+' ? v : -v;
        }
        return draw();
      }

      const keyBtn = ([k, name, cls]) => h('button', {
        type: 'button', class: `btn kp-key ${cls ?? ''}`.trim(), 'aria-label': name ?? k,
        onclick: (e) => {
          key(k);
          if (e.detail > 0) display.focus({ preventScroll: true }); // pointer users can carry on typing
        },
      }, label(k));
      const memBtn = (op, name) => h('button', { type: 'button', class: 'btn small', 'aria-label': name, onclick: () => memory(op) }, op);

      const sci = h('div', { class: 'kp-pad kp-sci', id: 'kp-sci', hidden: true }, SCIENTIFIC.map(keyBtn));
      const modeBtn = h('button', { type: 'button', class: 'btn small', 'aria-label': 'Angle unit: degrees. Press to change.', onclick: () => {
        angle = angle === 'deg' ? 'rad' : 'deg';
        modeBtn.textContent = angle === 'deg' ? 'DEG' : 'RAD';
        modeBtn.setAttribute('aria-label', `Angle unit: ${angle === 'deg' ? 'degrees' : 'radians'}. Press to change.`);
        draw();
      } }, 'DEG');
      const sciBtn = h('button', { type: 'button', class: 'btn small toggle', 'aria-pressed': 'false', 'aria-controls': 'kp-sci', onclick: () => {
        const on = sciBtn.getAttribute('aria-pressed') !== 'true';
        sciBtn.setAttribute('aria-pressed', String(on));
        sci.hidden = !on;
      } }, 'Scientific keys');

      display.addEventListener('keydown', (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        const k = KEYBOARD[e.key] ?? (TYPED.has(e.key) ? e.key : null);
        if (!k) return;
        e.preventDefault();
        e.stopPropagation(); // "/" and "?" belong to the calculator here, not to the page shortcuts
        key(k);
      });

      root.append(h('div', { class: 'kp' },
        display,
        h('div', { class: 'toolbar kp-tools' },
          memBtn('MC', 'Clear memory'), memBtn('MR', 'Recall memory'), memBtn('M+', 'Add to memory'), memBtn('M−', 'Subtract from memory'),
          modeBtn, sciBtn, memEl),
        sci,
        h('div', { class: 'kp-pad' }, MAIN.map(keyBtn)),
        h('div', { class: 'toolbar' },
          h('button', { type: 'button', class: 'btn small', onclick: () => { if (last) copy(String(last.value)); } }, 'Copy last result')),
        historyBox));
      draw();
      return null;
    },
  },
];
