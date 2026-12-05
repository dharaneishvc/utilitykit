// Present and future value of level, growing, increasing and deferred annuities. Pure: no DOM access.

import { fail, sum } from '../core/kit.js';

const MAX_ROWS = 200;
export const LIMIT = 1e15;

/** The k-th payment (k = 1 … n) of each annuity kind; `g` is the growth per period as a fraction. */
export const PAYMENT = {
  level: ({ pmt }) => () => pmt,
  growing: ({ pmt, g }) => (k) => pmt * (1 + g) ** (k - 1),
  increasing: ({ pmt, step }) => (k) => pmt + (k - 1) * step,
};

/** Value at time 0 of pay(1) … pay(n) paid at the end of periods 1 … n, discounted at `r` per period (a fraction). Summed backwards, so a rate of 0 or almost 0 loses no accuracy. */
export function presentValue(pay, r, n) {
  let pv = 0;
  for (let k = n; k >= 1; k--) pv = (pv + pay(k)) / (1 + r);
  return pv;
}

/** Value at time n of the same payments, compounded at `r` per period. */
export function futureValue(pay, r, n) {
  let fv = 0;
  for (let k = 1; k <= n; k++) fv = fv * (1 + r) + pay(k);
  return fv;
}

export const growingPv = (c, r, g, n) => presentValue(PAYMENT.growing({ pmt: c, g }), r, n);

/**
 * An annuity of `n` payments that fall at the end of each period, or at the start of each when `due`, after `defer` empty periods.
 * `pv` is the value at time 0, `fv` the value at the end of the last payment period, `atStart` the value at time `defer`.
 * `rows` are [time of payment, payment, discount factor, present value]; a schedule longer than MAX_ROWS shows its first and last MAX_ROWS ÷ 2 payments with a "…" row between.
 */
export function annuity({ kind, pmt, rate, g, step, n, defer, due }) {
  const r = rate / 100;
  const pay = PAYMENT[kind]({ pmt, g: g / 100, step });
  const last = pay(n);
  if (last < 0) fail('The payments turn negative before the last period: lower the decrease or the number of payments');
  const shift = due ? 1 + r : 1;
  const pv = (presentValue(pay, r, n) * shift) / (1 + r) ** defer;
  const fv = futureValue(pay, r, n) * shift;
  const ks = Array.from({ length: n }, (_, i) => i + 1);
  const total = sum(ks.map(pay));
  if (![pv, fv, total, last].every((x) => Math.abs(x) < LIMIT)) fail('These figures are too large to show: lower the rate, the growth, the increase or the number of payments');

  const shown = n > MAX_ROWS ? [...ks.slice(0, MAX_ROWS / 2), 0, ...ks.slice(-MAX_ROWS / 2)] : ks;
  const rows = shown.map((k) => {
    if (!k) return ['…', '…', '…', '…'];
    const time = defer + k - (due ? 1 : 0);
    const [p, df] = [pay(k), (1 + r) ** -time];
    return [time, p, df, p * df];
  });
  return { pv, fv, atStart: pv * (1 + r) ** defer, total, last, rows };
}
