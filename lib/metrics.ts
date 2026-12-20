/**
 * Pure calculation functions (spec §7). No I/O, no "now" — callers pass `today`
 * (a yyyy-MM-dd key in Asia/Seoul) so everything is deterministic and testable.
 */
import { addDays, dayKey, dayNumber, diffDays } from "./dates";
import type { DosePhase, GlucoseEntry, WeightCondition } from "./types";

export interface WeightPoint {
  measured_at: string;
  weight_kg: number;
  condition: WeightCondition;
  body_fat_pct?: number | null;
  muscle_pct?: number | null;
}

export interface DailyValue {
  date: string; // yyyy-MM-dd (Seoul)
  value: number;
}

const round = (n: number, digits = 1) => {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
};

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * One value per Seoul calendar day. With `morningOnly` (default) only
 * `morning_fasting` entries count. Multiple entries on one day → the earliest.
 */
export function dailyWeights(
  entries: WeightPoint[],
  { morningOnly = true }: { morningOnly?: boolean } = {},
): DailyValue[] {
  const byDay = new Map<string, WeightPoint>();
  for (const e of entries) {
    if (morningOnly && e.condition !== "morning_fasting") continue;
    const key = dayKey(e.measured_at);
    const prev = byDay.get(key);
    if (!prev || new Date(e.measured_at) < new Date(prev.measured_at)) byDay.set(key, e);
  }
  return [...byDay.entries()]
    .map(([date, e]) => ({ date, value: Number(e.weight_kg) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * 7-day moving average: for each day that has a value, the mean of all daily
 * values in the calendar window [day-6, day].
 */
export function movingAverage7(daily: DailyValue[]): DailyValue[] {
  const out: DailyValue[] = [];
  let start = 0;
  let sum = 0;
  for (let i = 0; i < daily.length; i++) {
    sum += daily[i].value;
    const windowStart = dayNumber(daily[i].date) - 6;
    while (dayNumber(daily[start].date) < windowStart) {
      sum -= daily[start].value;
      start++;
    }
    out.push({ date: daily[i].date, value: round(sum / (i - start + 1), 2) });
  }
  return out;
}

/** Mean of daily values within the last 7 days ending `today` (inclusive). */
export function current7DayAverage(daily: DailyValue[], today: string): number | null {
  const from = addDays(today, -6);
  const xs = daily.filter((d) => d.date >= from && d.date <= today).map((d) => d.value);
  return xs.length ? round(mean(xs), 2) : null;
}

/** Change from the starting weight, in kg and percent. */
export function changeFromStart(
  current: number | null,
  start: number | null | undefined,
): { kg: number; pct: number } | null {
  if (current == null || start == null || start <= 0) return null;
  const kg = current - start;
  return { kg: round(kg, 1), pct: round((kg / start) * 100, 1) };
}

/** Least-squares slope of y over x. Returns null with < 2 distinct x. */
export function linearSlope(points: { x: number; y: number }[]): number | null {
  if (points.length < 2) return null;
  const mx = mean(points.map((p) => p.x));
  const my = mean(points.map((p) => p.y));
  let num = 0;
  let den = 0;
  for (const p of points) {
    num += (p.x - mx) * (p.y - my);
    den += (p.x - mx) ** 2;
  }
  return den === 0 ? null : num / den;
}

/**
 * kg/week: regression slope × 7 over daily (morning fasting) values of the
 * last 21 days ending `today`. Fewer than 4 values → null (not shown).
 */
export function weeklyRate(daily: DailyValue[], today: string, windowDays = 21): number | null {
  const from = addDays(today, -(windowDays - 1));
  const pts = daily
    .filter((d) => d.date >= from && d.date <= today)
    .map((d) => ({ x: dayNumber(d.date), y: d.value }));
  if (pts.length < 4) return null;
  const slope = linearSlope(pts);
  return slope == null ? null : round(slope * 7, 2);
}

export interface PhaseChange {
  phaseId: string;
  doseMg: number;
  startedOn: string;
  endedOn: string | null;
  startWeight: number | null; // mean of first 3 days with values in the phase
  endWeight: number | null; // mean of last 3 days with values in the phase
  changeKg: number | null;
  weeklyRate: number | null;
  days: number;
}

/**
 * Per dose phase: mean of the first 3 measured days → mean of the last 3
 * measured days, and kg/week between the centres of those two groups.
 * Needs at least 2 measured days; groups shrink (but never overlap) when a
 * phase has fewer than 6 measured days.
 */
export function phaseChanges(
  daily: DailyValue[],
  phases: Pick<DosePhase, "id" | "dose_mg" | "started_on" | "ended_on">[],
  today: string,
): PhaseChange[] {
  return [...phases]
    .sort((a, b) => a.started_on.localeCompare(b.started_on))
    .map((p) => {
      const end = p.ended_on ?? today;
      const inPhase = daily.filter((d) => d.date >= p.started_on && d.date <= end);
      const base: PhaseChange = {
        phaseId: p.id,
        doseMg: Number(p.dose_mg),
        startedOn: p.started_on,
        endedOn: p.ended_on,
        startWeight: null,
        endWeight: null,
        changeKg: null,
        weeklyRate: null,
        days: diffDays(end, p.started_on) + 1,
      };
      if (inPhase.length < 2) return base;
      const k = Math.min(3, Math.floor(inPhase.length / 2));
      const first = inPhase.slice(0, k);
      const last = inPhase.slice(-k);
      const startW = mean(first.map((d) => d.value));
      const endW = mean(last.map((d) => d.value));
      const span =
        mean(last.map((d) => dayNumber(d.date))) - mean(first.map((d) => dayNumber(d.date)));
      return {
        ...base,
        startWeight: round(startW, 1),
        endWeight: round(endW, 1),
        changeKg: round(endW - startW, 1),
        weeklyRate: span > 0 ? round(((endW - startW) / span) * 7, 2) : null,
      };
    });
}

/** Scale-estimated fat / muscle mass in kg. */
export function fatMassKg(weightKg: number, bodyFatPct: number | null | undefined): number | null {
  return bodyFatPct == null ? null : round((weightKg * bodyFatPct) / 100, 1);
}
export function muscleMassKg(weightKg: number, musclePct: number | null | undefined): number | null {
  return musclePct == null ? null : round((weightKg * musclePct) / 100, 1);
}

export function bmi(weightKg: number | null, heightCm: number | null | undefined): number | null {
  if (weightKg == null || !heightCm) return null;
  const m = heightCm / 100;
  return round(weightKg / (m * m), 1);
}

/**
 * "Small change" flag (§7): over the last 21 days, max − min of the 7-day
 * moving average is < 0.5 kg. To avoid flagging on sparse data we require
 * moving-average points spanning at least 14 of those days.
 */
export function isSmallChange(ma: DailyValue[], today: string, thresholdKg = 0.5): boolean {
  const from = addDays(today, -20);
  const xs = ma.filter((d) => d.date >= from && d.date <= today);
  if (xs.length < 2) return false;
  if (diffDays(xs[xs.length - 1].date, xs[0].date) < 14) return false;
  const vals = xs.map((d) => d.value);
  return Math.max(...vals) - Math.min(...vals) < thresholdKg;
}

export interface GlucoseSummary {
  count: number;
  avg: number | null;
  min: number | null;
  max: number | null;
  below70: number;
}

/** Fasting glucose summary over the last `days` days ending `today`. */
export function glucoseSummary(
  entries: Pick<GlucoseEntry, "measured_at" | "mg_dl" | "context">[],
  today: string,
  days: number,
): GlucoseSummary {
  return glucoseSummaryBetween(entries, addDays(today, -(days - 1)), today);
}

/** Fasting glucose summary for Seoul days in [from, today] (inclusive). */
export function glucoseSummaryBetween(
  entries: Pick<GlucoseEntry, "measured_at" | "mg_dl" | "context">[],
  from: string,
  today: string,
): GlucoseSummary {
  const xs = entries
    .filter((e) => e.context === "fasting")
    .filter((e) => {
      const k = dayKey(e.measured_at);
      return k >= from && k <= today;
    })
    .map((e) => e.mg_dl);
  if (!xs.length) return { count: 0, avg: null, min: null, max: null, below70: 0 };
  return {
    count: xs.length,
    avg: Math.round(mean(xs)),
    min: Math.min(...xs),
    max: Math.max(...xs),
    below70: xs.filter((v) => v < 70).length,
  };
}

/**
 * Days (0–6) between the most recent injection at or before `at` and `at`,
 * counted in Seoul calendar days (injection day = 0). Null if none within 6 days.
 */
export function daysSinceInjection(at: string, injectionTimes: string[]): number | null {
  const t = new Date(at).getTime();
  let latest: string | null = null;
  for (const inj of injectionTimes) {
    const it = new Date(inj).getTime();
    if (it <= t && (latest == null || it > new Date(latest).getTime())) latest = inj;
  }
  if (!latest) return null;
  const d = diffDays(dayKey(at), dayKey(latest));
  return d >= 0 && d <= 6 ? d : null;
}

/**
 * Symptom × days-after-injection (0–6) counts. Symptoms not within 6 days of
 * a prior injection are ignored.
 */
export function symptomsByInjectionDay(
  symptoms: { occurred_at: string; symptom: string }[],
  injectionTimes: string[],
): { symptom: string; byDay: number[]; total: number }[] {
  const map = new Map<string, number[]>();
  for (const s of symptoms) {
    const d = daysSinceInjection(s.occurred_at, injectionTimes);
    if (d == null) continue;
    const row = map.get(s.symptom) ?? [0, 0, 0, 0, 0, 0, 0];
    row[d]++;
    map.set(s.symptom, row);
  }
  return [...map.entries()]
    .map(([symptom, byDay]) => ({ symptom, byDay, total: byDay.reduce((a, b) => a + b, 0) }))
    .sort((a, b) => b.total - a.total);
}
