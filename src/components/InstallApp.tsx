"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, MonitorSmartphone } from "lucide-react";
import { useT } from "@/lib/i18n/client";

/** Chrome / Edge / Android: the event that lets the page show the browser's own install dialog. */
interface InstallPromptEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }

type State = "loading" | "installed" | "ready" | "ios" | "manual";

/**
 * Puts the TeachFlow site on the home screen / desktop as an app (manifest.webmanifest + sw.js).
 * It is the same site, full screen and with its own icon; there is no separate app to download.
 */
export function InstallApp() {
  const t = useT();
  const [state, setState] = useState<State>("loading");
  const [prompt, setPrompt] = useState<InstallPromptEvent | null>(null);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    // The browser offers installing only once the service worker is registered.
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    const onPrompt = (e: Event) => { e.preventDefault(); setPrompt(e as InstallPromptEvent); setState("ready"); };
    const onInstalled = () => { setPrompt(null); setState("installed"); };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    const initial = setTimeout(() => setState(s => (s === "loading" ? (standalone ? "installed" : ios ? "ios" : "manual") : s)), 0);
    return () => {
      clearTimeout(initial);
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const install = async () => {
    if (!prompt) return;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    setPrompt(null);
    setState(outcome === "accepted" ? "installed" : "manual");
  };

  return (
    <div>
      <p className="text-[12px] text-muted">{t("TeachFlow este un site: îl poți pune pe ecranul telefonului sau al calculatorului și se deschide ca o aplicație, pe tot ecranul.")}</p>
      {state === "installed" && <p className="mt-3 flex items-center gap-2 text-[12px] font-semibold text-[#1b8a5a]"><CheckCircle2 className="h-4 w-4" /> {t("TeachFlow este deja pe acest dispozitiv.")}</p>}
      {state === "ready" && <button type="button" onClick={install} className="tf-btn mt-3 py-2"><MonitorSmartphone className="h-4 w-4" /> {t("Adaugă TeachFlow pe ecran")}</button>}
      {state === "ios" && <p className="mt-3 rounded-xl bg-soft p-3 text-[12px] text-ink">{t("Pe iPhone: deschide TeachFlow în Safari, apasă „Partajează”, apoi „Adaugă pe ecranul principal”.")}</p>}
      {state === "manual" && <p className="mt-3 rounded-xl bg-soft p-3 text-[12px] text-ink">{t("În Chrome sau Edge: deschide meniul browserului și alege „Instalează aplicația” sau „Adaugă pe ecranul principal”.")}</p>}
    </div>
  );
}
