// Microcontroller timer, PWM and UART baud-rate arithmetic for the 8051, AVR (ATmega328P) and ARM Cortex-M (STM32). Pure.

import { fail } from '../core/kit.js';

export const hex = (n, digits) => n.toString(16).toUpperCase().padStart(digits, '0');
const errorPct = (actual, target) => ((actual - target) / target) * 100;

/** Smallest overflow count n with count ≤ max, and the per-overflow count nearest to total/n. */
function plan(total, max) {
  const n = Math.max(1, Math.ceil(total / max - 1e-9));
  return { n, count: Math.max(1, Math.min(max, Math.round(total / n))) };
}

const reload16 = (count) => {
  const r = (65536 - count) % 65536;
  return { text: `${hex(r, 4)}h`, th: hex(r >> 8, 2), tl: hex(r & 255, 2) };
};

// ---------- 8051 (one machine cycle = 12 oscillator clocks) ----------

/**
 * Timer 0/1 settings for a delay, a square wave (toggled every half period) or a software PWM.
 * `error` is the error of the quantity asked for: the interval for a delay, the frequency otherwise.
 */
export function timer8051({ fosc, task, interval, freq, duty, timer }) {
  const tmc = 12 / fosc;
  const seconds = task === 'delay' ? interval : task === 'square' ? 1 / (2 * freq) : 1 / freq;
  const total = seconds / tmc;
  if (total < 0.5) fail(`That is shorter than one machine cycle (${(tmc * 1e6).toPrecision(4)} µs): lower the clock rate or lengthen the time`);
  const base = { tmc, total, maxMode1: 65536 * tmc };
  const tmod = (mode) => (timer === 'T1' ? mode << 4 : mode);
  if (task === 'pwm') {
    const period = Math.round(total);
    const high = Math.round((duty / 100) * period);
    if (period < 2 || high < 1 || high >= period) fail('A software PWM needs at least one machine cycle for both the high and the low time: lower the frequency, or use a duty strictly between 0 and 100% (for a constant level just hold the pin)');
    if (high > 65536 || period - high > 65536) fail(`One PWM phase is longer than a 16-bit overflow (${(65536 * tmc * 1000).toPrecision(4)} ms): raise the frequency`);
    const actualFreq = 1 / (period * tmc);
    return { ...base, task, mode: 1, tmod: tmod(1), high: { count: high, ...reload16(high) }, low: { count: period - high, ...reload16(period - high) }, period, actualFreq, actualDuty: (high / period) * 100, error: errorPct(actualFreq, freq) };
  }
  const { n, count } = plan(total, 65536);
  const auto = n === 1 && count <= 256;
  const th = hex((256 - count) & 255, 2);
  const reload = auto ? { text: `${th}h`, th, tl: th } : reload16(count);
  const actualSeconds = n * count * tmc;
  const actualFreq = 1 / (task === 'square' ? 2 * actualSeconds : actualSeconds);
  return { ...base, task, mode: auto ? 2 : 1, tmod: tmod(auto ? 2 : 1), n, count, reload, actualSeconds, actualFreq, error: task === 'delay' ? errorPct(actualSeconds, interval) : errorPct(actualFreq, freq) };
}

// ---------- AVR (ATmega328P) ----------

/** Prescaler divider and its CS bits for Timer0 and Timer1. */
export const AVR_PRESCALERS = [[1, '001'], [8, '010'], [64, '011'], [256, '100'], [1024, '101']];

/**
 * One row per prescaler for a delay (CTC compare-match interrupt), a toggled square wave (CTC) or fast PWM.
 * An 8-bit timer (Timer0) counts 0–255 and the 16-bit Timer1 counts 0–65535; fast PWM on Timer0 has TOP = 255, on Timer1 TOP = ICR1.
 * `top` is OCR + 1 (CTC) or TOP + 1 (PWM); `actual` is the interval for a delay and the frequency otherwise.
 */
export function avrTimer({ fclk, bits, task, interval, freq, duty }) {
  const span = 2 ** bits;
  const toggles = task === 'square' ? 2 : 1;
  const rows = AVR_PRESCALERS.map(([n, cs]) => {
    let top = Math.round(task === 'delay' ? (fclk * interval) / n : fclk / (toggles * freq * n));
    if (task === 'pwm' && bits === 8) top = 256;
    const fits = top >= (task === 'pwm' ? 2 : 1) && top <= span;
    const actual = task === 'delay' ? (n * top) / fclk : fclk / (toggles * n * top);
    const ocr = task === 'pwm' ? Math.max(0, Math.min(top, Math.round((duty / 100) * top)) - 1) : top - 1;
    return { n, cs, top, ocr, fits, actual: fits ? actual : null, error: fits ? errorPct(actual, task === 'delay' ? interval : freq) : null };
  });
  const valid = rows.filter((r) => r.fits);
  if (!valid.length) fail(`No prescaler fits ${bits === 8 ? 'an 8-bit' : 'the 16-bit'} timer at this clock: ${bits === 8 ? 'try the 16-bit timer or ' : ''}change the target`);
  const best = valid.reduce((b, r) => (Math.abs(r.error) < Math.abs(b.error) - 1e-9 ? r : b));
  return { rows, best, actualDuty: task === 'pwm' ? ((best.ocr + 1) / best.top) * 100 : null };
}

