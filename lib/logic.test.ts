import { describe, expect, it } from "vitest";
import { ALERT_TEXT, alertsForDay } from "./alerts";
import { zonedInstant } from "./dates";
import { checksForDay, daysUntilNext, phaseOn, refillDue, suggestSite } from "./schedule";
import type { Medication, MedicationLog } from "./types";

const med = (over: Partial<Medication>): Medication => ({
  id: "m",
  name: "약",
  kind: "oral",
  dose_text: null,
  schedule: { type: "daily", slots: ["morning"] },
  prescriber: null,
  refill_interval_days: null,
  next_refill_date: null,
  is_active: true,
  is_glp1: false,
  notes: null,
  sort_order: 0,
  ...over,
});

describe("alertsForDay", () => {
  const g = (hhmm: string, mg: number) => ({ measured_at: zonedInstant("2026-12-19", hhmm), mg_dl: mg });
  it("shows the <70 banner once", () => {
    expect(alertsForDay("2026-12-19", [g("07:00", 65)], []).map((a) => a.text)).toEqual([ALERT_TEXT.glucoseLow]);
  });
  it("escalates on <54 or two lows the same day", () => {
    expect(alertsForDay("2026-12-19", [g("07:00", 52)], [])[0].kind).toBe("glucoseVeryLow");
    expect(alertsForDay("2026-12-19", [g("07:00", 65), g("10:00", 68)], [])[0].kind).toBe("glucoseVeryLow");
  });
  it("ignores other days and normal values", () => {
    expect(alertsForDay("2026-12-20", [g("07:00", 52)], [])).toEqual([]);
    expect(alertsForDay("2026-12-19", [g("07:00", 85)], [])).toEqual([]);
  });
  it("handles symptom rules", () => {
    const s = (symptom: string, severity: 1 | 2 | 3) => ({ occurred_at: zonedInstant("2026-12-19", "12:00"), symptom, severity });
    expect(alertsForDay("2026-12-19", [], [s("abdominal_pain", 2)])).toEqual([]);
    expect(alertsForDay("2026-12-19", [], [s("abdominal_pain", 3)])[0].kind).toBe("abdominalPain");
    expect(alertsForDay("2026-12-19", [], [s("vomiting", 1)])).toEqual([]);
    expect(alertsForDay("2026-12-19", [], [s("vomiting", 1), s("vomiting", 1)])[0].kind).toBe("vomiting");
    expect(alertsForDay("2026-12-19", [], [s("vomiting", 3)])[0].kind).toBe("vomiting");
  });
});

describe("checksForDay", () => {
  // 2026-12-19 is a Saturday (6); 2026-12-21 is a Monday (1)
  const meds = [
    med({ id: "a", schedule: { type: "daily", slots: ["morning", "evening"] } }),
    med({ id: "g", is_glp1: true, kind: "injection", schedule: { type: "weekly", weekday: 1, slots: ["morning"] } }),
    med({ id: "x", is_active: false }),
    med({ id: "p", schedule: { type: "as_needed" } }),
  ];
  it("creates daily items and weekly items only on their weekday", () => {
    expect(checksForDay(meds, [], "2026-12-19").map((c) => c.key)).toEqual(["a:morning", "a:evening"]);
    const mon = checksForDay(meds, [], "2026-12-21");
    expect(mon.map((c) => c.key)).toEqual(["a:morning", "g:morning", "a:evening"]);
    expect(mon[1].isInjection).toBe(true);
    expect(mon[0].scheduledFor).toBe("2026-12-20T23:00:00.000Z"); // 08:00 KST
  });
  it("matches existing logs by scheduled time", () => {
    const log = { id: "l", medication_id: "a", scheduled_for: "2026-12-18T23:00:00+00:00", status: "taken" } as MedicationLog;
    const c = checksForDay(meds, [log], "2026-12-19");
    expect(c[0].log?.id).toBe("l");
    expect(c[1].log).toBeNull();
  });
  it("computes D-day for weekly meds", () => {
    expect(daysUntilNext(meds[1], "2026-12-19")).toBe(2);
    expect(daysUntilNext(meds[1], "2026-12-21")).toBe(0);
    expect(daysUntilNext(meds[0], "2026-12-21")).toBeNull();
  });
});

describe("phases, sites, refills", () => {
  it("finds the phase for a day", () => {
    const phases = [
      { id: "1", medication_id: "g", dose_mg: 2.5, started_on: "2026-10-01", ended_on: "2026-10-28" },
      { id: "2", medication_id: "g", dose_mg: 5, started_on: "2026-10-29", ended_on: null },
    ];
    expect(phaseOn(phases, "g", "2026-10-28")?.id).toBe("1");
    expect(phaseOn(phases, "g", "2026-12-19")?.id).toBe("2");
    expect(phaseOn(phases, "g", "2026-09-01")).toBeNull();
  });
  it("recommends the least recently used site", () => {
    const logs = [
      { injection_site: "abdomen_left", taken_at: "2026-12-14T00:00:00Z" },
      { injection_site: "abdomen_right", taken_at: "2026-12-07T00:00:00Z" },
    ] as MedicationLog[];
    const s = suggestSite(logs);
    expect(s.last).toBe("abdomen_left");
    expect(s.recommended).toBe("thigh_left");
    expect(suggestSite([]).last).toBeNull();
  });
  it("flags refills from 3 days before", () => {
    expect(refillDue(med({ next_refill_date: "2026-12-22" }), "2026-12-19")).toBe(3);
    expect(refillDue(med({ next_refill_date: "2026-12-23" }), "2026-12-19")).toBeNull();
    expect(refillDue(med({ next_refill_date: "2026-12-18" }), "2026-12-19")).toBe(-1);
  });
});
