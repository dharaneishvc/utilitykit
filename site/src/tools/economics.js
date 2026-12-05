import { fail, round, sum, parseList } from '../core/kit.js';
import { guarded, parseRows, r2 } from '../lib/finance-core.js';
import { money, pct, num, int, select, area, M, PC, R, S, inGroup } from '../lib/finance-fields.js';
import { change, elasticity, elasticityClass, linearMarket, giniFromList, giniFromShares, priceIndices } from '../lib/economics-core.js';

// ---------- shared pieces ----------

const BIG = 1e13;
const amt = (id, label, value, o = {}) => num(id, label, value, { min: -BIG, max: BIG, ...o });
const pos = (id, label, value, o = {}) => num(id, label, value, { gt: 0, max: BIG, ...o });
const r4 = (x) => round(x, 4);
const METHOD = select('method', 'Method', [['pct', 'Percentage (proportionate) method'], ['mid', 'Midpoint (arc) method']]);
const list = (text, label, { min = 1, max = 200 } = {}) => {
  const xs = parseList(text, { min, label });
  if (xs.length > max) fail(`${label}: enter at most ${max} numbers`);
  return xs;
};
const shortName = (s, d) => String(s).trim().slice(0, 30) || d;
const text = (id, label, value) => ({ id, label, type: 'text', value, maxLength: 30 });

// Linear demand Qd = a − bP and supply Qs = c + dP.
const curves = [
  num('a', 'Demand intercept a (Qd = a − bP)', 100, { gt: 0, max: BIG }),
  pos('b', 'Demand slope b', 2),
  amt('c', 'Supply intercept c (Qs = c + dP)', -20),
  pos('d', 'Supply slope d', 2),
];
const CURVE_FORMULA = 'Demand Qd = a − bP, supply Qs = c + dP. Equilibrium where Qd = Qs: P* = (a − c)/(b + d), Q* = a − bP*.';

const elasticityRows = (e, extra = []) => [R('Elasticity', r4(e)), R('Magnitude |e|', r4(Math.abs(e))), ...extra];

// ---------- Demand & supply ----------

const demandSupply = inGroup('Demand and supply', [
  {
    id: 'price-elasticity-of-demand', name: 'Price elasticity of demand',
    desc: 'Price elasticity of demand by percentage, midpoint (arc) or point method, with the total expenditure method verdict.',
    keywords: 'price elasticity of demand, ped, elasticity of demand, arc elasticity, midpoint method, point elasticity, total expenditure method, outlay method, class 11 economics, class 12 economics, ncert microeconomics, elastic, inelastic, bcom, mba',
    inputs: [select('method', 'Method', [['pct', 'Percentage (proportionate) method'], ['mid', 'Midpoint (arc) method'], ['point', 'Point method on a linear demand curve']]),
      pos('p1', 'Initial price P₁', 4, { unit: '₹' }), num('q1', 'Initial quantity Q₁', 25, { min: 0, max: BIG }),
      pos('p2', 'New price P₂', 5, { unit: '₹', help: 'Not used by the point method' }), num('q2', 'New quantity Q₂', 20, { min: 0, max: BIG, help: 'Not used by the point method' }),
      pos('slope', 'Point method: demand slope b in Q = a − bP', 5, { help: 'Point elasticity = −b × P₁ / Q₁' })],
    compute({ method, p1, q1, p2, q2, slope }) {
      if (method === 'point') {
        if (!q1) fail('Quantity at the point must be more than zero');
        const e = (-slope * p1) / q1;
        return { rows: elasticityRows(e, [S('Type', elasticityClass(e)), R('Demand intercept a implied', round(q1 + slope * p1, 6))]),
          note: 'Point elasticity on a straight-line demand curve = lower segment ÷ upper segment.' };
      }
      const e = elasticity(p1, p2, q1, q2, method);
      const te1 = p1 * q1;
      const te2 = p2 * q2;
      const te = te1 === te2 ? 'Unitary elastic (total expenditure unchanged)'
        : (te2 - te1) * (p2 - p1) < 0 ? 'Elastic (price and expenditure move in opposite directions)' : 'Inelastic (price and expenditure move in the same direction)';
      return {
        rows: elasticityRows(e, [S('Type', elasticityClass(e)), PC('% change in quantity', change(q1, q2, method, 'Quantity') * 100),
          PC('% change in price', change(p1, p2, method, 'Price') * 100), S('Total expenditure method', te)]),
        table: { head: ['Point', 'Price (₹)', 'Quantity', 'Total expenditure (₹)'], rows: [['Initial', p1, q1, r2(te1)], ['New', p2, q2, r2(te2)]] },
      };
    },
    formula: 'Percentage: eₚ = (ΔQ/Q₁) ÷ (ΔP/P₁). Midpoint: eₚ = (ΔQ/avg Q) ÷ (ΔP/avg P). Point: eₚ = −b·P/Q.\nTotal expenditure method: TE = P × Q; if price and TE move oppositely demand is elastic, same direction inelastic, unchanged TE unitary.',
    note: 'Demand elasticity is negative for normal demand; textbooks often quote the magnitude.',
  },
  {
    id: 'income-elasticity-of-demand', name: 'Income elasticity of demand',
    desc: 'Income elasticity of demand from two income–quantity points, classifying the good as inferior, necessity or luxury.',
    keywords: 'income elasticity of demand, yed, normal good, inferior good, luxury good, necessity, engel, class 11 economics, ncert, bcom',
    inputs: [METHOD, pos('y1', 'Initial income', 20000, { unit: '₹' }), pos('q1', 'Initial quantity', 10),
      pos('y2', 'New income', 25000, { unit: '₹' }), num('q2', 'New quantity', 12, { min: 0, max: BIG })],
    compute({ method, y1, q1, y2, q2 }) {
      const e = elasticity(y1, y2, q1, q2, method, ['Income', 'Quantity']);
      const type = e < -1e-12 ? 'Inferior good (e < 0)' : e < 1e-12 ? 'Income-neutral (e = 0)' : e < 1 ? 'Normal good — necessity (0 < e < 1)' : e === 1 ? 'Normal good — unit income elastic' : 'Normal good — luxury (e > 1)';
      return [R('Income elasticity', r4(e)), S('Type of good', type)];
    },
    formula: 'eʏ = % change in quantity demanded ÷ % change in income.',
  },
  {
    id: 'cross-price-elasticity', name: 'Cross-price elasticity of demand',
    desc: 'Cross elasticity of demand for good X when the price of good Y changes, telling substitutes from complements.',
    keywords: 'cross elasticity of demand, cross price elasticity, substitutes, complements, related goods, xed, class 11 economics, bcom, mba',
    inputs: [METHOD, pos('py1', 'Initial price of Y', 50, { unit: '₹' }), pos('py2', 'New price of Y', 60, { unit: '₹' }),
      pos('qx1', 'Initial quantity of X', 100), num('qx2', 'New quantity of X', 120, { min: 0, max: BIG })],
    compute({ method, py1, py2, qx1, qx2 }) {
      const e = elasticity(py1, py2, qx1, qx2, method, ['Price of Y', 'Quantity of X']);
      return [R('Cross elasticity', r4(e)), S('Relationship', Math.abs(e) < 1e-12 ? 'Unrelated goods (e = 0)' : e > 0 ? 'Substitutes (e > 0)' : 'Complements (e < 0)')];
    },
    formula: 'eₓᵧ = % change in quantity of X ÷ % change in price of Y.',
  },
  {
    id: 'price-elasticity-of-supply', name: 'Price elasticity of supply',
    desc: 'Elasticity of supply by percentage, midpoint or point method on a linear supply curve Q = c + dP.',
    keywords: 'price elasticity of supply, pes, elasticity of supply, supply elasticity, class 11 economics, class 12 economics, ncert, producer behaviour',
    inputs: [select('method', 'Method', [['pct', 'Percentage (proportionate) method'], ['mid', 'Midpoint (arc) method'], ['point', 'Point method on a linear supply curve']]),
      pos('p1', 'Initial price P₁', 10, { unit: '₹' }), num('q1', 'Initial quantity Q₁', 100, { min: 0, max: BIG }),
      pos('p2', 'New price P₂', 12, { unit: '₹', help: 'Not used by the point method' }), num('q2', 'New quantity Q₂', 130, { min: 0, max: BIG, help: 'Not used by the point method' }),
      pos('slope', 'Point method: supply slope d in Q = c + dP', 10)],
    compute({ method, p1, q1, p2, q2, slope }) {
      let e;
      if (method === 'point') {
        if (!q1) fail('Quantity at the point must be more than zero');
        e = (slope * p1) / q1;
      } else e = elasticity(p1, p2, q1, q2, method);
      const type = Math.abs(e - 1) < 1e-9 ? 'Unitary elastic (eₛ = 1)' : e > 1 ? 'Elastic (eₛ > 1)' : e > 0 ? 'Inelastic (eₛ < 1)' : e === 0 ? 'Perfectly inelastic (eₛ = 0)' : 'Negative (supply falls as price rises)';
      return [R('Elasticity of supply', r4(e)), S('Type', type)];
    },
    formula: 'eₛ = (ΔQ/Q₁) ÷ (ΔP/P₁); point method eₛ = d·P/Q. A straight-line supply curve through the origin has eₛ = 1.',
  },
  {
    id: 'market-equilibrium-linear', name: 'Market equilibrium (linear demand and supply)',
    desc: 'Equilibrium price and quantity from linear demand and supply curves, with consumer surplus, producer surplus and a schedule.',
    keywords: 'market equilibrium, equilibrium price, equilibrium quantity, demand supply, qd = qs, consumer surplus, producer surplus, total surplus, class 12 economics, ncert microeconomics, bcom, mba',
    inputs: curves,
    compute({ a, b, c, d }) {
      const m = linearMarket({ a, b, c, d });
      const top = Math.min(m.choke, 2 * m.p);
      const rows = Array.from({ length: 11 }, (_, k) => {
        const p = (top * k) / 10;
        return [r4(p), r4(m.qd(p)), r4(m.qs(p)), r4(m.qd(p) - m.qs(p))];
      });
      return {
        rows: [R('Equilibrium price P*', r4(m.p), 'num', '₹'), R('Equilibrium quantity Q*', r4(m.q)), M('Consumer surplus', m.cs), M('Producer surplus', m.ps0),
          M('Total surplus', m.cs + m.ps0), R('Price elasticity of demand at P*', r4((-b * m.p) / m.q)), R('Price elasticity of supply at P*', r4((d * m.p) / m.q))],
        table: { head: ['Price', 'Qd', 'Qs', 'Excess demand (+) / supply (−)'], rows },
      };
    },
    formula: `${CURVE_FORMULA}\nConsumer surplus = Q*² / (2b) (triangle under demand, above price). Producer surplus = ∫ supply dP from the minimum supply price to P*.`,
  },
  {
    id: 'tax-incidence-deadweight-loss', name: 'Tax incidence and deadweight loss',
    desc: 'Effect of a per-unit tax or subsidy on a linear market: buyer and seller prices, incidence shares, revenue and deadweight loss.',
    keywords: 'tax incidence, per unit tax, specific tax, subsidy, deadweight loss, dwl, excess burden, burden of tax, welfare loss, consumer surplus, producer surplus, bcom, mba, public economics',
    inputs: [...curves, select('kind', 'Policy', [['tax', 'Per-unit tax on sellers'], ['sub', 'Per-unit subsidy to sellers']]), pos('t', 'Amount per unit', 5, { unit: '₹' })],
    compute({ a, b, c, d, kind, t }) {
      const tt = kind === 'tax' ? t : -t;
      const m = linearMarket({ a, b, c, d, t: tt });
      const buyerShare = (m.pb - m.p) / tt;
      return {
        rows: [R('Price paid by buyers', r4(m.pb), 'num', '₹'), R('Price received by sellers', r4(m.ps), 'num', '₹'), R('Quantity traded', r4(m.qt)),
          PC('Share borne by buyers', buyerShare * 100), PC('Share borne by sellers', (1 - buyerShare) * 100),
          M(kind === 'tax' ? 'Tax revenue' : 'Subsidy cost to government', t * m.qt), M('Deadweight loss', 0.5 * t * Math.abs(m.q - m.qt))],
        table: {
          head: ['Measure', 'Before', 'After'],
          rows: [['Buyer price', r4(m.p), r4(m.pb)], ['Seller price', r4(m.p), r4(m.ps)], ['Quantity', r4(m.q), r4(m.qt)],
            ['Consumer surplus', r2(m.cs), r2(m.csT)], ['Producer surplus', r2(m.ps0), r2(m.psT)]],
        },
      };
    },
    formula: `${CURVE_FORMULA}\nWith tax t on sellers: Pbuyer = (a − c + d·t)/(b + d), Pseller = Pbuyer − t. Buyers' share = d/(b + d), sellers' share = b/(b + d).\nDeadweight loss = ½ × t × |Q* − Qt|.`,
  },
  {
    id: 'price-ceiling-floor', name: 'Price ceiling and price floor',
    desc: 'Shortage under a price ceiling or surplus under a price floor (support price) in a linear market, with deadweight loss.',
    keywords: 'price ceiling, price floor, maximum price, minimum support price, msp, price control, rationing, shortage, surplus, excess demand, excess supply, class 12 economics, ncert',
    inputs: [...curves, select('kind', 'Control', [['ceiling', 'Price ceiling (maximum price)'], ['floor', 'Price floor (minimum / support price)']]),
      num('pc', 'Controlled price', 20, { unit: '₹', min: 0, max: BIG })],
    compute({ a, b, c, d, kind, pc }) {
      const m = linearMarket({ a, b, c, d });
      const binding = kind === 'ceiling' ? pc < m.p : pc > m.p;
      const head = [R('Equilibrium price P*', r4(m.p), 'num', '₹'), R('Equilibrium quantity Q*', r4(m.q))];
      if (!binding) return [S('Effect', `Not binding: a ${kind} ${kind === 'ceiling' ? 'at or above' : 'at or below'} the equilibrium price changes nothing`), ...head];
      const qd = Math.max(0, m.qd(pc));
      const qs = Math.max(0, m.qs(pc));
      const traded = Math.min(qd, qs);
      return [S('Effect', kind === 'ceiling' ? 'Shortage (excess demand)' : 'Surplus (excess supply)'),
        R(kind === 'ceiling' ? 'Shortage' : 'Surplus', r4(Math.abs(qd - qs))), R('Quantity demanded', r4(qd)), R('Quantity supplied', r4(qs)),
        R('Quantity actually traded', r4(traded)), M('Deadweight loss', ((m.q - traded) ** 2 * (1 / b + 1 / d)) / 2), ...head];
    },
    formula: `${CURVE_FORMULA}\nCeiling below P*: shortage = Qd − Qs. Floor above P*: surplus = Qs − Qd. Traded = min(Qd, Qs).\nDeadweight loss = ½ (Q* − Qtraded)² (1/b + 1/d).`,
    note: 'Under a support price the government usually buys the surplus; that cost is not included.',
  },
]);

