"use client";

import { useMemo, useState } from "react";
import { DrillScreen, DrillHeader } from "@/components/train/shared";
import { PrimaryButton, SecondaryButton } from "@/components/ui";
import { PlayingCard } from "@/components/train/solver/PlayingCard";
import { drillActLabel, toEngineAct } from "@/components/train/solver/actionLabel";
import { GRADE_BANDS, GRADE_LABEL, evLoss, gradeFor, makeAnswer, type Answer, type DrillSpot, type Grade } from "@/lib/solver/progress";
import { TONE_COLORS, actionTone, boardFromText, pctText } from "@/lib/solver/spot";

const GRADE_COLOR: Record<Grade, string> = { approved: "#4ade80", close: "#f0b35a", costly: "#e0303f" };
const label = "text-[11px] font-semibold uppercase tracking-[1.5px] text-td-muted";

function situation(spot: DrillSpot): string {
  const pos = spot.hero === "oop" ? "You are out of position and act first." : "You are in position.";
  if (!spot.facing) return `${pos} Pot is ${spot.pot} big blinds.`;
  const size = spot.facing.label.toLowerCase().includes("all") ? "goes all-in" : `bets ${spot.facing.pc}% of the pot`;
  return `${pos} Your opponent ${size}. Pot is ${spot.pot} big blinds with their bet.`;
}

