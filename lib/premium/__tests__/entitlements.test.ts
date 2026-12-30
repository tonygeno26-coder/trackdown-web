import { describe, it, expect } from "vitest";
import { isSolverProUnlocked } from "@/lib/premium/entitlements";

describe("Solver Pro entitlement", () => {
  it("is unlocked for anyone inside the subscription-gated app", () => {
    expect(isSolverProUnlocked()).toBe(true);
  });
});