// ---------- Production & cost ----------

const production = inGroup('Production, cost and revenue', [
  {
    id: 'product-schedule-tp-ap-mp', name: 'Total, average and marginal product',
    desc: 'TP, AP and MP schedule from total product values, marking the three stages of the law of variable proportions.',
    keywords: 'total product, average product, marginal product, tp ap mp, law of variable proportions, returns to a factor, diminishing returns, production function, class 12 economics, ncert microeconomics',
    inputs: [area('tp', 'Total product for 1, 2, 3 … units of the variable input', '10, 24, 36, 44, 50, 54, 56, 56, 54', '10, 24, 36, …')],
    compute({ tp }) {
      const xs = list(tp, 'Total product');
      const ap = xs.map((x, i) => x / (i + 1));
      const mp = xs.map((x, i) => x - (i ? xs[i - 1] : 0));
      const apMax = ap.indexOf(Math.max(...ap));
      const tpMax = xs.indexOf(Math.max(...xs));
      const stage = (i) => (i < apMax ? 'I (increasing returns)' : mp[i] >= 0 ? 'II (diminishing returns)' : 'III (negative returns)');
      return {
        rows: [R('Maximum TP', xs[tpMax]), R('TP is maximum at input', tpMax + 1, 'int'), R('Maximum AP', r4(ap[apMax])), R('AP is maximum at input', apMax + 1, 'int'),
          R('Maximum MP', Math.max(...mp))],
        table: { head: ['Variable input', 'TP', 'AP', 'MP', 'Stage'], rows: xs.map((x, i) => [i + 1, x, r4(ap[i]), r4(mp[i]), stage(i)]) },
      };
    },
    formula: 'AP = TP / L; MP = TPₗ − TPₗ₋₁.\nStage I: up to maximum AP. Stage II: from maximum AP until MP = 0 (TP maximum). Stage III: MP negative.',
  },
  {
    id: 'cost-schedule-tc-ac-mc', name: 'Cost schedule (TFC, TVC, AFC, AVC, ATC, MC)',
    desc: 'Complete short-run cost schedule from fixed cost and total variable costs, or from total costs, with minimum AVC and ATC.',
    keywords: 'cost schedule, total cost, average cost, marginal cost, tfc, tvc, afc, avc, atc, ac, mc, short run cost, cost curves, class 12 economics, ncert, bcom',
    inputs: [select('mode', 'I have', [['tvc', 'TFC + TVC for 1, 2, 3 … units'], ['tc', 'TC for 0, 1, 2 … units']]),
      money('tfc', 'Total fixed cost (TFC)', 60, { help: 'Used with TVC; with a TC list, TFC = TC at zero output' }),
      area('xs', 'TVC (or TC) values', '20, 30, 45, 80, 135', '20, 30, 45, …')],
    compute({ mode, tfc, xs }) {
      let tvc = list(xs, mode === 'tc' ? 'Total cost' : 'Total variable cost', { min: mode === 'tc' ? 2 : 1, max: 201 });
      let fc = tfc;
      if (mode === 'tc') { fc = tvc[0]; tvc = tvc.slice(1).map((x) => x - fc); }
      const rows = [[0, r2(fc), 0, r2(fc), '—', '—', '—', '—']];
      tvc.forEach((v, i) => {
        const q = i + 1;
        rows.push([q, r2(fc), r2(v), r2(fc + v), r4(fc / q), r4(v / q), r4((fc + v) / q), r2(v - (i ? tvc[i - 1] : 0))]);
      });
      const avc = tvc.map((v, i) => v / (i + 1));
      const atc = tvc.map((v, i) => (fc + v) / (i + 1));
      const minA = avc.indexOf(Math.min(...avc));
      const minT = atc.indexOf(Math.min(...atc));
      return {
        rows: [R('Minimum AVC', r4(avc[minA]), 'num', '₹'), R('Minimum AVC at output', minA + 1, 'int'), R('Minimum ATC', r4(atc[minT]), 'num', '₹'),
          R('Minimum ATC at output', minT + 1, 'int'), M('Total fixed cost', fc)],
        table: { head: ['Q', 'TFC', 'TVC', 'TC', 'AFC', 'AVC', 'ATC', 'MC'], rows },
      };
    },
    formula: 'TC = TFC + TVC; AFC = TFC/Q; AVC = TVC/Q; ATC = TC/Q = AFC + AVC; MC = TCₙ − TCₙ₋₁ = TVCₙ − TVCₙ₋₁.',
  },
  {
    id: 'revenue-schedule-tr-ar-mr', name: 'Revenue schedule (TR, AR, MR)',
    desc: 'Total, average and marginal revenue schedule from prices (AR) or total revenues for 1, 2, 3 … units sold.',
    keywords: 'total revenue, average revenue, marginal revenue, tr ar mr, revenue curve, price line, perfect competition, monopoly, class 12 economics, ncert microeconomics',
    inputs: [select('mode', 'I have', [['price', 'Price (AR) for 1, 2, 3 … units'], ['tr', 'Total revenue for 1, 2, 3 … units']]),
      area('xs', 'Values', '10, 9, 8, 7, 6, 5', '10, 9, 8, …')],
    compute({ mode, xs }) {
      const v = list(xs, mode === 'tr' ? 'Total revenue' : 'Price');
      const tr = mode === 'tr' ? v : v.map((p, i) => p * (i + 1));
      const ar = tr.map((x, i) => x / (i + 1));
      const mr = tr.map((x, i) => x - (i ? tr[i - 1] : 0));
      const best = tr.indexOf(Math.max(...tr));
      const flat = ar.every((x) => Math.abs(x - ar[0]) < 1e-9);
      return {
        rows: [M('Maximum total revenue', tr[best]), R('TR is maximum at units', best + 1, 'int'),
          S('Market form suggested', flat ? 'Perfect competition (AR = MR = price, constant)' : 'Imperfect competition / monopoly (AR falls, MR < AR)')],
        table: { head: ['Units', 'AR (price)', 'TR', 'MR'], rows: tr.map((x, i) => [i + 1, r4(ar[i]), r2(x), r2(mr[i])]) },
      };
    },
    formula: 'TR = P × Q; AR = TR/Q = price; MR = TRₙ − TRₙ₋₁. TR is maximum where MR = 0.',
  },
  {
    id: 'profit-maximisation-mr-mc', group: 'Market structures', name: 'Profit maximisation (MR = MC)',
    desc: 'Profit-maximising output and price for a monopoly (linear demand) or a competitive firm, with a quadratic cost function.',
    keywords: 'profit maximisation, profit maximization, mr = mc, marginal revenue equals marginal cost, monopoly price, perfect competition, deadweight loss of monopoly, producer equilibrium, lerner index, class 12 economics, bcom, mba managerial economics',
    inputs: [select('market', 'Market', [['monopoly', 'Monopoly — demand P = a − bQ'], ['pc', 'Perfect competition — price given']]),
      pos('a', 'Demand intercept a (P = a − bQ)', 100), pos('b', 'Demand slope b', 2), pos('price', 'Market price (perfect competition)', 60, { unit: '₹' }),
      money('f', 'Fixed cost F (TC = F + cQ + dQ²)', 200), money('c', 'Cost coefficient c', 10), num('d', 'Cost coefficient d', 0.5, { min: 0, max: BIG })],
    compute({ market, a, b, price, f, c, d }) {
      const mono = market === 'monopoly';
      if (!mono && !(d > 0)) fail('Under perfect competition MC must rise: enter d > 0');
      const q = mono ? (a - c) / (2 * b + 2 * d) : (price - c) / (2 * d);
      if (!(q > 0)) fail('MC is above MR at every output: the firm should produce nothing');
      const p = mono ? a - b * q : price;
      const tc = f + c * q + d * q * q;
      const tr = p * q;
      const mc = c + 2 * d * q;
      const rows = [R('Profit-maximising output Q*', r4(q)), R('Price', r4(p), 'num', '₹'), M('Total revenue', tr), M('Total cost', tc), M(tr - tc >= 0 ? 'Profit' : 'Loss', Math.abs(tr - tc)),
        R('MR = MC at Q*', r4(mc), 'num', '₹'), R('Average total cost', r4(tc / q), 'num', '₹'),
        S('Shutdown check', p >= c + d * q ? 'Price covers AVC: keep producing in the short run' : 'Price below AVC: shut down')];
      if (mono) {
        const qc = (a - c) / (b + 2 * d);
        rows.push(R('Competitive output (P = MC)', r4(qc)), R('Competitive price', r4(a - b * qc), 'num', '₹'),
          M('Deadweight loss of monopoly', 0.5 * (qc - q) * (p - mc)), R('Lerner index (P − MC)/P', r4((p - mc) / p)));
      }
      return rows;
    },
    formula: 'TC = F + cQ + dQ², MC = c + 2dQ.\nMonopoly: MR = a − 2bQ = MC → Q* = (a − c)/(2b + 2d), P = a − bQ*.\nCompetition: P = MC → Q* = (P − c)/(2d).',
  },
  {
    id: 'cobb-douglas-production', name: 'Cobb–Douglas production function',
    desc: 'Output, marginal products, MRTS and returns to scale for Q = A·L^α·K^β.',
    keywords: 'cobb douglas, production function, returns to scale, marginal product of labour, mpl, mpk, mrts, output elasticity, total factor productivity, bcom, mba, managerial economics',
    inputs: [pos('A', 'Total factor productivity A', 1), pos('L', 'Labour L', 100), pos('K', 'Capital K', 50),
      num('al', 'Labour exponent α', 0.7, { gt: 0, max: 5 }), num('be', 'Capital exponent β', 0.3, { gt: 0, max: 5 })],
    compute({ A, L, K, al, be }) {
      const q = A * L ** al * K ** be;
      const s = al + be;
      const rts = Math.abs(s - 1) < 1e-9 ? 'Constant returns to scale (α + β = 1)' : s > 1 ? 'Increasing returns to scale (α + β > 1)' : 'Decreasing returns to scale (α + β < 1)';
      return [R('Output Q', r4(q)), R('Marginal product of labour (MPL)', r4((al * q) / L)), R('Marginal product of capital (MPK)', r4((be * q) / K)),
        R('Average product of labour', r4(q / L)), R('MRTS (MPL / MPK)', r4((al * K) / (be * L))), R('α + β', r4(s)), S('Returns to scale', rts)];
    },
    formula: 'Q = A·L^α·K^β; MPL = αQ/L; MPK = βQ/K; MRTS = MPL/MPK = (α/β)(K/L). Doubling L and K multiplies Q by 2^(α+β).',
  },
  {
    id: 'cobb-douglas-utility-maximisation', group: 'Consumer theory', name: 'Utility maximisation (Cobb–Douglas)',
    desc: 'Optimal consumption bundle, utility and MRS for U = x^a·y^b subject to a budget, where MRS = Px/Py.',
    keywords: 'utility maximisation, utility maximization, consumer equilibrium, cobb douglas utility, optimal bundle, mrs, marginal rate of substitution, indifference curve, budget constraint, class 12 economics, bcom, mba',
    inputs: [num('a', 'Exponent of X (a)', 0.5, { gt: 0, max: 100 }), num('b', 'Exponent of Y (b)', 0.5, { gt: 0, max: 100 }),
      pos('m', 'Income M', 1000, { unit: '₹' }), pos('px', 'Price of X', 10, { unit: '₹' }), pos('py', 'Price of Y', 20, { unit: '₹' })],
    compute({ a, b, m, px, py }) {
      const x = ((a / (a + b)) * m) / px;
      const y = ((b / (a + b)) * m) / py;
      return [R('Optimal X', r4(x)), R('Optimal Y', r4(y)), R('Utility', r4(x ** a * y ** b)), R('MRS at optimum (= Px/Py)', r4((a * y) / (b * x))),
        M('Spent on X', px * x), M('Spent on Y', py * y)];
    },
    formula: 'Maximise U = xᵃyᵇ s.t. Px·x + Py·y = M → x* = a/(a+b) · M/Px, y* = b/(a+b) · M/Py. MRS = (a/b)(y/x) = Px/Py at the optimum.',
  },
  {
    id: 'budget-line-calculator', group: 'Consumer theory', name: 'Budget line',
    desc: 'Budget line intercepts and slope from income and two prices, and whether a bundle is affordable.',
    keywords: 'budget line, budget constraint, budget set, price line, consumption possibility line, intercepts, slope, affordable bundle, class 12 economics, ncert microeconomics, consumer equilibrium',
    inputs: [pos('m', 'Income M', 100, { unit: '₹' }), pos('px', 'Price of good 1', 5, { unit: '₹' }), pos('py', 'Price of good 2', 10, { unit: '₹' }),
      num('x', 'Bundle: quantity of good 1 (optional)', 6, { min: 0, max: BIG, optional: true }), num('y', 'Bundle: quantity of good 2 (optional)', 7, { min: 0, max: BIG, optional: true })],
    compute({ m, px, py, x, y }) {
      const rows = [R('Max quantity of good 1 (x-intercept)', r4(m / px)), R('Max quantity of good 2 (y-intercept)', r4(m / py)), R('Slope of budget line', r4(-px / py))];
      if (x != null && y != null) {
        const cost = px * x + py * y;
        rows.push(M('Cost of the bundle', cost), S('Bundle is', Math.abs(cost - m) <= 1e-9 * m ? 'On the budget line (just affordable)' : cost < m ? 'Inside the budget set (affordable)' : 'Outside the budget set (not affordable)'));
      }
      return { rows, table: { head: ['Good 1', 'Good 2 on the line'], rows: Array.from({ length: 11 }, (_, k) => [r4(((m / px) * k) / 10), r4((m / py) * (1 - k / 10))]) } };
    },
    formula: 'p₁x₁ + p₂x₂ = M. Intercepts M/p₁ and M/p₂; slope = −p₁/p₂.',
  },
  {
    id: 'firm-shutdown-break-even', group: 'Market structures', name: 'Firm break-even and shutdown point',
    desc: 'Short-run decision for a competitive firm: compare price with AVC and ATC to see profit, loss or shutdown.',
    keywords: 'shutdown point, shut down, break even point firm, normal profit, supernormal profit, avc, atc, short run supply, producer equilibrium, class 12 economics, ncert',
    inputs: [pos('p', 'Market price', 40, { unit: '₹' }), pos('q', 'Output', 100), money('tfc', 'Total fixed cost', 1500), money('tvc', 'Total variable cost', 3500)],
    compute({ p, q, tfc, tvc }) {
      const avc = tvc / q;
      const atc = (tfc + tvc) / q;
      const profit = p * q - tfc - tvc;
      const verdict = Math.abs(p - atc) <= 1e-9 * atc ? 'Break-even: normal profit (P = ATC)' : p > atc ? 'Supernormal profit (P > ATC)'
        : p >= avc ? 'Loss but continue in the short run (AVC ≤ P < ATC)' : 'Shut down (P < AVC): loss would exceed fixed cost';
      return [S('Decision', verdict), M(profit >= 0 ? 'Profit' : 'Loss', Math.abs(profit)), R('AVC', r4(avc), 'num', '₹'), R('ATC', r4(atc), 'num', '₹'),
        M('Loss if shut down (= TFC)', tfc)];
    },
    formula: 'Break-even (normal profit) where P = ATC; shutdown where P < AVC. Between them the firm covers variable costs and part of fixed costs.',
  },
]);

