// Flip-flop reference data: truth tables, characteristic equations, excitation tables and conversions between the
// four types. Static data with a small row generator: no DOM access.

export const FLIPFLOP_HEAD = ['Flip-flop', 'Table', 'Inputs', 'Q(t)', 'Q(t+1)', 'Note'];

const label = (names, values) => names.map((n, i) => `${n} = ${values[i]}`).join(', ');
const NEXT = { hold: (q) => `${q}`, reset: () => '0', set: () => '1', toggle: (q) => `${1 - q}`, invalid: () => 'X' };
const MEANING = { hold: 'Hold: no change', reset: 'Reset: Q goes to 0', set: 'Set: Q goes to 1', toggle: 'Toggle: Q changes state', invalid: 'Invalid: not allowed, the next state is undefined' };

// Input combinations are strings such as '10'; X is a don't care. `excitation` lists the inputs needed for the
// transitions 0→0, 0→1, 1→0 and 1→1.
const FLIP_FLOPS = [
  {
    name: 'SR', inputs: ['S', 'R'], equation: 'S + R′·Q', constraint: 'Valid only while S·R = 0',
    behaviour: [['00', 'hold'], ['01', 'reset'], ['10', 'set'], ['11', 'invalid']],
    excitation: [['0X', 'Hold (R = 0) or reset (R = 1)'], ['10', 'Set'], ['01', 'Reset'], ['X0', 'Hold (S = 0) or set (S = 1)']],
  },
  {
    name: 'JK', inputs: ['J', 'K'], equation: 'J·Q′ + K′·Q', constraint: 'J = K = 1 toggles',
    behaviour: [['00', 'hold'], ['01', 'reset'], ['10', 'set'], ['11', 'toggle']],
    excitation: [['0X', 'Hold (K = 0) or reset (K = 1)'], ['1X', 'Set (K = 0) or toggle (K = 1)'], ['X1', 'Reset (J = 0) or toggle (J = 1)'], ['X0', 'Hold (J = 0) or set (J = 1)']],
  },
  {
    name: 'D', inputs: ['D'], equation: 'D', constraint: 'The output copies D: a one-clock delay',
    behaviour: [['0', 'reset'], ['1', 'set']],
    excitation: [['0', 'D is the next state'], ['1', 'D is the next state'], ['0', 'D is the next state'], ['1', 'D is the next state']],
  },
  {
    name: 'T', inputs: ['T'], equation: 'T ⊕ Q', constraint: 'T = 1 toggles: a divide-by-2 stage',
    behaviour: [['0', 'hold'], ['1', 'toggle']],
    excitation: [['0', 'Hold'], ['1', 'Toggle'], ['1', 'Toggle'], ['0', 'Hold']],
  },
];

const EQUATION = Object.fromEntries(FLIP_FLOPS.map((f) => [f.name, f.equation]));

// [available flip-flop, wanted flip-flop, the available flip-flop's inputs as functions of the wanted inputs and Q, note]
const CONVERSIONS = [
  ['SR', 'JK', 'S = J·Q′, R = K·Q', 'S and R can never both be 1, so the invalid state disappears and J = K = 1 toggles'],
  ['SR', 'D', 'S = D, R = D′', 'S and R are always opposite, so the invalid state never occurs'],
  ['SR', 'T', 'S = T·Q′, R = T·Q', 'T = 1 sets a flip-flop that is low and resets one that is high: a toggle'],
  ['JK', 'SR', 'J = S, K = R', 'Keep S = R = 1 out of use: the JK flip-flop would toggle'],
  ['JK', 'D', 'J = D, K = D′', 'An inverter between J and K turns a JK flip-flop into a D flip-flop'],
  ['JK', 'T', 'J = T, K = T', 'Tie J and K together: T = 1 toggles, T = 0 holds'],
  ['D', 'SR', 'D = S + R′·Q', 'Keep S = R = 1 out of use: this circuit would set Q'],
  ['D', 'JK', 'D = J·Q′ + K′·Q', 'Feed the characteristic equation of the JK flip-flop into D'],
  ['D', 'T', 'D = T ⊕ Q', 'An XOR gate with Q makes a D flip-flop toggle when T = 1'],
  ['T', 'SR', 'T = S·Q′ + R·Q', 'Keep S = R = 1 out of use: this circuit would toggle Q'],
  ['T', 'JK', 'T = J·Q′ + K·Q', 'T = 1 only when the JK inputs ask for a change of state'],
  ['T', 'D', 'T = D ⊕ Q', 'T = 1 only when D differs from the present output'],
];

const TIMING = [
  ['JK', 'Timing note', 'J = K = 1', 'Q', 'Q′ again and again', 'Race-around: if a level-triggered clock stays high longer than the propagation delay, the output toggles several times in one pulse. Edge triggering or a master–slave design prevents it.'],
  ['Master–slave', 'Timing note', '—', '—', '—', 'Two latches in series: the master follows the inputs while the clock is high and the slave copies it when the clock falls, so the output changes once per clock cycle.'],
  ['All', 'Timing note', 'Setup time tsu', '—', '—', 'The inputs must be stable for tsu before the active clock edge.'],
  ['All', 'Timing note', 'Hold time th', '—', '—', 'The inputs must stay stable for th after the active clock edge.'],
  ['All', 'Timing note', 'Clock-to-Q delay tcq', '—', '—', 'The time from the active clock edge until Q settles. With tsu and the logic delay it limits the highest clock frequency.'],
];

export const FLIPFLOP_ROWS = [
  ...FLIP_FLOPS.flatMap(({ name, inputs, behaviour }) => behaviour.flatMap(([combo, kind]) => [0, 1].map((q) => [name, 'Truth table', label(inputs, [...combo]), `${q}`, NEXT[kind](q), MEANING[kind]]))),
  ...FLIP_FLOPS.map(({ name, inputs, equation, constraint }) => [name, 'Characteristic equation', inputs.join(', '), 'Q', equation, constraint]),
  ...FLIP_FLOPS.flatMap(({ name, inputs, excitation }) => excitation.map(([combo, note], i) => [name, 'Excitation table', label(inputs, [...combo]), `${i >> 1}`, `${i & 1}`, note])),
  ...CONVERSIONS.map(([from, to, inputs, note]) => [`${from} → ${to}`, 'Conversion', inputs, 'Q', EQUATION[to], `Use a ${from} flip-flop as a ${to} flip-flop. ${note}`]),
  ...TIMING,
];
