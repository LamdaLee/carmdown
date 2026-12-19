"use client";

import type { RealtimePostgresChangesPayload, Session } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { flushQueue, isNetworkError, overlayOps, type QueuedOp, type Remote } from "@/lib/offline-queue";
import { offlineStore, type StoredOp } from "@/lib/offline-store";
import { getSupabase } from "@/lib/supabase";
import type {
  DailyJournal,
  DoctorQuestion,
  DosePhase,
  GlucoseEntry,
  Hba1cEntry,
  Medication,
  MedicationLog,
  Profile,
  SymptomEntry,
  Visit,
  WeightEntry,
} from "@/lib/types";
import { useToast } from "./ui/toast";

export interface TableRows {
  medications: Medication[];
  dose_phases: DosePhase[];
  medication_logs: MedicationLog[];
  weight_entries: WeightEntry[];
  glucose_entries: GlucoseEntry[];
  hba1c_entries: Hba1cEntry[];
  symptom_entries: SymptomEntry[];
  daily_journal: DailyJournal[];
  doctor_questions: DoctorQuestion[];
  visits: Visit[];
}
export type TableName = keyof TableRows;
type RowOf<T extends TableName> = TableRows[T][number];

const TABLES: { name: TableName; order: string }[] = [
  { name: "medications", order: "sort_order" },
  { name: "dose_phases", order: "started_on" },
  { name: "medication_logs", order: "scheduled_for" },
  { name: "weight_entries", order: "measured_at" },
  { name: "glucose_entries", order: "measured_at" },
  { name: "hba1c_entries", order: "measured_on" },
  { name: "symptom_entries", order: "occurred_at" },
  { name: "daily_journal", order: "journal_date" },
  { name: "doctor_questions", order: "created_at" },
  { name: "visits", order: "visit_date" },
];

const EMPTY: TableRows = {
  medications: [],
  dose_phases: [],
  medication_logs: [],
  weight_entries: [],
  glucose_entries: [],
  hba1c_entries: [],
  symptom_entries: [],
  daily_journal: [],
  doctor_questions: [],
  visits: [],
};

// Postgres numerics arrive as strings; coerce the numeric columns we compute with.
const NUMERIC: Record<string, string[]> = {
  weight_entries: ["weight_kg", "body_fat_pct", "muscle_pct", "water_pct", "bone_kg"],
  dose_phases: ["dose_mg"],
  medication_logs: ["dose_mg"],
  hba1c_entries: ["value_pct"],
  profiles: ["height_cm", "start_weight_kg"],
};
function normalize<T>(table: string, row: T): T {
  const cols = NUMERIC[table];
  if (!cols) return row;
  const r = { ...row } as Record<string, unknown>;
  for (const c of cols) if (r[c] != null) r[c] = Number(r[c]);
  return r as T;
}

async function fetchAll(table: string, order: string) {
  const sb = getSupabase();
  const page = 1000; // PostgREST default max rows
  const rows: unknown[] = [];
  for (let from = 0; ; from += page) {
    const { data, error } = await sb.from(table).select("*").order(order).range(from, from + page - 1);
    if (error) throw error;
    rows.push(...data.map((r) => normalize(table, r)));
    if (data.length < page) break;
  }
  return rows;
}

interface DataContextValue extends TableRows {
  session: Session;
  profile: Profile | null;
  loading: boolean;
  error: string | null;
  /** true when the last attempt to reach the server failed for network reasons */
  offline: boolean;
  /** writes saved on this device that the server has not received yet */
  pendingCount: number;
  /** replay queued writes now */
  sync: () => Promise<void>;
  reload: () => Promise<void>;
  insert: <T extends TableName>(table: T, row: Partial<RowOf<T>>) => Promise<RowOf<T> | null>;
  insertMany: <T extends TableName>(table: T, rows: Partial<RowOf<T>>[]) => Promise<number>;
  update: <T extends TableName>(table: T, id: string, patch: Partial<RowOf<T>>) => Promise<boolean>;
  upsert: <T extends TableName>(table: T, row: Partial<RowOf<T>>, onConflict: string) => Promise<RowOf<T> | null>;
  remove: (table: TableName, id: string) => Promise<boolean>;
  saveProfile: (patch: Partial<Profile>) => Promise<boolean>;
}

const DataContext = createContext<DataContextValue | null>(null);

export function useData() {
  const v = useContext(DataContext);
  if (!v) throw new Error("useData outside DataProvider");
  return v;
}

