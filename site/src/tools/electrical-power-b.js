import { N, I, TA, S } from '../lib/inputs.js';
import { cabs } from '../lib/math-num.js';
import { lineConstants, lineOperation, lineProfile, polar, rect } from '../lib/electrical-power-b-line.js';
import { parseCables, parseConduits, conduitFill, RESOLUTIONS, H265_FACTOR, streamBitrate, cctvStorage } from '../lib/electrical-power-b-wiring.js';
import { COLOUR_HEAD, COLOUR_ROWS } from '../lib/electrical-power-b-colours.js';

const sg = (x, digits = 5) => Number(x.toPrecision(digits));
const MODELS = [['short', 'Short line'], ['pi', 'Nominal π (medium line)'], ['t', 'Nominal T (medium line)'], ['long', 'Long line (distributed)']];
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export default [
  // ---------- Power systems ----------
  {
    id: 'transmission-line-abcd-performance', name: 'Transmission line ABCD constants and performance', type: 'calc', group: 'Power systems',
    desc: 'ABCD constants, sending-end voltage, regulation and efficiency of a short, medium (π or T) or long transmission line.',
    keywords: ['transmission line abcd parameters', 'nominal pi model', 'nominal t model', 'long transmission line', 'voltage regulation of transmission line', 'ferranti effect', 'surge impedance loading', 'efficiency of transmission line', 'power systems', 'gate ee'],
    inputs: [
      S('model', 'Line model', MODELS, 'pi'),
      N('len', 'Line length', 200, { unit: 'km', gt: 0, max: 3000 }),
      N('f', 'Frequency', 50, { unit: 'Hz', gt: 0, max: 1000, help: 'Only used for the wavelength and phase velocity' }),
      N('r', 'Series resistance r', 0.1, { unit: 'Ω/km', min: 0, max: 100, help: 'Per phase' }),
      N('x', 'Series reactance x', 0.4, { unit: 'Ω/km', gt: 0, max: 100, help: 'Per phase, at the system frequency' }),
      N('b', 'Shunt susceptance b', 2.8, { unit: 'µS/km', min: 0, max: 1000, help: 'Line to neutral, per phase' }),
      N('g', 'Shunt conductance g', 0, { unit: 'µS/km', min: 0, max: 1000, help: 'Leakage, usually 0' }),
      N('vr', 'Receiving-end voltage', 220, { unit: 'kV', gt: 0, max: 2000, help: 'Line to line' }),
      N('pr', 'Receiving-end load', 100, { unit: 'MW', gt: 0, max: 1e5, help: 'Three-phase' }),
      N('pf', 'Load power factor', 0.9, { min: 0.1, max: 1 }),
      S('pfType', 'Power factor type', [['lagging', 'Lagging'], ['leading', 'Leading']]),
    ],
    compute({ model, len, f, r, x, b, g, vr, pr, pf, pfType }) {
      const line = { r, x, g: g * 1e-6, b: b * 1e-6 };
      const k = lineConstants(model, line, len);
      const op = lineOperation(k, { vr, pr, pf, leading: pfType === 'leading' });
      const prof = lineProfile(line, { vr, freq: f });
      const angle = (z) => `∠ ${sg(polar(z)[1], 4)}°`.replace('-', '−');
      const toConstant = ([name, z]) => [name, sg(cabs(z)), sg(polar(z)[1]), rect(z)];
      return {
        rows: [
          { label: 'Sending-end line voltage', value: sg(op.vsKv), unit: 'kV', hint: `${angle(op.vs)} (load angle δ)` },
          { label: 'Voltage regulation', value: sg(op.regulation * 100), fmt: 'pct', hint: op.regulation < 0 ? 'negative: the voltage rises at the load' : '(|VS|/|A| − |VR|) ÷ |VR|' },
          { label: 'Efficiency', value: sg(op.efficiency * 100), fmt: 'pct' },
          { label: 'Line loss', value: sg(op.lossMw), unit: 'MW', hint: `sending-end power ${sg(op.psMw)} MW` },
          { label: 'Sending-end current', value: sg(cabs(op.is)), unit: 'A', hint: angle(op.is) },
          { label: 'Sending-end power factor', value: sg(op.pf), hint: op.lagging ? 'lagging' : 'leading' },
          { label: 'Receiving-end current', value: sg(cabs(op.ir)), unit: 'A', hint: angle(op.ir) },
          { label: 'No-load receiving-end voltage', value: sg(op.noLoadKv), unit: 'kV', hint: `${sg(Math.abs(op.ferranti) * 100, 3)}% ${op.ferranti < 0 ? 'below' : 'above'} the sending-end voltage (Ferranti effect)` },
          { label: 'Line charging current', value: sg(op.charging), unit: 'A', hint: `${sg(op.chargingMvar)} MVAr at the receiving-end voltage` },
          prof
            ? { label: 'Characteristic impedance Zc', value: sg(cabs(prof.zc)), unit: 'Ω', hint: `${rect(prof.zc, 4)} Ω` }
            : { label: 'Characteristic impedance Zc', value: 'Not defined: the line needs a shunt susceptance or conductance above 0' },
          prof && { label: 'Propagation constant γ', value: `${rect(prof.gamma, 4)} per km`, hint: 'attenuation α (Np/km) + j phase constant β (rad/km)' },
          prof && { label: 'Surge impedance loading', value: sg(prof.silMw), unit: 'MW', hint: `the load is ${sg((pr / prof.silMw) * 100, 3)}% of the SIL` },
          prof && { label: 'Wavelength', value: sg(prof.wavelength), unit: 'km', hint: `phase velocity ${sg(prof.velocity)} km/s at ${f} Hz` },
        ],
        table: {
          head: ['Quantity', 'Magnitude', 'Angle (°)', 'Rectangular form'],
          caption: 'Total line impedance and admittance and the ABCD constants',
          rows: [['Z (Ω)', k.zt], ['Y (S)', k.yt], ['A', k.a], ['B (Ω)', k.b], ['C (S)', k.c], ['D', k.d]].map(toConstant),
        },
      };
    },
    formula: 'Per phase: VR = V/√3 and IR = P/(3·VR·pf) at −arccos pf (lagging) or +arccos pf (leading), with VR as the 0° reference\nZ = (r + jx)·l, Y = (g + jb)·l\nShort: A = D = 1, B = Z, C = 0\nNominal π: A = D = 1 + YZ/2, B = Z, C = Y(1 + YZ/4)\nNominal T: A = D = 1 + YZ/2, B = Z(1 + YZ/4), C = Y\nLong: γ = √(zy), Zc = √(z/y), A = D = cosh γl, B = Zc·sinh γl, C = sinh(γl)/Zc\nVS = A·VR + B·IR, IS = C·VR + D·IR (AD − BC = 1)\nRegulation = (|VS|/|A| − |VR|)/|VR|, efficiency = PR/PS with PS = 3·Re(VS·IS*)\nFerranti: no-load VR = VS/A; SIL = V²/|Zc|',
    note: 'Educational estimate for a balanced three-phase line modelled per phase; use the utility or manufacturer data for real design. By the usual rule of thumb the short model suits lines below about 80 km, the π or T model 80–250 km at 50 Hz, and the long model anything longer.',
  },

  // ---------- Wiring and installation ----------
  {
    id: 'conduit-fill-calculator', name: 'Conduit fill and size calculator', type: 'calc', group: 'Wiring and installation',
    desc: 'Smallest conduit size for a set of cables from their outer diameters, with the fill percentage and the standard 53%, 31% or 40% limit.',
    keywords: ['conduit fill calculator', 'conduit size calculator', 'how many wires in a conduit', 'pvc conduit size for wires', '40 percent fill', '20mm 25mm conduit wires', 'wire count in pipe', 'cable fill ratio', 'electrical conduit sizing', 'conduit pipe mein kitne wire', 'wiring pipe size', 'space factor'],
    inputs: [
      TA('cables', 'Cables', '3.6, 6\n4.3, 2', { maxLength: 1000, help: 'One line per cable type: overall diameter in mm, number of cables (up to 20 lines). Typical single-core PVC wire: 1.5 mm² ≈ 3.0 mm, 2.5 ≈ 3.6, 4 ≈ 4.3, 6 ≈ 5.0, 10 ≈ 6.3, 16 ≈ 7.5 mm' }),
      S('rule', 'Fill limit', [['auto', 'By cable count (1: 53%, 2: 31%, 3 or more: 40%)'], ['custom', 'Custom']]),
      N('lim', 'Custom fill limit', 40, { unit: '%', min: 10, max: 80, help: 'Used only when the fill limit is set to custom' }),
      TA('sizes', 'Conduit sizes', '20, 17\n25, 22\n32, 28.5\n40, 36\n50, 46\n63, 58', { maxLength: 1000, help: 'One line per size: nominal size in mm, inner diameter in mm. Typical medium-duty PVC values: replace them with the maker’s printed figures' }),
    ],
    compute({ cables, rule, lim, sizes }) {
      const c = conduitFill({ cables: parseCables(cables), conduits: parseConduits(sizes), limit: rule === 'custom' ? lim : null });
      const { pick } = c;
      return {
        rows: [
          pick
            ? { label: 'Smallest conduit that fits', value: `${sg(pick.size)} mm`, hint: `inner diameter ${sg(pick.id)} mm, ${sg(pick.fill, 3)}% full` }
            : { label: 'Smallest conduit that fits', value: 'None of the listed sizes is large enough', hint: 'add a larger size or split the cables between two conduits' },
          pick && { label: 'Fill at this size', value: sg(pick.fill, 4), fmt: 'pct' },
          { label: 'Permitted fill', value: c.limit, fmt: 'pct', hint: rule === 'custom' ? 'your limit' : `limit for ${plural(c.count, 'cable')}` },
          { label: 'Total cable area', value: sg(c.area, 5), unit: 'mm²', hint: plural(c.count, 'cable') },
          pick && { label: 'More cables that would still fit', value: c.more, fmt: 'int', hint: `of the largest diameter (${sg(c.biggest)} mm)` },
        ],
        table: {
          head: ['Conduit (mm)', 'Inner diameter (mm)', 'Bore area (mm²)', 'Fill (%)', 'Result'],
          caption: `Fill of every conduit size against the ${c.limit}% limit`,
          rows: c.rows.map((row) => [sg(row.size), sg(row.id), sg(row.bore, 5), sg(row.fill, 4), row.ok ? 'OK' : 'Too full']),
        },
      };
    },
    formula: 'Cable area = Σ n·π·d²/4;  conduit bore = π·D²/4;  fill = cable area ÷ bore\nThe smallest conduit whose fill is within the limit is chosen\nAuto limits (NEC Chapter 9, Table 1): 53% for 1 cable, 31% for 2 cables, 40% for 3 or more',
    note: 'Check your local code and the conduit maker’s printed inner diameter. Long runs and many bends need a larger conduit than the fill rule alone gives. Educational estimate.',
  },
  {
    id: 'wiring-colour-codes-table', name: 'Electrical wire colour codes', type: 'table', group: 'Wiring and installation',
    desc: 'Phase, neutral and earth wire colours for India, IEC and EU, UK, US and DC systems side by side, with old and new colour codes.',
    keywords: ['wire colour code', 'electrical wire colours india', 'phase neutral earth colours', 'red yellow blue black wire', 'live neutral earth wire colour', 'brown blue wire meaning', '3 phase wire colour code', 'us wire colours', 'iec 60446', 'wiring colour chart', 'bijli ke taar ka rang', 'earth wire colour'],
    head: COLOUR_HEAD,
    rows: COLOUR_ROWS,
    note: 'Old and new colours often coexist in one building, and codes differ by country and by the age of the installation. Check the local code, test with a tester and switch off before touching any wire. Educational reference, not an installation instruction.',
  },
  {
    id: 'cctv-storage-calculator', name: 'CCTV storage and bandwidth calculator', type: 'calc', group: 'Wiring and installation',
    desc: 'Hard disk size and network bandwidth for a CCTV system from camera count, bitrate, recording hours and days of retention.',
    keywords: ['cctv storage calculator', 'dvr hard disk size calculator', 'nvr storage calculation', 'how many days will 4tb record', 'cctv bitrate calculator', 'ip camera bandwidth calculator', 'cctv hdd kitna chahiye', '8 camera cctv storage', 'h265 storage saving', '1tb recording days', 'cctv recording hours', 'camera storage per day'],
    inputs: [
      I('cams', 'Number of cameras', 8, { min: 1, max: 256 }),
      S('res', 'Camera resolution', RESOLUTIONS.map(([value, label, mbps]) => [value, `${label}: ${mbps} Mbps`]), '2'),
      N('br', 'Bitrate per camera (optional)', null, { optional: true, unit: 'Mbps', min: 0.1, max: 50, help: 'Your camera’s own setting: replaces the preset and the codec saving. The presets are H.264 values at 15–25 frames per second' }),
      S('codec', 'Video codec', [['h264', 'H.264'], ['h265', 'H.265 (about 40% less than H.264)']], 'h265'),
      S('mode', 'Recording mode', [['continuous', 'Continuous'], ['motion', 'Motion-triggered']]),
      N('hrs', 'Recording hours per day', 24, { unit: 'h', min: 1, max: 24 }),
      N('motion', 'Time with motion', 30, { unit: '%', min: 1, max: 100, help: 'Used only for motion-triggered recording' }),
      I('days', 'Days of retention', 30, { min: 1, max: 365 }),
      N('spare', 'Spare space', 10, { unit: '%', min: 0, max: 50 }),
      S('hdd', 'Hard disk size', [1, 2, 4, 6, 8, 10, 12, 16, 18, 20].map((tb) => [String(tb), `${tb} TB`]), '8'),
    ],
    compute({ cams, res, br, codec, mode, hrs, motion, days, spare, hdd }) {
      const mbps = streamBitrate({ res, own: br, codec });
      const s = cctvStorage({ cams, mbps, hours: hrs, share: mode === 'motion' ? motion / 100 : 1, days, spare, diskTb: Number(hdd) });
      const source = br != null ? 'your figure' : codec === 'h265' ? `H.264 preset × ${H265_FACTOR} for H.265` : 'H.264 preset';
      return [
        { label: 'Storage needed', value: sg(s.totalTb, 4), unit: 'TB', hint: `${plural(cams, 'camera')} for ${plural(days, 'day')}, including ${spare}% spare` },
        { label: 'Hard disks needed', value: s.disks, fmt: 'int', hint: `${hdd} TB each: they hold ${sg(s.disks * s.daysPerDisk, 4)} days` },
        { label: 'Storage per camera per day', value: sg(s.gbPerDay, 4), unit: 'GB' },
        { label: 'Bitrate per camera', value: sg(mbps, 4), unit: 'Mbps', hint: source },
        { label: 'Bandwidth into the recorder', value: sg(s.bandwidth, 4), unit: 'Mbps', hint: `${sg(s.bandwidth, 3)}% of a 100 Mbps link` },
        { label: 'Retention from one disk', value: sg(s.daysPerDisk, 4), unit: 'days', hint: `${hdd} TB disk, spare space kept free` },
        s.bandwidth > 80 && { label: 'Network warning', value: 'The recorder input is above 80% of a 100 Mbps link: use gigabit switches and a gigabit recorder port' },
      ];
    },
    formula: 'GB per camera per day = Mbps × 3600 × hours ÷ 8 ÷ 1000 (× share of time recorded in motion mode)\nH.265 preset = 0.6 × the H.264 preset\nTotal TB = GB per camera per day × cameras × days × (1 + spare) ÷ 1000;  disks = ⌈TB ÷ disk size⌉ (decimal TB, as drives are sold)\nBandwidth = cameras × Mbps',
    note: 'Real bitrates depend on scene activity, frame rate and camera settings: use the camera’s own bitrate when you know it. Educational estimate.',
  },
];
