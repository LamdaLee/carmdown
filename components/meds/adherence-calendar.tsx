"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";
import { dailyAdherence, type DayStatus } from "@/lib/adherence";
import { addDays, todayKey, weekdayOf } from "@/lib/dates";
import { DEFAULT_SLOT_TIMES, WEEKDAY_LABEL } from "@/lib/types";
import { useData } from "../data-provider";
import { Button, Card, cn, SectionTitle } from "../ui";

const STATUS_STYLE: Record<DayStatus, string> = {
  all: "bg-primary text-primary-ink",
  partial: "bg-warning-soft text-warning",
  none: "bg-danger-soft text-danger",
  empty: "text-muted",
};
const STATUS_LABEL: Record<Exclude<DayStatus, "empty">, string> = { all: "다 먹음", partial: "일부", none: "안 먹음" };

function monthEnd(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  return addDays(next, -1);
}
function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
}

export function AdherenceCalendar() {
  const { medications, medication_logs, profile } = useData();
  const today = todayKey();
  const [month, setMonth] = useState(today.slice(0, 7));
  const first = `${month}-01`;
  const last = monthEnd(month);

  const days = useMemo(
    () => dailyAdherence(medications, medication_logs, first, last, new Date(), { ...DEFAULT_SLOT_TIMES, ...(profile?.slot_times ?? {}) }),
    [medications, medication_logs, first, last, profile],
  );
  const lead = weekdayOf(first);
  const [y, m] = month.split("-").map(Number);

  return (
    <Card>
      <SectionTitle
        right={
          <div className="flex items-center gap-1">
            <Button variant="ghost" aria-label="이전 달" className="w-12 px-0" onClick={() => setMonth(shiftMonth(month, -1))}>
              <ChevronLeft className="size-6" />
            </Button>
            <span className="font-bold num whitespace-nowrap text-center">
              {y}년 {m}월
            </span>
            <Button variant="ghost" aria-label="다음 달" className="w-12 px-0" disabled={month >= today.slice(0, 7)} onClick={() => setMonth(shiftMonth(month, 1))}>
              <ChevronRight className="size-6" />
            </Button>
          </div>
        }
      >
        복용 달력
      </SectionTitle>
      <div className="grid grid-cols-7 gap-1 text-center num" role="grid" aria-label={`${y}년 ${m}월 복용 달력`}>
        {WEEKDAY_LABEL.map((w) => (
          <div key={w} className="text-sm text-muted font-semibold py-1" role="columnheader">
            {w}
          </div>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <div key={`pad${i}`} />
        ))}
        {days.map((d) => (
          <div
            key={d.date}
            role="gridcell"
            title={d.scheduled ? `${d.taken}/${d.scheduled}` : undefined}
            aria-label={`${Number(d.date.slice(8))}일 ${d.status === "empty" ? "기록 없음" : `${STATUS_LABEL[d.status]} ${d.taken}/${d.scheduled}`}`}
            className={cn("aspect-square sm:aspect-auto sm:h-12 rounded-xl grid place-items-center font-semibold", STATUS_STYLE[d.status], d.date === today && "ring-2 ring-ink")}
          >
            {Number(d.date.slice(8))}
          </div>
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 mt-3 text-sm">
        {(Object.keys(STATUS_LABEL) as Exclude<DayStatus, "empty">[]).map((s) => (
          <li key={s} className="flex items-center gap-1.5">
            <span className={cn("size-4 rounded", STATUS_STYLE[s])} aria-hidden />
            {STATUS_LABEL[s]}
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted mt-1">약을 등록한 뒤부터, 예정 시각이 지난 것만 셉니다.</p>
    </Card>
  );
}
