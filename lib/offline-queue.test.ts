import { describe, expect, it } from "vitest";
import { flushQueue, isNetworkError, overlayOps, type QueuedOp, type Remote, type RemoteError } from "./offline-queue";

/** In-memory fake server with updated_at bookkeeping. */
function fakeRemote(initial: Record<string, Record<string, unknown>[]> = {}, opts: { failAfter?: number } = {}) {
  const db: Record<string, Record<string, unknown>[]> = structuredClone(initial);
  let calls = 0;
  const net: RemoteError = { code: "", message: "TypeError: Failed to fetch" };
  const write = () => (opts.failAfter != null && ++calls > opts.failAfter ? net : null);
  const now = () => "2026-12-19T10:00:00.000Z"; // server clock when replaying
  const remote: Remote = {
    async insert(t, row) {
      const e = write();
      if (e) return e;
      if ((db[t] ??= []).some((r) => r.id === row.id)) return { code: "23505", message: "duplicate key" };
      db[t].push({ ...row, updated_at: now() });
      return null;
    },
    async update(t, id, patch) {
      const e = write();
      if (e) return e;
      const r = db[t]?.find((x) => x.id === id);
      if (r) Object.assign(r, patch, { updated_at: now() });
      return null;
    },
    async upsert(t, row, onConflict) {
      const e = write();
      if (e) return e;
      const keys = onConflict.split(",").filter((k) => k !== "user_id");
      const r = (db[t] ??= []).find((x) => keys.every((k) => x[k] === row[k]));
      if (r) Object.assign(r, row, { updated_at: now() });
      else db[t].push({ ...row, updated_at: now() });
      return null;
    },
    async remove(t, id) {
      const e = write();
      if (e) return e;
      db[t] = (db[t] ?? []).filter((x) => x.id !== id);
      return null;
    },
    async saveProfile(patch) {
      const e = write();
      if (e) return e;
      db.profiles = [{ ...(db.profiles?.[0] ?? {}), ...patch, updated_at: now() }];
      return null;
    },
    async updatedAt(t, match) {
      const r = (db[t] ?? []).find((x) => Object.entries(match).every(([k, v]) => x[k] === v));
      return (r?.updated_at as string) ?? null;
    },
  };
  return { db, remote };
}

const at = "2026-12-19T09:00:00.000Z";

