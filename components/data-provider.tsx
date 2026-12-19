"use client";

import type { RealtimePostgresChangesPayload, Session } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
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

export function DataProvider({ session, children }: { session: Session; children: React.ReactNode }) {
  const [rows, setRows] = useState<TableRows>(EMPTY);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { show: showToast } = useToast();

  const reload = useCallback(async () => {
    try {
      const sb = getSupabase();
      const results = await Promise.all(TABLES.map((t) => fetchAll(t.name, t.order)));
      const next = { ...EMPTY } as Record<TableName, unknown[]>;
      TABLES.forEach((t, i) => (next[t.name] = results[i]));
      setRows(next as unknown as TableRows);
      const { data: p, error: pe } = await sb.from("profiles").select("*").maybeSingle();
      if (pe) throw pe;
      setProfile(p ? normalize("profiles", p as Profile) : null);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  // Apply a single row change locally (used for optimistic updates and realtime).
  const applyRow = useCallback((table: TableName, row: { id: string }, op: "upsert" | "delete") => {
    setRows((prev) => {
      const list = prev[table] as { id: string }[];
      const rest = list.filter((r) => r.id !== row.id);
      return { ...prev, [table]: op === "delete" ? rest : [...rest, normalize(table, row)] };
    });
  }, []);

  useEffect(() => {
    // Initial load: kick off the fetch; state updates happen asynchronously.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
    const sb = getSupabase();
    const channel = sb
      .channel("db-changes")
      .on("postgres_changes", { event: "*", schema: "public" }, (payload: RealtimePostgresChangesPayload<{ id: string }>) => {
        const table = payload.table as TableName | "profiles";
        if (table === "profiles") {
          if (payload.eventType !== "DELETE") setProfile(normalize("profiles", payload.new as unknown as Profile));
          return;
        }
        if (!(table in EMPTY)) return;
        if (payload.eventType === "DELETE") applyRow(table, payload.old as { id: string }, "delete");
        else applyRow(table, payload.new, "upsert");
      })
      .subscribe();
    // Phones suspend sockets in the background: refetch when the app comes back.
    const onVisible = () => document.visibilityState === "visible" && void reload();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      void sb.removeChannel(channel);
    };
  }, [reload, applyRow]);

  const fail = useCallback((message: string, retry: () => void) => {
    showToast({ text: `저장하지 못했어요: ${message}`, tone: "danger", action: { label: "다시 시도", onClick: retry } });
  }, [showToast]);

  const value = useMemo<DataContextValue>(() => {
    const insert: DataContextValue["insert"] = async (table, row) => {
      const optimistic = { id: crypto.randomUUID(), user_id: session.user.id, ...row } as RowOf<typeof table>;
      applyRow(table, optimistic, "upsert");
      const { data, error } = await getSupabase().from(table).insert(optimistic).select().single();
      if (error) {
        applyRow(table, optimistic, "delete");
        fail(error.message, () => void insert(table, optimistic));
        return null;
      }
      applyRow(table, data, "upsert");
      return normalize(table, data);
    };
    const insertMany: DataContextValue["insertMany"] = async (table, list) => {
      let n = 0;
      for (let i = 0; i < list.length; i += 500) {
        const chunk = list.slice(i, i + 500);
        const { data, error } = await getSupabase().from(table).insert(chunk as never).select();
        if (error) {
          fail(error.message, () => void insertMany(table, list.slice(i)));
          break;
        }
        data.forEach((r) => applyRow(table, r, "upsert"));
        n += data.length;
      }
      return n;
    };
    const update: DataContextValue["update"] = async (table, id, patch) => {
      const before = (rows[table] as { id: string }[]).find((r) => r.id === id);
      if (before) applyRow(table, { ...before, ...patch }, "upsert");
      const { data, error } = await getSupabase().from(table).update(patch as never).eq("id", id).select().single();
      if (error) {
        if (before) applyRow(table, before, "upsert");
        fail(error.message, () => void update(table, id, patch));
        return false;
      }
      applyRow(table, data, "upsert");
      return true;
    };
    const upsert: DataContextValue["upsert"] = async (table, row, onConflict) => {
      const { data, error } = await getSupabase().from(table).upsert(row as never, { onConflict }).select().single();
      if (error) {
        fail(error.message, () => void upsert(table, row, onConflict));
        return null;
      }
      applyRow(table, data, "upsert");
      return normalize(table, data);
    };
    const remove: DataContextValue["remove"] = async (table, id) => {
      const before = (rows[table] as { id: string }[]).find((r) => r.id === id);
      if (before) applyRow(table, before, "delete");
      const { error } = await getSupabase().from(table).delete().eq("id", id);
      if (error) {
        if (before) applyRow(table, before, "upsert");
        fail(error.message, () => void remove(table, id));
        return false;
      }
      return true;
    };
    const saveProfile: DataContextValue["saveProfile"] = async (patch) => {
      const { data, error } = await getSupabase()
        .from("profiles")
        .upsert({ ...(profile ?? {}), ...patch, user_id: session.user.id })
        .select()
        .single();
      if (error) {
        fail(error.message, () => void saveProfile(patch));
        return false;
      }
      setProfile(normalize("profiles", data as Profile));
      return true;
    };
    return { ...rows, session, profile, loading, error, reload, insert, insertMany, update, upsert, remove, saveProfile };
  }, [rows, session, profile, loading, error, reload, applyRow, fail]);

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}
