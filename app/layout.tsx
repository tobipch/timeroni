import type { Metadata, Viewport } from "next";
import { AppShell } from "@/components/shell/AppShell";
import { S_THEME_SCRIPT } from "@/lib/settings/themeScript";
import { firstVisitScript, readPreloadList } from "@/lib/pwa/firstVisit";
import { recursive } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "Timeroni",
  description: "Speedcubing timer",
  applicationName: "Timeroni",
  icons: {
    icon: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
  // "black" (not "black-translucent"): the background is black anyway, and the translucent style
  // makes iOS standalone apps compute the viewport without the status bar, which lifts everything
  // anchored at the bottom by the status bar height.
  appleWebApp: { capable: true, title: "Timeroni", statusBarStyle: "black" },
  // Next.js emits only the generic tag; older iOS versions still read the Apple-prefixed one.
  other: { "apple-mobile-web-app-capable": "yes" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  // Follows the system appearance; AppShell rewrites these when the appearance is overridden.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f0f2fa" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // data-theme is set by the inline script before hydration.
    <html lang="en" className={recursive.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: S_THEME_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: firstVisitScript(readPreloadList(process.cwd())) }} />
      </head>
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
