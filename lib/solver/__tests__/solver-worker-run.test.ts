import { describe, it, expect } from "vitest";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import path from "node:path";

// Loads the shipped worker file in a sandbox that mimics a Web Worker's globals and solves a river spot.
describe("shipped worker file runs a real solve", () => {
  it("builds, converges below the target and reports done", async () => {
    const src = readFileSync(path.resolve(__dirname, "../../../public/solver/solver.worker.js"), "utf8");
    const out: any[] = [];
    const sandbox: any = { performance, MessageChannel, Float32Array, Float64Array, Int8Array, Int16Array, Int32Array, Uint8Array, Math, Error, Array, Map, Object, Number, Infinity, NaN, postMessage: (m: any) => out.push(m) };
    vm.createContext(sandbox);
    vm.runInContext(src, sandbox);
    const card = (s: string) => "23456789TJQKA".indexOf(s[0]) * 4 + "cdhs".indexOf(s[1]);
    const board = ["Qh", "8d", "5c", "2s", "7c"].map(card);
    const wide = new Float32Array(1326);
    for (let b = 1; b < 52; b++) for (let a = 0; a < b; a++) { const ra = a >> 2, rb = b >> 2; if (ra === rb || ra + rb >= 17 || ((a & 3) === (b & 3) && rb - ra < 3)) wide[b * (b - 1) / 2 + a] = 1; }
    const cfg = { board, ranges: [wide, wide], pot: 100, stack: 300, betT: [50], betR: [100], raise: [100], maxRaises: 1, allin: false, rakePct: 0, rakeCap: 0, target: 0.05, maxIter: 2000 };
    sandbox.onmessage({ data: { t: "solve", cfg, path: [] } });
    const deadline = Date.now() + 20000;
    while (!out.some((m) => m.t === "done" || m.t === "error") && Date.now() < deadline) await new Promise((r) => setTimeout(r, 25));
    const done = out.find((m) => m.t === "done");
    expect(out.find((m) => m.t === "error")).toBeUndefined();
    expect(done).toBeTruthy();
    expect(done.why).toBe("target");
    expect(done.q.expl).toBeLessThan(0.05);
    expect(out.some((m) => m.t === "view")).toBe(true);
  }, 30000);
});
