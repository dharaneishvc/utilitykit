import test from 'node:test';
import assert from 'node:assert/strict';
import tools from '../../site/src/tools/electrical-design.js';
import { run } from '../../site/src/core/engine.js';
import { CATEGORY_BY_ID } from '../../site/src/categories.js';
import { parsePoly, routh, polyAdd, stepResponse, crossTime, settlingTime } from '../../site/src/lib/electrical-control.js';
import { lm317Vout, lm317R2, regulatorThermal, bjtSwitch, mosfetSwitch } from '../../site/src/lib/electrical-design-analog.js';
import { timer8051, avrTimer, armTimer, baud8051, baudAvr, baudArm, frameTime, hex } from '../../site/src/lib/electrical-design-embedded.js';
import { ammeterFromMovement, voltmeterFromMovement, extendAmmeter, extendVoltmeter, voltmeterLoading } from '../../site/src/lib/electrical-design-measure.js';
import {
  analyze, polyRoots, makeSystem, stability, loopMargins, closedLoopBand, errorConstants, stepTerms, stepValue, stepMetrics, rootsText, trimPoly, systemType,
} from '../../site/src/lib/electrical-design-tf.js';

const tool = (id) => tools.find((t) => t.id === id);
const out = (id, v = {}) => {
  const r = run(tool(id), v);
  assert.ok(r.ok, `${id} failed: ${r.error}`);
  return r.out;
};
const row = (id, v, prefix) => {
  const x = out(id, v).rows.find((r) => r.label.startsWith(prefix));
  assert.ok(x, `${id}: no row starting "${prefix}"`);
  return x;
};
const val = (id, v, prefix) => row(id, v, prefix).value;
const has = (id, v, prefix) => out(id, v).rows.some((r) => r.label.startsWith(prefix));
const fails = (id, v, pattern) => {
  const r = run(tool(id), v);
  assert.equal(r.ok, false, `${id} should fail for ${JSON.stringify(v)}`);
  assert.match(r.error, pattern);
};
const near = (a, b, rel = 1e-4) => assert.ok(Math.abs(a - b) <= rel * Math.max(1, Math.abs(b)), `${a} ≉ ${b}`);

const GROUPS = {
  'linear-regulator-calculator': 'Analog electronics',
  'transistor-switch-calculator': 'Analog electronics',
  'mcu-timer-calculator': 'Microcontrollers and embedded',
  'uart-baud-rate-calculator': 'Microcontrollers and embedded',
  'instrument-range-extension': 'Instrumentation',
  'transfer-function-analyzer': 'Control systems',
};

test('every tool has its agreed topic, a crisp description and tidy keywords', () => {
  assert.deepEqual(tools.map((t) => t.id).sort(), Object.keys(GROUPS).sort());
  for (const t of tools) {
    assert.equal(t.type, 'calc');
    assert.equal(t.group, GROUPS[t.id], t.id);
    assert.ok(CATEGORY_BY_ID.electrical.topics.includes(t.group), `${t.id}: unknown topic ${t.group}`);
    assert.ok(t.desc.length <= 140, `${t.id}: desc is ${t.desc.length} characters`);
    assert.ok(t.keywords.length >= 8 && t.keywords.length <= 12, `${t.id}: ${t.keywords.length} keywords`);
    assert.ok(t.note && t.formula, `${t.id}: note and formula needed`);
  }
});

// ---------- linear regulator ----------

test('regulator lib: LM317 output and the resistor for a target are inverse', () => {
  near(lm317Vout(1.25, 240, 2400, 0), 13.75);
  near(lm317Vout(1.25, 240, 720, 50e-6), 5.036);
  near(lm317R2(1.25, 240, 9, 0), 1488);
  near(lm317Vout(1.25, 240, lm317R2(1.25, 240, 7.3, 50e-6), 50e-6), 7.3);
});

test('regulator lib: dissipation, headroom and the heat-sink limit', () => {
  const t = regulatorThermal({ vin: 12, vout: 5, iload: 0.5, dropout: 2, rjc: 5, rcs: 1, rja: 50, tamb: 40, tjmax: 125 });
  near(t.p, 3.5);
  near(t.efficiency, (5 / 12) * 100);
  near(t.minVin, 7);
  assert.equal(t.headroom, true);
  near(t.tjFree, 215);
  near(t.rsa, 85 / 3.5 - 6);
  assert.equal(regulatorThermal({ vin: 6.5, vout: 5, iload: 0.5, dropout: 2, rjc: 5, rcs: 1, rja: 50, tamb: 40, tjmax: 125 }).headroom, false);
});

test('regulator: the default LM317 (R1 240 Ω, R2 720 Ω) gives about 5.04 V and needs a 18.4 °C/W heat sink', () => {
  const id = 'linear-regulator-calculator';
  near(val(id, {}, 'Output voltage'), 5.036);
  near(val(id, {}, 'Programming current'), 5.2083, 1e-3);
  near(val(id, {}, 'Power dissipated'), 3.482);
  near(val(id, {}, 'Junction temperature'), 214.1);
  assert.equal(val(id, {}, 'Heat sink needed'), 'Yes');
  near(val(id, {}, 'Maximum heat-sink'), 18.41);
  near(val(id, {}, 'Efficiency'), 41.97, 1e-3);
  assert.equal(val(id, {}, 'Input headroom'), 'OK');
});

test('regulator: the textbook output 1.25 × (1 + 2400/240) = 13.75 V when the adjust current is ignored', () => {
  near(val('linear-regulator-calculator', { vin: 20, r2: 2400, iadj: 0 }, 'Output voltage'), 13.75);
});

test('regulator: R2 for a 9 V target, and the nearest E24 and E96 values with the voltage they give', () => {
  const id = 'linear-regulator-calculator';
  const v = { mode: 'set', iadj: 0 };
  assert.equal(val(id, v, 'R2 for the target'), '1.488 kΩ');
  assert.equal(val(id, v, 'Nearest E24'), '1.5 kΩ');
  near(val(id, v, 'Vout with the E24'), 9.0625);
  const w = { mode: 'set' };
  assert.equal(val(id, w, 'Nearest E24'), '1.5 kΩ');
  near(val(id, w, 'Vout with the E24'), 9.1375);
  assert.equal(val(id, w, 'Nearest E96'), '1.47 kΩ');
  near(val(id, w, 'Vout with the E96'), 8.97975);
  assert.match(row(id, w, 'Vout with the E24').hint, /\+1\.5\d?% from the target/);
});

