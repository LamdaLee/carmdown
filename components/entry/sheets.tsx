"use client";

import { useState } from "react";
import { alertsForDay, GLUCOSE_CHECK_SYMPTOMS, type Alert } from "@/lib/alerts";
import { dayKey, formatDayLabel, fromLocalInput, hourOf, todayKey, toLocalInput } from "@/lib/dates";
import {
  BASE_SYMPTOMS,
  CONDITION_LABEL,
  GLUCOSE_CONTEXT_LABEL,
  SEVERITY_LABEL,
  symptomLabel,
  type GlucoseContext,
  type WeightCondition,
} from "@/lib/types";
import { firstError, glucoseSchema, weightSchema } from "@/lib/validation";
import { useData } from "../data-provider";
import { Banner, Button, cn, Field, Input, Segmented, Sheet, Textarea } from "../ui";
import { useToast } from "../ui/toast";
import type { GlucoseInit } from "./entry-provider";

interface SheetProps {
  open: boolean;
  onClose: () => void;
}

function defaultCondition(now = new Date()): WeightCondition {
  const h = hourOf(now);
  if (h >= 4 && h < 11) return "morning_fasting";
  if (h >= 17) return "evening";
  return "other";
}

function AlertList({ alerts }: { alerts: Alert[] }) {
  return (
    <div className="space-y-2">
      {alerts.map((a) => (
        <Banner key={a.kind} tone={a.level}>
          {a.text}
        </Banner>
      ))}
    </div>
  );
}

function WhenField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <Field label="시각">
      {(id) => <Input id={id} type="datetime-local" value={value} onChange={(e) => onChange(e.target.value)} />}
    </Field>
  );
}

// ------------------------------------------------------------------ weight
export function WeightSheet({ open, onClose }: SheetProps) {
  const { insert } = useData();
  const toast = useToast();
  const [form, setForm] = useState({ weight_kg: "", body_fat_pct: "", muscle_pct: "", water_pct: "", bone_kg: "", note: "" });
  const [condition, setCondition] = useState<WeightCondition>(() => defaultCondition());
  const [when, setWhen] = useState(() => toLocalInput(new Date()));
  const [showComp, setShowComp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = weightSchema.safeParse(form);
    if (!r.success) return setError(firstError(r));
    onClose();
    const row = await insert("weight_entries", {
      ...r.data,
      condition,
      measured_at: fromLocalInput(when),
      note: form.note.trim() || null,
      source: "manual",
    });
    if (row) toast.show({ text: `체중 ${Number(row.weight_kg).toFixed(1)}kg 저장했어요` });
  };

  return (
    <Sheet open={open} onClose={onClose} title="체중 기록">
      <form onSubmit={save} className="space-y-4">
        <Field label="체중 (kg)">
          {(id) => (
            <Input id={id} autoFocus inputMode="decimal" className="text-3xl font-bold min-h-16 num" placeholder="0.0" value={form.weight_kg} onChange={set("weight_kg")} />
          )}
        </Field>
        <div>
          <p className="text-sm font-semibold text-muted mb-1.5">측정 조건</p>
          <Segmented value={condition} onChange={setCondition} options={Object.entries(CONDITION_LABEL).map(([value, label]) => ({ value: value as WeightCondition, label }))} />
        </div>
        <button type="button" className="min-h-12 font-semibold text-primary" onClick={() => setShowComp((v) => !v)} aria-expanded={showComp}>
          {showComp ? "체성분 접기 ▲" : "체성분도 적기 ▼"}
        </button>
        {showComp && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="체지방률 (%)">{(id) => <Input id={id} inputMode="decimal" value={form.body_fat_pct} onChange={set("body_fat_pct")} />}</Field>
            <Field label="근육률 (%)">{(id) => <Input id={id} inputMode="decimal" value={form.muscle_pct} onChange={set("muscle_pct")} />}</Field>
            <Field label="체수분 (%)">{(id) => <Input id={id} inputMode="decimal" value={form.water_pct} onChange={set("water_pct")} />}</Field>
            <Field label="골질량 (kg)">{(id) => <Input id={id} inputMode="decimal" value={form.bone_kg} onChange={set("bone_kg")} />}</Field>
          </div>
        )}
        <WhenField value={when} onChange={setWhen} />
        <Field label="메모 (선택)">{(id) => <Textarea id={id} rows={2} value={form.note} onChange={set("note")} />}</Field>
        {error && <Banner tone="danger">{error}</Banner>}
        <Button variant="primary" size="lg" className="w-full">
          저장
        </Button>
      </form>
    </Sheet>
  );
}

