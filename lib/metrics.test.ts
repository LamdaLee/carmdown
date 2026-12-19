import { describe, expect, it } from "vitest";
import { dayKey, zonedInstant } from "./dates";
import {
  bmi,
  changeFromStart,
  current7DayAverage,
  dailyWeights,
  daysSinceInjection,
  fatMassKg,
  glucoseSummary,
  isSmallChange,
  linearSlope,
  movingAverage7,
  muscleMassKg,
  phaseChanges,
  weeklyRate,
  type DailyValue,
  type WeightPoint,
} from "./metrics";
import { addDays } from "./dates";

const w = (day: string, hhmm: string, kg: number, condition: WeightPoint["condition"] = "morning_fasting"): WeightPoint => ({
  measured_at: zonedInstant(day, hhmm),
  weight_kg: kg,
  condition,
});

/** Daily series starting at `start`, one value per day. */
const series = (start: string, values: number[]): DailyValue[] =>
  values.map((value, i) => ({ date: addDays(start, i), value }));

describe("date boundary (Asia/Seoul)", () => {
  it("puts a 1 a.m. Seoul measurement on that Seoul day", () => {
    // 2026-12-19 01:00 KST == 2026-12-18 16:00 UTC
    expect(dayKey("2026-12-18T16:00:00Z")).toBe("2026-12-19");
    expect(dayKey("2026-12-18T14:59:00Z")).toBe("2026-12-18");
  });
});

describe("dailyWeights", () => {
  it("keeps only morning_fasting by default and the earliest value per day", () => {
    const d = dailyWeights([
      w("2026-12-01", "07:30", 90.4),
      w("2026-12-01", "06:10", 90.2),
      w("2026-12-01", "21:00", 91.5, "evening"),
      w("2026-12-02", "22:00", 91.0, "evening"),
    ]);
    expect(d).toEqual([{ date: "2026-12-01", value: 90.2 }]);
  });

  it("includes every condition when morningOnly is false", () => {
    const d = dailyWeights([w("2026-12-02", "22:00", 91.0, "evening")], { morningOnly: false });
    expect(d).toEqual([{ date: "2026-12-02", value: 91 }]);
  });
});

describe("movingAverage7", () => {
  it("averages the calendar window [day-6, day]", () => {
    const ma = movingAverage7(series("2026-12-01", [10, 20, 30, 40, 50, 60, 70, 80]));
    expect(ma[0].value).toBe(10);
    expect(ma[1].value).toBe(15);
    expect(ma[6].value).toBe(40); // 10..70
    expect(ma[7].value).toBe(50); // 20..80
  });

  it("uses calendar days, not record count, when days are missing", () => {
    const ma = movingAverage7([
      { date: "2026-12-01", value: 90 },
      { date: "2026-12-07", value: 88 },
      { date: "2026-12-08", value: 86 },
    ]);
    expect(ma[1].value).toBe(89); // 12-01..12-07
    expect(ma[2].value).toBe(87); // 12-02..12-08 drops 12-01
  });
});

describe("current7DayAverage / changeFromStart", () => {
  it("averages the last 7 days ending today", () => {
    const d = series("2026-12-01", [95, 94, 93, 92, 91, 90, 89, 88]);
    expect(current7DayAverage(d, "2026-12-08")).toBe(91); // 94..88
    expect(current7DayAverage(d, "2026-12-30")).toBeNull();
  });

  it("returns kg and percent", () => {
    expect(changeFromStart(87.4, 94.4)).toEqual({ kg: -7, pct: -7.4 });
    expect(changeFromStart(null, 94)).toBeNull();
    expect(changeFromStart(90, null)).toBeNull();
  });
});

describe("weeklyRate (21-day regression)", () => {
  it("is slope × 7", () => {
    const d = series("2026-12-01", Array.from({ length: 21 }, (_, i) => 90 - i * 0.1));
    expect(weeklyRate(d, "2026-12-21")).toBeCloseTo(-0.7, 5);
  });

  it("returns null with fewer than 4 records in the window", () => {
    const d = [
      { date: "2026-11-01", value: 99 }, // outside the window
      { date: "2026-12-10", value: 90 },
      { date: "2026-12-15", value: 89.5 },
      { date: "2026-12-20", value: 89 },
    ];
    expect(weeklyRate(d, "2026-12-21")).toBeNull();
    expect(weeklyRate([...d, { date: "2026-12-21", value: 88.8 }], "2026-12-21")).not.toBeNull();
  });

  it("linearSlope handles degenerate input", () => {
    expect(linearSlope([{ x: 1, y: 1 }])).toBeNull();
    expect(linearSlope([{ x: 1, y: 1 }, { x: 1, y: 2 }])).toBeNull();
    expect(linearSlope([{ x: 0, y: 0 }, { x: 2, y: 1 }])).toBe(0.5);
  });
});