test('regulator: a 7805 at 12 V and 0.5 A dissipates 3.5 W, a light load needs no heat sink', () => {
  const id = 'linear-regulator-calculator';
  const v = { mode: 'fixed' };
  near(val(id, v, 'Power dissipated'), 3.5);
  near(val(id, v, 'Minimum input voltage'), 7);
  near(val(id, v, 'Maximum heat-sink'), 18.2857, 1e-3); // shown to 4 significant figures
  assert.equal(out(id, v).rows[0].label, 'Power dissipated');
  const cool = { mode: 'fixed', vin: 7.5, iload: 0.1 };
  near(val(id, cool, 'Power dissipated'), 0.25);
  assert.equal(val(id, cool, 'Heat sink needed'), 'No');
  assert.equal(has(id, cool, 'Maximum heat-sink'), false);
});

test('regulator: too little headroom, impossible sinks and bad inputs are reported', () => {
  const id = 'linear-regulator-calculator';
  assert.equal(val(id, { mode: 'fixed', vin: 6 }, 'Input headroom'), 'Too low');
  assert.equal(val(id, { mode: 'fixed', vin: 40, iload: 5 }, 'Maximum heat-sink'), 'None is enough');
  fails(id, { mode: 'fixed', vin: 5 }, /must be above the output/);
  fails(id, { mode: 'set', vtarget: 1.25 }, /above the reference voltage/);
  fails(id, { tamb: 125 }, /ambient temperature must be below/);
});

// ---------- transistor switch ----------

test('transistor lib: BJT base resistor and MOSFET gate figures', () => {
  const b = bjtSwitch({ vdrive: 5, vbe: 0.7, ic: 0.05, beta: 10, pinmax: 0.02 });
  near(b.ib, 0.005);
  near(b.rb, 860);
  assert.equal(b.rbStd, 820);
  near(b.ibReal, 4.3 / 820);
  near(b.betaReal, 0.05 / (4.3 / 820));
  assert.equal(b.pinOk, true);
  assert.equal(bjtSwitch({ vdrive: 5, vbe: 0.7, ic: 0.5, beta: 10, pinmax: 0.02 }).pinOk, false);
  const m = mosfetSwitch({ vdrive: 5, vth: 2, rds: 0.1, ic: 0.1, pinmax: 0.02 });
  near(m.margin, 3);
  assert.equal(m.full, true);
  near(m.drop, 0.01);
  near(m.loss, 0.001);
  near(m.rgMin, 250);
  assert.equal(m.rgStd, 270);
  assert.equal(mosfetSwitch({ vdrive: 3, vth: 2, rds: 0.1, ic: 0.1, pinmax: 0.02 }).full, false);
});

test('transistor switch: 100 mA from a 5 V pin with forced β 10 needs 430 Ω, a standard E24 value, and 10 mA of base current', () => {
  const id = 'transistor-switch-calculator';
  near(val(id, {}, 'Base resistor RB'), 430);
  near(val(id, {}, 'Required base current'), 10);
  assert.equal(val(id, {}, 'Standard RB'), '430 Ω');
  near(val(id, {}, 'Actual base current'), 10);
  assert.equal(val(id, {}, 'Pin current check'), 'OK');
  assert.equal(val(id, {}, 'Saturated'), 'Yes');
  near(val(id, {}, 'Collector dissipation'), 20);
  assert.match(row(id, {}, 'Collector dissipation').hint, /7 mW/);
  assert.equal(val(id, {}, 'Base-emitter pull-down'), '10 kΩ');
  assert.equal(val(id, {}, 'Flyback diode'), 'Needed');
  assert.equal(val(id, { inductive: '' }, 'Flyback diode'), 'Not needed');
});

test('transistor switch: the E24 value is rounded down, so the real base current is a little higher', () => {
  const id = 'transistor-switch-calculator';
  const v = { iload: 50 };
  near(val(id, v, 'Base resistor RB'), 860);
  assert.equal(val(id, v, 'Standard RB'), '820 Ω');
  near(val(id, v, 'Actual base current'), 5.2439, 1e-4);
  assert.match(row(id, v, 'Actual base current').hint, /forced β = 9\.5/);
});

test('transistor switch: a pin that cannot supply the base current is flagged', () => {
  const id = 'transistor-switch-calculator';
  const v = { iload: 500 };
  assert.equal(val(id, v, 'Pin current check'), 'Too high');
  assert.equal(val(id, v, 'Saturated'), 'No');
  assert.equal(val(id, { ...v, device: 'pnp' }, 'Pin current check'), 'Too high');
});

test('transistor switch: a logic-level N-MOSFET', () => {
  const id = 'transistor-switch-calculator';
  const v = { device: 'mos' };
  near(val(id, v, 'Gate overdrive'), 3);
  assert.match(val(id, v, 'Fully on'), /^Yes/);
  near(val(id, v, 'Rds(on) voltage drop'), 10);
  near(val(id, v, 'Conduction loss'), 1);
  assert.equal(val(id, v, 'Gate resistor'), '270 Ω');
  assert.match(val(id, { device: 'mos', vdrive: 3 }, 'Fully on'), /^Not fully/);
  assert.match(val(id, { device: 'mos', vdrive: 2 }, 'Fully on'), /^No/);
});

test('transistor switch: impossible combinations are reported', () => {
  const id = 'transistor-switch-calculator';
  fails(id, { vdrive: 0.5 }, /above Vbe/);
  fails(id, { vcesat: 12 }, /above Vce\(sat\)/);
  fails(id, { device: 'mos', rds: 200 }, /not below the 12 V supply/);
});

// ---------- microcontroller timers ----------

test('timer lib: 8051 reload for 1 ms at 11.0592 MHz is FC66h, 922 machine cycles', () => {
  const r = timer8051({ fosc: 11.0592e6, task: 'delay', interval: 1e-3, timer: 'T0' });
  near(r.tmc, 12 / 11.0592e6);
  assert.equal(r.count, 922);
  assert.equal(r.reload.text, 'FC66h');
  assert.equal(r.mode, 1);
  assert.equal(r.tmod, 1);
  near(r.error, 0.04340, 1e-3);
  near(r.maxMode1, 65536 * r.tmc);
  assert.equal(timer8051({ fosc: 11.0592e6, task: 'delay', interval: 1e-3, timer: 'T1' }).tmod, 0x10);
});

