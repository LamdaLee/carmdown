"use client";

import type { Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { getSupabase, isConfigured } from "@/lib/supabase";
import { Banner, Button, Card, Field, Input } from "./ui";

const LAST_USER_KEY = "today-body-last-user";

/**
 * Offline, an expired access token cannot be refreshed and Supabase reports no
 * session. Fall back to the last account seen on this device so cached data and
 * the offline queue stay usable; the real session is restored once online.
 */
function offlineSession(): Session | null {
  if (typeof navigator === "undefined" || navigator.onLine) return null;
  try {
    const u = JSON.parse(localStorage.getItem(LAST_USER_KEY) ?? "null");
    return u?.id ? ({ access_token: "", refresh_token: "", expires_in: 0, token_type: "bearer", user: u } as unknown as Session) : null;
  } catch {
    return null;
  }
}

export function AuthGate({ children }: { children: (session: Session) => React.ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    if (!isConfigured()) return;
    const sb = getSupabase();
    const accept = (s: Session | null, event?: string) => {
      if (s) localStorage.setItem(LAST_USER_KEY, JSON.stringify({ id: s.user.id, email: s.user.email }));
      if (event === "SIGNED_OUT") localStorage.removeItem(LAST_USER_KEY);
      setSession(s ?? (event === "SIGNED_OUT" ? null : offlineSession()));
    };
    sb.auth.getSession().then(({ data }) => accept(data.session));
    const { data } = sb.auth.onAuthStateChange((e, s) => accept(s, e));
    const onOnline = () => void sb.auth.getSession().then(({ data }) => data.session && accept(data.session));
    window.addEventListener("online", onOnline);
    return () => {
      data.subscription.unsubscribe();
      window.removeEventListener("online", onOnline);
    };
  }, []);

  if (!isConfigured()) return <SetupNotice />;
  if (session === undefined) return <Splash />;
  if (!session) return <Login />;
  return <>{children(session)}</>;
}

export function Splash() {
  return (
    <div className="min-h-dvh grid place-items-center text-muted" aria-busy="true">
      불러오는 중…
    </div>
  );
}

function SetupNotice() {
  return (
    <main className="min-h-dvh grid place-items-center p-6">
      <Card className="max-w-md space-y-3">
        <h1 className="text-2xl font-bold">설정이 필요해요</h1>
        <p>
          <code>.env.local</code>에 <code>NEXT_PUBLIC_SUPABASE_URL</code>과 <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code>를
          넣고 다시 실행해 주세요. 자세한 방법은 README에 있어요.
        </p>
      </Card>
    </main>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="size-6" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

/** Error text Supabase puts in the URL when an OAuth sign-in fails or is cancelled. */
function oauthErrorFromUrl(): string | null {
  const params = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const err = params.get("error_description") ?? hash.get("error_description");
  if (!err) return null;
  window.history.replaceState(null, "", window.location.pathname);
  return /signup|sign up|not allowed/i.test(err)
    ? "이 계정으로는 가입할 수 없어요. 이미 쓰고 있는 계정으로 로그인해 주세요."
    : "Google 로그인을 마치지 못했어요. 다시 시도해 주세요.";
}

/**
 * Whether the Google provider is turned on in Supabase (read from the public auth
 * settings), so the button appears as soon as it is enabled there, without a rebuild.
 * NEXT_PUBLIC_ENABLE_GOOGLE_LOGIN=true still forces it on.
 */
function useGoogleEnabled(): boolean {
  const forced = process.env.NEXT_PUBLIC_ENABLE_GOOGLE_LOGIN === "true";
  const [enabled, setEnabled] = useState(forced);
  useEffect(() => {
    if (forced) return;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) return;
    let alive = true;
    fetch(`${url}/auth/v1/settings`, { headers: { apikey: key } })
      .then((r) => (r.ok ? r.json() : null))
      .then((s: { external?: { google?: boolean } } | null) => {
        if (alive && s?.external?.google) setEnabled(true);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [forced]);
  return enabled;
}

function Login() {
  const google = useGoogleEnabled();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const showEmail = !google || emailOpen;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const err = oauthErrorFromUrl();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of the OAuth redirect result
    if (err) setError(err);
  }, []);

  const startGoogle = async () => {
    setBusy(true);
    setError(null);
    const { error } = await getSupabase().auth.signInWithOAuth({ provider: "google", options: { redirectTo: window.location.origin } });
    if (error) {
      setBusy(false);
      setError("Google 로그인을 시작하지 못했어요. 인터넷 연결을 확인해 주세요.");
    }
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await getSupabase().auth.signInWithOtp({
      email,
      options: { emailRedirectTo: window.location.origin },
    });
    setBusy(false);
    if (error) setError(error.message);
    else setSent(true);
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await getSupabase().auth.verifyOtp({ email, token: code.trim(), type: "email" });
    setBusy(false);
    if (error) setError("코드가 맞지 않거나 만료됐어요. 다시 받아 주세요.");
  };

  return (
    <main className="min-h-dvh grid place-items-center p-5">
      <Card className="w-full max-w-md space-y-5 p-6">
        <div>
          <h1 className="display text-4xl font-extrabold">오늘의 몸</h1>
          <p className="text-muted mt-1">체중 · 혈당 · 약 · 증상을 한곳에</p>
        </div>

        {google && !sent && (
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => void startGoogle()}
              disabled={busy}
              className="flex min-h-14 w-full items-center justify-center gap-3 rounded-2xl border border-[#747775] bg-white px-5 text-lg font-semibold text-[#1f1f1f] transition-colors active:bg-[#f2f2f2] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            >
              <GoogleMark />
              Google로 시작하기
            </button>
            <p className="text-center text-sm text-muted">처음이면 이 계정으로 바로 가입돼요.</p>
          </div>
        )}

        {google && !showEmail && !sent && (
          <button type="button" className="mx-auto block min-h-12 px-2 text-muted underline underline-offset-4" onClick={() => setEmailOpen(true)}>
            이메일로 로그인
          </button>
        )}

        {showEmail && !sent && (
          <form onSubmit={send} className={google ? "space-y-4 border-t border-line pt-5" : "space-y-4"}>
            <Field label="이메일">
              {(id) => (
                <Input id={id} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
              )}
            </Field>
            <Button variant={google ? "secondary" : "primary"} size="lg" className="w-full" disabled={busy}>
              로그인 메일 받기
            </Button>
          </form>
        )}

        {sent && (
          <form onSubmit={verify} className="space-y-4">
            <Banner tone="info">
              <b>{email}</b>로 메일을 보냈어요. 메일의 링크를 누르거나, 메일에 있는 코드를 아래에 입력하세요.
            </Banner>
            <Field label="메일로 받은 코드">
              {(id) => (
                <Input id={id} inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456" />
              )}
            </Field>
            <Button variant="primary" size="lg" className="w-full" disabled={busy || code.trim().length < 6}>
              코드로 로그인
            </Button>
            <Button type="button" variant="ghost" className="w-full" onClick={() => setSent(false)}>
              {google ? "처음으로 돌아가기" : "이메일 다시 입력"}
            </Button>
          </form>
        )}

        {error && <Banner tone="danger">{error}</Banner>}
      </Card>
    </main>
  );
}
