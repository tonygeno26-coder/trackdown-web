"use client";

import { supabase } from "@/lib/supabase";
import { supabaseRemote, syncAnswers } from "@/lib/solver/sync";
import { useEffect, useMemo, useState } from "react";
import { DrillScreen, DrillHeader } from "@/components/train/shared";
import { PrimaryButton, SecondaryButton } from "@/components/ui";
import SolverTrainerScreen from "@/components/train/solver/SolverTrainerScreen";
import SolverDrillScreen from "@/components/train/solver/SolverDrillScreen";
import data from "@/lib/solver/drills/spots.json";
import {
  SKILLS, badges, bestStreak, currentStreak, dailyDrill, levelProgress, localAnswerStore, overallAvgLoss, skillStats, totalXp,
  type Answer, type DrillSpot,
} from "@/lib/solver/progress";

const SPOTS = data.spots as unknown as DrillSpot[];
const label = "text-[11px] font-semibold uppercase tracking-[1.5px] text-td-muted";
const panel = "rounded-td-lg border border-td-border/80 bg-td-surface/90 p-4 shadow-td-card";

type View = "home" | "drill" | "explore";

export default function SolverAcademyScreen({ onBack }: { onBack: () => void }) {
  const store = useMemo(() => localAnswerStore(), []);
  const [view, setView] = useState<View>("home");
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [drill, setDrill] = useState<DrillSpot[]>([]);

  // Storage only exists in the browser, so read it after mount
  useEffect(() => {
    setAnswers(store.load());
    // Back up to / restore from the server when signed in. Stays phone-only if that is not possible.
    let live = true;
    syncAnswers(store.load(), supabaseRemote(supabase)).then((r) => {
      if (!live || !r.synced) return;
      store.replace(r.merged);
      setAnswers(r.merged);
    });
    return () => {
      live = false;
    };
  }, [store]);

  function startDrill() {
    setDrill(dailyDrill(SPOTS, store.load(), new Date()));
    setView("drill");
  }
  function record(a: Answer) {
    store.add(a);
    setAnswers((cur) => [...cur, a]);
  }
  function leave() {
    const local = store.load();
    setAnswers(local);
    setView("home");
    syncAnswers(local, supabaseRemote(supabase)).then((r) => {
      if (!r.synced) return;
      store.replace(r.merged);
      setAnswers(r.merged);
    });
  }

  if (view === "explore") return <SolverTrainerScreen onBack={() => setView("home")} />;
  if (view === "drill") return <SolverDrillScreen spots={drill} onAnswer={record} onExit={leave} />;

  const xp = totalXp(answers);
  const lp = levelProgress(xp);
  const stats = skillStats(answers);
  const earned = badges(answers);
  const streak = currentStreak(answers);

  return (
    <DrillScreen>
      <DrillHeader title="Solver Academy" subtitle="Heads-up · river" onBack={onBack} />
      <div className="space-y-4">
        <div className={`${panel} space-y-3`}>
          <div className="flex items-baseline justify-between">
            <span className="font-display text-[26px] font-bold uppercase tracking-[1px] text-td-cream">Level {lp.level}</span>
            <span className="font-mono text-[13px] text-td-muted">{lp.into} / {lp.needed} XP</span>
          </div>
          <div className="h-2 overflow-hidden rounded bg-td-border" role="progressbar" aria-valuemin={0} aria-valuemax={lp.needed} aria-valuenow={lp.into} aria-label="Progress to next level">
            <div className="h-full bg-td-gradient-red" style={{ width: `${Math.min(100, (lp.into / lp.needed) * 100)}%` }} />
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[
              ["Streak", `${streak}d`],
              ["Spots", String(answers.length)],
              ["Avg leak", answers.length ? `${overallAvgLoss(answers).toFixed(2)} bb` : "–"],
            ].map(([k, v]) => (
              <div key={k} className="rounded-[14px] border border-td-border bg-td-bg px-3 py-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-[1.5px] text-td-muted">{k}</p>
                <p className="mt-1 font-mono text-[17px] font-bold text-td-cream">{v}</p>
              </div>
            ))}
          </div>
          {bestStreak(answers) > streak && <p className="text-[12px] text-td-muted">Best streak: {bestStreak(answers)} days</p>}
        </div>

        <PrimaryButton type="button" onClick={startDrill}>Daily drill · 10 spots</PrimaryButton>
        {answers.length === 0 && (
          <p className="-mt-2 text-center text-[13px] leading-snug text-td-muted">New here? Start with the daily drill. It takes about three minutes and you cannot get it wrong, only give up less or more value.</p>
        )}

        <div className={`${panel} space-y-3`}>
          <p className={label}>Skills</p>
          {SKILLS.map((k) => {
            const s = stats.find((x) => x.id === k.id)!;
            return (
              <div key={k.id} className="space-y-1">
                <div className="flex justify-between text-[14px] text-td-cream">
                  <span>{k.name}</span>
                  <span className="font-mono text-[12px] text-td-muted">{s.answered < 3 ? `${s.answered}/3 to rate` : `${Math.round(s.mastery * 100)}%`}</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded bg-td-border" role="img" aria-label={`${k.name} mastery ${Math.round(s.mastery * 100)} percent`}>
                  <div className="h-full bg-td-goldsoft" style={{ width: `${s.mastery * 100}%` }} />
                </div>
              </div>
            );
          })}
        </div>

        <div className={`${panel} space-y-3`}>
          <p className={label}>Badges</p>
          <div className="grid grid-cols-2 gap-2">
            {earned.map((b) => (
              <div key={b.id} className={`rounded-[14px] border px-3 py-2.5 ${b.earned ? "border-td-goldsoft/60 bg-td-bg" : "border-td-border bg-td-bg opacity-60"}`}>
                <p className={`text-[13px] font-semibold ${b.earned ? "text-td-cream" : "text-td-muted"}`}>{b.name}</p>
                <p className="text-[11px] leading-tight text-td-muted">{b.earned ? "Earned" : b.how}</p>
              </div>
            ))}
          </div>
        </div>

        <SecondaryButton type="button" onClick={() => setView("explore")}>Open the solver</SecondaryButton>
        <p className="pb-2 text-center text-[12px] leading-snug text-td-muted">Progress is saved on this phone only for now. Ranges are estimates.</p>
      </div>
    </DrillScreen>
  );
}
