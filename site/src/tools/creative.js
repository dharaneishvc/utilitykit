import { fail } from '../core/kit.js';
import { humanDuration } from '../lib/physics-core.js';
import { parseColor, rgbToHex, rgbToHsl, rgbToHsv, rgbToCmyk, fmtRgb, fmtHsl, fmtHsv, fmtCmyk, luminance, contrastRatio, palette } from '../lib/creative-color.js';
import { SHARPS, FLATS, SCALES, parseNote, noteName, midiToFreq, freqToNote, transposeText, isChord, transposeChord, spell, intervalName, diatonicTriads, bpmFromTaps } from '../lib/creative-music.js';

const pos = (id, label, unit, value, extra = {}) => ({ id, label, type: 'number', unit, value, gt: 0, ...extra });
const num = (id, label, unit, value, extra = {}) => ({ id, label, type: 'number', unit, value, ...extra });
const r4 = (x) => +x.toPrecision(6);
const PHI = (1 + Math.sqrt(5)) / 2;

const SENSORS = [
  ['ff', 'Full frame (36 × 24 mm)', 36, 24],
  ['apsh', 'APS-H (27.9 × 18.6 mm)', 27.9, 18.6],
  ['apsc', 'APS-C Nikon/Sony/Fujifilm (23.5 × 15.6 mm)', 23.5, 15.6],
  ['canon', 'APS-C Canon (22.3 × 14.9 mm)', 22.3, 14.9],
  ['mft', 'Micro Four Thirds (17.3 × 13 mm)', 17.3, 13],
  ['one', '1-inch (13.2 × 8.8 mm)', 13.2, 8.8],
  ['p17', '1/1.7-inch (7.6 × 5.7 mm)', 7.6, 5.7],
  ['p23', '1/2.3-inch (6.17 × 4.55 mm)', 6.17, 4.55],
  ['mf', 'Medium format (44 × 33 mm)', 44, 33],
];
const FF_DIAG = Math.hypot(36, 24);
const sensorIn = (value = 'ff', custom = false) => ({ id: 'sensor', label: 'Sensor', type: 'select', value, options: [...SENSORS.map((s) => [s[0], s[1]]), ...(custom ? [['custom', 'Custom size']] : [])] });
function sensor(id, w, h) {
  const [, name, sw, sh] = id === 'custom' ? [id, 'Custom', w, h] : SENSORS.find((s) => s[0] === id);
  const crop = FF_DIAG / Math.hypot(sw, sh);
  return { name, w: sw, h: sh, crop, coc: 0.03 / crop };
}

const shutterText = (t) => (t < 0.4 ? `1/${r4(1 / t)} s` : t < 60 ? `${r4(t)} s` : humanDuration(t));

const NOTE_OPTS = SHARPS.map((n, i) => [String(i), n === FLATS[i] ? n : `${n} / ${FLATS[i]}`]);
const TUNINGS = {
  standard: ['Standard (E A D G B E)', 'E2 A2 D3 G3 B3 E4'],
  dropd: ['Drop D (D A D G B E)', 'D2 A2 D3 G3 B3 E4'],
  halfdown: ['Half-step down (E♭ A♭ D♭ G♭ B♭ E♭)', 'Eb2 Ab2 Db3 Gb3 Bb3 Eb4'],
  dadgad: ['DADGAD', 'D2 A2 D3 G3 A3 D4'],
  openg: ['Open G (D G D G B D)', 'D2 G2 D3 G3 B3 D4'],
  opend: ['Open D (D A D F♯ A D)', 'D2 A2 D3 F#3 A3 D4'],
  bass: ['Bass 4-string (E A D G)', 'E1 A1 D2 G2'],
  ukulele: ['Ukulele (G C E A)', 'G4 C4 E4 A4'],
};

const NOTE_VALUES = [['Whole (1/1)', 4], ['Half (1/2)', 2], ['Quarter (1/4)', 1], ['Eighth (1/8)', 0.5], ['Sixteenth (1/16)', 0.25], ['Thirty-second (1/32)', 0.125], ['Sixty-fourth (1/64)', 0.0625]];

const ND = [[1, 'ND2', 0.3], [2, 'ND4', 0.6], [3, 'ND8', 0.9], [4, 'ND16', 1.2], [5, 'ND32', 1.5], [6, 'ND64', 1.8], [7, 'ND128', 2.1], [8, 'ND256', 2.4], [9, 'ND500', 2.7], [10, 'ND1000', 3.0], [13, 'ND8000', 3.9], [15, 'ND32000', 4.5], [20, 'ND1000000', 6.0]];

const PRINTS = [['4 × 6 in', 6, 4], ['5 × 7 in', 7, 5], ['8 × 10 in', 10, 8], ['A4 (8.27 × 11.69 in)', 11.69, 8.27], ['11 × 14 in', 14, 11], ['A3 (11.69 × 16.54 in)', 16.54, 11.69], ['12 × 18 in', 18, 12], ['16 × 20 in', 20, 16], ['20 × 30 in', 30, 20]];

