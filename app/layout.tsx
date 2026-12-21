import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { AppShell } from "@/components/app-shell";
import { themeInitScript } from "@/components/theme";
import "./globals.css";

// NanumSquareRound: soft, rounded Korean sans for the whole app (OFL, see app/fonts/LICENSE.md).
const rounded = localFont({
  src: [
    { path: "./fonts/NanumSquareRoundR.woff2", weight: "400" },
    { path: "./fonts/NanumSquareRoundB.woff2", weight: "700" },
    { path: "./fonts/NanumSquareRoundEB.woff2", weight: "800" },
  ],
  variable: "--font-rounded",
  display: "swap",
});

export const metadata: Metadata = {
  title: "오늘의 몸",
  description: "체중 · 혈당 · 약 · 부작용 · 하루 일지 기록",
  applicationName: "오늘의 몸",
  appleWebApp: { capable: true, title: "오늘의 몸", statusBarStyle: "default" },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#eef2f8" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1426" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" suppressHydrationWarning className={`h-full antialiased ${rounded.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-full">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
