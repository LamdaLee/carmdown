/**
 * Visit summary (spec §9): one structured object for the printable report.
 */
import { medicationAdherence, type MedAdherence } from "./adherence";
import { addDays, dayKey } from "./dates";
import {
  changeFromStart,
  current7DayAverage,
  dailyWeights,
  glucoseSummaryBetween,
  movingAverage7,
  weeklyRate,
  type DailyValue,
  type GlucoseSummary,
} from "./metrics";
import { phaseOn } from "./schedule";
import {
  DEFAULT_SLOT_TIMES,
  type DailyJournal,
  type DosePhase,
  type GlucoseEntry,
  type Hba1cEntry,
  type Medication,
  type MedicationLog,
  type Profile,
  type SymptomEntry,
  type WeightEntry,
} from "./types";

export interface ReportInput {
  profile: Profile | null;
  medications: Medication[];
  dose_phases: DosePhase[];
  medication_logs: MedicationLog[];
  weight_entries: WeightEntry[];
  glucose_entries: GlucoseEntry[];
  hba1c_entries: Hba1cEntry[];
  symptom_entries: SymptomEntry[];
  daily_journal: DailyJournal[];
  doctor_questions: { id: string; question: string; answer: string | null; answered_on: string | null }[];
}

export interface Report {
  from: string;
  to: string;
  meds: Medication[];
  glp1: { name: string; doseMg: number; startedOn: string } | null;
  weight: {
    start: number | null; // profile start weight
    periodStart: number | null;
    current: number | null;
    changeInPeriod: number | null;
    changeFromStart: { kg: number; pct: number } | null;
    weeklyRate: number | null;
    series: DailyValue[]; // 7-day average within period
  };
  composition: { fromDate: string; toDate: string; fat: [number, number] | null; muscle: [number, number] | null } | null;
  glucose: GlucoseSummary & { lows: { at: string; mg: number }[] };
  hba1c: Hba1cEntry | null;
  adherence: MedAdherence[];
  topSymptoms: { symptom: string; count: number }[];
  severeSymptoms: SymptomEntry[];
  openQuestions: string[];
  discussNotes: { date: string; note: string }[];
}

const inRange = (k: string, from: string, to: string) => k >= from && k <= to;

export function buildReport(d: ReportInput, from: string, to: string, now: Date): Report {
  const daily = dailyWeights(d.weight_entries);
  const ma = movingAverage7(daily);
  // period start: 7-day average around the first day; fall back to the first value in the period
  const periodStart = current7DayAverage(daily, from) ?? daily.find((x) => inRange(x.date, from, to))?.value ?? null;
  const current = current7DayAverage(daily, to);
  const days = Math.max(1, Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1);

  const glp1Med = d.medications.find((m) => m.is_active && m.is_glp1);
  const phase = glp1Med ? phaseOn(d.dose_phases, glp1Med.id, to) : null;

  const comp = d.weight_entries
    .filter((w) => (w.body_fat_pct != null || w.muscle_pct != null) && inRange(dayKey(w.measured_at), from, to))
    .sort((a, b) => a.measured_at.localeCompare(b.measured_at));
  const c0 = comp[0];
  const c1 = comp[comp.length - 1];

  const glucoseIn = d.glucose_entries.filter((g) => inRange(dayKey(g.measured_at), from, to));
  const symptomsIn = d.symptom_entries.filter((s) => inRange(dayKey(s.occurred_at), from, to));
  const counts = new Map<string, number>();
  for (const s of symptomsIn) counts.set(s.symptom, (counts.get(s.symptom) ?? 0) + 1);

  const slotTimes = { ...DEFAULT_SLOT_TIMES, ...(d.profile?.slot_times ?? {}) };

  return {
    from,
    to,
    meds: d.medications.filter((m) => m.is_active).sort((a, b) => a.sort_order - b.sort_order),
    glp1: glp1Med && phase ? { name: glp1Med.name, doseMg: Number(phase.dose_mg), startedOn: phase.started_on } : null,
    weight: {
      start: d.profile?.start_weight_kg ?? null,
      periodStart,
      current,
      changeInPeriod: periodStart != null && current != null ? Math.round((current - periodStart) * 10) / 10 : null,
      changeFromStart: changeFromStart(current, d.profile?.start_weight_kg),
      weeklyRate: weeklyRate(daily, to, Math.max(days, 7)),
      series: ma.filter((x) => inRange(x.date, from, to)),
    },
    composition:
      c0 && c1 && c0 !== c1
        ? {
            fromDate: dayKey(c0.measured_at),
            toDate: dayKey(c1.measured_at),
            fat: c0.body_fat_pct != null && c1.body_fat_pct != null ? [Number(c0.body_fat_pct), Number(c1.body_fat_pct)] : null,
            muscle: c0.muscle_pct != null && c1.muscle_pct != null ? [Number(c0.muscle_pct), Number(c1.muscle_pct)] : null,
          }
        : null,
    glucose: {
      ...glucoseSummaryBetween(d.glucose_entries, from, to),
      lows: glucoseIn.filter((g) => g.mg_dl < 70).sort((a, b) => a.measured_at.localeCompare(b.measured_at)).map((g) => ({ at: g.measured_at, mg: g.mg_dl })),
    },
    hba1c: [...d.hba1c_entries].filter((h) => h.measured_on <= to).sort((a, b) => b.measured_on.localeCompare(a.measured_on))[0] ?? null,
    adherence: medicationAdherence(d.medications, d.medication_logs, from, to, now, slotTimes),
    topSymptoms: [...counts.entries()].map(([symptom, count]) => ({ symptom, count })).sort((a, b) => b.count - a.count).slice(0, 5),
    severeSymptoms: symptomsIn.filter((s) => s.severity === 3).sort((a, b) => a.occurred_at.localeCompare(b.occurred_at)),
    openQuestions: d.doctor_questions.filter((q) => !q.answered_on && !q.answer).map((q) => q.question),
    discussNotes: d.daily_journal
      .filter((j) => j.discuss_at_visit && j.note && inRange(j.journal_date, from, to))
      .sort((a, b) => a.journal_date.localeCompare(b.journal_date))
      .map((j) => ({ date: j.journal_date, note: j.note! })),
  };
}

/** Default report period: day of the last visit (before today) → today; else the last 28 days. */
export function defaultPeriod(visits: { visit_date: string }[], today: string): { from: string; to: string } {
  const last = visits.map((v) => v.visit_date).filter((v) => v < today).sort().pop();
  return { from: last ?? addDays(today, -27), to: today };
}