function colourRows(rgb) {
  const hex = rgbToHex(rgb);
  return [
    { label: 'HEX', value: hex },
    { label: 'RGB', value: fmtRgb(rgb) },
    { label: 'HSL', value: fmtHsl(rgbToHsl(rgb)) },
    { label: 'HSV / HSB', value: fmtHsv(rgbToHsv(rgb)) },
    { label: 'CMYK', value: fmtCmyk(rgbToCmyk(rgb)) },
  ];
}

export default [
  // ---------- Music ----------
  {
    id: 'bpm-delay-calculator', name: 'BPM to delay and reverb calculator', type: 'calc', group: 'Music theory and tempo',
    desc: 'Delay times in milliseconds for every note value (straight, dotted, triplet) at a tempo, plus reverb timing.',
    keywords: ['bpm to ms', 'delay time', 'tempo', 'reverb pre-delay', 'note length', 'echo', 'music production', 'taal'],
    inputs: [pos('bpm', 'Tempo', 'BPM', 120, { max: 1000 })],
    compute({ bpm }) {
      const q = 60000 / bpm;
      const pre = q / 16;
      return {
        rows: [
          { label: 'Quarter note', value: q, unit: 'ms', fmt: 2 },
          { label: 'Eighth note', value: q / 2, unit: 'ms', fmt: 2 },
          { label: 'Bar (4/4)', value: q * 4, unit: 'ms', fmt: 2 },
          { label: 'Reverb pre-delay (1/64 note)', value: pre, unit: 'ms', fmt: 1 },
          { label: 'Reverb decay (1/2 note − pre-delay)', value: q * 2 - pre, unit: 'ms', fmt: 0 },
        ],
        table: {
          head: ['Note', 'Straight (ms)', 'Dotted (ms)', 'Triplet (ms)', 'Straight (Hz)'],
          rows: NOTE_VALUES.map(([n, beats]) => [n, +(q * beats).toFixed(2), +(q * beats * 1.5).toFixed(2), +((q * beats * 2) / 3).toFixed(2), +(1000 / (q * beats)).toFixed(3)]),
        },
      };
    },
    formula: 'Quarter note (ms) = 60 000 / BPM; dotted = × 1.5; triplet = × 2/3',
    note: 'Reverb timings are common starting points to keep the tail in time with the song.',
  },
  {
    id: 'tap-tempo', name: 'Tap tempo (BPM counter)', type: 'custom', group: 'Music theory and tempo',
    desc: 'Tap a button or the space bar in time with the music to measure its tempo in BPM.',
    keywords: ['tap tempo', 'bpm counter', 'beats per minute', 'tempo finder', 'metronome', 'song bpm', 'laya'],
    formula: 'BPM = 60 000 × (taps − 1) / time between first and last tap (last 8 intervals averaged). Pausing over 2 s starts again.',
    render(root, { h }) {
      let taps = [];
      const bpmEl = h('div', { class: 'big' }, '—');
      const info = h('div', { class: 'muted' }, 'Tap the button (or press Space / T) in rhythm.');
      const show = () => {
        const b = bpmFromTaps(taps);
        bpmEl.textContent = b ? `${b.toFixed(1)} BPM` : '—';
        info.textContent = b ? `${taps.length} taps · ${(60000 / b).toFixed(0)} ms per beat` : taps.length ? 'Keep tapping…' : 'Tap the button (or press Space / T) in rhythm.';
      };
      const tap = () => {
        const now = performance.now();
        if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
        taps.push(now);
        show();
      };
      const reset = () => { taps = []; show(); };
      const onKey = (e) => {
        if ((e.code === 'Space' || e.key === 't' || e.key === 'T') && !/^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(e.target?.tagName || '')) {
          e.preventDefault();
          tap();
        }
      };
      window.addEventListener('keydown', onKey);
      root.append(h('div', { class: 'card' }, bpmEl, info, h('div', { class: 'toolbar' },
        h('button', { class: 'btn primary', onclick: tap }, 'Tap'),
        h('button', { class: 'btn', onclick: reset }, 'Reset'))));
      return () => window.removeEventListener('keydown', onKey);
    },
  },
  {
    id: 'note-frequency', name: 'Note to frequency converter', type: 'calc', group: 'Music theory and tempo',
    desc: 'Frequency of any musical note (12-TET, A4 = 440 Hz or custom) or the nearest note and cents for a frequency.',
    keywords: ['note frequency', 'pitch', 'hz to note', 'a440', 'tuning', 'midi number', 'cents', 'swar', 'sur'],
    inputs: [
      { id: 'mode', label: 'Convert', type: 'select', value: 'note', options: [['note', 'Note → frequency'], ['freq', 'Frequency → note']] },
      { id: 'note', label: 'Note', type: 'text', value: 'A4', maxLength: 10, placeholder: 'A4, C#5, Bb3' },
      pos('f', 'Frequency', 'Hz', 261.63, { max: 1e6 }),
      pos('a4', 'Reference A4', 'Hz', 440, { max: 2000 }),
    ],
    compute({ mode, note, f, a4 }) {
      let midi;
      let freq;
      let cents = 0;
      if (mode === 'note') {
        midi = parseNote(note);
        if (midi < -24 || midi > 200) fail('Octave out of range');
        freq = midiToFreq(midi, a4);
      } else {
        ({ midi, cents } = freqToNote(f, a4));
        freq = f;
      }
      const pc = ((midi % 12) + 12) % 12;
      return {
        rows: [
          mode === 'note' ? { label: 'Frequency', value: freq, unit: 'Hz', fmt: 3 } : { label: 'Nearest note', value: noteName(midi) + (SHARPS[pc] !== FLATS[pc] ? ` / ${noteName(midi, true)}` : '') },
          mode === 'freq' ? { label: 'Offset from that note', value: cents, unit: 'cents', fmt: 1 } : { label: 'Note', value: noteName(midi) },
          mode === 'freq' ? { label: 'Exact note frequency', value: midiToFreq(midi, a4), unit: 'Hz', fmt: 3 } : null,
          { label: 'MIDI note number', value: midi, fmt: 'int' },
          { label: 'Wavelength in air (343 m/s)', value: 343 / freq, unit: 'm', fmt: 3 },
          { label: 'Period', value: 1000 / freq, unit: 'ms', fmt: 4 },
        ],
        table: { head: ['Octave', 'Note', 'Frequency (Hz)'], rows: Array.from({ length: 9 }, (_, o) => [o, noteName(12 * (o + 1) + pc), +midiToFreq(12 * (o + 1) + pc, a4).toFixed(2)]) },
      };
    },
    formula: 'f = A4 × 2^((n − 69) / 12), n = MIDI note number (A4 = 69, middle C = C4 = 60)\ncents = 1200 × log₂(f / f_note)',
  },
  {
    id: 'chord-transposer', name: 'Chord transposer', type: 'calc', group: 'Music theory and tempo',
    desc: 'Transpose a chord chart or song sheet up or down by semitones (capo/key change), keeping lyrics intact.',
    keywords: ['transpose chords', 'chord transposer', 'key change', 'capo', 'song chords', 'guitar chords', 'scale change'],
    inputs: [
      { id: 'text', label: 'Chords / song sheet', type: 'textarea', value: 'G  D/F#  Em  C\nAmazing [G]grace how [C]sweet the [G]sound\nAm7  D7sus4  Gmaj7', maxLength: 20000 },
      { id: 'n', label: 'Transpose by', type: 'int', unit: 'semitones', value: 2, min: -12, max: 12 },
      { id: 'acc', label: 'Accidentals', type: 'select', value: 'auto', options: [['auto', 'Keep style (auto)'], ['sharp', 'Sharps (♯)'], ['flat', 'Flats (♭)']] },
    ],
    compute({ text, n, acc }) {
      if (!text.trim()) fail('Paste some chords to transpose');
      const out = transposeText(text, n, acc);
      const chords = [...new Set((text.match(/\[[^\]]+\]|\S+/g) || []).map((w) => w.replace(/^\[|\]$/g, '')).filter(isChord))].slice(0, 200);
      return {
        rows: [{ label: 'Transposed', value: out }],
        table: chords.length ? { head: ['Original', 'Transposed'], rows: chords.map((c) => [c, transposeChord(c, n, acc)]) } : undefined,
      };
    },
    formula: 'Every chord root and slash-bass note moves by the chosen number of semitones (12 = one octave).',
    note: 'Chords in [brackets] are always transposed; other lines are changed only if every word on them is a chord, so lyrics stay intact.',
  },
  {
    id: 'scale-chord-finder', name: 'Scale and chord finder', type: 'calc', group: 'Music theory and tempo',
    desc: 'Notes and intervals of any scale, mode or chord from any root, with the diatonic chords of the key.',
    keywords: ['scale finder', 'chord finder', 'notes in scale', 'chord notes', 'modes', 'pentatonic', 'diatonic chords', 'raag', 'sargam'],
    inputs: [
      { id: 'root', label: 'Root', type: 'select', value: '0', options: NOTE_OPTS },
      { id: 'kind', label: 'Scale or chord', type: 'select', value: 'major', options: Object.entries(SCALES).map(([k, [name]]) => [k, k.startsWith('c-') ? `Chord: ${name}` : name]) },
      { id: 'acc', label: 'Spell with', type: 'select', value: 'auto', options: [['auto', 'Auto'], ['sharp', 'Sharps'], ['flat', 'Flats']] },
    ],
    compute({ root, kind, acc }) {
      const r = +root;
      const [name, steps] = SCALES[kind];
      const flats = acc === 'flat' || (acc === 'auto' && [5, 10, 3, 8, 1, 6].includes(r));
      const notes = spell(r, steps, flats);
      const rootName = (flats ? FLATS : SHARPS)[r];
      const rows = [
        { label: `${rootName} ${name}`, value: notes.join(' – ') },
        { label: 'Intervals', value: steps.map(intervalName).join(' ') },
        { label: 'Semitone steps', value: steps.slice(1).map((s, i) => s - steps[i]).join('-') || '—' },
      ];
      if (steps.length === 7 && !kind.startsWith('c-')) {
        const triads = diatonicTriads(r, steps, flats);
        return { rows, table: { head: ['Degree', 'Chord', 'Note'], rows: triads.map((t, i) => [t.degree, t.chord, notes[i]]) } };
      }
      return { rows, table: { head: ['Interval', 'Note', 'Semitones'], rows: steps.map((s, i) => [intervalName(s), notes[i], s]) } };
    },
    formula: 'Notes = root + interval pattern (in semitones). Major = W-W-H-W-W-W-H.',
    note: 'Spelling uses one accidental style throughout, so a few keys may show enharmonic names (e.g. A♯ for B♭).',
  },
  {
    id: 'guitar-fret-positions', name: 'Guitar fret positions and fret spacing', type: 'calc', group: 'Music theory and tempo',
    desc: 'Where a note sits on every string of a guitar, bass or ukulele, or fret distances from the nut for a scale length.',
    keywords: ['guitar fretboard', 'fret positions', 'note on guitar', 'fret calculator', 'fret spacing', 'scale length', 'luthier', 'bass', 'ukulele'],
    inputs: [
      { id: 'mode', label: 'Show', type: 'select', value: 'find', options: [['find', 'Where a note is on the fretboard'], ['spacing', 'Fret distances from the nut']] },
      { id: 'note', label: 'Note', type: 'select', value: '9', options: NOTE_OPTS },
      { id: 'tuning', label: 'Tuning', type: 'select', value: 'standard', options: Object.entries(TUNINGS).map(([k, [n]]) => [k, n]) },
      { id: 'frets', label: 'Number of frets', type: 'int', value: 22, min: 1, max: 36 },
      pos('scale', 'Scale length', 'mm', 648, { max: 2000, help: 'Fender 648 mm (25.5″), Gibson 628 mm (24.75″)' }),
    ],
    compute({ mode, note, tuning, frets, scale }) {
      if (mode === 'spacing') {
        const rows = [];
        for (let n = 1; n <= frets; n++) {
          const d = scale - scale / 2 ** (n / 12);
          rows.push([n, +d.toFixed(2), +(d - (scale - scale / 2 ** ((n - 1) / 12))).toFixed(2), +(d / 25.4).toFixed(3)]);
        }
        return {
          rows: [
            { label: '12th fret (octave) from nut', value: scale / 2, unit: 'mm', fmt: 2 },
            { label: `Fret ${frets} from nut`, value: rows[frets - 1][1], unit: 'mm', fmt: 2 },
            { label: 'First fret spacing', value: rows[0][2], unit: 'mm', fmt: 2 },
          ],
          table: { head: ['Fret', 'From nut (mm)', 'From previous fret (mm)', 'From nut (in)'], rows },
        };
      }
      const strings = TUNINGS[tuning][1].split(' ').map(parseNote).reverse();
      const pc = +note;
      const table = strings.map((open, i) => {
        const pos = [];
        for (let f = (pc - open + 120) % 12; f <= frets; f += 12) pos.push(`${f} (${noteName(open + f)})`);
        return [`${i + 1} (${noteName(open)})`, pos.join(', ') || '—'];
      });
      const count = table.reduce((a, r) => a + (r[1] === '—' ? 0 : r[1].split(',').length), 0);
      return {
        rows: [{ label: `Positions of ${NOTE_OPTS[pc][1]}`, value: count, unit: 'places', fmt: 'int' }, { label: 'Tuning', value: TUNINGS[tuning][1] }],
        table: { head: ['String (open note)', 'Frets (note with octave)'], rows: table },
      };
    },
    formula: 'Note at fret n = open string + n semitones.\nFret distance from nut = L − L / 2^(n/12) (equal temperament).',
  },

  // ---------- Photography ----------
  {
    id: 'depth-of-field', name: 'Depth of field calculator', type: 'calc', group: 'Photographic optics',
    desc: 'Near and far limits of sharp focus, total depth of field and hyperfocal distance for any camera and lens.',
    keywords: ['depth of field', 'dof', 'focus range', 'circle of confusion', 'bokeh', 'aperture', 'portrait', 'hyperfocal'],
    inputs: [
      pos('f', 'Focal length', 'mm', 50, { max: 5000 }),
      pos('n', 'Aperture f-number', 'f/', 2.8, { max: 128 }),
      pos('s', 'Subject distance', 'm', 3, { max: 1e6 }),
      sensorIn(),
    ],
    compute({ f, n, s, sensor: sid }) {
      const { coc } = sensor(sid);
      const S = s * 1000;
      if (S <= f) fail('Subject must be farther away than the focal length');
      const H = (f * f) / (n * coc) + f;
      const near = (S * (H - f)) / (H + S - 2 * f);
      const far = S < H ? (S * (H - f)) / (H - S) : Infinity;
      const inf = !Number.isFinite(far);
      return [
        { label: 'Total depth of field', value: inf ? 'Infinite' : `${r4((far - near) / 1000)} m` },
        { label: 'Near limit', value: near / 1000, unit: 'm', fmt: 3 },
        { label: 'Far limit', value: inf ? 'Infinity' : `${r4(far / 1000)} m` },
        { label: 'In front of subject', value: (S - near) / 1000, unit: 'm', fmt: 3 },
        { label: 'Behind subject', value: inf ? 'Infinity' : `${r4((far - S) / 1000)} m` },
        { label: 'Hyperfocal distance', value: H / 1000, unit: 'm', fmt: 2 },
        { label: 'Circle of confusion', value: coc, unit: 'mm', fmt: 4 },
      ];
    },
    formula: 'H = f²/(N·c) + f\nNear = s(H − f)/(H + s − 2f),  Far = s(H − f)/(H − s) (∞ when s ≥ H)',
    note: 'Circle of confusion c = 0.030 mm ÷ crop factor (standard 8×10 print viewed at 25 cm).',
  },
  {
    id: 'hyperfocal-distance', name: 'Hyperfocal distance calculator', type: 'calc', group: 'Photographic optics',
    desc: 'Hyperfocal distance for landscapes: focus here and everything from half that distance to infinity is sharp.',
    keywords: ['hyperfocal distance', 'landscape focus', 'focus to infinity', 'depth of field', 'zone focusing'],
    inputs: [pos('f', 'Focal length', 'mm', 24, { max: 5000 }), pos('n', 'Aperture f-number', 'f/', 11, { max: 128 }), sensorIn()],
    compute({ f, n, sensor: sid }) {
      const { coc } = sensor(sid);
      const H = (f * f) / (n * coc) + f;
      return {
        rows: [
          { label: 'Hyperfocal distance', value: H / 1000, unit: 'm', fmt: 2 },
          { label: 'Sharp from (near limit)', value: H / 2000, unit: 'm', fmt: 2 },
          { label: 'Sharp to', value: 'Infinity' },
        ],
        table: {
          head: ['Aperture', 'Hyperfocal (m)', 'Near limit (m)'],
          rows: [1.4, 2, 2.8, 4, 5.6, 8, 11, 16, 22].map((a) => { const x = (f * f) / (a * coc) + f; return [`f/${a}`, +(x / 1000).toFixed(2), +(x / 2000).toFixed(2)]; }),
        },
      };
    },
    formula: 'H = f² / (N·c) + f, c = 0.030 mm / crop factor',
  },
  {
    id: 'exposure-value', name: 'Exposure value (EV) calculator', type: 'calc', group: 'Exposure',
    desc: 'Exposure value from aperture, shutter speed and ISO, normalised to ISO 100, with approximate scene brightness.',
    keywords: ['exposure value', 'ev', 'ev100', 'exposure triangle', 'light meter', 'sunny 16', 'shutter speed', 'aperture iso'],
    inputs: [
      pos('n', 'Aperture f-number', 'f/', 8, { max: 128 }),
      pos('t', 'Shutter speed', 's', '1/125', { help: 'Type fractions like 1/125', max: 1e6 }),
      pos('iso', 'ISO', '', 100, { max: 1e7 }),
    ],
    compute({ n, t, iso }) {
      const ev = Math.log2((n * n) / t);
      const ev100 = ev - Math.log2(iso / 100);
      const scene = ev100 >= 15 ? 'Bright sun on sand or snow / sunny day (Sunny 16)' : ev100 >= 12 ? 'Hazy sun to cloudy-bright daylight' : ev100 >= 9 ? 'Overcast day / open shade' : ev100 >= 6 ? 'Bright interior / sunset' : ev100 >= 2 ? 'Home interior / street at night' : ev100 >= -2 ? 'Candlelight / dim interior' : 'Moonlight / night sky';
      return [
        { label: 'EV at ISO 100 (EV₁₀₀)', value: ev100, fmt: 2 },
        { label: 'EV (settings only)', value: ev, fmt: 2 },
        { label: 'Typical scene', value: scene },
        { label: 'Approx. illuminance', value: 2.5 * 2 ** ev100, unit: 'lux' },
        { label: 'Shutter speed', value: shutterText(t) },
      ];
    },
    formula: 'EV = log₂(N² / t),  EV₁₀₀ = EV − log₂(ISO / 100),  illuminance ≈ 2.5 × 2^EV₁₀₀ lux (C = 250)',
  },
  {
    id: 'nd-filter', name: 'ND filter exposure calculator', type: 'calc', group: 'Exposure',
    desc: 'New shutter speed after adding a neutral density filter (ND8, ND64, ND1000 …) for long exposures.',
    keywords: ['nd filter', 'neutral density', 'long exposure', 'nd1000', 'big stopper', 'shutter speed', 'stops'],
    inputs: [
      pos('t', 'Shutter speed without filter', 's', '1/60', { help: 'Type fractions like 1/60', max: 1e6 }),
      { id: 'stops', label: 'Filter', type: 'select', value: '10', options: ND.map(([s, n, d]) => [String(s), `${n} — ${s} stop${s > 1 ? 's' : ''} (OD ${d.toFixed(1)})`]) },
    ],
    compute({ t, stops }) {
      const s = +stops;
      const nt = t * 2 ** s;
      return {
        rows: [
          { label: 'New shutter speed', value: shutterText(nt) },
          { label: 'In seconds', value: nt, unit: 's' },
          { label: 'Light reduction', value: 2 ** s, unit: '×', fmt: 'int' },
        ],
        table: { head: ['Filter', 'Stops', 'Shutter speed'], rows: ND.map(([x, n]) => [n, x, shutterText(t * 2 ** x)]) },
      };
    },
    formula: 'new time = base time × 2^stops;  stops = optical density / 0.3',
    note: 'Use Bulb mode beyond 30 s. Strong ND filters may need extra time for reciprocity or colour cast.',
  },
  {
    id: 'crop-factor', name: 'Crop factor and equivalent focal length calculator', type: 'calc', group: 'Photographic optics',
    desc: 'Crop factor of a sensor and the full-frame equivalent focal length and aperture of a lens.',
    keywords: ['crop factor', 'equivalent focal length', '35mm equivalent', 'aps-c', 'micro four thirds', 'sensor size', 'full frame equivalent'],
    inputs: [
      sensorIn('apsc', true),
      pos('w', 'Custom sensor width', 'mm', 23.5, { max: 200 }),
      pos('h', 'Custom sensor height', 'mm', 15.6, { max: 200 }),
      pos('f', 'Lens focal length', 'mm', 35, { max: 5000 }),
      pos('n', 'Lens aperture', 'f/', 1.8, { max: 128 }),
    ],
    compute({ sensor: sid, w, h, f, n }) {
      const s = sensor(sid, w, h);
      return [
        { label: 'Crop factor', value: s.crop, fmt: 2 },
        { label: 'Equivalent focal length (35 mm)', value: f * s.crop, unit: 'mm', fmt: 1 },
        { label: 'Equivalent aperture (depth of field)', value: `f/${+(n * s.crop).toFixed(1)}` },
        { label: 'Sensor diagonal', value: Math.hypot(s.w, s.h), unit: 'mm', fmt: 2 },
        { label: 'Sensor area vs full frame', value: ((s.w * s.h) / 864) * 100, fmt: 'pct' },
      ];
    },
    formula: 'crop = 43.27 mm (full-frame diagonal) / sensor diagonal;  equivalent focal = f × crop',
    note: 'Equivalent aperture matters for depth of field and total light, not for exposure settings.',
  },
  {
    id: 'field-of-view', name: 'Field of view calculator', type: 'calc', group: 'Photographic optics',
    desc: 'Horizontal, vertical and diagonal angle of view of a lens, and the scene width covered at a distance.',
    keywords: ['field of view', 'angle of view', 'fov', 'aov', 'lens coverage', 'focal length angle', 'cctv'],
    inputs: [pos('f', 'Focal length', 'mm', 50, { max: 5000 }), sensorIn('ff', true), pos('w', 'Custom sensor width', 'mm', 36, { max: 200 }), pos('h', 'Custom sensor height', 'mm', 24, { max: 200 }), num('d', 'Subject distance (optional)', 'm', 10, { optional: true, gt: 0 })],
    compute({ f, sensor: sid, w, h, d }) {
      const s = sensor(sid, w, h);
      const ang = (x) => (2 * Math.atan(x / (2 * f)) * 180) / Math.PI;
      return [
        { label: 'Horizontal angle of view', value: ang(s.w), unit: '°', fmt: 1 },
        { label: 'Vertical angle of view', value: ang(s.h), unit: '°', fmt: 1 },
        { label: 'Diagonal angle of view', value: ang(Math.hypot(s.w, s.h)), unit: '°', fmt: 1 },
        d != null ? { label: 'Frame width at distance', value: (d * s.w) / f, unit: 'm', fmt: 2 } : null,
        d != null ? { label: 'Frame height at distance', value: (d * s.h) / f, unit: 'm', fmt: 2 } : null,
      ];
    },
    formula: 'AOV = 2·atan(sensor dimension / (2·f));  coverage = distance × dimension / f',
    note: 'Rectilinear lens focused at infinity (close focus narrows the angle slightly).',
  },
  {
    id: 'astro-500-npf-rule', name: '500 rule and NPF rule calculator', type: 'calc', group: 'Exposure',
    desc: 'Longest shutter speed for sharp, untrailed stars using the 500 rule and the more accurate NPF rule.',
    keywords: ['500 rule', 'npf rule', 'astrophotography', 'star trails', 'milky way', 'night sky', 'shutter speed'],
    inputs: [
      pos('f', 'Focal length', 'mm', 24, { max: 5000 }),
      pos('n', 'Aperture f-number', 'f/', 2.8, { max: 128 }),
      sensorIn(),
      pos('p', 'Pixel pitch', 'µm', 5.9, { max: 100, help: 'Sensor width (mm) ÷ horizontal pixels × 1000' }),
    ],
    compute({ f, n, sensor: sid, p }) {
      const { crop } = sensor(sid);
      return [
        { label: 'NPF rule', value: (35 * n + 30 * p) / f, unit: 's', fmt: 1 },
        { label: '500 rule', value: 500 / (f * crop), unit: 's', fmt: 1 },
        { label: '300 rule (high-resolution sensors)', value: 300 / (f * crop), unit: 's', fmt: 1 },
        { label: 'Equivalent focal length', value: f * crop, unit: 'mm', fmt: 0 },
      ];
    },
    formula: '500 rule: t = 500 / (f × crop)\nNPF (simplified): t = (35·N + 30·p) / f, p = pixel pitch in µm',
    note: 'NPF assumes stars near the celestial equator; near the poles you can expose longer.',
  },
  {
    id: 'print-size-dpi', name: 'Print size and DPI calculator', type: 'calc', group: 'Colour, design and print',
    desc: 'Print size from image pixels and DPI, pixels needed for a print, or the effective DPI of a print.',
    keywords: ['print size', 'dpi', 'ppi', 'pixels to inches', 'photo print', 'resolution', 'megapixels', 'poster'],
    inputs: [
      { id: 'mode', label: 'Calculate', type: 'select', value: 'size', options: [['size', 'Print size from pixels and DPI'], ['pixels', 'Pixels needed for a print size'], ['dpi', 'DPI from pixels and print size']] },
      { id: 'w', label: 'Image width', type: 'int', unit: 'px', value: 6000, min: 1, max: 1e6 },
      { id: 'h', label: 'Image height', type: 'int', unit: 'px', value: 4000, min: 1, max: 1e6 },
      pos('dpi', 'Print resolution', 'DPI', 300, { max: 10000 }),
      pos('pw', 'Print width', '', 12, { max: 10000 }),
      pos('ph', 'Print height', '', 8, { max: 10000 }),
      { id: 'unit', label: 'Print unit', type: 'select', value: 'in', options: [['in', 'inches'], ['cm', 'cm']] },
    ],
    compute({ mode, w, h, dpi, pw, ph, unit }) {
      const k = unit === 'cm' ? 2.54 : 1;
      const [pwi, phi] = [pw / k, ph / k];
      let rows;
      if (mode === 'size') {
        rows = [
          { label: 'Print size', value: `${r4(w / dpi)} × ${r4(h / dpi)} in` },
          { label: 'Print size', value: `${r4((w / dpi) * 2.54)} × ${r4((h / dpi) * 2.54)} cm` },
        ];
      } else if (mode === 'pixels') {
        const [x, y] = [Math.ceil(pwi * dpi), Math.ceil(phi * dpi)];
        rows = [
          { label: 'Pixels needed', value: `${x} × ${y} px` },
          { label: 'Megapixels needed', value: (x * y) / 1e6, fmt: 1 },
        ];
      } else {
        const long = Math.max(w, h) / Math.max(pwi, phi);
        const short = Math.min(w, h) / Math.min(pwi, phi);
        const eff = Math.min(long, short);
        rows = [
          { label: 'Effective DPI', value: eff, fmt: 0 },
          { label: 'Quality', value: eff >= 300 ? 'Excellent (≥ 300 DPI)' : eff >= 200 ? 'Good (200–300 DPI)' : eff >= 150 ? 'Fair for large prints viewed from afar' : 'Low — may look soft or pixelated' },
        ];
      }
      rows.push({ label: 'Image megapixels', value: (w * h) / 1e6, fmt: 1 });
      return {
        rows,
        table: {
          head: ['Print size', 'DPI from this image', 'Quality'],
          rows: PRINTS.map(([n, a, b]) => {
            const d = Math.min(Math.max(w, h) / a, Math.min(w, h) / b);
            return [n, Math.round(d), d >= 300 ? 'Excellent' : d >= 200 ? 'Good' : d >= 150 ? 'Fair' : 'Low'];
          }),
        },
      };
    },
    formula: 'print size (in) = pixels / DPI;  pixels = inches × DPI;  1 in = 2.54 cm',
    note: '300 DPI is the usual photo-lab standard; posters viewed from a distance look fine at 150 DPI.',
  },

  // ---------- Colour and design ----------
  {
    id: 'color-converter', name: 'Colour converter (HEX, RGB, HSL, HSV, CMYK)', type: 'calc', group: 'Colour, design and print',
    desc: 'Convert a colour between HEX, RGB, HSL, HSV/HSB and CMYK; pick it or type any of those formats.',
    keywords: ['color converter', 'colour converter', 'hex to rgb', 'rgb to hex', 'hsl', 'cmyk', 'hsv', 'color picker', 'rang'],
    inputs: [
      { id: 'color', label: 'Pick a colour', type: 'color', value: '#3366cc' },
      { id: 'text', label: 'Or type a colour', type: 'text', value: '', maxLength: 60, placeholder: '#ff8800, rgb(255,136,0), hsl(32,100%,50%), cmyk(0,47,100,0)' },
    ],
    compute({ color, text }) {
      const rgb = parseColor(text.trim() ? text : color);
      return [
        ...colourRows(rgb),
        { label: 'Decimal', value: rgb.r * 65536 + rgb.g * 256 + rgb.b, fmt: 'raw' },
        { label: 'Relative luminance', value: luminance(rgb), fmt: 4 },
        { label: 'Best text colour on it', value: contrastRatio(rgb, { r: 0, g: 0, b: 0 }) >= contrastRatio(rgb, { r: 255, g: 255, b: 255 }) ? 'Black' : 'White' },
      ];
    },
    formula: 'HSL/HSV from max/min of R, G, B; CMYK: K = 1 − max(R,G,B)/255, C = (1 − R/255 − K)/(1 − K) …',
    note: 'CMYK here is the simple device-independent formula; printers use ICC colour profiles for exact results.',
  },
  {
    id: 'wcag-contrast-checker', name: 'WCAG contrast checker', type: 'calc', group: 'Colour, design and print',
    desc: 'Contrast ratio between text and background colours with WCAG 2.x AA and AAA pass/fail results.',
    keywords: ['contrast checker', 'wcag', 'accessibility', 'a11y', 'contrast ratio', 'aa', 'aaa', 'color contrast'],
    inputs: [
      { id: 'fg', label: 'Text colour', type: 'color', value: '#767676' },
      { id: 'bg', label: 'Background colour', type: 'color', value: '#ffffff' },
    ],
    compute({ fg, bg }) {
      const [a, b] = [parseColor(fg), parseColor(bg)];
      const r = contrastRatio(a, b);
      const v = (min) => (r >= min ? 'Pass' : 'Fail');
      return {
        rows: [
          { label: 'Contrast ratio', value: `${(Math.floor(r * 100) / 100).toFixed(2)} : 1` },
          { label: 'AA normal text (4.5:1)', value: v(4.5) },
          { label: 'AA large text (3:1)', value: v(3) },
          { label: 'AAA normal text (7:1)', value: v(7) },
          { label: 'AAA large text (4.5:1)', value: v(4.5) },
          { label: 'UI components & graphics (3:1)', value: v(3) },
        ],
        table: { head: ['Colour', 'HEX', 'Relative luminance'], rows: [['Text', rgbToHex(a), +luminance(a).toFixed(4)], ['Background', rgbToHex(b), +luminance(b).toFixed(4)]] },
      };
    },
    formula: 'ratio = (L₁ + 0.05) / (L₂ + 0.05),  L = 0.2126R + 0.7152G + 0.0722B (linearised sRGB)',
    note: 'Large text = 24 px regular or 18.66 px (14 pt) bold and above. Ratio is truncated, not rounded, before comparing.',
  },
  {
    id: 'color-palette-generator', name: 'Colour palette generator', type: 'calc', group: 'Colour, design and print',
    desc: 'Complementary, analogous, triadic, tetradic, monochrome, tint and shade palettes from a base colour.',
    keywords: ['color palette', 'colour scheme', 'complementary color', 'analogous', 'triadic', 'tints and shades', 'color wheel', 'design'],
    inputs: [
      { id: 'color', label: 'Base colour', type: 'color', value: '#3366cc' },
      { id: 'scheme', label: 'Scheme', type: 'select', value: 'complementary', options: [['complementary', 'Complementary'], ['analogous', 'Analogous'], ['split', 'Split-complementary'], ['triadic', 'Triadic'], ['tetradic', 'Tetradic (square)'], ['monochrome', 'Monochrome (lightness)'], ['tints', 'Tints (mix with white)'], ['shades', 'Shades (mix with black)']] },
    ],
    compute({ color, scheme }) {
      const list = palette(parseColor(color), scheme);
      return {
        rows: [{ label: 'Palette', value: list.join('  ') }],
        table: { head: ['#', 'HEX', 'RGB', 'HSL'], rows: list.map((hex, i) => { const c = parseColor(hex); return [i + 1, hex, fmtRgb(c), fmtHsl(rgbToHsl(c))]; }) },
      };
    },
    formula: 'Hue rotations on the HSL colour wheel: complementary 180°, analogous ±30°, split 150°/210°, triadic 120°, tetradic 90°.',
  },
  {
    id: 'golden-ratio-layout', name: 'Golden ratio layout calculator', type: 'calc', group: 'Colour, design and print',
    desc: 'Split a width by the golden ratio (φ ≈ 1.618) for layouts and build a golden type scale from a base font size.',
    keywords: ['golden ratio', 'phi', '1.618', 'layout', 'typography scale', 'design', 'fibonacci', 'grid'],
    inputs: [pos('w', 'Total width', 'px', 1200, { max: 1e6 }), pos('font', 'Base font size', 'px', 16, { max: 1000 })],
    compute({ w, font }) {
      const big = w / PHI;
      return {
        rows: [
          { label: 'Main column', value: big, unit: 'px', fmt: 1 },
          { label: 'Sidebar', value: w - big, unit: 'px', fmt: 1 },
          { label: 'Golden height for this width', value: w / PHI, unit: 'px', fmt: 1 },
          { label: 'Line height for base font', value: font * PHI, unit: 'px', fmt: 1 },
        ],
        table: { head: ['Step', 'Font size (px)', 'rem (16 px root)'], rows: [-2, -1, 0, 1, 2, 3, 4].map((k) => [k === 0 ? 'Base' : k > 0 ? `+${k}` : String(k), +(font * PHI ** k).toFixed(2), +((font * PHI ** k) / 16).toFixed(3)]) },
      };
    },
    formula: 'φ = (1 + √5) / 2 ≈ 1.6180;  larger = width / φ,  smaller = width − larger;  type scale = base × φⁿ',
  },
];
