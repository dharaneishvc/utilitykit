// Pipe-delimited table data: one row per line, cells split at "|". Text is kept in NFC so typed Devanagari matches the filter.

export const rows = (text) => text.normalize('NFC').trim().split('\n').map((line) => line.split('|').map((cell) => cell.trim()));

export const section = (topic, text) => rows(text).map((cells) => [topic, ...cells]);