// ---------- National income ----------

const AGG = [['gdpmp', 'GDP at market price'], ['gdpfc', 'GDP at factor cost'], ['ndpmp', 'NDP at market price'], ['ndpfc', 'NDP at factor cost (domestic income)'],
  ['gnpmp', 'GNP at market price'], ['gnpfc', 'GNP at factor cost'], ['nnpmp', 'NNP at market price'], ['nnpfc', 'NNP at factor cost (national income)']];
const isNet = (id) => id[0] === 'n';
const isNational = (id) => id[1] === 'n';
// Gross − depreciation = net; domestic + NFIA = national; market price − NIT = factor cost.
const fromGdpMp = (id, g, { dep, nfia, nit }) => g - (isNet(id) ? dep : 0) + (isNational(id) ? nfia : 0) - (id.endsWith('fc') ? nit : 0);
const toGdpMp = (id, x, { dep, nfia, nit }) => x + (isNet(id) ? dep : 0) - (isNational(id) ? nfia : 0) + (id.endsWith('fc') ? nit : 0);
const aggTable = (g, adj) => ({ head: ['Aggregate', 'Value'], rows: AGG.map(([id, label]) => [label, r2(fromGdpMp(id, g, adj))]) });
const adjInputs = [money('dep', 'Depreciation (consumption of fixed capital)', 100), amt('nfia', 'Net factor income from abroad (NFIA)', -20),
  amt('nit', 'Net indirect taxes (indirect taxes − subsidies)', 120)];

