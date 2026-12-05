// Electronics design tools: linear regulators, transistor switches, microcontroller timers, UART baud rates, meter ranges and control systems.
// The calculations live in lib/electrical-design-*.js.

import { fail } from '../core/kit.js';
import { fmt } from '../core/format.js';
import { N, I, T, C, S } from '../lib/inputs.js';
import { sig } from '../lib/engmath-num.js';
import { eng, nearestE } from '../lib/electrical-si.js';
import { parsePoly } from '../lib/electrical-control.js';
import { lm317Vout, lm317R2, regulatorThermal, bjtSwitch, mosfetSwitch } from '../lib/electrical-design-analog.js';
import { timer8051, avrTimer, armTimer, hex, FRAMES, BAUD_FUNCTIONS, frameTime } from '../lib/electrical-design-embedded.js';
import { ammeterFromMovement, voltmeterFromMovement, extendAmmeter, extendVoltmeter, voltmeterLoading } from '../lib/electrical-design-measure.js';
import { analyze, tfReport } from '../lib/electrical-design-tf.js';

// Topics declared for the electrical subject in categories.js.
const ANALOG = 'Analog electronics';
const EMBEDDED = 'Microcontrollers and embedded';
const INSTRUMENTATION = 'Instrumentation';
const CONTROL = 'Control systems';

const yesNo = (ok) => (ok ? 'Yes' : 'No');
const off = (value, target) => {
  const p = ((value - target) / target) * 100;
  return `${p < 0 ? '−' : '+'}${sig(Math.abs(p), 3)}% from the target`;
};
const flyback = (inductive) => ({
  label: 'Flyback diode',
  value: inductive ? 'Needed' : 'Not needed',
  hint: inductive ? 'across the coil, cathode to the supply (a 1N4007 suits relays and small motors)' : 'a resistive load or an LED does not kick back',
});

// ---------- Timer rows: 8051, AVR and ARM ----------

const errorRow = (error) => ({ label: 'Error', value: sig(error, 3), fmt: 'pct', hint: 'actual against requested' });
const dutyRow = (actual, asked) => ({ label: 'Actual duty cycle', value: sig(actual, 5), fmt: 'pct', hint: `${asked}% asked for` });

function rows8051(r, no, task, duty) {
  const th = `TH${no}:TL${no}`;
  const common = [
    { label: 'TMOD register', value: `${hex(r.tmod, 2)}h`, hint: `timer ${no}, mode ${r.mode}, GATE = 0, C/T = 0 (timer)` },
    { label: 'Machine-cycle time', value: sig(r.tmc * 1e6, 6), unit: 'µs', hint: '12 oscillator clocks' },
  ];
  if (task === 'pwm') {
    return [
      { label: `High-phase reload (${th})`, value: r.high.text, hint: `${r.high.count} machine cycles` },
      { label: `Low-phase reload (${th})`, value: r.low.text, hint: `${r.low.count} machine cycles` },
      ...common,
      { label: 'Actual PWM frequency', value: sig(r.actualFreq, 6), unit: 'Hz' },
      dutyRow(r.actualDuty, duty),
      errorRow(r.error),
    ];
  }
  const auto = r.mode === 2;
  return [
    {
      label: auto ? `Reload value (TH${no} and TL${no})` : `Reload value (${th})`,
      value: auto ? `${r.reload.th}h` : r.reload.text,
      hint: auto ? 'mode 2: 8-bit auto-reload, TH holds the reload' : 'mode 1: 16-bit timer, reload TH and TL in the interrupt',
    },
    ...common,
    { label: 'Machine cycles per overflow', value: r.count, fmt: 'int', hint: r.n === 1 ? `${sig(r.total, 8)} wanted` : `${sig(r.total, 8)} wanted in all, over ${r.n} overflows` },
    r.n > 1 && { label: 'Overflows to count', value: r.n, fmt: 'int', hint: 'count them in the interrupt routine' },
    task === 'delay'
      ? { label: 'Actual interval', value: sig(r.actualSeconds * 1000, 6), unit: 'ms' }
      : { label: 'Actual frequency', value: sig(r.actualFreq, 6), unit: 'Hz' },
    errorRow(r.error),
    { label: 'Longest interval in mode 1', value: sig(r.maxMode1 * 1000, 6), unit: 'ms' },
  ];
}

const AVR_MODES = {
  delay: (t, bits) => `CTC (WGM${t}${bits === 16 ? '2' : '1'} = 1), TOP = OCR${t}A; enable the compare-match interrupt OCIE${t}A`,
  square: (t, bits) => `CTC (WGM${t}${bits === 16 ? '2' : '1'} = 1), toggle OC${t}A on compare match (COM${t}A0 = 1)`,
  pwm: (t, bits) => (bits === 16
    ? 'fast PWM mode 14 (WGM13:0 = 1110), TOP = ICR1, non-inverting on OC1A (COM1A1 = 1)'
    : `fast PWM (WGM01:0 = 11), TOP = 0xFF, non-inverting on OC${t}A (COM${t}A1 = 1)`),
};

