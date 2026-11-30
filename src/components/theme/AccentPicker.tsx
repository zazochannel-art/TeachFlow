"use client";

import { useSyncExternalStore } from "react";
import { Check } from "lucide-react";
import { ACCENT_COOKIE, ACCENTS, isAccent, type Accent } from "@/lib/accent";
import { useT } from "@/lib/i18n/client";
import { toast } from "@/components/fx/Toaster";

const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
function read(): Accent {
  const m = document.cookie.match(new RegExp(`(?:^|; )${ACCENT_COOKIE}=([^;]+)`));
  return m && isAccent(m[1]) ? m[1] : "festival";
}

export function applyAccent(a: Accent) {
  document.cookie = `${ACCENT_COOKIE}=${a}; path=/; max-age=31536000; samesite=lax`;
  const root = document.documentElement;
  ACCENTS.forEach(x => root.classList.remove(`accent-${x}`));
  if (a !== "festival") root.classList.add(`accent-${a}`);
  listeners.forEach(fn => fn());
}

const SWATCH: Record<Accent, [string, string]> = { festival: ["#ff7b7d", "#c21cf0"], ocean: ["#22c3e6", "#3b5bfd"], lime: ["#84cc16", "#059669"] };
const LABEL: Record<Accent, string> = { festival: "Coral și magenta", ocean: "Albastru și turcoaz", lime: "Verde și lime" };

/** Three accent sets for buttons, menus and highlights. */
export function AccentPicker() {
  const t = useT();
  const current = useSyncExternalStore(subscribe, read, () => "festival" as Accent);
  return (
    <div role="radiogroup" aria-label={t("Culoarea de accent")} className="grid grid-cols-3 gap-2">
      {ACCENTS.map(a => (
        <button key={a} type="button" role="radio" aria-checked={current === a}
          onClick={() => { applyAccent(a); toast(t("Culoarea de accent a fost schimbată."), "info"); }}
          className={`group flex cursor-pointer flex-col items-center gap-2 rounded-xl border px-2 py-3 text-center text-[11px] font-bold transition-colors ${current === a ? "border-primary bg-tint text-primary-2" : "border-line text-muted hover:bg-soft hover:text-ink"}`}>
          <span className="relative grid h-9 w-9 place-items-center rounded-full shadow-sm transition-transform group-hover:scale-110" style={{ backgroundImage: `linear-gradient(135deg, ${SWATCH[a][0]}, ${SWATCH[a][1]})` }}>
            {current === a && <Check className="tf-pop-in h-4 w-4 text-white" strokeWidth={3} />}
          </span>
          {t(LABEL[a])}
        </button>
      ))}
    </div>
  );
}