/** supabase-js implementation of the queue's Remote interface. */
function supabaseRemote(userId: string): Remote {
  const sb = () => getSupabase();
  const err = (e: { code?: string; message: string } | null) => (e ? { code: e.code, message: e.message } : null);
  return {
    insert: async (t, row) => err((await sb().from(t).insert(row as never)).error),
    update: async (t, id, patch) => err((await sb().from(t).update(patch as never).eq("id", id)).error),
    // id is left to the server: a row another device already created keeps its id
    upsert: async (t, row, onConflict) => {
      const { id: _omit, ...rest } = row;
      void _omit;
      return err((await sb().from(t).upsert(rest as never, { onConflict })).error);
    },
    remove: async (t, id) => err((await sb().from(t).delete().eq("id", id)).error),
    saveProfile: async (patch) => err((await sb().from("profiles").upsert({ ...patch, user_id: userId } as never)).error),
    updatedAt: async (t, match) => {
      const { data, error } = await sb().from(t).select("updated_at").match(match).maybeSingle();
      if (error) return { code: error.code, message: error.message };
      return (data as { updated_at?: string } | null)?.updated_at ?? null;
    },
  };
}

/**
 * Data layer. Every write goes to an outbox in IndexedDB first, shows up
 * immediately (pending writes are layered over server data), then is sent.
 * Offline, writes stay queued and are replayed when the connection returns.
 */
