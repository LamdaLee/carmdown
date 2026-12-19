import { describe, expect, it } from "vitest";
import { zonedInstant } from "./dates";
import { dueNotices } from "./notify";
import type { Medication, MedicationLog } from "./types";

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
  ...over,
});

// 2026-12-21 is a Monday
const meds = [
  med({}),
  med({ id: "b", name: "혈압약", schedule: { type: "daily", slots: ["morning"] }, next_refill_date: "2026-12-24" }),
  med({ id: "g", name: "마운자로", kind: "injection", is_glp1: true, schedule: { type: "weekly", weekday: 1, slots: ["morning"] } }),
];
const phases = [{ id: "p", medication_id: "g", dose_mg: 5, started_on: "2026-11-01", ended_on: null }];
const at = (hhmm: string) => new Date(zonedInstant("2026-12-21", hhmm));

describe("dueNotices", () => {
  it("sends morning meds, injection and refill reminders in the window after 08:00", () => {
    const n = dueNotices({ now: at("08:10"), medications: meds, logs: [], phases });
    expect(n.map((x) => x.key)).toEqual(["inj:g:2026-12-21", "med:2026-12-21:morning", "refill:b:2026-12-24"]);
    expect(n[0].body).toContain("마운자로 5.0mg");
    expect(n[1].body).toBe("혈당약, 혈압약");
    expect(n[2].body).toContain("12월 24일");
  });

  it("sends nothing before the time or after the window", () => {
    expect(dueNotices({ now: at("07:55"), medications: meds, logs: [], phases })).toEqual([]);
    expect(dueNotices({ now: at("09:00"), medications: meds, logs: [], phases })).toEqual([]);
  });

  it("skips doses already logged and respects preferences", () => {
    const logs = [{ medication_id: "a", scheduled_for: zonedInstant("2026-12-21", "08:00"), status: "taken" } as MedicationLog];
    const n = dueNotices({ now: at("08:20"), medications: meds, logs, phases, prefs: { injection: false, refill: false } });
    expect(n.map((x) => x.body)).toEqual(["혈압약"]);
  });

  it("uses custom slot times", () => {
    const n = dueNotices({ now: at("19:35"), slotTimes: { evening: "19:30" }, medications: meds, logs: [], phases });
    expect(n.map((x) => x.key)).toEqual(["med:2026-12-21:evening"]);
  });
});
