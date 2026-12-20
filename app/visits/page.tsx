"use client";

import { FileText, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { PageHeader } from "@/components/app-shell";
import { useData } from "@/components/data-provider";
import { Banner, Button, Card, cn, Empty, Field, Input, SectionTitle, Sheet, Textarea } from "@/components/ui";
import { DISCLAIMER } from "@/lib/alerts";
import { formatDayLabel, todayKey } from "@/lib/dates";
import type { DoctorQuestion, Visit } from "@/lib/types";

export default function VisitsPage() {
  return (
    <>
      <PageHeader title="진료" sub="물어볼 것 · 진료 기록 · 진료용 요약" />
      <div className="space-y-4">
        <Link href="/report" className="flex items-center gap-4 rounded-3xl bg-primary text-primary-ink p-5 active:brightness-95">
          <FileText className="size-8 shrink-0" aria-hidden />
          <span>
            <span className="block text-xl font-bold">진료용 요약 만들기</span>
            <span className="block opacity-90">지난 진료일부터 오늘까지 한 장으로 · 인쇄/PDF 저장</span>
          </span>
        </Link>
        <div className="grid gap-4 lg:grid-cols-2 items-start">
          <Questions />
          <Visits />
        </div>
      </div>
      <p className="mt-8 text-sm text-muted text-center">{DISCLAIMER}</p>
    </>
  );
}

function Questions() {
  const { doctor_questions, insert, update, remove } = useData();
  const [text, setText] = useState("");
  const [answering, setAnswering] = useState<DoctorQuestion | null>(null);
  const [showDone, setShowDone] = useState(false);
  const open = doctor_questions.filter((q) => !q.answered_on && !q.answer);
  const done = doctor_questions.filter((q) => q.answered_on || q.answer).sort((a, b) => (b.answered_on ?? "").localeCompare(a.answered_on ?? ""));

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    const q = text.trim();
    setText("");
    await insert("doctor_questions", { question: q, answer: null, answered_on: null });
  };

  return (
    <Card>
      <SectionTitle>물어볼 것</SectionTitle>
      <form onSubmit={add} className="flex gap-2 mb-3">
        <Input aria-label="새 질문" placeholder="생각난 질문을 바로 적기" value={text} onChange={(e) => setText(e.target.value)} />
        <Button variant="primary" aria-label="질문 추가" className="shrink-0">
          <Plus className="size-5" /> 추가
        </Button>
      </form>
      {open.length === 0 ? (
        <Empty>답을 기다리는 질문이 없어요.</Empty>
      ) : (
        <ul className="space-y-2">
          {open.map((q) => (
            <li key={q.id} className="flex items-center gap-2 rounded-2xl border border-line p-3">
              <p className="flex-1 min-w-0 whitespace-pre-wrap">{q.question}</p>
              <Button className="shrink-0" onClick={() => setAnswering(q)}>
                답 들음
              </Button>
              <button aria-label="질문 지우기" className="size-11 shrink-0 grid place-items-center rounded-full text-muted active:bg-surface-2" onClick={() => confirm("이 질문을 지울까요?") && remove("doctor_questions", q.id)}>
                <Trash2 className="size-5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {done.length > 0 && (
        <div className="mt-4">
          <button className="min-h-12 font-semibold text-primary" aria-expanded={showDone} onClick={() => setShowDone((v) => !v)}>
            답 들은 질문 {done.length}개 {showDone ? "▲" : "▼"}
          </button>
          {showDone && (
            <ul className="divide-y divide-line">
              {done.map((q) => (
                <li key={q.id} className="py-3">
                  <p className="font-semibold">{q.question}</p>
                  {q.answer && <p className="whitespace-pre-wrap mt-0.5">{q.answer}</p>}
                  <p className="text-sm text-muted mt-1 flex items-center gap-3">
                    {q.answered_on && formatDayLabel(q.answered_on)}
                    <button className="underline min-h-10" onClick={() => update("doctor_questions", q.id, { answer: null, answered_on: null })}>
                      다시 물어볼 것으로
                    </button>
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <AnswerSheet key={answering?.id} q={answering} onClose={() => setAnswering(null)} onSave={(answer, on) => answering && update("doctor_questions", answering.id, { answer: answer || null, answered_on: on })} />
    </Card>
  );
}

function AnswerSheet({ q, onClose, onSave }: { q: DoctorQuestion | null; onClose: () => void; onSave: (answer: string, on: string) => void }) {
  const [answer, setAnswer] = useState("");
  const [on, setOn] = useState(todayKey());
  return (
    <Sheet open={!!q} onClose={onClose} title="답 들음">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSave(answer.trim(), on);
          onClose();
        }}
      >
        <p className="font-semibold">{q?.question}</p>
        <Field label="들은 답 (선택)">{(id) => <Textarea id={id} rows={4} value={answer} onChange={(e) => setAnswer(e.target.value)} />}</Field>
        <Field label="들은 날">{(id) => <Input id={id} type="date" value={on} onChange={(e) => setOn(e.target.value)} />}</Field>
        <Button variant="primary" size="lg" className="w-full">
          저장
        </Button>
      </form>
    </Sheet>
  );
}

function Visits() {
  const { visits } = useData();
  const [editing, setEditing] = useState<Visit | "new" | null>(null);
  const list = [...visits].sort((a, b) => b.visit_date.localeCompare(a.visit_date));
  return (
    <Card>
      <SectionTitle right={<Button onClick={() => setEditing("new")}>기록 추가</Button>}>진료 기록</SectionTitle>
      {list.length === 0 ? (
        <Empty>진료 기록이 없어요.</Empty>
      ) : (
        <ul className="divide-y divide-line">
          {list.map((v) => (
            <li key={v.id}>
              <button className="w-full text-left py-3 min-h-12 active:bg-surface-2" onClick={() => setEditing(v)}>
                <p className="font-bold">
                  {formatDayLabel(v.visit_date)} {v.hospital && <span className="font-normal text-muted">· {v.hospital}</span>}
                </p>
                {v.summary && <p className="line-clamp-3 whitespace-pre-wrap">{v.summary}</p>}
                {v.prescription_changes && (
                  <p className={cn("mt-1 text-sm rounded-xl bg-surface-2 px-3 py-2")}>
                    <b>바뀐 처방</b> {v.prescription_changes}
                  </p>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
      <VisitSheet key={editing === "new" ? "new" : (editing?.id ?? "none")} visit={editing} onClose={() => setEditing(null)} />
    </Card>
  );
}

function VisitSheet({ visit, onClose }: { visit: Visit | "new" | null; onClose: () => void }) {
  const { insert, update, remove } = useData();
  const v = visit && visit !== "new" ? visit : null;
  const [date, setDate] = useState(v?.visit_date ?? todayKey());
  const [hospital, setHospital] = useState(v?.hospital ?? "");
  const [summary, setSummary] = useState(v?.summary ?? "");
  const [changes, setChanges] = useState(v?.prescription_changes ?? "");
  const [error, setError] = useState<string | null>(null);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!date) return setError("진료일을 입력하세요");
    const row = { visit_date: date, hospital: hospital.trim() || null, summary: summary.trim() || null, prescription_changes: changes.trim() || null };
    onClose();
    if (v) await update("visits", v.id, row);
    else await insert("visits", row);
  };

  return (
    <Sheet open={visit != null} onClose={onClose} title={v ? "진료 기록 고치기" : "진료 기록 추가"}>
      <form onSubmit={save} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="진료일">{(id) => <Input id={id} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}</Field>
          <Field label="병원">{(id) => <Input id={id} value={hospital} onChange={(e) => setHospital(e.target.value)} />}</Field>
        </div>
        <Field label="들은 내용">{(id) => <Textarea id={id} rows={4} value={summary} onChange={(e) => setSummary(e.target.value)} />}</Field>
        <Field label="바뀐 처방">{(id) => <Textarea id={id} rows={2} value={changes} onChange={(e) => setChanges(e.target.value)} placeholder="예: 마운자로 7.5mg으로 증량" />}</Field>
        {error && <Banner tone="danger">{error}</Banner>}
        <Button variant="primary" size="lg" className="w-full">
          저장
        </Button>
        {v && (
          <Button
            type="button"
            variant="danger"
            className="w-full"
            onClick={() => {
              if (!confirm("이 진료 기록을 지울까요?")) return;
              onClose();
              void remove("visits", v.id);
            }}
          >
            지우기
          </Button>
        )}
      </form>
    </Sheet>
  );
}
