"use client";

import { CELLS, GRID, TONE_COLORS, actionTone, cellName, cellShort, mixGradient, pctText, type CellMix, type EngineAct } from "@/lib/solver/spot";

export function StrategyGrid({
  cells,
  acts,
  selected,
  onSelect,
}: {
  cells: CellMix[];
  acts: EngineAct[];
  selected: number;
  onSelect: (cell: number) => void;
}) {
  return (
    <div className="space-y-2">
      <div className="grid gap-[2px]" style={{ gridTemplateColumns: `repeat(${GRID}, minmax(0, 1fr))` }}>
        {Array.from({ length: CELLS }, (_, c) => {
          const i = Math.floor(c / GRID);
          const j = c % GRID;
          const cell = cells[c];
          const inPlay = cell.weight > 0;
          return (
            <button
              key={c}
              type="button"
              onClick={() => onSelect(c)}
              aria-label={inPlay ? `${cellName(i, j)}: ${cell.mix.map((m, a) => `${acts[a].l} ${pctText(m)}`).join(", ")}` : `${cellName(i, j)}: not in range`}
              className={`aspect-square overflow-hidden rounded-[4px] p-0 font-mono text-[8px] font-bold focus-visible:outline focus-visible:outline-2 focus-visible:outline-td-gold/60 ${selected === c ? "ring-2 ring-white" : ""}`}
              style={{ background: inPlay ? mixGradient(acts, cell.mix) : "#14151a", color: inPlay ? "#fff" : "#4a4f5a" }}
            >
              {cellShort(i, j)}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-td-muted">
        {acts.map((a, k) => (
          <span key={k} className="flex items-center gap-1.5">
            <i className="inline-block h-2.5 w-2.5 rounded-[3px]" style={{ background: TONE_COLORS[actionTone(a)] }} />
            {a.l}{a.pc && a.k !== "check" && a.k !== "call" ? ` ${a.pc}%` : ""}
          </span>
        ))}
      </div>
    </div>
  );
}
