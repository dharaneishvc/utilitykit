// Small text helpers shared by the humanities tools.

import { fmt } from '../core/format.js';

/** "1 seat", "8 seats": the number is grouped for display. */
export const plural = (n, word) => `${fmt(n)} ${word}${n === 1 ? '' : 's'}`;

/** "A", "A and B", "A, B and C". */
export const andList = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

/** Reference data written as one "cell | cell | cell" line per row. */
export const rowsOf = (text) => text.trim().split('\n').map((line) => line.split('|').map((c) => c.trim()));
