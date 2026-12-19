"use client";

import type { Session } from "@supabase/supabase-js";
import { useEffect, useState } from "react";
import { getSupabase, isConfigured } from "@/lib/supabase";
import { Banner, Button, Card, Field, Input } from "./ui";

export function AuthGate({ children }: { children: (session: Session) => React.ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    if (!isConfigured()) return;
    const sb = getSupabase();
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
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

function Login() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const google = process.env.NEXT_PUBLIC_ENABLE_GOOGLE_LOGIN === "true";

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
          <h1 className="text-3xl font-bold">오늘의 몸</h1>
          <p className="text-muted mt-1">체중 · 혈당 · 약 · 증상을 한곳에</p>
        </div>
        {!sent ? (
          <form onSubmit={send} className="space-y-4">
            <Field label="이메일">
              {(id) => (
                <Input id={id} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />
              )}
            </Field>
            <Button variant="primary" size="lg" className="w-full" disabled={busy}>
              로그인 메일 받기
            </Button>
          </form>
        ) : (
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
              이메일 다시 입력
            </Button>
          </form>
        )}
        {google && (
          <Button
            variant="secondary"
            size="lg"
            className="w-full"
            onClick={() =>
              getSupabase().auth.signInWithOAuth({ provider: "google", options: { redirectTo: window.location.origin } })
            }
          >
            Google로 로그인
          </Button>
        )}
        {error && <Banner tone="danger">{error}</Banner>}
      </Card>
    </main>
  );
}
