"use client";

import { useMemo, useState } from "react";
import { DrillScreen, DrillHeader } from "@/components/train/shared";
import { PrimaryButton, SecondaryButton } from "@/components/ui";
import { PlayingCard } from "@/components/train/solver/PlayingCard";
import { BoardPicker } from "@/components/train/solver/BoardPicker";
import { RangeEditor } from "@/components/train/solver/RangeEditor";
import { StrategyGrid } from "@/components/train/solver/StrategyGrid";
import { useSolverWorker } from "@/lib/solver/useSolverWorker";
import {
  BET_SIZE_CHOICES, EXAMPLE_SPOTS, SAMPLE_RANGE_NOTE, TONE_COLORS, actionTone, boardFromText, buildConfig, cellKind,
  cellMixes, cellName, defaultSetup, pctText, rangePercent, setupProblem, GRID, type SpotSetup,
} from "@/lib/solver/spot";

type Mode = "setup" | "range-oop" | "range-ip" | "result";
const SIDE_NAMES = ["Out of position", "In position"] as const;
const POTS = [6, 12, 20, 40];
const STACKS = [50, 100, 200];

const label = "text-[11px] font-semibold uppercase tracking-[1.5px] text-td-muted";
const panel = "rounded-td-lg border border-td-border/80 bg-td-surface/90 p-4 shadow-td-card";

function Chip({ on, children, onClick, aria }: { on: boolean; children: React.ReactNode; onClick: () => void; aria?: string }) {
  return (
    <button type="button" aria-pressed={on} aria-label={aria} onClick={onClick} className={`min-h-[44px] min-w-[56px] rounded-full border-[1.5px] px-4 font-mono text-[14px] font-bold text-td-cream focus-visible:outline focus-visible:outline-2 focus-visible:outline-td-gold/60 ${on ? "border-td-gold bg-td-gold/20" : "border-td-border"}`}>
      {children}
    </button>
  );
}

export default function SolverTrainerScreen({ onBack }: { onBack: () => void }) {
  const [mode, setMode] = useState<Mode>("setup");
  const [setup, setSetup] = useState<SpotSetup>(() => defaultSetup());
  const [example, setExample] = useState(0);
  const solver = useSolverWorker();
  const [selCell, setSelCell] = useState(0);

  const problem = setupProblem(setup);

  function start() {
    if (problem) return;
    setMode("result");
    solver.solve(buildConfig(setup));
  }
  function backToSetup() {
    solver.stop();
    setMode("setup");
  }

  if (mode === "range-oop" || mode === "range-ip") {
    const key = mode === "range-oop" ? "oop" : "ip";
    return (
      <DrillScreen>
        <DrillHeader title="Edit range" subtitle="Heads-up · river" onBack={() => setMode("setup")} />
        <RangeEditor
          title={mode === "range-oop" ? SIDE_NAMES[0] : SIDE_NAMES[1]}
          weights={setup[key]}
          onChange={(w) => setSetup((s) => ({ ...s, [key]: w }))}
          onDone={() => setMode("setup")}
        />
      </DrillScreen>
    );
  }

  if (mode === "result") {
    return <ResultView solver={solver} onEdit={backToSetup} onBack={onBack} selCell={selCell} setSelCell={setSelCell} onResolve={start} />;
  }

  return (
    <DrillScreen>
      <DrillHeader title="Hold'em Solver" subtitle="Heads-up · river" onBack={onBack} />
      <div className="space-y-4">
        <div className="space-y-2">
          <p className={label}>Try an example</p>
          <div className="grid grid-cols-3 gap-2">
            {EXAMPLE_SPOTS.map((ex, k) => (
              <button key={ex.id} type="button" onClick={() => { setExample(k); setSetup((s) => ({ ...s, board: boardFromText(ex.board) })); }} className={`min-h-[76px] rounded-[18px] border bg-td-surface p-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-td-gold/60 ${example === k ? "border-td-gold" : "border-td-border"}`}>
                <span className="block text-[12px] leading-tight text-td-cream">{ex.name}</span>
              </button>
            ))}
          </div>
        </div>

        <div className={panel}>
          <div className="mb-3 flex items-baseline justify-between">
            <p className={label}>Board</p>
            <p className="text-[12px] text-td-muted">Tap a card to change</p>
          </div>
          <BoardPicker board={setup.board} onChange={(b) => setSetup((s) => ({ ...s, board: b }))} />
        </div>

        <div className={`${panel} space-y-3`}>
          <p className={label}>Pot (big blinds)</p>
          <div className="flex flex-wrap gap-2">
            {POTS.map((p) => <Chip key={p} on={setup.pot === p} onClick={() => setSetup((s) => ({ ...s, pot: p }))}>{p}</Chip>)}
          </div>
          <p className={label}>Stacks behind (big blinds)</p>
          <div className="flex flex-wrap gap-2">
            {STACKS.map((p) => <Chip key={p} on={setup.stack === p} onClick={() => setSetup((s) => ({ ...s, stack: p }))}>{p}</Chip>)}
          </div>
        </div>

        <div className={`${panel} space-y-3`}>
          <p className={label}>Bet sizes (% of pot)</p>
          <div className="flex flex-wrap gap-2">
            {BET_SIZE_CHOICES.map((s) => (
              <Chip key={s} on={setup.sizes.includes(s)} onClick={() => setSetup((st) => ({ ...st, sizes: st.sizes.includes(s) ? st.sizes.filter((x) => x !== s) : [...st.sizes, s] }))}>{s}%</Chip>
            ))}
            <Chip on={setup.allIn} onClick={() => setSetup((st) => ({ ...st, allIn: !st.allIn }))}>All-in</Chip>
          </div>
        </div>

        <div className={`${panel} !py-1`}>
          {(["oop", "ip"] as const).map((k, idx) => (
            <div key={k} className={`flex min-h-[60px] items-center justify-between ${idx === 0 ? "border-b border-td-border" : ""}`}>
              <div>
                <p className="text-[15px] font-semibold text-td-cream">{SIDE_NAMES[idx]}{idx === 0 ? ", acts first" : ""}</p>
                <p className="text-[12px] text-td-muted">{Math.round(rangePercent(setup[k]) * 100)}% of hands</p>
              </div>
              <button type="button" onClick={() => setMode(k === "oop" ? "range-oop" : "range-ip")} className="flex min-h-[44px] items-center text-[15px] font-semibold text-td-gold focus-visible:outline focus-visible:outline-2 focus-visible:outline-td-gold/60">Edit range ›</button>
            </div>
          ))}
        </div>
        <p className="text-[13px] leading-snug text-[#f0b35a]">{SAMPLE_RANGE_NOTE}</p>

        {problem && <p role="alert" className="text-[13px] text-td-gold">{problem}</p>}
        <PrimaryButton type="button" disabled={!!problem} onClick={start}>Solve</PrimaryButton>
        <p className="pb-2 text-center text-[12px] text-td-muted">Heads-up · river only. River spots solve in seconds.</p>
      </div>
    </DrillScreen>
  );
}

