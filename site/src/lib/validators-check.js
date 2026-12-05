// Pure validators for fixed-format identifiers. Each `check*` returns
// { valid, checks: [[name, ok, detail]], info: [[label, value]], fixed? }.
// Only published structure and checksum rules are used; no live lookups (issuers, banks, PSPs change).

export const clean = (s) => String(s ?? '').toUpperCase().replace(/[\s\-.]/g, '');
const digitsOnly = (s) => String(s ?? '').replace(/[\s\-.]/g, '');
const result = (checks, info = [], extra = {}) => ({ valid: checks.every((c) => c[1]), checks, info, ...extra });

// ---- Verhoeff (Aadhaar) ---------------------------------------------------------------------
const VD = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 0, 6, 7, 8, 9, 5], [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7], [4, 0, 1, 2, 3, 9, 5, 6, 7, 8], [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2], [7, 6, 5, 9, 8, 2, 1, 0, 4, 3], [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const VP = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 5, 7, 6, 2, 8, 3, 0, 9, 4], [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7], [9, 4, 5, 3, 1, 2, 6, 8, 7, 0], [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5], [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];
const VINV = [0, 4, 3, 2, 1, 5, 6, 7, 8, 9];

export function verhoeffValid(num) {
  let c = 0;
  const ds = [...num].reverse();
  for (let i = 0; i < ds.length; i++) c = VD[c][VP[i % 8][+ds[i]]];
  return c === 0;
}
export function verhoeffDigit(num) {
  let c = 0;
  const ds = [...num].reverse();
  for (let i = 0; i < ds.length; i++) c = VD[c][VP[(i + 1) % 8][+ds[i]]];
  return VINV[c];
}

// ---- Luhn -----------------------------------------------------------------------------------
export function luhnSum(num) {
  let sum = 0;
  const ds = [...num].reverse();
  for (let i = 0; i < ds.length; i++) {
    let d = +ds[i];
    if (i % 2) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return sum;
}
export const luhnValid = (num) => luhnSum(num) % 10 === 0;
/** Check digit to append to `body`. */
export const luhnDigit = (body) => (10 - (luhnSum(`${body}0`) % 10)) % 10;

// ---- GS1 (EAN/UPC/GTIN, ISBN-13) ------------------------------------------------------------
/** Check digit to append to `body` (weights 3,1,3… from the right). */
export function gs1Digit(body) {
  let sum = 0;
  const ds = [...body].reverse();
  for (let i = 0; i < ds.length; i++) sum += +ds[i] * (i % 2 ? 1 : 3);
  return (10 - (sum % 10)) % 10;
}

// ---- ISBN-10 --------------------------------------------------------------------------------
export function isbn10Digit(body9) {
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += +body9[i] * (10 - i);
  const c = (11 - (sum % 11)) % 11;
  return c === 10 ? 'X' : String(c);
}

// ---- mod 36 (GSTIN) -------------------------------------------------------------------------
const B36 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export function gstinCheckChar(first14) {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const p = B36.indexOf(first14[i]) * (i % 2 ? 2 : 1);
    sum += Math.floor(p / 36) + (p % 36);
  }
  return B36[(36 - (sum % 36)) % 36];
}

// ---- mod 97 (IBAN) --------------------------------------------------------------------------
export function mod97(s) {
  const num = [...s].map((c) => (c >= 'A' && c <= 'Z' ? String(c.charCodeAt(0) - 55) : c)).join('');
  let r = 0;
  for (let i = 0; i < num.length; i += 7) r = Number(`${r}${num.slice(i, i + 7)}`) % 97;
  return r;
}

// ---- PAN ------------------------------------------------------------------------------------
export const PAN_TYPES = {
  P: 'Individual (person)', C: 'Company', H: 'Hindu Undivided Family (HUF)', F: 'Firm / LLP',
  A: 'Association of Persons (AOP)', T: 'Trust', B: 'Body of Individuals (BOI)', L: 'Local authority',
  J: 'Artificial juridical person', G: 'Government',
};

