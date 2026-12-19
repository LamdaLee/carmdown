/**
 * Medication adherence (spec §4-3 복용 달력, §9-5 복용률). Pure functions.
 */
import { addDays } from "./dates";
import { checksForDay } from "./schedule";
import { DEFAULT_SLOT_TIMES, type Medication, type MedicationLog, type Slot } from "./types";

export type DayStatus = "all" | "partial" | "none" | "empty";

export interface DayAdherence {
  date: string;
  scheduled: number;
  taken: number;
  status: DayStatus; // empty = nothing due (yet)
}

/** A dose counts only if it was due after the med was registered and is already due. */
function counts(m: Medication, scheduledFor: string, now: Date): boolean {
  const t = new Date(scheduledFor).getTime();
  return t <= now.getTime() && (!m.created_at || t >= new Date(m.created_at).getTime());
}

const isTaken = (l: MedicationLog | null) => l != null && (l.status === "taken" || l.status === "late");

/**
 * Per-day adherence for active scheduled medications in [from, to].
 * Doses scheduled after `now` are not counted yet.
 */
export function dailyAdherence(
  meds: Medication[],
  logs: MedicationLog[],
  from: string,
  to: string,
  now: Date,
  slotTimes: Record<Slot, string> = DEFAULT_SLOT_TIMES,
): DayAdherence[] {
  const out: DayAdherence[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const due = checksForDay(meds, logs, d, slotTimes).filter((c) => counts(c.medication, c.scheduledFor, now));
    const taken = due.filter((c) => isTaken(c.log)).length;
    const status: DayStatus = due.length === 0 ? "empty" : taken === due.length ? "all" : taken === 0 ? "none" : "partial";
    out.push({ date: d, scheduled: due.length, taken, status });
  }
  return out;
}

export interface MedAdherence {
  medication: Medication;
  scheduled: number;
  taken: number;
  pct: number | null;
  missedDays: string[];
}

/** Per-medication adherence over [from, to]. */
export function medicationAdherence(
  meds: Medication[],
  logs: MedicationLog[],
  from: string,
  to: string,
  now: Date,
  slotTimes: Record<Slot, string> = DEFAULT_SLOT_TIMES,
): MedAdherence[] {
  const acc = new Map<string, MedAdherence>();
  for (const m of meds.filter((x) => x.is_active && x.schedule.type !== "as_needed")) {
    acc.set(m.id, { medication: m, scheduled: 0, taken: 0, pct: null, missedDays: [] });
  }
  for (let d = from; d <= to; d = addDays(d, 1)) {
    for (const c of checksForDay(meds, logs, d, slotTimes)) {
      if (!counts(c.medication, c.scheduledFor, now)) continue;
      const a = acc.get(c.medication.id);
      if (!a) continue;
      a.scheduled++;
      if (isTaken(c.log)) a.taken++;
      else if (a.missedDays[a.missedDays.length - 1] !== d) a.missedDays.push(d);
    }
  }
  return [...acc.values()].map((a) => ({ ...a, pct: a.scheduled ? Math.round((a.taken / a.scheduled) * 100) : null }));
}
