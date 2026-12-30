import { describe, it, expect } from "vitest";
import { gradeStrategy, getStrategyRecommendation } from "@/lib/training/blackjack-strategy";
import type { BlackjackRules, BlackjackSituation, CardRank } from "@/lib/training/blackjack";
import reference from "./fixtures/bj-basic-strategy-reference.json";

/**
 * The reference was computed from exact probabilities (infinite deck, dealer stands on soft 17,
 * double after split, dealer peeks, no surrender). Cells in close_calls are skipped because the
 * best play there is within 0.01 of a bet and real charts differ.
 */
const S17: BlackjackRules = { decks: 6, dealerSoft17: "stand", doubleAfterSplit: true, surrender: false, resplitAces: false };
const close = new Set<string>(reference.close_calls);
const toAction = { H: "hit", S: "stand", D: "double" } as const;

function situation(player: CardRank[], dealer: CardRank): BlackjackSituation {
  const total = (rs: CardRank[]) => rs.reduce((n, r) => n + (r === "A" ? 11 : ["J", "Q", "K"].includes(r) ? 10 : Number(r)), 0);
  const soft = player.includes("A");
  return {
    id: `${player.join("-")}_vs_${dealer}`,
    playerHand: { cards: player.map((rank) => ({ rank })), category: soft ? "soft" : "hard", total: total(player), soft },
    dealerUpcard: { rank: dealer },
    canDouble: true,
    canSplit: false,
    canSurrender: false,
  };
}

function hardCards(t: number): CardRank[] {
  return t <= 12 ? ["3", String(t - 3) as CardRank] : ["10", String(t - 10) as CardRank];
}
function softCards(t: number): CardRank[] {
  return ["A", String(t - 11) as CardRank];
}

describe("blackjack chart matches the independently computed basic strategy", () => {
  for (const [kind, rows] of [["hard", reference.hard], ["soft", reference.soft]] as const) {
    for (const [totalStr, row] of Object.entries(rows)) {
      for (const [dealer, code] of Object.entries(row as Record<string, "H" | "S" | "D">)) {
        const name = `${kind}${totalStr}v${dealer}`;
        if (close.has(name)) continue;
        it(`${kind} ${totalStr} vs dealer ${dealer}`, () => {
          const t = Number(totalStr);
          const s = situation(kind === "hard" ? hardCards(t) : softCards(t), dealer as CardRank);
          expect(getStrategyRecommendation(s, S17).recommended).toBe(toAction[code]);
        });
      }
    }
  }

  it("soft 17 against a dealer 7 or 8 is a hit, never a stand", () => {
    for (const d of ["7", "8"] as CardRank[]) {
      const s = situation(["A", "6"], d);
      expect(gradeStrategy(s, S17, "stand").correct).toBe(false);
      expect(getStrategyRecommendation(s, S17).recommended).toBe("hit");
    }
  });
});

describe("double after split setting changes pair answers", () => {
  const pair = (r: CardRank, d: CardRank): BlackjackSituation => ({
    id: `${r}-${r}_vs_${d}`,
    playerHand: { cards: [{ rank: r }, { rank: r }], category: "pair", total: r === "A" ? 12 : Number(r) * 2, soft: false, pairRank: r },
    dealerUpcard: { rank: d },
    canDouble: true,
    canSplit: true,
    canSurrender: false,
  });
  const NO_DAS = { ...S17, doubleAfterSplit: false };
  it("4,4 vs 5 splits with DAS and hits without it", () => {
    expect(getStrategyRecommendation(pair("4", "5"), S17).recommended).toBe("split");
    expect(getStrategyRecommendation(pair("4", "5"), NO_DAS).recommended).toBe("hit");
  });
  it("2,2 and 3,3 vs 2 or 3 split with DAS and hit without it", () => {
    for (const r of ["2", "3"] as CardRank[]) for (const d of ["2", "3"] as CardRank[]) {
      expect(getStrategyRecommendation(pair(r, d), S17).recommended).toBe("split");
      expect(getStrategyRecommendation(pair(r, d), NO_DAS).recommended).toBe("hit");
    }
  });
  it("6,6 vs 2 hits without DAS; 8,8 always splits", () => {
    expect(getStrategyRecommendation(pair("6", "2"), NO_DAS).recommended).toBe("hit");
    expect(getStrategyRecommendation(pair("8", "10"), NO_DAS).recommended).toBe("split");
  });
});
