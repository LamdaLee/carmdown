"use client";

import { Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { PageHeader } from "@/components/app-shell";
import { AdherenceCalendar } from "@/components/meds/adherence-calendar";
import { useData } from "@/components/data-provider";
import { Banner, Button, Card, cn, Empty, Field, Input, SectionTitle, Segmented, Select, Sheet, Textarea } from "@/components/ui";
import { addDays, formatDayLabel, todayKey } from "@/lib/dates";
import { groupByCategory, previousPhaseEnd, scheduleText } from "@/lib/schedule";
import { MED_CATEGORY_SUGGESTIONS, SLOT_LABEL, SLOTS, WEEKDAY_LABEL, type Medication, type Schedule, type Slot } from "@/lib/types";
import { doseSchema, firstError } from "@/lib/validation";

export default function MedsPage() {
  const { medications, update } = useData();
  const [editing, setEditing] = useState<Medication | "new" | null>(null);
  const active = medications.filter((m) => m.is_active).sort((a, b) => a.sort_order - b.sort_order);
  const stopped = medications.filter((m) => !m.is_active);
  const groups = groupByCategory(active);

  return (
    <>
      <PageHeader
        title="약"
        sub="복용 중인 약과 주사 용량 이력"
        right={
          <Button variant="primary" onClick={() => setEditing("new")}>
            <Plus className="size-5" /> 약 추가
          </Button>
        }
      />
      <div className="space-y-4">
        {active.length === 0 && (
          <Card>
            <Empty>아직 등록한 약이 없어요. 오른쪽 위 ‘약 추가’를 눌러 주세요.</Empty>
          </Card>
        )}
        {groups.map((g) =>
          groups.length > 1 || g.category ? (
            <section key={g.category ?? "none"} className="space-y-3" aria-label={g.category ?? "분류 없음"}>
              <h2 className="display flex items-baseline gap-2 pt-2 text-2xl">
                {g.category ?? "분류 없음"}
                <span className="text-base font-bold text-muted">{g.meds.length}가지</span>
              </h2>
              {g.meds.map((m) => (
                <MedCard key={m.id} med={m} onEdit={() => setEditing(m)} />
              ))}
            </section>
          ) : (
            g.meds.map((m) => <MedCard key={m.id} med={m} onEdit={() => setEditing(m)} />)
          ),
        )}

        {active.length > 0 && <AdherenceCalendar />}

        {stopped.length > 0 && (
          <Card>
            <SectionTitle>이전 약</SectionTitle>
            <ul className="divide-y divide-line">
              {stopped.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-3 py-2">
                  <div className="min-w-0">
                    <p className="font-semibold">{m.name}</p>
                    <p className="text-sm text-muted">{[m.category, m.dose_text, scheduleText(m.schedule)].filter(Boolean).join(" · ")}</p>
                  </div>
                  <Button onClick={() => update("medications", m.id, { is_active: true })}>다시 복용</Button>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
      <MedForm key={editing === "new" ? "new" : (editing?.id ?? "none")} med={editing} onClose={() => setEditing(null)} />
    </>
  );
}

function MedCard({ med, onEdit }: { med: Medication; onEdit: () => void }) {
  const { update } = useData();
  const today = todayKey();
  return (
    <Card className="space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-bold">
            {med.name} {med.dose_text && <span className="text-muted font-semibold text-lg">{med.dose_text}</span>}
          </h2>
          <p className="text-muted">{scheduleText(med.schedule)}</p>
        </div>
        <Button variant="ghost" onClick={onEdit} aria-label={`${med.name} 수정`}>
          <Pencil className="size-5" /> 수정
        </Button>
      </div>
      <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-1 text-base">
        {med.prescriber && <Info label="처방 병원">{med.prescriber}</Info>}
        {med.refill_interval_days && <Info label="처방 간격">{med.refill_interval_days}일</Info>}
        {med.next_refill_date && <Info label="다음 처방일">{formatDayLabel(med.next_refill_date)}</Info>}
      </dl>
      {med.notes && <p className="text-muted whitespace-pre-wrap">{med.notes}</p>}
      {med.is_glp1 && <DosePhases med={med} />}
      <div className="flex flex-wrap gap-2">
        {med.refill_interval_days && (
          <Button onClick={() => update("medications", med.id, { next_refill_date: addDays(today, med.refill_interval_days!) })}>오늘 처방 받음</Button>
        )}
        <Button variant="ghost" className="text-muted" onClick={() => confirm(`${med.name}을(를) 중지할까요? 기록은 남아 있어요.`) && update("medications", med.id, { is_active: false })}>
          복용 중지
        </Button>
      </div>
    </Card>
  );
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="font-semibold">{children}</dd>
    </div>
  );
}

function DosePhases({ med }: { med: Medication }) {
  const { dose_phases, insert, update, remove } = useData();
  const phases = dose_phases.filter((p) => p.medication_id === med.id).sort((a, b) => b.started_on.localeCompare(a.started_on));
  const [adding, setAdding] = useState(false);
  const [dose, setDose] = useState("");
  const [start, setStart] = useState(todayKey());
  const [error, setError] = useState<string | null>(null);

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = doseSchema.safeParse({ dose_mg: dose });
    if (!r.success) return setError(firstError(r));
    const open = phases.find((p) => p.ended_on == null);
    if (open && open.started_on >= start) return setError(`새 시작일은 현재 구간 시작일(${open.started_on}) 이후여야 해요`);
    if (open) await update("dose_phases", open.id, { ended_on: previousPhaseEnd(start) });
    await insert("dose_phases", { medication_id: med.id, dose_mg: r.data.dose_mg, started_on: start, ended_on: null });
    setAdding(false);
    setDose("");
    setError(null);
  };

  return (
    <div className="rounded-2xl bg-surface-2 p-3">
      <div className="flex items-center justify-between mb-2">
        <h3 className="font-bold">용량 이력</h3>
        <Button onClick={() => setAdding((v) => !v)} className="min-h-10 bg-surface">
          {adding ? "닫기" : "새 용량 추가"}
        </Button>
      </div>
      {adding && (
        <form onSubmit={add} className="grid grid-cols-2 gap-3 mb-3">
          <Field label="용량 (mg)">{(id) => <Input id={id} inputMode="decimal" value={dose} onChange={(e) => setDose(e.target.value)} placeholder="5.0" />}</Field>
          <Field label="시작일">{(id) => <Input id={id} type="date" value={start} onChange={(e) => setStart(e.target.value)} />}</Field>
          {error && <Banner tone="danger" className="col-span-2">{error}</Banner>}
          <Button variant="primary" className="col-span-2">
            추가 (이전 구간은 전날로 자동 종료)
          </Button>
        </form>
      )}
      {phases.length === 0 ? (
        <p className="text-muted">용량 기록이 없어요.</p>
      ) : (
        <ul className="divide-y divide-line">
          {phases.map((p) => (
            <li key={p.id} className="flex items-center justify-between py-2 gap-2">
              <span>
                <b className="num">{p.dose_mg.toFixed(1)}mg</b>{" "}
                <span className="text-muted num whitespace-nowrap">
                  {short(p.started_on)} ~ {p.ended_on ? short(p.ended_on) : "현재"}
                </span>
              </span>
              <button className="text-sm text-muted min-h-10 px-2 underline" onClick={() => confirm("이 용량 기록을 지울까요?") && remove("dose_phases", p.id)}>
                지우기
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type Kind = Medication["kind"];

const short = (key: string) => key.slice(2).replaceAll("-", ".");

function MedForm({ med, onClose }: { med: Medication | "new" | null; onClose: () => void }) {
  const { insert, update, medications } = useData();
  const m = med && med !== "new" ? med : null;
  const [name, setName] = useState(m?.name ?? "");
  const [kind, setKind] = useState<Kind>(m?.kind ?? "oral");
  const [doseText, setDoseText] = useState(m?.dose_text ?? "");
  const [category, setCategory] = useState(m?.category ?? "");
  const [type, setType] = useState<Schedule["type"]>(m?.schedule.type ?? "daily");
  const [slots, setSlots] = useState<Slot[]>(m && m.schedule.type !== "as_needed" ? m.schedule.slots : ["morning"]);
  const [weekday, setWeekday] = useState<number>(m?.schedule.type === "weekly" ? m.schedule.weekday : 1);
  const [prescriber, setPrescriber] = useState(m?.prescriber ?? "");
  const [interval, setRefillInterval] = useState(m?.refill_interval_days?.toString() ?? "");
  const [nextRefill, setNextRefill] = useState(m?.next_refill_date ?? "");
  const [isGlp1, setIsGlp1] = useState(m?.is_glp1 ?? false);
  const [notes, setNotes] = useState(m?.notes ?? "");
  const [error, setError] = useState<string | null>(null);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError("약 이름을 입력하세요");
    if (type !== "as_needed" && slots.length === 0) return setError("복용 시간을 하나 이상 고르세요");
    const iv = interval.trim() ? Number(interval) : null;
    if (iv != null && (!Number.isInteger(iv) || iv <= 0)) return setError("처방 간격은 1 이상의 정수(일)로 입력하세요");
    const schedule: Schedule =
      type === "as_needed" ? { type } : type === "daily" ? { type, slots } : { type, weekday, slots };
    const row = {
      name: name.trim(),
      kind,
      dose_text: doseText.trim() || null,
      category: category.trim().slice(0, 30) || null,
      schedule,
      prescriber: prescriber.trim() || null,
      refill_interval_days: iv,
      next_refill_date: nextRefill || null,
      is_glp1: isGlp1,
      notes: notes.trim() || null,
    };
    onClose();
    if (m) await update("medications", m.id, row);
    else await insert("medications", { ...row, is_active: true, sort_order: medications.length });
  };

  const toggleSlot = (s: Slot) => setSlots((xs) => (xs.includes(s) ? xs.filter((x) => x !== s) : [...xs, s]));

  return (
    <Sheet open={med != null} onClose={onClose} title={m ? "약 수정" : "약 추가"}>
      <form onSubmit={save} className="space-y-4">
        <Field label="약 이름">{(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} />}</Field>
        <CategoryField value={category} onChange={setCategory} others={medications.map((x) => x.category).filter((c): c is string => !!c)} />
        <div>
          <p className="text-sm font-semibold text-muted mb-1.5">종류</p>
          <Segmented
            value={kind}
            onChange={(k) => {
              setKind(k);
              if (k === "injection" && type === "daily") setType("weekly");
            }}
            options={[
              { value: "oral", label: "먹는 약" },
              { value: "injection", label: "주사" },
              { value: "other", label: "기타" },
            ]}
          />
        </div>
        <Field label="용량 (예: 10mg 1정)">{(id) => <Input id={id} value={doseText} onChange={(e) => setDoseText(e.target.value)} />}</Field>
        <div>
          <p className="text-sm font-semibold text-muted mb-1.5">복용 일정</p>
          <Segmented
            value={type}
            onChange={setType}
            options={[
              { value: "daily", label: "매일" },
              { value: "weekly", label: "주 1회" },
              { value: "as_needed", label: "필요할 때" },
            ]}
          />
        </div>
        {type === "weekly" && (
          <Field label="요일">
            {(id) => (
              <Select id={id} value={weekday} onChange={(e) => setWeekday(Number(e.target.value))}>
                {WEEKDAY_LABEL.map((w, i) => (
                  <option key={w} value={i}>
                    {w}요일
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        {type !== "as_needed" && (
          <div>
            <p className="text-sm font-semibold text-muted mb-1.5">복용 시간 (여러 개 선택 가능)</p>
            <div className="flex flex-wrap gap-2">
              {SLOTS.map((s) => (
                <button
                  key={s}
                  type="button"
                  aria-pressed={slots.includes(s)}
                  onClick={() => toggleSlot(s)}
                  className={cn("min-h-12 rounded-xl px-4 font-semibold border", slots.includes(s) ? "bg-primary text-primary-ink border-primary" : "bg-surface border-line")}
                >
                  {SLOT_LABEL[s]}
                </button>
              ))}
            </div>
          </div>
        )}
        <label className="flex items-start gap-3 min-h-12 rounded-2xl bg-surface-2 p-3">
          <input type="checkbox" className="size-5 mt-0.5" checked={isGlp1} onChange={(e) => setIsGlp1(e.target.checked)} />
          <span>
            <b>GLP-1 주사 (마운자로 등)</b>
            <span className="block text-sm text-muted">용량 구간 기록, 주사 부위 선택, 주사 D-day를 사용해요</span>
          </span>
        </label>
        <div className="grid grid-cols-2 gap-3">
          <Field label="처방 병원">{(id) => <Input id={id} value={prescriber} onChange={(e) => setPrescriber(e.target.value)} />}</Field>
          <Field label="처방 간격 (일)">{(id) => <Input id={id} inputMode="numeric" value={interval} onChange={(e) => setRefillInterval(e.target.value)} />}</Field>
        </div>
        <Field label="다음 처방일">{(id) => <Input id={id} type="date" value={nextRefill} onChange={(e) => setNextRefill(e.target.value)} />}</Field>
        <Field label="메모">{(id) => <Textarea id={id} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />}</Field>
        {error && <Banner tone="danger">{error}</Banner>}
        <Button variant="primary" size="lg" className="w-full">
          저장
        </Button>
      </form>
    </Sheet>
  );
}

/** Category: quick-pick buttons (suggestions + ones already used) plus free text. */
function CategoryField({ value, onChange, others }: { value: string; onChange: (v: string) => void; others: string[] }) {
  const picks = [...new Set([...MED_CATEGORY_SUGGESTIONS, ...others.map((o) => o.trim())])];
  return (
    <div>
      <Field label="분류 (선택)">
        {(id) => <Input id={id} value={value} maxLength={30} onChange={(e) => onChange(e.target.value)} placeholder="예: 당뇨약, 정신과약" />}
      </Field>
      <div className="mt-2 flex flex-wrap gap-2">
        {picks.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={value.trim() === c}
            onClick={() => onChange(value.trim() === c ? "" : c)}
            className={cn(
              "min-h-11 rounded-full border px-4 font-semibold",
              value.trim() === c ? "bg-primary text-primary-ink border-primary" : "bg-surface border-line text-ink active:bg-surface-2",
            )}
          >
            {c}
          </button>
        ))}
      </div>
    </div>
  );
}
