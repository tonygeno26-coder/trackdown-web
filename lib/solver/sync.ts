import type { Answer } from "./progress";
import { SKILLS } from "./progress";

/**
 * Sync for solver answers. The phone keeps working offline; the server copy is a backup and
 * lets progress follow the player to a new phone. It needs the `solver_progress` table, which
 * exists only as a draft migration until it is approved and applied. Until then every remote
 * call fails quietly and the app behaves exactly as before (phone-only).
 */
export interface RemoteAnswers {
  /** Returns null when the remote is unavailable (no table, offline, signed out). */
  fetch(): Promise<Answer[] | null>;
  /** Returns false if the insert did not go through. */
  insert(rows: Answer[]): Promise<boolean>;
}

const key = (a: Answer) => `${a.spotId}|${new Date(a.at).getTime()}`;

export function normalizeAnswer(a: Answer): Answer {
  return { ...a, at: new Date(a.at).toISOString() };
}

/** Union of both lists, de-duplicated by spot + time, oldest first. Pure. */
export function mergeAnswers(local: Answer[], remote: Answer[]): Answer[] {
  const seen = new Map<string, Answer>();
  for (const a of [...remote, ...local]) {
    if (Number.isNaN(new Date(a.at).getTime())) continue;
    const n = normalizeAnswer(a);
    if (!seen.has(key(n))) seen.set(key(n), n);
  }
  return [...seen.values()].sort((x, y) => x.at.localeCompare(y.at)).slice(-2000);
}

/** Answers present in `local` but not yet in `remote`. Pure. */
export function missingFrom(remote: Answer[], local: Answer[]): Answer[] {
  const have = new Set(remote.map(key));
  return local.filter((a) => !have.has(key(a)));
}

export interface SyncResult {
  merged: Answer[];
  /** true when the server was reachable and up to date afterwards */
  synced: boolean;
}

export async function syncAnswers(local: Answer[], remote: RemoteAnswers): Promise<SyncResult> {
  let theirs: Answer[] | null = null;
  try {
    theirs = await remote.fetch();
  } catch {
    theirs = null;
  }
  if (theirs === null) return { merged: local, synced: false };
  const merged = mergeAnswers(local, theirs);
  const toSend = missingFrom(theirs, merged);
  let ok = true;
  if (toSend.length) {
    try {
      ok = await remote.insert(toSend);
    } catch {
      ok = false;
    }
  }
  return { merged, synced: ok };
}

// -------------------------------------------------------------- Supabase remote

interface Row {
  spot_id: string;
  skill: string;
  action: string;
  ev_loss: number | string;
  xp: number;
  created_at: string;
}

export function rowToAnswer(r: Row): Answer | null {
  const skill = SKILLS.find((s) => s.id === r.skill)?.id;
  const action = Number(r.action);
  const evLoss = Number(r.ev_loss);
  if (!skill || !Number.isFinite(action) || !Number.isFinite(evLoss) || Number.isNaN(new Date(r.created_at).getTime())) return null;
  return { spotId: r.spot_id, skill, action, evLoss, xp: r.xp, at: new Date(r.created_at).toISOString() };
}

export function answerToRow(a: Answer, userId: string) {
  return {
    user_id: userId,
    spot_id: a.spotId,
    skill: a.skill,
    action: String(a.action),
    ev_loss: Math.max(0, Math.round(a.evLoss * 10000) / 10000),
    xp: Math.min(100, Math.max(0, Math.round(a.xp))),
    created_at: a.at,
  };
}

/** Minimal shape of the supabase client we use, so tests can fake it. */
export interface SupabaseLike {
  auth: { getSession(): Promise<{ data: { session: { user: { id: string; is_anonymous?: boolean } } | null } }> };
  from(table: string): any;
}

export function supabaseRemote(client: SupabaseLike): RemoteAnswers {
  return {
    async fetch() {
      const { data } = await client.auth.getSession();
      const uid = data.session?.user.id;
      if (!uid) return null;
      const { data: rows, error } = await client
        .from("solver_progress")
        .select("spot_id,skill,action,ev_loss,xp,created_at")
        .eq("user_id", uid)
        .order("created_at", { ascending: true })
        .limit(2000);
      if (error || !Array.isArray(rows)) return null; // table missing, offline, policy: stay local
      return rows.map(rowToAnswer).filter((a): a is Answer => a !== null);
    },
    async insert(list) {
      const { data } = await client.auth.getSession();
      const uid = data.session?.user.id;
      if (!uid) return false;
      const { error } = await client.from("solver_progress").insert(list.map((a) => answerToRow(a, uid)));
      return !error;
    },
  };
}
