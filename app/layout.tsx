import type { Metadata, Viewport } from "next";
import { Geist_Mono, Work_Sans } from "next/font/google";
import Script from "next/script";
import { headers } from "next/headers";
import "./globals.css";
import { AppShell } from "@/components/shell/AppShell";
import { Monitoring } from "@/components/monitoring/Monitoring";
import { themeInitScript } from "@/components/shell/ThemeController";

// Work Sans matches Syllabus Sync's primary typeface.
const workSans = Work_Sans({
  variable: "--font-work-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "Sylla — the AI study assistant for Syllabus Sync",
    template: "%s · Sylla",
  },
  description:
    "Sylla is an AI-assisted study app in development for Syllabus Sync, with chat, browser-saved conversation history and prototype study tools. Live AI functionality is temporarily disabled.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#edeade" },
    { media: "(prefers-color-scheme: dark)", color: "#262826" },
  ],
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Reading the request makes every page dynamic, which per-request CSP
  // nonces require (see proxy.ts).
  const nonce = (await headers()).get('x-nonce') ?? undefined;
  return (
    <html
      lang="en"
      className={`${workSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <head>
        {/* Applies the stored theme before first paint (no flash).
            themeInitScript is a static compile-time constant — no user or
            external input reaches it. */}
        <Script id="sylla-theme-init" strategy="beforeInteractive" nonce={nonce}>
          {themeInitScript}
        </Script>
      </head>
      <body className="min-h-full">
        <AppShell>{children}</AppShell>
        <Monitoring />
      </body>
    </html>
  );
}
