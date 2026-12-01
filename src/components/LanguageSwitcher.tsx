"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Globe } from "lucide-react";
import { setLanguage } from "@/lib/actions/language";
import { LANGS, LANG_NAMES } from "@/lib/i18n/core";
import { useT } from "@/lib/i18n/client";

/** RO / RU / EN switch. `dark` for navy backgrounds. */
export function LanguageSwitcher({ dark = false }: { dark?: boolean }) {
  const t = useT();
  return (
    <form action={setLanguage} className={`inline-flex rounded-full p-0.5 ${dark ? "bg-white/10" : "bg-soft"}`} aria-label={t("Limba")}>
      {LANGS.map(lang => {
        const active = lang === t.lang;
        return (
          <button key={lang} name="lang" value={lang} aria-pressed={active}
            className={`cursor-pointer rounded-full px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wide ${
              active ? (dark ? "tf-solid-white" : "bg-white text-ink shadow-card") : dark ? "text-white/70 hover:text-white" : "text-muted hover:text-ink"
            }`}>
            {lang}
          </button>
        );
      })}
    </form>
  );
}

/** Globe button for the teacher top bar: shows the current language, opens a small menu. */
export function LanguageMenu() {
  const t = useT();
  const [open, setOpen] = useState(false);
  // The top bar clips its overflow, so the menu is placed with fixed coordinates under the button.
  const [pos, setPos] = useState({ top: 0, right: 0 });
  const box = useRef<HTMLDivElement>(null);
  const toggle = (e: React.MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setPos({ top: r.bottom + 8, right: Math.max(8, window.innerWidth - r.right) });
    setOpen(o => !o);
  };
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", close);
    const hide = () => setOpen(false);
    document.addEventListener("keydown", esc);
    window.addEventListener("resize", hide);
    window.addEventListener("scroll", hide, true);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", esc); window.removeEventListener("resize", hide); window.removeEventListener("scroll", hide, true); };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={toggle} aria-haspopup="menu" aria-expanded={open}
        aria-label={t("Limba interfeței")} title={t("Limba interfeței")}
        className="flex h-9 cursor-pointer items-center gap-1 rounded-full px-2 text-muted hover:bg-soft hover:text-ink">
        <Globe className="h-[17px] w-[17px]" />
        <span className="text-[11px] font-extrabold uppercase">{t.lang}</span>
      </button>
      {open && (
        <form action={setLanguage} role="menu" onSubmit={() => setOpen(false)} style={{ top: pos.top, right: pos.right }}
          className="tf-fade fixed z-[60] w-44 rounded-2xl border border-line bg-panel p-1.5 shadow-[0_20px_50px_-15px_rgba(0,0,0,.35)]">
          {LANGS.map(lang => (
            <button key={lang} name="lang" value={lang} role="menuitemradio" aria-checked={lang === t.lang}
              className={`flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2 text-left text-[13px] font-bold ${lang === t.lang ? "bg-tint text-primary-2" : "text-ink hover:bg-soft"}`}>
              <span>{LANG_NAMES[lang]}</span>
              {lang === t.lang ? <Check className="h-4 w-4" /> : <span className="text-[10px] uppercase text-muted">{lang}</span>}
            </button>
          ))}
        </form>
      )}
    </div>
  );
}

/** Three-way choice for Settings → Aspect, styled like the theme picker. Applies at once. */
export function LanguagePicker() {
  const t = useT();
  return (
    <form action={setLanguage} role="radiogroup" aria-label={t("Limba interfeței")} className="grid grid-cols-3 gap-2">
      {LANGS.map(lang => (
        <button key={lang} name="lang" value={lang} role="radio" aria-checked={lang === t.lang}
          className={`flex cursor-pointer flex-col items-center gap-1 rounded-xl border px-3 py-3 text-[12px] font-bold ${lang === t.lang ? "border-primary bg-tint text-primary-2" : "border-line text-muted hover:bg-soft hover:text-ink"}`}>
          <span className="text-[11px] font-extrabold uppercase">{lang}</span> {LANG_NAMES[lang]}
        </button>
      ))}
    </form>
  );
}
