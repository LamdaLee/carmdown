"use client";

import { BookOpen, ClipboardList, CloudOff, Home, LineChart, Pill, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { AuthGate } from "./auth-gate";
import { DataProvider, useData } from "./data-provider";
import { EntryProvider } from "./entry/entry-provider";
import { cn } from "./ui";
import { ToastProvider } from "./ui/toast";

const NAV = [
  { href: "/", label: "오늘", icon: Home },
  { href: "/trends", label: "추세", icon: LineChart },
  { href: "/meds", label: "약", icon: Pill },
  { href: "/journal", label: "일지", icon: BookOpen },
  { href: "/visits", label: "진료", icon: ClipboardList },
];

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  if (href === "/visits" && pathname.startsWith("/report")) return true;
  return pathname.startsWith(href);
}

export function AppShell({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  return (
    <ToastProvider>
      <AuthGate>
        {(session) => (
          <DataProvider session={session}>
            <EntryProvider>
              <Frame>{children}</Frame>
            </EntryProvider>
          </DataProvider>
        )}
      </AuthGate>
    </ToastProvider>
  );
}

function Frame({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="min-h-dvh lg:flex">
      {/* desktop sidebar */}
      <aside className="hidden lg:flex lg:flex-col w-60 shrink-0 border-r border-line bg-surface px-3 py-6 sticky top-0 h-dvh no-print">
        <Link href="/" className="display px-3 pb-6 text-2xl font-extrabold">
          오늘의 몸
        </Link>
        <nav className="flex flex-col gap-1" aria-label="주요 메뉴">
          {[...NAV, { href: "/settings", label: "설정", icon: Settings }].map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              aria-current={isActive(pathname, href) ? "page" : undefined}
              className={cn(
                "flex items-center gap-3 rounded-2xl px-4 min-h-12 text-base font-semibold",
                isActive(pathname, href) ? "bg-primary-soft text-ink" : "text-muted hover:bg-surface-2",
              )}
            >
              <Icon className="size-5" aria-hidden />
              {label}
            </Link>
          ))}
        </nav>
      </aside>

      <div className="flex-1 min-w-0">
        <main className="mx-auto w-full max-w-5xl px-4 sm:px-6 pt-4 pb-28 lg:pb-12 lg:pt-8">
          <SyncStatus />
          {children}
        </main>
      </div>

      {/* mobile bottom tabs */}
      <nav
        aria-label="주요 메뉴"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-line bg-surface/95 backdrop-blur pb-[env(safe-area-inset-bottom)] no-print"
      >
        <ul className="grid grid-cols-5">
          {NAV.map(({ href, label, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn("flex flex-col items-center justify-center gap-0.5 min-h-16 text-sm font-semibold", active ? "text-primary" : "text-muted")}
                >
                  <Icon className="size-6" aria-hidden />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

/** Offline / unsent-writes notice. Hidden when everything is synced. */
function SyncStatus() {
  const { offline, pendingCount, sync } = useData();
  if (!offline && pendingCount === 0) return null;
  return (
    <div role="status" className="no-print mb-3 flex items-center gap-3 rounded-2xl bg-surface-2 px-4 py-2.5">
      <CloudOff className="size-5 shrink-0 text-muted" aria-hidden />
      <p className="flex-1">
        {offline ? "인터넷 연결이 없어요." : "보내는 중…"}
        {pendingCount > 0 && <> 이 기기에 저장된 기록 <b>{pendingCount}개</b>는 연결되면 자동으로 보내요.</>}
      </p>
      {offline && pendingCount > 0 && (
        <button className="min-h-12 px-2 font-semibold text-primary underline underline-offset-4" onClick={() => void sync()}>
          다시 시도
        </button>
      )}
    </div>
  );
}

/** Page header: title on the left, settings shortcut on mobile. */
export function PageHeader({ title, sub, right }: { title: React.ReactNode; sub?: React.ReactNode; right?: React.ReactNode }) {
  return (
    <header className="flex items-end justify-between gap-3 mb-5 border-b-2 border-ink pb-3">
      <div className="min-w-0">
        <h1 className="display text-3xl sm:text-4xl font-extrabold">{title}</h1>
        {sub && <div className="text-muted mt-0.5">{sub}</div>}
      </div>
      <div className="flex items-center gap-1 shrink-0">
        {right}
        <Link href="/settings" aria-label="설정" className="lg:hidden size-12 grid place-items-center rounded-full active:bg-surface-2 no-print">
          <Settings className="size-6" />
        </Link>
      </div>
    </header>
  );
}
