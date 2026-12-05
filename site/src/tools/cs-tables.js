// Computer science reference tables: ASCII.

const ASCII_CONTROL = ['NUL Null', 'SOH Start of heading', 'STX Start of text', 'ETX End of text', 'EOT End of transmission', 'ENQ Enquiry', 'ACK Acknowledge', 'BEL Bell', 'BS Backspace', 'HT Horizontal tab', 'LF Line feed (newline)', 'VT Vertical tab', 'FF Form feed', 'CR Carriage return', 'SO Shift out', 'SI Shift in', 'DLE Data link escape', 'DC1 Device control 1 (XON)', 'DC2 Device control 2', 'DC3 Device control 3 (XOFF)', 'DC4 Device control 4', 'NAK Negative acknowledge', 'SYN Synchronous idle', 'ETB End of transmission block', 'CAN Cancel', 'EM End of medium', 'SUB Substitute', 'ESC Escape', 'FS File separator', 'GS Group separator', 'RS Record separator', 'US Unit separator'];
function asciiRow(c) {
  let ch, desc;
  if (c < 32) [ch, desc] = [ASCII_CONTROL[c].split(' ')[0], ASCII_CONTROL[c].split(' ').slice(1).join(' ')];
  else if (c === 32) [ch, desc] = ['SP', 'Space'];
  else if (c === 127) [ch, desc] = ['DEL', 'Delete'];
  else {
    ch = String.fromCharCode(c);
    desc = /[0-9]/.test(ch) ? 'Digit' : /[A-Z]/.test(ch) ? 'Uppercase letter' : /[a-z]/.test(ch) ? 'Lowercase letter' : 'Punctuation / symbol';
  }
  return [c, c.toString(16).toUpperCase().padStart(2, '0'), c.toString(8).padStart(3, '0'), c.toString(2).padStart(7, '0'), ch, desc];
}

export default [
  {
    id: 'ascii-table', name: 'ASCII table', type: 'table', group: 'Data representation',
    desc: 'All 128 ASCII codes with decimal, hexadecimal, octal and binary values, characters and control code names.',
    keywords: ['ascii table', 'ascii codes', 'character codes', 'hex', 'control characters', 'char code', 'utf-8'],
    head: ['Dec', 'Hex', 'Oct', 'Binary', 'Char', 'Description'],
    rows: () => Array.from({ length: 128 }, (_, c) => asciiRow(c)),
  },
];
