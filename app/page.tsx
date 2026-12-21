"use client";

import { Activity, Droplet, NotebookPen, Scale, Settings } from "lucide-react";
import Link from "next/link";
import { useData } from "@/components/data-provider";
import { useEntry, type EntryKind } from "@/components/entry/entry-provider";
import { MedChecks } from "@/components/today/med-checks";
import { Banner, Card, cn } from "@/components/ui";
import { useStats } from "@/components/use-stats";
import { diffDays, formatDayLabel, weekdayOf } from "@/lib/dates";
import { WEEKDAY_LABEL } from "@/lib/types";
import { refillDue } from "@/lib/schedule";

const QUICK: { kind: EntryKind; label: string; icon: typeof Scale }[] = [
  { kind: "weight", label: "체중", icon: Scale },
  { kind: "glucose", label: "혈당", icon: Droplet },
  { kind: "symptom", label: "증상", icon: Activity },
  { kind: "memo", label: "메모", icon: NotebookPen },
];

const fmtKg = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(1)}`;

/** Cover-style masthead: the day as a large serif numeral, treatment week as the issue line. */
function Masthead({ today, start, badge }: { today: string; start: string | null; badge: React.ReactNode }) {
  const [, month, day] = today.split("-").map(Number);
  const since = start ? diffDays(today, start) : -1;
  return (
    <header className="mb-5 border-b-2 border-ink pb-4">
      <div className="flex min-h-12 items-center justify-between gap-3">
        <p className="font-semibold text-muted">{since >= 0 ? `치료 ${Math.floor(since / 7) + 1}주차` : "오늘의 몸"}</p>
        <div className="flex items-center gap-1">
          {badge}
          <Link href="/settings" aria-label="설정" className="lg:hidden size-12 grid place-items-center rounded-full active:bg-surface-2 no-print">
            <Settings className="size-6" />
          </Link>
        </div>
      </div>
      <h1 aria-label={formatDayLabel(today)} className="flex items-end gap-4">
        <span aria-hidden className="display num font-extrabold text-primary text-[96px] leading-[0.78] sm:text-[120px]">
          {day}
        </span>
        <span aria-hidden className="pb-1">
          <span className="display block text-2xl font-bold sm:text-3xl">{month}월</span>
          <span className="block text-lg text-muted">{WEEKDAY_LABEL[weekdayOf(today)]}요일</span>
        </span>
      </h1>
    </header>
  );
}

export default function TodayPage() {
  const s = useStats();
  const { open } = useEntry();
  const { medications, profile, loading, error } = useData();
  const refills = medications.map((m) => ({ m, d: refillDue(m, s.today) })).filter((x) => x.d != null);

  const dLabel =
    s.injectionInDays == null ? null : s.injectionInDays === 0 ? "오늘 주사일" : `주사 D-${s.injectionInDays}`;

  return (
    <>
      <Masthead
        today={s.today}
        start={profile?.treatment_start_date ?? null}
        badge={dLabel && <span className="rounded-full bg-primary px-3 py-1.5 font-bold text-primary-ink">{dLabel}</span>}
      />

      <div className="space-y-4">
        {error && <Banner tone="danger">데이터를 불러오지 못했어요: {error}</Banner>}
        {s.alerts.map((a) => (
          <Banner key={a.kind} tone={a.level}>
            ⚠ {a.text}
          </Banner>
        ))}
        {refills.map(({ m, d }) => (
          <Banner key={m.id} tone="info">
            <b>처방 받을 날 다가옴</b> · {m.name} {formatDayLabel(m.next_refill_date!)} ({d! < 0 ? `${-d!}일 지남` : d === 0 ? "오늘" : `D-${d}`})
          </Banner>
        ))}

        <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
          <MedChecks />

          <div className="grid grid-cols-2 gap-3 content-start">
            {QUICK.map(({ kind, label, icon: Icon }) => (
              <button
                key={kind}
                onClick={() => open(kind)}
                className={cn(
                  "flex flex-col items-center justify-center gap-2 rounded-2xl min-h-28 text-xl font-bold border border-line bg-surface active:bg-surface-2",
                  kind === "weight" && "bg-primary text-primary-ink border-primary active:brightness-95",
                )}
              >
                <Icon className="size-7" aria-hidden />
                {label}
              </button>
            ))}
          </div>
        </div>

        <Card className="space-y-3">
          {loading ? (
            <p className="text-muted">불러오는 중…</p>
          ) : (
            <dl className="grid gap-3 sm:grid-cols-3">
              <Stat label="시작 대비">
                {s.change ? (
                  <>
                    {fmtKg(s.change.kg)}kg <span className="text-muted text-lg">({fmtKg(s.change.pct)}%)</span>
                  </>
                ) : profile?.start_weight_kg ? (
                  <span className="text-muted text-base">최근 7일 아침 공복 기록이 필요해요</span>
                ) : (
                  <Link href="/settings" className="text-primary text-base underline underline-offset-4">
                    시작 체중 입력하기
                  </Link>
                )}
              </Stat>
              <Stat label="7일 평균">
                {s.current != null ? (
                  <>
                    {s.current.toFixed(1)}kg{" "}
                    {s.rate != null && (
                      <span className="text-muted text-lg">
                        {s.rate < 0 ? "↓" : s.rate > 0 ? "↑" : ""}
                        {Math.abs(s.rate).toFixed(1)}kg/주
                      </span>
                    )}
                  </>
                ) : (
                  <span className="text-muted text-base">기록 없음</span>
                )}
                {s.bmi != null && <span className="block text-sm text-muted font-normal">BMI {s.bmi}</span>}
              </Stat>
              <Stat label="최근 공복혈당">
                {s.latestFasting ? (
                  <>
                    {s.latestFasting.mg_dl} {s.g7.avg != null && <span className="text-muted text-lg">(7일 평균 {s.g7.avg})</span>}
                  </>
                ) : (
                  <span className="text-muted text-base">기록 없음</span>
                )}
              </Stat>
            </dl>
          )}
          {s.small && <Banner tone="neutral">최근 3주 변화가 작아요. 진료 때 이야기해 볼 만해요.</Banner>}
        </Card>
      </div>
    </>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl bg-surface-2 px-4 py-3">
      <dt className="text-sm font-semibold text-muted">{label}</dt>
      <dd className="text-2xl font-bold num mt-0.5">{children}</dd>
    </div>
  );
}
