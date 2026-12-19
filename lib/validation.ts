import { z } from "zod";

/** "" → null, "12.3" → 12.3; used for optional numeric inputs. */
const optNum = (min: number, max: number, label: string) =>
  z.preprocess(
    (v) => (v === "" || v == null ? null : Number(String(v).replace(",", "."))),
    z.number({ error: `${label}: 숫자를 입력하세요` }).min(min, `${label}: ${min} 이상`).max(max, `${label}: ${max} 이하`).nullable(),
  );
const reqNum = (min: number, max: number, label: string) =>
  z.preprocess(
    (v) => (v === "" || v == null ? undefined : Number(String(v).replace(",", "."))),
    z.number({ error: `${label}을(를) 입력하세요` }).min(min, `${label}: ${min} 이상`).max(max, `${label}: ${max} 이하`),
  );

export const weightSchema = z.object({
  weight_kg: reqNum(20, 300, "체중"),
  body_fat_pct: optNum(1, 80, "체지방률"),
  muscle_pct: optNum(1, 90, "근육률"),
  water_pct: optNum(1, 90, "체수분"),
  bone_kg: optNum(0, 20, "골질량"),
});

export const glucoseSchema = z.object({
  mg_dl: reqNum(20, 600, "혈당").pipe(z.number().int("혈당: 정수로 입력하세요")),
});

export const hba1cSchema = z.object({ value_pct: reqNum(3, 20, "당화혈색소") });

export const profileSchema = z.object({
  height_cm: optNum(50, 250, "키"),
  start_weight_kg: optNum(20, 300, "시작 체중"),
  fasting_glucose_min: optNum(20, 600, "목표 최소"),
  fasting_glucose_max: optNum(20, 600, "목표 최대"),
});

export const doseSchema = z.object({ dose_mg: reqNum(0.1, 99, "용량") });

/** First error message of a failed parse. */
export function firstError(r: { success: boolean; error?: z.ZodError }): string | null {
  return r.success ? null : (r.error?.issues[0]?.message ?? "입력값을 확인하세요");
}
