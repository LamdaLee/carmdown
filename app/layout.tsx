import type { Metadata, Viewport } from "next";
import { Noto_Serif_KR } from "next/font/google";
import { AppShell } from "@/components/app-shell";
import { themeInitScript } from "@/components/theme";
import "./globals.css";

// Serif for headings only; Korean glyphs load on demand by unicode range.
const serif = Noto_Serif_KR({ weight: ["700", "900"], subsets: ["latin"], variable: "--font-noto-serif-kr", display: "swap", preload: false });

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
    <html lang="ko" suppressHydrationWarning className={`h-full antialiased ${serif.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-full">
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
