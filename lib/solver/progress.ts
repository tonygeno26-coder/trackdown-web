/**
 * Academy progress for the solver drills. Everything here is derived from the list of
 * answers; level, streak, accuracy and mastery are never stored. Pure functions, no React.
 */

export type SkillId = "value-bet" | "bluff" | "pot-control" | "bluff-catch" | "disciplined-fold";

export const SKILLS: { id: SkillId; name: string; blurb: string }[] = [
  { id: "value-bet", name: "Value betting", blurb: "Betting strong hands for value" },
  { id: "bluff", name: "Bluffing", blurb: "Betting weak hands that should bluff" },
  { id: "pot-control", name: "Pot control", blurb: "Checking hands that should not bet" },
  { id: "bluff-catch", name: "Bluff catching", blurb: "Calling when the price is right" },
  { id: "disciplined-fold", name: "Disciplined folds", blurb: "Letting go when you are beat" },
];

export interface DrillSpot {
  id: string;
  board: string[];
  pot: number;
  stack: number;
  hero: "oop" | "ip";
  hand: [string, string];
  facing: { label: string; pc: number | null } | null;
  acts: { k: string; l: string; pc: number | null }[];
  mix: number[]; // solver's mix across acts
  aev: number[]; // EV of each action for this hand, in big blinds
  eq: number;
  skill: SkillId;
}

export interface Answer {
  spotId: string;
  skill: SkillId;
  action: number;
  evLoss: number;
  xp: number;
  at: string; // ISO timestamp
}

// ------------------------------------------------------------------- grading

/** Bands are tunable; losses are in big blinds against the solver's own mix. */
export const GRADE_BANDS = { approved: 0.05, close: 0.3 } as const;
export type Grade = "approved" | "close" | "costly";

/** EV the solver's mix earns minus the EV of the action you picked, never below zero. */
export function evLoss(spot: Pick<DrillSpot, "mix" | "aev">, action: number): number {
  const best = spot.mix.reduce((t, m, i) => t + m * spot.aev[i], 0);
  return Math.max(0, best - spot.aev[action]);
}
export function gradeFor(loss: number): Grade {
  return loss < GRADE_BANDS.approved ? "approved" : loss < GRADE_BANDS.close ? "close" : "costly";
}
export const GRADE_LABEL: Record<Grade, string> = { approved: "Solver approved", close: "Close", costly: "Costly" };
const GRADE_XP: Record<Grade, number> = { approved: 20, close: 10, costly: 3 };
export function xpFor(loss: number): number {
  return GRADE_XP[gradeFor(loss)];
}

export function makeAnswer(spot: DrillSpot, action: number, now: Date = new Date()): Answer {
  const loss = evLoss(spot, action);
  return { spotId: spot.id, skill: spot.skill, action, evLoss: loss, xp: xpFor(loss), at: now.toISOString() };
}

// -------------------------------------------------------------------- levels

/** Level n needs 100 * n * (n - 1) / 2 total XP: 0, 100, 300, 600, 1000, ... */
export function levelForXp(xp: number): number {
  let level = 1;
  while (xp >= (100 * (level + 1) * level) / 2) level++;
  return level;
}
export function xpForLevel(level: number): number {
  return (100 * level * (level - 1)) / 2;
}
export function levelProgress(xp: number): { level: number; into: number; needed: number } {
  const level = levelForXp(xp);
  const base = xpForLevel(level);
  return { level, into: xp - base, needed: xpForLevel(level + 1) - base };
}
export function totalXp(answers: Answer[]): number {
  return answers.reduce((t, a) => t + a.xp, 0);
}

// ------------------------------------------------------------------- streaks

/** Local calendar day as YYYY-MM-DD. */
export function dayKey(d: Date): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}
function prevDay(key: string): string {
  const [y, m, d] = key.split("-").map(Number);
  return dayKey(new Date(y, m - 1, d - 1));
}
/** Consecutive days with at least one answer. Still alive if you last played yesterday. */
export function currentStreak(answers: Answer[], today: Date = new Date()): number {
  const days = new Set(answers.map((a) => dayKey(new Date(a.at))));
  let cursor = dayKey(today);
  if (!days.has(cursor)) cursor = prevDay(cursor);
  let n = 0;
  while (days.has(cursor)) {
    n++;
    cursor = prevDay(cursor);
  }
  return n;
}
export function bestStreak(answers: Answer[]): number {
  const days = [...new Set(answers.map((a) => dayKey(new Date(a.at))))].sort();
  let best = 0, run = 0, prev = "";
  for (const d of days) {
    run = prev && prevDay(d) === prev ? run + 1 : 1;
    prev = d;
    best = Math.max(best, run);
  }
  return best;
}

// -------------------------------------------------------------------- skills

