// Music theory helpers: notes, frequencies, transposition, scales, tap tempo. Pure: no DOM.

import { fail } from '../core/kit.js';

export const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const BASE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

const normAcc = (s) => s.replace(/♯/g, '#').replace(/♭/g, 'b');

/** Pitch class (0–11) of a note name like C, F#, Bb, E♭. Returns null if invalid. */
export function pitchClass(name) {
  const m = /^([A-Ga-g])(#{1,2}|b{1,2})?$/.exec(normAcc(String(name).trim()));
  if (!m) return null;
  const acc = m[2] ? (m[2][0] === '#' ? m[2].length : -m[2].length) : 0;
  return (BASE[m[1].toUpperCase()] + acc + 12) % 12;
}

/** MIDI number of a note with octave, e.g. A4 → 69, C#5 → 73, Bb3 → 58. */
export function parseNote(text) {
  const m = /^\s*([A-Ga-g](?:#{1,2}|b{1,2}|♯|♭)?)\s*(-?\d{1,2})\s*$/.exec(String(text ?? ''));
  if (!m) fail('Enter a note with octave, e.g. A4, C#5 or Bb3');
  const pc = pitchClass(m[1]);
  const letter = BASE[m[1][0].toUpperCase()];
  // Octave belongs to the letter: B#3 = C4, Cb4 = B3.
  return (+m[2] + 1) * 12 + letter + (pc - letter + 18) % 12 - 6;
}

export const noteName = (midi, flats = false) => `${(flats ? FLATS : SHARPS)[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
export const midiToFreq = (midi, a4 = 440) => a4 * 2 ** ((midi - 69) / 12);

export function freqToNote(f, a4 = 440) {
  const exact = 69 + 12 * Math.log2(f / a4);
  const midi = Math.round(exact);
  return { midi, cents: (exact - midi) * 100 };
}

// ---------- Chord transposition ----------

const CHORD_RE = /^([A-G](?:#|b|♯|♭)?)((?:maj|min|dim|aug|sus|add|m|M|°|ø|Δ|\+|-|\d|\(|\)|#|b|♯|♭|,|\.)*)(?:\/([A-G](?:#|b|♯|♭)?))?$/;

export const isChord = (token) => CHORD_RE.test(token);

const shift = (root, n, flats) => (flats ? FLATS : SHARPS)[(pitchClass(root) + n + 120) % 12];

/** Transpose one chord symbol by n semitones. accidentals: 'sharp' | 'flat' | 'auto' (keep the chord's own style). */
export function transposeChord(chord, n, accidentals = 'auto') {
  const m = CHORD_RE.exec(chord);
  if (!m) return chord;
  const flats = accidentals === 'flat' || (accidentals === 'auto' && /b|♭/.test(normAcc(m[1] + (m[3] || '')).slice(1)));
  return shift(m[1], n, flats) + m[2] + (m[3] ? '/' + shift(m[3], n, flats) : '');
}

/**
 * Transpose chord text. Chords in [brackets] are always transposed; other lines are transposed only
 * when every word on the line is a chord (so lyric words like "A" are left alone).
 */
export function transposeText(text, n, accidentals = 'auto') {
  return String(text).split('\n').map((line) => {
    const words = line.replace(/\[[^\]]*\]/g, ' ').split(/\s+/).filter(Boolean);
    const chordLine = words.length > 0 && words.every((w) => isChord(w) || /^[|:/x%-]+$/.test(w));
    let out = line.replace(/\[([^\]]+)\]/g, (all, c) => (isChord(c.trim()) ? `[${transposeChord(c.trim(), n, accidentals)}]` : all));
    if (chordLine) out = out.replace(/\S+/g, (w) => (w.startsWith('[') ? w : transposeChord(w, n, accidentals)));
    return out;
  }).join('\n');
}

// ---------- Scales and chords ----------

export const SCALES = {
  major: ['Major (Ionian)', [0, 2, 4, 5, 7, 9, 11]],
  minor: ['Natural minor (Aeolian)', [0, 2, 3, 5, 7, 8, 10]],
  harmonic: ['Harmonic minor', [0, 2, 3, 5, 7, 8, 11]],
  melodic: ['Melodic minor (ascending)', [0, 2, 3, 5, 7, 9, 11]],
  dorian: ['Dorian', [0, 2, 3, 5, 7, 9, 10]],
  phrygian: ['Phrygian', [0, 1, 3, 5, 7, 8, 10]],
  lydian: ['Lydian', [0, 2, 4, 6, 7, 9, 11]],
  mixolydian: ['Mixolydian', [0, 2, 4, 5, 7, 9, 10]],
  locrian: ['Locrian', [0, 1, 3, 5, 6, 8, 10]],
  pentmaj: ['Major pentatonic', [0, 2, 4, 7, 9]],
  pentmin: ['Minor pentatonic', [0, 3, 5, 7, 10]],
  blues: ['Blues', [0, 3, 5, 6, 7, 10]],
  chromatic: ['Chromatic', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]],
  'c-maj': ['Major triad', [0, 4, 7]],
  'c-min': ['Minor triad', [0, 3, 7]],
  'c-dim': ['Diminished triad', [0, 3, 6]],
  'c-aug': ['Augmented triad', [0, 4, 8]],
  'c-sus2': ['sus2', [0, 2, 7]],
  'c-sus4': ['sus4', [0, 5, 7]],
  'c-7': ['Dominant 7th', [0, 4, 7, 10]],
  'c-maj7': ['Major 7th', [0, 4, 7, 11]],
  'c-m7': ['Minor 7th', [0, 3, 7, 10]],
  'c-m7b5': ['Half-diminished (m7♭5)', [0, 3, 6, 10]],
  'c-dim7': ['Diminished 7th', [0, 3, 6, 9]],
  'c-6': ['Major 6th', [0, 4, 7, 9]],
  'c-9': ['Dominant 9th', [0, 4, 7, 10, 14]],
  'c-add9': ['add9', [0, 4, 7, 14]],
};

const INTERVALS = ['1', '♭2', '2', '♭3', '3', '4', '♭5', '5', '♯5/♭6', '6', '♭7', '7'];
export const intervalName = (s) => (s >= 12 ? ['8', '♭9', '9'][s - 12] : INTERVALS[s]);

/** Note names for a root pitch class and interval list. */
export const spell = (root, steps, flats) => steps.map((s) => (flats ? FLATS : SHARPS)[(root + s) % 12]);

/** Diatonic triads of a 7-note scale: [{ degree, root, quality }]. */
export function diatonicTriads(root, steps, flats) {
  const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
  return steps.map((s, i) => {
    const third = (steps[(i + 2) % 7] - s + 12) % 12;
    const fifth = (steps[(i + 4) % 7] - s + 12) % 12;
    const q = third === 4 ? (fifth === 8 ? 'aug' : 'maj') : fifth === 6 ? 'dim' : 'min';
    const name = (flats ? FLATS : SHARPS)[(root + s) % 12];
    const deg = q === 'maj' || q === 'aug' ? roman[i] : roman[i].toLowerCase();
    return { degree: deg + (q === 'dim' ? '°' : q === 'aug' ? '+' : ''), chord: name + (q === 'maj' ? '' : q === 'min' ? 'm' : q === 'dim' ? 'dim' : 'aug') };
  });
}

// ---------- Tap tempo ----------

/** BPM from tap timestamps (ms), averaging up to the last `window` intervals. Null with fewer than 2 taps. */
export function bpmFromTaps(times, window = 8) {
  if (times.length < 2) return null;
  const t = times.slice(-(window + 1));
  return (60000 * (t.length - 1)) / (t[t.length - 1] - t[0]);
}