test('timer lib: 8051 short delays use mode 2, long ones count overflows', () => {
  const short = timer8051({ fosc: 11.0592e6, task: 'delay', interval: 0.2e-3, timer: 'T1' });
  assert.equal(short.mode, 2);
  assert.equal(short.count, 184);
  assert.equal(short.reload.th, '48');
  assert.equal(short.tmod, 0x20);
  const long = timer8051({ fosc: 11.0592e6, task: 'delay', interval: 1, timer: 'T0' });
  assert.equal(long.n, 15);
  assert.equal(long.count, 61440);
  assert.equal(long.reload.text, '1000h');
  near(long.error, 0, 1e-9);
  assert.throws(() => timer8051({ fosc: 1e6, task: 'delay', interval: 1e-6, timer: 'T0' }), /shorter than one machine cycle/);
});

test('timer lib: AVR prescaler search (16 MHz): 1 s on Timer1 uses /256 and OCR1A = 62499, 1 ms on Timer0 uses /64 and OCR0A = 249', () => {
  const one = avrTimer({ fclk: 16e6, bits: 16, task: 'delay', interval: 1, freq: 1, duty: 50 });
  assert.equal(one.best.n, 256);
  assert.equal(one.best.ocr, 62499);
  assert.equal(one.best.cs, '100');
  assert.equal(one.rows.filter((x) => x.fits).length, 2);
  const ms = avrTimer({ fclk: 16e6, bits: 8, task: 'delay', interval: 1e-3, freq: 1, duty: 50 });
  assert.equal(ms.best.n, 64);
  assert.equal(ms.best.ocr, 249);
  near(ms.best.error, 0, 1e-9);
});

test('timer lib: AVR fast PWM on Timer0 runs at fclk/(N·256) (976.56 Hz at /64), square wave toggles every compare match', () => {
  const pwm = avrTimer({ fclk: 16e6, bits: 8, task: 'pwm', interval: 1, freq: 1000, duty: 50 });
  assert.equal(pwm.best.n, 64);
  near(pwm.best.actual, 976.5625, 1e-9);
  assert.equal(pwm.best.ocr, 127);
  near(pwm.actualDuty, 50);
  const sq = avrTimer({ fclk: 16e6, bits: 8, task: 'square', interval: 1, freq: 1000, duty: 50 });
  assert.equal(sq.best.n, 64);
  assert.equal(sq.best.ocr, 124);
  near(sq.best.actual, 1000, 1e-9);
  assert.throws(() => avrTimer({ fclk: 1000e6, bits: 8, task: 'delay', interval: 1e5, freq: 1, duty: 50 }), /No prescaler fits/);
});

test('timer lib: ARM PSC and ARR keep the least error with the smallest prescaler', () => {
  const a = armTimer({ fclk: 72e6, task: 'delay', interval: 1e-3, freq: 1, duty: 50 });
  assert.equal(a.psc + 1, 2);
  assert.equal(a.arr + 1, 36000);
  near(a.error, 0, 1e-9);
  const slow = armTimer({ fclk: 8e6, task: 'delay', interval: 1, freq: 1, duty: 50 });
  assert.equal(slow.psc, 124);
  assert.equal(slow.arr, 63999);
  const pwm = armTimer({ fclk: 72e6, task: 'pwm', interval: 1, freq: 20000, duty: 25 });
  assert.deepEqual([pwm.psc, pwm.arr, pwm.ccr], [0, 3599, 900]);
  near(pwm.actualDuty, 25);
  assert.throws(() => armTimer({ fclk: 1e9, task: 'delay', interval: 1e5, freq: 1, duty: 50 }), /Too slow/);
});

test('timer calculator: the default is FC66h in TMOD 01h, and Timer 1 moves the mode bits to the high nibble', () => {
  const id = 'mcu-timer-calculator';
  assert.equal(val(id, {}, 'Reload value'), 'FC66h');
  assert.equal(val(id, {}, 'TMOD'), '01h');
  assert.equal(val(id, {}, 'Machine cycles per overflow'), 922);
  near(val(id, {}, 'Actual interval'), 1.000434, 1e-5);
  near(val(id, {}, 'Error'), 0.0434, 1e-3);
  near(val(id, {}, 'Longest interval'), 71.1111, 1e-5);
  assert.equal(has(id, {}, 'Overflows'), false);
  const t1 = { timer: 'T1' };
  assert.equal(val(id, t1, 'TMOD'), '10h');
  assert.ok(row(id, t1, 'Reload value').label.includes('TH1:TL1'));
});

test('timer calculator: 8051 mode 2, long delays, square wave and software PWM', () => {
  const id = 'mcu-timer-calculator';
  const m2 = { interval: 0.2, timer: 'T1' };
  assert.equal(val(id, m2, 'Reload value'), '48h');
  assert.equal(val(id, m2, 'TMOD'), '20h');
  const long = { interval: 1000 };
  assert.equal(val(id, long, 'Reload value'), '1000h');
  assert.equal(val(id, long, 'Overflows to count'), 15);
  const sq = { task: 'square' };
  assert.equal(val(id, sq, 'Reload value'), 'FE33h');
  near(val(id, sq, 'Actual frequency'), 999.566, 1e-5);
  const pwm = { task: 'pwm' };
  assert.equal(val(id, pwm, 'High-phase reload'), 'FE33h');
  assert.equal(val(id, pwm, 'Low-phase reload'), 'FE33h');
  near(val(id, pwm, 'Actual duty'), 50);
  fails(id, { task: 'pwm', duty: 100 }, /strictly between 0 and 100%/);
  fails(id, { fclk: 1, interval: 0.001 }, /shorter than one machine cycle/);
});

test('timer calculator: AVR rows and the prescaler table', () => {
  const id = 'mcu-timer-calculator';
  const v = { family: 'avr16', fclk: 16, interval: 1000 };
  assert.equal(val(id, v, 'OCR1A'), 62499);
  assert.equal(val(id, v, 'Prescaler'), 256);
  assert.match(row(id, v, 'Prescaler').hint, /CS12:0 = 100/);
  const t = out(id, v).table;
  assert.equal(t.rows.length, 5);
  assert.deepEqual(t.rows.map((r) => r[0]), [1, 8, 64, 256, 1024]);
  assert.equal(t.rows[0][3], 'does not fit');
  assert.equal(t.rows[3][3], 'OCR1A = 62499');
  const w = { family: 'avr8', fclk: 16, interval: 1 };
  assert.equal(val(id, w, 'OCR0A'), 249);
  const p = { family: 'avr16', fclk: 16, task: 'pwm', freq: 1000, duty: 25 };
  assert.equal(val(id, p, 'ICR1'), 15999);
  assert.equal(val(id, p, 'OCR1A'), 3999);
  near(val(id, p, 'Actual duty'), 25);
  assert.match(val(id, p, 'Timer mode'), /mode 14/);
  fails(id, { family: 'avr8', fclk: 1000, interval: 1e5 }, /No prescaler fits/);
});

