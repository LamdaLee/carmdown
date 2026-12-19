/**
 * Reminder job. Call every 15 minutes with "Authorization: Bearer $CRON_SECRET"
 * (Vercel Cron does this automatically; see README for other schedulers).
 */
import { addDays, todayKey, zonedInstant } from "@/lib/dates";
import { dueNotices, type NotifyPrefs } from "@/lib/notify";
import { adminClient, cronAuthorized, pushConfigured, sendNotice, type SubscriptionRow } from "@/lib/push-server";
import type { DosePhase, Medication, MedicationLog, Slot } from "@/lib/types";

export async function GET(request: Request) {
  if (!cronAuthorized(request)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const missing = pushConfigured();
  if (missing) return Response.json({ error: missing }, { status: 500 });

  const admin = adminClient();
  const now = new Date();
  const day = todayKey(now);

  const { data: subs, error } = await admin.from("push_subscriptions").select("id, user_id, endpoint, p256dh, auth");
  if (error) return Response.json({ error: error.message }, { status: 500 });
  const byUser = new Map<string, SubscriptionRow[]>();
  for (const s of subs as SubscriptionRow[]) byUser.set(s.user_id, [...(byUser.get(s.user_id) ?? []), s]);

  const report: { user: string; notices: number; sent: number; removed: number }[] = [];
  for (const [userId, userSubs] of byUser) {
    const [profile, meds, logs, phases] = await Promise.all([
      admin.from("profiles").select("notify, slot_times").eq("user_id", userId).maybeSingle(),
      admin.from("medications").select("*").eq("user_id", userId).eq("is_active", true),
      admin
        .from("medication_logs")
        .select("*")
        .eq("user_id", userId)
        .gte("scheduled_for", zonedInstant(day, "00:00"))
        .lt("scheduled_for", zonedInstant(addDays(day, 1), "00:00")),
      admin.from("dose_phases").select("*").eq("user_id", userId),
    ]);
    const notices = dueNotices({
      now,
      prefs: profile.data?.notify as Partial<NotifyPrefs> | null,
      slotTimes: profile.data?.slot_times as Partial<Record<Slot, string>> | null,
      medications: (meds.data ?? []) as Medication[],
      logs: (logs.data ?? []) as MedicationLog[],
      phases: (phases.data ?? []) as DosePhase[],
    });
    let sent = 0;
    let removed = 0;
    for (const n of notices) {
      // claim the key first: only the run that inserts it sends the reminder
      const { data: claimed } = await admin
        .from("notification_log")
        .upsert({ user_id: userId, key: n.key }, { onConflict: "user_id,key", ignoreDuplicates: true })
        .select("key");
      if (!claimed?.length) continue;
      const r = await sendNotice(admin, userSubs, n);
      sent += r.sent;
      removed += r.removed;
    }
    report.push({ user: userId.slice(0, 8), notices: notices.length, sent, removed });
  }
  return Response.json({ ok: true, at: now.toISOString(), users: report });
}
