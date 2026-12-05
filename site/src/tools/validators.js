import {
  checkPan, checkAadhaar, checkGstin, checkIfsc, checkTan, checkUpi, checkIban, checkIsbn, checkGtin, checkLuhn, checkImei, checkVin,
  PAN_TYPES, GST_STATES,
} from '../lib/validators-check.js';

const FORMAT_ONLY = 'Checks the format and checksum only. It cannot tell whether the number was actually issued or is active.';

/** Turns a validator result into result rows plus a per-check table. */
function report(r, { fixedLabel = 'Corrected value' } = {}) {
  const bad = r.checks.filter((c) => !c[1]);
  return {
    rows: [
      { label: 'Result', value: r.valid ? '✓ Valid' : '✗ Invalid' },
      bad.length > 0 && { label: 'Why', value: bad.map((c) => `${c[0]}: ${c[2]}`).join('; ') },
      r.fixed && { label: fixedLabel, value: r.fixed, hint: 'Same number with the check character recalculated' },
      ...r.info.map(([label, value]) => ({ label, value: String(value) })),
    ],
    table: { head: ['Check', 'Status', 'Detail'], rows: r.checks.map(([n, ok, d]) => [n, ok ? '✓ Pass' : '✗ Fail', d]) },
  };
}

const validator = ({ check, label, value, help, fixedLabel, ...rest }) => ({
  type: 'calc',
  shareInputs: false,
  ...rest,
  inputs: [{ id: 'v', label, type: 'text', value, required: true, maxLength: 200, help }],
  compute: ({ v }) => report(check(v), { fixedLabel }),
});

