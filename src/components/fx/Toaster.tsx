"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { useT } from "@/lib/i18n/client";

export type ToastKind = "success" | "error" | "info";
type Item = { id: number; kind: ToastKind; text: string };

const EVENT = "tf:toast";

/** Shows a short animated notice in the corner. Works from any client component. */
export function toast(text: string, kind: ToastKind = "success") {
  if (typeof window === "undefined" || !text) return;
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { text, kind } }));
}

/** Fires a toast each time a server action returns a new `ok` message. */
export function useToastOnOk(state: { ok?: string }, translate = true) {
  const t = useT();
  const last = useRef<unknown>(null);
  useEffect(() => {
    if (state.ok && state.ok !== "sent" && last.current !== state) toast(translate ? t(state.ok) : state.ok, "success");
    last.current = state;
  }, [state, t, translate]);
}

const ICONS = { success: CheckCircle2, error: AlertTriangle, info: Info };
const TONES = {
  success: "text-[#1b8a5a] bg-[#e7f7ef] dark:bg-[#12352a] dark:text-[#5fd3a0]",
  error: "text-[#c03a3a] bg-[#fdecec] dark:bg-[#3d1c22] dark:text-[#ff8b8b]",
  info: "text-primary-2 bg-tint"
};

/** Stack of toasts (bottom right on desktop, above the bottom bar on phones). */
export function Toaster() {
  const t = useT();
  const [items, setItems] = useState<Item[]>([]);
  useEffect(() => {
    let n = 0;
    const on = (e: Event) => {
      const { text, kind } = (e as CustomEvent<{ text: string; kind: ToastKind }>).detail;
      const id = ++n;
      setItems(list => [...list.slice(-2), { id, text, kind }]);
      setTimeout(() => setItems(list => list.filter(x => x.id !== id)), 4200);
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);

  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-3 bottom-[calc(84px+env(safe-area-inset-bottom))] z-[90] flex flex-col items-center gap-2 md:inset-x-auto md:bottom-6 md:right-6 md:items-end">
      {items.map(item => {
        const Icon = ICONS[item.kind];
        return (
          <div key={item.id} role={item.kind === "error" ? "alert" : "status"}
            className="tf-toast pointer-events-auto relative flex w-full max-w-sm items-center gap-3 overflow-hidden rounded-card border border-line bg-panel py-3 pl-3 pr-2 text-[13px] font-semibold text-ink shadow-[0_12px_32px_-12px_rgba(0,0,0,.35)]">
            <span className={`tf-pop-in grid h-8 w-8 shrink-0 place-items-center rounded-full ${TONES[item.kind]}`}><Icon className="h-4 w-4" /></span>
            <p className="min-w-0 flex-1">{item.text}</p>
            <button type="button" aria-label={t("Închide")} onClick={() => setItems(list => list.filter(x => x.id !== item.id))}
              className="grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-full text-muted hover:bg-soft hover:text-ink"><X className="h-3.5 w-3.5" /></button>
            <span aria-hidden className="tf-toast-timer absolute inset-x-0 bottom-0 h-0.5 origin-left tf-grad" />
          </div>
        );
      })}
    </div>
  );
}