describe("phaseChanges", () => {
  const phases = [
    { id: "p1", dose_mg: 2.5, started_on: "2026-10-01", ended_on: "2026-10-28" },
    { id: "p2", dose_mg: 5, started_on: "2026-10-29", ended_on: null },
  ];

  it("uses first-3 vs last-3 measured days per phase", () => {
    const d = series("2026-10-01", Array.from({ length: 50 }, (_, i) => 100 - i * 0.1));
    const [a, b] = phaseChanges(d, phases, "2026-11-19");
    expect(a.doseMg).toBe(2.5);
    expect(a.startWeight).toBe(99.9); // mean(100, 99.9, 99.8)
    expect(a.endWeight).toBe(97.4); // days 25..27 → 97.5, 97.4, 97.3
    expect(a.changeKg).toBe(-2.5);
    expect(a.weeklyRate).toBeCloseTo(-0.7, 5);
    expect(a.days).toBe(28);
    expect(b.endedOn).toBeNull();
    expect(b.days).toBe(22);
    expect(b.weeklyRate).toBeCloseTo(-0.7, 5);
  });

  it("returns nulls when a phase has fewer than 2 measured days", () => {
    const [a] = phaseChanges([{ date: "2026-10-05", value: 99 }], phases, "2026-11-19");
    expect(a.changeKg).toBeNull();
    expect(a.weeklyRate).toBeNull();
  });

  it("does not overlap first/last groups for short phases", () => {
    const [a] = phaseChanges(
      [
        { date: "2026-10-01", value: 100 },
        { date: "2026-10-08", value: 99 },
        { date: "2026-10-15", value: 98 },
      ],
      phases,
      "2026-11-19",
    );
    expect(a.startWeight).toBe(100);
    expect(a.endWeight).toBe(98);
    expect(a.weeklyRate).toBe(-1);
  });
});

describe("isSmallChange", () => {
  it("flags when the 7-day average moved < 0.5 kg over 21 days", () => {
    const flat = movingAverage7(series("2026-12-01", Array.from({ length: 21 }, (_, i) => 88 + (i % 2) * 0.3)));
    expect(isSmallChange(flat, "2026-12-21")).toBe(true);
  });

  it("does not flag a steady loss", () => {
    const losing = movingAverage7(series("2026-12-01", Array.from({ length: 21 }, (_, i) => 90 - i * 0.1)));
    expect(isSmallChange(losing, "2026-12-21")).toBe(false);
  });

  it("does not flag when data covers less than 14 days", () => {
    const short = movingAverage7(series("2026-12-12", Array.from({ length: 10 }, () => 88)));
    expect(isSmallChange(short, "2026-12-21")).toBe(false);
  });
});

describe("body composition and BMI", () => {
  it("computes fat/muscle kg and BMI", () => {
    expect(fatMassKg(88, 30)).toBe(26.4);
    expect(muscleMassKg(88, 35.5)).toBe(31.2);
    expect(fatMassKg(88, null)).toBeNull();
    expect(bmi(88, 175)).toBe(28.7);
    expect(bmi(88, null)).toBeNull();
  });
});

describe("glucoseSummary", () => {
  it("summarises fasting values in the window", () => {
    const g = (day: string, mg: number, context: "fasting" | "after_meal_2h" = "fasting") => ({
      measured_at: zonedInstant(day, "07:00"),
      mg_dl: mg,
      context,
    });
    const s = glucoseSummary(
      [g("2026-12-19", 84), g("2026-12-18", 68), g("2026-12-15", 100), g("2026-12-19", 180, "after_meal_2h"), g("2026-12-01", 50)],
      "2026-12-19",
      7,
    );
    expect(s).toEqual({ count: 3, avg: 84, min: 68, max: 100, below70: 1 });
    expect(glucoseSummary([], "2026-12-19", 7).avg).toBeNull();
  });
});

describe("daysSinceInjection", () => {
  const inj = [zonedInstant("2026-12-14", "09:00"), zonedInstant("2026-12-07", "09:00")];
  it("counts Seoul calendar days from the latest prior injection", () => {
    expect(daysSinceInjection(zonedInstant("2026-12-14", "20:00"), inj)).toBe(0);
    expect(daysSinceInjection(zonedInstant("2026-12-16", "01:00"), inj)).toBe(2);
    expect(daysSinceInjection(zonedInstant("2026-12-13", "23:00"), inj)).toBe(6);
    expect(daysSinceInjection(zonedInstant("2026-12-14", "08:00"), inj)).toBeNull(); // 7 days after the previous shot
    expect(daysSinceInjection(zonedInstant("2026-12-01", "08:00"), inj)).toBeNull();
    expect(daysSinceInjection(zonedInstant("2026-12-25", "08:00"), inj)).toBeNull();
  });
});
