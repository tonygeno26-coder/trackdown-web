// Engine tests: known answers, exploitability convergence, memory cap. Run with: npm test
// @ts-nocheck
import { test } from 'vitest';
import assert from 'node:assert/strict';
import make from '../engine/solver-engine.js';
const c = s => '23456789TJQKA'.indexOf(s[0]) * 4 + 'cdhs'.indexOf(s[1]), cs = s => s.match(/../g).map(c);
const id = s => { const [a, b] = cs(s).sort((x, y) => x - y); return b * (b - 1) / 2 + a; };
const range = (...hands) => { const w = new Float32Array(1326); hands.forEach(h => w[id(h)] = 1); return w; };
const where = (E, f) => Float32Array.from(E.CARDS, ([a, b]) => f(a >> 2, b >> 2, (a & 3) === (b & 3)) ? 1 : 0);
const base = { pot: 100, stack: 100, betT: [50], betR: [100], raise: [100], maxRaises: 1, allin: false, rakePct: 0, rakeCap: 0 };
const near = (x, y, tol, m) => assert.ok(Math.abs(x - y) <= tol, `${m}: got ${x}, want ${y} +/- ${tol}`);
const wide = E => where(E, (a, b, s) => a === b || a + b >= 17 || (s && b - a < 3));

test('hand categories rank in the right order', () => {
  const E = make(), v = ['2c4d6h8sTcQdKh','2c2d6h8sTcQdKh','2c2d6h6sTcQdKh','2c2d2h6sTcQdKh','2cAd3h4s5cQdKh','2h6h8hThKhQdKc','2c2d2h6s6cQdKh','2c2d2h2sTcQdKh','2h3h4h5h6hQdKc'].map(x => E.eval7(cs(x)));
  v.forEach((x, i) => i && assert.ok(x > v[i - 1], 'category ' + i));
  assert.ok(E.eval7(cs('Ac2d3h4s5cQdKh')) < E.eval7(cs('2d3h4s5c6cQdKh')), 'wheel is the lowest straight');
});
test('turn equity equals a brute-force count of every river', () => {
  const E = make(), B = cs('Ks9h4d2c'), me = cs('AhKd'); let w = 0, n = 0;
  for (const h of ['JhTh', 'AdAc']) for (let r = 0; r < 52; r++) { if ([...B, ...me, ...cs(h)].includes(r)) continue; const x = E.eval7([...B, r, ...me]), y = E.eval7([...B, r, ...cs(h)]); w += x > y ? 1 : x === y ? .5 : 0; n++; }
  E.start({ ...base, board: B, ranges: [range('AhKd'), range('JhTh', 'AdAc')] }); E.iterate();
  near(E.view([]).side[0].avgEq, w / n, 1e-6, 'equity');
});
test('nuts-or-air river, pot-size bet: 1 bluff per 2 value bets, call half', () => {
  const E = make(), air = ['QcJc', 'QdJd', 'QhJh', 'QsJs', 'QcJd', 'QdJc'];
  E.start({ ...base, maxRaises: 0, board: cs('2c2d7h8sKc'), ranges: [range('KdKh', 'KdKs', 'KhKs', ...air), where(E, (a, b) => a === 12 && b === 12)] });
  for (let i = 0; i < 1000; i++) E.iterate();
  const s = E.view([]).side[0], q = E.quality(); let val = 0, bl = 0; s.id.forEach((h, i) => { if (E.CARDS[h][0] >> 2 === 11) val += s.strat[1][i]; else bl += s.strat[1][i]; });
  near(val, 3, .02, 'value combos bet'); near(bl, 1.5, .05, 'bluff combos bet'); near(E.view([1]).side[1].freq[1], .5, .02, 'call frequency'); near(q.ev[0], 50, .3, 'OOP EV');
});
for (const [name, board, marks, goal] of [['river', 'Qh8d5c2s7c', [10, 50, 200, 1000], .05], ['turn', 'Ks9h4d2c', [10, 40, 160], .5]])
  test(name + ' exploitability falls toward zero and EVs sum to the pot', () => {
    const E = make(), w = wide(E), seen = []; E.start({ ...base, stack: 300, board: cs(board), ranges: [w, w] });
    for (const m of marks) { while (E.game().iter < m) E.iterate(); const q = E.quality(); seen.push(q.expl); assert.ok(q.expl > -1e-6); near(q.ev[0] + q.ev[1], 100, 1e-3, 'EV sum'); }
    console.log(name, 'exploitability % of pot at', marks.join('/'), 'iterations:', seen.map(x => x.toFixed(3)).join(' > '));
    seen.forEach((x, i) => i && assert.ok(x < seen[i - 1], 'should fall')); assert.ok(seen.at(-1) < goal, 'final ' + seen.at(-1));
  });
test('rake comes out of the players\' EVs', () => {
  const E = make(), w = wide(E); E.start({ ...base, rakePct: 5, rakeCap: 4, board: cs('Qh8d5c2s7c'), ranges: [w, w] }); for (let i = 0; i < 100; i++) E.iterate();
  const q = E.quality(); near(q.ev[0] + q.ev[1], 96, 1e-3, 'EV sum after a capped rake');
});

test('a tree bigger than the memory cap is refused with a readable error', () => {
  const E = make(), w = wide(E);
  assert.throws(
    () => E.start({ ...base, stack: 300, board: cs('Ks9h4d2c'), ranges: [w, w], memLimitBytes: 1e6 }),
    /too big/,
  );
});
test('the default cap is phone-safe, not the old 1.6 GB desktop limit', () => {
  const E = make(), full = new Float32Array(1326).fill(1);
  // many bet sizes and raises on a turn with every hand blows past 150 MB
  assert.throws(
    () => E.start({ ...base, pot: 12, stack: 100, betT: [25, 50, 75, 125], betR: [50, 100], raise: [50, 100], maxRaises: 3, allin: true, board: cs('Ks9h4d2c'), ranges: [full, full] }),
    /too big/,
  );
});
