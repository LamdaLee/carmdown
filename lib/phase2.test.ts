import { describe, expect, it } from "vitest";
import { dailyAdherence, medicationAdherence } from "./adherence";
import { addDays, zonedInstant } from "./dates";
import { symptomsByInjectionDay } from "./metrics";
import { buildReport, defaultPeriod, type ReportInput } from "./report";
import { searchRecords, timelineForDay } from "./timeline";
import type { Medication, MedicationLog, WeightEntry } from "./types";

const med = (over: Partial<Medication>): Medication => ({
  id: "a",
  name: "혈당약",
  kind: "oral",
  dose_text: null,
  schedule: { type: "daily", slots: ["morning", "evening"] },
  prescriber: null,
  refill_interval_days: null,
  next_refill_date: null,
  is_active: true,
  is_glp1: false,
  notes: null,
  sort_order: 0,
  created_at: zonedInstant("2026-12-01", "09:00"),
  ...over,
});
const log = (medId: string, day: string, hhmm: string, status: MedicationLog["status"] = "taken"): MedicationLog => ({
  id: `${medId}${day}${hhmm}`,
  medication_id: medId,
  scheduled_for: zonedInstant(day, hhmm),
  taken_at: status === "skipped" ? null : zonedInstant(day, hhmm),
  status,
  dose_mg: null,
  injection_site: null,
  note: null,
});

describe("adherence", () => {
  const meds = [med({})];
  const logs = [
    log("a", "2026-12-02", "08:00"),
    log("a", "2026-12-02", "19:00"),
    log("a", "2026-12-03", "08:00"),
    log("a", "2026-12-04", "08:00", "skipped"),
  ];
  const now = new Date(zonedInstant("2026-12-05", "12:00"));

  it("classifies days and ignores doses not yet due or before the med existed", () => {
    const d = dailyAdherence(meds, logs, "2026-11-30", "2026-12-06", now);
    expect(d.map((x) => x.status)).toEqual([
      "empty", // 11-30 before created_at
      "none", // 12-01: 08:00 dose predates registration (09:00) → only evening counts, 0/1
      "all",
      "partial",
      "none",
      "none", // 12-05 morning due, evening not yet
      "empty", // future
    ]);
    expect(d[1].scheduled).toBe(1);
    expect(d[5].scheduled).toBe(1);
  });

  it("computes per-med percent and missed days", () => {
    const [a] = medicationAdherence(meds, logs, "2026-12-02", "2026-12-04", now);
    expect(a.scheduled).toBe(6);
    expect(a.taken).toBe(3);
    expect(a.pct).toBe(50);
    expect(a.missedDays).toEqual(["2026-12-03", "2026-12-04"]);
  });
});

describe("symptomsByInjectionDay", () => {
  it("buckets by day after the latest prior injection", () => {
    const inj = [zonedInstant("2026-12-07", "08:00")];
    const t = symptomsByInjectionDay(
      [
        { occurred_at: zonedInstant("2026-12-07", "20:00"), symptom: "nausea" },
        { occurred_at: zonedInstant("2026-12-08", "10:00"), symptom: "nausea" },
        { occurred_at: zonedInstant("2026-12-09", "10:00"), symptom: "fatigue" },
        { occurred_at: zonedInstant("2026-12-01", "10:00"), symptom: "fatigue" }, // no prior injection
      ],
      inj,
    );
    expect(t[0]).toEqual({ symptom: "nausea", byDay: [1, 1, 0, 0, 0, 0, 0], total: 2 });
    expect(t[1].byDay[2]).toBe(1);
  });
});

