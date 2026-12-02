"use client";

import { useSyncExternalStore } from "react";
import { Check } from "lucide-react";
import { CARD_STYLE_COOKIE, CARD_STYLES, DEFAULT_CARD_STYLE, cardStyleClass, isCardStyle, type CardStyle } from "@/lib/cardstyle";
import { useT } from "@/lib/i18n/client";
import { toast } from "@/components/fx/Toaster";

const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
function read(): CardStyle {
  const m = document.cookie.match(new RegExp(`(?:^|; )${CARD_STYLE_COOKIE}=([^;]+)`));
  return m && isCardStyle(m[1]) ? m[1] : DEFAULT_CARD_STYLE;
}

export function applyCardStyle(v: CardStyle) {
  document.cookie = `${CARD_STYLE_COOKIE}=${v}; path=/; max-age=31536000; samesite=lax`;
  const root = document.documentElement;
  CARD_STYLES.forEach(x => { const c = cardStyleClass(x); if (c) root.classList.remove(c); });
  const c = cardStyleClass(v);
  if (c) root.classList.add(c);
  listeners.forEach(fn => fn());
}

const LABEL: Record<CardStyle, string> = { glass: "Sticlă", tinted: "Colorate" };
const HINT: Record<CardStyle, string> = { glass: "Carduri transparente, cu fundal încețoșat", tinted: "Carduri pline, cu nuanță de accent" };

/** Card style choice; each swatch shows a small card in that style over the gradient. */
export function CardStylePicker() {
  const t = useT();
  const current = useSyncExternalStore(subscribe, read, () => DEFAULT_CARD_STYLE);
  return (
    <div role="radiogroup" aria-label={t("Stilul cardurilor")} className="grid grid-cols-2 gap-2">
      {CARD_STYLES.map(v => (
        <button key={v} type="button" role="radio" aria-checked={current === v}
          onClick={() => { applyCardStyle(v); toast(t("Stilul cardurilor a fost schimbat."), "info"); }}
          className={`group flex cursor-pointer flex-col gap-2 rounded-xl border p-2 text-left text-[11px] font-bold transition-colors ${current === v ? "border-primary bg-tint text-primary-2" : "border-line text-muted hover:bg-soft hover:text-ink"}`}>
          <span className={`tf-cardstyle-swatch tf-cardstyle-${v} relative grid h-16 w-full place-items-center overflow-hidden rounded-lg border border-line`}>
            <span className="tf-cardstyle-card grid h-9 w-3/5 place-items-center rounded-lg">
              {current === v && <span className="tf-pop-in grid h-6 w-6 place-items-center rounded-full tf-grad"><Check className="h-3.5 w-3.5" strokeWidth={3} /></span>}
            </span>
          </span>
          <span className="px-0.5">{t(LABEL[v])}<span className="block text-[10.5px] font-semibold text-muted">{t(HINT[v])}</span></span>
        </button>
      ))}
    </div>
  );
}