export function checkPan(raw) {
  const s = clean(raw);
  const shape = /^[A-Z]{5}\d{4}[A-Z]$/.test(s);
  const t = PAN_TYPES[s[3]];
  const checks = [
    ['Length is 10', s.length === 10, `${s.length} characters`],
    ['Pattern AAAAA9999A', shape, shape ? '5 letters, 4 digits, 1 letter' : 'Expected 5 letters, 4 digits, then 1 letter'],
    ['4th character is a holder type', !!t, t ? `${s[3]} = ${t}` : `"${s[3] ?? ''}" is not one of ${Object.keys(PAN_TYPES).join(' ')}`],
  ];
  const info = [];
  if (t) info.push(['Holder type', t]);
  if (shape) info.push([t === PAN_TYPES.P ? '5th letter (initial of surname)' : '5th letter (initial of name)', s[4]]);
  if (shape) info.push(['Sequence number', s.slice(5, 9)]);
  return result(checks, info, { normalized: s });
}

// ---- Aadhaar --------------------------------------------------------------------------------
export function checkAadhaar(raw) {
  const s = digitsOnly(raw);
  const twelve = /^\d{12}$/.test(s);
  const checks = [
    ['12 digits', twelve, /^\d*$/.test(s) ? `${s.length} digits` : 'Contains characters other than digits'],
    ['Does not start with 0 or 1', twelve && !/^[01]/.test(s), twelve ? `Starts with ${s[0]}` : '—'],
    ['Verhoeff checksum', twelve && verhoeffValid(s),
      twelve ? (verhoeffValid(s) ? 'Last digit matches' : `Last digit should be ${verhoeffDigit(s.slice(0, 11))}`) : '—'],
  ];
  return result(checks, twelve ? [['Formatted', `${s.slice(0, 4)} ${s.slice(4, 8)} ${s.slice(8)}`]] : [], { normalized: s });
}

// ---- GSTIN ----------------------------------------------------------------------------------
export const GST_STATES = {
  '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand',
  '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh', 10: 'Bihar', 11: 'Sikkim',
  12: 'Arunachal Pradesh', 13: 'Nagaland', 14: 'Manipur', 15: 'Mizoram', 16: 'Tripura', 17: 'Meghalaya', 18: 'Assam',
  19: 'West Bengal', 20: 'Jharkhand', 21: 'Odisha', 22: 'Chhattisgarh', 23: 'Madhya Pradesh', 24: 'Gujarat',
  25: 'Daman and Diu (old code)', 26: 'Dadra and Nagar Haveli and Daman and Diu', 27: 'Maharashtra',
  28: 'Andhra Pradesh (old code)', 29: 'Karnataka', 30: 'Goa', 31: 'Lakshadweep', 32: 'Kerala', 33: 'Tamil Nadu',
  34: 'Puducherry', 35: 'Andaman and Nicobar Islands', 36: 'Telangana', 37: 'Andhra Pradesh', 38: 'Ladakh',
  97: 'Other territory', 99: 'Centre jurisdiction',
};

export function checkGstin(raw) {
  const s = clean(raw);
  const charset = /^[0-9A-Z]{15}$/.test(s);
  const state = GST_STATES[s.slice(0, 2)];
  const pan = s.slice(2, 12);
  const panOk = /^[A-Z]{5}\d{4}[A-Z]$/.test(pan);
  const tanOk = /^[A-Z]{4}\d{5}[A-Z]$/.test(pan);
  const want = charset ? gstinCheckChar(s) : null;
  const checks = [
    ['Length is 15', s.length === 15, `${s.length} characters`],
    ['Letters and digits only', /^[0-9A-Z]*$/.test(s), /^[0-9A-Z]*$/.test(s) ? 'OK' : 'Contains other characters'],
    ['State code (1–2)', !!state, state ? `${s.slice(0, 2)} = ${state}` : `"${s.slice(0, 2)}" is not a GST state code`],
    ['PAN (3–12)', panOk || tanOk, panOk ? `${pan} (${PAN_TYPES[pan[3]] ?? 'unknown holder type'})` : tanOk ? `${pan} (TAN – tax deductor registration)` : `"${pan}" is not a PAN pattern`],
    ['Entity number (13)', /^[1-9A-Z]$/.test(s[12] ?? ''), s[12] ? `${s[12]} – registration number for this PAN in the state` : '—'],
    ['Checksum (15)', charset && want === s[14], charset ? (want === s[14] ? 'Mod-36 check character matches' : `Should be ${want}`) : '—'],
  ];
  const info = [];
  if (state) info.push(['State', state]);
  if (panOk) info.push(['PAN', pan]);
  if (s[13] && s[13] !== 'Z') info.push(['Note', `14th character is "${s[13]}"; it is "Z" for regular taxpayers`]);
  return result(checks, info, { normalized: s, fixed: charset && want !== s[14] ? s.slice(0, 14) + want : undefined });
}

