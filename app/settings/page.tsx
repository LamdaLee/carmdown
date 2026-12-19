"use client";

import Papa from "papaparse";
import { useState } from "react";
import { PageHeader } from "@/components/app-shell";
import { useData, type TableName } from "@/components/data-provider";
import { CsvImport } from "@/components/settings/csv-import";
import { applyTheme, readTheme, type ThemePref } from "@/components/theme";
import { Banner, Button, Card, Field, Input, SectionTitle, Segmented } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { DISCLAIMER } from "@/lib/alerts";
import { todayKey } from "@/lib/dates";
import { getSupabase } from "@/lib/supabase";
import { DEFAULT_SLOT_TIMES, SLOT_LABEL, SLOTS, type Slot } from "@/lib/types";
import { firstError, profileSchema } from "@/lib/validation";

export default function SettingsPage() {
  const { loading } = useData();
  if (loading) return <PageHeader title="설정" sub="불러오는 중…" />;
  return (
    <>
      <PageHeader title="설정" />
      <div className="grid gap-4 lg:grid-cols-2 items-start">
        <ProfileCard />
        <div className="space-y-4">
          <SlotTimesCard />
          <ThemeCard />
          <AccountCard />
        </div>
        <Card className="lg:col-span-2">
          <SectionTitle>CSV 가져오기</SectionTitle>
          <p className="text-muted mb-3">체중계 앱이나 혈당 앱에서 내보낸 CSV를 넣을 수 있어요. 미리보기에서 확인한 뒤 저장해요.</p>
          <CsvImport />
        </Card>
        <ExportCard />
        <Card>
          <SectionTitle>알림</SectionTitle>
          <p className="text-muted">복용 시간·주사일·처방일 알림(Web Push)은 3단계에서 추가돼요.</p>
        </Card>
      </div>
      <p className="mt-8 text-sm text-muted text-center">{DISCLAIMER}</p>
    </>
  );
}

function ProfileCard() {
  const { profile, saveProfile } = useData();
  const toast = useToast();
  const [form, setForm] = useState({
    height_cm: profile?.height_cm?.toString() ?? "",
    start_weight_kg: profile?.start_weight_kg?.toString() ?? "",
    fasting_glucose_min: profile?.fasting_glucose_min?.toString() ?? "",
    fasting_glucose_max: profile?.fasting_glucose_max?.toString() ?? "",
  });
  const [startDate, setStartDate] = useState(profile?.treatment_start_date ?? "");
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = profileSchema.safeParse(form);
    if (!r.success) return setError(firstError(r));
    const { fasting_glucose_min: lo, fasting_glucose_max: hi } = r.data;
    if ((lo == null) !== (hi == null)) return setError("목표 범위는 최소·최대를 함께 입력하세요");
    if (lo != null && hi != null && lo >= hi) return setError("목표 최소는 최대보다 작아야 해요");
    setError(null);
    if (await saveProfile({ ...r.data, treatment_start_date: startDate || null })) toast.show({ text: "저장했어요" });
  };

  return (
    <Card>
      <SectionTitle>프로필</SectionTitle>
      <form onSubmit={save} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="키 (cm)" hint="BMI 계산용">
            {(id) => <Input id={id} inputMode="decimal" value={form.height_cm} onChange={set("height_cm")} />}
          </Field>
          <Field label="시작 체중 (kg)">{(id) => <Input id={id} inputMode="decimal" value={form.start_weight_kg} onChange={set("start_weight_kg")} />}</Field>
        </div>
        <Field label="치료 시작일">{(id) => <Input id={id} type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />}</Field>
        <fieldset className="rounded-2xl bg-surface-2 p-3 space-y-3">
          <legend className="sr-only">공복 혈당 목표 범위</legend>
          <p className="font-bold">공복 혈당 목표 범위</p>
          <p className="text-sm text-muted">의료진이 알려준 값을 넣어 주세요. 그래프에 띠로 표시돼요.</p>
          <div className="grid grid-cols-2 gap-3">
            <Field label="최소 (mg/dL)">{(id) => <Input id={id} inputMode="numeric" value={form.fasting_glucose_min} onChange={set("fasting_glucose_min")} />}</Field>
            <Field label="최대 (mg/dL)">{(id) => <Input id={id} inputMode="numeric" value={form.fasting_glucose_max} onChange={set("fasting_glucose_max")} />}</Field>
          </div>
        </fieldset>
        {error && <Banner tone="danger">{error}</Banner>}
        <Button variant="primary" className="w-full">
          프로필 저장
        </Button>
      </form>
    </Card>
  );
}

