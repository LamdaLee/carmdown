/**
 * Which reminders are due right now (spec §10 알림): dose times, injection-day
 * morning, and 3 days before the next prescription date. Pure function; the
 * cron route supplies data and de-duplicates with `key`.
 */
import { addDays, formatDayLabel, todayKey, zonedInstant } from "./dates";
import { checksForDay, phaseOn } from "./schedule";
import { DEFAULT_SLOT_TIMES, SLOT_LABEL, type DosePhase, type Medication, type MedicationLog, type Slot } from "./types";

export interface NotifyPrefs {
  meds: boolean;
  injection: boolean;
  refill: boolean;
}
export const DEFAULT_NOTIFY: NotifyPrefs = { meds: true, injection: true, refill: true };

export interface Notice {
  key: string; // unique per user per reminder, used to avoid repeats
  title: string;
  body: string;
  url: string;
  tag: string;
}

/** A reminder is sent during this many minutes after its time (cron runs every 15). */
export const SEND_WINDOW_MIN = 60;

export function dueNotices(input: {
  now: Date;
  prefs?: Partial<NotifyPrefs> | null;
  slotTimes?: Partial<Record<Slot, string>> | null;
  medications: Medication[];
  logs: MedicationLog[];
  phases: DosePhase[];
}): Notice[] {
  const prefs = { ...DEFAULT_NOTIFY, ...(input.prefs ?? {}) };
  const slotTimes = { ...DEFAULT_SLOT_TIMES, ...(input.slotTimes ?? {}) };
  const now = input.now.getTime();
  const day = todayKey(input.now);
  const inWindow = (iso: string) => {
    const t = new Date(iso).getTime();
    return t <= now && now < t + SEND_WINDOW_MIN * 60_000;
  };
  const out: Notice[] = [];

  const items = checksForDay(input.medications, input.logs, day, slotTimes).filter((c) => !c.log && inWindow(c.scheduledFor));

  if (prefs.injection) {
    for (const c of items.filter((i) => i.isInjection)) {
      const dose = c.medication.is_glp1 ? phaseOn(input.phases, c.medication.id, day)?.dose_mg : null;
      out.push({
        key: `inj:${c.medication.id}:${day}`,
        title: "오늘은 주사일이에요",
        body: `${c.medication.name}${dose != null ? ` ${Number(dose).toFixed(1)}mg` : ""} · 주사한 뒤 오늘 화면에서 체크해 주세요`,
        url: "/",
        tag: "injection",
      });
    }
  }

  if (prefs.meds) {
    const bySlot = new Map<Slot, string[]>();
    for (const c of items.filter((i) => !i.isInjection)) bySlot.set(c.slot, [...(bySlot.get(c.slot) ?? []), c.medication.name]);
    for (const [slot, names] of bySlot) {
      out.push({
        key: `med:${day}:${slot}`,
        title: `${SLOT_LABEL[slot]} 약 먹을 시간이에요`,
        body: names.join(", "),
        url: "/",
        tag: `med-${slot}`,
      });
    }
  }

  if (prefs.refill && inWindow(zonedInstant(day, slotTimes.morning))) {
    const target = addDays(day, 3);
    for (const m of input.medications.filter((x) => x.is_active && x.next_refill_date === target)) {
      out.push({
        key: `refill:${m.id}:${m.next_refill_date}`,
        title: "처방 받을 날이 다가와요",
        body: `${m.name} · ${formatDayLabel(target)} (3일 남음)`,
        url: "/meds",
        tag: `refill-${m.id}`,
      });
    }
  }
  return out;
}
