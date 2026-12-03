"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Globe, CalendarPlus, ClipboardPlus, CornerDownLeft, GraduationCap, Moon, Palette, ListChecks, Search, UserPlus, Wallet, type LucideIcon } from "lucide-react";
import { navItems } from "@/components/shell/Sidebar";
import { useT } from "@/lib/i18n/client";
import { applyTheme } from "@/components/theme/ThemeToggle";
import { setLanguage } from "@/lib/actions/language";
import { LANGS, LANG_NAMES } from "@/lib/i18n/core";

export const PALETTE_EVENT = "tf:palette";
export const openPalette = () => window.dispatchEvent(new Event(PALETTE_EVENT));

type Entry = { id: string; group: string; label: string; hint?: string; icon: LucideIcon; run: () => void };
const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Ctrl+K / ⌘K: jump to any page, student or course, or start a common action. */
export function CommandPalette({ students, courses, hidden = [] }: { students: Array<{ id: string; name: string }>; courses: Array<{ id: string; title: string }>; hidden?: string[] }) {
  const t = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setQ(""); setSel(0); setOpen(o => !o); }
    };
    const ev = () => { setQ(""); setSel(0); setOpen(true); };
    window.addEventListener("keydown", key);
    window.addEventListener(PALETTE_EVENT, ev);
    return () => { window.removeEventListener("keydown", key); window.removeEventListener(PALETTE_EVENT, ev); };
  }, []);

  const entries = useMemo<Entry[]>(() => {
    const go = (href: string) => () => router.push(href);
    const actions: Entry[] = [
      { id: "a-student", group: t("Acțiuni"), label: t("Adaugă un elev"), icon: UserPlus, run: go("/students?new=1") },
      { id: "a-lesson", group: t("Acțiuni"), label: t("Lecție nouă"), icon: CalendarPlus, run: go("/calendar?new=1") },
      { id: "a-course", group: t("Acțiuni"), label: t("Curs nou"), icon: BookOpen, run: go("/courses/new") },
      { id: "a-homework", group: t("Acțiuni"), label: t("Temă nouă"), icon: ClipboardPlus, run: go("/homework?new=1") },
      { id: "a-pay", group: t("Acțiuni"), label: t("Înregistrează plată"), icon: Wallet, run: go("/payments?new=1") },
      ...(hidden.includes("/quizzes") ? [] : [{ id: "a-quiz", group: t("Acțiuni"), label: t("Test nou"), icon: ListChecks, run: go("/quizzes/new") }]),
      { id: "a-theme", group: t("Acțiuni"), label: t("Schimbă tema (luminos / întunecat)"), icon: Moon, run: () => applyTheme(document.documentElement.classList.contains("dark") ? "light" : "dark") },
      ...LANGS.filter(l => l !== t.lang).map(l => ({ id: `a-lang-${l}`, group: t("Acțiuni"), label: `${t("Schimbă limba")}: ${LANG_NAMES[l]}`, icon: Globe, run: () => { const f = new FormData(); f.set("lang", l); void setLanguage(f); } })),
      { id: "a-accent", group: t("Acțiuni"), label: t("Alege culoarea de accent"), icon: Palette, run: go("/settings#aspect") }
    ];
    const pages: Entry[] = navItems.filter(n => !hidden.includes(n.href)).map(n => ({ id: `p-${n.href}`, group: t("Pagini"), label: t(n.label), icon: n.icon, run: go(n.href) }));
    const people: Entry[] = students.map(s => ({ id: `s-${s.id}`, group: t("Elevi"), label: s.name, hint: t("Fișa elevului"), icon: GraduationCap, run: go(`/students?edit=${s.id}`) }));
    const crs: Entry[] = courses.map(c => ({ id: `c-${c.id}`, group: t("Cursuri"), label: c.title, icon: BookOpen, run: go(`/courses#${c.id}`) }));
    return [...actions, ...pages, ...people, ...crs];
  }, [t, router, students, courses, hidden]);

  const shown = useMemo(() => {
    const f = fold(q.trim());
    const hit = f ? entries.filter(e => fold(e.label).includes(f)) : entries.filter(e => e.group !== t("Elevi") && e.group !== t("Cursuri"));
    return hit.slice(0, 40);
  }, [q, entries, t]);

  useEffect(() => { list.current?.querySelector(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" }); }, [sel]);
  if (!open) return null;

  const run = (e?: Entry) => { if (!e) return; setOpen(false); e.run(); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") setOpen(false);
    else if (e.key === "ArrowDown") { e.preventDefault(); setSel(s => Math.min(s + 1, shown.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setSel(s => Math.max(s - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); run(shown[sel]); }
  };

  let lastGroup = "";
  return (
    <div className="tf-fade fixed inset-0 z-[70] flex items-start justify-center bg-black/40 px-3 pt-[12vh] backdrop-blur-[2px]" onClick={() => setOpen(false)}>
      <div role="dialog" aria-modal="true" aria-label={t("Căutare rapidă")} onClick={e => e.stopPropagation()} onKeyDown={onKey}
        className="tf-sheet w-full max-w-xl overflow-hidden rounded-card border border-line bg-panel shadow-[0_30px_80px_-20px_rgba(0,0,0,.5)]">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search className="h-4 w-4 shrink-0 text-primary" />
          <input ref={input} autoFocus value={q} onChange={e => { setQ(e.target.value); setSel(0); }} placeholder={t("Caută pagini, elevi, cursuri sau acțiuni…")}
            aria-label={t("Căutare rapidă")} className="h-14 min-w-0 flex-1 bg-transparent text-[14px] text-ink outline-none placeholder:text-muted" />
          <kbd className="hidden rounded-md border border-line px-1.5 py-0.5 text-[10px] font-bold text-muted sm:block">Esc</kbd>
        </div>
        <ul ref={list} role="listbox" className="tf-scroll max-h-[min(60vh,420px)] overflow-y-auto p-2">
          {shown.length === 0 && <li className="px-3 py-8 text-center text-[13px] text-muted">{t("Nimic găsit pentru „{q}”.", { q })}</li>}
          {shown.map((e, i) => {
            const head = e.group !== lastGroup ? (lastGroup = e.group) : null;
            return (
              <li key={e.id} role="presentation">
                {head && <p className="px-3 pb-1 pt-3 text-[10px] font-extrabold uppercase tracking-[.14em] text-muted">{head}</p>}
                <button type="button" role="option" aria-selected={i === sel} data-i={i} onMouseMove={() => setSel(i)} onClick={() => run(e)}
                  className={`flex w-full cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] font-semibold transition-colors ${i === sel ? "tf-grad" : "text-ink"}`}>
                  <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${i === sel ? "bg-white/20" : "bg-soft text-primary"}`}><e.icon className="h-4 w-4" /></span>
                  <span className="min-w-0 flex-1 truncate">{e.label}</span>
                  {e.hint && <span className={`hidden text-[11px] sm:inline ${i === sel ? "text-white/80" : "text-muted"}`}>{e.hint}</span>}
                  {i === sel && <CornerDownLeft className="h-3.5 w-3.5 shrink-0 opacity-80" />}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="flex items-center justify-between gap-3 border-t border-line px-4 py-2.5 text-[11px] text-muted">
          <span>{t("↑ ↓ pentru a alege, Enter pentru a deschide")}</span>
          <span className="hidden font-bold sm:inline">Ctrl K</span>
        </div>
      </div>
    </div>
  );
}