test('timer calculator: ARM rows', () => {
  const id = 'mcu-timer-calculator';
  const v = { family: 'arm', fclk: 72, task: 'pwm', freq: 20000, duty: 25 };
  assert.equal(val(id, v, 'Prescaler PSC'), 0);
  assert.equal(val(id, v, 'Auto-reload ARR'), 3599);
  assert.equal(val(id, v, 'Compare CCR'), 900);
  near(val(id, v, 'Actual frequency'), 20000);
  assert.equal(val(id, { family: 'arm', fclk: 8, interval: 1000 }, 'Prescaler PSC'), 124);
  assert.equal(has(id, { family: 'arm', fclk: 72 }, 'Compare CCR'), false);
});

// ---------- UART baud rate ----------

test('baud lib: 8051 TH1, AVR UBRR and STM32 BRR against the data-sheet worked values', () => {
  const a = baud8051({ fosc: 11.0592e6, baud: 9600, smod: 0 });
  assert.equal(a.th1, 253);
  assert.equal(a.text, 'FDh');
  near(a.actual, 9600);
  assert.equal(baud8051({ fosc: 11.0592e6, baud: 19200, smod: 1 }).th1, 253);
  assert.equal(baud8051({ fosc: 11.0592e6, baud: 57600, smod: 1 }).th1, 255);
  near(baud8051({ fosc: 12e6, baud: 9600, smod: 0 }).error, 8.507, 1e-3);
  assert.equal(baud8051({ fosc: 11.0592e6, baud: 230400, smod: 0 }), null);
  const b = baudAvr({ fosc: 16e6, baud: 9600, u2x: false });
  assert.equal(b.ubrr, 103);
  near(b.error, 0.16, 5e-2);
  assert.equal(baudAvr({ fosc: 16e6, baud: 9600, u2x: true }).ubrr, 207);
  const slow = baudAvr({ fosc: 16e6, baud: 115200, u2x: false });
  assert.equal(slow.ubrr, 8);
  near(slow.error, -3.55, 1e-2);
  const fast = baudAvr({ fosc: 16e6, baud: 115200, u2x: true });
  assert.equal(fast.ubrr, 16);
  near(fast.error, 2.12, 1e-2);
  assert.equal(baudAvr({ fosc: 1e9, baud: 300, u2x: false }), null);
  const c = baudArm({ fosc: 36e6, baud: 9600 });
  assert.equal(c.brr, 0xea6);
  assert.equal(c.mantissa, 234);
  assert.equal(c.fraction, 6);
  near(c.error, 0, 1e-9);
  const d = baudArm({ fosc: 72e6, baud: 115200 });
  assert.equal(d.brr, 625);
  near(d.actual, 115200);
  assert.equal(baudArm({ fosc: 8e6, baud: 9600 }).text, '0x0341');
  assert.equal(baudArm({ fosc: 1, baud: 9600 }), null);
});

test('baud lib: frame time uses the real baud rate and the bits per frame', () => {
  near(frameTime('8N1', 100, 9600), 1000 / 9600);
  near(frameTime('8E1', 100, 9600), 1100 / 9600);
  assert.equal(hex(255, 2), 'FF');
  assert.equal(hex(5, 4), '0005');
});

test('baud calculator: 9600 baud at 11.0592 MHz is TH1 = FDh with no error, and 100 bytes of 8N1 take 104 ms', () => {
  const id = 'uart-baud-rate-calculator';
  assert.equal(val(id, {}, 'TH1 reload'), 'FDh');
  near(val(id, {}, 'Actual baud'), 9600);
  assert.equal(val(id, {}, 'Baud-rate error'), 0);
  assert.equal(val(id, {}, 'Within'), 'Yes');
  assert.equal(val(id, {}, 'Bits per frame'), 10);
  assert.equal(val(id, {}, 'Bytes per second'), 960);
  near(val(id, {}, 'Time to send'), 0.104167, 1e-5);
  assert.ok(row(id, {}, 'Time to send').label.includes('100 bytes'));
  assert.equal(val(id, { frame: '8E1' }, 'Bits per frame'), 11);
  near(val(id, { frame: '8E1', bytes: 1000 }, 'Time to send'), 11000 / 9600, 1e-5);
});

test('baud calculator: a 12 MHz crystal misses 9600 baud by 8.5%, SMOD doubles the rate', () => {
  const id = 'uart-baud-rate-calculator';
  const v = { fclk: 12 };
  near(val(id, v, 'Baud-rate error'), 8.51, 1e-3);
  assert.equal(val(id, v, 'Within'), 'No');
  assert.equal(val(id, { baud: 19200, smod: '1' }, 'TH1 reload'), 'FDh');
  assert.equal(val(id, { baud: 19200 }, 'Within'), 'No');
});

test('baud calculator: AVR UBRR with and without U2X, STM32 BRR', () => {
  const id = 'uart-baud-rate-calculator';
  const avr = { family: 'avr', fclk: 16 };
  assert.match(val(id, avr, 'UBRR'), /^103 \(0x0067\)$/);
  assert.match(row(id, avr, 'UBRR').hint, /UBRRH = 00h, UBRRL = 67h/);
  assert.match(val(id, { ...avr, u2x: '1' }, 'UBRR'), /^207/);
  near(val(id, { ...avr, baud: 115200 }, 'Baud-rate error'), -3.55, 1e-2);
  const arm = { family: 'arm', fclk: 36, baud: 9600 };
  assert.equal(val(id, arm, 'USART BRR'), '0x0EA6');
  assert.match(row(id, arm, 'USART BRR').hint, /mantissa 234, fraction 6\/16/);
});

test('baud calculator: the standard-rate table repeats the calculation and marks unreachable rates', () => {
  const t = out('uart-baud-rate-calculator', {}).table;
  assert.equal(t.rows.length, 9);
  assert.deepEqual(t.rows[0].slice(0, 2), [1200, 'E8h']);
  assert.deepEqual(t.rows[3].slice(0, 2), [9600, 'FDh']);
  assert.equal(t.rows[3][4], 'Yes');
  assert.equal(t.rows[6][4], 'No', '57600 needs a divisor of 0.5: the timer can only reach 28800');
  assert.equal(t.rows[7][4], 'Out of range', '115200 needs a divisor of 0.25, which is below the smallest the timer has');
  assert.equal(t.rows[8][4], 'Out of range');
  const fast = out('uart-baud-rate-calculator', { fclk: 22.1184, smod: '1' }).table;
  assert.equal(fast.rows[7][4], 'Yes');
});

