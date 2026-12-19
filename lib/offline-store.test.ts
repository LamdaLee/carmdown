import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { offlineStore } from "./offline-store";

describe("offlineStore (IndexedDB via Dexie)", () => {
  it("queues ops per user in order and removes settled ones", async () => {
    const at = new Date().toISOString();
    const a = await offlineStore.enqueue({ kind: "insert", table: "weight_entries", row: { id: "1" }, at, userId: "u1" });
    await offlineStore.enqueue({ kind: "delete", table: "weight_entries", id: "1", at, userId: "u1" });
    await offlineStore.enqueue({ kind: "insert", table: "weight_entries", row: { id: "x" }, at, userId: "u2" });
    let q = await offlineStore.pending("u1");
    expect(q.map((o) => o.kind)).toEqual(["insert", "delete"]);
    await offlineStore.removeOps([a.seq!]);
    q = await offlineStore.pending("u1");
    expect(q.map((o) => o.kind)).toEqual(["delete"]);
    expect(await offlineStore.pending("u2")).toHaveLength(1);
  });

  it("saves and loads a snapshot", async () => {
    await offlineStore.saveSnapshot({ userId: "u1", savedAt: "t", rows: { weight_entries: [{ id: "1" }] }, profile: null });
    expect((await offlineStore.loadSnapshot("u1"))?.rows.weight_entries).toHaveLength(1);
    expect(await offlineStore.loadSnapshot("nobody")).toBeUndefined();
  });
});
