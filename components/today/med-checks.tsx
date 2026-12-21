"use client";

import { Check, ChevronDown, MoreHorizontal, Package, Syringe } from "lucide-react";
import { useRef, useState } from "react";
import { formatTime, todayKey } from "@/lib/dates";
import { checksForDay, groupIntoPackets, phaseOn, suggestSite, type CheckItem, type Packet } from "@/lib/schedule";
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
  const [packetFor, setPacketFor] = useState<Packet | null>(null);
  const rows = groupIntoPackets(items);

  const doseOf = (item: CheckItem) => (item.medication.is_glp1 ? (phaseOn(dose_phases, item.medication.id, today)?.dose_mg ?? null) : null);

  const record = (item: CheckItem, patch: { status: LogStatus; injection_site?: InjectionSite | null; note?: string | null; at?: string }) =>
    upsert(
      "medication_logs",
      {
        user_id: session.user.id,
        medication_id: item.medication.id,
        scheduled_for: item.scheduledFor,
        taken_at: patch.status === "skipped" ? null : (item.log?.taken_at ?? patch.at ?? new Date().toISOString()),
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

  /** One tap on a packet: everything in it not yet recorded becomes "taken" at the same time. */
  const tapPacket = (p: Packet) => {
    if (p.settled) return setPacketFor(p);
    const at = new Date().toISOString();
    for (const item of p.items) if (!item.log) void record(item, { status: "taken", at });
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
          {rows.map((r) =>
            r.kind === "packet" ? (
              <PacketRow key={r.packet.key} packet={r.packet} onTap={() => tapPacket(r.packet)} onMore={() => setPacketFor(r.packet)}>
                {r.packet.items.map((item) => (
                  <CheckRow key={item.key} item={item} dose={doseOf(item)} inPacket onTap={() => tap(item)} onMore={() => setOptionsFor(item)} />
                ))}
              </PacketRow>
            ) : (
              <CheckRow key={r.item.key} item={r.item} dose={doseOf(r.item)} onTap={() => tap(r.item)} onMore={() => setOptionsFor(r.item)} />
            ),
          )}
        </ul>
      )}
      <p className="text-sm text-muted mt-3">
        누르면 복용 완료{rows.some((r) => r.kind === "packet") && " (봉지는 안의 약 전부)"} · 길게 누르거나 ⋯ 를 누르면 건너뜀/늦게 먹음/메모
      </p>

      <SiteSheet
        item={siteFor}
        onClose={() => setSiteFor(null)}
        onPick={(site) => {
          if (siteFor) void record(siteFor, { status: "taken", injection_site: site });
          setSiteFor(null);
        }}
        logs={medication_logs.filter((l) => l.medication_id === siteFor?.medication.id)}
      />
      <PacketSheet
        key={packetFor ? `${packetFor.key}:${packetFor.taken}` : "none"}
        packet={packetFor}
        onClose={() => setPacketFor(null)}
        onSave={(status, note) => {
          if (!packetFor) return;
          const at = new Date().toISOString();
          for (const item of packetFor.items) void record(item, { status, note, at });
          setPacketFor(null);
        }}
        onClear={() => {
          for (const item of packetFor?.items ?? []) if (item.log) void remove("medication_logs", item.log.id);
          setPacketFor(null);
        }}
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

/** Tap vs. long-press (opens the options) on one button. */
function usePress(onTap: () => void, onMore: () => void) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);
  const cancel = () => timer.current && clearTimeout(timer.current);
  return {
    onPointerDown: () => {
      longPressed.current = false;
      timer.current = setTimeout(() => {
        longPressed.current = true;
        onMore();
      }, 550);
    },
    onPointerUp: cancel,
    onPointerLeave: cancel,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    onClick: () => !longPressed.current && onTap(),
  };
}

const medName = (item: CheckItem, dose: number | null) =>
  item.isInjection && dose != null ? `${item.medication.name} ${dose}mg` : `${item.medication.name}${item.medication.dose_text ? ` ${item.medication.dose_text}` : ""}`;

