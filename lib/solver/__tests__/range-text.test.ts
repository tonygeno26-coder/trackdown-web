import { describe, it, expect } from "vitest";
import { parseRange, rangeToText } from "@/lib/solver/range-text";
import { presetWeights, weightedCombos, cellName, GRID, CELLS } from "@/lib/solver/spot";

const combos = (s: string) => { const r = parseRange(s); if (!r.ok) throw new Error(r.error); return weightedCombos(r.weights); };
const on = (s: string) => { const r = parseRange(s); if (!r.ok) throw new Error(r.error); const out: string[] = []; for (let c = 0; c < CELLS; c++) if (r.weights[c] > 0) out.push(cellName(Math.floor(c / GRID), c % GRID)); return out.sort(); };

describe("hand counts match the open-source reference solver", () => {
  // Counts below came from postflop-solver's own Range parser
  it.each([
    ["66+,A8s+,A5s-A4s,AJo+,K9s+,KQo,QTs+,JTs,96s+,85s+,75s+,65s,54s", 202],
    ["QQ-22,AQs-A2s,ATo+,K5s+,KJo+,Q8s+,J8s+,T7s+,96s+,86s+,75s+,64s+,53s+", 298],
    ["AA,KK:0.5,AKs", 13],
    ["T9s-54s,A5s-A2s", 40],
    ["AK", 16],
    ["TT+", 30],
  ])("%s", (s, n) => expect(combos(s)).toBeCloseTo(n, 6));
});

describe("reading", () => {
  it("expands plus and dash ranges", () => {
    expect(on("TT+")).toEqual(["AA", "JJ", "KK", "QQ", "TT"].sort());
    expect(on("A8s+")).toEqual(["A8s", "A9s", "AJs", "AKs", "AQs", "ATs"].sort());
    expect(on("KQo-KTo")).toEqual(["KJo", "KQo", "KTo"]);
    expect(on("22-44")).toEqual(["22", "33", "44"]);
    expect(on("44-22")).toEqual(["22", "33", "44"]); // either order
    expect(on("T9s-65s")).toEqual(["65s", "76s", "87s", "98s", "T9s"].sort());
  });
  it("AK means both suited and offsuit", () => expect(on("AK")).toEqual(["AKo", "AKs"]));
  it("is case-insensitive and forgiving about spaces", () => expect(on("tt, aks ,  kqo")).toEqual(["AKs", "KQo", "TT"].sort()));
  it("reads weights", () => {
    const r = parseRange("AA:0.25,KK:50%,[40]QQ,JJ[/40],TT");
    expect(r.ok && r.weights[0]).toBe(0.25);
    expect(r.ok && r.weights[1 * GRID + 1]).toBe(0.5);
    expect(r.ok && r.weights[2 * GRID + 2]).toBeCloseTo(0.4, 9);
    expect(r.ok && r.weights[3 * GRID + 3]).toBeCloseTo(0.4, 9);
    expect(r.ok && r.weights[4 * GRID + 4]).toBe(1);
  });
  it("later entries override earlier ones", () => expect(combos("TT+,KK:0")).toBe(24));
});

describe("clear errors, never a silent wrong range", () => {
  it.each([
    ["", /paste a range/i],
    ["AKx", /Could not read/],
    ["ZZ", /Could not read/],
    ["AAs", /pairs have no/],
    ["AhKd", /exact suits/],
    ["AKs-QQ", /mixes/],
    ["AKs-QJo", /mixes suited and offsuit/],
    ["A5s-K3s", /same gap/],
    ["AA:2", /between 0 and 1/],
    ["[50]QQ", /square brackets/],
    ["AA:0", /no hands/],
  ])("%s", (s, msg) => { const r = parseRange(s); expect(r.ok).toBe(false); expect(!r.ok && r.error).toMatch(msg); });
});

describe("writing", () => {
  it("round-trips every preset exactly", () => {
    for (const p of [0.05, 0.1, 0.25, 0.41, 0.5, 0.58, 0.8, 1]) {
      const w = presetWeights(p), r = parseRange(rangeToText(w));
      expect(r.ok && r.weights).toEqual(w);
    }
  });
  it("round-trips random mixed weights", () => {
    let s = 5; const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
    for (let n = 0; n < 40; n++) {
      const w = Array.from({ length: CELLS }, () => (rnd() < 0.5 ? 0 : [1, 0.5, 0.25, 0.75][Math.floor(rnd() * 4)]));
      if (w.every((x) => x === 0)) continue;
      const r = parseRange(rangeToText(w));
      expect(r.ok && r.weights).toEqual(w);
    }
  });
  it("writes compact, readable text", () => {
    const r = parseRange("TT+,A8s+,KQo");
    expect(r.ok && rangeToText(r.weights)).toBe("TT+,A8s+,KQo");
    expect(rangeToText(presetWeights(1)).length).toBeLessThan(500);
  });
});