function rowsAvr(r, bits, task, duty) {
  const t = bits === 16 ? '1' : '0';
  const { best } = r;
  const wide = task === 'pwm' && bits === 16;
  const registers = (x) => (wide ? `ICR1 = ${x.top - 1}, OCR1A = ${x.ocr}` : `OCR${t}A = ${x.ocr}`);
  const actual = (x) => sig(task === 'delay' ? x * 1000 : x, 6);
  return {
    rows: [
      ...(wide ? [{ label: 'ICR1 (TOP)', value: best.top - 1, fmt: 'int' }] : []),
      { label: `OCR${t}A${task === 'pwm' ? ' (duty)' : ''}`, value: best.ocr, fmt: 'int' },
      { label: 'Prescaler', value: best.n, fmt: 'int', hint: `CS${t}2:0 = ${best.cs}` },
      task === 'delay'
        ? { label: 'Actual interval', value: actual(best.actual), unit: 'ms' }
        : { label: 'Actual frequency', value: actual(best.actual), unit: 'Hz' },
      errorRow(best.error),
      task === 'pwm' && dutyRow(r.actualDuty, duty),
      { label: 'Timer mode', value: AVR_MODES[task](t, bits) },
    ],
    table: {
      head: ['Prescaler', 'CS bits', 'Counts per period', 'Registers', task === 'delay' ? 'Actual (ms)' : 'Actual (Hz)', 'Error %'],
      rows: r.rows.map((x) => (x.fits
        ? [x.n, x.cs, x.top, registers(x), actual(x.actual), sig(x.error, 3)]
        : [x.n, x.cs, '—', 'does not fit', '—', '—'])),
      caption: `Prescaler choices for the ${bits}-bit timer`,
    },
  };
}

function rowsArm(r, task, duty) {
  return [
    { label: 'Prescaler PSC', value: r.psc, fmt: 'int', hint: `divides the timer clock by ${r.psc + 1}` },
    { label: 'Auto-reload ARR', value: r.arr, fmt: 'int', hint: `${r.arr + 1} ticks per period` },
    task === 'pwm' && { label: 'Compare CCR', value: r.ccr, fmt: 'int', hint: 'PWM mode 1: duty = CCR ÷ (ARR + 1)' },
    task === 'delay'
      ? { label: 'Actual interval', value: sig(r.period * 1000, 6), unit: 'ms' }
      : { label: 'Actual frequency', value: sig(r.actualFreq, 6), unit: 'Hz' },
    errorRow(r.error),
    task === 'pwm' && dutyRow(r.actualDuty, duty),
  ];
}

// ---------- UART ----------

const BAUDS = [1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200, 230400];
const BAUD_LIMITS = {
  '8051': 'Timer 1 mode 2 cannot make this baud rate at this clock (TH1 must stay between 0 and 255): try SMOD = 1, another crystal such as 11.0592 or 22.1184 MHz, or a lower baud rate',
  avr: 'UBRR would fall outside 0 to 4095 at this clock: lower the baud rate or the clock, or change U2X',
  arm: 'The divider would fall outside 1 to 4095.94 at this clock: lower the baud rate or the clock',
};
const BAUD_REGISTER = {
  '8051': (r) => ({ label: 'TH1 reload value', value: r.text, hint: `${r.th1} decimal; TMOD = 20h (timer 1, mode 2), SCON = 50h, then SETB TR1` }),
  avr: (r, u2x) => ({ label: 'UBRR register', value: r.text, hint: `UBRRH = ${hex(r.ubrr >> 8, 2)}h, UBRRL = ${hex(r.ubrr & 255, 2)}h${u2x ? ', U2X = 1' : ''}` }),
  arm: (r) => ({ label: 'USART BRR register', value: r.text, hint: `mantissa ${r.mantissa}, fraction ${r.fraction}/16, USARTDIV = ${r.usartdiv}` }),
};

const LOOPS = [['open', 'Open loop G(s)'], ['unity', 'Close with unity negative feedback'], ['h', 'Close with feedback H(s)']];