const nationalIncome = inGroup('National income', [
  {
    id: 'gdp-expenditure-method', name: 'GDP by expenditure method',
    desc: 'GDP at market price from consumption, government spending, investment and net exports, and national income from it.',
    keywords: 'gdp expenditure method, final expenditure method, c + i + g + x − m, pfce, gfce, gdcf, gross domestic capital formation, national income, class 12 economics, ncert macroeconomics, cbse, bcom',
    inputs: [money('pfce', 'Private final consumption expenditure (C)', 1000), money('gfce', 'Government final consumption expenditure (G)', 300),
      money('gfcf', 'Gross fixed capital formation', 400), amt('stock', 'Change in stock (inventories)', 50), money('x', 'Exports (X)', 150), money('imp', 'Imports (M)', 200), ...adjInputs],
    compute({ pfce, gfce, gfcf, stock, x, imp, dep, nfia, nit }) {
      const g = pfce + gfce + gfcf + stock + x - imp;
      const adj = { dep, nfia, nit };
      return {
        rows: [M('GDP at market price', g), M('National income (NNP at factor cost)', fromGdpMp('nnpfc', g, adj)), M('Gross domestic capital formation (I)', gfcf + stock),
          M('Net exports (X − M)', x - imp), M('NDP at factor cost (domestic income)', fromGdpMp('ndpfc', g, adj))],
        table: aggTable(g, adj),
      };
    },
    formula: 'GDPmp = PFCE + GFCE + GDCF + (X − M), GDCF = GFCF + change in stock.\nNNPfc = GDPmp − depreciation + NFIA − net indirect taxes.',
  },
  {
    id: 'gdp-income-method', name: 'National income by income method',
    desc: 'Domestic income (NDPfc) and national income from compensation of employees, operating surplus and mixed income.',
    keywords: 'income method, factor income method, compensation of employees, operating surplus, rent, interest, profit, mixed income, ndp fc, nnp fc, national income, class 12 economics, ncert macroeconomics, cbse',
    inputs: [money('coe', 'Compensation of employees', 800, { help: 'Wages, salaries, employer\'s social security contribution' }), money('rent', 'Rent and royalty', 150),
      money('int', 'Interest', 120), money('profit', 'Profit', 250, { help: 'Dividends + corporate tax + undistributed profit' }), money('mixed', 'Mixed income of self-employed', 140), ...adjInputs],
    compute({ coe, rent, int: i, profit, mixed, dep, nfia, nit }) {
      const os = rent + i + profit;
      const ndpfc = coe + os + mixed;
      const adj = { dep, nfia, nit };
      const g = toGdpMp('ndpfc', ndpfc, adj);
      return {
        rows: [M('NDP at factor cost (domestic income)', ndpfc), M('National income (NNP at factor cost)', ndpfc + nfia), M('Operating surplus', os), M('GDP at market price', g)],
        table: aggTable(g, adj),
      };
    },
    formula: 'NDPfc = compensation of employees + operating surplus (rent + interest + profit) + mixed income.\nNNPfc = NDPfc + NFIA; GDPmp = NDPfc + depreciation + net indirect taxes.',
  },
  {
    id: 'value-added-method', name: 'GDP by value added (product) method',
    desc: 'Gross value added of each sector from value of output and intermediate consumption, adding up to GDP and national income.',
    keywords: 'value added method, product method, gva, gross value added, intermediate consumption, value of output, double counting, primary secondary tertiary sector, class 12 economics, ncert macroeconomics, cbse',
    inputs: [area('rows', 'Sector, value of output, intermediate consumption (one per line)', 'Primary, 900, 300\nSecondary, 1500, 900\nTertiary, 1100, 500', 'Sector, output, intermediate'), ...adjInputs],
    compute({ rows, dep, nfia, nit }) {
      const data = parseRows(rows, { label: 'Sector', cols: 2, max: 50 });
      const g = sum(data.map(({ nums: [o, ic] }) => o - ic));
      const adj = { dep, nfia, nit };
      return {
        rows: [M('GDP at market price (Σ GVAmp)', g), M('National income (NNP at factor cost)', fromGdpMp('nnpfc', g, adj)), M('NDP at factor cost', fromGdpMp('ndpfc', g, adj))],
        table: { head: ['Sector', 'Value of output', 'Intermediate consumption', 'Gross value added'],
          rows: [...data.map(({ name, nums: [o, ic] }) => [name, r2(o), r2(ic), r2(o - ic)]), ['Total', r2(sum(data.map((x) => x.nums[0]))), r2(sum(data.map((x) => x.nums[1]))), r2(g)]] },
      };
    },
    formula: 'GVAmp = value of output − intermediate consumption; value of output = sales + change in stock.\nGDPmp = Σ GVAmp; NNPfc = GDPmp − depreciation + NFIA − net indirect taxes.',
  },
  {
    id: 'national-income-aggregates', name: 'National income aggregates converter',
    desc: 'Convert between GDP, GNP, NDP and NNP at market price or factor cost using depreciation, NFIA and net indirect taxes.',
    keywords: 'national income aggregates, gdp to nnp, gdpmp, nnpfc, ndpfc, gnpmp, factor cost, market price, nfia, depreciation, net indirect tax, gross net national domestic, class 12 economics, ncert, cbse',
    inputs: [select('from', 'I know', AGG, 'gdpmp'), amt('x', 'Its value', 1700), ...adjInputs],
    compute({ from, x, dep, nfia, nit }) {
      const adj = { dep, nfia, nit };
      const g = toGdpMp(from, x, adj);
      return { rows: [M('National income (NNP at factor cost)', fromGdpMp('nnpfc', g, adj)), M('GDP at market price', g)], table: aggTable(g, adj) };
    },
    formula: 'Gross − depreciation = Net. Domestic + NFIA = National. Market price − net indirect taxes = Factor cost.',
  },
  {
    id: 'personal-disposable-income', name: 'Personal income and personal disposable income',
    desc: 'Personal income, personal disposable income and national disposable income from national income items (NCERT definitions).',
    keywords: 'personal income, personal disposable income, pdi, national disposable income, undistributed profits, corporate tax, transfer payments, personal tax, class 12 economics, ncert macroeconomics',
    inputs: [money('ni', 'National income (NNP at factor cost)', 5000), money('undist', 'Undistributed profits', 200), amt('nih', 'Net interest payments made by households', 50),
      money('ctax', 'Corporate tax', 150), money('tr', 'Transfer payments to households (government and firms)', 300), money('ptax', 'Personal tax payments', 400),
      money('nontax', 'Non-tax payments (fees, fines)', 50), amt('nit', 'Net indirect taxes', 600), amt('row', 'Other current transfers from the rest of the world', 80)],
    compute({ ni, undist, nih, ctax, tr, ptax, nontax, nit, row }) {
      const pi = ni - undist - nih - ctax + tr;
      return [M('Personal income (PI)', pi), M('Personal disposable income (PDI)', pi - ptax - nontax), M('NNP at market price', ni + nit),
        M('National disposable income', ni + nit + row)];
    },
    formula: 'PI = NI − undistributed profits − net interest paid by households − corporate tax + transfer payments.\nPDI = PI − personal tax − non-tax payments. NNDI = NNPmp + other current transfers from abroad.',
  },
  {
    id: 'real-nominal-gdp-deflator', name: 'Real vs nominal GDP and GDP deflator',
    desc: 'Find the GDP deflator, real GDP or nominal GDP from the other two, with the implied price rise since the base year.',
    keywords: 'real gdp, nominal gdp, gdp deflator, implicit price deflator, constant prices, current prices, base year, class 12 economics, ncert macroeconomics',
    inputs: [select('find', 'Find', [['deflator', 'GDP deflator'], ['real', 'Real GDP'], ['nominal', 'Nominal GDP']]),
      pos('nominal', 'Nominal GDP (current prices)', 300), pos('real', 'Real GDP (base-year prices)', 200), pos('deflator', 'GDP deflator (base = 100)', 150)],
    compute({ find, nominal, real, deflator }) {
      const d = find === 'deflator' ? (100 * nominal) / real : deflator;
      const n = find === 'nominal' ? (real * deflator) / 100 : nominal;
      const r = find === 'real' ? (100 * nominal) / deflator : real;
      return [R('GDP deflator', r4(d)), R('Nominal GDP', r4(n)), R('Real GDP', r4(r)), PC('Price rise since base year', d - 100)];
    },
    formula: 'GDP deflator = nominal GDP ÷ real GDP × 100.',
  },
  {
    id: 'gdp-growth-per-capita', group: 'Growth and development', name: 'GDP growth rate and per capita income',
    desc: 'Growth rate of GDP, per capita income in both periods, per capita growth and doubling time by the rule of 70.',
    keywords: 'gdp growth rate, economic growth, per capita income, pci, per capita gdp, rule of 70, doubling time, population growth, class 12 economics, ncert, indian economy',
    inputs: [pos('g1', 'GDP in earlier period', 250), pos('g2', 'GDP in later period', 270), pos('p1', 'Population in earlier period', 140, { help: 'Same unit for both periods' }),
      pos('p2', 'Population in later period', 141.4), int('yrs', 'Years between the periods', 1, { min: 1, max: 200 })],
    compute({ g1, g2, p1, p2, yrs }) {
      const growth = ((g2 / g1) ** (1 / yrs) - 1) * 100;
      const pcGrowth = ((g2 / p2 / (g1 / p1)) ** (1 / yrs) - 1) * 100;
      return [PC('GDP growth rate (per year)', growth), R('Per capita income (earlier)', r4(g1 / p1)), R('Per capita income (later)', r4(g2 / p2)),
        PC('Per capita income growth (per year)', pcGrowth), PC('Population growth (per year)', ((p2 / p1) ** (1 / yrs) - 1) * 100)];
    },
    formula: 'Growth = (GDP₂/GDP₁)^(1/years) − 1. Per capita income = GDP ÷ population. Doubling time ≈ 70 ÷ growth %.',
  },
]);

