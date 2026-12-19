"use client";

import { Check, MoreHorizontal, Syringe } from "lucide-react";
import { useRef, useState } from "react";
import { formatTime, todayKey } from "@/lib/dates";
import { checksForDay, phaseOn, suggestSite, type CheckItem } from "@/lib/schedule";
import { DEFAULT_SLOT_TIMES, SITE_LABEL, SITES, SLOT_LABEL, type InjectionSite, type LogStatus } from "@/lib/types";
import { useData } from "../data-provider";
import { Button, Card, cn, Empty, Field, SectionTitle, Segmented, Sheet, Textarea } from "../ui";
import Link from "next/link";

const STATUS_LABEL: Record<LogStatus, string> = { taken: "먹음", late: "늦게 먹음", skipped: "건너뜀" };

export function MedChecks() {
  const { medications, medication_logs, dose_phases, profile, upsert, remove, session } = useData();
  const today = todayKey();
  const items = checksForDay(medications, medication_logs, today, { ...DEFAULT_SLOT_TIMES, ...(profile?.slot_times ?? {}) });
  const [siteFor, setSiteFor] = useState<CheckItem | null>(null);
  const [optionsFor, setOptionsFor] = useState<CheckItem | null>(null);

  const doseOf = (item: CheckItem) => (item.medication.is_glp1 ? (phaseOn(dose_phases, item.medication.id, today)?.dose_mg ?? null) : null);

  const record = (item: CheckItem, patch: { status: LogStatus; injection_site?: InjectionSite | null; note?: string | null }) =>
    upsert(
      "medication_logs",
      {
        user_id: session.user.id,
        medication_id: item.medication.id,
        scheduled_for: item.scheduledFor,
        taken_at: patch.status === "skipped" ? null : (item.log?.taken_at ?? new Date().toISOString()),
        dose_mg: item.isInjection ? doseOf(item) : null,
        injection_site: patch.injection_site ?? item.log?.injection_site ?? null,
        note: patch.note !== undefined ? patch.note : (item.log?.note ?? null),
        status: patch.status,
      },
      "user_id,medication_id,scheduled_for",
    );

  const tap = (item: CheckItem) => {
    if (item.log) return setOptionsFor(item);
    if (item.isInjection) return setSiteFor(item);
    void record(item, { status: "taken" });
  };

  return (
    <Card>
      <SectionTitle>오늘 체크</SectionTitle>
      {items.length === 0 ? (
        <Empty>
          오늘 예정된 약이 없어요.{" "}
          <Link href="/meds" className="text-primary font-semibold underline underline-offset-4">
            약 등록하기
          </Link>
        </Empty>
      ) : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {items.map((item) => (
            <CheckRow key={item.key} item={item} dose={doseOf(item)} onTap={() => tap(item)} onMore={() => setOptionsFor(item)} />
          ))}
        </ul>
      )}
      <p className="text-sm text-muted mt-3">누르면 복용 완료 · 길게 누르거나 ⋯ 를 누르면 건너뜀/늦게 먹음/메모</p>

      <SiteSheet
        item={siteFor}
        onClose={() => setSiteFor(null)}
        onPick={(site) => {
          if (siteFor) void record(siteFor, { status: "taken", injection_site: site });
          setSiteFor(null);
        }}
        logs={medication_logs.filter((l) => l.medication_id === siteFor?.medication.id)}
      />
      <OptionsSheet
        key={optionsFor?.key}
        item={optionsFor}
        onClose={() => setOptionsFor(null)}
        onSave={(status, note) => {
          if (!optionsFor) return;
          if (optionsFor.isInjection && status !== "skipped" && !optionsFor.log?.injection_site) {
            // still need an injection site
            const it = optionsFor;
            setOptionsFor(null);
            void record(it, { status, note }).then(() => setSiteFor({ ...it, log: null }));
            return;
          }
          void record(optionsFor, { status, note });
          setOptionsFor(null);
        }}
        onClear={() => {
          if (optionsFor?.log) void remove("medication_logs", optionsFor.log.id);
          setOptionsFor(null);
        }}
      />
    </Card>
  );
}