export default [
  // ---- Indian IDs -----------------------------------------------------------------------------
  validator({
    id: 'pan-validator', name: 'PAN format checker', group: 'Government and tax IDs', check: checkPan,
    desc: 'Check that a PAN card number has the right format and see what its 4th letter says about the holder type.',
    keywords: ['pan', 'pan card', 'permanent account number', 'income tax', 'pan format', 'pan validation', 'holder type'],
    label: 'PAN', value: 'ABCPE1234F', help: '10 characters, e.g. ABCPE1234F',
    formula: `Format: 5 letters, 4 digits, 1 letter (AAAAA9999A).\n4th letter = holder type: ${Object.entries(PAN_TYPES).map(([k, v]) => `${k} ${v}`).join(', ')}.\n5th letter = first letter of the surname (individuals) or of the name.\nThe last letter is a check character, but the Income Tax Department has not published how it is computed, so it is not tested here.`,
    note: FORMAT_ONLY,
  }),
  validator({
    id: 'aadhaar-validator', name: 'Aadhaar number checksum', group: 'Government and tax IDs', check: checkAadhaar,
    desc: 'Check a 12-digit Aadhaar number with the Verhoeff checksum UIDAI uses, entirely in your browser.',
    keywords: ['aadhaar', 'aadhar', 'uid', 'uidai', 'verhoeff', 'aadhaar validation', 'aadhaar checksum'],
    label: 'Aadhaar number', value: '2345 6789 0124', help: '12 digits; spaces are ignored. Nothing is sent anywhere.',
    formula: 'Aadhaar numbers have 12 digits, never start with 0 or 1, and the last digit is a Verhoeff check digit.\nVerhoeff uses the dihedral group D5: c = d[c][p[i mod 8][digit]] over the digits from the right; the number is valid when c = 0.\nIt catches every single-digit error and every swap of adjacent digits.',
    note: FORMAT_ONLY,
  }),
  validator({
    id: 'gstin-validator', name: 'GSTIN checker', group: 'Government and tax IDs', check: checkGstin, fixedLabel: 'GSTIN with correct check character',
    desc: 'Validate a 15-character GSTIN: state code, embedded PAN, entity number and mod-36 check character.',
    keywords: ['gstin', 'gst number', 'gst', 'gst validation', 'gstin checksum', 'gst state code', 'gst verify format'],
    label: 'GSTIN', value: '27AAPFU0939F1ZV', help: '15 characters, e.g. 27AAPFU0939F1ZV',
    formula: `Characters 1–2: state code; 3–12: PAN of the business; 13: entity number for that PAN in the state (1–9, then A–Z); 14: "Z" by default; 15: check character.\nCheck character: map 0–9A–Z to 0–35, multiply alternately by 1 and 2, add the quotient and remainder of each product by 36, then check = (36 − sum mod 36) mod 36.\nState codes: ${Object.entries(GST_STATES).map(([k, v]) => `${k} ${v}`).join(', ')}.`,
    note: FORMAT_ONLY,
  }),
  validator({
    id: 'ifsc-validator', name: 'IFSC code format checker', group: 'Banking and payment codes', check: checkIfsc,
    shareInputs: true,
    desc: 'Check that a bank IFSC code has the right 11-character format and split it into bank and branch codes.',
    keywords: ['ifsc', 'ifsc code', 'bank code', 'neft', 'rtgs', 'imps', 'branch code', 'ifsc format'],
    label: 'IFSC code', value: 'SBIN0001234', help: '11 characters, e.g. SBIN0001234',
    formula: 'IFSC = 4-letter bank code + "0" (reserved) + 6-character branch code (letters or digits).\nIFSC has no check digit, so only the format can be tested. Look up the branch on your bank\'s or RBI\'s site to confirm it exists.',
    note: 'Format only. It cannot confirm that the bank branch exists.',
  }),
  validator({
    id: 'tan-validator', name: 'TAN format checker', group: 'Government and tax IDs', check: checkTan,
    desc: 'Check that a TAN (Tax Deduction and Collection Account Number) has the right format.',
    keywords: ['tan', 'tan number', 'tds', 'tcs', 'tax deduction account number', 'tan format'],
    label: 'TAN', value: 'MUMA12345B', help: '10 characters, e.g. MUMA12345B',
    formula: 'TAN = 4 letters + 5 digits + 1 letter. The first 3 letters are the jurisdiction (city) code, the 4th is the first letter of the deductor\'s name.',
    note: FORMAT_ONLY,
  }),
  validator({
    id: 'upi-id-validator', name: 'UPI ID format checker', group: 'Banking and payment codes', check: checkUpi,
    desc: 'Check that a UPI ID (VPA) like name@bank is correctly formed before you pay or share it.',
    keywords: ['upi', 'upi id', 'vpa', 'virtual payment address', 'upi handle', 'bhim', 'upi format'],
    label: 'UPI ID', value: 'rahul.sharma@okaxis', help: 'handle@provider, e.g. 9876543210@upi',
    formula: 'A UPI ID is handle@provider. The handle uses letters, digits, dot, underscore or hyphen; the provider part is the payment app or bank handle.\nThe list of provider handles changes over time, so it is not checked.',
    note: 'Format only. Confirm the payee name in your UPI app before paying.',
  }),
  // ---- Global codes ---------------------------------------------------------------------------
  validator({
    id: 'iban-validator', name: 'IBAN checker', group: 'Banking and payment codes', check: checkIban, fixedLabel: 'IBAN with correct check digits',
    desc: 'Validate an IBAN: country length and the ISO 13616 mod-97 check digits, with the correct digits if wrong.',
    keywords: ['iban', 'international bank account number', 'mod 97', 'swift transfer', 'iban validation', 'bank account abroad'],
    label: 'IBAN', value: 'GB82 WEST 1234 5698 7654 32', help: 'Spaces are ignored',
    formula: 'Move the first 4 characters to the end, replace letters with numbers (A=10 … Z=35), and the remainder mod 97 must be 1.\nCorrect check digits = 98 − (rearranged number with "00" as check digits) mod 97.\nLength must match the country (e.g. GB 22, DE 22, FR 27, AE 23, SA 24).',
    note: FORMAT_ONLY,
  }),
  validator({
    id: 'isbn-converter', name: 'ISBN-10/13 checker and converter', group: 'Product and device codes', check: checkIsbn,
    shareInputs: true,
    desc: 'Validate an ISBN-10 or ISBN-13, compute a missing check digit, and convert between the two forms.',
    keywords: ['isbn', 'isbn 10', 'isbn 13', 'book number', 'isbn converter', 'isbn check digit', 'bookland'],
    label: 'ISBN', value: '978-0-306-40615-7', help: '10 or 13 digits (hyphens ignored); enter 9 or 12 digits to compute the check digit',
    formula: 'ISBN-10: sum of digit × weight (10 down to 1) must be divisible by 11; X stands for 10.\nISBN-13: like EAN-13, weights 1,3,1,3… and the total must be divisible by 10.\nISBN-10 → 13: prefix 978 and recompute the check digit. Only 978 ISBNs have an ISBN-10 form.',
  }),
  validator({
    id: 'ean-upc-check-digit', name: 'EAN/UPC barcode check digit', group: 'Product and device codes', check: checkGtin, fixedLabel: 'Code with correct check digit',
    shareInputs: true,
    desc: 'Check the last digit of an EAN-8, UPC-A, EAN-13 or GTIN-14 barcode number.',
    keywords: ['ean', 'upc', 'gtin', 'barcode', 'ean 13', 'upc a', 'ean 8', 'check digit', 'product code'],
    label: 'Barcode number', value: '4006381333931', help: '8, 12, 13 or 14 digits including the check digit',
    formula: 'From the right, excluding the check digit, multiply digits by 3,1,3,1…; check digit = (10 − sum mod 10) mod 10.\nA UPC-A code is the same as an EAN-13 with a leading 0.',
  }),
  validator({
    id: 'luhn-checker', name: 'Luhn checksum (card numbers)', group: 'Banking and payment codes', check: checkLuhn, fixedLabel: 'Number with correct check digit',
    desc: 'Check a card or ID number with the Luhn (mod 10) algorithm, or find the digit to append.',
    keywords: ['luhn', 'mod 10', 'credit card check', 'debit card number', 'card validation', 'check digit'],
    label: 'Number', value: '4111 1111 1111 1111', help: 'Spaces and dashes are ignored',
    formula: 'From the right, double every second digit (subtract 9 if over 9) and add all digits; valid when the total is a multiple of 10.\nCard brands are not guessed: issuer prefix ranges change over time.',
    note: 'Passing Luhn only means the number is well formed, not that the card exists. Never paste a real card number into sites you do not trust (this one runs offline in your browser).',
  }),
  validator({
    id: 'imei-validator', name: 'IMEI checker', group: 'Product and device codes', check: checkImei,
    desc: 'Check a phone\'s 15-digit IMEI with the Luhn digit, or enter 14 digits to get the check digit.',
    keywords: ['imei', 'imei check', 'mobile imei', 'phone serial', '*#06#', 'tac', 'luhn'],
    label: 'IMEI', value: '490154203237518', help: 'Dial *#06# to see it. 15 digits, or 14 to compute the last digit.',
    formula: 'IMEI = 8-digit Type Allocation Code (model) + 6-digit serial + 1 Luhn check digit.',
    note: 'Checks the number\'s form only, not whether the phone is blocked or genuine.',
  }),
  validator({
    id: 'vin-check-digit', name: 'VIN check digit', group: 'Product and device codes', check: checkVin, fixedLabel: 'VIN with correct check digit',
    desc: 'Validate a 17-character vehicle identification number (VIN) and its 9th-position check digit.',
    keywords: ['vin', 'vehicle identification number', 'chassis number', 'vin check', 'vin decoder', 'iso 3779', 'model year'],
    label: 'VIN', value: '1M8GDM9AXKP042788', help: '17 characters; I, O and Q are never used',
    formula: 'Letters become numbers (A=1 … H=8, J=1 … R=9, S=2 … Z=9), each position is multiplied by 8,7,6,5,4,3,2,10,0,9,8,7,6,5,4,3,2, and the sum mod 11 is the 9th character (10 → X).\nThe check digit is mandatory in North America; many vehicles made for India, Europe or Asia do not use it, so a "fail" there is normal.\nModel year codes repeat every 30 years, so both possible years are shown.',
  }),
];
