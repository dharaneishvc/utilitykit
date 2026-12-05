import { N, I, T, TA, S } from '../lib/inputs.js';
import { TOPOLOGIES, designConverter } from '../lib/electrical-design-b-converter.js';
import { SCHEMES, SCHEME_BY_ID, berAt, ebn0For, bandwidths, berTable } from '../lib/electrical-design-b-modulation.js';
import { SIGNALS, signalAt, scaleSignal, namurStatus, adcCount } from '../lib/electrical-design-b-signal.js';
import { FLIPFLOP_HEAD, FLIPFLOP_ROWS } from '../lib/electrical-design-b-flipflop.js';
import { parseNetlist, parsePort, analyse } from '../lib/electrical-design-b-netlist.js';
import { eng } from '../lib/electrical-si.js';

const sg = (x, digits = 6) => Number(x.toPrecision(digits));
const show = (x, unit) => eng(x, unit).replace('-', '−');
const NETLIST = 'V1 1 0 12\nR1 1 2 1k\nR2 2 0 2k\nR3 2 3 1k\nR4 3 0 1k\nI1 0 3 1m';
const UNIT = { R: 'Ω', V: 'V', I: 'A' };

export default [
  // ---------- Power electronics ----------
  {
    id: 'dc-dc-converter-calculator', name: 'Buck, boost and buck–boost converter calculator', type: 'calc', group: 'Power electronics',
    desc: 'Duty cycle, inductor, output capacitor and ripple for buck, boost and buck–boost DC–DC converters in continuous conduction.',
    keywords: ['buck converter calculator', 'boost converter calculator', 'buck boost converter', 'smps design', 'dc dc converter', 'inductor selection', 'duty cycle', 'output ripple', 'switching regulator', 'ccm', 'power electronics', 'eee'],
    inputs: [
      S('topology', 'Topology', TOPOLOGIES),
      N('vin', 'Input voltage Vin', 12, { unit: 'V', gt: 0, max: 1e5 }),
      N('vout', 'Output voltage |Vout|', 5, { unit: 'V', gt: 0, max: 1e5, help: 'Magnitude; the buck–boost output is inverted' }),
      N('iout', 'Load current Iout', 1, { unit: 'A', gt: 0, max: 1e5 }),
      N('fsw', 'Switching frequency', 100, { unit: 'kHz', gt: 0, max: 1e6 }),
      N('ripple', 'Inductor ripple ΔIL', 30, { unit: '% of IL', min: 5, max: 100, help: 'Peak-to-peak ripple as a percentage of the average inductor current; 20–40 % is typical' }),
      N('dv', 'Output ripple ΔVout', 50, { unit: 'mV', gt: 0, max: 1e6, help: 'Peak to peak' }),
      N('eff', 'Efficiency', 90, { unit: '%', min: 50, max: 100, help: 'Only scales the input current' }),
    ],
    compute({ topology, vin, vout, iout, fsw, ripple, dv, eff }) {
      const r = designConverter({ topology, vin, vout, iout, fsw: fsw * 1e3, ripple: ripple / 100, dv: dv / 1e3, eff: eff / 100 });
      return [
        { label: 'Duty cycle D', value: sg(r.d), hint: `${sg(r.d * 100, 4)} %` },
        { label: 'Inductance L', value: sg(r.l * 1e6), unit: 'µH' },
        { label: 'Output capacitor (minimum)', value: sg(r.c * 1e6), unit: 'µF', hint: 'ideal capacitor: add margin for ESR' },
        topology === 'buckboost' ? { label: 'Output voltage', value: -vout, unit: 'V', hint: 'inverted with respect to the input' } : null,
        { label: 'Average inductor current IL', value: sg(r.il), unit: 'A' },
        { label: 'Inductor ripple current ΔIL', value: sg(r.dil), unit: 'A' },
        { label: 'Peak inductor and switch current', value: sg(r.ilPeak), unit: 'A', hint: 'choose an inductor with a higher saturation current' },
        { label: 'Inductor valley current', value: sg(r.ilValley), unit: 'A' },
        { label: 'Input current', value: sg(r.iin), unit: 'A', hint: `average, at ${eff} % efficiency` },
        { label: 'Power loss', value: sg(r.pin - vout * iout), unit: 'W' },
        { label: 'Switch and diode voltage stress', value: sg(r.stress), unit: 'V', hint: 'off-state voltage, before ringing' },
        { label: 'Critical inductance (CCM boundary)', value: sg(r.lCrit * 1e6), unit: 'µH' },
        { label: 'Conduction mode', value: r.ccm ? 'Continuous (CCM)' : 'Discontinuous (DCM)', hint: `stays continuous down to ${sg(r.minLoad)} A of load current` },
      ];
    },
    formula: 'Buck: D = Vout/Vin;  L = Vout(1 − D)/(fsw·ΔIL);  C = ΔIL/(8·fsw·ΔVout);  IL = Iout\nBoost: D = 1 − Vin/Vout;  IL = Iout/(1 − D);  L = Vin·D/(fsw·ΔIL);  C = Iout·D/(fsw·ΔVout)\nBuck–boost: D = |Vout|/(Vin + |Vout|);  IL = Iout/(1 − D);  L and C as for the boost\nΔIL = ripple × IL;  Lcrit = L × ripple/2;  Iin = Vout·Iout/(η·Vin)',
    note: 'Ideal first-pass design in continuous conduction. Real converters also need ESR, switch and diode drops, inductor saturation and layout checks. Educational estimate, not a certified design.',
  },

  // ---------- Communication systems ----------
  {
    id: 'digital-modulation-ber', name: 'Digital modulation: bandwidth, bit rate and BER', type: 'calc', group: 'Communication systems',
    desc: 'Symbol rate, bandwidth, spectral efficiency and theoretical BER of ASK, FSK, PSK and QAM from Eb/N0, with a BER table.',
    keywords: ['ber calculator', 'bit error rate bpsk', 'qpsk ber', 'qam ber', 'eb/n0 to ber', 'q function', 'baud rate vs bit rate', 'spectral efficiency', 'digital modulation bandwidth', 'symbol rate', 'ask fsk psk', 'gate ec'],
    inputs: [
      S('scheme', 'Modulation', SCHEMES.map((s) => [s.id, s.name]), 'bpsk'),
      N('rb', 'Bit rate Rb', 1, { unit: 'Mbit/s', gt: 0, max: 1e6 }),
      N('ebn0', 'Eb/N0', 10, { unit: 'dB', min: -10, max: 40, help: 'Energy per bit over noise power density' }),
      N('alpha', 'Roll-off factor α', 0.35, { min: 0, max: 1, help: 'Raised-cosine pulse shaping; 0 is the ideal Nyquist filter' }),
      N('target', 'Target BER', 1e-6, { min: 1e-12, max: 0.4 }),
    ],
    compute({ scheme, rb, ebn0, alpha, target }) {
      const s = SCHEME_BY_ID[scheme];
      const ber = berAt(s, ebn0);
      const need = ebn0For(s, target);
      const bw = bandwidths(s, rb, alpha);
      const berLabel = `BER at Eb/N0 = ${ebn0} dB`;
      return {
        rows: [
          ber > 0 ? { label: berLabel, value: ber, fmt: 'sci', hint: s.approx ? 'high-SNR approximation' : undefined } : { label: berLabel, value: 'Below 1e-300 (practically zero)' },
          need == null
            ? { label: 'Eb/N0 needed for the target BER', value: 'Not reachable: this approximation never gets as high as the target' }
            : { label: 'Eb/N0 needed for the target BER', value: sg(need), unit: 'dB', hint: ebn0 >= need ? `met, with ${sg(ebn0 - need, 4)} dB to spare` : `not met: ${sg(need - ebn0, 4)} dB short at the given Eb/N0` },
          { label: 'Es/N0', value: sg(ebn0 + 10 * Math.log10(s.k)), unit: 'dB', hint: 'Eb/N0 + 10·log₁₀k' },
          { label: 'Constellation size M', value: 2 ** s.k, fmt: 'int' },
          { label: 'Bits per symbol k = log₂M', value: s.k, fmt: 'int' },
          { label: 'Symbol rate Rs = Rb/k', value: sg(bw.rs), unit: 'Mbaud' },
          { label: 'Null-to-null bandwidth', value: sg(bw.nullToNull), unit: 'MHz', hint: s.fsk ? '3·Rb for tone spacing Rb' : '2·Rs' },
          bw.raisedCosine == null
            ? { label: 'Raised-cosine bandwidth', value: 'Not used for FSK' }
            : { label: 'Raised-cosine bandwidth Rs(1 + α)', value: sg(bw.raisedCosine), unit: 'MHz' },
          { label: 'Spectral efficiency (null-to-null)', value: sg(rb / bw.nullToNull), unit: 'bit/s/Hz' },
          bw.raisedCosine == null ? null : { label: 'Spectral efficiency (raised cosine)', value: sg(rb / bw.raisedCosine), unit: 'bit/s/Hz' },
        ],
        table: { ...berTable(), caption: 'Theoretical BER at Eb/N0 = 0 to 14 dB' },
        note: `${s.approx ? 'The M-PSK and M-QAM results are high-SNR approximations: accurate for a BER below about 10⁻², rough above it. ' : ''}AWGN channel, coherent detection and Gray mapping. Real links lose a few dB to filtering, synchronisation and fading.`,
      };
    },
    formula: 'Q(x) = ½·erfc(x/√2)\nBASK, BFSK (coherent): Pb = Q(√(Eb/N0));  BPSK, QPSK: Pb = Q(√(2Eb/N0))\nM-PSK: Pb ≈ (2/k)·Q(√(2k·Eb/N0)·sin(π/M));  square M-QAM: Pb ≈ (4/k)(1 − 1/√M)·Q(√(3k·Eb/N0/(M − 1)))\nk = log₂M;  Rs = Rb/k;  Es/N0 = k·Eb/N0;  null-to-null B = 2Rs (3Rb for BFSK with tone spacing Rb);  raised cosine B = Rs(1 + α)',
  },

  // ---------- Instrumentation ----------
  {
    id: 'signal-scaling-4-20ma', name: '4–20 mA and voltage signal scaling', type: 'calc', group: 'Instrumentation',
    desc: 'Convert between process values and 4–20 mA, 1–5 V or 0–10 V signals, with loop voltage, ADC counts and square-root flow scaling.',
    keywords: ['4-20 ma calculator', '4 20 ma scaling', 'current loop', 'transmitter scaling', '1-5 v signal', '0-10 v', 'process variable to ma', 'square root extraction', 'adc counts', 'plc analog input', 'instrumentation'],
    inputs: [
      S('mode', 'Convert', [['toSignal', 'Process value → signal'], ['toValue', 'Signal → process value']]),
      N('lrv', 'Lower range value (LRV, 0 %)', 0, { min: -1e9, max: 1e9 }),
      N('urv', 'Upper range value (URV, 100 %)', 100, { min: -1e9, max: 1e9 }),
      T('unit', 'Process unit (label only)', 'bar', { required: false, maxLength: 10 }),
      N('pv', 'Process value', 60, { min: -1e9, max: 1e9, help: 'Used for process value → signal; for the square-root law this is the flow' }),
      N('signal', 'Signal', 13.6, { min: -1e9, max: 1e9, help: 'Used for signal → process value, in mA, V or psi of the chosen type' }),
      S('sigType', 'Signal type', Object.entries(SIGNALS).map(([id, s]) => [id, s.label])),
      S('law', 'Law', [['linear', 'Linear'], ['root', 'Square root (differential-pressure flow)']]),
      N('rLoop', 'Loop resistor', 250, { unit: 'Ω', gt: 0, max: 1e6, help: 'Turns a current loop into a voltage for the ADC' }),
      I('adcBits', 'ADC resolution', 12, { unit: 'bits', min: 8, max: 24 }),
      N('adcRef', 'ADC reference voltage', 5, { unit: 'V', gt: 0, max: 1000 }),
    ],
    compute({ mode, lrv, urv, unit, pv, signal, sigType, law, rLoop, adcBits, adcRef }) {
      const s = SIGNALS[sigType];
      const root = law === 'root';
      const u = unit.trim();
      const r = scaleSignal({ toSignal: mode === 'toSignal', lrv, urv, pv, signal, type: sigType, root });
      const current = s.unit === 'mA';
      const volts = (value) => (current ? (value / 1000) * rLoop : value);
      const adcPossible = current || s.unit === 'V';
      const adc = adcPossible ? adcCount(volts(r.signal), adcBits, adcRef) : null;
      const [zero, full] = adcPossible ? [s.lo, s.hi].map((v) => adcCount(volts(v), adcBits, adcRef)) : [];
      return {
        rows: [
          mode === 'toSignal'
            ? { label: `${s.label} signal`, value: sg(r.signal), unit: s.unit }
            : { label: 'Process value', value: sg(r.pv), unit: u },
          { label: root ? 'Flow, % of span' : 'Percent of span', value: sg(r.flowPct), fmt: 'pct' },
          root ? { label: 'Differential pressure, % of span', value: sg(r.dpPct), fmt: 'pct' } : null,
          current ? { label: 'Voltage across the loop resistor', value: sg(volts(r.signal)), unit: 'V', hint: `${rLoop} Ω × ${sg(r.signal)} mA` } : null,
          adc && { label: `ADC count (${adcBits}-bit, ${adcRef} V reference)`, value: adc.count, fmt: 'int', hint: adc.clipped ? 'clipped: the voltage is outside the ADC range' : undefined },
          adc && { label: 'ADC counts at 0 % and 100 %', value: `${zero.count} to ${full.count}`, hint: `${sg(Math.abs(urv - lrv) / (full.raw - zero.raw), 4)} ${u} per count`.trim() },
          sigType === '4-20mA' ? { label: 'NAMUR NE43 status', value: namurStatus(r.signal) } : null,
        ],
        table: {
          head: ['Signal standard', 'Value at this point', 'Unit'],
          caption: 'The same point of the span in every standard signal',
          rows: Object.entries(SIGNALS).map(([id, t]) => [t.label, sg(signalAt(id, r.dpPct / 100)), t.unit]),
        },
      };
    },
    formula: 'Signal = lo + (PV − LRV)/(URV − LRV) × (hi − lo), with lo–hi = 4–20 mA, 0–20 mA, 1–5 V, 0–10 V or 3–15 psi; the inverse reverses it\nSquare-root law: DP % = signal % of span, flow % = 10·√(DP %)  (50 % flow = 25 % DP = 8 mA)\nLoop voltage = I × R (4–20 mA across 250 Ω = 1–5 V);  ADC count = round(V/Vref × (2ⁿ − 1))\nNAMUR NE43: 3.8–20.5 mA is the measuring range; 3.6 mA or below and 21 mA or above signal a failure',
    note: 'Check the transmitter documentation: some devices use other alarm levels, and the square-root law applies only to differential-pressure flow transmitters. Educational estimate.',
  },

  // ---------- Digital logic ----------
  {
    id: 'flip-flop-tables', name: 'Flip-flop truth, characteristic and excitation tables', type: 'table', group: 'Digital logic',
    desc: 'Truth, characteristic and excitation tables, characteristic equations and conversion formulas for SR, JK, D and T flip-flops.',
    keywords: ['flip flop excitation table', 'sr jk d t flip flop', 'characteristic table', 'characteristic equation', 'flip flop conversion', 'jk flip flop truth table', 't flip flop', 'd flip flop', 'race around condition', 'digital electronics', 'gate ec'],
    head: FLIPFLOP_HEAD,
    rows: FLIPFLOP_ROWS,
    note: 'Q(t) is the present state and Q(t+1) the state after the active clock edge; X is a don’t care, or an invalid input for the SR flip-flop. Q′ is the complement and ⊕ is exclusive OR. Educational reference: check the data sheet of a real device for its triggering edge and timing.',
  },

  // ---------- DC circuit analysis ----------
  {
    id: 'dc-netlist-solver', name: 'DC circuit solver (netlist and nodal analysis)', type: 'calc', group: 'DC circuit analysis',
    desc: 'Node voltages, branch currents and power for resistor networks with voltage and current sources typed as a simple netlist.',
    keywords: ['circuit solver', 'nodal analysis calculator', 'mesh analysis', 'node voltage calculator', 'dc circuit analysis', 'kirchhoff calculator', 'netlist', 'spice style', 'resistor network', 'thevenin equivalent', 'superposition', 'circuit theory'],
    inputs: [
      TA('netlist', 'Netlist', NETLIST, { maxLength: 4000, help: 'One element per line: name, first node, second node, value. Names start with R (resistor), V (voltage source, first node is +) or I (current source, flows from the first node through the source to the second). Node 0 is ground. Values: 1k, 4k7, 2m (milli), 1M or 1meg (mega), 10u. Up to 40 elements and 20 nodes; * starts a comment.' }),
      T('port', 'Thevenin port (optional)', '2 0', { required: false, maxLength: 40, help: 'Two node names, such as 2 0, for the Thevenin and Norton equivalent seen between them. Leave the load out of the netlist.' }),
    ],
    compute({ netlist, port }) {
      const circuit = parseNetlist(netlist);
      const r = analyse(circuit, parsePort(port, circuit.nodes));
      const t = r.thevenin;
      return {
        rows: [
          ...r.nodes.map((n) => ({ label: `V(${n.name})`, value: sg(n.volt, 10), unit: 'V' })),
          { label: 'Power supplied by the sources', value: show(r.supplied, 'W') },
          { label: 'Power absorbed', value: show(r.absorbed, 'W') },
          { label: 'Power balance', value: r.balanced ? 'Balanced: supplied = absorbed' : 'Not balanced: check the netlist' },
          t && { label: 'Thevenin voltage Vth', value: show(t.vth, 'V'), hint: `V(${t.from}) − V(${t.to}) with the port open` },
          t && { label: 'Thevenin resistance Rth', value: show(t.rth, 'Ω'), hint: 'seen from the port with all sources set to zero' },
          t && { label: 'Norton current IN', value: t.norton === null ? 'Not defined: Rth is 0 Ω' : show(t.norton, 'A'), hint: `Vth ÷ Rth: the short-circuit current from node ${t.from} to node ${t.to}` },
        ],
        table: {
          head: ['Element', 'From → to', 'Value', 'Voltage', 'Current', 'Power'],
          caption: 'Voltage is first node minus second node; current is positive from the first node to the second',
          rows: r.elements.map((e) => [e.name, `${e.from} → ${e.to}`, show(e.value, UNIT[e.kind]), show(e.volt, 'V'), show(e.current, 'A'), e.power === 0 ? '0 W' : `${show(Math.abs(e.power), 'W')} ${e.power < 0 ? 'delivered' : 'absorbed'}`]),
        },
      };
    },
    formula: 'Nodal analysis: at every node, Σ G·(V − V′) = current injected by sources, with G = 1/R\nEach voltage source adds the equation V(+) − V(−) = E and one unknown current (modified nodal analysis)\nCurrent source I n+ n−: the current flows from n+ through the source to n− (SPICE convention)\nVoltage = V(first node) − V(second node); power = voltage × current: positive is absorbed, negative is delivered\nThevenin: Vth is the open-circuit voltage between the port nodes; Rth = V ÷ 1 A with a 1 A test source and all sources set to zero; IN = Vth ÷ Rth',
    note: 'DC steady state of resistors and ideal sources only. A node with no path to ground, or a loop of ideal voltage sources, has no unique solution and is reported as an error. Educational tool.',
  },
];
