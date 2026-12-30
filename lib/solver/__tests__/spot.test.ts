import { describe, it, expect } from "vitest";
import {
  CELLS, GRID, cellCombos, cellName, comboCards, comboCell, expandRange, presetWeights, weightedCombos,
  rangePercent, defaultSetup, setupProblem, buildConfig, cellMixes, cardId, cardText, cardLabel, EXAMPLE_SPOTS,
  boardFromText, mixGradient, type EngineView,
} from "@/lib/solver/spot";
import makeEngine from "@/lib/solver/engine/solver-engine.js";

describe("cards and combos", () => {
  it("round-trips card ids", () => {
    expect(cardText(cardId("A", "s"))).toBe("As");
    expect(cardLabel(cardId("T", "h"))).toBe("10♥");
    expect(cardId("2", "c")).toBe(0);
  });
  it("combo id decodes to two distinct cards in the engine's convention", () => {
    for (let high = 1; high < 52; high++) for (let low = 0; low < high; low++) {
      const combo = (high * (high - 1)) / 2 + low;
      expect(comboCards(combo)).toEqual([high, low]);
    }
  });
});

describe("169-hand grid", () => {
  it("maps all 1326 combos into cells with the right combo counts", () => {
    const counts = new Array(CELLS).fill(0);
    for (let c = 0; c < 1326; c++) counts[comboCell(c)]++;
    for (let i = 0; i < GRID; i++) for (let j = 0; j < GRID; j++) expect(counts[i * GRID + j]).toBe(cellCombos(i, j));
    expect(counts.reduce((a, b) => a + b, 0)).toBe(1326);
  });
  it("names cells like a normal range chart", () => {
    expect(cellName(0, 0)).toBe("AA");
    expect(cellName(0, 1)).toBe("AKs");
    expect(cellName(1, 0)).toBe("AKo");
    const as = cardId("A", "s"), ks = cardId("K", "s"), kd = cardId("K", "d");
    const combo = (a: number, b: number) => { const h = Math.max(a, b), l = Math.min(a, b); return (h * (h - 1)) / 2 + l; };
    expect(comboCell(combo(as, ks))).toBe(0 * GRID + 1);
    expect(comboCell(combo(as, kd))).toBe(1 * GRID + 0);
  });
});

describe("ranges", () => {
  it("presets grow with the percentage and roughly match it", () => {
    const sizes = [0.1, 0.25, 0.5, 1].map((p) => weightedCombos(presetWeights(p)));
    expect(sizes).toEqual([...sizes].sort((a, b) => a - b));
    expect(rangePercent(presetWeights(1))).toBe(1);
    expect(rangePercent(presetWeights(0.25))).toBeGreaterThan(0.2);
    expect(rangePercent(presetWeights(0.25))).toBeLessThan(0.32);
  });
  it("expands cell weights to 1326 combos", () => {
    const r = expandRange(presetWeights(1));
    expect(r.length).toBe(1326);
    expect(Array.from(r).every((x) => x === 1)).toBe(true);
    expect(Array.from(expandRange(presetWeights(0))).every((x) => x === 0)).toBe(true);
  });
});

describe("setup validation", () => {
  it("accepts the default and rejects bad boards and empty ranges", () => {
    expect(setupProblem(defaultSetup())).toBeNull();
    expect(setupProblem({ ...defaultSetup(), board: boardFromText(["Qh", "8d", "5c", "2s"]) })).toMatch(/five/);
    expect(setupProblem({ ...defaultSetup(), board: boardFromText(["Qh", "Qh", "5c", "2s", "7c"]) })).toMatch(/once/);
    expect(setupProblem({ ...defaultSetup(), ip: presetWeights(0) })).toMatch(/at least one hand/);
  });
});

describe("solving a real example through the same code the screen uses", () => {
  for (const ex of EXAMPLE_SPOTS) {
    it(`${ex.name}: converges and the mixes are valid`, () => {
      const E: any = (makeEngine as any)();
      const cfg = buildConfig(defaultSetup(ex.board));
      const info = E.start(cfg);
      expect(info.hands[0]).toBeGreaterThan(50);
      for (let i = 0; i < 400; i++) E.iterate();
      expect(E.quality().expl).toBeLessThan(0.5);
      const view = E.view([]) as EngineView;
      expect(view.kind).toBe("p");
      const cells = cellMixes(view);
      let inPlay = 0;
      for (const c of cells) {
        if (c.weight > 0) {
          inPlay++;
          expect(c.mix.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 3);
        }
      }
      expect(inPlay).toBeGreaterThan(20);
      expect(mixGradient(view.acts, cells.find((c) => c.weight > 0)!.mix)).toMatch(/^linear-gradient/);
    });
  }
});
