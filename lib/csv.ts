/**
 * CSV import helpers (spec §10–11). Pure functions so they can be unit-tested.
 */
import { fromZonedTime } from "date-fns-tz";
import { hourOf, TZ } from "./dates";
import type { GlucoseContext, WeightCondition } from "./types";

/**
 * Parse common date/time spellings as Asia/Seoul wall-clock time:
 *   2026-12-19 07:12, 2026.12.19 07:12:30, 2026/12/19, 20261219,
 *   2026. 12. 19. 오전 7:12 (Korean Excel / Samsung Health), ISO 8601 with offset.
 * A date without a time gets `defaultTime` (07:00). Returns an ISO instant or null.
 */
export function parseDateTime(raw: string, defaultTime = "07:00"): string | null {
  const s = raw.trim();
  if (!s) return null;
  // explicit offset / Z → trust it
  if (/\d{4}-\d{2}-\d{2}T.*(Z|[+-]\d{2}:?\d{2})$/.test(s)) {
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  const m = s.match(
    /^(\d{4})[-./\s]*(\d{1,2})[-./\s]*(\d{1,2})\.?(?:[T\s]+(오전|오후|AM|PM|am|pm)?\s*(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(오전|오후|AM|PM|am|pm)?)?$/,
  );
  if (!m) return null;
  const [, y, mo, d, ap1, hh, mm, ss, ap2] = m;
  const month = Number(mo);
  const day = Number(d);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  let hour: number;
  let minute: number;
  if (hh == null) {
    [hour, minute] = defaultTime.split(":").map(Number);
  } else {
    hour = Number(hh);
    minute = Number(mm);
    const ap = (ap1 ?? ap2)?.toLowerCase();
    if (ap === "오후" || ap === "pm") hour = hour % 12 + 12;
    if (ap === "오전" || ap === "am") hour = hour % 12;
  }
  if (hour > 23 || minute > 59) return null;
  const pad = (n: number | string) => String(n).padStart(2, "0");
  const local = `${y}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}:${pad(ss ?? 0)}`;
  const date = fromZonedTime(local, TZ);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** "88.4kg" / "88,4" / " 88.4 " → 88.4; "" → null; garbage → NaN */
export function parseNumber(raw: string | undefined): number | null {
  if (raw == null) return null;
  const s = raw.trim().replace(/,/g, ".").replace(/[^\d.+-]/g, "");
  if (!s) return null;
  return Number(s);
}

/** Weight condition guessed from the time of day (Seoul). */
export function conditionFromTime(iso: string): WeightCondition {
  const h = hourOf(iso);
  if (h >= 4 && h < 11) return "morning_fasting";
  if (h >= 17) return "evening";
  return "other";
}

const CONTEXT_WORDS: [RegExp, GlucoseContext][] = [
  [/식후|after/i, "after_meal_2h"],
  [/공복|fasting/i, "fasting"],
  [/식전|before/i, "before_meal"],
  [/자기\s*전|취침|bed/i, "bedtime"],
  [/증상|symptom/i, "symptom"],
];
export function parseGlucoseContext(raw: string | undefined): GlucoseContext | null {
  if (!raw?.trim()) return null;
  for (const [re, ctx] of CONTEXT_WORDS) if (re.test(raw)) return ctx;
  return "other";
}

/** Guess which CSV header holds each field. */
const HEADER_HINTS: Record<string, RegExp> = {
  date: /날짜|일시|시간|측정|date|time/i,
  weight: /^(체중|몸무게|weight)|체중\s*\(|weight\s*\(/i,
  body_fat: /체지방률|체지방\s*\(%|body\s*fat|fat\s*%/i,
  muscle: /근육률|골격근률|근육\s*\(%|muscle/i,
  water: /체수분|수분|water/i,
  bone: /골질량|골량|뼈|bone/i,
  glucose: /혈당|glucose|mg\/?dl/i,
  context: /상황|구분|context|type|tag/i,
};
export function guessColumns(headers: string[]): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const [field, re] of Object.entries(HEADER_HINTS)) out[field] = headers.find((h) => re.test(h)) ?? null;
  return out;
}

/** Key used to detect duplicates: same minute + same value. */
export function dupKey(iso: string, value: number): string {
  return `${iso.slice(0, 16)}|${Number(value).toFixed(1)}`;
}

export interface ImportResult<T> {
  rows: T[];
  duplicates: number;
  errors: { line: number; message: string }[];
}

type Raw = Record<string, string>;

export interface WeightImportRow {
  measured_at: string;
  weight_kg: number;
  body_fat_pct: number | null;
  muscle_pct: number | null;
  water_pct: number | null;
  bone_kg: number | null;
  condition: WeightCondition;
  source: "csv";
}

export function buildWeightRows(
  data: Raw[],
  cols: Record<string, string | null>,
  opts: { condition: WeightCondition | "auto"; existing: { measured_at: string; weight_kg: number }[] },
): ImportResult<WeightImportRow> {
  const seen = new Set(opts.existing.map((e) => dupKey(new Date(e.measured_at).toISOString(), e.weight_kg)));
  const res: ImportResult<WeightImportRow> = { rows: [], duplicates: 0, errors: [] };
  const opt = (r: Raw, c: string, lo: number, hi: number) => {
    const v = cols[c] ? parseNumber(r[cols[c]!]) : null;
    return v != null && Number.isFinite(v) && v >= lo && v <= hi ? v : null;
  };
  data.forEach((r, i) => {
    const line = i + 2; // header is line 1
    const at = cols.date ? parseDateTime(r[cols.date] ?? "") : null;
    if (!at) return res.errors.push({ line, message: "날짜를 읽을 수 없어요" });
    const kg = cols.weight ? parseNumber(r[cols.weight]) : null;
    if (kg == null || !Number.isFinite(kg) || kg < 20 || kg > 300) return res.errors.push({ line, message: "체중이 비었거나 범위(20–300) 밖이에요" });
    const weight_kg = Math.round(kg * 10) / 10;
    const key = dupKey(at, weight_kg);
    if (seen.has(key)) return void res.duplicates++;
    seen.add(key);
    res.rows.push({
      measured_at: at,
      weight_kg,
      body_fat_pct: opt(r, "body_fat", 1, 80),
      muscle_pct: opt(r, "muscle", 1, 90),
      water_pct: opt(r, "water", 1, 90),
      bone_kg: opt(r, "bone", 0, 20),
      condition: opts.condition === "auto" ? conditionFromTime(at) : opts.condition,
      source: "csv",
    });
  });
  return res;
}

export interface GlucoseImportRow {
  measured_at: string;
  mg_dl: number;
  context: GlucoseContext;
}

export function buildGlucoseRows(
  data: Raw[],
  cols: Record<string, string | null>,
  opts: { context: GlucoseContext; existing: { measured_at: string; mg_dl: number }[] },
): ImportResult<GlucoseImportRow> {
  const seen = new Set(opts.existing.map((e) => dupKey(new Date(e.measured_at).toISOString(), e.mg_dl)));
  const res: ImportResult<GlucoseImportRow> = { rows: [], duplicates: 0, errors: [] };
  data.forEach((r, i) => {
    const line = i + 2;
    const at = cols.date ? parseDateTime(r[cols.date] ?? "") : null;
    if (!at) return res.errors.push({ line, message: "날짜를 읽을 수 없어요" });
    const mg = cols.glucose ? parseNumber(r[cols.glucose]) : null;
    if (mg == null || !Number.isFinite(mg) || mg < 20 || mg > 600) return res.errors.push({ line, message: "혈당이 비었거나 범위(20–600) 밖이에요" });
    const mg_dl = Math.round(mg);
    const key = dupKey(at, mg_dl);
    if (seen.has(key)) return void res.duplicates++;
    seen.add(key);
    res.rows.push({ measured_at: at, mg_dl, context: (cols.context && parseGlucoseContext(r[cols.context])) || opts.context });
  });
  return res;
}
