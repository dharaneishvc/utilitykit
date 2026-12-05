// Line-based input parsing shared by the electrical power tools. Pure: no DOM access.
import { fail } from '../core/kit.js';

/** Non-blank lines of `text`, each split into trimmed cells on commas, semicolons or tabs. */
export function csvLines(text, label, max) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) fail(`${label}: enter at least one line`);
  if (lines.length > max) fail(`${label}: enter at most ${max} lines`);
  return lines.map((l) => l.split(/[,;\t]+/).map((c) => c.trim()));
}
