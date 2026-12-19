/** Sends a test notification to the signed-in user's devices (Settings → 알림 → 테스트). */
import { adminClient, pushConfigured, sendNotice, type SubscriptionRow } from "@/lib/push-server";

export async function POST(request: Request) {
  const missing = pushConfigured();
  if (missing) return Response.json({ error: missing }, { status: 500 });
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return Response.json({ error: "unauthorized" }, { status: 401 });

  const admin = adminClient();
  const { data: user, error } = await admin.auth.getUser(token);
  if (error || !user.user) return Response.json({ error: "unauthorized" }, { status: 401 });

  const { data: subs } = await admin.from("push_subscriptions").select("id, user_id, endpoint, p256dh, auth").eq("user_id", user.user.id);
  if (!subs?.length) return Response.json({ error: "no subscriptions" }, { status: 404 });
  const r = await sendNotice(admin, subs as SubscriptionRow[], { title: "오늘의 몸", body: "알림이 잘 와요.", url: "/settings", tag: "test" });
  return Response.json({ ok: true, ...r });
}