export interface SkillStat {
  id: SkillId;
  answered: number;
  approvedShare: number; // last 10 answers
  avgLoss: number; // big blinds, last 10 answers
  mastery: number; // 0..1, zero until 3 answers
}
export function skillStats(answers: Answer[]): SkillStat[] {
  return SKILLS.map(({ id }) => {
    const mine = answers.filter((a) => a.skill === id).sort((a, b) => a.at.localeCompare(b.at));
    const recent = mine.slice(-10);
    const approved = recent.filter((a) => gradeFor(a.evLoss) === "approved").length;
    const avgLoss = recent.length ? recent.reduce((t, a) => t + a.evLoss, 0) / recent.length : 0;
    const share = recent.length ? approved / recent.length : 0;
    return { id, answered: mine.length, approvedShare: share, avgLoss, mastery: mine.length >= 3 ? share : 0 };
  });
}
export function overallAvgLoss(answers: Answer[]): number {
  return answers.length ? answers.reduce((t, a) => t + a.evLoss, 0) / answers.length : 0;
}

// -------------------------------------------------------------------- badges

export interface Badge { id: string; name: string; how: string; earned: boolean }
export function badges(answers: Answer[], today: Date = new Date()): Badge[] {
  const stats = skillStats(answers);
  const best = Math.max(bestStreak(answers), currentStreak(answers, today));
  let perfectRun = 0, run = 0;
  [...answers].sort((a, b) => a.at.localeCompare(b.at)).forEach((a) => {
    run = gradeFor(a.evLoss) === "approved" ? run + 1 : 0;
    perfectRun = Math.max(perfectRun, run);
  });
  return [
    { id: "first", name: "First spot", how: "Answer your first drill", earned: answers.length >= 1 },
    { id: "ten", name: "Ten spots", how: "Answer 10 drills", earned: answers.length >= 10 },
    { id: "fifty", name: "Fifty spots", how: "Answer 50 drills", earned: answers.length >= 50 },
    { id: "streak3", name: "3-day streak", how: "Drill 3 days in a row", earned: best >= 3 },
    { id: "streak7", name: "7-day streak", how: "Drill 7 days in a row", earned: best >= 7 },
    { id: "run5", name: "Five in a row", how: "5 solver-approved answers in a row", earned: perfectRun >= 5 },
    { id: "skill", name: "Skill master", how: "Reach 80% mastery in any skill", earned: stats.some((s) => s.mastery >= 0.8) },
  ];
}

// --------------------------------------------------------------- daily drill

function seeded(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}
function hashText(t: string): number {
  let h = 2166136261;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Same ten spots all day for the same answers. Weakest skills get more spots, and spots
 * you have not seen come before ones you have.
 */
export function dailyDrill(spots: DrillSpot[], answers: Answer[], today: Date = new Date(), n = 10): DrillSpot[] {
  const rand = seeded(hashText(dayKey(today)));
  const seen = new Map<string, number>();
  answers.forEach((a) => seen.set(a.spotId, (seen.get(a.spotId) ?? 0) + 1));
  const stats = new Map(skillStats(answers).map((s) => [s.id, s]));
  const pools = new Map<SkillId, DrillSpot[]>();
  for (const s of spots) {
    const arr = pools.get(s.skill) ?? [];
    arr.push(s);
    pools.set(s.skill, arr);
  }
  for (const arr of pools.values()) {
    arr.sort((a, b) => (seen.get(a.id) ?? 0) - (seen.get(b.id) ?? 0) || a.id.localeCompare(b.id));
  }
  const order = [...pools.keys()].sort((a, b) => (stats.get(a)!.mastery - stats.get(b)!.mastery) || a.localeCompare(b));
  const out: DrillSpot[] = [];
  const taken = new Set<string>();
  // Weakest skills first, then round-robin so nothing is left out
  let guard = 0;
  while (out.length < Math.min(n, spots.length) && guard++ < 1000) {
    for (const id of order) {
      const pool = pools.get(id)!;
      const pickFrom = pool.filter((s) => !taken.has(s.id)).slice(0, 4);
      if (!pickFrom.length) continue;
      const s = pickFrom[Math.floor(rand() * pickFrom.length)];
      taken.add(s.id);
      out.push(s);
      if (out.length >= n) break;
    }
  }
  // Shuffle with the same seed so the order is stable but not grouped by skill
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// ------------------------------------------------------------------- storage

export const STORAGE_KEY = "td.solver.answers.v1";
export interface AnswerStore {
  load(): Answer[];
  add(a: Answer): void;
  /** Overwrite the stored list (used after merging with the server copy). */
  replace(list: Answer[]): void;
}
/** Phone-local store. Wrapped in try/catch because storage can be missing or full. */
export function localAnswerStore(storage: Pick<Storage, "getItem" | "setItem"> | null = typeof window !== "undefined" ? window.localStorage : null): AnswerStore {
  return {
    load() {
      try {
        const raw = storage?.getItem(STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed.filter((a) => a && typeof a.spotId === "string" && typeof a.evLoss === "number") : [];
      } catch {
        return [];
      }
    },
    add(a) {
      try {
        const next = [...this.load(), a].slice(-2000);
        storage?.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* storage unavailable: progress simply is not saved */
      }
    },
    replace(list) {
      try {
        storage?.setItem(STORAGE_KEY, JSON.stringify(list.slice(-2000)));
      } catch {
        /* storage unavailable */
      }
    },
  };
}