describe("flushQueue", () => {
  it("replays inserts, updates, upserts and deletes in order", async () => {
    const { db, remote } = fakeRemote({ weight_entries: [{ id: "w0", weight_kg: 90, updated_at: "2026-12-18T00:00:00Z" }] });
    const ops: QueuedOp[] = [
      { kind: "insert", table: "weight_entries", row: { id: "w1", weight_kg: 88 }, at },
      { kind: "update", table: "weight_entries", id: "w0", patch: { weight_kg: 89.5 }, at },
      { kind: "upsert", table: "daily_journal", row: { journal_date: "2026-12-19", note: "x" }, onConflict: "user_id,journal_date", at },
      { kind: "delete", table: "weight_entries", id: "w1", at },
      { kind: "profile", patch: { height_cm: 172 }, at },
    ];
    const outcomes: string[] = [];
    const r = await flushQueue(ops, remote, (_op, o) => outcomes.push(o));
    expect(r).toEqual({ settled: 5, stoppedByNetwork: false });
    expect(outcomes).toEqual(["applied", "applied", "applied", "applied", "applied"]);
    expect(db.weight_entries.map((w) => [w.id, w.weight_kg])).toEqual([["w0", 89.5]]);
    expect(db.daily_journal[0].note).toBe("x");
    expect(db.profiles[0].height_cm).toBe(172);
  });

  it("does not treat its own earlier replayed write as a conflict", async () => {
    const { db, remote } = fakeRemote();
    const outcomes: string[] = [];
    await flushQueue(
      [
        { kind: "insert", table: "weight_entries", row: { id: "w1", weight_kg: 88 }, at },
        { kind: "update", table: "weight_entries", id: "w1", patch: { weight_kg: 88.2 }, at },
      ],
      remote,
      (_o, x) => outcomes.push(x),
    );
    expect(outcomes).toEqual(["applied", "applied"]);
    expect(db.weight_entries[0].weight_kg).toBe(88.2);
  });

  it("lets a newer server change win (updated_at 최신 우선)", async () => {
    const { db, remote } = fakeRemote({ weight_entries: [{ id: "w0", weight_kg: 90, updated_at: "2026-12-19T09:30:00Z" }] });
    const outcomes: string[] = [];
    await flushQueue([{ kind: "update", table: "weight_entries", id: "w0", patch: { weight_kg: 1 }, at }], remote, (_o, x) => outcomes.push(x));
    expect(outcomes).toEqual(["server_newer"]);
    expect(db.weight_entries[0].weight_kg).toBe(90);
  });

  it("treats a duplicate insert as already applied", async () => {
    const { remote } = fakeRemote({ weight_entries: [{ id: "w1" }] });
    const outcomes: string[] = [];
    await flushQueue([{ kind: "insert", table: "weight_entries", row: { id: "w1" }, at }], remote, (_o, x) => outcomes.push(x));
    expect(outcomes).toEqual(["duplicate"]);
  });

  it("stops at the first network error and keeps the rest", async () => {
    const { remote } = fakeRemote({}, { failAfter: 1 });
    const ops: QueuedOp[] = [
      { kind: "insert", table: "t", row: { id: "a" }, at },
      { kind: "insert", table: "t", row: { id: "b" }, at },
      { kind: "insert", table: "t", row: { id: "c" }, at },
    ];
    expect(await flushQueue(ops, remote)).toEqual({ settled: 1, stoppedByNetwork: true });
  });

  it("drops ops the server rejects", async () => {
    const remote = { ...fakeRemote().remote, insert: async () => ({ code: "23514", message: "check violation" }) };
    const outcomes: string[] = [];
    const r = await flushQueue([{ kind: "insert", table: "t", row: { id: "a" }, at }], remote, (_o, x) => outcomes.push(x));
    expect(r.settled).toBe(1);
    expect(outcomes).toEqual(["rejected"]);
  });
});

describe("isNetworkError", () => {
  it("classifies errors", () => {
    expect(isNetworkError({ code: "", message: "TypeError: Failed to fetch" })).toBe(true);
    expect(isNetworkError({ code: "23505", message: "duplicate" })).toBe(false);
    expect(isNetworkError({ code: "42501", message: "rls" }, false)).toBe(true);
    expect(isNetworkError(null)).toBe(false);
  });
});

describe("overlayOps", () => {
  it("keeps pending edits visible over server rows", () => {
    const rows = {
      weight_entries: [{ id: "w0", weight_kg: 90 }, { id: "w1", weight_kg: 89 }],
      medication_logs: [{ id: "l0", medication_id: "m", scheduled_for: "2026-12-18T23:00:00+00:00", status: "skipped" }],
    };
    const ops: QueuedOp[] = [
      { kind: "insert", table: "weight_entries", row: { id: "w2", weight_kg: 88 }, at },
      { kind: "update", table: "weight_entries", id: "w0", patch: { weight_kg: 89.9 }, at },
      { kind: "delete", table: "weight_entries", id: "w1", at },
      { kind: "upsert", table: "medication_logs", row: { id: "new", medication_id: "m", scheduled_for: "2026-12-18T23:00:00.000Z", status: "taken" }, onConflict: "user_id,medication_id,scheduled_for", at },
      { kind: "profile", patch: { height_cm: 172 }, at },
    ];
    const { rows: r, profile } = overlayOps(rows, { start_weight_kg: 94 }, ops);
    expect(r.weight_entries.map((w) => [w.id, w.weight_kg])).toEqual([["w0", 89.9], ["w2", 88]]);
    expect(r.medication_logs).toHaveLength(1);
    expect(r.medication_logs[0]).toMatchObject({ id: "l0", status: "taken" });
    expect(profile).toEqual({ start_weight_kg: 94, height_cm: 172 });
    expect(rows.weight_entries).toHaveLength(2); // input untouched
  });
});