function SlotTimesCard() {
  const { profile, saveProfile } = useData();
  const toast = useToast();
  const [times, setTimes] = useState<Record<Slot, string>>({ ...DEFAULT_SLOT_TIMES, ...(profile?.slot_times ?? {}) });
  return (
    <Card>
      <SectionTitle>복용 시간 기본값</SectionTitle>
      <div className="grid grid-cols-2 gap-3">
        {SLOTS.map((s) => (
          <Field key={s} label={SLOT_LABEL[s]}>
            {(id) => <Input id={id} type="time" value={times[s]} onChange={(e) => setTimes((t) => ({ ...t, [s]: e.target.value }))} />}
          </Field>
        ))}
      </div>
      <p className="text-sm text-muted mt-2">바꾸면 그날 이후 체크 항목의 예정 시각이 달라져요. 이미 체크한 오늘 항목은 다시 체크해야 할 수 있어요.</p>
      <Button className="w-full mt-3" onClick={async () => (await saveProfile({ slot_times: times })) && toast.show({ text: "저장했어요" })}>
        시간 저장
      </Button>
    </Card>
  );
}

function ThemeCard() {
  const [pref, setPref] = useState<ThemePref>(() => readTheme());
  return (
    <Card>
      <SectionTitle>화면</SectionTitle>
      <Segmented
        value={pref}
        onChange={(p) => {
          setPref(p);
          applyTheme(p);
        }}
        options={[
          { value: "system", label: "기기 설정 따름" },
          { value: "light", label: "밝게" },
          { value: "dark", label: "어둡게" },
        ]}
      />
    </Card>
  );
}

function AccountCard() {
  const { session } = useData();
  return (
    <Card>
      <SectionTitle>계정</SectionTitle>
      <p className="mb-3 break-all">{session.user.email}</p>
      <Button className="w-full" onClick={() => getSupabase().auth.signOut()}>
        로그아웃
      </Button>
    </Card>
  );
}

const EXPORTS: { table: TableName; label: string }[] = [
  { table: "weight_entries", label: "체중" },
  { table: "glucose_entries", label: "혈당" },
  { table: "medication_logs", label: "복용 기록" },
  { table: "symptom_entries", label: "증상" },
  { table: "medications", label: "약 목록" },
  { table: "dose_phases", label: "용량 구간" },
  { table: "hba1c_entries", label: "당화혈색소" },
  { table: "daily_journal", label: "일지" },
];

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob(["\uFEFF", text], { type }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ExportCard() {
  const data = useData();
  const stamp = todayKey();
  const csv = (table: TableName) => {
    const rows = (data[table] as object[]).map((r) => {
      const o = { ...(r as Record<string, unknown>) };
      for (const k in o) if (o[k] && typeof o[k] === "object") o[k] = JSON.stringify(o[k]);
      return o;
    });
    download(`today-body_${table}_${stamp}.csv`, Papa.unparse(rows), "text/csv;charset=utf-8");
  };
  const all = () => {
    const bundle = Object.fromEntries([["profile", data.profile], ...EXPORTS.map((e) => [e.table, data[e.table]])]);
    download(`today-body_all_${stamp}.json`, JSON.stringify({ exported_at: new Date().toISOString(), ...bundle }, null, 2), "application/json");
  };
  return (
    <Card>
      <SectionTitle>내보내기</SectionTitle>
      <Button variant="primary" className="w-full mb-3" onClick={all}>
        전체 묶음 (JSON)
      </Button>
      <div className="grid grid-cols-2 gap-2">
        {EXPORTS.map((e) => (
          <Button key={e.table} onClick={() => csv(e.table)}>
            {e.label} CSV
          </Button>
        ))}
      </div>
    </Card>
  );
}