test('baud calculator: unreachable settings are explained', () => {
  const id = 'uart-baud-rate-calculator';
  fails(id, { fclk: 1000 }, /Timer 1 mode 2 cannot make/);
  fails(id, { family: 'avr', fclk: 1000, baud: 300 }, /UBRR would fall outside/);
  fails(id, { family: 'arm', fclk: 0.001 }, /divider would fall outside/);
});

// ---------- meter ranges ----------

test('meter lib: a 100 Ω, 1 mA movement becomes a 5 A ammeter with a 0.0200 Ω shunt', () => {
  const a = ammeterFromMovement({ g: 100, ig: 1e-3, i: 5 });
  near(a.shunt, 0.1 / 4.999);
  near(a.multiplier, 5000);
  near(a.rTotal, 0.02);
  near(a.burden, 0.1);
  near(a.shuntCurrent, 4.999);
  near(a.shuntPower, 4.999 ** 2 * a.shunt);
  assert.throws(() => ammeterFromMovement({ g: 100, ig: 1e-3, i: 0.0005 }), /must be above the movement/);
  const x = extendAmmeter({ rm: 0.05, ifs: 1, i: 10 });
  near(x.shunt, 0.05 / 9);
  near(x.rTotal, 0.005);
  near(x.burden, 0.05);
  assert.throws(() => extendAmmeter({ rm: 0.05, ifs: 1, i: 1 }), /larger than the existing/);
});

test('meter lib: the same movement becomes a 10 V voltmeter with 9900 Ω in series and 1000 Ω/V', () => {
  const v = voltmeterFromMovement({ g: 100, ig: 1e-3, v: 10 });
  near(v.series, 9900);
  near(v.rTotal, 10000);
  near(v.sensitivity, 1000);
  near(v.multiplier, 100);
  near(v.seriesPower, 1e-6 * 9900);
  assert.throws(() => voltmeterFromMovement({ g: 100, ig: 1e-3, v: 0.05 }), /must be above the movement/);
  const x = extendVoltmeter({ rv: 10000, vfs: 10, v: 50 });
  near(x.series, 40000);
  near(x.rTotal, 50000);
  near(x.sensitivity, 1000);
  assert.throws(() => extendVoltmeter({ rv: 10000, vfs: 10, v: 5 }), /larger than the existing/);
});

test('meter lib: a 100 kΩ meter across a 50 kΩ source reads 6.67 V instead of 10 V', () => {
  const l = voltmeterLoading({ rv: 100000, rs: 50000, vTrue: 10 });
  near(l.indicated, 20 / 3);
  near(l.errorPct, -100 / 3);
  near(l.fraction, 2 / 3);
  near(l.rvForOnePercent, 99 * 50000);
  near(voltmeterLoading({ rv: 99 * 50000, rs: 50000, vTrue: 10 }).errorPct, -1);
});

test('meter calculator: the default galvanometer-to-ammeter figures', () => {
  const id = 'instrument-range-extension';
  near(val(id, {}, 'Shunt resistance'), 0.020004, 1e-4);
  near(val(id, {}, 'Multiplying power'), 5000);
  near(val(id, {}, 'New ammeter resistance'), 0.02);
  near(val(id, {}, 'Voltage drop'), 0.1);
  near(val(id, {}, 'Current through'), 4.999);
  near(val(id, {}, 'Power in the shunt'), 0.4999, 1e-3);
});

test('meter calculator: voltmeter conversion, range extension and loading error', () => {
  const id = 'instrument-range-extension';
  const v = { mode: 'g2v', target: 10 };
  near(val(id, v, 'Series resistance'), 9900);
  near(val(id, v, 'New voltmeter resistance'), 10000);
  near(val(id, v, 'Sensitivity'), 1000);
  near(val(id, v, 'Multiplying power'), 100);
  const xa = { mode: 'xa', rm: 0.05, fs: 1, target: 10 };
  near(val(id, xa, 'Shunt resistance'), 0.05 / 9);
  near(val(id, xa, 'New ammeter resistance'), 0.005);
  const xv = { mode: 'xv', rm: 10000, fs: 10, target: 50 };
  near(val(id, xv, 'Series resistance'), 40000);
  near(val(id, xv, 'Sensitivity'), 1000);
  const load = { mode: 'load', rm: 100000, rs: 50000, vtrue: 10 };
  near(val(id, load, 'Reading error'), -33.33, 1e-3);
  near(val(id, load, 'Indicated voltage'), 6.6667, 1e-4);
  near(val(id, load, 'Meter resistance for 1% error'), 4950000);
});

test('meter calculator: a new range below the old one is rejected', () => {
  const id = 'instrument-range-extension';
  fails(id, { target: 0.0005 }, /must be above the movement/);
  fails(id, { mode: 'g2v', target: 0.05 }, /must be above the movement/);
  fails(id, { mode: 'xa', target: 1 }, /larger than the existing/);
  fails(id, { mode: 'xv', target: 0.5 }, /larger than the existing/);
});

// ---------- transfer function: roots, margins, step response ----------

const TF = (num, den, extra = {}) => analyze({ num: parsePoly(num), den: parsePoly(den), k: 1, loop: 'open', hnum: [1], hden: [1], tfinal: null, wmin: null, wmax: null, perDecade: 5, ...extra });

const sortRoots = (rs) => [...rs].sort((a, b) => a.re - b.re || a.im - b.im);

test('tf lib: roots of real polynomials, with multiplicities and roots at the origin', () => {
  const simple = sortRoots(polyRoots([1, 3, 2]));
  near(simple[0].re, -2, 1e-9);
  near(simple[1].re, -1, 1e-9);
  const pair = sortRoots(polyRoots([1, 2, 5]));
  near(pair[0].re, -1, 1e-9);
  near(pair[0].im, -2, 1e-9);
  near(pair[1].im, 2, 1e-9);
  const triple = polyRoots([1, 3, 3, 1]);
  assert.equal(triple.length, 1);
  assert.equal(triple[0].m, 3);
  near(triple[0].re, -1, 1e-4);
  const six = sortRoots(polyRoots([1, 21, 175, 735, 1624, 1764, 720]));
  assert.deepEqual(six.map((z) => Math.round(z.re)), [-6, -5, -4, -3, -2, -1]);
  six.forEach((z, i) => near(z.re, i - 6, 1e-6));
  const origin = polyRoots([1, 2, 1, 0]);
  assert.deepEqual(origin.map((z) => [z.re === 0 ? 0 : Math.round(z.re), z.m]).sort((a, b) => a[0] - b[0]), [[-1, 2], [0, 1]]);
  assert.deepEqual(polyRoots([7]), []);
});

