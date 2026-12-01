"use client";

import { useSyncExternalStore } from "react";
import { Check } from "lucide-react";
import { DEFAULT_PAGE_BG, PAGE_BG_COOKIE, PAGE_BGS, isPageBg, pageBgClass, type PageBg } from "@/lib/backdrop";
import { useT } from "@/lib/i18n/client";
import { toast } from "@/components/fx/Toaster";

const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
function read(): PageBg {
  const m = document.cookie.match(new RegExp(`(?:^|; )${PAGE_BG_COOKIE}=([^;]+)`));
  return m && isPageBg(m[1]) ? m[1] : DEFAULT_PAGE_BG;
}

export function applyPageBg(v: PageBg) {
  document.cookie = `${PAGE_BG_COOKIE}=${v}; path=/; max-age=31536000; samesite=lax`;
  const root = document.documentElement;
  PAGE_BGS.forEach(x => { const c = pageBgClass(x); if (c) root.classList.remove(c); });
  const c = pageBgClass(v);
  if (c) root.classList.add(c);
  listeners.forEach(fn => fn());
}

const LABEL: Record<PageBg, string> = { gradient: "Gradient", aurora: "Aurora", dots: "Puncte", grid: "Caiet", sunset: "Apus", plain: "Simplu" };

/** Page background choice; each swatch is painted with the same CSS class as the real page. */
export function BackgroundPicker() {
  const t = useT();
  const current = useSyncExternalStore(subscribe, read, () => DEFAULT_PAGE_BG);
  return (
    <div role="radiogroup" aria-label={t("Fundalul paginilor")} className="grid grid-cols-3 gap-2">
      {PAGE_BGS.map(v => (
        <button key={v} type="button" role="radio" aria-checked={current === v}
          onClick={() => { applyPageBg(v); toast(t("Fundalul a fost schimbat."), "info"); }}
          className={`group flex cursor-pointer flex-col items-center gap-2 rounded-xl border p-2 text-center text-[11px] font-bold transition-colors ${current === v ? "border-primary bg-tint text-primary-2" : "border-line text-muted hover:bg-soft hover:text-ink"}`}>
          <span className={`tf-bg-swatch ${pageBgClass(v)} relative grid h-12 w-full place-items-center overflow-hidden rounded-lg border border-line`}>
            {current === v && <span className="tf-pop-in grid h-6 w-6 place-items-center rounded-full tf-grad"><Check className="h-3.5 w-3.5" strokeWidth={3} /></span>}
          </span>
          {t(LABEL[v])}
        </button>
      ))}
    </div>
  );
}
