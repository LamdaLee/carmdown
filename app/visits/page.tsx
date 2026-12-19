"use client";

import { PageHeader } from "@/components/app-shell";
import { Card } from "@/components/ui";
import { DISCLAIMER } from "@/lib/alerts";

export default function VisitsPage() {
  return (
    <>
      <PageHeader title="진료" sub="물어볼 것 · 진료 기록 · 진료용 요약" />
      <Card>
        <p>물어볼 것 목록, 진료 기록, 인쇄용 진료 요약은 2단계에서 추가돼요.</p>
        <p className="text-muted mt-2">그동안 일지의 ‘진료 때 말하기’ 체크로 이야기할 내용을 모아 둘 수 있어요.</p>
      </Card>
      <p className="mt-8 text-sm text-muted text-center">{DISCLAIMER}</p>
    </>
  );
}
