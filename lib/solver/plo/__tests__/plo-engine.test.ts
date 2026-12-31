import { describe, it, expect } from "vitest";
import ploModule from "@/lib/solver/plo/plo-engine.js";
import makeHoldem from "@/lib/solver/engine/solver-engine.js";

const { makePloEngine, eval5, ploStrength, allHands, sampleRange, handId } = ploModule as any;
const c = (s: string) => "23456789TJQKA".indexOf(s[0]) * 4 + "cdhs".indexOf(s[1]);
const cs = (t: string) => t.split(" ").map(c);
function rng(seed: number) { let s = seed >>> 0; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32); }
const rank = (t: string) => eval5(...(cs(t) as [number, number, number, number, number]));

describe("5-card evaluator", () => {
  it("orders the hand categories", () => {
    const order = ["Ah Kd 9c 5s 2d", "Ah Ad 9c 5s 2d", "Ah Ad 9c 9s 2d", "Ah Ad Ac 5s 2d", "5h 4d 3c 2s Ad", "Ah 8h 6h 4h 2h", "Ah Ad Ac 5s 5d", "Ah Ad Ac As 2d", "5h 4h 3h 2h Ah"].map(rank);
    for (let i = 1; i < order.length; i++) expect(order[i]).toBeGreaterThan(order[i - 1]);
  });
  it("wheel is the lowest straight, broadway the highest, kickers decide", () => {
    expect(rank("Ah 2d 3c 4s 5d")).toBeLessThan(rank("2h 3d 4c 5s 6d"));
    expect(rank("Th Jd Qc Ks Ad")).toBeGreaterThan(rank("9h Td Jc Qs Kd"));
    expect(rank("Ah Ad Kc 5s 2d")).toBeGreaterThan(rank("Ah Ad Qc 5s 2d"));
    expect(rank("Ah Ad Ac 5s 2d")).toBe(rank("Ac Ad Ah 2s 5d"));
  });
  it("agrees with the Hold'em engine's 7-card evaluator on who wins (best of 21 five-card hands)", () => {
    const hold = (makeHoldem as any)();
    const r = rng(7);
    const best7 = (cards: number[]) => { let b = -1; for (let a = 0; a < 7; a++) for (let d = a + 1; d < 7; d++) { const k = cards.filter((_, i) => i !== a && i !== d); b = Math.max(b, eval5(k[0], k[1], k[2], k[3], k[4])); } return b; };
    for (let n = 0; n < 1500; n++) {
      const deck = Array.from({ length: 52 }, (_, i) => i);
      for (let i = 51; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [deck[i], deck[j]] = [deck[j], deck[i]]; }
      const board = deck.slice(0, 5), A = [...deck.slice(5, 7), ...board], B = [...deck.slice(7, 9), ...board];
      expect(Math.sign(best7(A) - best7(B))).toBe(Math.sign(hold.eval7(A) - hold.eval7(B)));
    }
  });
});

describe("Omaha rule: exactly two hole cards and three board cards", () => {
  const board = cs("Ah Kh Qh 2c 3d");
  it("one heart in hand does not make a flush", () => {
    const oneHeart = ploStrength(cs("9h 4s 5s 7c"), board);
    const twoHearts = ploStrength(cs("9h 4h 5s 7c"), board);
    expect(oneHeart).toBeLessThan(5 * 371293); // below flush
    expect(twoHearts).toBeGreaterThanOrEqual(5 * 371293);
  });
  it("cannot play the board", () => {
    const b = cs("Ah Kd Qc Js Td"); // broadway on board
    expect(ploStrength(cs("2c 3c 4d 5d"), b)).toBeLessThan(4 * 371293); // no straight without hole help
    expect(ploStrength(cs("Ac Kc 4d 5d"), b)).toBeGreaterThanOrEqual(4 * 371293);
  });
  it("hand ids are unique and dense", () => {
    const board5 = cs("Qh 8d 5c 2s 7c");
    const ids = new Set(allHands(board5).map((h: number[]) => handId(...(h as [number, number, number, number]))));
    expect(ids.size).toBe(178365); // C(47,4)
  });
});

