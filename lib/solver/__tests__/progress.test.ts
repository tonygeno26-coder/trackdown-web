import { describe, it, expect } from "vitest";
import data from "@/lib/solver/drills/spots.json";
import {
  evLoss, gradeFor, xpFor, makeAnswer, levelForXp, levelProgress, xpForLevel, currentStreak, bestStreak,
  skillStats, badges, dailyDrill, localAnswerStore, STORAGE_KEY, SKILLS, type Answer, type DrillSpot,
} from "@/lib/solver/progress";

const spots = data.spots as unknown as DrillSpot[];
const at = (d: string) => new Date(`${d}T12:00:00`);
const ans = (day: string, loss = 0, skill: Answer["skill"] = "bluff-catch", id = "x"): Answer =>
  ({ spotId: id, skill, action: 0, evLoss: loss, xp: xpFor(loss), at: at(day).toISOString() });

describe("grading", () => {
  const spot = { mix: [0.7, 0.3], aev: [2, 1] };
  it("is zero loss for the best action and measured against the solver's mix", () => {
    expect(evLoss({ mix: [1, 0], aev: [2, 1] }, 0)).toBe(0);
    expect(evLoss({ mix: [1, 0], aev: [2, 1] }, 1)).toBe(1);
  });
  it("never goes negative and does not punish mixing actions", () => {
    expect(evLoss(spot, 0)).toBeCloseTo(Math.max(0, 0.7 * 2 + 0.3 * 1 - 2), 9);
    expect(evLoss(spot, 0)).toBeGreaterThanOrEqual(0);
  });
  it("bands", () => {
    expect(gradeFor(0.049)).toBe("approved");
    expect(gradeFor(0.05)).toBe("close");
    expect(gradeFor(0.3)).toBe("costly");
    expect(xpFor(0)).toBeGreaterThan(xpFor(0.1));
    expect(xpFor(0.1)).toBeGreaterThan(xpFor(5));
  });
});

describe("the shipped drill library", () => {
  it("has well-formed spots", () => {
    expect(spots.length).toBeGreaterThan(50);
    const ids = new Set(spots.map((s) => s.id));
    expect(ids.size).toBe(spots.length);
    for (const s of spots) {
      expect(s.board).toHaveLength(5);
      expect(new Set([...s.board, ...s.hand]).size).toBe(7);
      expect(s.mix).toHaveLength(s.acts.length);
      expect(s.aev).toHaveLength(s.acts.length);
      expect(s.mix.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 1);
      expect(SKILLS.map((k) => k.id)).toContain(s.skill);
    }
  });
  it("gives the solver's favourite action a near-zero loss", () => {
    for (const s of spots) {
      const top = s.mix.indexOf(Math.max(...s.mix));
      if (Math.max(...s.mix) >= 0.85) expect(evLoss(s, top)).toBeLessThan(0.3);
    }
  });
  it("covers every skill", () => {
    for (const k of SKILLS) expect(spots.some((s) => s.skill === k.id)).toBe(true);
  });
});

describe("levels", () => {
  it("steps up at 100, 300, 600", () => {
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(99)).toBe(1);
    expect(levelForXp(100)).toBe(2);
    expect(levelForXp(299)).toBe(2);
    expect(levelForXp(300)).toBe(3);
    expect(xpForLevel(4)).toBe(600);
  });
  it("reports progress inside a level", () => {
    expect(levelProgress(150)).toEqual({ level: 2, into: 50, needed: 200 });
  });
});

describe("streaks", () => {
  it("counts consecutive days, alive until a day is missed", () => {
    const a = [ans("2026-12-27"), ans("2026-12-28"), ans("2026-12-29")];
    expect(currentStreak(a, at("2026-12-29"))).toBe(3);
    expect(currentStreak(a, at("2026-12-30"))).toBe(3);
    expect(currentStreak(a, at("2026-12-31"))).toBe(0);
  });
  it("handles month boundaries and best streak", () => {
    const a = [ans("2026-12-30"), ans("2026-12-31"), ans("2027-01-01"), ans("2027-01-05")];
    expect(currentStreak(a, at("2027-01-01"))).toBe(3);
    expect(bestStreak(a)).toBe(3);
  });
  it("multiple answers in a day count once", () => {
    expect(currentStreak([ans("2026-12-30"), ans("2026-12-30")], at("2026-12-30"))).toBe(1);
  });
});

describe("skills and badges", () => {
  it("mastery needs three answers", () => {
    const two = [ans("2026-12-01"), ans("2026-12-02")];
    expect(skillStats(two).find((s) => s.id === "bluff-catch")!.mastery).toBe(0);
    const three = [...two, ans("2026-12-03")];
    expect(skillStats(three).find((s) => s.id === "bluff-catch")!.mastery).toBe(1);
  });
  it("awards badges from the answers", () => {
    const none = badges([], at("2026-12-30"));
    expect(none.every((b) => !b.earned)).toBe(true);
    const many = Array.from({ length: 10 }, (_, i) => ans(`2026-12-${String(20 + i).padStart(2, "0")}`));
    const earned = new Set(badges(many, at("2026-12-29")).filter((b) => b.earned).map((b) => b.id));
    expect(earned.has("ten")).toBe(true);
    expect(earned.has("streak7")).toBe(true);
    expect(earned.has("run5")).toBe(true);
    expect(earned.has("fifty")).toBe(false);
  });
});

describe("daily drill", () => {
  it("is stable for a day, ten distinct spots", () => {
    const a = dailyDrill(spots, [], at("2026-12-30"));
    const b = dailyDrill(spots, [], at("2026-12-30"));
    expect(a.map((s) => s.id)).toEqual(b.map((s) => s.id));
    expect(new Set(a.map((s) => s.id)).size).toBe(10);
  });
  it("changes on another day", () => {
    const a = dailyDrill(spots, [], at("2026-12-30")).map((s) => s.id);
    const b = dailyDrill(spots, [], at("2026-12-31")).map((s) => s.id);
    expect(a).not.toEqual(b);
  });
  it("includes the weakest skill and prefers unseen spots", () => {
    const answered = spots.filter((s) => s.skill === "bluff-catch").slice(0, 4).map((s) => ans("2026-12-29", 0, "bluff-catch", s.id));
    const d = dailyDrill(spots, answered, at("2026-12-30"));
    expect(d.some((s) => s.skill === "value-bet")).toBe(true);
  });
  it("copes with a tiny library", () => {
    expect(dailyDrill(spots.slice(0, 3), [], at("2026-12-30"))).toHaveLength(3);
    expect(dailyDrill([], [], at("2026-12-30"))).toHaveLength(0);
  });
});

describe("local store", () => {
  function fake(initial?: string) {
    const m = new Map<string, string>(initial ? [[STORAGE_KEY, initial]] : []);
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  }
  it("round-trips and survives garbage", () => {
    const s = localAnswerStore(fake());
    s.add(makeAnswer(spots[0], 0, at("2026-12-30")));
    expect(s.load()).toHaveLength(1);
    expect(localAnswerStore(fake("not json")).load()).toEqual([]);
    expect(localAnswerStore(fake('[{"x":1}]')).load()).toEqual([]);
    expect(localAnswerStore(null).load()).toEqual([]);
  });
  it("does not throw when storage throws", () => {
    const bad = { getItem: () => { throw new Error("no"); }, setItem: () => { throw new Error("no"); } };
    const s = localAnswerStore(bad);
    expect(() => s.add(makeAnswer(spots[0], 0))).not.toThrow();
    expect(s.load()).toEqual([]);
  });
});