export function DataProvider({ session, children }: { session: Session; children: React.ReactNode }) {
  const userId = session.user.id;
  const [server, setServer] = useState<{ rows: TableRows; profile: Profile | null }>({ rows: EMPTY, profile: null });
  const [pending, setPending] = useState<StoredOp[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const { show: showToast } = useToast();
  const flushing = useRef(false);
  const flushAgain = useRef(false);

  const reload = useCallback(async () => {
    try {
      const sb = getSupabase();
      const results = await Promise.all(TABLES.map((t) => fetchAll(t.name, t.order)));
      const next = { ...EMPTY } as Record<TableName, unknown[]>;
      TABLES.forEach((t, i) => (next[t.name] = results[i]));
      const { data: p, error: pe } = await sb.from("profiles").select("*").maybeSingle();
      if (pe) throw pe;
      const prof = p ? normalize("profiles", p as Profile) : null;
      setServer({ rows: next as unknown as TableRows, profile: prof });
      void offlineStore.saveSnapshot({ userId, savedAt: new Date().toISOString(), rows: next, profile: prof });
      setError(null);
      setOffline(false);
    } catch (e) {
      const message = e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e);
      if (isNetworkError({ code: (e as { code?: string })?.code, message }, navigator.onLine)) setOffline(true);
      else setError(message);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  // Apply a server-confirmed change to server state (realtime, flushed ops).
  const applyServer = useCallback((table: TableName, row: { id: string }, op: "upsert" | "delete") => {
    setServer((prev) => {
      const list = prev.rows[table] as { id: string }[];
      const rest = list.filter((r) => r.id !== row.id);
      return { ...prev, rows: { ...prev.rows, [table]: op === "delete" ? rest : [...rest, normalize(table, row)] } };
    });
  }, []);

  const sync = useCallback(async () => {
    if (flushing.current) {
      flushAgain.current = true;
      return;
    }
    flushing.current = true;
    try {
      do {
        flushAgain.current = false;
        const ops = await offlineStore.pending(userId);
        if (!ops.length) break;
        const done: StoredOp[] = [];
        const applied: StoredOp[] = [];
        const rejected: string[] = [];
        let older = 0;
        const { stoppedByNetwork } = await flushQueue(ops, supabaseRemote(userId), (op, outcome, e) => {
          done.push(op as StoredOp);
          if (outcome === "applied" || outcome === "duplicate") applied.push(op as StoredOp);
          else if (outcome === "server_newer") older++;
          else rejected.push(e?.message ?? "");
        });
        if (done.length) {
          await offlineStore.removeOps(done.map((o) => o.seq!));
          // fold applied writes into server state so nothing flickers before the refetch
          setServer((prev) => {
            const o = overlayOps(prev.rows as unknown as Record<string, { id: string }[]>, prev.profile as Record<string, unknown> | null, applied);
            return { rows: o.rows as unknown as TableRows, profile: o.profile as Profile | null };
          });
        }
        setPending(await offlineStore.pending(userId));
        if (rejected.length) showToast({ text: `저장하지 못한 기록 ${rejected.length}개: ${rejected[0]}`, tone: "danger" });
        if (older) showToast({ text: `다른 기기에서 더 최근에 고친 기록 ${older}개는 그쪽 내용으로 두었어요.` });
        setOffline(stoppedByNetwork);
        if (stoppedByNetwork) break;
        if (done.length) void reload();
      } while (flushAgain.current);
    } finally {
      flushing.current = false;
    }
  }, [userId, reload, showToast]);

  useEffect(() => {
    let cancelled = false;
    // Show the last snapshot and queued writes first (works offline), then refresh.
    void (async () => {
      const [snap, ops] = await Promise.all([offlineStore.loadSnapshot(userId), offlineStore.pending(userId)]);
      if (cancelled) return;
      if (snap) {
        setServer({ rows: { ...EMPTY, ...(snap.rows as Partial<TableRows>) }, profile: snap.profile as Profile | null });
        setLoading(false);
      }
      setPending(ops);
      await reload();
      if (!cancelled) await sync();
    })();
    const sb = getSupabase();
    const channel = sb
      .channel("db-changes")
      .on("postgres_changes", { event: "*", schema: "public" }, (payload: RealtimePostgresChangesPayload<{ id: string }>) => {
        const table = payload.table as TableName | "profiles";
        if (table === "profiles") {
          if (payload.eventType !== "DELETE") setServer((prev) => ({ ...prev, profile: normalize("profiles", payload.new as unknown as Profile) }));
          return;
        }
        if (!(table in EMPTY)) return;
        if (payload.eventType === "DELETE") applyServer(table, payload.old as { id: string }, "delete");
        else applyServer(table, payload.new, "upsert");
      })
      .subscribe();
    // Phones suspend sockets in the background: refetch and replay when the app comes back.
    const onVisible = () => {
      if (document.visibilityState === "visible") void reload().then(sync);
    };
    const onOnline = () => void sync().then(reload);
    const onOffline = () => setOffline(true);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      void sb.removeChannel(channel);
    };
  }, [userId, reload, sync, applyServer]);

  const visible = useMemo(() => {
    const o = overlayOps(server.rows as unknown as Record<string, { id: string }[]>, server.profile as Record<string, unknown> | null, pending);
    const rows = Object.fromEntries(Object.entries(o.rows).map(([t, list]) => [t, list.map((r) => normalize(t, r))])) as unknown as TableRows;
    return { rows, profile: o.profile ? normalize("profiles", o.profile as unknown as Profile) : null };
  }, [server, pending]);

  const value = useMemo<DataContextValue>(() => {
    const at = () => new Date().toISOString();
    const queue = async (op: QueuedOp) => {
      const stored = await offlineStore.enqueue({ ...op, userId } as StoredOp);
      setPending((p) => [...p, stored]);
      void sync();
    };
    const find = (table: TableName, id: string) => (visible.rows[table] as { id: string }[]).find((r) => r.id === id);

    const insert: DataContextValue["insert"] = async (table, row) => {
      const full = { id: crypto.randomUUID(), user_id: userId, ...row } as RowOf<typeof table>;
      await queue({ kind: "insert", table, row: full as unknown as Record<string, unknown>, at: at() });
      return normalize(table, full);
    };
    const update: DataContextValue["update"] = async (table, id, patch) => {
      await queue({ kind: "update", table, id, patch: patch as Record<string, unknown>, at: at() });
      return true;
    };
    const upsert: DataContextValue["upsert"] = async (table, row, onConflict) => {
      const full = { id: crypto.randomUUID(), user_id: userId, ...row } as Record<string, unknown>;
      // keep the id of an existing row with the same conflict key
      const keys = onConflict.split(",").filter((k) => k !== "user_id");
      const existing = (visible.rows[table] as unknown as Record<string, unknown>[]).find((r) =>
        keys.every((k) => String(r[k]) === String(full[k]) || (k.endsWith("_for") && new Date(String(r[k])).getTime() === new Date(String(full[k])).getTime())),
      );
      if (existing) full.id = existing.id;
      await queue({ kind: "upsert", table, row: full, onConflict, at: at() });
      return normalize(table, { ...(existing ?? {}), ...full } as unknown as RowOf<typeof table>);
    };
    const remove: DataContextValue["remove"] = async (table, id) => {
      if (!find(table, id)) return false;
      await queue({ kind: "delete", table, id, at: at() });
      return true;
    };
    const saveProfile: DataContextValue["saveProfile"] = async (patch) => {
      await queue({ kind: "profile", patch: patch as Record<string, unknown>, at: at() });
      return true;
    };
    // Bulk CSV import goes straight to the server (needs a connection).
    const insertMany: DataContextValue["insertMany"] = async (table, list) => {
      let n = 0;
      for (let i = 0; i < list.length; i += 500) {
        const chunk = list.slice(i, i + 500);
        const { data, error } = await getSupabase().from(table).insert(chunk as never).select();
        if (error) {
          const net = isNetworkError(error, navigator.onLine);
          showToast({
            text: net ? "인터넷에 연결된 뒤 다시 가져와 주세요" : `저장하지 못했어요: ${error.message}`,
            tone: "danger",
            action: { label: "다시 시도", onClick: () => void insertMany(table, list.slice(i)) },
          });
          break;
        }
        data.forEach((r) => applyServer(table, r, "upsert"));
        n += data.length;
      }
      return n;
    };
    return {
      ...visible.rows,
      profile: visible.profile,
      session,
      loading,
      error,
      offline,
      pendingCount: pending.length,
      sync,
      reload,
      insert,
      insertMany,
      update,
      upsert,
      remove,
      saveProfile,
    };
  }, [visible, pending.length, session, userId, loading, error, offline, sync, reload, applyServer, showToast]);

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}