// ---------- ARM Cortex-M: f = f_clk / ((PSC + 1)·(ARR + 1)) ----------

/** PSC, ARR and CCR for a 16-bit prescaler and auto-reload: the smallest PSC that gives the least error. */
export function armTimer({ fclk, task, interval, freq, duty }) {
  const ticks = task === 'delay' ? fclk * interval : fclk / ((task === 'square' ? 2 : 1) * freq);
  if (ticks < 0.5) fail('That is faster than the timer clock can count: lower the frequency or raise the clock');
  const pMin = Math.max(1, Math.ceil(ticks / 65536 - 1e-9));
  if (pMin > 65536) fail(`Too slow for a 16-bit prescaler and auto-reload (the longest is ${((65536 * 65536) / fclk).toPrecision(4)} s at this clock): use a 32-bit timer or count overflows`);
  let best = null;
  for (let p = pMin; p <= 65536; p++) {
    const arr1 = Math.round(ticks / p);
    if (arr1 < 1 || arr1 > 65536) continue;
    const err = Math.abs(p * arr1 - ticks) / ticks;
    if (!best || err < best.err - 1e-12) best = { p, arr1, err };
    if (err < 1e-12) break;
  }
  const { p, arr1 } = best;
  const period = (p * arr1) / fclk;
  const ccr = Math.round((duty / 100) * arr1);
  const actualFreq = 1 / (task === 'square' ? 2 * period : period);
  return {
    psc: p - 1, arr: arr1 - 1, ccr, period, ticks, actualFreq,
    actualDuty: (ccr / arr1) * 100,
    error: task === 'delay' ? errorPct(period, interval) : errorPct(actualFreq, freq),
  };
}

// ---------- UART baud rate ----------

/** Bits on the wire per character: start + data + parity + stop. */
export const FRAMES = { '8N1': 10, '8E1': 11, '8N2': 11, '7E1': 10, '9N1': 11 };

const baudResult = (actual, baud, extra) => ({ ...extra, actual, error: errorPct(actual, baud) });

/** 8051 Timer 1 mode 2: baud = 2^SMOD·fosc / (384·(256 − TH1)); null when TH1 would be outside 0–255. */
export function baud8051({ fosc, baud, smod }) {
  const count = Math.round((2 ** smod * fosc) / (384 * baud));
  if (count < 1 || count > 256) return null;
  return baudResult((2 ** smod * fosc) / (384 * count), baud, { th1: 256 - count, text: `${hex(256 - count, 2)}h` });
}

/** AVR UBRR (12 bits): UBRR = fosc/(16·baud) − 1, or fosc/(8·baud) − 1 with U2X. */
export function baudAvr({ fosc, baud, u2x }) {
  const div = u2x ? 8 : 16;
  const ubrr = Math.round(fosc / (div * baud)) - 1;
  if (ubrr < 0 || ubrr > 4095) return null;
  return baudResult(fosc / (div * (ubrr + 1)), baud, { ubrr, text: `${ubrr} (0x${hex(ubrr, 4)})` });
}

/** STM32 USART BRR with 16× oversampling: mantissa and a 4-bit fraction of USARTDIV = fpclk/(16·baud). */
export function baudArm({ fosc, baud }) {
  const div = fosc / (16 * baud);
  let mantissa = Math.floor(div);
  let fraction = Math.round((div - mantissa) * 16);
  if (fraction === 16) { mantissa++; fraction = 0; }
  if (mantissa < 1 || mantissa > 4095) return null;
  const brr = (mantissa << 4) | fraction;
  return baudResult(fosc / brr, baud, { brr, mantissa, fraction, usartdiv: brr / 16, text: `0x${hex(brr, 4)}` });
}

export const BAUD_FUNCTIONS = { '8051': baud8051, avr: baudAvr, arm: baudArm };

/** Time to send `bytes` characters at the real baud rate. */
export const frameTime = (frame, bytes, actual) => (FRAMES[frame] * bytes) / actual;