function CheckRow({ item, dose, onTap, onMore }: { item: CheckItem; dose: number | null; onTap: () => void; onMore: () => void }) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);
  const start = () => {
    longPressed.current = false;
    timer.current = setTimeout(() => {
      longPressed.current = true;
      onMore();
    }, 550);
  };
  const cancel = () => timer.current && clearTimeout(timer.current);
  const status = item.log?.status;
  const done = status === "taken" || status === "late";
  const name = item.isInjection && dose != null ? `${item.medication.name} ${dose}mg` : `${item.medication.name}${item.medication.dose_text ? ` ${item.medication.dose_text}` : ""}`;

  return (
    <li className="flex items-stretch gap-1">
      <button
        type="button"
        onPointerDown={start}
        onPointerUp={cancel}
        onPointerLeave={cancel}
        onContextMenu={(e) => e.preventDefault()}
        onClick={() => !longPressed.current && onTap()}
        aria-pressed={done}
        className={cn(
          "flex-1 flex items-center gap-3 rounded-2xl border px-3 min-h-16 text-left select-none",
          done ? "bg-primary-soft border-primary/40" : status === "skipped" ? "bg-surface-2 border-line" : "bg-surface border-line",
        )}
      >
        <span className={cn("size-8 shrink-0 rounded-lg border-2 grid place-items-center", done ? "bg-primary border-primary text-primary-ink" : "border-muted/60")}>
          {done && <Check className="size-5" strokeWidth={3} />}
          {!done && item.isInjection && <Syringe className="size-4 text-muted" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm text-muted">{SLOT_LABEL[item.slot]}</span>
          <span className={cn("block font-semibold truncate", status === "skipped" && "line-through text-muted")}>{name}</span>
        </span>
        {item.log && (
          <span className="text-sm text-muted text-right shrink-0">
            {STATUS_LABEL[item.log.status]}
            {item.log.taken_at && <span className="block num">{formatTime(item.log.taken_at)}</span>}
            {item.log.injection_site && <span className="block">{SITE_LABEL[item.log.injection_site]}</span>}
          </span>
        )}
      </button>
      <button type="button" onClick={onMore} aria-label={`${item.medication.name} 더보기`} className="w-11 grid place-items-center rounded-2xl text-muted active:bg-surface-2">
        <MoreHorizontal className="size-5" />
      </button>
    </li>
  );
}

function SiteSheet({
  item,
  onClose,
  onPick,
  logs,
}: {
  item: CheckItem | null;
  onClose: () => void;
  onPick: (s: InjectionSite) => void;
  logs: Parameters<typeof suggestSite>[0];
}) {
  const { last, recommended } = suggestSite(logs);
  return (
    <Sheet open={!!item} onClose={onClose} title="주사 부위 선택">
      <div className="grid grid-cols-2 gap-3 pb-2">
        {SITES.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => onPick(s)}
            className={cn(
              "relative min-h-20 rounded-2xl border text-lg font-semibold",
              s === recommended ? "border-primary border-2 bg-primary-soft" : "border-line bg-surface",
              s === last && "opacity-45",
            )}
          >
            {SITE_LABEL[s]}
            {s === recommended && <span className="block text-sm font-bold text-primary">추천</span>}
            {s === last && <span className="block text-sm text-muted">지난번</span>}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

function OptionsSheet({
  item,
  onClose,
  onSave,
  onClear,
}: {
  item: CheckItem | null;
  onClose: () => void;
  onSave: (status: LogStatus, note: string | null) => void;
  onClear: () => void;
}) {
  const [status, setStatus] = useState<LogStatus>(item?.log?.status ?? "taken");
  const [note, setNote] = useState(item?.log?.note ?? "");
  return (
    <Sheet open={!!item} onClose={onClose} title={item ? `${item.medication.name} · ${SLOT_LABEL[item.slot]}` : ""}>
      <div className="space-y-4">
        <Segmented value={status} onChange={setStatus} options={(["taken", "late", "skipped"] as const).map((v) => ({ value: v, label: STATUS_LABEL[v] }))} />
        <Field label="메모 (선택)">{(id) => <Textarea id={id} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
        <Button variant="primary" size="lg" className="w-full" onClick={() => onSave(status, note.trim() || null)}>
          저장
        </Button>
        {item?.log && (
          <Button variant="danger" className="w-full" onClick={onClear}>
            기록 지우기
          </Button>
        )}
      </div>
    </Sheet>
  );
}
