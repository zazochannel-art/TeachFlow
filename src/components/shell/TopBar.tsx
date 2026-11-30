"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Bell, Calendar, ChevronLeft, ChevronRight, LogOut, Search, Video, X } from "lucide-react";
import { signOut } from "@/lib/actions/settings";
import { Avatar } from "@/components/ui";
import { addDays, formatDayHeading, isDateKey } from "@/lib/time";
import { useT } from "@/lib/i18n/client";
import { ThemeToggle } from "@/components/theme/ThemeToggle";

export interface CurrentLessonChip {
  title: string;
  time: string;
  running: boolean;
  href: string;
  external: boolean;
}

interface Props {
  todayKey: string;
  name: string;
  avatarUrl: string | null;
  current: CurrentLessonChip | null;
  unread: number;
  canSignOut?: boolean;
}

// Only the dashboard is tied to a single day; the calendar has its own week navigation,
// and on every other page a date picker would only be noise.

export function TopBar({ todayKey, name, avatarUrl, current, unread, canSignOut = false }: Props) {
  const pathname = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const t = useT();
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState("");

  const raw = params.get("date");
  const key = isDateKey(raw) ? raw : todayKey;
  const base = "/dashboard";
  const step = 1;
  const showDate = pathname === "/dashboard";
  const hrefFor = (k: string) => (k === todayKey ? base : `${base}?date=${k}`);
  const { weekday, rest } = formatDayHeading(key, t.locale);

  // The visible dot stays small (20 px); the link around it is a 36 px touch target.
  const roundBtn = "group -m-2 grid h-9 w-9 place-items-center";
  const dot = "grid h-5 w-5 place-items-center rounded-full bg-ink text-white transition-opacity group-hover:opacity-80";

  return (
    <header className={`mb-5 flex flex-wrap items-center gap-3 md:mb-7 md:gap-4 ${showDate ? "justify-between" : "justify-end"}`}>
      {showDate && <div className="flex items-center gap-2.5 sm:gap-3.5">
        <Link href={hrefFor(addDays(key, -step))} aria-label={t("Ziua anterioară")} className={roundBtn}><span className={dot}><ChevronLeft className="h-3.5 w-3.5" strokeWidth={2.6} /></span></Link>
        <h1 className="font-display text-[14px] uppercase tracking-tight text-ink sm:text-[17px]">
          <strong className="font-extrabold italic">{weekday}</strong>, <span className="font-semibold">{rest}</span>
        </h1>
        <Link href={hrefFor(addDays(key, step))} aria-label={t("Ziua următoare")} className={roundBtn}><span className={dot}><ChevronRight className="h-3.5 w-3.5" strokeWidth={2.6} /></span></Link>
        <Link href={`/calendar${key === todayKey ? "" : `?date=${key}`}`} aria-label={t("Calendar")}
          className="ml-1 grid h-8 w-8 place-items-center rounded-full border border-line text-ink transition-colors hover:bg-panel">
          <Calendar className="h-3.5 w-3.5" />
        </Link>
        {key !== todayKey && <Link href={base} className="text-[11px] font-bold text-primary">{t("Astăzi")}</Link>}
      </div>}

      <div className="flex h-[54px] w-full items-center overflow-hidden rounded-full border border-line bg-panel sm:w-auto">
        {current && (
          current.external
            ? <a href={current.href} target="_blank" rel="noreferrer" className="flex h-full min-w-0 items-center gap-4 rounded-full tf-grad px-4 sm:px-5" title={current.running ? t("Lecție în desfășurare") : t("Următoarea lecție la {time}", { time: current.time })}><Chip c={current} /></a>
            : <Link href={current.href} className="flex h-full min-w-0 items-center gap-4 rounded-full tf-grad px-4 sm:px-5"><Chip c={current} /></Link>
        )}
        <div className="ml-auto flex items-center gap-4 px-4 text-ink sm:gap-5 sm:px-5">
          {searching ? (
            <form className="flex items-center gap-2" onSubmit={e => { e.preventDefault(); router.push(`/students?q=${encodeURIComponent(query)}`); setSearching(false); }}>
              <Search className="h-4 w-4 text-muted" />
              <input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder={t("Caută elevi…")} aria-label={t("Caută elevi")}
                className="w-28 bg-transparent text-[12px] outline-none sm:w-40" />
              <button type="button" aria-label={t("Închide căutarea")} onClick={() => setSearching(false)}><X className="h-3.5 w-3.5 text-muted" /></button>
            </form>
          ) : (
            <button type="button" aria-label={t("Caută")} onClick={() => setSearching(true)} className="-m-2.5 grid h-9 w-9 cursor-pointer place-items-center hover:opacity-70"><Search className="h-4 w-4" strokeWidth={2.3} /></button>
          )}
          <div className="h-5 w-px bg-line" />
          <Link href="/dashboard#notificari" aria-label={t("Notificări")} className="relative -m-2.5 grid h-9 w-9 place-items-center hover:opacity-70">
            <Bell className="h-4 w-4" fill="currentColor" />
            {unread > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-primary ring-2 ring-panel" />}
          </Link>
          <ThemeToggle className="-mx-2" />
          <Link href="/settings" className="flex items-center gap-3 pl-1">
            <span className="hidden max-w-[120px] truncate text-[12px] font-extrabold sm:inline">{name}</span>
            <Avatar name={name} src={avatarUrl} size={32} />
          </Link>
          {canSignOut && (
            <form action={signOut} className="-ml-2 hidden sm:block">
              <button aria-label={t("Deconectare")} title={t("Deconectare")} className="grid h-8 w-8 cursor-pointer place-items-center rounded-full text-muted hover:bg-soft hover:text-ink"><LogOut className="h-4 w-4" /></button>
            </form>
          )}
        </div>
      </div>
    </header>
  );
}

function Chip({ c }: { c: CurrentLessonChip }) {
  const t = useT();
  return (
    <>
      <span className="flex flex-col leading-tight">
        <span className="max-w-[140px] truncate text-[12px] font-extrabold tracking-wide">{c.title}</span>
        <span className="text-[10px] text-white/75">{c.running ? t("în desfășurare") : t("la {time}", { time: c.time })}</span>
      </span>
      <span className="grid h-9 w-9 place-items-center rounded-full border border-white/40 bg-white/15">
        <span className="grid h-6 w-6 place-items-center rounded-full bg-white"><Video className="h-3.5 w-3.5 text-primary" fill="currentColor" /></span>
      </span>
    </>
  );
}
