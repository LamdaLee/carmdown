import { addDays, diffDays, weekdayOf, zonedInstant } from "./dates";
import {
  DEFAULT_SLOT_TIMES,
  SITES,
  SLOT_LABEL,
  SLOTS,
  WEEKDAY_LABEL,
  type Schedule,
  type DosePhase,
  type InjectionSite,
  type Medication,
  type MedicationLog,
  type Slot,
} from "./types";

export interface CheckItem {
  key: string;
  medication: Medication;
  slot: Slot;
  scheduledFor: string; // ISO instant
  log: MedicationLog | null;
  isInjection: boolean;
}

/** Whether a medication is scheduled on a given Seoul day. */
export function isScheduledOn(m: Medication, day: string): boolean {
  if (m.schedule.type === "daily") return true;
  if (m.schedule.type === "weekly") return weekdayOf(day) === m.schedule.weekday;
  return false;
}

/** Build "오늘 체크" items from active medications' schedules for `day`. */
export function checksForDay(
  meds: Medication[],
  logs: MedicationLog[],
  day: string,
  slotTimes: Record<Slot, string> = DEFAULT_SLOT_TIMES,
): CheckItem[] {
  const items: CheckItem[] = [];
  const active = meds.filter((m) => m.is_active).sort((a, b) => a.sort_order - b.sort_order);
  for (const slot of SLOTS) {
    for (const m of active) {
      if (m.schedule.type === "as_needed" || !isScheduledOn(m, day)) continue;
      if (!m.schedule.slots.includes(slot)) continue;
      const scheduledFor = zonedInstant(day, slotTimes[slot] ?? DEFAULT_SLOT_TIMES[slot]);
      const log =
        logs.find(
          (l) =>
            l.medication_id === m.id &&
            l.scheduled_for != null &&
            new Date(l.scheduled_for).getTime() === new Date(scheduledFor).getTime(),
        ) ?? null;
      items.push({
        key: `${m.id}:${slot}`,
        medication: m,
        slot,
        scheduledFor,
        log,
        isInjection: m.is_glp1 || m.kind === "injection",
      });
    }
  }
  return items;
}

/** Days until the next scheduled day of a weekly medication (0 = today). */
export function daysUntilNext(m: Medication, today: string): number | null {
  if (m.schedule.type !== "weekly") return null;
  return (m.schedule.weekday - weekdayOf(today) + 7) % 7;
}

/** The dose phase active on a day (latest started_on ≤ day, not ended before day). */
export function phaseOn(phases: DosePhase[], medicationId: string, day: string): DosePhase | null {
  return (
    phases
      .filter((p) => p.medication_id === medicationId)
      .filter((p) => p.started_on <= day && (p.ended_on == null || p.ended_on >= day))
      .sort((a, b) => b.started_on.localeCompare(a.started_on))[0] ?? null
  );
}

/**
 * Suggest an injection site: rotate away from recent sites. Returns the last
 * used site (to dim) and the least-recently-used site (to recommend).
 */
export function suggestSite(logs: MedicationLog[]): {
  last: InjectionSite | null;
  recommended: InjectionSite;
} {
  const used = logs
    .filter((l) => l.injection_site && l.taken_at)
    .sort((a, b) => new Date(b.taken_at!).getTime() - new Date(a.taken_at!).getTime());
  const last = used[0]?.injection_site ?? null;
  const lastUsed = new Map<InjectionSite, number>();
  for (const l of used) {
    if (!lastUsed.has(l.injection_site!)) lastUsed.set(l.injection_site!, new Date(l.taken_at!).getTime());
  }
  const recommended = [...SITES].sort((a, b) => (lastUsed.get(a) ?? 0) - (lastUsed.get(b) ?? 0))[0];
  return { last, recommended };
}

/** Next refill reminder: within 3 days before next_refill_date (or overdue). */
export function refillDue(m: Medication, today: string): number | null {
  if (!m.is_active || !m.next_refill_date) return null;
  const d = diffDays(m.next_refill_date, today);
  return d <= 3 ? d : null;
}

/** When a new dose phase starts on `startedOn`, the previous one ends the day before. */
export function previousPhaseEnd(startedOn: string): string {
  return addDays(startedOn, -1);
}

/** Human-readable schedule, e.g. "매일 아침·저녁". */
export function scheduleText(s: Schedule): string {
  if (s.type === "as_needed") return "필요할 때";
  const slots = s.slots.map((x) => SLOT_LABEL[x]).join("·");
  return s.type === "daily" ? `매일 ${slots}` : `매주 ${WEEKDAY_LABEL[s.weekday]}요일 ${slots}`;
}

/** A time slot's oral medications taken together from one pharmacy packet (약봉지). */
export interface Packet {
  key: string;
  slot: Slot;
  items: CheckItem[];
  /** how many of the items are recorded as taken (incl. late) */
  taken: number;
  /** every item has some record (taken, late or skipped) */
  settled: boolean;
}

/**
 * Split today's checks into packets and single rows: two or more non-injection
 * medications in the same slot become one packet; everything else stays a row.
 * Order follows the slots, so the list still reads morning → bedtime.
 */
export function groupIntoPackets(items: CheckItem[]): ({ kind: "packet"; packet: Packet } | { kind: "single"; item: CheckItem })[] {
  const out: ({ kind: "packet"; packet: Packet } | { kind: "single"; item: CheckItem })[] = [];
  for (const slot of SLOTS) {
    const inSlot = items.filter((i) => i.slot === slot);
    const oral = inSlot.filter((i) => !i.isInjection);
    for (const i of inSlot.filter((x) => x.isInjection)) out.push({ kind: "single", item: i });
    if (oral.length >= 2) {
      out.push({
        kind: "packet",
        packet: {
          key: `packet:${slot}`,
          slot,
          items: oral,
          taken: oral.filter((i) => i.log?.status === "taken" || i.log?.status === "late").length,
          settled: oral.every((i) => i.log != null),
        },
      });
    } else {
      for (const i of oral) out.push({ kind: "single", item: i });
    }
  }
  return out;
}

/**
 * Group medications by their category, keeping the user's order: groups appear in
 * the order of their first medication, and uncategorised ones come last.
 */
export function groupByCategory(meds: Medication[]): { category: string | null; meds: Medication[] }[] {
  const sorted = [...meds].sort((a, b) => a.sort_order - b.sort_order);
  const groups = new Map<string | null, Medication[]>();
  for (const m of sorted) {
    const c = m.category?.trim() || null;
    if (c !== null) groups.set(c, [...(groups.get(c) ?? []), m]);
  }
  const out = [...groups].map(([category, meds]) => ({ category, meds }));
  const rest = sorted.filter((m) => !m.category?.trim());
  if (rest.length) out.push({ category: null, meds: rest });
  return out;
}