// ---------- Money, prices & policy ----------

const moneyPolicy = inGroup('Inflation and unemployment', [
  {
    id: 'inflation-rate-cpi', name: 'Inflation rate from CPI',
    desc: 'Inflation rate between two CPI (or WPI) values, annualised over several years, with the real interest rate by Fisher.',
    keywords: 'inflation rate, cpi inflation, consumer price index, wpi, price level, annual inflation, mehngai dar, fisher equation, real interest rate, class 12 economics, bcom',
    inputs: [pos('c1', 'Earlier index value', 180), pos('c2', 'Later index value', 189), num('yrs', 'Years between', 1, { gt: 0, max: 200 }),
      num('i', 'Nominal interest rate (optional)', 7, { unit: '% p.a.', gt: -100, max: 1000, optional: true })],
    compute({ c1, c2, yrs, i }) {
      const ann = ((c2 / c1) ** (1 / yrs) - 1) * 100;
      const rows = [PC('Inflation over the period', (c2 / c1 - 1) * 100), PC('Annual inflation rate', ann), PC('Fall in purchasing power of money', (1 - c1 / c2) * 100)];
      if (i != null) rows.push(PC('Real interest rate (exact Fisher)', ((1 + i / 100) / (1 + ann / 100) - 1) * 100), PC('Real interest rate (approx. i − π)', i - ann));
      return rows;
    },
    formula: 'Inflation = (CPI₂ − CPI₁)/CPI₁ × 100; annual = (CPI₂/CPI₁)^(1/years) − 1.\nFisher: (1 + i) = (1 + r)(1 + π); approx. r ≈ i − π.',
  },
  {
    id: 'price-index-numbers', name: 'Price index numbers (Laspeyres, Paasche, Fisher)',
    desc: 'Weighted price indices — Laspeyres, Paasche, Fisher ideal, Marshall–Edgeworth, Dorbish–Bowley — plus simple indices.',
    keywords: 'index number, price index, laspeyres, paasche, fisher ideal index, marshall edgeworth, dorbish bowley, simple aggregative, price relatives, class 11 statistics for economics, bcom business statistics, ca foundation',
    inputs: [area('rows', 'Item, base price p₀, base quantity q₀, current price p₁, current quantity q₁', 'Rice, 40, 10, 50, 8\nWheat, 30, 15, 36, 15\nMilk, 50, 20, 60, 25\nPulses, 90, 5, 120, 4', 'Item, p0, q0, p1, q1')],
    compute({ rows }) {
      const data = parseRows(rows, { label: 'Item', cols: 4, max: 200 });
      const ix = priceIndices(data.map((x) => x.nums));
      return {
        rows: [R('Laspeyres index', r4(ix.laspeyres)), R('Paasche index', r4(ix.paasche)), R('Fisher ideal index', r4(ix.fisher)), R('Marshall–Edgeworth index', r4(ix.marshall)),
          R('Dorbish–Bowley index', r4(ix.bowley)), R('Simple aggregative index', r4(ix.simpleAggregate)), R('Simple average of price relatives', r4(ix.relatives))],
        table: { head: ['Item', 'p₀q₀', 'p₁q₀', 'p₀q₁', 'p₁q₁'], rows: [...data.map(({ name, nums: [p0, q0, p1, q1] }) => [name, r2(p0 * q0), r2(p1 * q0), r2(p0 * q1), r2(p1 * q1)]),
          ['Total', r2(ix.sums.p0q0), r2(ix.sums.p1q0), r2(ix.sums.p0q1), r2(ix.sums.p1q1)]] },
      };
    },
    formula: 'Laspeyres = Σp₁q₀/Σp₀q₀ × 100; Paasche = Σp₁q₁/Σp₀q₁ × 100; Fisher = √(L × P).\nMarshall–Edgeworth = Σp₁(q₀+q₁)/Σp₀(q₀+q₁) × 100; Dorbish–Bowley = (L + P)/2.',
  },
  {
    id: 'real-wage-index', name: 'Real wage and real income',
    desc: 'Real wage or income at base-year prices using a price index, its change, and the pay needed to keep purchasing power.',
    keywords: 'real wage, real income, nominal wage, deflating, cost of living index, dearness allowance, da, purchasing power, consumer price index, class 11 statistics, bcom',
    inputs: [money('w1', 'Earlier wage / income', 30000, { gt: 0 }), pos('c1', 'Price index then', 120), money('w2', 'Current wage / income', 36000), pos('c2', 'Price index now', 150)],
    compute({ w1, c1, w2, c2 }) {
      const rw1 = (w1 * 100) / c1;
      const rw2 = (w2 * 100) / c2;
      const need = (w1 * c2) / c1;
      return [M('Current real wage (base-year prices)', rw2), M('Earlier real wage', rw1), PC('Change in nominal wage', (w2 / w1 - 1) * 100),
        PC('Change in real wage', (rw2 / rw1 - 1) * 100), M('Wage needed now to keep the same real wage', need), M('Extra allowance needed (DA)', Math.max(0, need - w2))];
    },
    formula: 'Real wage = money wage × 100 ÷ price index. Wage to maintain living standard = earlier wage × (index now ÷ index then).',
  },
  {
    id: 'investment-multiplier', group: 'Multipliers and fiscal policy', name: 'Investment multiplier',
    desc: 'Keynesian investment multiplier from MPC or MPS, the change in income, consumption and saving, and the rounds of spending.',
    keywords: 'investment multiplier, keynesian multiplier, mpc, mps, marginal propensity to consume, marginal propensity to save, k = 1/(1 − mpc), change in income, income determination, class 12 economics, ncert macroeconomics, cbse',
    inputs: [select('by', 'I know', [['mpc', 'MPC'], ['mps', 'MPS']]), num('x', 'Value', 0.8, { min: 0, max: 1 }), amt('di', 'Change in investment ΔI', 1000)],
    compute({ by, x, di }) {
      const mpc = by === 'mpc' ? x : 1 - x;
      if (mpc >= 1) fail('MPC must be less than 1 (MPS more than 0)');
      const k = 1 / (1 - mpc);
      const dy = k * di;
      let cum = 0;
      const rounds = Array.from({ length: 10 }, (_, n) => {
        const inc = di * mpc ** n;
        cum += inc;
        return [n + 1, r2(inc), r2(inc * mpc), r2(cum)];
      });
      return {
        rows: [R('Multiplier k', r4(k)), M('Change in income ΔY', dy), M('Change in consumption ΔC', mpc * dy), M('Change in saving ΔS', (1 - mpc) * dy), R('MPC', r4(mpc)), R('MPS', r4(1 - mpc))],
        table: { head: ['Round', 'Increase in income', 'Induced consumption', 'Cumulative ΔY'], rows: rounds, caption: 'First 10 rounds of income generation' },
      };
    },
    formula: 'k = ΔY/ΔI = 1/(1 − MPC) = 1/MPS. ΔY = k × ΔI; ΔC = MPC × ΔY; ΔS = MPS × ΔY = ΔI.',
  },
  {
    id: 'fiscal-multipliers', group: 'Multipliers and fiscal policy', name: 'Government spending, tax and balanced budget multipliers',
    desc: 'Spending, tax and transfer multipliers (with an optional proportional tax rate) and the total change in income.',
    keywords: 'government spending multiplier, government expenditure multiplier, tax multiplier, balanced budget multiplier, transfer multiplier, fiscal policy, keynesian, mpc, proportional tax, class 12 economics, bcom, mba macroeconomics',
    inputs: [num('mpc', 'MPC', 0.8, { min: 0, lt: 1 }), pct('t', 'Proportional income tax rate', 0), amt('dg', 'Change in government spending ΔG', 100),
      amt('dt', 'Change in lump-sum taxes ΔT', 100), amt('dtr', 'Change in transfer payments ΔTR', 0)],
    compute({ mpc, t, dg, dt, dtr }) {
      const den = 1 - mpc * (1 - t / 100);
      const kg = 1 / den;
      const kt = -mpc / den;
      return [M('Total change in income ΔY', kg * dg + kt * dt - kt * dtr), R('Spending multiplier', r4(kg)), R('Tax multiplier', r4(kt)), R('Transfer multiplier', r4(-kt)),
        R('Balanced budget multiplier (ΔG = ΔT)', r4(kg + kt)), M('Change in income from ΔG', kg * dg), M('Change in income from ΔT', kt * dt)];
    },
    formula: 'kG = 1/(1 − c(1 − t)); kT = −c/(1 − c(1 − t)); kTR = c/(1 − c(1 − t)). With no income tax the balanced budget multiplier = 1.',
  },
  {
    id: 'money-multiplier-credit-creation', group: 'Money and banking', name: 'Money multiplier and credit creation',
    desc: 'Deposit (money) multiplier from the legal reserve ratio, total deposits and credit created, with a round-by-round table.',
    keywords: 'money multiplier, credit creation, deposit multiplier, legal reserve ratio, lrr, crr, slr, cash reserve ratio, commercial banks, high powered money, currency deposit ratio, class 12 economics, ncert macroeconomics, cbse',
    inputs: [money('dep', 'Initial (primary) deposit', 10000, { gt: 0 }), pct('lrr', 'Legal reserve ratio (LRR / CRR)', 20, { gt: 0 }),
      num('cdr', 'Currency–deposit ratio (optional)', 0, { min: 0, max: 100, help: 'Cash the public holds per ₹1 of deposits; 0 for the textbook case' }),
      int('n', 'Rounds to show', 10, { min: 1, max: 100 })],
    compute({ dep, lrr, cdr, n }) {
      const r = lrr / 100;
      const total = dep / r;
      let cum = 0;
      const rows = Array.from({ length: n }, (_, k) => {
        const d = dep * (1 - r) ** k;
        cum += d;
        return [k + 1, r2(d), r2(d * r), r2(d * (1 - r)), r2(cum)];
      });
      return {
        rows: [M('Total deposits created', total), R('Deposit multiplier (1/LRR)', r4(1 / r)), M('Total credit (loans) created', total - dep), M('Total reserves', dep),
          ...(cdr ? [R('Money multiplier with currency drain', r4((1 + cdr) / (cdr + r)))] : [])],
        table: { head: ['Round', 'Deposits', 'Reserves (LRR)', 'Loans', 'Cumulative deposits'], rows },
      };
    },
    formula: 'Money multiplier = 1/LRR; total deposits = initial deposit × 1/LRR; credit created = total deposits − initial deposit.\nWith a currency–deposit ratio cdr: m = (1 + cdr)/(cdr + rdr).',
  },
  {
    id: 'quantity-theory-of-money', group: 'Money and banking', name: 'Quantity theory of money (MV = PY)',
    desc: 'Solve the equation of exchange MV = PY (or MV = PT) for money supply, velocity, price level or real output.',
    keywords: 'quantity theory of money, equation of exchange, mv = py, mv = pt, fisher, velocity of money, money supply, price level, monetarism, bcom, mba',
    inputs: [select('find', 'Find', [['p', 'Price level P'], ['m', 'Money supply M'], ['v', 'Velocity V'], ['y', 'Real output Y']]),
      pos('m', 'Money supply M', 50), pos('v', 'Velocity V', 6), pos('p', 'Price level P', 2), pos('y', 'Real output Y', 150)],
    compute({ find, m, v, p, y }) {
      const val = { m: (p * y) / v, v: (p * y) / m, p: (m * v) / y, y: (m * v) / p }[find];
      const all = { m, v, p, y, [find]: val };
      return [R({ m: 'Money supply M', v: 'Velocity V', p: 'Price level P', y: 'Real output Y' }[find], r4(val)), R('Nominal output PY = MV', r4(all.m * all.v))];
    },
    formula: 'M × V = P × Y. With V and Y constant, prices change in proportion to money supply.',
  },
  {
    id: 'fisher-equation-calculator', group: 'Money and banking', name: 'Fisher equation (real and nominal rates)',
    desc: 'Solve the exact or approximate Fisher equation for nominal interest, real interest or inflation using user-entered rates.',
    keywords: 'fisher equation, fisher effect, real interest rate, nominal interest rate, inflation, exact fisher, approximate fisher, class 12 economics, bcom, mba, Real return after inflation, real return calculator, real return, inflation adjusted return, nominal vs real, purchasing power, mehngai',
    inputs: [select('find', 'Find', [['nominal', 'Nominal interest rate'], ['real', 'Real interest rate'], ['inflation', 'Inflation rate']]),
      num('nominal', 'Nominal interest rate', 8, { unit: '%', min: -99.99, max: 1000 }),
      num('real', 'Real interest rate', 3, { unit: '%', min: -99.99, max: 1000 }),
      num('inflation', 'Inflation rate', 4.8544, { unit: '%', min: -99.99, max: 1000 })],
    compute({ find, nominal, real, inflation }) {
      let n = nominal;
      let r = real;
      let pi = inflation;
      if (find === 'nominal') n = ((1 + r / 100) * (1 + pi / 100) - 1) * 100;
      else if (find === 'real') r = (((1 + n / 100) / (1 + pi / 100)) - 1) * 100;
      else pi = (((1 + n / 100) / (1 + r / 100)) - 1) * 100;
      const approx = n - pi;
      return [PC('Nominal interest rate (exact Fisher)', n), PC('Real interest rate (exact Fisher)', r),
        PC('Inflation rate (exact Fisher)', pi), PC('Real interest rate (approx. i − π)', approx)];
    },
    formula: 'Exact: (1 + i) = (1 + r)(1 + π). Approximation: r ≈ i − π. Rates are entered as percentages and converted to decimals in the exact equation.',
  },
  {
    id: 'government-deficit-measures', group: 'Multipliers and fiscal policy', name: 'Fiscal, revenue and primary deficit',
    desc: 'Revenue, effective revenue, fiscal and primary deficits from government budget receipts and expenditure, with % of GDP.',
    keywords: 'fiscal deficit, revenue deficit, primary deficit, effective revenue deficit, budget deficit, government budget, receipts, expenditure, borrowings, class 12 economics, ncert macroeconomics, cbse, union budget',
    inputs: [money('tax', 'Tax revenue', 2500), money('nontax', 'Non-tax revenue', 400), money('rec', 'Recovery of loans', 30), money('other', 'Other non-debt capital receipts (disinvestment)', 70),
      money('rex', 'Revenue expenditure', 3500), money('cex', 'Capital expenditure', 1000), money('int', 'Interest payments', 1100),
      money('grants', 'Grants for creation of capital assets', 300), money('gdp', 'GDP (optional, for % of GDP)', 30000, { optional: true, gt: 0 })],
    compute({ tax, nontax, rec, other, rex, cex, int: i, grants, gdp }) {
      const rd = rex - tax - nontax;
      const fd = rex + cex - tax - nontax - rec - other;
      const items = [['Revenue deficit', rd], ['Effective revenue deficit', rd - grants], ['Fiscal deficit (borrowing requirement)', fd], ['Primary deficit', fd - i]];
      return {
        rows: [M('Fiscal deficit', fd), M('Revenue deficit', rd), M('Primary deficit', fd - i), M('Effective revenue deficit', rd - grants), M('Total expenditure', rex + cex)],
        table: { head: ['Measure', '₹', ...(gdp ? ['% of GDP'] : [])], rows: items.map(([l, v]) => [l, r2(v), ...(gdp ? [round((v / gdp) * 100, 2)] : [])]) },
      };
    },
    formula: 'Revenue deficit = revenue expenditure − revenue receipts. Fiscal deficit = total expenditure − (revenue receipts + non-debt capital receipts).\nPrimary deficit = fiscal deficit − interest payments. Effective revenue deficit = revenue deficit − grants for capital assets.',
    note: 'A negative value means a surplus.',
  },
  {
    id: 'unemployment-rate-lfpr', name: 'Unemployment rate and labour force participation',
    desc: 'Unemployment rate, labour force participation rate and worker population ratio from employed, unemployed and population.',
    keywords: 'unemployment rate, labour force participation rate, lfpr, worker population ratio, wpr, labour force, plfs, employment, class 12 indian economy, ncert, bcom',
    inputs: [num('e', 'Employed', 4800, { min: 0, max: BIG }), num('u', 'Unemployed', 200, { min: 0, max: BIG }), num('pop', 'Working-age population (optional)', 9000, { gt: 0, max: BIG, optional: true })],
    compute({ e, u, pop }) {
      const lf = e + u;
      if (!(lf > 0)) fail('Labour force (employed + unemployed) must be more than zero');
      if (pop != null && pop < lf) fail('Population must be at least the labour force');
      return [PC('Unemployment rate', (u / lf) * 100), R('Labour force', lf), ...(pop != null ? [PC('Labour force participation rate', (lf / pop) * 100), PC('Worker population ratio', (e / pop) * 100),
        R('Outside the labour force', pop - lf)] : [])];
    },
    formula: 'Labour force = employed + unemployed. Unemployment rate = unemployed/labour force; LFPR = labour force/population; WPR = employed/population.',
  },
  {
    id: 'okuns-law-output-gap', name: 'Okun\'s law output gap',
    desc: 'Output gap and estimated actual GDP from cyclical unemployment using Okun\'s law.',
    keywords: 'okun\'s law, okuns law, output gap, cyclical unemployment, natural rate of unemployment, potential gdp, recession, macroeconomics, mba, bcom',
    inputs: [pos('pot', 'Potential GDP', 300), pct('u', 'Actual unemployment rate', 7), pct('un', 'Natural rate of unemployment', 5), num('beta', 'Okun coefficient', 2, { gt: 0, max: 10 })],
    compute({ pot, u, un, beta }) {
      const gap = -beta * (u - un);
      return [PC('Output gap', gap), R('Estimated actual GDP', r4(pot * (1 + gap / 100))), R('Output above (+) / below (−) potential', r4((pot * gap) / 100)), PC('Cyclical unemployment', u - un)];
    },
    formula: 'Output gap % = (Y − Y*)/Y* × 100 = −β × (u − u*). β ≈ 2 is the textbook value.',
  },
]);

