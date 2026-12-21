// Row types mirror supabase/migrations/*_init.sql

export type Slot = "morning" | "noon" | "evening" | "bedtime";

export type Schedule =
  | { type: "daily"; slots: Slot[] }
  | { type: "weekly"; weekday: number; slots: Slot[] }
  | { type: "as_needed" };

export type WeightCondition = "morning_fasting" | "after_meal" | "evening" | "other";
export type GlucoseContext =
  | "fasting"
  | "before_meal"
  | "after_meal_2h"
  | "bedtime"
  | "symptom"
  | "other";
export type InjectionSite =
  | "abdomen_left"
  | "abdomen_right"
  | "thigh_left"
  | "thigh_right"
  | "arm_left"
  | "arm_right";
export type LogStatus = "taken" | "skipped" | "late";

export interface Profile {
  user_id: string;
  height_cm: number | null;
  treatment_start_date: string | null;
  start_weight_kg: number | null;
  fasting_glucose_min: number | null;
  fasting_glucose_max: number | null;
  timezone: string;
  slot_times: Record<Slot, string> | null;
  custom_symptoms: string[] | null;
  notify?: { meds?: boolean; injection?: boolean; refill?: boolean } | null;
}

interface Row {
  id: string;
  user_id?: string;
  created_at?: string;
  updated_at?: string;
}

export interface Medication extends Row {
  name: string;
  kind: "oral" | "injection" | "other";
  dose_text: string | null;
  /** user's own grouping, e.g. 당뇨약 / 정신과약 (null = 분류 없음) */
  category?: string | null;
  schedule: Schedule;
  prescriber: string | null;
  refill_interval_days: number | null;
  next_refill_date: string | null;
  is_active: boolean;
  is_glp1: boolean;
  notes: string | null;
  sort_order: number;
}

export interface DosePhase extends Row {
  medication_id: string;
  dose_mg: number;
  started_on: string;
  ended_on: string | null;
}

export interface MedicationLog extends Row {
  medication_id: string;
  scheduled_for: string | null;
  taken_at: string | null;
  status: LogStatus;
  dose_mg: number | null;
  injection_site: InjectionSite | null;
  note: string | null;
}

export interface WeightEntry extends Row {
  measured_at: string;
  weight_kg: number;
  body_fat_pct: number | null;
  muscle_pct: number | null;
  water_pct: number | null;
  bone_kg: number | null;
  condition: WeightCondition;
  source: "manual" | "csv";
  note: string | null;
}

export interface GlucoseEntry extends Row {
  measured_at: string;
  mg_dl: number;
  context: GlucoseContext;
  linked_symptom_id: string | null;
  note: string | null;
}

export interface Hba1cEntry extends Row {
  measured_on: string;
  value_pct: number;
}

export interface SymptomEntry extends Row {
  occurred_at: string;
  symptom: string;
  severity: 1 | 2 | 3;
  duration_text: string | null;
  note: string | null;
}

export interface DailyJournal extends Row {
  journal_date: string;
  appetite: number | null;
  energy: number | null;
  mood: number | null;
  note: string | null;
  discuss_at_visit: boolean;
}

// ---------- labels (UI is Korean) ----------

export const SLOT_LABEL: Record<Slot, string> = {
  morning: "아침",
  noon: "점심",
  evening: "저녁",
  bedtime: "자기 전",
};
export const SLOTS: Slot[] = ["morning", "noon", "evening", "bedtime"];
export const DEFAULT_SLOT_TIMES: Record<Slot, string> = {
  morning: "08:00",
  noon: "12:30",
  evening: "19:00",
  bedtime: "23:00",
};

/** Quick picks in the medication form; any other text is allowed too. */
export const MED_CATEGORY_SUGGESTIONS = ["당뇨약", "혈압약", "고지혈증약", "정신과약", "위장약", "비만 치료", "영양제"];

export const WEEKDAY_LABEL = ["일", "월", "화", "수", "목", "금", "토"];

export const CONDITION_LABEL: Record<WeightCondition, string> = {
  morning_fasting: "아침 공복",
  after_meal: "식후",
  evening: "저녁",
  other: "기타",
};

export const GLUCOSE_CONTEXT_LABEL: Record<GlucoseContext, string> = {
  fasting: "공복",
  before_meal: "식전",
  after_meal_2h: "식후 2시간",
  bedtime: "자기 전",
  symptom: "증상 있을 때",
  other: "기타",
};

export const SITE_LABEL: Record<InjectionSite, string> = {
  abdomen_left: "배 왼쪽",
  abdomen_right: "배 오른쪽",
  thigh_left: "허벅지 왼쪽",
  thigh_right: "허벅지 오른쪽",
  arm_left: "팔 왼쪽",
  arm_right: "팔 오른쪽",
};
export const SITES = Object.keys(SITE_LABEL) as InjectionSite[];

export const SYMPTOM_LABEL: Record<string, string> = {
  nausea: "메스꺼움",
  vomiting: "구토",
  constipation: "변비",
  diarrhea: "설사",
  heartburn: "속쓰림·더부룩함",
  abdominal_pain: "복통",
  dizziness: "어지러움",
  sweating_tremor: "식은땀·손떨림",
  headache: "두통",
  fatigue: "피로",
  no_appetite: "식욕 없음",
  injection_site: "주사 부위 반응",
  other: "기타(직접 입력)",
};
export const BASE_SYMPTOMS = Object.keys(SYMPTOM_LABEL);

/** Custom symptoms are stored as their label text; base codes map to labels. */
export function symptomLabel(code: string): string {
  return SYMPTOM_LABEL[code] ?? code;
}

export const SEVERITY_LABEL: Record<number, string> = { 1: "약함", 2: "보통", 3: "심함" };

export interface DoctorQuestion extends Row {
  question: string;
  answer: string | null;
  answered_on: string | null;
}

export interface Visit extends Row {
  visit_date: string;
  hospital: string | null;
  summary: string | null;
  prescription_changes: string | null;
}
