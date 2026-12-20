/**
 * Safety banners (spec §8). Wording is fixed by the spec — do not edit or add
 * new medical wording here.
 */
import { dayKey } from "./dates";
import type { GlucoseEntry, SymptomEntry } from "./types";

export const ALERT_TEXT = {
  glucoseLow:
    "혈당이 70 미만이에요. 사탕·주스 등으로 당을 보충하고 15분 뒤 다시 재 보세요. 다음 진료 때 꼭 말씀하세요.",
  glucoseVeryLow: "낮은 혈당이 반복되거나 매우 낮아요. 오늘 병원에 연락해 보세요.",
  abdominalPain: "심한 복통이 등까지 퍼지거나 계속되면 다음 주사 전에 바로 진료를 받으세요.",
  vomiting: "구토가 계속되면 탈수가 올 수 있어요. 병원에 연락해 보세요.",
} as const;

export const DISCLAIMER =
  "이 앱은 기록용이며 의학적 판단을 대신하지 않습니다. 약 용량 변경은 의료진과 상의하세요.";

export type AlertKind = keyof typeof ALERT_TEXT;

export interface Alert {
  kind: AlertKind;
  text: string;
  level: "danger" | "warning";
}

/** Symptoms after which we offer a "measure glucose now" button instead of a banner. */
export const GLUCOSE_CHECK_SYMPTOMS = ["dizziness", "sweating_tremor"];

/** Alerts for a single Seoul day, given all glucose and symptom entries. */
export function alertsForDay(
  day: string,
  glucose: Pick<GlucoseEntry, "measured_at" | "mg_dl">[],
  symptoms: Pick<SymptomEntry, "occurred_at" | "symptom" | "severity">[],
): Alert[] {
  const out: Alert[] = [];
  const g = glucose.filter((e) => dayKey(e.measured_at) === day);
  const low = g.filter((e) => e.mg_dl < 70);
  const veryLow = g.some((e) => e.mg_dl < 54) || low.length >= 2;
  if (veryLow) out.push({ kind: "glucoseVeryLow", text: ALERT_TEXT.glucoseVeryLow, level: "danger" });
  else if (low.length) out.push({ kind: "glucoseLow", text: ALERT_TEXT.glucoseLow, level: "danger" });

  const s = symptoms.filter((e) => dayKey(e.occurred_at) === day);
  if (s.some((e) => e.symptom === "abdominal_pain" && e.severity === 3))
    out.push({ kind: "abdominalPain", text: ALERT_TEXT.abdominalPain, level: "warning" });
  const vomits = s.filter((e) => e.symptom === "vomiting");
  if (vomits.length >= 2 || vomits.some((e) => e.severity === 3))
    out.push({ kind: "vomiting", text: ALERT_TEXT.vomiting, level: "warning" });
  return out;
}
