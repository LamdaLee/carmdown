"use client";

import { BookOpen, ClipboardList, Home, LineChart, Pill, Settings } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { AuthGate } from "./auth-gate";
import { DataProvider } from "./data-provider";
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
        <Link href="/" className="px-3 pb-6 text-2xl font-bold">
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
        <main className="mx-auto w-full max-w-5xl px-4 sm:px-6 pt-4 pb-28 lg:pb-12 lg:pt-8">{children}</main>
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

/** Page header: title on the left, settings shortcut on mobile. */
export function PageHeader({ title, sub, right }: { title: React.ReactNode; sub?: React.ReactNode; right?: React.ReactNode }) {
  return (
    <header className="flex items-start justify-between gap-3 mb-4">
      <div className="min-w-0">
        <h1 className="text-2xl sm:text-3xl font-bold">{title}</h1>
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