function PacketRow({ packet, onTap, onMore, children }: { packet: Packet; onTap: () => void; onMore: () => void; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const press = usePress(onTap, onMore);
  const n = packet.items.length;
  const done = packet.settled && packet.taken === n;
  const partial = !done && packet.items.some((i) => i.log);
  const takenAt = packet.items.map((i) => i.log?.taken_at).find(Boolean);
  const skipped = packet.settled && packet.taken === 0;
  return (
    <li className="sm:col-span-2">
      <div className={cn("rounded-2xl border", done ? "bg-primary-soft border-primary/40" : skipped ? "bg-surface-2 border-line" : "bg-surface border-line")}>
        <div className="flex items-stretch gap-1">
          <button type="button" {...press} aria-pressed={done} className="flex-1 flex items-center gap-3 px-3 min-h-20 text-left select-none rounded-2xl">
            <span className={cn("size-10 shrink-0 rounded-xl border-2 grid place-items-center", done ? "bg-primary border-primary text-primary-ink" : "border-muted/60 text-muted")}>
              {done ? <Check className="size-6" strokeWidth={3} /> : <Package className="size-5" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className={cn("block text-lg font-bold", skipped && "line-through text-muted")}>{SLOT_LABEL[packet.slot]} 약 봉지</span>
              <span className="block text-sm text-muted line-clamp-2">
                {n}가지 · {packet.items.map((i) => medName(i, null)).join(", ")}
              </span>
            </span>
            <span className="text-sm text-muted text-right shrink-0">
              {done ? "먹음" : skipped ? "건너뜀" : partial ? `${packet.taken}/${n} 먹음` : null}
              {(done || partial) && takenAt && <span className="block num">{formatTime(takenAt)}</span>}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-label={`${SLOT_LABEL[packet.slot]} 약 봉지 ${open ? "접기" : "펼쳐서 약마다 보기"}`}
            className="w-11 grid place-items-center rounded-2xl text-muted active:bg-surface-2"
          >
            <ChevronDown className={cn("size-5 transition-transform", open && "rotate-180")} />
          </button>
        </div>
        {open && <ul className="grid gap-2 border-t border-line p-2">{children}</ul>}
      </div>
    </li>
  );
}

function CheckRow({ item, dose, inPacket, onTap, onMore }: { item: CheckItem; dose: number | null; inPacket?: boolean; onTap: () => void; onMore: () => void }) {
  const press = usePress(onTap, onMore);
  const status = item.log?.status;
  const done = status === "taken" || status === "late";
  const name = medName(item, dose);

  return (
    <li className="flex items-stretch gap-1">
      <button
        type="button"
        {...press}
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
          {(!inPacket || item.medication.category) && (
            <span className="block text-sm text-muted">{(inPacket ? [item.medication.category] : [SLOT_LABEL[item.slot], item.medication.category]).filter(Boolean).join(" · ")}</span>
          )}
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

function PacketSheet({
  packet,
  onClose,
  onSave,
  onClear,
}: {
  packet: Packet | null;
  onClose: () => void;
  onSave: (status: LogStatus, note: string | null) => void;
  onClear: () => void;
}) {
  const first = packet?.items.find((i) => i.log)?.log;
  const [status, setStatus] = useState<LogStatus>(first?.status ?? "taken");
  const [note, setNote] = useState(first?.note ?? "");
  return (
    <Sheet open={!!packet} onClose={onClose} title={packet ? `${SLOT_LABEL[packet.slot]} 약 봉지` : ""}>
      <div className="space-y-4">
        <ul className="rounded-2xl bg-surface-2 px-4 py-3 space-y-1">
          {packet?.items.map((i) => (
            <li key={i.key} className="flex justify-between gap-3">
              <span className="font-semibold">{medName(i, null)}</span>
              <span className="text-muted">{i.log ? STATUS_LABEL[i.log.status] : "기록 없음"}</span>
            </li>
          ))}
        </ul>
        <p className="text-muted">아래에서 고르면 봉지 안의 약 전부에 똑같이 적용돼요. 약마다 다르게 하려면 봉지를 펼쳐서 고치세요.</p>
        <Segmented value={status} onChange={setStatus} options={(["taken", "late", "skipped"] as const).map((v) => ({ value: v, label: STATUS_LABEL[v] }))} />
        <Field label="메모 (선택)">{(id) => <Textarea id={id} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />}</Field>
        <Button variant="primary" size="lg" className="w-full" onClick={() => onSave(status, note.trim() || null)}>
          저장
        </Button>
        {packet?.items.some((i) => i.log) && (
          <Button variant="danger" className="w-full" onClick={onClear}>
            봉지 기록 지우기
          </Button>
        )}
      </div>
    </Sheet>
  );
}
