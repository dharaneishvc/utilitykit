import { round, isoDate, UserError } from '../core/kit.js';
import { C, TA } from '../lib/inputs.js';
import { fmtRemaining, phaseAt, totalMs } from '../lib/datetime-timer.js';
import { createClock, experience, nextStart, parseSections, parseStints, planRows, sectionPhases, ymdText } from '../lib/datetime-careers.js';

// The same beeper as the other timers in datetime.js, which keeps its copy private.
function beeper() {
  let ctx = null;
  return {
    unlock() {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!ctx && AC) ctx = new AC();
      if (ctx?.state === 'suspended') ctx.resume();
    },
    beep(times = 1) {
      if (!ctx) return;
      for (let i = 0; i < times; i++) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t = ctx.currentTime + i * 0.3;
        osc.frequency.value = 880;
        gain.gain.setValueAtTime(0.25, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.25);
      }
    },
    close() {
      ctx?.close();
      ctx = null;
    },
  };
}

function sectionTimer(root, { h }) {
  const clock = createClock();
  const sound = beeper();
  const pageTitle = document.title;
  let phases = [];
  let error = '';
  let seen = 0; // index of the section last reached
  let over = false;

  const box = h('textarea', { rows: 4, maxlength: 1000, spellcheck: 'false', value: 'Verbal, 40\nLogic and DI, 40\nQuant, 40', oninput: reset });
  const big = h('div', { class: 'big mono', role: 'timer', 'aria-live': 'off' });
  const status = h('div', { class: 'muted', role: 'status' });
  const left = h('div', { class: 'muted' });
  const plan = h('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': 'Section schedule' });
  const startBtn = h('button', { class: 'btn primary', type: 'button', onclick: toggle }, 'Start');
  const skipBtn = h('button', { class: 'btn', type: 'button', onclick: skip }, 'Skip section');
  const sounds = h('input', { type: 'checkbox', checked: true });

  function rebuild() {
    error = '';
    phases = [];
    plan.replaceChildren();
    try {
      const sections = parseSections(box.value);
      phases = sectionPhases(sections);
      plan.replaceChildren(h('table', {},
        h('thead', {}, h('tr', {}, ['Section', 'Minutes', 'Stopwatch at its end'].map((t) => h('th', { scope: 'col' }, t)))),
        h('tbody', {}, planRows(sections).map((r) => h('tr', {}, r.map((c) => h('td', {}, String(c))))))));
    } catch (e) {
      if (!(e instanceof UserError)) throw e;
      error = e.message;
    }
    box.setAttribute('aria-invalid', String(Boolean(error)));
    startBtn.disabled = skipBtn.disabled = !phases.length;
  }

  function update() {
    const ms = clock.elapsed();
    const p = phaseAt(phases, ms);
    const all = totalMs(phases);
    big.textContent = phases.length ? fmtRemaining(p.remaining) : '00:00';
    status.textContent = error || (!phases.length ? 'Add a section above' : p.done ? 'Time’s up!' : `${p.phase.label} · section ${p.index + 1} of ${phases.length}`);
    left.textContent = phases.length ? `Total time left: ${fmtRemaining(all - Math.min(ms, all))}` : '';
    if (p.index !== seen) {
      if (clock.running && sounds.checked) sound.beep(p.done ? 3 : 1);
      seen = p.index;
    }
    if (p.done && phases.length && !over) {
      over = true;
      clock.pause();
      startBtn.textContent = 'Start';
      box.disabled = false;
    }
    if (p.done && phases.length) document.title = 'Time’s up!';
    else if (clock.running) document.title = `${big.textContent} · ${p.phase.label}`;
  }

  function toggle() {
    if (clock.running) {
      clock.pause();
      startBtn.textContent = 'Resume';
      box.disabled = false;
      return;
    }
    sound.unlock();
    if (over) reset();
    clock.start();
    startBtn.textContent = 'Pause';
    box.disabled = true;
    update();
  }

  function skip() {
    const to = nextStart(phases, clock.elapsed());
    if (to == null) return;
    clock.seek(to);
    update();
  }

  function reset() {
    clock.reset();
    over = false;
    seen = 0;
    startBtn.textContent = 'Start';
    box.disabled = false;
    document.title = pageTitle;
    rebuild();
    update();
  }

  root.append(
    h('label', { class: 'field' }, h('span', {}, 'Sections: name and minutes, one per line'), box),
    h('div', { class: 'card' }, big, status, left),
    h('div', { class: 'toolbar' }, startBtn, h('button', { class: 'btn', type: 'button', onclick: reset }, 'Reset'), skipBtn, h('label', {}, sounds, ' Beep')),
    plan,
  );
  reset();
  const id = setInterval(update, 200);
  return () => {
    clearInterval(id);
    sound.close();
    document.title = pageTitle;
  };
}

