import type { DrillSpot } from "@/lib/solver/progress";
import type { EngineAct } from "@/lib/solver/spot";

type DrillAct = DrillSpot["acts"][number];

export function drillActLabel(a: DrillAct): string {
  if (a.k === "bet" || a.k === "raise") {
    if (a.l.toLowerCase().includes("all")) return "All-in";
    return `${a.k === "raise" ? "Raise" : "Bet"} ${a.pc ?? ""}%`.replace(" %", "");
  }
  return a.l;
}
export function toEngineAct(a: DrillAct): EngineAct {
  return { k: a.k, l: a.l, pc: a.pc ?? undefined };
}
