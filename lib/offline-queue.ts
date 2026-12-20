/**
 * Offline input queue (spec §10 단계 2/§12-13). Writes made while offline are
 * stored as operations and replayed in order when the connection returns.
 *
 * Conflict rule: "updated_at 최신 우선" — an update/upsert/delete is skipped if
 * the server row was changed after the offline edit was made (op.at).
 * Pure logic: storage and the network are injected.
 */

export type QueuedOp =
  | { seq?: number; kind: "insert"; table: string; row: Record<string, unknown>; at: string }
  | { seq?: number; kind: "update"; table: string; id: string; patch: Record<string, unknown>; at: string }
  | { seq?: number; kind: "upsert"; table: string; row: Record<string, unknown>; onConflict: string; at: string }
  | { seq?: number; kind: "delete"; table: string; id: string; at: string }
  | { seq?: number; kind: "profile"; patch: Record<string, unknown>; at: string };

export interface RemoteError {
  code?: string;
  message: string;
}

/** What the queue needs from the server. Each call resolves to an error or null. */
export interface Remote {
  insert(table: string, row: Record<string, unknown>): Promise<RemoteError | null>;
  update(table: string, id: string, patch: Record<string, unknown>): Promise<RemoteError | null>;
  upsert(table: string, row: Record<string, unknown>, onConflict: string): Promise<RemoteError | null>;
  remove(table: string, id: string): Promise<RemoteError | null>;
  saveProfile(patch: Record<string, unknown>): Promise<RemoteError | null>;
  /** updated_at of the row matching all columns in `match`; null if no such row. */
  updatedAt(table: string, match: Record<string, unknown>): Promise<string | null | RemoteError>;
}

export type Outcome = "applied" | "server_newer" | "duplicate" | "rejected";

/** fetch failures surface in supabase-js as errors with an empty code. */
export function isNetworkError(e: RemoteError | null | undefined, online = true): boolean {
  if (!e) return false;
  if (!online) return true;
  return !e.code && /fetch|network|load failed|timed? ?out|ECONN/i.test(e.message);
}

const isErr = (v: unknown): v is RemoteError => typeof v === "object" && v !== null && "message" in v;

function conflictMatch(op: QueuedOp): { table: string; match: Record<string, unknown> } | null {
  switch (op.kind) {
    case "update":
    case "delete":
      return { table: op.table, match: { id: op.id } };
    case "upsert":
      return {
        table: op.table,
        match: Object.fromEntries(op.onConflict.split(",").filter((c) => c !== "user_id").map((c) => [c, op.row[c]])),
      };
    case "profile":
      return { table: "profiles", match: {} };
    default:
      return null;
  }
}

/**
 * Replay ops in order. Stops at the first network error and returns how many
 * ops were settled (applied, skipped or rejected) so the caller can drop them.
 */
export async function flushQueue(
  ops: QueuedOp[],
  remote: Remote,
  onSettled?: (op: QueuedOp, outcome: Outcome, error?: RemoteError) => void,
): Promise<{ settled: number; stoppedByNetwork: boolean }> {
  let settled = 0;
  // rows written earlier in this flush carry the server's new updated_at; don't treat that as a conflict
  const touched = new Set<string>();
  const keyOf = (table: string, match: Record<string, unknown>) => `${table}:${JSON.stringify(match)}`;
  for (const op of ops) {
    const cm = conflictMatch(op);
    if (cm && !touched.has(keyOf(cm.table, cm.match))) {
      const server = await remote.updatedAt(cm.table, cm.match);
      if (isErr(server)) {
        if (isNetworkError(server)) return { settled, stoppedByNetwork: true };
      } else if (server && new Date(server).getTime() > new Date(op.at).getTime()) {
        onSettled?.(op, "server_newer");
        settled++;
        continue;
      }
    }
    let err: RemoteError | null;
    switch (op.kind) {
      case "insert":
        err = await remote.insert(op.table, op.row);
        break;
      case "update":
        err = await remote.update(op.table, op.id, op.patch);
        break;
      case "upsert":
        err = await remote.upsert(op.table, op.row, op.onConflict);
        break;
      case "delete":
        err = await remote.remove(op.table, op.id);
        break;
      case "profile":
        err = await remote.saveProfile(op.patch);
        break;
    }
    if (isNetworkError(err)) return { settled, stoppedByNetwork: true };
    if (op.kind === "insert") touched.add(keyOf(op.table, { id: op.row.id }));
    else if (cm) touched.add(keyOf(cm.table, cm.match));
    if (!err) onSettled?.(op, "applied");
    else if (err.code === "23505" && op.kind === "insert") onSettled?.(op, "duplicate");
    else onSettled?.(op, "rejected", err);
    settled++;
  }
  return { settled, stoppedByNetwork: false };
}

type Rows = Record<string, { id: string; [k: string]: unknown }[]>;

/**
 * Apply still-pending ops on top of server rows so offline edits stay visible
 * after a refresh. Returns new arrays; inputs are not mutated.
 */
export function overlayOps<R extends Rows>(rows: R, profile: Record<string, unknown> | null, ops: QueuedOp[]) {
  const out: Rows = { ...rows };
  let prof = profile;
  for (const op of ops) {
    if (op.kind === "profile") {
      prof = { ...(prof ?? {}), ...op.patch };
      continue;
    }
    const list = out[op.table];
    if (!list) continue;
    if (op.kind === "insert") {
      out[op.table] = [...list.filter((r) => r.id !== op.row.id), op.row as { id: string }];
    } else if (op.kind === "update") {
      out[op.table] = list.map((r) => (r.id === op.id ? { ...r, ...op.patch } : r));
    } else if (op.kind === "delete") {
      out[op.table] = list.filter((r) => r.id !== op.id);
    } else {
      const keys = op.onConflict.split(",").filter((c) => c !== "user_id");
      const same = (r: Record<string, unknown>) =>
        keys.every((k) => String(r[k]) === String(op.row[k]) || (k.endsWith("_for") && new Date(String(r[k])).getTime() === new Date(String(op.row[k])).getTime()));
      const existing = list.find(same);
      const merged = { ...(existing ?? {}), ...op.row, id: (existing?.id ?? op.row.id) as string };
      out[op.table] = [...list.filter((r) => !same(r)), merged];
    }
  }
  return { rows: out as R, profile: prof };
}
