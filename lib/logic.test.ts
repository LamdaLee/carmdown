import { describe, expect, it } from "vitest";
import { ALERT_TEXT, alertsForDay } from "./alerts";
import { zonedInstant } from "./dates";
import { checksForDay, daysUntilNext, groupByCategory, groupIntoPackets, phaseOn, refillDue, suggestSite } from "./schedule";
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

describe("groupIntoPackets", () => {
  const day = "2026-12-22"; // Tuesday
  const meds = [
    med({ id: "a", name: "혈당약", schedule: { type: "daily", slots: ["morning", "evening"] } }),
    med({ id: "b", name: "혈압약", schedule: { type: "daily", slots: ["morning"] }, sort_order: 1 }),
    med({ id: "c", name: "위장약", schedule: { type: "daily", slots: ["morning", "evening"] }, sort_order: 2 }),
    med({ id: "inj", name: "마운자로", kind: "injection", is_glp1: true, schedule: { type: "weekly", weekday: 2, slots: ["morning"] } }),
  ];
  const log = (id: string, slot: "morning" | "evening", status: MedicationLog["status"]): MedicationLog =>
    ({ id: `l-${id}-${slot}`, medication_id: id, scheduled_for: zonedInstant(day, slot === "morning" ? "08:00" : "19:00"), status }) as MedicationLog;

  it("packs 2+ oral meds per slot and keeps injections separate", () => {
    const g = groupIntoPackets(checksForDay(meds, [], day));
    expect(g.map((x) => (x.kind === "packet" ? `packet:${x.packet.slot}:${x.packet.items.length}` : `single:${x.item.medication.id}`))).toEqual([
      "single:inj",
      "packet:morning:3",
      "packet:evening:2",
    ]);
  });

  it("counts taken (incl. late) and settles only when every item has a record", () => {
    const logs = [log("a", "morning", "taken"), log("b", "morning", "late")];
    let p = groupIntoPackets(checksForDay(meds, logs, day)).find((x) => x.kind === "packet")!;
    expect(p.kind === "packet" && [p.packet.taken, p.packet.settled]).toEqual([2, false]);
    p = groupIntoPackets(checksForDay(meds, [...logs, log("c", "morning", "skipped")], day)).find((x) => x.kind === "packet")!;
    expect(p.kind === "packet" && [p.packet.taken, p.packet.settled]).toEqual([2, true]);
  });

  it("leaves a single oral med in a slot as a normal row", () => {
    const g = groupIntoPackets(checksForDay([meds[0]], [], day));
    expect(g.every((x) => x.kind === "single")).toBe(true);
  });
});

describe("groupByCategory", () => {
  it("keeps user order, merges same category, puts uncategorised last", () => {
    const g = groupByCategory([
      med({ id: "1", category: "당뇨약", sort_order: 0 }),
      med({ id: "2", category: null, sort_order: 1 }),
      med({ id: "3", category: "정신과약", sort_order: 2 }),
      med({ id: "4", category: " 당뇨약 ", sort_order: 3 }),
    ]);
    expect(g.map((x) => [x.category, x.meds.map((m) => m.id).join("")])).toEqual([
      ["당뇨약", "14"],
      ["정신과약", "3"],
      [null, "2"],
    ]);
  });
});