export default function SolverDrillScreen({
  spots,
  onAnswer,
  onExit,
}: {
  spots: DrillSpot[];
  onAnswer: (a: Answer) => void;
  onExit: () => void;
}) {
  const [i, setI] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);
  const [done, setDone] = useState<Answer[]>([]);

  const spot = spots[i];
  const total = useMemo(() => done.reduce((t, a) => t + a.xp, 0), [done]);

  function pick(a: number) {
    if (picked !== null || !spot) return;
    const ans = makeAnswer(spot, a);
    setPicked(a);
    setDone((d) => [...d, ans]);
    onAnswer(ans);
  }
  function next() {
    setPicked(null);
    setI((n) => n + 1);
  }

  if (!spot) {
    const approved = done.filter((a) => gradeFor(a.evLoss) === "approved").length;
    const avg = done.length ? done.reduce((t, a) => t + a.evLoss, 0) / done.length : 0;
    const review = done
      .filter((a) => a.evLoss >= GRADE_BANDS.approved)
      .sort((x, y) => y.evLoss - x.evLoss)
      .slice(0, 3)
      .map((a) => ({ a, spot: spots.find((s) => s.id === a.spotId) }))
      .filter((r): r is { a: Answer; spot: DrillSpot } => !!r.spot);
    return (
      <DrillScreen>
        <DrillHeader title="Solver drill" subtitle="Session complete" onBack={onExit} />
        <div className="space-y-4">
          <div className="rounded-td-lg border border-td-border/80 bg-td-surface/90 p-5 shadow-td-card">
            <p className="font-display text-[30px] font-bold uppercase tracking-[1px] text-td-cream">{done.length ? "Nice work" : "No spots yet"}</p>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {[
                ["XP", `+${total}`],
                ["Approved", `${approved}/${done.length}`],
                ["Avg leak", `${avg.toFixed(2)} bb`],
              ].map(([k, v]) => (
                <div key={k} className="rounded-[14px] border border-td-border bg-td-bg px-3 py-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-[1.5px] text-td-muted">{k}</p>
                  <p className="mt-1 font-mono text-[17px] font-bold text-td-cream">{v}</p>
                </div>
              ))}
            </div>
          </div>
          {review.length > 0 && (
            <div className="space-y-2 rounded-td-lg border border-td-border/80 bg-td-surface/90 p-4 shadow-td-card">
              <p className={label}>Worth another look</p>
              {review.map(({ a, spot: sp }) => {
                const top = sp.mix.indexOf(Math.max(...sp.mix));
                return (
                  <div key={a.spotId} className="border-t border-td-border/60 pt-2 first:border-t-0 first:pt-0">
                    <p className="text-[14px] text-td-cream">
                      <span className="font-mono font-bold">{sp.hand.join(" ")}</span> on {sp.board.join(" ")}
                    </p>
                    <p className="text-[13px] leading-snug text-td-muted">
                      You chose {drillActLabel(sp.acts[a.action])}. The solver mostly does {drillActLabel(sp.acts[top])} ({pctText(sp.mix[top])}). You gave up {a.evLoss.toFixed(2)} bb.
                    </p>
                  </div>
                );
              })}
            </div>
          )}
          <PrimaryButton type="button" onClick={onExit}>Back to progress</PrimaryButton>
        </div>
      </DrillScreen>
    );
  }

  const acts = spot.acts;
  const loss = picked === null ? 0 : evLoss(spot, picked);
  const grade = gradeFor(loss);
  const last = done[done.length - 1];

  return (
    <DrillScreen>
      <DrillHeader title="Solver drill" subtitle={`Spot ${i + 1} of ${spots.length}`} onBack={onExit} />
      <div className="space-y-4">
        <div className="flex items-center justify-between text-[13px] text-td-muted">
          <span>Spot {i + 1} of {spots.length}</span>
          <span className="font-mono font-bold text-td-goldsoft">+{total} XP</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded bg-td-border" role="progressbar" aria-valuemin={0} aria-valuemax={spots.length} aria-valuenow={i}>
          <div className="h-full bg-td-gradient-red" style={{ width: `${(i / spots.length) * 100}%` }} />
        </div>

        <div className="space-y-3 rounded-td-lg border border-td-border/80 bg-td-surface/90 p-4 shadow-td-card">
          <p className={label}>Board</p>
          <div className="flex gap-2">{boardFromText(spot.board).map((c) => <PlayingCard key={c} id={c} size="sm" />)}</div>
          <p className={label}>Your hand</p>
          <div className="flex items-end justify-between gap-3">
            <div className="flex gap-2">{boardFromText(spot.hand).map((c) => <PlayingCard key={c} id={c} />)}</div>
            <p className="max-w-[180px] text-right text-[14px] leading-snug text-td-cream">{situation(spot)}</p>
          </div>
        </div>

        {picked === null ? (
          <div className="space-y-2.5">
            <p className={label}>What do you do?</p>
            <div className={`grid gap-2.5 ${acts.length >= 4 ? "grid-cols-2" : "grid-cols-3"}`}>
              {acts.map((a, k) => (
                <button key={k} type="button" onClick={() => pick(k)} className="min-h-[64px] rounded-[20px] border border-td-border bg-td-surface font-display text-[20px] font-bold uppercase tracking-[1px] text-td-cream focus-visible:outline focus-visible:outline-2 focus-visible:outline-td-gold/60">
                  {drillActLabel(a)}
                </button>
              ))}
            </div>
            <p className="text-[13px] leading-snug text-td-muted">The solver often mixes. More than one answer can be right, so you are scored on how much value you give up, not on right or wrong.</p>
          </div>
        ) : (
          <div className="space-y-3 rounded-td-lg border-[1.5px] bg-td-surface/90 p-4 shadow-td-card" style={{ borderColor: GRADE_COLOR[grade] }} aria-live="polite">
            <div className="flex items-baseline justify-between">
              <span className="font-display text-[28px] font-bold uppercase tracking-[1px]" style={{ color: GRADE_COLOR[grade] }}>{GRADE_LABEL[grade]}</span>
              <span className="font-mono font-bold text-td-goldsoft">+{last?.xp ?? 0} XP</span>
            </div>
            <p className="text-[14px] leading-snug text-td-cream">
              You chose {drillActLabel(acts[picked])}. {pctText(spot.mix[picked])} of the time the solver does the same with this hand.
            </p>
            <div className="space-y-1.5">
              <p className={label}>The solver mixes</p>
              <div className="flex h-[26px] overflow-hidden rounded-[9px]">
                {spot.mix.map((m, k) => (
                  <div key={k} style={{ width: `${m * 100}%`, background: TONE_COLORS[actionTone(toEngineAct(acts[k]))] }} className="flex items-center overflow-hidden whitespace-nowrap pl-2 text-[12px] font-bold text-white">
                    {m > 0.2 ? drillActLabel(acts[k]) : ""}
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-x-3 text-[12px] text-td-muted">
                {spot.mix.map((m, k) => (m >= 0.01 ? <span key={k}>{drillActLabel(acts[k])} {pctText(m)}</span> : null))}
              </div>
            </div>
            <div className="flex justify-between text-[13px] text-td-muted">
              <span>Value given up</span>
              <span className="font-mono font-bold text-td-cream">{loss.toFixed(2)} bb</span>
            </div>
            <PrimaryButton type="button" onClick={next}>{i + 1 >= spots.length ? "Finish" : "Next spot"}</PrimaryButton>
          </div>
        )}

        <SecondaryButton type="button" onClick={onExit}>Exit drill</SecondaryButton>
        <p className="pb-2 text-center text-[12px] leading-snug text-td-muted">Heads-up · river only. Ranges are estimates, so treat results as practice, not gospel.</p>
      </div>
    </DrillScreen>
  );
}