// ----------------------------------------------------------------- glucose
export function GlucoseSheet({ open, onClose, init }: SheetProps & { init?: GlucoseInit }) {
  const { insert, glucose_entries } = useData();
  const toast = useToast();
  const [mg, setMg] = useState("");
  const [context, setContext] = useState<GlucoseContext>(() => init?.context ?? (hourOf(new Date()) < 10 ? "fasting" : "other"));
  const [when, setWhen] = useState(() => toLocalInput(new Date()));
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [alerts, setAlerts] = useState<Alert[] | null>(null);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = glucoseSchema.safeParse({ mg_dl: mg });
    if (!r.success) return setError(firstError(r));
    const measured_at = fromLocalInput(when);
    const row = await insert("glucose_entries", {
      mg_dl: r.data.mg_dl,
      context,
      measured_at,
      linked_symptom_id: init?.linkedSymptomId ?? null,
      note: note.trim() || null,
    });
    if (!row) return onClose();
    const day = dayKey(measured_at);
    const found = alertsForDay(day, [...glucose_entries, row], []).filter((a) => a.kind.startsWith("glucose"));
    // only alert when the value just entered is itself low
    if (row.mg_dl < 70 && found.length) setAlerts(found);
    else {
      onClose();
      toast.show({ text: `혈당 ${row.mg_dl} 저장했어요` });
    }
  };

  return (
    <Sheet open={open} onClose={onClose} title={init?.linkedSymptomId ? "지금 혈당 재기" : "혈당 기록"}>
      {alerts ? (
        <div className="space-y-4">
          <AlertList alerts={alerts} />
          <Button variant="primary" size="lg" className="w-full" onClick={onClose}>
            확인
          </Button>
        </div>
      ) : (
        <form onSubmit={save} className="space-y-4">
          <Field label="혈당 (mg/dL)">
            {(id) => <Input id={id} autoFocus inputMode="numeric" className="text-3xl font-bold min-h-16 num" placeholder="0" value={mg} onChange={(e) => setMg(e.target.value)} />}
          </Field>
          <div>
            <p className="text-sm font-semibold text-muted mb-1.5">상황</p>
            <Segmented value={context} onChange={setContext} options={Object.entries(GLUCOSE_CONTEXT_LABEL).map(([value, label]) => ({ value: value as GlucoseContext, label }))} />
          </div>
          <WhenField value={when} onChange={setWhen} />
          <Field label="메모 (선택)">{(id) => <Textarea id={id} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
          {error && <Banner tone="danger">{error}</Banner>}
          <Button variant="primary" size="lg" className="w-full">
            저장
          </Button>
        </form>
      )}
    </Sheet>
  );
}

// ----------------------------------------------------------------- symptom
export function SymptomSheet({ open, onClose, onMeasureGlucose }: SheetProps & { onMeasureGlucose: (symptomId: string) => void }) {
  const { insert, symptom_entries, glucose_entries, profile, saveProfile } = useData();
  const toast = useToast();
  const custom = profile?.custom_symptoms ?? [];
  const [symptom, setSymptom] = useState<string | null>(null);
  const [otherText, setOtherText] = useState("");
  const [addToList, setAddToList] = useState(true);
  const [severity, setSeverity] = useState<1 | 2 | 3>(1);
  const [duration, setDuration] = useState("");
  const [when, setWhen] = useState(() => toLocalInput(new Date()));
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ alerts: Alert[]; checkGlucoseFor: string | null } | null>(null);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!symptom) return setError("증상을 골라 주세요");
    const typed = otherText.trim();
    const code = symptom === "other" && typed ? typed : symptom;
    const occurred_at = fromLocalInput(when);
    const row = await insert("symptom_entries", {
      symptom: code,
      severity,
      occurred_at,
      duration_text: duration.trim() || null,
      note: note.trim() || null,
    });
    if (!row) return onClose();
    if (symptom === "other" && typed && addToList && !custom.includes(typed)) {
      void saveProfile({ custom_symptoms: [...custom, typed] });
    }
    const alerts = alertsForDay(dayKey(occurred_at), glucose_entries, [...symptom_entries, row]).filter(
      (a) => (a.kind === "abdominalPain" && row.symptom === "abdominal_pain") || (a.kind === "vomiting" && row.symptom === "vomiting"),
    );
    const checkGlucoseFor = GLUCOSE_CHECK_SYMPTOMS.includes(row.symptom) ? row.id : null;
    if (alerts.length || checkGlucoseFor) setResult({ alerts, checkGlucoseFor });
    else {
      onClose();
      toast.show({ text: `${symptomLabel(row.symptom)} 기록했어요` });
    }
  };

  const options = [...BASE_SYMPTOMS.filter((s) => s !== "other"), ...custom, "other"];

  return (
    <Sheet open={open} onClose={onClose} title="증상 기록">
      {result ? (
        <div className="space-y-4">
          <AlertList alerts={result.alerts} />
          {result.checkGlucoseFor && (
            <Button variant="primary" size="lg" className="w-full" onClick={() => onMeasureGlucose(result.checkGlucoseFor!)}>
              지금 혈당 재기
            </Button>
          )}
          <Button variant="secondary" size="lg" className="w-full" onClick={onClose}>
            {result.checkGlucoseFor ? "나중에" : "확인"}
          </Button>
        </div>
      ) : (
        <form onSubmit={save} className="space-y-4">
          <div>
            <p className="text-sm font-semibold text-muted mb-1.5">무슨 증상인가요?</p>
            <div className="flex flex-wrap gap-2">
              {options.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={symptom === s}
                  onClick={() => setSymptom(s)}
                  className={cn("min-h-12 rounded-xl px-3.5 font-semibold border", symptom === s ? "bg-primary text-primary-ink border-primary" : "bg-surface border-line")}
                >
                  {symptomLabel(s)}
                </button>
              ))}
            </div>
          </div>
          {symptom === "other" && (
            <div className="space-y-2">
              <Field label="증상 이름">{(id) => <Input id={id} value={otherText} onChange={(e) => setOtherText(e.target.value)} />}</Field>
              <label className="flex items-center gap-2 min-h-12">
                <input type="checkbox" className="size-5" checked={addToList} onChange={(e) => setAddToList(e.target.checked)} />
                다음부터 목록에 보이기
              </label>
            </div>
          )}
          <div>
            <p className="text-sm font-semibold text-muted mb-1.5">정도</p>
            <Segmented value={severity} onChange={setSeverity} options={([1, 2, 3] as const).map((v) => ({ value: v, label: SEVERITY_LABEL[v] }))} />
          </div>
          <Field label="얼마나 갔나요? (선택)">{(id) => <Input id={id} placeholder="예: 30분, 반나절" value={duration} onChange={(e) => setDuration(e.target.value)} />}</Field>
          <WhenField value={when} onChange={setWhen} />
          <Field label="메모 (선택)">{(id) => <Textarea id={id} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
          {error && <Banner tone="danger">{error}</Banner>}
          <Button variant="primary" size="lg" className="w-full">
            저장
          </Button>
        </form>
      )}
    </Sheet>
  );
}

