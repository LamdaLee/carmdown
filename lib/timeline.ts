/**
 * Journal timeline and search (spec §4-4). Pure functions.
 */
import { dayKey } from "./dates";
import {
  CONDITION_LABEL,
  GLUCOSE_CONTEXT_LABEL,
  SEVERITY_LABEL,
  SITE_LABEL,
  symptomLabel,
  type DailyJournal,
  type GlucoseEntry,
  type Medication,
  type MedicationLog,
  type SymptomEntry,
  type WeightEntry,
} from "./types";

export type EventKind = "weight" | "glucose" | "med" | "symptom";
export type TableForKind = "weight_entries" | "glucose_entries" | "medication_logs" | "symptom_entries";

export interface TimelineEvent {
  id: string;
  kind: EventKind;
  table: TableForKind;
  at: string; // ISO instant
  title: string;
  detail: string | null;
  note: string | null;
  tone?: "danger";
}

export interface TimelineSource {
  weight_entries: WeightEntry[];
  glucose_entries: GlucoseEntry[];
  medication_logs: MedicationLog[];
  symptom_entries: SymptomEntry[];
  medications: Medication[];
}

const STATUS = { taken: "먹음", late: "늦게 먹음", skipped: "건너뜀" } as const;

function events(src: TimelineSource): TimelineEvent[] {
  const medName = new Map(src.medications.map((m) => [m.id, m.name]));
  const out: TimelineEvent[] = [];
  for (const w of src.weight_entries) {
    const comp = [w.body_fat_pct != null && `체지방 ${w.body_fat_pct}%`, w.muscle_pct != null && `근육 ${w.muscle_pct}%`].filter(Boolean).join(" · ");
    out.push({ id: w.id, kind: "weight", table: "weight_entries", at: w.measured_at, title: `체중 ${Number(w.weight_kg).toFixed(1)}kg`, detail: [CONDITION_LABEL[w.condition], comp].filter(Boolean).join(" · "), note: w.note });
  }
  for (const g of src.glucose_entries) {
    out.push({ id: g.id, kind: "glucose", table: "glucose_entries", at: g.measured_at, title: `혈당 ${g.mg_dl}`, detail: GLUCOSE_CONTEXT_LABEL[g.context], note: g.note, tone: g.mg_dl < 70 ? "danger" : undefined });
  }
  for (const l of src.medication_logs) {
    const at = l.taken_at ?? l.scheduled_for;
    if (!at) continue;
    const dose = l.dose_mg != null ? ` ${Number(l.dose_mg).toFixed(1)}mg` : "";
    out.push({
      id: l.id,
      kind: "med",
      table: "medication_logs",
      at,
      title: `${medName.get(l.medication_id) ?? "약"}${dose}`,
      detail: [STATUS[l.status], l.injection_site && SITE_LABEL[l.injection_site]].filter(Boolean).join(" · "),
      note: l.note,
    });
  }
  for (const s of src.symptom_entries) {
    out.push({ id: s.id, kind: "symptom", table: "symptom_entries", at: s.occurred_at, title: symptomLabel(s.symptom), detail: [SEVERITY_LABEL[s.severity], s.duration_text].filter(Boolean).join(" · "), note: s.note, tone: s.severity === 3 ? "danger" : undefined });
  }
  return out;
}

/** All events of one Seoul day, oldest first. */
export function timelineForDay(src: TimelineSource, day: string): TimelineEvent[] {
  return events(src)
    .filter((e) => dayKey(e.at) === day)
    .sort((a, b) => a.at.localeCompare(b.at));
}

export interface SearchHit {
  date: string;
  source: "journal" | EventKind;
  text: string;
}

/** Case-insensitive text search over journal notes, symptoms and entry notes. Newest first. */
export function searchRecords(src: TimelineSource & { daily_journal: DailyJournal[] }, query: string): SearchHit[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const hits: SearchHit[] = [];
  for (const j of src.daily_journal) {
    if (j.note?.toLowerCase().includes(q)) hits.push({ date: j.journal_date, source: "journal", text: j.note });
  }
  for (const e of events(src)) {
    const hay = [e.kind === "symptom" ? e.title : null, e.note, e.kind === "symptom" ? e.detail : null].filter(Boolean).join(" · ");
    if (hay.toLowerCase().includes(q)) hits.push({ date: dayKey(e.at), source: e.kind, text: [e.title, e.note].filter(Boolean).join(" — ") });
  }
  return hits.sort((a, b) => b.date.localeCompare(a.date));
}