export default [
  {
    id: 'linear-regulator-calculator', name: 'Linear regulator calculator (LM317 and 78xx)', type: 'calc', group: ANALOG,
    desc: 'LM317 output voltage and resistors for a target, plus dropout, power dissipation and heat-sink need for LM317 and 78xx regulators.',
    keywords: ['lm317 calculator', 'lm317 resistor calculator', 'adjustable voltage regulator', '7805 heat sink', 'voltage regulator power dissipation', 'heatsink thermal resistance', 'linear regulator', 'dropout voltage', 'junction temperature', '78xx', '1.25 v reference'],
    inputs: [
      S('mode', 'What to calculate', [['out', 'LM317 output from R1 and R2'], ['set', 'R1 and R2 for a target voltage'], ['fixed', 'Dissipation and heat sink for any linear regulator']]),
      N('vin', 'Input voltage', 12, { unit: 'V', gt: 0, max: 1000 }),
      N('r1', 'R1 (output to adjust pin)', 240, { unit: 'Ω', gt: 0, max: 1e6, help: 'LM317 modes; the datasheet suggests 240 Ω' }),
      N('r2', 'R2 (adjust pin to ground)', 720, { unit: 'Ω', min: 0, max: 1e7, help: 'used when calculating the output' }),
      N('vtarget', 'Target output voltage', 9, { unit: 'V', gt: 0, max: 1000, help: 'used when calculating R2; must be above Vref' }),
      N('vfixed', 'Fixed regulator output', 5, { unit: 'V', gt: 0, max: 1000, help: 'used for the dissipation mode: 7805 = 5 V, 7812 = 12 V' }),
      N('iload', 'Load current', 0.5, { unit: 'A', gt: 0, max: 100 }),
      N('vref', 'Reference voltage Vref', 1.25, { unit: 'V', gt: 0, max: 100, help: 'LM317 typical' }),
      N('iadj', 'Adjust-pin current', 50, { unit: 'µA', min: 0, max: 1000, help: 'LM317 typical' }),
      N('dropout', 'Dropout voltage', 2, { unit: 'V', min: 0, max: 100, help: 'about 2 V for LM317 and 7805; 0.3 to 0.6 V for low-dropout parts' }),
      N('rjc', 'Junction to case θjc', 5, { unit: '°C/W', min: 0, max: 1000 }),
      N('rcs', 'Case to heat sink θcs', 1, { unit: '°C/W', min: 0, max: 1000, help: 'about 1 °C/W with thermal grease, more with a mica washer' }),
      N('rja', 'Junction to ambient θja, no heat sink', 50, { unit: '°C/W', gt: 0, max: 1000, help: 'TO-220 package: about 50 °C/W' }),
      N('tamb', 'Ambient temperature', 40, { unit: '°C', min: -100, max: 200 }),
      N('tjmax', 'Maximum junction temperature', 125, { unit: '°C', min: -100, max: 400 }),
    ],
    compute({ mode, vin, r1, r2, vtarget, vfixed, iload, vref, iadj, dropout, rjc, rcs, rja, tamb, tjmax }) {
      const ia = iadj / 1e6;
      const rows = [];
      let vout = vfixed;
      if (mode === 'out') {
        vout = lm317Vout(vref, r1, r2, ia);
        rows.push({ label: 'Output voltage Vout', value: sig(vout, 5), unit: 'V', hint: 'Vref·(1 + R2/R1) + Iadj·R2' });
      } else if (mode === 'set') {
        if (vtarget <= vref) fail(`The target must be above the reference voltage (${vref} V): the regulator cannot output less`);
        const exact = lm317R2(vref, r1, vtarget, ia);
        vout = vtarget;
        rows.push({ label: 'R2 for the target', value: eng(exact, 'Ω'), hint: `with R1 = ${eng(r1, 'Ω')}` });
        for (const series of ['E24', 'E96']) {
          const r = nearestE(exact, series);
          const v = lm317Vout(vref, r1, r, ia);
          rows.push({ label: `Nearest ${series} R2`, value: eng(r, 'Ω') }, { label: `Vout with the ${series} R2`, value: sig(v, 5), unit: 'V', hint: off(v, vtarget) });
        }
      }
      if (mode !== 'fixed') rows.push({ label: 'Programming current Vref/R1', value: sig((vref / r1) * 1000, 4), unit: 'mA', hint: 'the LM317 needs a minimum load of about 3.5 to 10 mA; the divider helps to supply it' });
      const t = regulatorThermal({ vin, vout, iload, dropout, rjc, rcs, rja, tamb, tjmax });
      const sink = t.tjFree > tjmax;
      return [
        ...rows,
        { label: 'Power dissipated', value: sig(t.p, 4), unit: 'W', hint: '(Vin − Vout) × load current' },
        { label: 'Efficiency', value: sig(t.efficiency, 3), fmt: 'pct', hint: 'Vout ÷ Vin, quiescent current ignored' },
        { label: 'Minimum input voltage', value: sig(t.minVin, 4), unit: 'V', hint: 'Vout + dropout' },
        { label: 'Input headroom', value: t.headroom ? 'OK' : 'Too low', hint: t.headroom ? '' : 'below Vout + dropout the output falls out of regulation, so the figures here do not apply' },
        { label: 'Junction temperature without heat sink', value: sig(t.tjFree, 4), unit: '°C', hint: `Tamb + P·θja; the limit is ${tjmax} °C` },
        { label: 'Heat sink needed?', value: yesNo(sink) },
        sink && {
          label: 'Maximum heat-sink resistance θsa',
          value: t.rsa > 0 ? sig(t.rsa, 4) : 'None is enough',
          unit: t.rsa > 0 ? '°C/W' : '',
          hint: t.rsa > 0 ? 'a sink at or below this keeps the junction at its limit: choose a lower value for margin' : 'even a perfect sink cannot hold the junction at its limit: lower the dissipation or the ambient temperature',
        },
      ];
    },
    formula: 'LM317: Vout = Vref·(1 + R2/R1) + Iadj·R2, so R2 = (Vout − Vref) ÷ (Vref/R1 + Iadj)\nP = (Vin − Vout)·Iload; efficiency ≈ Vout ÷ Vin; the input must be at least Vout + dropout\nTj = Tamb + P·θja without a sink; with one, θsa ≤ (Tjmax − Tamb) ÷ P − θjc − θcs',
    note: 'Educational design check, not a certified design. The reference values are datasheet typicals (LM317: Vref 1.25 V, Iadj 50 µA, dropout about 2 V): confirm them in the manufacturer datasheet and keep a thermal margin.',
  },

  {
    id: 'transistor-switch-calculator', name: 'Transistor switch and relay driver calculator', type: 'calc', group: ANALOG,
    desc: 'Base resistor, drive current and power for a BJT or logic-level MOSFET switching an LED, relay or motor, with flyback and pin checks.',
    keywords: ['transistor switch calculator', 'base resistor calculator', 'npn transistor switch', 'relay driver circuit', 'bc547 base resistor', '2n2222 switch', 'mosfet switch', 'arduino transistor', 'saturation', 'forced beta', 'flyback diode'],
    inputs: [
      S('device', 'Switching device', [['npn', 'NPN BJT (low-side switch)'], ['pnp', 'PNP BJT (high-side switch)'], ['mos', 'N-MOSFET, logic level (low-side switch)']]),
      N('vcc', 'Load supply', 12, { unit: 'V', gt: 0, max: 1000 }),
      N('iload', 'Load current', 100, { unit: 'mA', gt: 0, max: 100000 }),
      N('vdrive', 'Drive voltage', 5, { unit: 'V', gt: 0, max: 1000, help: 'logic high level; for a PNP use the emitter supply minus the pin low level' }),
      N('vbe', 'Base-emitter voltage Vbe', 0.7, { unit: 'V', min: 0, max: 5, help: 'BJT only' }),
      N('beta', 'Forced β (Ic ÷ Ib)', 10, { gt: 1, max: 1000, help: 'BJT only: use 10 for general switching' }),
      N('vcesat', 'Saturation voltage Vce(sat)', 0.2, { unit: 'V', min: 0, max: 50, help: 'BJT only' }),
      N('pinmax', 'Pin current limit', 20, { unit: 'mA', gt: 0, max: 10000, help: 'what the microcontroller pin can safely source or sink' }),
      N('rds', 'MOSFET Rds(on)', 0.1, { unit: 'Ω', min: 0, max: 1000, help: 'MOSFET only: the datasheet value at your Vgs' }),
      N('vth', 'MOSFET gate threshold Vth', 2, { unit: 'V', gt: 0, max: 20, help: 'MOSFET only' }),
      C('inductive', 'Load is a relay, motor or other coil', true),
    ],
    compute({ device, vcc, iload, vdrive, vbe, beta, vcesat, pinmax, rds, vth, inductive }) {
      const ic = iload / 1000;
      const pin = pinmax / 1000;
      if (device === 'mos') {
        const r = mosfetSwitch({ vdrive, vth, rds, ic, pinmax: pin });
        if (r.drop >= vcc) fail(`The MOSFET would drop ${sig(r.drop, 3)} V at this current, which is not below the ${vcc} V supply: check Rds(on) and the load current`);
        return [
          { label: 'Gate overdrive Vgs − Vth', value: sig(r.margin, 4), unit: 'V' },
          { label: 'Fully on?', value: r.margin <= 0 ? 'No: Vgs is at or below the threshold' : r.full ? 'Yes (Vgs is at least 2·Vth)' : 'Not fully: use the Rds(on) the datasheet gives at this Vgs' },
          { label: 'Rds(on) voltage drop', value: sig(r.drop * 1000, 4), unit: 'mV' },
          { label: 'Conduction loss I²·Rds(on)', value: sig(r.loss * 1000, 4), unit: 'mW' },
          { label: 'Gate resistor', value: eng(r.rgStd, 'Ω'), hint: `at least ${eng(r.rgMin, 'Ω')} so the pin's charging current stays within ${pinmax} mA; it also slows the edges and damps ringing` },
          { label: 'Gate pull-down', value: '10 kΩ', hint: 'gate to ground: keeps the MOSFET off while the pin floats during reset' },
          flyback(inductive),
        ];
      }
      if (vcesat >= vcc) fail('The load supply must be above Vce(sat)');
      const r = bjtSwitch({ vdrive, vbe, ic, beta, pinmax: pin });
      const saturated = r.pinOk && r.ibReal * beta >= ic * (1 - 1e-9);
      const ibMa = sig(r.ibReal * 1000, 4);
      return [
        { label: 'Base resistor RB', value: sig(r.rb, 5), unit: 'Ω', hint: `(Vdrive − Vbe) ÷ Ib${device === 'pnp' ? '; the pin pulls the base low' : ''}` },
        { label: 'Required base current Ib = Ic/β', value: sig(r.ib * 1000, 5), unit: 'mA' },
        { label: 'Standard RB (E24, at or below)', value: eng(r.rbStd, 'Ω'), hint: 'rounding down gives a little more base current, so the transistor stays saturated' },
        { label: 'Actual base current', value: sig(r.ibReal * 1000, 5), unit: 'mA', hint: `forced β = ${sig(r.betaReal, 4)}` },
        { label: 'Pin current check', value: r.pinOk ? 'OK' : 'Too high', hint: r.pinOk ? `${ibMa} mA is within the ${pinmax} mA pin limit` : `${ibMa} mA exceeds the ${pinmax} mA pin limit: use a Darlington, a MOSFET or a driver such as the ULN2003` },
        { label: 'Saturated?', value: yesNo(saturated), hint: 'Ib × forced β reaches Ic and the pin can supply Ib; the transistor needs an hFE of at least the forced β at this current' },
        { label: 'Collector dissipation Vce(sat)·Ic', value: sig(vcesat * iload, 4), unit: 'mW', hint: `plus ${sig(vbe * r.ibReal * 1000, 3)} mW in the base-emitter junction` },
        { label: 'Base-emitter pull-down', value: '10 kΩ', hint: 'keeps the transistor off while the pin floats during reset' },
        flyback(inductive),
      ];
    },
    formula: 'Saturated switch: Ib = Ic ÷ β(forced); RB = (Vdrive − Vbe) ÷ Ib, rounded down to an E24 value; P = Vce(sat)·Ic + Vbe·Ib\nLogic-level N-MOSFET: fully on when Vgs ≳ 2·Vth; drop = Ic·Rds(on); loss = Ic²·Rds(on); gate resistor ≥ Vdrive ÷ pin limit',
    note: 'Typical values are editable. Check the datasheet for hFE at the chosen collector current, Rds(on) at your gate voltage and the safe operating area. A PNP high-side switch also needs the pin to rise to about the emitter supply to turn it off.',
  },

  {
    id: 'mcu-timer-calculator', name: 'Microcontroller timer and PWM calculator (8051, AVR, ARM)', type: 'calc', group: EMBEDDED,
    desc: 'Reload, prescaler and compare values for a timer delay, output frequency or PWM on 8051, AVR/Arduino and ARM Cortex-M timers.',
    keywords: ['timer calculator', '8051 timer delay', 'tmod value', 'th0 tl0 calculation', 'arduino timer interrupt', 'ocr1a calculator', 'prescaler calculator', 'ctc mode', 'pwm frequency calculator', 'stm32 psc arr', 'timer reload value', 'machine cycle'],
    inputs: [
      S('family', 'Microcontroller timer', [['8051', '8051 (12 clocks per machine cycle)'], ['avr16', 'AVR 16-bit Timer1 (ATmega328P)'], ['avr8', 'AVR 8-bit Timer0 (ATmega328P)'], ['arm', 'ARM Cortex-M (16-bit PSC and ARR)']]),
      S('task', 'Task', [['delay', 'Interval delay'], ['square', 'Square-wave frequency'], ['pwm', 'PWM frequency and duty']]),
      N('fclk', 'Clock', 11.0592, { unit: 'MHz', gt: 0, max: 1000, help: 'the 8051 crystal or the timer input clock (an Arduino Uno runs at 16 MHz)' }),
      N('interval', 'Interval', 1, { unit: 'ms', gt: 0, max: 1e8, help: 'for the interval delay' }),
      N('freq', 'Frequency', 1000, { unit: 'Hz', gt: 0, max: 1e8, help: 'for a square wave or PWM' }),
      N('duty', 'PWM duty cycle', 50, { unit: '%', min: 0, max: 100 }),
      S('timer', '8051 timer', [['T0', 'Timer 0'], ['T1', 'Timer 1']]),
    ],
    compute({ family, task, fclk, interval, freq, duty, timer }) {
      const f = fclk * 1e6;
      const seconds = interval / 1000;
      if (family === '8051') return rows8051(timer8051({ fosc: f, task, interval: seconds, freq, duty, timer }), timer === 'T1' ? '1' : '0', task, duty);
      if (family === 'arm') return rowsArm(armTimer({ fclk: f, task, interval: seconds, freq, duty }), task, duty);
      const bits = family === 'avr16' ? 16 : 8;
      return rowsAvr(avrTimer({ fclk: f, bits, task, interval: seconds, freq, duty }), bits, task, duty);
    },
    formula: '8051: count = interval ÷ (12 ÷ fosc); reload = 65536 − count (mode 1) or 256 − count (mode 2)\nAVR CTC: OCR = fclk ÷ (N·f) − 1; a toggled output has f = fclk ÷ (2·N·(1 + OCR)); fast PWM: f = fclk ÷ (N·(TOP + 1)), duty = (OCR + 1) ÷ (TOP + 1)\nARM: f = fclk ÷ ((PSC + 1)·(ARR + 1)); CCR = duty × (ARR + 1)',
    note: 'Defaults suit the classic 8051, the ATmega328P (prescalers 1, 8, 64, 256 and 1024 of Timer0 and Timer1) and a 16-bit ARM timer: check the clock tree, timer width and prescaler list of your device (ATmega328P Timer2 differs). The 8051 has no PWM hardware, so its PWM reloads the high value and then the low value on each overflow while the interrupt routine toggles the pin.',
  },

  {
    id: 'uart-baud-rate-calculator', name: 'UART baud rate and error calculator', type: 'calc', group: EMBEDDED,
    desc: 'Baud-rate register values and percentage error for 8051 (TH1, SMOD), AVR (UBRR) and ARM (BRR), plus serial frame transfer time.',
    keywords: ['baud rate calculator', 'uart baud rate error', 'th1 value for 9600 baud', '8051 serial baud rate', 'ubrr calculator', 'avr baud rate', '11.0592 mhz crystal', 'stm32 brr', 'baud error percentage', 'usart divisor', 'smod'],
    inputs: [
      S('family', 'Microcontroller', [['8051', '8051 Timer 1 mode 2'], ['avr', 'AVR USART (UBRR)'], ['arm', 'ARM USART BRR (16× oversampling)']]),
      N('fclk', 'Clock', 11.0592, { unit: 'MHz', gt: 0, max: 1000, help: 'the 8051 crystal, the AVR system clock or the USART peripheral clock' }),
      N('baud', 'Baud rate', 9600, { unit: 'baud', gt: 0, max: 10000000 }),
      S('smod', '8051 SMOD bit', [['0', 'SMOD = 0'], ['1', 'SMOD = 1 (doubles the baud rate)']]),
      C('u2x', 'AVR double-speed mode (U2X)', false),
      S('frame', 'Frame format', Object.keys(FRAMES)),
      I('bytes', 'Bytes to send', 100, { min: 1, max: 1e9 }),
    ],
    compute({ family, fclk, baud, smod, u2x, frame, bytes }) {
      const calc = (b) => BAUD_FUNCTIONS[family]({ fosc: fclk * 1e6, baud: b, smod: Number(smod), u2x });
      const r = calc(baud);
      if (!r) fail(BAUD_LIMITS[family]);
      const bits = FRAMES[frame];
      const good = Math.abs(r.error) <= 2;
      return {
        rows: [
          BAUD_REGISTER[family](r, u2x),
          { label: 'Actual baud rate', value: sig(r.actual, 6), unit: 'baud' },
          { label: 'Baud-rate error', value: sig(r.error, 3), fmt: 'pct', hint: 'actual against requested' },
          { label: 'Within ±2%?', value: yesNo(good), hint: good ? 'reliable for most links' : 'framing errors are likely: change the crystal, the mode or the baud rate' },
          { label: 'Bits per frame', value: bits, fmt: 'int', hint: `${frame}: start, data, parity and stop bits` },
          { label: 'Bytes per second', value: sig(r.actual / bits, 6) },
          { label: `Time to send ${fmt(bytes, 'int')} bytes`, value: sig(frameTime(frame, bytes, r.actual), 6), unit: 's' },
        ],
        table: {
          head: ['Baud rate', 'Register', 'Actual baud', 'Error %', 'Within ±2%'],
          rows: BAUDS.map((b) => {
            const x = calc(b);
            return x ? [b, x.text, sig(x.actual, 6), sig(x.error, 3), yesNo(Math.abs(x.error) <= 2)] : [b, '—', '—', '—', 'Out of range'];
          }),
          caption: 'Standard baud rates with this clock and mode',
        },
      };
    },
    formula: '8051: baud = 2^SMOD · fosc ÷ (384·(256 − TH1)), so TH1 = 256 − 2^SMOD·fosc ÷ (384·baud)\nAVR: UBRR = fosc ÷ (16·baud) − 1 (fosc ÷ (8·baud) − 1 with U2X); actual = fosc ÷ (16·(UBRR + 1))\nSTM32: USARTDIV = fclk ÷ (16·baud); BRR = mantissa·16 + round(16·fraction)\nError % = (actual − wanted) ÷ wanted × 100',
    note: 'Errors above about 2% cause framing errors. Oversampling by 8 on ARM and the fractional baud generators of other parts are not modelled.',
  },

  {
    id: 'instrument-range-extension', name: 'Ammeter shunt and voltmeter multiplier', type: 'calc', group: INSTRUMENTATION,
    desc: 'Shunt for an ammeter, series resistor for a voltmeter and the loading error of a meter from a galvanometer or meter movement.',
    keywords: ['galvanometer to ammeter', 'galvanometer to voltmeter', 'shunt resistance', 'multiplier resistance', 'range extension', 'ammeter shunt', 'voltmeter series resistance', 'class 12 physics practical', 'moving coil meter', 'meter loading'],
    inputs: [
      S('mode', 'What to calculate', [['g2a', 'Galvanometer → ammeter (shunt)'], ['g2v', 'Galvanometer → voltmeter (series resistor)'], ['xa', 'Extend an ammeter range'], ['xv', 'Extend a voltmeter range'], ['load', 'Voltmeter loading error']]),
      N('rm', 'Meter resistance', 100, { unit: 'Ω', gt: 0, max: 1e12, help: 'galvanometer G, ammeter resistance or voltmeter resistance Rv' }),
      N('ifs', 'Full-scale current of the movement', 1, { unit: 'mA', gt: 0, max: 1e6, help: 'galvanometer modes' }),
      N('target', 'New full-scale value', 5, { gt: 0, max: 1e9, help: 'A for an ammeter, V for a voltmeter' }),
      N('fs', 'Existing full-scale value', 1, { gt: 0, max: 1e9, help: 'extend modes: A for an ammeter, V for a voltmeter' }),
      N('rs', 'Source resistance', 10000, { unit: 'Ω', min: 0, max: 1e12, help: 'loading mode: resistance of the circuit being measured' }),
      N('vtrue', 'True voltage', 10, { unit: 'V', gt: 0, max: 1e9, help: 'loading mode: the voltage before the meter is connected' }),
    ],
    compute({ mode, rm, ifs, target, fs, rs, vtrue }) {
      const ig = ifs / 1000;
      if (mode === 'g2a' || mode === 'xa') {
        const r = mode === 'g2a' ? ammeterFromMovement({ g: rm, ig, i: target }) : extendAmmeter({ rm, ifs: fs, i: target });
        return [
          { label: 'Shunt resistance Rsh', value: sig(r.shunt, 5), unit: 'Ω', hint: mode === 'g2a' ? 'Ig·G ÷ (I − Ig)' : 'Rm ÷ (m − 1)' },
          { label: 'Multiplying power m', value: sig(r.multiplier, 6), hint: 'new full scale ÷ old full scale' },
          { label: 'New ammeter resistance', value: sig(r.rTotal, 5), unit: 'Ω', hint: 'meter in parallel with the shunt' },
          { label: 'Voltage drop at full scale', value: sig(r.burden, 4), unit: 'V', hint: 'the burden the ammeter adds to the circuit' },
          { label: 'Current through the shunt', value: sig(r.shuntCurrent, 6), unit: 'A' },
          { label: 'Power in the shunt at full scale', value: sig(r.shuntPower, 4), unit: 'W', hint: 'choose a shunt rated well above this' },
        ];
      }
      if (mode === 'g2v' || mode === 'xv') {
        const r = mode === 'g2v' ? voltmeterFromMovement({ g: rm, ig, v: target }) : extendVoltmeter({ rv: rm, vfs: fs, v: target });
        return [
          { label: 'Series resistance', value: sig(r.series, 5), unit: 'Ω', hint: mode === 'g2v' ? 'V ÷ Ig − G' : 'Rv·(m − 1)' },
          { label: 'Multiplying power m', value: sig(r.multiplier, 6), hint: 'new full scale ÷ old full scale' },
          { label: 'New voltmeter resistance', value: sig(r.rTotal, 5), unit: 'Ω', hint: 'meter in series with the resistor' },
          { label: 'Sensitivity', value: sig(r.sensitivity, 5), unit: 'Ω/V', hint: 'a higher figure loads the circuit less' },
          { label: 'Power in the series resistor', value: sig(r.seriesPower, 4), unit: 'W', hint: 'at full scale' },
        ];
      }
      const r = voltmeterLoading({ rv: rm, rs, vTrue: vtrue });
      return [
        { label: 'Reading error', value: sig(r.errorPct, 4), fmt: 'pct', hint: 'negative: the meter reads low' },
        { label: 'Indicated voltage', value: sig(r.indicated, 5), unit: 'V' },
        { label: 'True voltage', value: vtrue, unit: 'V' },
        { label: 'Meter loading factor', value: sig(r.fraction, 5), hint: 'Rv ÷ (Rv + Rs)' },
        { label: 'Meter resistance for 1% error', value: sig(r.rvForOnePercent, 5), unit: 'Ω', hint: '99 × the source resistance' },
      ];
    },
    formula: 'Ammeter: Rsh = Ig·G ÷ (I − Ig), m = I ÷ Ig; extending an ammeter by m = I ÷ Ifs: Rsh = Rm ÷ (m − 1)\nVoltmeter: R = V ÷ Ig − G, Rv = V ÷ Ig, sensitivity = 1 ÷ Ig; extending a voltmeter by m = V ÷ Vfs: Rs = Rv·(m − 1)\nLoading: indicated = true × Rv ÷ (Rv + Rs); error = −Rs ÷ (Rv + Rs)',
    note: 'Ideal resistors and a linear movement. Resistances are in ohms and the movement current in mA; a real shunt also needs a low temperature coefficient.',
  },

  {
    id: 'transfer-function-analyzer', name: 'Transfer function analyser (poles, Bode margins, step response)', type: 'calc', group: CONTROL,
    desc: 'Poles, zeros, stability, DC gain, step response and Bode data with gain and phase margins for any transfer function G(s).',
    keywords: ['bode plot calculator', 'transfer function calculator', 'gain margin and phase margin', 'poles and zeros', 'stability analysis', 'step response', 'frequency response', 'control systems', 'closed loop transfer function', 'corner frequency', 'nise', 'gate ee ec'],
    inputs: [
      T('num', 'Numerator coefficients', '10', { maxLength: 300, help: 'highest power first: 1 5 is s + 5; products such as 10 (1 2)(1 5) are allowed' }),
      T('den', 'Denominator coefficients', '1 7 10 0', { maxLength: 300, help: '1 7 10 0 is s³ + 7s² + 10s = s(s + 2)(s + 5); up to degree 10' }),
      N('k', 'Gain multiplier k', 1, { min: -1e9, max: 1e9, help: 'G(s) = k·N(s) ÷ D(s); not zero' }),
      S('loop', 'Analyse', LOOPS),
      T('hnum', 'Feedback H(s) numerator', '1', { maxLength: 300, required: false, help: 'used with feedback H(s)' }),
      T('hden', 'Feedback H(s) denominator', '1', { maxLength: 300, required: false }),
      N('tfinal', 'Step-response final time', null, { optional: true, gt: 0, max: 1e6, unit: 's', help: 'blank: chosen automatically' }),
      N('wmin', 'Bode start frequency', null, { optional: true, gt: 0, max: 1e9, unit: 'rad/s', help: 'blank: chosen automatically' }),
      N('wmax', 'Bode end frequency', null, { optional: true, gt: 0, max: 1e9, unit: 'rad/s' }),
      I('ppd', 'Bode points per decade', 5, { min: 1, max: 20 }),
      S('table', 'Table', [['bode', 'Bode data'], ['step', 'Step response']]),
    ],
    compute({ num, den, k, loop, hnum, hden, tfinal, wmin, wmax, ppd, table }) {
      if (k === 0) fail('The gain multiplier k cannot be zero');
      const feedback = loop === 'h';
      const a = analyze({
        num: parsePoly(num, 'Numerator'),
        den: parsePoly(den, 'Denominator'),
        k, loop, tfinal, wmin, wmax, perDecade: ppd,
        hnum: feedback ? parsePoly(hnum, 'Feedback numerator') : [1],
        hden: feedback ? parsePoly(hden, 'Feedback denominator') : [1],
      });
      return tfReport(a, { loop, table });
    },
    formula: 'G(s) = k·N(s) ÷ D(s); closed loop T = G ÷ (1 + G) or G ÷ (1 + G·H)\nPhase margin = 180° + ∠G(jωgc) where |G| = 1; gain margin = −20·log₁₀|G(jωpc)| where ∠G = −180°\nStep response from the partial-fraction expansion of T(s) ÷ s; Kp, Kv, Ka = lim sⁿ·G(s) for unity feedback',
    note: 'Educational tool. Closed-loop stability is exact (from the pole positions); the margins read the loop transfer function and suit the usual minimum-phase systems. Time delays e^(−sT) are not supported.',
  },
];
