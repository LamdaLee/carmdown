"use client";

import { PageHeader } from "@/components/app-shell";
import { useData } from "@/components/data-provider";
import { useEntry } from "@/components/entry/entry-provider";
import { Button, Card, Empty, SectionTitle } from "@/components/ui";
import { formatDayLabel } from "@/lib/dates";

export default function JournalPage() {
  const { daily_journal } = useData();
  const { open } = useEntry();
  const recent = [...daily_journal].sort((a, b) => b.journal_date.localeCompare(a.journal_date)).slice(0, 30);
  return (
    <>
      <PageHeader title="일지" sub="하루 메모와 컨디션" right={<Button variant="primary" onClick={() => open("memo")}>오늘 메모</Button>} />
      <Card>
        <SectionTitle>최근 메모</SectionTitle>
        {recent.length === 0 ? (
          <Empty>아직 메모가 없어요. ‘오늘 메모’를 눌러 적어 보세요.</Empty>
        ) : (
          <ul className="divide-y divide-line">
            {recent.map((j) => (
              <li key={j.id} className="py-3">
                <p className="font-bold">
                  {formatDayLabel(j.journal_date)}
                  {j.discuss_at_visit && <span className="ml-2 rounded-full bg-primary-soft px-2 py-0.5 text-sm">진료 때 말하기</span>}
                </p>
                <p className="text-sm text-muted num">
                  식욕 {j.appetite ?? "–"} · 에너지 {j.energy ?? "–"} · 기분 {j.mood ?? "–"}
                </p>
                {j.note && <p className="mt-1 whitespace-pre-wrap">{j.note}</p>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <p className="text-muted mt-4">날짜별 타임라인(체중·혈당·약·증상을 시간순으로)과 검색은 2단계에서 추가돼요.</p>
    </>
  );
}