/** Slow, obviously-correct re-implementation of the game value and exploitability. */
function naive(G: any) {
  const { P } = G;
  const share = (p: number, i: number, q: number, j: number) => { for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) if (P[p].cards[i * 4 + a] === P[q].cards[j * 4 + b]) return true; return false; };
  const sig = (node: any, n: number) => { const A = node.acts.length, o: number[][] = []; for (let a = 0; a < A; a++) o.push(new Array(n).fill(0)); for (let h = 0; h < n; h++) { let t = 0; for (let a = 0; a < A; a++) t += node.S[a * n + h]; for (let a = 0; a < A; a++) o[a][h] = t > 1e-12 ? node.S[a * n + h] / t : 1 / A; } return o; };
  function val(node: any, p: number, opp: number[], br: boolean): number[] {
    const n = P[p].n, o = 1 - p, out = new Array(n).fill(0);
    if (node.t === 's' || node.t === 'f') {
      for (let i = 0; i < n; i++) for (let j = 0; j < P[o].n; j++) {
        if (share(p, i, o, j)) continue;
        let pay: number;
        if (node.t === 's') { const si = P[p].str[i], sj = P[o].str[j]; pay = si === sj ? 0 : si > sj ? G.P0 / 2 + node.inv[o] : -(G.P0 / 2 + node.inv[p]); }
        else pay = node.folder === p ? -(G.P0 / 2 + node.inv[p]) : G.P0 / 2 + node.inv[o];
        out[i] += opp[j] * pay;
      }
      return out;
    }
    const A = node.acts.length;
    if (node.p === p) {
      const s = sig(node, n), vs = node.kids.map((k: any) => val(k, p, opp, br));
      for (let h = 0; h < n; h++) { if (br) out[h] = Math.max(...vs.map((v: number[]) => v[h])); else for (let a = 0; a < A; a++) out[h] += s[a][h] * vs[a][h]; }
      return out;
    }
    const s = sig(node, P[o].n);
    for (let a = 0; a < A; a++) { const v = val(node.kids[a], p, opp.map((x, j) => x * s[a][j]), br); for (let h = 0; h < n; h++) out[h] += v[h]; }
    return out;
  }
  const dot = (w: Float64Array, v: number[]) => v.reduce((t, x, i) => t + w[i] * x, 0);
  const v0 = dot(P[0].w, val(G.root, 0, Array.from(P[1].w), false));
  const b0 = dot(P[0].w, val(G.root, 0, Array.from(P[1].w), true));
  const b1 = dot(P[1].w, val(G.root, 1, Array.from(P[0].w), true));
  let Z = 0; for (let i = 0; i < P[0].n; i++) for (let j = 0; j < P[1].n; j++) if (!share(0, i, 1, j)) Z += P[0].w[i] * P[1].w[j];
  return { expl: ((b0 + b1) / 2 / Z / G.P0) * 100, ev0: v0 / Z };
}

describe("fast card removal matches brute force", () => {
  function randomRange(board: number[], n: number, seed: number) {
    const r = rng(seed), hands = allHands(board);
    // include overlapping and identical hands across both players, plus uneven weights
    const out = [];
    for (let i = 0; i < n; i++) out.push({ cards: hands[Math.floor(r() * hands.length)], w: 0.1 + 0.9 * r() });
    return out;
  }
  for (const [name, boardText] of [["dry", "Qh 8d 5c 2s 7c"], ["paired", "Kd 9s 4h 9c 2d"], ["four to a flush", "Ah Kh 7h 2h 9c"]] as const) {
    it(`${name} board: exploitability and EV equal the slow version, before and after training`, () => {
      const board = cs(boardText), E = makePloEngine();
      const a = randomRange(board, 70, 11), b = randomRange(board, 70, 12);
      b.push(a[0], a[1]); // identical hands in both ranges
      E.start({ board, pot: 10, stack: 40, ranges: [a, b] });
      const check = () => { const q = E.quality(), n = naive(E.game()); expect(q.expl).toBeCloseTo(n.expl, 6); expect(q.ev[0]).toBeCloseTo(n.ev0, 6); expect(Math.abs(q.zeroSum)).toBeLessThan(1e-9); };
      check();
      for (let i = 0; i < 40; i++) E.iterate();
      check();
    });
  }
});

describe("solving", () => {
  it("converges close to equilibrium on a small spot", () => {
    const board = cs("Qh 8d 5c 2s 7c"), E = makePloEngine();
    E.start({ board, pot: 12, stack: 100, ranges: [sampleRange(board, 0.01, 1), sampleRange(board, 0.01, 2)] });
    for (let i = 0; i < 300; i++) E.iterate();
    expect(E.quality().expl).toBeLessThan(0.5);
  });
  it("refuses a spot that would not fit the memory cap", () => {
    const board = cs("Qh 8d 5c 2s 7c"), E = makePloEngine();
    expect(() => E.start({ board, pot: 12, stack: 100, memLimitBytes: 1e6, ranges: [sampleRange(board, 0.05, 1), sampleRange(board, 0.05, 2)] })).toThrow(/too big/);
  });
  it("is river only", () => {
    expect(() => makePloEngine().start({ board: cs("Qh 8d 5c 2s"), pot: 12, stack: 100, ranges: [[], []] })).toThrow(/river/);
  });
});
