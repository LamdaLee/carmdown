"use client";

import { Activity, ChevronLeft, ChevronRight, Droplet, Pill, Scale, Search, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/app-shell";
import { useData } from "@/components/data-provider";
import { useEntry } from "@/components/entry/entry-provider";
import { Button, Card, cn, Empty, Input, SectionTitle } from "@/components/ui";
import { addDays, formatDayLabel, formatTime, todayKey } from "@/lib/dates";
import { searchRecords, timelineForDay, type EventKind } from "@/lib/timeline";

const ICON: Record<EventKind, typeof Scale> = { weight: Scale, glucose: Droplet, med: Pill, symptom: Activity };
const SOURCE_LABEL: Record<string, string> = { journal: "메모", weight: "체중", glucose: "혈당", med: "약", symptom: "증상" };

export default function JournalPage() {
  const data = useData();
  const { open } = useEntry();
  const today = todayKey();
  const [day, setDay] = useState(today);
  const [query, setQuery] = useState("");

  const events = useMemo(() => timelineForDay(data, day), [data, day]);
  const hits = useMemo(() => searchRecords(data, query), [data, query]);
  const memo = data.daily_journal.find((j) => j.journal_date === day);

  return (
    <>
      <PageHeader title="일지" sub="그날의 기록을 시간순으로" />

      <div className="relative mb-4">
        <Search className="size-5 absolute left-3 top-1/2 -translate-y-1/2 text-muted" aria-hidden />
        <Input type="search" aria-label="메모·증상 검색" placeholder="메모·증상 검색" className="pl-10" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>

      {query.trim() ? (
        <Card>
          <SectionTitle>검색 결과 {hits.length}개</SectionTitle>
          {hits.length === 0 ? (
            <Empty>‘{query.trim()}’이(가) 들어간 기록이 없어요.</Empty>
          ) : (
            <ul className="divide-y divide-line">
              {hits.slice(0, 100).map((h, i) => (
                <li key={i}>
                  <button
                    className="w-full text-left py-3 min-h-12 active:bg-surface-2"
                    onClick={() => {
                      setDay(h.date);
                      setQuery("");
                    }}
                  >
                    <span className="text-sm text-muted">
                      {formatDayLabel(h.date)} · {SOURCE_LABEL[h.source]}
                    </span>
                    <span className="block line-clamp-2">{h.text}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : (
        <div className="space-y-4">
          <div className="flex items-center gap-2">
            <Button aria-label="전날" onClick={() => setDay(addDays(day, -1))} className="w-12 px-0">
              <ChevronLeft className="size-6" />
            </Button>
            <label className="flex-1 relative">
              <span className="sr-only">날짜 고르기</span>
              <span className="flex min-h-12 items-center justify-center rounded-2xl bg-surface border border-line text-lg font-bold">{formatDayLabel(day)}</span>
              <input type="date" value={day} max={today} onChange={(e) => e.target.value && setDay(e.target.value)} className="absolute inset-0 opacity-0 cursor-pointer" />
            </label>
            <Button aria-label="다음날" onClick={() => setDay(addDays(day, 1))} disabled={day >= today} className="w-12 px-0">
              <ChevronRight className="size-6" />
            </Button>
            {day !== today && <Button onClick={() => setDay(today)}>오늘</Button>}
          </div>

          <div className="grid gap-4 lg:grid-cols-[1fr_1.4fr] items-start">
            <Card>
              <SectionTitle right={<Button onClick={() => open("memo", { date: day })}>{memo ? "고치기" : "적기"}</Button>}>하루 메모</SectionTitle>
              {memo ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-3 gap-2 text-center num">
                    {(["식욕", "에너지", "기분"] as const).map((label, i) => {
                      const v = [memo.appetite, memo.energy, memo.mood][i];
                      return (
                        <div key={label} className="rounded-2xl bg-surface-2 py-2">
                          <p className="text-sm text-muted">{label}</p>
                          <p className="text-xl font-bold">{v ?? "–"}</p>
                        </div>
                      );
                    })}
                  </div>
                  {memo.discuss_at_visit && <p className="inline-block rounded-full bg-primary-soft px-3 py-1 text-sm font-semibold">진료 때 말하기</p>}
                  {memo.note ? <p className="whitespace-pre-wrap">{memo.note}</p> : <p className="text-muted">메모 글은 없어요.</p>}
                </div>
              ) : (
                <Empty>이 날은 메모가 없어요.</Empty>
              )}
            </Card>

            <Card>
              <SectionTitle>타임라인</SectionTitle>
              {events.length === 0 ? (
                <Empty>이 날 기록이 없어요.</Empty>
              ) : (
                <ol className="relative border-l-2 border-line ml-3">
                  {events.map((e) => {
                    const Icon = ICON[e.kind];
                    return (
                      <li key={`${e.table}:${e.id}`} className="relative pl-6 pb-4 last:pb-0">
                        <span className={cn("absolute -left-[17px] top-0.5 size-8 rounded-full grid place-items-center border-2 border-surface", e.tone === "danger" ? "bg-danger-soft text-danger" : "bg-primary-soft text-ink")}>
                          <Icon className="size-4" aria-hidden />
                        </span>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm text-muted num">{formatTime(e.at)}</p>
                            <p className={cn("font-bold", e.tone === "danger" && "text-danger")}>{e.title}</p>
                            {e.detail && <p className="text-muted">{e.detail}</p>}
                            {e.note && <p className="mt-0.5 whitespace-pre-wrap">{e.note}</p>}
                          </div>
                          <button
                            aria-label={`${e.title} 기록 지우기`}
                            className="size-11 shrink-0 grid place-items-center rounded-full text-muted active:bg-surface-2"
                            onClick={() => confirm(`‘${e.title}’ 기록을 지울까요?`) && data.remove(e.table, e.id)}
                          >
                            <Trash2 className="size-5" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