test('tf lib: stability from pole positions, margins and the type of the system', () => {
  assert.equal(stability(makeSystem([1], [1, 3, 2])).verdict, 'stable');
  assert.equal(stability(makeSystem([1], [1, 1, 0])).verdict, 'marginal');
  assert.equal(stability(makeSystem([1], [1, 0, 1])).verdict, 'marginal');
  assert.equal(stability(makeSystem([1], [1, 0, 2, 0, 1])).verdict, 'unstable');
  assert.deepEqual(stability(makeSystem([1], [1, -1, 2])), { verdict: 'unstable', rhp: 2, axis: 0 });
  assert.equal(systemType(makeSystem([1], [1, 3, 2, 0, 0])), 2);
  assert.equal(systemType(makeSystem([1, 0], [1, 3, 2])), -1);
  assert.deepEqual(trimPoly([0, 0, 1, 2]), [1, 2]);
});

test('tf lib: gain and phase margins of 1/(s(s+1)(s+2)) are 0.446 rad/s, 53.4°, 1.414 rad/s and 15.56 dB', () => {
  const m = loopMargins(makeSystem([1], parsePoly('(1 0)(1 1)(1 2)')));
  assert.equal(m.gc.length, 1);
  near(m.pm.w, 0.4457, 1e-3);
  near(m.pm.pm, 53.41, 1e-3);
  near(m.gm.w, Math.SQRT2, 1e-6);
  near(m.gm.gm, 20 * Math.log10(6), 1e-6);
});

test('tf lib: 10/(s(s+2)(s+5)) has ωgc 0.898, PM 55.6°, ωpc √10 and GM 16.9 dB', () => {
  const m = loopMargins(makeSystem([10], [1, 7, 10, 0]));
  near(m.pm.w, 0.8979, 1e-4);
  near(m.pm.pm, 55.64, 1e-3);
  near(m.gm.w, Math.sqrt(10), 1e-6);
  near(m.gm.gm, 20 * Math.log10(7), 1e-6);
});

test('tf lib: 10/(s+1)³ has negative margins (PM −7.05°, GM −1.94 dB) because its gain exceeds the critical 8', () => {
  const m = loopMargins(makeSystem([10], [1, 3, 3, 1]));
  const wgc = Math.sqrt(10 ** (2 / 3) - 1);
  near(m.pm.w, wgc, 1e-6);
  near(m.pm.pm, 180 - 3 * Math.atan(wgc) * (180 / Math.PI), 1e-6);
  assert.ok(m.pm.pm < 0);
  near(m.gm.w, Math.sqrt(3), 1e-6);
  near(m.gm.gm, -20 * Math.log10(1.25), 1e-6);
});

test('tf lib: loops without a crossover have no margin; a negative DC gain crosses −180° at DC', () => {
  const m = loopMargins(makeSystem([100], [1, 15, 100]));
  assert.equal(m.pm, null);
  assert.equal(m.gm, null);
  const neg = loopMargins(makeSystem([-0.5], [1, 1]));
  near(neg.gm.gm, -20 * Math.log10(0.5), 1e-9);
  assert.equal(neg.gm.w, 0);
});

test('tf lib: static error constants by system type', () => {
  const t1 = errorConstants([10], [1, 7, 10, 0]);
  assert.equal(t1.type, 1);
  assert.equal(t1.kp, Infinity);
  near(t1.kv, 1);
  assert.equal(t1.ka, 0);
  const t2 = errorConstants([100, 200], [1, 10, 0, 0]);
  assert.equal(t2.type, 2);
  assert.equal(t2.kv, Infinity);
  near(t2.ka, 20);
  const t0 = errorConstants([20], [1, 6, 5]);
  assert.equal(t0.type, 0);
  near(t0.kp, 4);
  assert.equal(errorConstants([1, 0], [1, 3, 2]).type, -1);
});

test('tf lib: step response agrees with closed forms for real, repeated and complex poles', () => {
  const first = stepTerms(makeSystem([1], [1, 1]));
  for (const t of [0, 0.5, 2, 5]) near(stepValue(first, t), 1 - Math.exp(-t), 1e-9);
  const triple = stepTerms(makeSystem([1], [1, 3, 3, 1]));
  for (const t of [0.5, 2, 6]) near(stepValue(triple, t), 1 - Math.exp(-t) * (1 + t + (t * t) / 2), 1e-6);
  const second = stepTerms(makeSystem([100], [1, 15, 100]));
  for (const t of [0.05, 0.3, 1]) near(stepValue(second, t), stepResponse(0.75, 10, t), 1e-9);
  const over = stepTerms(makeSystem([2], [1, 3, 2]));
  for (const t of [0.2, 1, 3]) near(stepValue(over, t), 1 - 2 * Math.exp(-t) + Math.exp(-2 * t), 1e-9);
  const integrator = stepTerms(makeSystem([1], [1, 1, 0]));
  for (const t of [0.5, 3]) near(stepValue(integrator, t), t - 1 + Math.exp(-t), 1e-9);
});

test('tf lib: overshoot, peak, rise and settling times match the second-order formulas', () => {
  const a = TF('100', '1 15 100');
  const m = a.metrics;
  near(m.overshoot, 100 * Math.exp((-0.75 * Math.PI) / Math.sqrt(1 - 0.75 ** 2)), 1e-3);
  near(m.peakTime, Math.PI / (10 * Math.sqrt(1 - 0.75 ** 2)), 1e-3);
  near(m.riseTime, crossTime(0.75, 10, 0.9, 2) - crossTime(0.75, 10, 0.1, 2), 2e-3);
  near(m.settling, settlingTime(0.75, 10), 2e-3);
  near(a.final, 1);
  const flat = stepMetrics([0, 1, 2, 3], [0, 0.5, 1, 1], 1);
  assert.equal(flat.overshoot, 0);
  assert.equal(flat.peakTime, null);
});

test('tf lib: closed-loop bandwidth and resonant peak follow the second-order formulas (ζ = 0.5, ωn = 10)', () => {
  const b = closedLoopBand(makeSystem([100], [1, 10, 100]));
  near(b.dc, 1);
  near(b.bandwidth, 10 * Math.sqrt(0.5 + Math.sqrt(1.25)), 1e-6);
  near(b.peak.mr, 1 / (2 * 0.5 * Math.sqrt(0.75)), 1e-6);
  near(b.peak.w, 10 * Math.sqrt(0.5), 1e-4);
  assert.equal(closedLoopBand(makeSystem([100], [1, 20, 100])).peak, null);
});

