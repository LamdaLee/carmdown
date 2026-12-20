/**
 * Server-only helpers for Web Push (used by app/api/*). Never import from client code:
 * this uses the Supabase service-role key.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { timingSafeEqual } from "node:crypto";
import { sendNotification, setVapidDetails } from "web-push";
import type { Notice } from "./notify";

export function pushConfigured(): string | null {
  const missing = [
    ["SUPABASE_SERVICE_ROLE_KEY", process.env.SUPABASE_SERVICE_ROLE_KEY],
    ["NEXT_PUBLIC_VAPID_PUBLIC_KEY", process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY],
    ["VAPID_PRIVATE_KEY", process.env.VAPID_PRIVATE_KEY],
    ["VAPID_SUBJECT", process.env.VAPID_SUBJECT],
  ].filter(([, v]) => !v);
  return missing.length ? `missing env: ${missing.map(([k]) => k).join(", ")}` : null;
}

/** Service-role client. SUPABASE_URL lets Docker use an internal address. */
export function adminClient(): SupabaseClient {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL!;
  return createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false, autoRefreshToken: false } });
}

let vapidSet = false;
function setVapid() {
  if (vapidSet) return;
  setVapidDetails(process.env.VAPID_SUBJECT!, process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!, process.env.VAPID_PRIVATE_KEY!);
  vapidSet = true;
}

export interface SubscriptionRow {
  id: string;
  user_id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** Send one notice to every subscription; removes subscriptions the push service says are gone. */
export async function sendNotice(admin: SupabaseClient, subs: SubscriptionRow[], n: Pick<Notice, "title" | "body" | "url" | "tag">) {
  setVapid();
  let sent = 0;
  const gone: string[] = [];
  await Promise.all(
    subs.map(async (s) => {
      try {
        await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(n), { TTL: 3600 });
        sent++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) gone.push(s.id);
        else console.error("push failed", status, (e as Error).message);
      }
    }),
  );
  if (gone.length) await admin.from("push_subscriptions").delete().in("id", gone);
  return { sent, removed: gone.length };
}

/** Constant-time check of "Authorization: Bearer <CRON_SECRET>". */
export function cronAuthorized(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}