function ResultView({
  solver, onEdit, onBack, selCell, setSelCell, onResolve,
}: {
  solver: ReturnType<typeof useSolverWorker>;
  onEdit: () => void;
  onBack: () => void;
  selCell: number;
  setSelCell: (c: number) => void;
  onResolve: () => void;
}) {
  const { status, quality, view, error, finishedWhy } = solver;
  const cells = useMemo(() => (view && view.kind === "p" ? cellMixes(view) : null), [view]);
  const acting = view?.kind === "p";
  const lastTrail = view?.trail[view.trail.length - 1];
  const overall = acting && lastTrail?.freq ? Array.from(lastTrail.freq) : [];

  let sel = selCell;
  if (cells && !(cells[sel]?.weight > 0)) {
    let best = -1, bw = 0;
    cells.forEach((c, i) => { if (c.weight > bw) { bw = c.weight; best = i; } });
    if (best >= 0) sel = best;
  }
  const selCellData = cells?.[sel];
  const i = Math.floor(sel / GRID), j = sel % GRID;

  const picks = view ? view.trail.map((t, k) => ({ t, k })).filter(({ t }) => t.t === "p" && t.pick >= 0) : [];

  return (
    <DrillScreen>
      <DrillHeader title="Hold'em Solver" subtitle="Heads-up · river" onBack={onBack} />
      <div className="space-y-4">
        {view && <div className="flex justify-center gap-1.5">{view.board.map((c: number) => <PlayingCard key={c} id={c} size="sm" />)}</div>}

        <div className={`${panel} space-y-3`} aria-live="polite">
          {(status === "building" || status === "solving") && (
            <>
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-bold uppercase tracking-[2px] text-td-cream">{status === "building" ? "Setting up" : "Solving"}</span>
                <button type="button" onClick={solver.stop} className="min-h-[44px] px-2 text-[14px] font-semibold text-td-gold">Stop</button>
              </div>
              <div className="h-1.5 overflow-hidden rounded bg-td-border"><div className="h-full w-1/3 animate-pulse bg-td-gradient-red" /></div>
              {quality && <p className="text-[13px] text-td-muted">Distance from perfect play: {quality.expl.toFixed(2)}% of pot so far</p>}
            </>
          )}
          {status === "done" && quality && (
            <>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-[2px] text-td-goldsoft"><i className="h-2 w-2 rounded-full bg-td-goldsoft" />Solved</span>
                <span className="text-[13px] text-td-muted">{quality.iter.toLocaleString()} rounds{quality.ms ? ` · ${(quality.ms / 1000).toFixed(1)} s` : ""}</span>
              </div>
              <div className="flex items-baseline justify-between"><span className="text-[13px] text-td-muted">Distance from perfect play</span><span className="font-mono text-[17px] font-bold text-td-goldsoft">{quality.expl.toFixed(2)}% of pot</span></div>
            </>
          )}
          {status === "stopped" && quality && (
            <>
              <span className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-[2px] text-[#f0b35a]"><i className="h-2 w-2 rounded-full bg-[#f0b35a]" />Unfinished</span>
              <p className="text-[13px] text-td-muted">{finishedWhy === "stopped" ? "Stopped early" : "Hit the round limit"}. Distance from perfect play is still {quality.expl.toFixed(2)}% of pot, so treat these numbers as rough.</p>
              <SecondaryButton type="button" onClick={onResolve}>Solve again</SecondaryButton>
            </>
          )}
          {status === "error" && (
            <>
              <p role="alert" className="text-[14px] text-td-gold">{error}</p>
              <SecondaryButton type="button" onClick={onEdit}>Change the spot</SecondaryButton>
            </>
          )}
          {quality && status !== "error" && (
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              {[0, 1].map((p) => (
                <div key={p} className="rounded-[14px] border border-td-border bg-td-bg px-3 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-[1.5px] text-td-muted">{SIDE_NAMES[p]} EV</p>
                  <p className="mt-1 font-mono text-[19px] font-bold text-td-cream">{quality.ev[p].toFixed(2)}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {view && (
          <div className="flex flex-wrap gap-2" aria-label="Actions so far">
            <button type="button" onClick={() => solver.viewAt([])} className={`min-h-[44px] rounded-full border-[1.5px] px-4 text-[14px] font-semibold text-td-cream ${view.path.length === 0 ? "border-td-gold bg-td-gold/20" : "border-td-border"}`}>Start</button>
            {picks.map(({ t, k }, n) => (
              <button key={k} type="button" onClick={() => solver.viewAt(view.path.slice(0, n + 1))} className="min-h-[44px] rounded-full border-[1.5px] border-td-border px-4 text-[14px] text-td-muted">
                {SIDE_NAMES[t.p ?? 0] === SIDE_NAMES[0] ? "OOP" : "IP"} {t.acts![t.pick].l}
              </button>
            ))}
          </div>
        )}

        {view && !acting && (
          <div className={panel}>
            <p className="text-[15px] font-semibold text-td-cream">End of the hand</p>
            <p className="mt-1 text-[13px] text-td-muted">Pot {view.pot.toFixed(1)} big blinds. Go back a step to see another line.</p>
          </div>
        )}

        {view && acting && cells && selCellData && (
          <>
            <div className="space-y-2">
              <p className={label}>{SIDE_NAMES[view.p]}: what the whole range does</p>
              <div className="flex h-[30px] overflow-hidden rounded-[10px]">
                {overall.map((f, a) => (
                  <div key={a} style={{ width: `${f * 100}%`, background: TONE_COLORS[actionTone(view.acts[a])] }} className="flex items-center overflow-hidden whitespace-nowrap pl-2 text-[12px] font-bold text-white">
                    {f > 0.18 ? `${view.acts[a].l} ${pctText(f)}` : ""}
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                {view.acts.map((a, k) => (
                  <button key={k} type="button" onClick={() => solver.viewAt([...view.path, k])} className="min-h-[44px] rounded-full border-[1.5px] border-td-border bg-td-surface px-4 text-[14px] font-semibold text-td-cream focus-visible:outline focus-visible:outline-2 focus-visible:outline-td-gold/60">
                    {a.l}{a.pc && a.k !== "check" && a.k !== "call" ? ` ${a.pc}%` : ""} ›
                  </button>
                ))}
              </div>
              <p className="text-[12px] text-td-muted">Tap an action to see what happens next.</p>
            </div>

            <StrategyGrid cells={cells} acts={view.acts} selected={sel} onSelect={setSelCell} />

            <div className={`${panel} space-y-2`}>
              <div className="flex items-baseline justify-between">
                <span className="font-display text-[26px] font-bold uppercase tracking-[1px] text-td-cream">{cellName(i, j)}</span>
                <span className="text-[12px] capitalize text-td-muted">{cellKind(i, j)}</span>
              </div>
              <div className="flex h-3 overflow-hidden rounded-md">
                {selCellData.mix.map((m, a) => <div key={a} style={{ width: `${m * 100}%`, background: TONE_COLORS[actionTone(view.acts[a])] }} />)}
              </div>
              <div className="flex flex-wrap justify-between gap-x-3 text-[13px] text-td-cream">
                {view.acts.map((a, k) => <span key={k}>{a.l}{a.pc && a.k !== "check" && a.k !== "call" ? ` ${a.pc}%` : ""} <b>{pctText(selCellData.mix[k])}</b></span>)}
              </div>
              <div className="flex justify-between text-[13px] text-td-muted">
                <span>EV <b className="font-mono text-td-cream">{selCellData.ev.toFixed(2)}</b></span>
                <span>Equity <b className="font-mono text-td-cream">{pctText(selCellData.eq)}</b></span>
              </div>
            </div>
          </>
        )}

        <SecondaryButton type="button" onClick={onEdit}>Edit spot</SecondaryButton>
        <p className="pb-2 text-center text-[12px] leading-snug text-td-muted">Heads-up · river only. Ranges are estimates you can edit. Solver output is a guide, not a guarantee.</p>
      </div>
    </DrillScreen>
  );
}
