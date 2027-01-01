import { describe, expect, it } from "vitest";
import type { Answer } from "../progress";
import { answerToRow, mergeAnswers, missingFrom, rowToAnswer, supabaseRemote, syncAnswers, type RemoteAnswers } from "../sync";

const a = (spotId: string, at: string, over: Partial<Answer> = {}): Answer => ({ spotId, skill: "value-bet", action: 1, evLoss: 0.5, xp: 10, at, ...over });

function fakeRemote(rows: Answer[] | null, failInsert = false) {
  const inserted: Answer[] = [];
  const r: RemoteAnswers = {
    fetch: async () => rows,
    insert: async (l) => { if (failInsert) return false; inserted.push(...l); return true; },
  };
  return { r, inserted };
}

describe("mergeAnswers", () => {
  it("unions and de-duplicates across time formats", () => {
    const m = mergeAnswers([a("s1", "2027-01-01T10:00:00.000Z"), a("s2", "2027-01-01T11:00:00.000Z")], [a("s1", "2027-01-01T10:00:00+00:00")]);
    expect(m.map((x) => x.spotId)).toEqual(["s1", "s2"]);
  });
  it("sorts oldest first and drops rows with a bad date", () => {
    const m = mergeAnswers([a("late", "2027-01-02T00:00:00Z"), a("bad", "nope")], [a("early", "2026-12-31T00:00:00Z")]);
    expect(m.map((x) => x.spotId)).toEqual(["early", "late"]);
  });
  it("keeps at most 2000", () => {
    const many = Array.from({ length: 2100 }, (_, i) => a(`s${i}`, new Date(1800000000000 + i * 1000).toISOString()));
    expect(mergeAnswers(many, [])).toHaveLength(2000);
  });
});

describe("syncAnswers", () => {
  it("stays local when the server is unavailable", async () => {
    const local = [a("s1", "2027-01-01T10:00:00Z")];
    const { r, inserted } = fakeRemote(null);
    const res = await syncAnswers(local, r);
    expect(res).toEqual({ merged: local, synced: false });
    expect(inserted).toHaveLength(0);
  });
  it("stays local when fetch throws", async () => {
    const res = await syncAnswers([a("s1", "2027-01-01T10:00:00Z")], { fetch: async () => { throw new Error("offline"); }, insert: async () => true });
    expect(res.synced).toBe(false);
  });
  it("pushes only what the server lacks and pulls what the phone lacks", async () => {
    const { r, inserted } = fakeRemote([a("old", "2026-12-30T00:00:00Z"), a("both", "2027-01-01T10:00:00Z")]);
    const res = await syncAnswers([a("both", "2027-01-01T10:00:00Z"), a("new", "2027-01-01T12:00:00Z")], r);
    expect(inserted.map((x) => x.spotId)).toEqual(["new"]);
    expect(res.merged.map((x) => x.spotId)).toEqual(["old", "both", "new"]);
    expect(res.synced).toBe(true);
  });
  it("reports not synced when the insert fails, but keeps the merged list", async () => {
    const { r } = fakeRemote([], true);
    const res = await syncAnswers([a("x", "2027-01-01T10:00:00Z")], r);
    expect(res.synced).toBe(false);
    expect(res.merged).toHaveLength(1);
  });
  it("is idempotent", async () => {
    const { r, inserted } = fakeRemote([a("x", "2027-01-01T10:00:00Z")]);
    await syncAnswers([a("x", "2027-01-01T10:00:00Z")], r);
    expect(inserted).toHaveLength(0);
  });
});

describe("rows", () => {
  it("round-trips", () => {
    const x = a("s1", "2027-01-01T10:00:00.000Z", { action: 2, evLoss: 0.1234 });
    const row = answerToRow(x, "u1");
    expect(row.user_id).toBe("u1");
    expect(rowToAnswer({ ...row, created_at: "2027-01-01T10:00:00+00:00" })).toEqual(x);
  });
  it("clamps values the table would reject", () => {
    const row = answerToRow(a("s", "2027-01-01T10:00:00Z", { evLoss: -1, xp: 500 }), "u");
    expect(row.ev_loss).toBe(0);
    expect(row.xp).toBe(100);
  });
  it("ignores rows it does not understand", () => {
    expect(rowToAnswer({ spot_id: "s", skill: "made-up", action: "1", ev_loss: 1, xp: 1, created_at: "2027-01-01T00:00:00Z" })).toBeNull();
    expect(rowToAnswer({ spot_id: "s", skill: "bluff", action: "x", ev_loss: 1, xp: 1, created_at: "2027-01-01T00:00:00Z" })).toBeNull();
  });
  it("missingFrom", () => {
    expect(missingFrom([a("a", "2027-01-01T00:00:00Z")], [a("a", "2027-01-01T00:00:00Z"), a("b", "2027-01-01T01:00:00Z")]).map((x) => x.spotId)).toEqual(["b"]);
  });
});

describe("supabaseRemote", () => {
  const client = (session: any, result: any) => ({
    auth: { getSession: async () => ({ data: { session } }) },
    from: () => ({
      select: () => ({ eq: () => ({ order: () => ({ limit: async () => result }) }) }),
      insert: async () => result,
    }),
  });
  it("is unavailable when signed out", async () => {
    expect(await supabaseRemote(client(null, { data: [], error: null }) as any).fetch()).toBeNull();
  });
  it("is unavailable when the table does not exist yet", async () => {
    expect(await supabaseRemote(client({ user: { id: "u" } }, { data: null, error: { code: "42P01" } }) as any).fetch()).toBeNull();
  });
  it("reads rows", async () => {
    const rows = [{ spot_id: "s", skill: "bluff", action: "0", ev_loss: "0.2", xp: 3, created_at: "2027-01-01T00:00:00Z" }];
    const got = await supabaseRemote(client({ user: { id: "u" } }, { data: rows, error: null }) as any).fetch();
    expect(got).toHaveLength(1);
    expect(got![0].evLoss).toBe(0.2);
  });
  it("insert reports failure", async () => {
    expect(await supabaseRemote(client({ user: { id: "u" } }, { error: { message: "no" } }) as any).insert([a("s", "2027-01-01T00:00:00Z")])).toBe(false);
  });
});