// -------------------------------------------------------------------- memo
function Scale({ label, value, onChange }: { label: string; value: number | null; onChange: (v: number | null) => void }) {
  return (
    <div>
      <p className="text-sm font-semibold text-muted mb-1.5">
        {label} <span className="font-normal">(1 낮음 – 5 좋음)</span>
      </p>
      <div className="grid grid-cols-5 gap-2">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            aria-pressed={value === n}
            onClick={() => onChange(value === n ? null : n)}
            className={cn("min-h-12 rounded-xl font-bold border num", value === n ? "bg-primary text-primary-ink border-primary" : "bg-surface border-line")}
          >
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

export function MemoSheet({ open, onClose, date }: SheetProps & { date?: string }) {
  const { daily_journal, upsert } = useData();
  const toast = useToast();
  const today = date ?? todayKey();
  const existing = daily_journal.find((j) => j.journal_date === today);
  const [appetite, setAppetite] = useState<number | null>(existing?.appetite ?? null);
  const [energy, setEnergy] = useState<number | null>(existing?.energy ?? null);
  const [mood, setMood] = useState<number | null>(existing?.mood ?? null);
  const [note, setNote] = useState(existing?.note ?? "");
  const [discuss, setDiscuss] = useState(existing?.discuss_at_visit ?? false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    onClose();
    const row = await upsert(
      "daily_journal",
      { journal_date: today, appetite, energy, mood, note: note.trim() || null, discuss_at_visit: discuss },
      "user_id,journal_date",
    );
    if (row) toast.show({ text: "메모를 저장했어요" });
  };

  return (
    <Sheet open={open} onClose={onClose} title={date && date !== todayKey() ? `${formatDayLabel(date)} 메모` : "오늘 메모"}>
      <form onSubmit={save} className="space-y-4">
        <Scale label="식욕" value={appetite} onChange={setAppetite} />
        <Scale label="에너지" value={energy} onChange={setEnergy} />
        <Scale label="기분" value={mood} onChange={setMood} />
        <Field label="메모">{(id) => <Textarea id={id} rows={4} value={note} onChange={(e) => setNote(e.target.value)} placeholder="오늘 있었던 일, 먹은 것, 느낀 점" />}</Field>
        <label className="flex items-center gap-2 min-h-12">
          <input type="checkbox" className="size-5" checked={discuss} onChange={(e) => setDiscuss(e.target.checked)} />
          진료 때 말하기
        </label>
        <Button variant="primary" size="lg" className="w-full">
          저장
        </Button>
      </form>
    </Sheet>
  );
}