test('tf lib: root text lists conjugates once with ζ and ωn, repeated roots with their multiplicity', () => {
  assert.equal(rootsText(polyRoots([1, 7, 10, 0])), '0, -2, -5');
  assert.equal(rootsText(polyRoots([1, 2, 5])), '-1 ± j2 (ζ = 0.4472, ωn = 2.2361 rad/s)');
  assert.equal(rootsText(polyRoots([1, 3, 3, 1])), '-1 (×3)');
  assert.equal(rootsText([]), 'none');
});

test('tf lib: unity feedback on 10/(s(s+2)(s+5)) gives 12.1% overshoot, peak 3.00 s, rise 1.35 s, settling 4.53 s (checked by RK4)', () => {
  const a = TF('10', '1 7 10 0', { loop: 'unity' });
  const k = [7, 10, 10];
  const f = (x) => [x[1], x[2], 1 - k[2] * x[0] - k[1] * x[1] - k[0] * x[2]];
  const h = 1e-3;
  let x = [0, 0, 0];
  const y = [];
  for (let i = 0; i <= 20000; i++) {
    y.push(10 * x[0]);
    const k1 = f(x);
    const k2 = f(x.map((v, j) => v + (h / 2) * k1[j]));
    const k3 = f(x.map((v, j) => v + (h / 2) * k2[j]));
    const k4 = f(x.map((v, j) => v + h * k3[j]));
    x = x.map((v, j) => v + (h / 6) * (k1[j] + 2 * k2[j] + 2 * k3[j] + k4[j]));
  }
  const top = y.indexOf(Math.max(...y));
  near(a.metrics.overshoot, (y[top] - 1) * 100, 1e-3);
  near(a.metrics.peakTime, top * h, 1e-3);
  const at = (lv) => y.findIndex((v) => v >= lv) * h;
  near(a.metrics.riseTime, at(0.9) - at(0.1), 2e-3);
  let last = 0;
  y.forEach((v, i) => { if (Math.abs(v - 1) > 0.02) last = i; });
  near(a.metrics.settling, last * h, 2e-3);
  near(a.final, 1);
  assert.equal(a.closedStability.verdict, 'stable');
});

test('tf lib: closed loops with H(s) are built as G·Dh ÷ (D·Dh + G·Nh) and agree with the Routh array', () => {
  const a = TF('10', '(1 0)(1 2)', { loop: 'h', hnum: [1], hden: [0.5, 1] });
  assert.deepEqual(a.T.den.map((c) => Number(c.toFixed(9))), [0.5, 2, 2, 10]);
  const r = routh([1, 4, 4, 20]);
  assert.equal(r.rhp, 2);
  assert.deepEqual(a.closedStability, { verdict: 'unstable', rhp: 2, axis: 0 });
  assert.equal(a.final, null);
  assert.equal(a.metrics, null);
  const unity = TF('10', '1 7 10 0', { loop: 'unity' });
  assert.deepEqual(unity.T.den, polyAdd([1, 7, 10, 0], [10]));
});

test('tf lib: improper systems, a cancelled loop and a runaway response are reported', () => {
  assert.throws(() => TF('1 0 0', '1 1'), /numerator degree must not exceed/);
  assert.throws(() => TF('1', '1 1', { loop: 'h', hnum: [1, 0], hden: [1] }), /H\(s\): the numerator degree/);
  assert.throws(() => TF('1', '1 -1', { loop: 'open', tfinal: 1e6 }), /grows too fast/);
  assert.throws(() => TF('1', '1 1', { wmin: 10, wmax: 1 }), /must be above/);
  assert.throws(() => TF('1', '1 1', { wmin: 1e-9, wmax: 1e9 }), /12 decades/);
});

// ---------- transfer function: the tool ----------

test('transfer function: the default is 10/(s(s+2)(s+5)) with the margins of the worked example', () => {
  const id = 'transfer-function-analyzer';
  assert.match(val(id, {}, 'Stability of G(s)'), /^Marginally stable/);
  assert.equal(val(id, {}, 'Closed loop with unity feedback'), 'Stable');
  assert.equal(val(id, {}, 'Order and type'), 'Order 3, type 1');
  assert.equal(val(id, {}, 'Poles'), '0, -2, -5');
  assert.equal(val(id, {}, 'Zeros'), 'none');
  near(val(id, {}, 'Gain crossover'), 0.8979, 1e-4);
  near(val(id, {}, 'Phase margin'), 55.64, 1e-3);
  near(val(id, {}, 'Phase crossover'), 3.1623, 1e-4);
  near(val(id, {}, 'Gain margin'), 16.9, 1e-3);
  assert.equal(val(id, {}, 'DC gain'), '∞');
  near(val(id, {}, 'Velocity constant'), 1);
  assert.equal(val(id, {}, 'Acceleration constant'), 0);
  assert.equal(val(id, {}, 'Corner frequencies'), '2, 5');
  assert.equal(val(id, {}, 'High-frequency slope'), -60);
  assert.equal(val(id, {}, 'Step response'), 'Does not settle');
  assert.equal(out(id, {}).rows[0].label, 'Stability of G(s)');
});

test('transfer function: the default Bode table has 26 rows from 0.01 to 1000 rad/s with the right asymptotes', () => {
  const t = out('transfer-function-analyzer', {}).table;
  assert.deepEqual(t.head, ['ω (rad/s)', '|G(s)| (dB)', 'Phase (°)']);
  assert.equal(t.rows.length, 26);
  assert.equal(t.rows[0][0], 0.01);
  assert.equal(t.rows.at(-1)[0], 1000);
  near(t.rows[0][1], 40, 1e-3);
  near(t.rows[0][2], -90.401, 1e-3);
  near(t.rows.at(-1)[1], -160, 1e-3);
  near(t.rows.at(-1)[2], -269.6, 1e-3);
  const ranged = out('transfer-function-analyzer', { wmin: 0.1, wmax: 10, ppd: 10 }).table;
  assert.equal(ranged.rows.length, 21);
  assert.equal(ranged.rows[0][0], 0.1);
});

test('transfer function: 1/(s(s+1)(s+2)) matches the textbook margins', () => {
  const id = 'transfer-function-analyzer';
  const v = { num: '1', den: '(1 0)(1 1)(1 2)' };
  near(val(id, v, 'Gain crossover'), 0.4457, 1e-3);
  near(val(id, v, 'Phase margin'), 53.41, 1e-3);
  near(val(id, v, 'Phase crossover'), 1.4142, 1e-4);
  near(val(id, v, 'Gain margin'), 15.56, 1e-3);
});

