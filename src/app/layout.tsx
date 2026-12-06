import type { Metadata, Viewport } from "next";
import { Manrope, Unbounded } from "next/font/google";
import { I18nProvider } from "@/lib/i18n/client";
import { getLang, getT } from "@/lib/i18n/server";
import { DICTS } from "@/lib/i18n/dicts";
import { cookies, headers } from "next/headers";
import { SYSTEM_THEME_SCRIPT, THEME_COOKIE, isTheme } from "@/lib/theme";
import { ACCENT_COOKIE, isAccent } from "@/lib/accent";
import { DEFAULT_PAGE_BG, PAGE_BG_COOKIE, isPageBg, pageBgClass } from "@/lib/backdrop";
import { CARD_STYLE_COOKIE, DEFAULT_CARD_STYLE, cardStyleClass, isCardStyle } from "@/lib/cardstyle";
import { Toaster } from "@/components/fx/Toaster";
import { ErrorReporter } from "@/components/ErrorReporter";
import { ServiceWorker } from "@/components/ServiceWorker";
import { NoZoom } from "@/components/NoZoom";
import "./globals.css";

const body = Manrope({ subsets: ["latin", "latin-ext", "cyrillic", "cyrillic-ext"], variable: "--font-body", display: "swap" });
// Wide display face for the big uppercase headings.
const head = Unbounded({ subsets: ["latin", "latin-ext", "cyrillic", "cyrillic-ext"], weight: ["600", "700", "800"], variable: "--font-head", display: "swap" });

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
 * The page always fits the phone's width and cannot be zoomed (maximumScale 1 also stops iPhone
 * zooming in when a field gets focus); NoZoom handles iPhone Safari, which ignores userScalable.
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  minimumScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#0a0a0a"
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [lang, jar, hdrs] = await Promise.all([getLang(), cookies(), headers()]);
  // The CSP (src/proxy.ts) only runs inline scripts that carry this request's nonce.
  const nonce = hdrs.get("x-nonce") ?? undefined;
  const raw = jar.get(THEME_COOKIE)?.value;
  const theme = isTheme(raw) ? raw : "light";
  const rawAccent = jar.get(ACCENT_COOKIE)?.value;
  const accent = isAccent(rawAccent) && rawAccent !== "festival" ? ` accent-${rawAccent}` : "";
  const rawBg = jar.get(PAGE_BG_COOKIE)?.value;
  const pageBg = pageBgClass(isPageBg(rawBg) ? rawBg : DEFAULT_PAGE_BG);
  const rawCards = jar.get(CARD_STYLE_COOKIE)?.value;
  const cards = cardStyleClass(isCardStyle(rawCards) ? rawCards : DEFAULT_CARD_STYLE);
  return (
    <html lang={lang} className={`${body.variable} ${head.variable}${theme === "dark" ? " dark" : ""}${accent}${pageBg ? ` ${pageBg}` : ""}${cards ? ` ${cards}` : ""}`} suppressHydrationWarning>
      <head>{theme === "system" && <script nonce={nonce} dangerouslySetInnerHTML={{ __html: SYSTEM_THEME_SCRIPT }} />}</head>
      <body><I18nProvider lang={lang} dict={DICTS[lang]}>{children}<Toaster /></I18nProvider><ErrorReporter /><ServiceWorker /><NoZoom /></body>
    </html>
  );
}
