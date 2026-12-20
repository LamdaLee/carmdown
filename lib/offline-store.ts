"use client";

import Dexie, { type Table } from "dexie";
import type { QueuedOp } from "./offline-queue";

/** A queued write, tagged with the account it belongs to. */
export type StoredOp = QueuedOp & { seq?: number; userId: string };

export interface Snapshot {
  userId: string;
  savedAt: string;
  rows: Record<string, unknown[]>;
  profile: unknown;
}

class OfflineDB extends Dexie {
  queue!: Table<StoredOp, number>;
  snapshots!: Table<Snapshot, string>;
  constructor() {
    super("today-body");
    this.version(1).stores({ queue: "++seq, userId", snapshots: "userId" });
  }
}

let db: OfflineDB | null = null;
let memoryQueue: StoredOp[] = []; // fallback when IndexedDB is unavailable
let memorySeq = 1;

function getDb(): OfflineDB | null {
  if (typeof indexedDB === "undefined") return null;
  db ??= new OfflineDB();
  return db;
}

async function attempt<T>(fn: (d: OfflineDB) => Promise<T>, fallback: () => T): Promise<T> {
  const d = getDb();
  if (!d) return fallback();
  try {
    return await fn(d);
  } catch {
    return fallback();
  }
}

export const offlineStore = {
  async enqueue(op: StoredOp): Promise<StoredOp> {
    return attempt(
      async (d) => ({ ...op, seq: await d.queue.add(op) }),
      () => {
        const o = { ...op, seq: memorySeq++ };
        memoryQueue.push(o);
        return o;
      },
    );
  },
  async pending(userId: string): Promise<StoredOp[]> {
    return attempt(
      (d) => d.queue.where("userId").equals(userId).sortBy("seq"),
      () => memoryQueue.filter((o) => o.userId === userId),
    );
  },
  async removeOps(seqs: number[]): Promise<void> {
    await attempt(
      (d) => d.queue.bulkDelete(seqs),
      () => void (memoryQueue = memoryQueue.filter((o) => !seqs.includes(o.seq!))),
    );
  },
  async saveSnapshot(s: Snapshot): Promise<void> {
    await attempt((d) => d.snapshots.put(s), () => undefined);
  },
  async loadSnapshot(userId: string): Promise<Snapshot | undefined> {
    return attempt((d) => d.snapshots.get(userId), () => undefined);
  },
};