// ---- IFSC, TAN, UPI -------------------------------------------------------------------------
export function checkIfsc(raw) {
  const s = clean(raw);
  const checks = [
    ['Length is 11', s.length === 11, `${s.length} characters`],
    ['Bank code (1–4) is letters', /^[A-Z]{4}/.test(s), s.slice(0, 4) || '—'],
    ['5th character is 0', s[4] === '0', s[4] === undefined ? '—' : `"${s[4]}"`],
    ['Branch code (6–11) is letters/digits', /^.{5}[A-Z0-9]{6}$/.test(s), s.slice(5) || '—'],
  ];
  const ok = checks.every((c) => c[1]);
  return result(checks, ok ? [['Bank code', s.slice(0, 4)], ['Branch code', s.slice(5)]] : [], { normalized: s });
}

export function checkTan(raw) {
  const s = clean(raw);
  const checks = [
    ['Length is 10', s.length === 10, `${s.length} characters`],
    ['Pattern AAAA99999A', /^[A-Z]{4}\d{5}[A-Z]$/.test(s), '4 letters, 5 digits, 1 letter'],
  ];
  const ok = checks.every((c) => c[1]);
  return result(checks, ok ? [['Jurisdiction (city) code', s.slice(0, 3)], ['Initial of deductor name', s[3]], ['Sequence number', s.slice(4, 9)]] : [], { normalized: s });
}

export function checkUpi(raw) {
  const s = String(raw ?? '').trim();
  const at = s.split('@');
  const [user = '', psp = ''] = at;
  const checks = [
    ['Exactly one @', at.length === 2, `${at.length - 1} found`],
    ['Handle before @ (2–256 of a-z 0-9 . _ -)', /^[A-Za-z0-9._-]{2,256}$/.test(user), user || '—'],
    ['Provider after @ (letters/digits, starts with a letter)', /^[A-Za-z][A-Za-z0-9]{1,63}$/.test(psp), psp || '—'],
    ['No spaces', !/\s/.test(s), /\s/.test(s) ? 'Remove spaces' : 'OK'],
  ];
  return result(checks, checks.every((c) => c[1]) ? [['Handle', user], ['Payment app handle', `@${psp}`]] : [], { normalized: s.toLowerCase() });
}
export const isUpiId = (s) => checkUpi(s).valid;

// ---- IBAN -----------------------------------------------------------------------------------
export const IBAN_LENGTHS = Object.fromEntries(('AD24 AE23 AL28 AT20 AZ28 BA20 BE16 BG22 BH22 BR29 BY28 CH21 CR22 CY28 CZ24 '
  + 'DE22 DK18 DO28 EE20 EG29 ES24 FI18 FO18 FR27 GB22 GE22 GI23 GL18 GR27 GT28 HR21 HU28 IE22 IL23 IQ23 IS26 IT27 JO30 '
  + 'KW30 KZ20 LB28 LC32 LI21 LT20 LU20 LV21 MC27 MD24 ME22 MK19 MR27 MT31 MU30 NL18 NO15 PK24 PL28 PS29 PT25 QA29 RO24 '
  + 'RS22 SA24 SC31 SE24 SI19 SK24 SM27 ST25 SV28 TL23 TN24 TR26 UA29 VA22 VG24 XK20').split(' ').map((x) => [x.slice(0, 2), +x.slice(2)]));

export const ibanCheckDigits = (s) => String(98 - mod97(`${s.slice(4)}${s.slice(0, 2)}00`)).padStart(2, '0');