// ---------- Development & international ----------

const development = inGroup('International economics', [
  {
    id: 'gini-coefficient-lorenz', group: 'Growth and development', name: 'Gini coefficient and Lorenz curve',
    desc: 'Gini coefficient of income inequality with a Lorenz curve table, from individual incomes or group (e.g. quintile) income shares.',
    keywords: 'gini coefficient, gini index, lorenz curve, income inequality, quintile, decile, income distribution, inequality measure, class 12 indian economy, development economics, bcom, mba',
    inputs: [select('mode', 'Data', [['shares', 'Income shares of equal-size groups (e.g. quintiles)'], ['list', 'Individual incomes']]),
      area('xs', 'Values', '8, 12, 16, 22, 42', '8, 12, 16, 22, 42')],
    compute({ mode, xs }) {
      const v = list(xs, 'Values', { min: 2, max: 2000 });
      const { gini, lorenz } = mode === 'list' ? giniFromList(v) : giniFromShares(v);
      const step = Math.ceil(lorenz.length / 100);
      const pick = lorenz.filter((_, i) => i % step === step - 1 || i === lorenz.length - 1);
      return {
        rows: [R('Gini coefficient', r4(gini)), PC('Gini index', gini * 100), PC('Income share of the top group / person', (1 - lorenz[lorenz.length - 2][1]) * 100),
          S('Interpretation', gini < 0.3 ? 'Low inequality' : gini < 0.4 ? 'Moderate inequality' : gini < 0.5 ? 'High inequality' : 'Very high inequality')],
        table: { head: ['Cumulative % of population', 'Cumulative % of income', 'Line of equality %'], rows: [[0, 0, 0], ...pick.map(([x, y]) => [round(x * 100, 2), round(y * 100, 2), round(x * 100, 2)])] },
      };
    },
    formula: 'Individual incomes (sorted): G = 2Σ i·xᵢ / (n Σxᵢ) − (n + 1)/n.\nGroup shares: G = 1 − Σ (Xₖ − Xₖ₋₁)(Yₖ + Yₖ₋₁), with X, Y cumulative population and income shares.',
    note: 'Group shares give a lower bound because inequality within each group is ignored.',
  },
  
  {
    id: 'ppp-exchange-rate', name: 'Purchasing power parity exchange rate',
    desc: 'PPP exchange rate from the price of the same basket in two countries, and how far the market rate over- or under-values the currency.',
    keywords: 'purchasing power parity, ppp, ppp exchange rate, big mac index, real exchange rate, undervalued rupee, overvalued, international economics, bcom, mba',
    inputs: [pos('ph', 'Basket price at home', 450, { unit: '₹' }), pos('pf', 'Same basket abroad (foreign currency)', 5.5),
      pos('e', 'Market exchange rate (home currency per foreign unit)', 84)],
    compute({ ph, pf, e }) {
      const ppp = ph / pf;
      const val = (ppp / e - 1) * 100;
      return [R('PPP exchange rate (home per foreign)', r4(ppp)), PC(val < 0 ? 'Home currency undervalued by' : 'Home currency overvalued by', Math.abs(val)),
        R('Real exchange rate (e × P* / P)', r4((e * pf) / ph)), R('Basket abroad in home currency', r4(pf * e), 'num', '₹')];
    },
    formula: 'PPP rate = P_home ÷ P_foreign. Valuation = PPP/market − 1 (negative = home currency undervalued). Real exchange rate = e·P*/P.',
  },
  {
    id: 'terms-of-trade', name: 'Terms of trade',
    desc: 'Net barter and income terms of trade from export and import price indices, with the change from a previous period.',
    keywords: 'terms of trade, tot, net barter terms of trade, income terms of trade, export price index, import price index, international trade, bcom, mba',
    inputs: [pos('px', 'Export price index', 120), pos('pm', 'Import price index', 110), num('qx', 'Export volume index (optional)', 105, { gt: 0, max: BIG, optional: true }),
      num('prev', 'Previous terms of trade (optional)', 100, { gt: 0, max: BIG, optional: true })],
    compute({ px, pm, qx, prev }) {
      const tot = (px / pm) * 100;
      return [R('Net barter terms of trade', r4(tot)), ...(qx != null ? [R('Income terms of trade', r4((px / pm) * qx))] : []),
        ...(prev != null ? [PC('Change since previous period', (tot / prev - 1) * 100), S('Verdict', tot > prev ? 'Improved (favourable)' : tot < prev ? 'Deteriorated (unfavourable)' : 'Unchanged')] : [])];
    },
    formula: 'Net barter ToT = (Px / Pm) × 100. Income ToT = (Px / Pm) × Qx.',
  },
  {
    id: 'bop-current-account', name: 'Balance of payments current account',
    desc: 'Trade balance, net invisibles and current account balance from goods, services, income and transfers, with % of GDP.',
    keywords: 'balance of payments, bop, current account deficit, cad, current account balance, balance of trade, trade deficit, invisibles, remittances, class 12 economics, ncert macroeconomics, cbse',
    inputs: [money('xg', 'Exports of goods', 450), money('mg', 'Imports of goods', 700), money('xs', 'Exports of services', 340), money('ms', 'Imports of services', 180),
      amt('inc', 'Net primary income (investment income, wages)', -45), amt('tr', 'Net secondary income (transfers, remittances)', 105), money('gdp', 'GDP (optional)', 3900, { optional: true, gt: 0 })],
    compute({ xg, mg, xs, ms, inc, tr, gdp }) {
      const tb = xg - mg;
      const inv = xs - ms + inc + tr;
      const ca = tb + inv;
      return {
        rows: [R(ca >= 0 ? 'Current account surplus' : 'Current account deficit', r4(Math.abs(ca))), R('Balance of trade (goods)', r4(tb)), R('Net invisibles', r4(inv)),
          R('Net services', r4(xs - ms)), ...(gdp ? [PC('Current account balance, % of GDP', (ca / gdp) * 100)] : [])],
        table: { head: ['Item', 'Credit', 'Debit', 'Net'], rows: [['Goods', xg, mg, r4(tb)], ['Services', xs, ms, r4(xs - ms)], ['Primary income', '', '', r4(inc)], ['Secondary income', '', '', r4(tr)], ['Current account', '', '', r4(ca)]] },
      };
    },
    formula: 'Trade balance = goods exports − goods imports. Invisibles = net services + net primary income + net transfers.\nCurrent account balance = trade balance + net invisibles.',
  },
  {
    id: 'comparative-advantage', name: 'Comparative advantage',
    desc: 'Opportunity costs, absolute and comparative advantage, specialisation and the range of mutually beneficial terms of trade.',
    keywords: 'comparative advantage, absolute advantage, opportunity cost, ricardo, specialisation, gains from trade, terms of trade range, international trade, bcom, mba',
    inputs: [select('mode', 'Figures are', [['labour', 'Labour hours needed per unit'], ['output', 'Output per worker (or per hour)']]),
      text('na', 'Country A name', 'England'), text('nb', 'Country B name', 'Portugal'), text('gx', 'Good X name', 'Cloth'), text('gy', 'Good Y name', 'Wine'),
      pos('ax', 'A: good X', 100), pos('ay', 'A: good Y', 120), pos('bx', 'B: good X', 90), pos('by', 'B: good Y', 80)],
    compute({ mode, na, nb, gx, gy, ax, ay, bx, by }) {
      const [A, B, X, Y] = [shortName(na, 'Country A'), shortName(nb, 'Country B'), shortName(gx, 'Good X'), shortName(gy, 'Good Y')];
      // Opportunity cost of one unit of X, in units of Y.
      const ocA = mode === 'labour' ? ax / ay : ay / ax;
      const ocB = mode === 'labour' ? bx / by : by / bx;
      const abs = (a, b) => (a === b ? 'Neither' : (mode === 'labour' ? a < b : a > b) ? A : B);
      const table = { head: ['Country', `Opportunity cost of 1 ${X} (in ${Y})`, `Opportunity cost of 1 ${Y} (in ${X})`],
        rows: [[A, r4(ocA), r4(1 / ocA)], [B, r4(ocB), r4(1 / ocB)]] };
      const absRows = [S(`Absolute advantage in ${X}`, abs(ax, bx)), S(`Absolute advantage in ${Y}`, abs(ay, by))];
      if (Math.abs(ocA - ocB) <= 1e-12 * Math.max(ocA, ocB)) return { rows: [S('Comparative advantage', 'None: equal opportunity costs, so no gains from trade'), ...absRows], table };
      const [sx, sy] = ocA < ocB ? [A, B] : [B, A];
      return {
        rows: [S('Specialisation', `${sx} → ${X}; ${sy} → ${Y}`), ...absRows,
          S(`Beneficial terms of trade (${Y} per ${X})`, `between ${r4(Math.min(ocA, ocB))} and ${r4(Math.max(ocA, ocB))}`)],
        table,
      };
    },
    formula: 'Opportunity cost of X = Y given up per X (labour figures: hours for X ÷ hours for Y; output figures: Y output ÷ X output).\nA country specialises in the good with the lower opportunity cost; trade benefits both when the price lies between the two opportunity costs.',
  },
  {
    id: 'herfindahl-hirschman-index', group: 'Market structures', name: 'Herfindahl–Hirschman index (HHI)',
    desc: 'Market concentration (HHI) and concentration ratio CR4 from market shares or firm sales, with an antitrust-style verdict.',
    keywords: 'herfindahl hirschman index, hhi, herfindahl index, market concentration, concentration ratio, cr4, oligopoly, monopoly power, competition commission, merger, industrial organisation, mba',
    inputs: [select('mode', 'Values are', [['pct', 'Market shares in %'], ['sales', 'Sales (or any size measure) of each firm']]), area('xs', 'Values', '30, 25, 20, 15, 10', '30, 25, 20, …')],
    compute({ mode, xs }) {
      const v = list(xs, 'Values', { max: 1000 });
      if (v.some((x) => x < 0)) fail('Values must not be negative');
      const total = sum(v);
      if (!(total > 0)) fail('Enter at least one positive value');
      if (mode === 'pct' && total > 100.5) fail(`Market shares add up to ${round(total, 2)}%; they cannot exceed 100%`);
      const s = (mode === 'pct' ? v : v.map((x) => (x / total) * 100)).sort((a, b) => b - a);
      const hhi = sum(s.map((x) => x * x));
      const n = s.length;
      return {
        rows: [R('HHI', round(hhi, 2)), S('Market structure', hhi < 1500 ? 'Unconcentrated (< 1500)' : hhi <= 2500 ? 'Moderately concentrated (1500–2500)' : 'Highly concentrated (> 2500)'),
          PC('Four-firm concentration ratio (CR4)', sum(s.slice(0, 4))), R('Equivalent number of equal-sized firms', round(10000 / hhi, 2)),
          ...(n > 1 && mode === 'sales' ? [R('Normalised HHI (0–1)', r4((hhi / 10000 - 1 / n) / (1 - 1 / n)))] : [])],
        table: { head: ['Rank', 'Share %', 'Share²'], rows: s.slice(0, 200).map((x, i) => [i + 1, round(x, 4), round(x * x, 4)]) },
      };
    },
    formula: 'HHI = Σ sᵢ² with shares in % (0 to 10 000). CR4 = sum of the four largest shares.',
    note: 'Thresholds follow the 2010 US Horizontal Merger Guidelines; competition authorities use different cut-offs.',
  },
]);

export default guarded([...demandSupply, ...production, ...nationalIncome, ...moneyPolicy, ...development]);
