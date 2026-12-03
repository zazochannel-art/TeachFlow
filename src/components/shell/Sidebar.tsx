"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { useT } from "@/lib/i18n/client";
import { Logo } from "@/components/Logo";
import {
  BookOpen, CalendarDays, ClipboardList, Globe, LayoutGrid, Library, ListChecks,
  CreditCard, Menu, MessageCircle, Rocket, PanelLeftClose, PanelLeftOpen, Settings, X, ShieldCheck, Users, Video, Wallet
} from "lucide-react";

export const navItems = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutGrid },
  { label: "Elevi", href: "/students", icon: Users },
  { label: "Cursuri", href: "/courses", icon: BookOpen },
  { label: "Calendar", href: "/calendar", icon: CalendarDays },
  { label: "Lecții online", href: "/classroom", icon: Video },
  { label: "Teme", href: "/homework", icon: ClipboardList },
  { label: "Teste", href: "/quizzes", icon: ListChecks },
  { label: "Bibliotecă", href: "/library", icon: Library },
  { label: "Mesaje", href: "/messages", icon: MessageCircle },
  { label: "Finanțe", href: "/payments", icon: Wallet },
  { label: "Pagina mea", href: "/public-page", icon: Globe },
  { label: "Abonament", href: "/billing", icon: CreditCard },
  { label: "Setări", href: "/settings", icon: Settings }
] as const;

/** Desktop menu groups (by href); anything not listed falls into the last group. */
const GROUPS: Array<{ title: string; hrefs: string[] }> = [
  { title: "Predare", hrefs: ["/dashboard", "/students", "/courses", "/calendar", "/classroom", "/homework", "/quizzes", "/library"] },
  { title: "Comunicare", hrefs: ["/messages", "/payments", "/public-page"] },
  { title: "Cont", hrefs: ["/billing", "/settings", "/admin"] }
];

export const NAV_COOKIE = "tf-nav";

/**
 * Desktop menu (white in light mode, black in dark mode): wide by default (icon + label on one row, grouped), or collapsed to icons.
 * The choice is kept in the tf-nav cookie so the server renders the right width (no jump).
 */