export function checkIban(raw) {
  const s = clean(raw);
  const cc = s.slice(0, 2);
  const len = IBAN_LENGTHS[cc];
  const shape = /^[A-Z]{2}\d{2}[A-Z0-9]{1,30}$/.test(s);
  const sum = shape ? mod97(s.slice(4) + s.slice(0, 4)) === 1 : false;
  const want = shape ? ibanCheckDigits(s) : null;
  const checks = [
    ['Country code + 2 check digits', /^[A-Z]{2}\d{2}/.test(s), s.slice(0, 4) || '—'],
    ['Letters and digits only', /^[A-Z0-9]*$/.test(s), /^[A-Z0-9]*$/.test(s) ? 'OK' : 'Contains other characters'],
    ['Country uses IBAN', !!len, len ? cc : `"${cc}" is not in the IBAN registry list`],
    ['Length for country', !!len && s.length === len, len ? `${s.length} of ${len} characters` : `${s.length} characters`],
    ['Mod-97 check digits', sum, shape ? (sum ? 'Remainder is 1' : `Check digits should be ${want}`) : '—'],
  ];
  return result(checks, [['Formatted', s.replace(/(.{4})/g, '$1 ').trim()], len && ['Country', cc], ['BBAN (account part)', s.slice(4)]].filter(Boolean), {
    normalized: s, fixed: shape && !sum ? `${cc}${want}${s.slice(4)}` : undefined,
  });
}

// ---- ISBN -----------------------------------------------------------------------------------
export function checkIsbn(raw) {
  const s = clean(raw);
  const info = [];
  let checks;
  let isbn10 = null;
  let isbn13 = null;
  if (/^\d{9}[\dX]$/.test(s)) {
    const want = isbn10Digit(s);
    checks = [['ISBN-10 format', true, '9 digits + check (0–9 or X)'], ['ISBN-10 check digit (mod 11)', want === s[9], want === s[9] ? 'Matches' : `Should be ${want}`]];
    isbn10 = s.slice(0, 9) + want;
    isbn13 = `978${s.slice(0, 9)}${gs1Digit(`978${s.slice(0, 9)}`)}`;
  } else if (/^\d{13}$/.test(s)) {
    const want = String(gs1Digit(s.slice(0, 12)));
    checks = [
      ['ISBN-13 format', true, '13 digits'],
      ['Prefix 978 or 979', /^97[89]/.test(s), s.slice(0, 3)],
      ['ISBN-13 check digit (mod 10)', want === s[12], want === s[12] ? 'Matches' : `Should be ${want}`],
    ];
    isbn13 = s.slice(0, 12) + want;
    if (s.startsWith('978')) isbn10 = s.slice(3, 12) + isbn10Digit(s.slice(3, 12));
  } else if (/^\d{9}$/.test(s) || /^97[89]\d{9}$/.test(s)) {
    checks = [['Check digit missing', true, 'Computed below']];
    if (s.length === 9) { isbn10 = s + isbn10Digit(s); isbn13 = `978${s}${gs1Digit(`978${s}`)}`; } else {
      isbn13 = s + gs1Digit(s);
      if (s.startsWith('978')) isbn10 = s.slice(3) + isbn10Digit(s.slice(3));
    }
  } else {
    checks = [['ISBN-10 or ISBN-13 format', false, `${s.length} characters; expected 10 (last may be X) or 13 digits`]];
  }
  if (isbn13) info.push(['ISBN-13', isbn13]);
  if (isbn10) info.push(['ISBN-10', isbn10]);
  else if (isbn13) info.push(['ISBN-10', 'None (979 prefix has no ISBN-10)']);
  return result(checks, info, { normalized: s, isbn10, isbn13 });
}

// ---- GTIN (EAN-8, UPC-A, EAN-13, GTIN-14) ---------------------------------------------------
export const GTIN_NAMES = { 8: 'EAN-8', 12: 'UPC-A', 13: 'EAN-13', 14: 'GTIN-14' };
export function checkGtin(raw) {
  const s = digitsOnly(raw);
  const name = GTIN_NAMES[s.length];
  const digits = /^\d+$/.test(s);
  const want = digits && name ? gs1Digit(s.slice(0, -1)) : null;
  const checks = [
    ['Digits only', digits, digits ? 'OK' : 'Contains other characters'],
    ['Length 8, 12, 13 or 14', !!name, name ? `${s.length} digits = ${name}` : `${s.length} digits`],
    ['Check digit (weights 3,1)', digits && !!name && want === +s.at(-1), want == null ? '—' : want === +s.at(-1) ? 'Matches' : `Should be ${want}`],
  ];
  const info = [];
  if (name === 'UPC-A') info.push(['As EAN-13', `0${s}`]);
  if (name === 'EAN-13' && s[0] === '0') info.push(['As UPC-A', s.slice(1)]);
  return result(checks, info, { normalized: s, fixed: want != null && want !== +s.at(-1) ? s.slice(0, -1) + want : undefined });
}

