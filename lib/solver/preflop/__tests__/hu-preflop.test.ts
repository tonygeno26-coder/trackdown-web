import { describe, it, expect, beforeAll } from "vitest";
import { EQUITY, compatCounts, solvePreflop, handsDoing, type PreflopSolution } from "@/lib/solver/preflop/hu-preflop";
import { CELLS } from "@/lib/solver/spot";

const R = "AKQJT98765432";
const cell = (n: string) => { const a = R.indexOf(n[0]), b = R.indexOf(n[1]); if (a === b) return a * 13 + a; const hi = Math.min(a, b), lo = Math.max(a, b); return n[2] === "s" ? hi * 13 + lo : lo * 13 + hi; };

describe("equity table (Monte Carlo, 20000 samples per pair)", () => {
  it.each([["AA", "KK", 0.82], ["AKs", "QQ", 0.46], ["72o", "AA", 0.12], ["AKo", "22", 0.47], ["JTs", "AKo", 0.40]] as const)("%s vs %s is about %s", (a, b, e) => {
    expect(Math.abs(EQUITY[cell(a)][cell(b)] - e)).toBeLessThan(0.015);
  });
  it("is symmetric and 50% for identical classes", () => {
    for (let i = 0; i < CELLS; i++) { expect(Math.abs(EQUITY[i][i] - 0.5)).toBeLessThan(0.02); for (let j = 0; j < CELLS; j++) expect(Math.abs(EQUITY[i][j] + EQUITY[j][i] - 1)).toBeLessThan(0.02); }
  });
});

describe("card removal counts", () => {
  const N = compatCounts();
  it("counts exact combo pairs", () => {
    expect(N[cell("AA") * CELLS + cell("AA")]).toBe(6);
    expect(N[cell("AA") * CELLS + cell("KK")]).toBe(36);
    expect(N[cell("AKs") * CELLS + cell("AKs")]).toBe(12);
    let total = 0; for (const v of N) total += v;
    expect(total).toBe(1326 * 1225); // each combo against the 1225 combos that avoid its two cards
  });
});

describe("the solved game (default 100 bb, 300 iterations)", () => {
  let sol: PreflopSolution, hi: PreflopSolution, lo: PreflopSolution;
  beforeAll(() => { sol = solvePreflop({}, 300); lo = solvePreflop({ positionBonus: 0 }, 300); hi = solvePreflop({ positionBonus: 0.1 }, 300); }, 120000);
  const share = (s: PreflopSolution, path: number[], kind: string) => s.frequencies(path)!.filter((x) => x.act.k === kind).reduce((t, x) => t + x.freq, 0);

  it("is zero-sum and close to equilibrium of its own model", () => {
    expect(Math.abs(sol.value[0] + sol.value[1])).toBeLessThan(1e-9);
    expect(sol.exploitability).toBeLessThan(0.02);
  }, 120000);
  it("never folds aces and folds weak hands more than strong ones", () => {
    const aa = cell("AA"), junk = cell("72o");
    const s = sol.strategy([])!, b = sol.strategy([2])!;
    expect(s.probs[0][aa]).toBeLessThan(0.01);
    expect(b.probs[0][aa]).toBeLessThan(0.01);
    expect(s.probs[0][junk]).toBeGreaterThan(s.probs[0][cell("AKs")]);
    expect(b.probs[0][junk]).toBeGreaterThan(b.probs[0][cell("QJs")]);
  });
  it("3-bets its best hands", () => {
    expect(handsDoing(sol, [2], 2, 0.5)).toEqual(expect.arrayContaining(["AA", "KK"]));
  });
  it("action frequencies add up to one", () => {
    for (const p of [[], [2], [1]]) expect(sol.frequencies(p)!.reduce((t, x) => t + x.freq, 0)).toBeCloseTo(1, 9);
  });
  it("answers depend strongly on the position-bonus guess (documents the model's limit)", () => {
    // a bigger bonus for the small blind means it opens wider and the big blind folds more
    expect(share(hi, [], "fold")).toBeLessThan(share(lo, [], "fold"));
    expect(share(hi, [2], "fold")).toBeGreaterThan(share(lo, [2], "fold") + 0.1);
  });
});

describe("push or fold at 10 bb", () => {
  it("shoves aces and folds the worst hands from the small blind", () => {
    const s = solvePreflop({ stack: 10, ladder: [], limp: false, allIn: true, positionBonus: 0 }, 400);
    const r = s.strategy([])!;
    expect(r.acts.map((a) => a.k)).toEqual(["fold", "allin"]);
    expect(r.probs[1][cell("AA")]).toBeGreaterThan(0.99);
    expect(r.probs[0][cell("72o")]).toBeGreaterThan(0.5);
    expect(s.exploitability).toBeLessThan(0.02);
  }, 120000);
});