const src = {
  medications: [med({})],
  medication_logs: [log("a", "2026-12-02", "08:00")],
  weight_entries: [{ id: "w", measured_at: zonedInstant("2026-12-02", "07:00"), weight_kg: 88.4, body_fat_pct: null, muscle_pct: null, water_pct: null, bone_kg: null, condition: "morning_fasting", source: "manual", note: "물 많이 마심" } as WeightEntry],
  glucose_entries: [{ id: "g", measured_at: zonedInstant("2026-12-02", "07:05"), mg_dl: 65, context: "fasting" as const, linked_symptom_id: null, note: null }],
  symptom_entries: [{ id: "s", occurred_at: zonedInstant("2026-12-02", "13:00"), symptom: "nausea", severity: 3 as const, duration_text: "1시간", note: "점심 후" }],
  daily_journal: [{ id: "j", journal_date: "2026-12-03", appetite: 2, energy: 3, mood: 3, note: "메스꺼워서 저녁 거름", discuss_at_visit: true }],
};

describe("timeline and search", () => {
  it("merges a day's events in time order", () => {
    const t = timelineForDay(src, "2026-12-02");
    expect(t.map((e) => e.kind)).toEqual(["weight", "glucose", "med", "symptom"]);
    expect(t[1].tone).toBe("danger");
    expect(t[3].title).toBe("메스꺼움");
    expect(timelineForDay(src, "2026-12-03")).toEqual([]);
  });
  it("searches journal notes, symptom labels and entry notes", () => {
    expect(searchRecords(src, "메스꺼").map((h) => h.source)).toEqual(["journal", "symptom"]);
    expect(searchRecords(src, "물 많이")[0].source).toBe("weight");
    expect(searchRecords(src, "  ")).toEqual([]);
  });
});

describe("report", () => {
  it("builds the visit summary for a period", () => {
    const weights = Array.from({ length: 30 }, (_, i) => ({
      ...src.weight_entries[0],
      id: `w${i}`,
      measured_at: zonedInstant(addDays("2026-11-10", i), "07:00"),
      weight_kg: 92 - i * 0.1,
      body_fat_pct: i === 0 ? 33 : i === 29 ? 32 : null,
    }));
    const input: ReportInput = {
      ...src,
      profile: { user_id: "u", height_cm: null, treatment_start_date: null, start_weight_kg: 95, fasting_glucose_min: null, fasting_glucose_max: null, timezone: "Asia/Seoul", slot_times: null, custom_symptoms: null },
      weight_entries: weights,
      dose_phases: [],
      hba1c_entries: [{ id: "h", measured_on: "2026-11-01", value_pct: 7.1 }],
      doctor_questions: [
        { id: "q1", question: "혈당약 줄여도 되나요?", answer: null, answered_on: null },
        { id: "q2", question: "답 들은 것", answer: "네", answered_on: "2026-11-01" },
      ],
    };
    const r = buildReport(input, "2026-11-20", "2026-12-09", new Date(zonedInstant("2026-12-09", "23:00")));
    expect(r.weight.current).toBeCloseTo(89.4, 1); // mean of 12-03..12-09 = 89.4
    expect(r.weight.changeFromStart?.kg).toBeCloseTo(-5.6, 1);
    expect(r.weight.changeInPeriod).toBeLessThan(0);
    expect(r.weight.weeklyRate).toBeCloseTo(-0.7, 5);
    expect(r.composition).toBeNull(); // only one composition entry inside the period
    expect(r.glucose.lows).toHaveLength(1);
    expect(r.hba1c?.value_pct).toBe(7.1);
    expect(r.topSymptoms).toEqual([{ symptom: "nausea", count: 1 }]);
    expect(r.severeSymptoms).toHaveLength(1);
    expect(r.openQuestions).toEqual(["혈당약 줄여도 되나요?"]);
    expect(r.discussNotes).toEqual([{ date: "2026-12-03", note: "메스꺼워서 저녁 거름" }]);
    expect(r.adherence[0].scheduled).toBeGreaterThan(0);
  });
  it("defaults the period to the last visit before today", () => {
    expect(defaultPeriod([{ visit_date: "2026-11-21" }, { visit_date: "2026-12-19" }], "2026-12-19")).toEqual({ from: "2026-11-21", to: "2026-12-19" });
    expect(defaultPeriod([], "2026-12-19").from).toBe("2026-11-22");
  });
});
