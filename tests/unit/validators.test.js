import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadTools } from '../../site/src/registry.js';
import { run } from '../../site/src/core/engine.js';
import * as V from '../../site/src/lib/validators-check.js';

const tools = await loadTools({ cats: ['validators'], strict: true });
const tool = (id) => tools.find((t) => t.id === id) ?? assert.fail(`missing tool ${id}`);
const rows = (id, v) => {
  const r = run(tool(id), { v });
  assert.ok(r.ok, `${id}: ${r.error}`);
  return r.out.rows;
};
const valid = (id, v) => assert.equal(rows(id, v)[0].value, '✓ Valid', `${id} should accept ${v}`);
const invalid = (id, v) => assert.equal(rows(id, v)[0].value, '✗ Invalid', `${id} should reject ${v}`);
const row = (id, v, label) => rows(id, v).find((x) => x.label.startsWith(label))?.value;

test('checksum primitives match published examples', () => {
  assert.equal(V.verhoeffDigit('236'), 3);
  assert.ok(V.verhoeffValid('2363'));
  assert.ok(!V.verhoeffValid('2364'));
  assert.ok(V.luhnValid('79927398713'));
  assert.equal(V.luhnDigit('7992739871'), 3);
  assert.equal(V.gs1Digit('400638133393'), 1);
  assert.equal(V.isbn10Digit('030640615'), '2');
  assert.equal(V.isbn10Digit('080442957'), 'X');
  assert.equal(V.gstinCheckChar('27AAPFU0939F1Z'), 'V');
  assert.equal(V.mod97('WEST12345698765432GB82'), 1);
  assert.equal(V.vinCheckChar('1M8GDM9AXKP042788'), 'X');
});

test('PAN, Aadhaar, GSTIN', () => {
  valid('pan-validator', 'abcpe1234f');
  assert.equal(row('pan-validator', 'AAACB1234C', 'Holder type'), 'Company');
  invalid('pan-validator', 'ABCXE1234F');
  invalid('pan-validator', 'ABCP1234F');
  valid('aadhaar-validator', '2345 6789 0124');
  invalid('aadhaar-validator', '2345 6789 0125');
  invalid('aadhaar-validator', `12345678901${V.verhoeffDigit('12345678901')}`); // starts with 1
  invalid('aadhaar-validator', '23456789012');
  valid('gstin-validator', '27AAPFU0939F1ZV');
  valid('gstin-validator', '29AAGCB7383J1Z4');
  assert.equal(row('gstin-validator', '27AAPFU0939F1ZA', 'GSTIN with correct'), '27AAPFU0939F1ZV');
  assert.match(row('gstin-validator', '27AAPFU0939F1ZV', 'State'), /Maharashtra/);
  invalid('gstin-validator', `40AAPFU0939F1Z${V.gstinCheckChar('40AAPFU0939F1Z')}`); // no state 40
});

test('IFSC, TAN, UPI ID', () => {
  valid('ifsc-validator', 'sbin0001234');
  invalid('ifsc-validator', 'SBIN1001234');
  invalid('ifsc-validator', 'SBI00012345');
  valid('tan-validator', 'MUMA12345B');
  invalid('tan-validator', 'MUM123456B');
  valid('upi-id-validator', '9876543210@ybl');
  invalid('upi-id-validator', 'name@@bank');
  invalid('upi-id-validator', 'name bank');
  invalid('upi-id-validator', 'a@okaxis');
});

test('IBAN with per-country length and corrected digits', () => {
  valid('iban-validator', 'GB82 WEST 1234 5698 7654 32');
  valid('iban-validator', 'DE89370400440532013000');
  valid('iban-validator', 'FR1420041010050500013M02606');
  invalid('iban-validator', 'GB83WEST12345698765432');
  assert.equal(row('iban-validator', 'GB00WEST12345698765432', 'IBAN with correct'), 'GB82WEST12345698765432');
  invalid('iban-validator', 'GB82WEST1234569876543'); // one short
  invalid('iban-validator', 'ZZ82WEST12345698765432');
});

test('ISBN, EAN/UPC, Luhn, IMEI, VIN', () => {
  valid('isbn-converter', '0-306-40615-2');
  assert.equal(row('isbn-converter', '0-306-40615-2', 'ISBN-13'), '9780306406157');
  assert.equal(row('isbn-converter', '978-0-306-40615-7', 'ISBN-10'), '0306406152');
  assert.equal(row('isbn-converter', '030640615', 'ISBN-10'), '0306406152');
  valid('isbn-converter', '0-8044-2957-X');
  invalid('isbn-converter', '978-0-306-40615-8');
  assert.match(row('isbn-converter', '9791032300824', 'ISBN-10'), /None/);
  valid('ean-upc-check-digit', '4006381333931');
  valid('ean-upc-check-digit', '036000291452');
  valid('ean-upc-check-digit', '96385074');
  assert.equal(row('ean-upc-check-digit', '4006381333932', 'Code with'), '4006381333931');
  invalid('ean-upc-check-digit', '12345');
  valid('luhn-checker', '4111 1111 1111 1111');
  invalid('luhn-checker', '4111 1111 1111 1112');
  valid('imei-validator', '490154203237518');
  invalid('imei-validator', '490154203237519');
  assert.equal(row('imei-validator', '49015420323751', 'Full IMEI'), '490154203237518');
  valid('vin-check-digit', '1M8GDM9AXKP042788');
  valid('vin-check-digit', '11111111111111111');
  assert.equal(row('vin-check-digit', '1M8GDM9A1KP042788', 'VIN with correct'), '1M8GDM9AXKP042788');
  invalid('vin-check-digit', '1M8GDM9AXKP04278O');
  assert.equal(row('vin-check-digit', '1M8GDM9AXKP042788', 'Model year'), 'K = 1989 or 2019');
});