export function Sidebar({ badges = {}, admin = false, collapsed: initial = false, upgrade = false, hidden = [] }: { badges?: Record<string, number>; admin?: boolean; collapsed?: boolean; upgrade?: boolean; /** hrefs hidden in "Funcții active" */ hidden?: string[] }) {
  const pathname = usePathname();
  const t = useT();
  const [collapsed, setCollapsed] = useState(initial);
  const items = (admin ? [...navItems, { label: "Admin", href: "/admin", icon: ShieldCheck } as const] : [...navItems]).filter(i => !hidden.includes(i.href));
  const isActive = (href: string) => pathname === href || pathname.startsWith(href + "/");
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `${NAV_COOKIE}=${next ? "mini" : "wide"}; path=/; max-age=31536000; samesite=lax`;
  };
  const groups = GROUPS.map(g => ({ title: g.title, items: items.filter(i => g.hrefs.includes(i.href)) })).filter(g => g.items.length);

  return (
    <>
      {/* Desktop / tablet menu */}
      <aside data-shell className={`sticky top-0 hidden h-dvh shrink-0 flex-col overflow-y-auto [scrollbar-width:none] border-r border-line bg-rail py-6 text-rail-ink transition-[width] duration-200 md:flex ${collapsed ? "w-[84px] px-3" : "w-[244px] px-4"}`}>
        <div className={`mb-7 flex items-center ${collapsed ? "flex-col gap-3" : "justify-between gap-2 pl-1"}`}>
          <Link href="/dashboard" aria-label="TeachFlow" className="flex min-w-0 items-center gap-2.5">
            {collapsed ? <Logo variant="cap" height={30} priority /> : <Logo variant="wordmark" height={40} priority />}
          </Link>
          <button type="button" onClick={toggle} aria-label={collapsed ? t("Extinde meniul") : t("Restrânge meniul")} title={collapsed ? t("Extinde meniul") : t("Restrânge meniul")}
            className="grid h-8 w-8 shrink-0 cursor-pointer place-items-center rounded-full text-rail-ink/55 ring-1 ring-line hover:bg-rail-ink/5 hover:text-rail-ink">
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
        </div>
        <nav className="flex flex-1 flex-col gap-5">
          {groups.map(g => (
            <div key={g.title} className="flex flex-col gap-1">
              {collapsed
                ? <span aria-hidden className="mx-auto mb-1 h-px w-6 bg-line" />
                : <p className="tf-fade mb-1 px-3 text-[10px] font-extrabold uppercase tracking-[.14em] text-rail-ink/40">{t(g.title)}</p>}
              {g.items.map(({ label, href, icon: Icon }) => {
                const active = isActive(href);
                return (
                  <Link
                    key={href}
                    href={href}
                    aria-current={active ? "page" : undefined}
                    title={collapsed ? t(label) : undefined}
                    className={`group relative flex items-center rounded-full transition-[background-color,color,transform] duration-200 active:scale-[.97] ${collapsed ? "h-11 justify-center" : "h-10 gap-3 px-3"} ${
                      active ? "tf-grad shadow-lift" : "text-rail-ink/70 hover:bg-rail-ink/5 hover:text-rail-ink"
                    }`}
                  >
                    <span className="relative">
                      <Icon className="h-[18px] w-[18px] transition-transform duration-200 group-hover:scale-110" strokeWidth={2.1} />
                      {collapsed && badges[href] > 0 && <span className="absolute -right-2.5 -top-2 grid h-4 min-w-4 place-items-center tf-grad rounded-full px-1 text-[9px] font-extrabold ring-2 ring-rail">{badges[href]}</span>}
                    </span>
                    {!collapsed && <span className="tf-fade min-w-0 flex-1 truncate text-[12px] font-extrabold uppercase tracking-wide">{t(label)}</span>}
                    {!collapsed && badges[href] > 0 && <span className={`grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-[10px] font-extrabold ${active ? "tf-solid-white" : "tf-grad"}`}>{badges[href]}</span>}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
        {upgrade && !isActive("/billing") && (
          collapsed
            ? <Link href="/billing" title={t("Mărește planul")} aria-label={t("Mărește planul")} className="mx-auto mt-5 grid h-11 w-11 place-items-center rounded-full tf-grad shadow-lift"><Rocket className="h-[18px] w-[18px]" /></Link>
            : (
              <Link href="/billing" className="tf-fade mt-5 block rounded-2xl bg-rail-ink/5 p-3.5 ring-1 ring-line transition-colors hover:bg-rail-ink/10">
                <span className="flex items-center gap-2 text-[12px] font-extrabold"><Rocket className="h-4 w-4 text-primary" />{t("Planul Free")}</span>
                <span className="mt-1 block text-[11px] leading-snug text-rail-ink/60">{t("Mai mulți elevi activi în fiecare lună.")}</span>
                <span className="mt-2 inline-flex rounded-full tf-grad px-3 py-1 text-[11px] font-extrabold">{t("Mărește planul")}</span>
              </Link>
            )
        )}
      </aside>

      {/* Mobile bottom bar: the four most used pages + "Mai mult" for the rest (no sideways scrolling). */}
      <MobileNav items={items} badges={badges} isActive={isActive} upgrade={upgrade} />
    </>
  );
}

type NavItem = { label: string; href: string; icon: typeof LayoutGrid };
const MOBILE_PRIMARY = ["/dashboard", "/calendar", "/students", "/messages"];

function MobileNav({ items, badges, isActive, upgrade }: { items: readonly NavItem[]; badges: Record<string, number>; isActive: (href: string) => boolean; upgrade: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);

  const primary = MOBILE_PRIMARY.map(h => items.find(i => i.href === h)).filter(Boolean) as NavItem[];
  const rest = items.filter(i => !MOBILE_PRIMARY.includes(i.href));
  const restActive = rest.some(i => isActive(i.href));
  const restBadge = rest.some(i => badges[i.href] > 0);

  const tab = (active: boolean) => `flex flex-1 transition-[background-color,color,transform] duration-200 active:scale-95 flex-col items-center gap-1 rounded-2xl px-1 py-2 ${active ? "tf-grad" : "text-rail-ink/65"}`;

  return (
    <>
      {open && (
        <div className="tf-fade fixed inset-0 z-40 bg-black/50 md:hidden" onClick={() => setOpen(false)}>
          <div className="tf-sheet absolute inset-x-3 bottom-[calc(76px+env(safe-area-inset-bottom))] rounded-card bg-panel p-3 shadow-2xl ring-1 ring-line" onClick={e => e.stopPropagation()}>
            <div className="tf-stagger grid grid-cols-3 gap-2">
              {rest.map(({ label, href, icon: Icon }) => {
                const active = isActive(href);
                return (
                  <Link key={href} href={href} aria-current={active ? "page" : undefined} onClick={() => setOpen(false)}
                    className={`relative flex flex-col items-center gap-1.5 rounded-2xl px-2 py-3.5 text-center ${active ? "tf-grad" : "bg-soft text-ink"}`}>
                    <Icon className="h-5 w-5" />
                    <span className="text-[11px] font-bold leading-tight">{t(label)}</span>
                    {badges[href] > 0 && <span className="absolute right-2 top-2 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[9px] font-extrabold text-white ring-2 ring-panel">{badges[href]}</span>}
                  </Link>
                );
              })}
            </div>
            {upgrade && (
              <Link href="/billing" onClick={() => setOpen(false)} className="mt-2 flex items-center justify-center gap-2 rounded-2xl tf-grad px-3 py-3 text-[12px] font-extrabold">
                <Rocket className="h-4 w-4" />{t("Mărește planul")}
              </Link>
            )}
          </div>
        </div>
      )}
      <nav data-shell className="fixed inset-x-0 bottom-0 z-50 flex gap-1 border-t border-line bg-rail text-rail-ink pl-[max(env(safe-area-inset-left),8px)] pr-[max(env(safe-area-inset-right),8px)] pb-[max(env(safe-area-inset-bottom),6px)] pt-1.5 text-white md:hidden">
        {primary.map(({ label, href, icon: Icon }) => {
          const active = isActive(href) && !open;
          return (
            <Link key={href} href={href} aria-current={isActive(href) ? "page" : undefined} className={tab(active)}>
              <span className="relative">
                <Icon className="h-5 w-5" />
                {badges[href] > 0 && <span className="absolute -right-2 -top-1.5 h-2.5 w-2.5 rounded-full bg-coral ring-2 ring-rail" />}
              </span>
              <span className="whitespace-nowrap text-[10px] font-semibold">{t(label)}</span>
            </Link>
          );
        })}
        <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className={`${tab(open || restActive)} cursor-pointer`}>
          <span className="relative">
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            {restBadge && !open && <span className="absolute -right-2 -top-1.5 h-2.5 w-2.5 rounded-full bg-coral ring-2 ring-rail" />}
          </span>
          <span className="whitespace-nowrap text-[10px] font-semibold">{t("Mai mult")}</span>
        </button>
      </nav>
    </>
  );
}
