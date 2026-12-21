"use client";

import { ArrowLeft, Printer } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Line, LineChart, ResponsiveContainer, XAxis, YAxis } from "recharts";
import { useData } from "@/components/data-provider";
import { Banner, Button, Field, Input } from "@/components/ui";
import { DISCLAIMER } from "@/lib/alerts";
import { dayNumber, formatDateTime, formatShortDay, keyFromDayNumber, todayKey } from "@/lib/dates";
import { buildReport, defaultPeriod } from "@/lib/report";
import { groupByCategory, scheduleText } from "@/lib/schedule";
import { symptomLabel } from "@/lib/types";

const signed = (n: number, digits = 1) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(digits)}`;
const kg = (n: number | null) => (n == null ? "–" : `${n.toFixed(1)}kg`);

export default function ReportPage() {
  const data = useData();
  const today = todayKey();
  const initial = defaultPeriod(data.visits, today);
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const valid = from && to && from <= to;
  const r = useMemo(() => (valid ? buildReport(data, from, to, new Date()) : null), [data, from, to, valid]);

  if (data.loading) return <p className="text-muted">불러오는 중…</p>;

  return (
    <div className="report">
      <div className="no-print mb-4 space-y-3">
        <Link href="/visits" className="inline-flex items-center gap-1 min-h-12 font-semibold text-primary">
          <ArrowLeft className="size-5" /> 진료로
        </Link>
        <h1 className="text-2xl sm:text-3xl font-bold">진료용 요약</h1>
        <div className="flex flex-wrap items-end gap-3">
          <Field label="시작일">{(id) => <Input id={id} type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />}</Field>
          <Field label="끝일">{(id) => <Input id={id} type="date" value={to} max={today} onChange={(e) => setTo(e.target.value)} />}</Field>
          <Button variant="primary" onClick={() => window.print()} disabled={!r}>
            <Printer className="size-5" /> 인쇄 / PDF 저장
          </Button>
        </div>
        <p className="text-sm text-muted">기본 기간은 지난 진료일부터 오늘까지예요. 인쇄 창에서 ‘PDF로 저장’을 고르면 파일로 남길 수 있어요.</p>
        {!valid && <Banner tone="warning">시작일이 끝일보다 늦어요.</Banner>}
      </div>

      {r && (
        <article className="rounded-3xl bg-surface border border-line p-5 sm:p-7 print:border-0 print:p-0 print:rounded-none text-[15px] print:text-[10.5pt] leading-snug">
          <header className="flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-ink pb-2 mb-3">
            <h2 className="text-xl font-bold print:text-[15pt]">진료용 요약</h2>
            <p className="num">
              {r.from} ~ {r.to} ({dayNumber(r.to) - dayNumber(r.from) + 1}일)
            </p>
          </header>

          <div className="grid gap-x-6 gap-y-3 sm:grid-cols-2 print:grid-cols-2">
            <Section n={1} title="현재 약">
              {r.meds.length === 0 && <p className="text-muted">등록된 약 없음</p>}
              {groupByCategory(r.meds).map((g) => (
                <div key={g.category ?? "none"} className="mb-1">
                  {g.category && <p className="font-bold">{g.category}</p>}
                  <ul className={g.category ? "space-y-0.5 pl-3" : "space-y-0.5"}>
                    {g.meds.map((m) => (
                      <li key={m.id}>
                        <b>{m.name}</b> {m.dose_text} <span className="text-muted">· {scheduleText(m.schedule)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
              {r.glp1 && (
                <p className="mt-1">
                  {r.glp1.name} 현재 <b>{r.glp1.doseMg.toFixed(1)}mg</b> ({r.glp1.startedOn}부터)
                </p>
              )}
            </Section>

            <Section n={2} title="체중">
              <dl className="grid grid-cols-3 gap-1 num">
                <Kv k="치료 시작">{kg(r.weight.start)}</Kv>
                <Kv k="기간 시작">{kg(r.weight.periodStart)}</Kv>
                <Kv k="현재(7일 평균)">{kg(r.weight.current)}</Kv>
              </dl>
              <p className="num mt-1">
                기간 변화 <b>{r.weight.changeInPeriod != null ? `${signed(r.weight.changeInPeriod)}kg` : "–"}</b>
                {r.weight.changeFromStart && (
                  <>
                    {" "}
                    · 시작 대비 <b>{signed(r.weight.changeFromStart.kg)}kg</b> ({signed(r.weight.changeFromStart.pct)}%)
                  </>
                )}
                {r.weight.weeklyRate != null && <> · 주당 {signed(r.weight.weeklyRate, 2)}kg</>}
              </p>
              {r.weight.series.length > 1 && (
                <div className="h-28 mt-1 -ml-2" role="img" aria-label="기간 중 체중 7일 평균">
                  <ResponsiveContainer>
                    <LineChart data={r.weight.series.map((d) => ({ x: dayNumber(d.date), v: d.value }))} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                      <XAxis dataKey="x" type="number" domain={["dataMin", "dataMax"]} tickFormatter={(n) => formatShortDay(keyFromDayNumber(n))} tick={{ fontSize: 11 }} stroke="var(--muted)" />
                      <YAxis domain={["dataMin - 0.5", "dataMax + 0.5"]} width={34} tick={{ fontSize: 11 }} stroke="var(--muted)" tickFormatter={(v) => Number(v).toFixed(0)} />
                      <Line dataKey="v" stroke="var(--chart-1)" strokeWidth={2.5} dot={false} activeDot={false} isAnimationActive={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Section>

            <Section n={3} title="체성분">
              {r.composition ? (
                <p className="num">
                  {r.composition.fat && (
                    <>
                      체지방률 {r.composition.fat[0]}% → <b>{r.composition.fat[1]}%</b> ({signed(r.composition.fat[1] - r.composition.fat[0])})
                    </>
                  )}
                  {r.composition.fat && r.composition.muscle && " · "}
                  {r.composition.muscle && (
                    <>
                      근육률 {r.composition.muscle[0]}% → <b>{r.composition.muscle[1]}%</b> ({signed(r.composition.muscle[1] - r.composition.muscle[0])})
                    </>
                  )}
                  <span className="block text-muted text-sm">
                    {formatShortDay(r.composition.fromDate)} → {formatShortDay(r.composition.toDate)} · 체중계 추정값
                  </span>
                </p>
              ) : (
                <p className="text-muted">기간 중 체성분 기록이 2개 미만</p>
              )}
            </Section>

            <Section n={4} title="혈당">
              <p className="num">
                공복 평균 <b>{r.glucose.avg ?? "–"}</b> · 범위 {r.glucose.min ?? "–"}–{r.glucose.max ?? "–"} ({r.glucose.count}회 측정)
              </p>
              <p className="num">
                70 미만 <b className={r.glucose.lows.length ? "text-danger" : ""}>{r.glucose.lows.length}회</b>
                {r.glucose.lows.length > 0 && <span className="text-muted">: {r.glucose.lows.map((l) => `${formatDateTime(l.at)}(${l.mg})`).join(", ")}</span>}
              </p>
              <p className="num">최근 HbA1c {r.hba1c ? <b>{Number(r.hba1c.value_pct).toFixed(1)}% ({r.hba1c.measured_on})</b> : "–"}</p>
            </Section>

            <Section n={5} title="복용률">
              {r.adherence.length === 0 ? (
                <p className="text-muted">일정이 있는 약 없음</p>
              ) : (
                <ul className="space-y-0.5 num">
                  {r.adherence.map((a) => (
                    <li key={a.medication.id}>
                      <b>{a.medication.name}</b> {a.pct != null ? `${a.pct}%` : "–"} <span className="text-muted">({a.taken}/{a.scheduled})</span>
                      {a.missedDays.length > 0 && (
                        <span className="block text-sm text-muted">
                          빠뜨린 날 {a.missedDays.length}일: {a.missedDays.slice(-8).map(formatShortDay).join(", ")}
                          {a.missedDays.length > 8 && ` (최근 8일만 표시)`}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section n={6} title="증상">
              {r.topSymptoms.length === 0 ? (
                <p className="text-muted">기록 없음</p>
              ) : (
                <p>
                  {r.topSymptoms.map((s) => `${symptomLabel(s.symptom)} ${s.count}회`).join(" · ")}
                </p>
              )}
              {r.severeSymptoms.length > 0 && (
                <ul className="mt-1 text-sm">
                  <li className="font-semibold">심함(3) 기록</li>
                  {r.severeSymptoms.map((s) => (
                    <li key={s.id}>
                      {formatDateTime(s.occurred_at)} {symptomLabel(s.symptom)}
                      {s.duration_text && ` (${s.duration_text})`}
                      {s.note && <span className="text-muted"> — {s.note}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </Section>

            <Section n={7} title="물어볼 것">
              {r.openQuestions.length === 0 ? (
                <p className="text-muted">없음</p>
              ) : (
                <ol className="list-decimal pl-5 space-y-0.5">
                  {r.openQuestions.map((q, i) => (
                    <li key={i} className="whitespace-pre-wrap">
                      {q}
                    </li>
                  ))}
                </ol>
              )}
            </Section>

            <Section n={8} title="진료 때 말할 메모">
              {r.discussNotes.length === 0 ? (
                <p className="text-muted">없음</p>
              ) : (
                <ul className="space-y-0.5">
                  {r.discussNotes.map((n) => (
                    <li key={n.date}>
                      <b className="num">{formatShortDay(n.date)}</b> <span className="whitespace-pre-wrap">{n.note}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </div>
          <footer className="mt-4 pt-2 border-t border-line text-sm text-muted">{DISCLAIMER}</footer>
        </article>
      )}
    </div>
  );
}

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="break-inside-avoid">
      <h3 className="font-bold border-b border-line mb-1 pb-0.5">
        {n}. {title}
      </h3>
      {children}
    </section>
  );
}

function Kv({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-sm text-muted">{k}</dt>
      <dd className="font-bold">{children}</dd>
    </div>
  );
}