test('transfer function: closing the loop gives the closed-loop poles, bandwidth, peak and step metrics', () => {
  const id = 'transfer-function-analyzer';
  const v = { loop: 'unity' };
  assert.equal(val(id, v, 'Closed-loop stability'), 'Stable');
  assert.match(val(id, v, 'Open-loop G(s) stability'), /^Marginally stable/);
  assert.match(val(id, v, 'Closed-loop poles'), /-5\.5157/);
  assert.match(val(id, v, 'Closed-loop poles'), /-0\.74215 ± j1\.1235 \(ζ = 0\.5512, ωn = 1\.3465 rad\/s\)/);
  near(val(id, v, 'Closed-loop DC gain'), 1);
  near(val(id, v, 'Bandwidth'), 1.589, 1e-3);
  near(val(id, v, 'Resonant peak'), 1.075, 1e-3);
  near(val(id, v, 'Final value'), 1);
  near(val(id, v, 'Overshoot'), 12.12, 1e-3);
  near(val(id, v, 'Peak time'), 3.002, 1e-3);
  near(val(id, v, 'Rise time'), 1.346, 2e-3);
  near(val(id, v, 'Settling time'), 4.527, 1e-3);
  const t = out(id, { ...v, table: 'step' }).table;
  assert.equal(t.rows.length, 21);
  assert.deepEqual(t.rows[0], [0, 0]);
  near(t.rows.at(-1)[1], 1, 1e-2);
  assert.match(t.caption, /closed loop/);
});

test('transfer function: a second-order lag has no crossovers and the exact step metrics', () => {
  const id = 'transfer-function-analyzer';
  const v = { num: '100', den: '1 15 100' };
  assert.equal(val(id, v, 'Gain crossover'), 'none');
  assert.equal(val(id, v, 'Phase crossover'), 'none');
  assert.equal(val(id, v, 'Poles'), '-7.5 ± j6.6144 (ζ = 0.75, ωn = 10 rad/s)');
  near(val(id, v, 'Overshoot'), 2.8375, 1e-3);
  near(val(id, v, 'Peak time'), 0.475, 1e-3);
  near(val(id, v, 'DC gain'), 1);
  assert.equal(val(id, v, 'High-frequency slope'), -40);
  assert.equal(val(id, { ...v, num: '1 2', den: '(1 0)(1 5)' }, 'Zeros'), '-2');
});

test('transfer function: a gain above the critical value gives negative margins and an unstable closed loop', () => {
  const id = 'transfer-function-analyzer';
  const v = { num: '10', den: '(1 1)(1 1)(1 1)', loop: 'unity' };
  assert.match(val(id, v, 'Closed-loop stability'), /^Unstable \(2 poles in the right half-plane\)/);
  near(val(id, v, 'Phase margin'), -7.05, 5e-3);
  near(val(id, v, 'Gain margin'), -1.938, 1e-3);
  assert.equal(val(id, v, 'Step response'), 'Does not settle');
  assert.equal(has(id, v, 'Bandwidth'), false);
  assert.match(val(id, { num: '10', den: '1 -1' }, 'Stability of G(s)'), /^Unstable \(1 pole in the right half-plane\)/);
  assert.equal(val(id, { num: '10', den: '1 -1' }, 'Closed loop with unity feedback'), 'Stable');
});

test('transfer function: feedback H(s) uses the loop gain G·H for the margins and gives the Routh result', () => {
  const id = 'transfer-function-analyzer';
  const v = { num: '10', den: '(1 0)(1 2)', loop: 'h', hnum: '1', hden: '0.5 1' };
  assert.match(val(id, v, 'Closed-loop stability'), /^Unstable \(2 poles/);
  assert.equal(val(id, v, 'Feedback path'), 'H(s) = 1 / (0.5s +1)');
  assert.match(val(id, v, 'Open-loop G(s)H(s) stability'), /^Marginally stable/);
  near(val(id, v, 'Gain margin'), -1.938, 1e-3);
  assert.equal(has(id, v, 'Velocity constant'), false);
  assert.equal(out(id, v).table.head[1], '|G(s)H(s)| (dB)');
});

test('transfer function: the final time changes the table only, never the metrics', () => {
  const id = 'transfer-function-analyzer';
  const v = { loop: 'unity', table: 'step' };
  const auto = out(id, v);
  const short = out(id, { ...v, tfinal: 2 });
  assert.equal(val(id, { ...v, tfinal: 2 }, 'Overshoot'), val(id, v, 'Overshoot'));
  assert.equal(val(id, { ...v, tfinal: 2 }, 'Settling time'), val(id, v, 'Settling time'));
  near(short.table.rows.at(-1)[0], 2);
  near(auto.table.rows.at(-1)[0], 10.779, 1e-3);
});

test('transfer function: marginal, repeated and pure-gain systems', () => {
  const id = 'transfer-function-analyzer';
  assert.match(val(id, { num: '1', den: '1 0 1' }, 'Stability of G(s)'), /^Marginally stable/);
  assert.equal(val(id, { num: '1', den: '1 3 3 1' }, 'Poles'), '-1 (×3)');
  assert.equal(val(id, { num: '5', den: '1' }, 'Stability of G(s)'), 'Stable');
  assert.equal(val(id, { num: '5', den: '1' }, 'Gain crossover'), 'none');
  assert.equal(val(id, { num: '1 0', den: '1 3 2' }, 'Final value'), 0);
  near(val(id, { num: '2', den: '1', k: 3 }, 'DC gain'), 6);
  assert.equal(val(id, { num: '1', den: '1 -1', k: -1 }, 'Closed loop with unity feedback'), 'Stable');
});

test('transfer function: bad input is explained', () => {
  const id = 'transfer-function-analyzer';
  fails(id, { k: 0 }, /cannot be zero/);
  fails(id, { num: '1 0 0', den: '1 1' }, /numerator degree must not exceed/);
  fails(id, { num: 'abc' }, /Numerator: use numbers/);
  fails(id, { den: '1 1 1 1 1 1 1 1 1 1 1 1' }, /degree must be at most 10/);
  fails(id, { den: '0' }, /cannot be all zeros/);
  fails(id, { loop: 'h', hnum: 'x' }, /Feedback numerator/);
  fails(id, { loop: 'h', hnum: '1 0', hden: '1' }, /H\(s\): the numerator degree/);
  fails(id, { wmin: 5, wmax: 1 }, /must be above/);
});
