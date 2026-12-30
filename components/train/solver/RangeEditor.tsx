"use client";

import { useRef, useState } from "react";
import { CELLS, GRID, RANGE_PRESETS, SAMPLE_RANGE_NOTE, cellName, cellShort, presetWeights, rangePercent, weightedCombos } from "@/lib/solver/spot";
import { PrimaryButton } from "@/components/ui";

const PAINT = [
  { w: 1, label: "100%" },
  { w: 0.5, label: "50%" },
  { w: 0.25, label: "25%" },
  { w: 0, label: "Clear" },
];

function cellBg(w: number) {
  return w >= 1 ? "#c81e2e" : w > 0 ? "#8a2a33" : "#1c1c22";
}

export function RangeEditor({
  title,
  weights,
  onChange,
  onDone,
}: {
  title: string;
  weights: number[];
  onChange: (w: number[]) => void;
  onDone: () => void;
}) {
  const [paint, setPaint] = useState(1);
  const painting = useRef(false);
  const last = useRef(-1);
  const current = useRef(weights);
  current.current = weights;

  function apply(cell: number) {
    if (cell < 0 || cell >= CELLS || cell === last.current) return;
    last.current = cell;
    if (current.current[cell] === paint) return;
    const next = current.current.slice();
    next[cell] = paint;
    current.current = next;
    onChange(next);
  }
  function cellAt(x: number, y: number) {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    const v = el?.closest<HTMLElement>("[data-cell]")?.dataset.cell;
    return v === undefined ? -1 : Number(v);
  }

  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-display text-[22px] font-bold uppercase tracking-[1px] text-td-cream">{title}</h2>
        <p className="text-[13px] text-td-muted">
          {Math.round(rangePercent(weights) * 100)}% of hands · {Math.round(weightedCombos(weights))} combos
        </p>
      </div>

      <div className="space-y-2">
        <p className="text-[11px] font-semibold uppercase tracking-[1.5px] text-td-muted">Start from</p>
        <div className="flex flex-wrap gap-2">
          {RANGE_PRESETS.map((p) => (
            <button key={p.label} type="button" onClick={() => onChange(presetWeights(p.pct))} className="min-h-[44px] rounded-full border-[1.5px] border-td-border px-4 text-[14px] font-semibold text-td-cream focus-visible:outline focus-visible:outline-2 focus-visible:outline-td-gold/60">
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-[11px] font-semibold uppercase tracking-[1.5px] text-td-muted">Paint with</p>
        <div className="grid grid-cols-4 gap-2">
          {PAINT.map((p) => (
            <button key={p.label} type="button" aria-pressed={paint === p.w} onClick={() => setPaint(p.w)} className={`min-h-[48px] rounded-[14px] border-[1.5px] font-mono text-[15px] font-bold text-td-cream focus-visible:outline focus-visible:outline-2 focus-visible:outline-td-gold/60 ${paint === p.w ? "border-td-gold bg-td-gold/20" : "border-td-border"}`}>
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div
        className="grid select-none gap-[2px]"
        style={{ gridTemplateColumns: `repeat(${GRID}, minmax(0, 1fr))`, touchAction: "none" }}
        onPointerDown={(e) => { painting.current = true; last.current = -1; apply(cellAt(e.clientX, e.clientY)); }}
        onPointerMove={(e) => { if (painting.current) apply(cellAt(e.clientX, e.clientY)); }}
        onPointerUp={() => { painting.current = false; }}
        onPointerCancel={() => { painting.current = false; }}
      >
        {Array.from({ length: CELLS }, (_, c) => {
          const i = Math.floor(c / GRID);
          const j = c % GRID;
          const w = weights[c];
          return (
            <div key={c} data-cell={c} role="img" aria-label={`${cellName(i, j)} ${Math.round(w * 100)}%`} className="flex aspect-square items-center justify-center overflow-hidden rounded-[4px] font-mono text-[8px] font-bold" style={{ background: cellBg(w), color: w > 0 ? "#fff" : "#8f95a0" }}>
              {cellShort(i, j)}
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap gap-4 text-[12px] text-td-muted">
        <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-[3px] bg-[#c81e2e]" />Always</span>
        <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-[3px] bg-[#8a2a33]" />Sometimes</span>
        <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-[3px] border border-td-border bg-[#1c1c22]" />Never</span>
      </div>
      <p className="text-[13px] leading-snug text-[#f0b35a]">{SAMPLE_RANGE_NOTE}</p>
      <PrimaryButton type="button" onClick={onDone}>Save range</PrimaryButton>
    </div>
  );
}
