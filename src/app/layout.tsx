import type { Metadata, Viewport } from "next";
import { Nunito } from "next/font/google";
import { I18nProvider } from "@/lib/i18n/client";
import { getLang, getT } from "@/lib/i18n/server";
import { cookies, headers } from "next/headers";
import { SYSTEM_THEME_SCRIPT, THEME_COOKIE, isTheme } from "@/lib/theme";
import { ErrorReporter } from "@/components/ErrorReporter";
import { ServiceWorker } from "@/components/ServiceWorker";
import "./globals.css";

const nunito = Nunito({ subsets: ["latin", "latin-ext", "cyrillic", "cyrillic-ext"], variable: "--font-nunito", display: "swap" });

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return {
    title: t("TeachFlow — Predă mai simplu"),
    description: t("Platforma ta pentru lecții online, elevi și organizarea activității didactice."),
    manifest: "/manifest.webmanifest",
    icons: { apple: "/icons/apple-touch-icon.png" },
    // "default": on iPhone the status bar keeps its own strip, so the clock never sits on the page.
    appleWebApp: { capable: true, title: "TeachFlow", statusBarStyle: "default" }
  };
}

/**
 * viewport-fit=cover makes env(safe-area-inset-*) report the notch and the home bar, so the bottom
 * menu and the call controls stay clear of them when TeachFlow is opened from the home screen.
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#1d1b4b"
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [lang, jar, hdrs] = await Promise.all([getLang(), cookies(), headers()]);
  // The CSP (src/proxy.ts) only runs inline scripts that carry this request's nonce.
  const nonce = hdrs.get("x-nonce") ?? undefined;
  const raw = jar.get(THEME_COOKIE)?.value;
  const theme = isTheme(raw) ? raw : "light";
  return (
    <html lang={lang} className={`${nunito.variable}${theme === "dark" ? " dark" : ""}`} suppressHydrationWarning>
      <head>{theme === "system" && <script nonce={nonce} dangerouslySetInnerHTML={{ __html: SYSTEM_THEME_SCRIPT }} />}</head>
      <body><I18nProvider lang={lang}>{children}</I18nProvider><ErrorReporter /><ServiceWorker /></body>
    </html>
  );
}