const gapText = (g) => (g == null ? '—' : g > 0 ? `${g} day${g === 1 ? '' : 's'}` : g === 0 ? 'None' : `Overlaps ${-g} day${g === -1 ? '' : 's'}`);

export default [
  {
    id: 'mock-test-sectional-timer', name: 'Mock test sectional timer', type: 'custom', group: 'Timers and stopwatches', keepAwake: true,
    desc: 'Exam-style countdown through sections of different lengths with a beep at each switch and a skip button.',
    keywords: ['mock test timer', 'sectional timer', 'exam timer', 'cat sectional time', 'ibps prelims timer', 'section wise timer', 'test countdown', 'practice test timer', 'bank exam sectional timing', 'rrb ntpc mock timer', 'sectonal timer'],
    render: sectionTimer,
  },
  {
    id: 'work-experience-calculator', name: 'Work experience calculator', type: 'calc', group: 'Date arithmetic',
    desc: 'Total work experience from several jobs, merging overlaps and showing gaps between them.',
    keywords: ['experience calculator', 'total work experience', 'service period calculator', 'years of experience', 'tenure calculator', 'resume experience', 'employment gap', 'experience certificate', 'anubhav', 'teaching experience', 'work experiance calculator'],
    inputs: [
      TA('stints', 'Jobs: start and end dates, one job per line', '2019-07-01, 2022-03-31\n2022-06-15, 2024-12-31', {
        maxLength: 4000, help: 'Dates as YYYY-MM-DD or DD-MM-YYYY; write "today" or "present" for a current job. A job name before the dates is optional. Up to 30 jobs.',
      }),
      C('merge', 'Count overlapping jobs once', true),
      C('inclusive', 'Count the last day as worked', true),
    ],
    compute({ stints, merge, inclusive }) {
      const e = experience(parseStints(stints), { merge, inclusive });
      const t = e.total;
      return {
        rows: [
          { label: 'Total experience', value: ymdText(t) },
          { label: 'Total days', value: e.totalDays, fmt: 'int' },
          { label: 'Total in years', value: round(t.y + (t.m + t.d / 30) / 12, 2), unit: 'years' },
          { label: merge ? 'Overlapping days removed' : 'Overlapping days counted twice', value: e.overlapDays, fmt: 'int' },
        ],
        table: {
          head: ['Job', 'Start', 'End', 'Duration', 'Gap before it'],
          rows: e.jobs.map((j) => [j.label, isoDate(j.start), isoDate(j.end), `${j.span.y}y ${j.span.m}m ${j.span.d}d`, gapText(j.gap)]),
        },
      };
    },
    formula: 'Each job runs from its start date to its end date (the end day included when ticked). With merging, overlapping or back-to-back jobs count each day once.\nDuration = whole months plus the remaining days, as in the date difference calculator. Totals add the jobs month by month and carry 30 days into 1 month.',
    note: '"Total days" is the exact calendar count. Employers and recruitment notices may count only completed months or post-qualification experience, so follow their rule.',
  },
];
