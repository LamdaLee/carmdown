"use client";

import { useEffect, useState } from "react";
import { DEFAULT_NOTIFY, type NotifyPrefs } from "@/lib/notify";
import { getSupabase } from "@/lib/supabase";
import { useData } from "../data-provider";
import { Banner, Button, Card, SectionTitle } from "../ui";
import { useToast } from "../ui/toast";

const VAPID = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

type State = "unsupported" | "loading" | "off" | "on" | "denied";

const KINDS: { key: keyof NotifyPrefs; label: string; hint: string }[] = [
  { key: "meds", label: "복용 시간", hint: "아침·점심·저녁·자기 전, 아직 체크하지 않은 약" },
  { key: "injection", label: "주사일 아침", hint: "주사 요일 아침 시간에" },
  { key: "refill", label: "처방일 3일 전", hint: "다음 처방일 3일 전 아침에" },
];

export function NotificationsCard() {
  const { profile, saveProfile, session, offline } = useData();
  const toast = useToast();
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);
  const prefs = { ...DEFAULT_NOTIFY, ...(profile?.notify ?? {}) };

  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setState("unsupported");
      return;
    }
    if (Notification.permission === "denied") return setState("denied");
    navigator.serviceWorker.getRegistration().then(async (reg) => {
      const sub = await reg?.pushManager.getSubscription();
      setState(sub ? "on" : "off");
    });
  }, []);

  const enable = async () => {
    setBusy(true);
    try {
      if ((await Notification.requestPermission()) !== "granted") return setState("denied");
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(VAPID!) }));
      const json = sub.toJSON();
      const { error } = await getSupabase().rpc("claim_push_subscription", {
        p_endpoint: sub.endpoint,
        p_p256dh: json.keys?.p256dh,
        p_auth: json.keys?.auth,
        p_user_agent: navigator.userAgent.slice(0, 200),
      });
      if (error) throw error;
      setState("on");
      toast.show({ text: "이 기기에서 알림을 받아요" });
    } catch (e) {
      toast.show({ text: `알림을 켜지 못했어요: ${(e as Error).message}`, tone: "danger" });
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await getSupabase().from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
      await sub.unsubscribe();
    }
    setState("off");
    setBusy(false);
  };

  const test = async () => {
    setBusy(true);
    const res = await fetch("/api/push/test", { method: "POST", headers: { Authorization: `Bearer ${session.access_token}` } }).catch(() => null);
    setBusy(false);
    if (res?.ok) toast.show({ text: "테스트 알림을 보냈어요" });
    else toast.show({ text: `보내지 못했어요 (${res ? (await res.json().catch(() => ({}))).error ?? res.status : "연결 없음"})`, tone: "danger" });
  };

  return (
    <Card>
      <SectionTitle>알림</SectionTitle>
      {!VAPID ? (
        <p className="text-muted">서버에 알림 키가 설정되지 않았어요. README의 ‘알림 설정’을 참고해 주세요.</p>
      ) : state === "unsupported" ? (
        <p className="text-muted">이 브라우저는 알림을 지원하지 않아요. 안드로이드나 맥의 Chrome에서 앱을 설치해 쓰면 받을 수 있어요.</p>
      ) : (
        <div className="space-y-4">
          {state === "denied" && <Banner tone="warning">브라우저에서 알림이 차단돼 있어요. 주소창의 사이트 설정에서 알림을 허용해 주세요.</Banner>}
          <div className="flex flex-wrap gap-2">
            {state === "on" ? (
              <>
                <Button onClick={test} disabled={busy || offline}>
                  테스트 알림 보내기
                </Button>
                <Button variant="ghost" onClick={disable} disabled={busy}>
                  이 기기 알림 끄기
                </Button>
              </>
            ) : (
              <Button variant="primary" onClick={enable} disabled={busy || state === "loading" || state === "denied" || offline}>
                이 기기에서 알림 받기
              </Button>
            )}
          </div>
          <fieldset className="space-y-1">
            <legend className="text-sm font-semibold text-muted mb-1">받을 알림 (모든 기기 공통)</legend>
            {KINDS.map((k) => (
              <label key={k.key} className="flex items-start gap-3 min-h-12 py-1">
                <input
                  type="checkbox"
                  className="size-5 mt-0.5"
                  checked={prefs[k.key]}
                  onChange={(e) => void saveProfile({ notify: { ...prefs, [k.key]: e.target.checked } })}
                />
                <span>
                  <b>{k.label}</b>
                  <span className="block text-sm text-muted">{k.hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
        </div>
      )}
    </Card>
  );
}
