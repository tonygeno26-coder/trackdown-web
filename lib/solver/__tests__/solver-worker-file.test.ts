import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { buildWorkerSource } from "../../../scripts/build-solver-worker.mjs";

describe("solver worker file", () => {
  it("public/solver/solver.worker.js is up to date with the engine", () => {
    const committed = readFileSync(path.resolve(__dirname, "../../../public/solver/solver.worker.js"), "utf8");
    expect(committed).toBe(buildWorkerSource());
  });
  it("starts the worker message loop and does not rely on blob URLs", () => {
    const src = buildWorkerSource();
    expect(src.trimEnd().endsWith("workerMain();")).toBe(true);
    expect(src).not.toMatch(/createObjectURL|new Blob/);
  });
});
