import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { ko } from "date-fns/locale";

/** All "day" boundaries in the app are computed in this time zone. */
export const TZ = "Asia/Seoul";

const DAY_MS = 86_400_000;

/** Calendar day (yyyy-MM-dd) of an instant, in Asia/Seoul. */
export function dayKey(instant: string | Date, tz: string = TZ): string {
  return formatInTimeZone(new Date(instant), tz, "yyyy-MM-dd");
}

/** Today's calendar day in Asia/Seoul. */
export function todayKey(now: Date = new Date(), tz: string = TZ): string {
  return dayKey(now, tz);
}

/** Days since epoch for a yyyy-MM-dd key (timezone-free arithmetic). */
export function dayNumber(key: string): number {
  const [y, m, d] = key.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / DAY_MS);
}

export function keyFromDayNumber(n: number): string {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

export function addDays(key: string, days: number): string {
  return keyFromDayNumber(dayNumber(key) + days);
}

export function diffDays(a: string, b: string): number {
  return dayNumber(a) - dayNumber(b);
}

/** 0 = Sunday … 6 = Saturday, for a yyyy-MM-dd key. */
export function weekdayOf(key: string): number {
  return new Date(dayNumber(key) * DAY_MS).getUTCDay();
}

/** Instant (ISO string) for a wall-clock time on a given Seoul day. */
export function zonedInstant(key: string, hhmm: string, tz: string = TZ): string {
  return fromZonedTime(`${key}T${hhmm}:00`, tz).toISOString();
}

/** Value for <input type="datetime-local"> showing an instant in Seoul time. */
export function toLocalInput(instant: string | Date, tz: string = TZ): string {
  return formatInTimeZone(new Date(instant), tz, "yyyy-MM-dd'T'HH:mm");
}

/** Parse a datetime-local input value (Seoul wall clock) to an ISO instant. */
export function fromLocalInput(value: string, tz: string = TZ): string {
  return fromZonedTime(value.length === 16 ? `${value}:00` : value, tz).toISOString();
}

/** Hour of day (0–23) of an instant in Seoul. */
export function hourOf(instant: string | Date, tz: string = TZ): number {
  return Number(formatInTimeZone(new Date(instant), tz, "H"));
}

export function formatDayLabel(key: string): string {
  return formatInTimeZone(new Date(`${key}T12:00:00Z`), "UTC", "M월 d일 (EEE)", { locale: ko });
}

export function formatShortDay(key: string): string {
  return formatInTimeZone(new Date(`${key}T12:00:00Z`), "UTC", "M/d", { locale: ko });
}

export function formatTime(instant: string | Date, tz: string = TZ): string {
  return formatInTimeZone(new Date(instant), tz, "HH:mm");
}

export function formatDateTime(instant: string | Date, tz: string = TZ): string {
  return formatInTimeZone(new Date(instant), tz, "M월 d일 HH:mm", { locale: ko });
}