// ---- VIN ------------------------------------------------------------------------------------
const VIN_VAL = { A: 1, B: 2, C: 3, D: 4, E: 5, F: 6, G: 7, H: 8, J: 1, K: 2, L: 3, M: 4, N: 5, P: 7, R: 9, S: 2, T: 3, U: 4, V: 5, W: 6, X: 7, Y: 8, Z: 9 };
const VIN_W = [8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2];
const VIN_YEARS = 'ABCDEFGHJKLMNPRSTVWXY123456789';

export function vinCheckChar(vin) {
  let sum = 0;
  for (let i = 0; i < 17; i++) sum += (/\d/.test(vin[i]) ? +vin[i] : VIN_VAL[vin[i]]) * VIN_W[i];
  const r = sum % 11;
  return r === 10 ? 'X' : String(r);
}

export function checkVin(raw) {
  const s = clean(raw);
  const chars = /^[A-HJ-NPR-Z0-9]*$/.test(s);
  const ok17 = s.length === 17 && chars;
  const want = ok17 ? vinCheckChar(s) : null;
  const checks = [
    ['Length is 17', s.length === 17, `${s.length} characters`],
    ['No I, O or Q; letters/digits only', chars, chars ? 'OK' : `Invalid: ${[...new Set(s.replace(/[A-HJ-NPR-Z0-9]/g, ''))].join(' ')}`],
    ['Check digit (9th, North America)', ok17 && want === s[8], ok17 ? (want === s[8] ? 'Matches' : `Should be ${want}`) : '—'],
  ];
  const info = [];
  if (ok17) {
    const y = VIN_YEARS.indexOf(s[9]);
    info.push(['WMI (manufacturer)', s.slice(0, 3)], ['VDS (vehicle attributes)', s.slice(3, 8)]);
    if (y >= 0) info.push(['Model year code', `${s[9]} = ${1980 + y} or ${2010 + y}`]);
    info.push(['Plant code', s[10]], ['Serial number', s.slice(11)]);
  }
  return result(checks, info, { normalized: s, fixed: ok17 && want !== s[8] ? s.slice(0, 8) + want + s.slice(9) : undefined });
}

// ---- Luhn / IMEI ----------------------------------------------------------------------------
export function checkLuhn(raw) {
  const s = digitsOnly(raw);
  const digits = /^\d{2,}$/.test(s);
  const ok = digits && luhnValid(s);
  const checks = [
    ['Digits only (2 or more)', digits, digits ? `${s.length} digits` : 'Use digits; spaces and dashes are ignored'],
    ['Luhn checksum (mod 10)', ok, digits ? (ok ? 'Sum is a multiple of 10' : `Last digit should be ${luhnDigit(s.slice(0, -1))}`) : '—'],
  ];
  const info = digits ? [['Check digit to append to this number', String(luhnDigit(s))]] : [];
  return result(checks, info, { normalized: s, fixed: digits && !ok ? s.slice(0, -1) + luhnDigit(s.slice(0, -1)) : undefined });
}

export function checkImei(raw) {
  const s = digitsOnly(raw);
  if (/^\d{14}$/.test(s)) {
    const full = s + luhnDigit(s);
    return result([['14 digits entered', true, 'Check digit computed']], [['Full IMEI', full], ['TAC (model)', s.slice(0, 8)], ['Serial', s.slice(8, 14)], ['Check digit', full[14]]], { normalized: full });
  }
  const fifteen = /^\d{15}$/.test(s);
  const ok = fifteen && luhnValid(s);
  const checks = [
    ['15 digits', fifteen, /^\d*$/.test(s) ? `${s.length} digits` : 'Contains characters other than digits'],
    ['Luhn check digit', ok, fifteen ? (ok ? 'Matches' : `Last digit should be ${luhnDigit(s.slice(0, 14))}`) : '—'],
  ];
  return result(checks, fifteen ? [['TAC (model)', s.slice(0, 8)], ['Serial', s.slice(8, 14)], ['Check digit', s[14]]] : [], { normalized: s });
}
