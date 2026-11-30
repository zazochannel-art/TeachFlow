import { Moon, Sun, Sunrise } from "lucide-react";
import type { Workspace } from "@/lib/data/workspace";
import { addDays, dateKey, formatShortDay, startOfWeek } from "@/lib/time";
import type { T } from "@/lib/i18n/core";

/** Greeting for the time of day plus a small view of this week's lessons (held / planned). */
export function WeekPulse({ ws, now, t, greeting }: { ws: Workspace; now: Date; t: T; greeting: string }) {
  const tz = ws.timezone;
  const today = dateKey(now, tz);
  const monday = startOfWeek(today);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const week = ws.lessons.filter(l => l.status !== "cancelled" && days.includes(dateKey(new Date(l.starts_at), tz)));
  const held = week.filter(l => l.status === "completed").length;
  const total = week.length;
  const pct = total ? Math.round((held / total) * 100) : 0;
  const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(now));
  const Icon = h < 12 ? Sunrise : h < 18 ? Sun : Moon;
  const r = 20, c = 2 * Math.PI * r;

  return (
    <div className="tf-rise mb-5 flex flex-wrap items-center gap-x-6 gap-y-4">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span className="tf-grad grid h-11 w-11 shrink-0 place-items-center rounded-full shadow-lift"><Icon className="tf-sway h-5 w-5" /></span>
        <div className="min-w-0">
          <p className="font-display text-[17px] font-bold leading-tight text-ink sm:text-[20px]">{greeting}</p>
          <p className="text-[12px] text-muted">{total ? t("Săptămâna aceasta: {done} din {total} lecții ținute", { done: held, total }) : t("Nicio lecție planificată săptămâna aceasta")}</p>
        </div>
      </div>
      {total > 0 && (
        <div className="flex items-center gap-4">
          <div className="hidden items-end gap-1.5 sm:flex" aria-hidden>
            {days.map(d => {
              const n = week.filter(l => dateKey(new Date(l.starts_at), tz) === d);
              const done = n.filter(l => l.status === "completed").length;
              const { weekday } = formatShortDay(d, t.locale);
              return (
                <div key={d} className="flex flex-col items-center gap-1">
                  <span className={`block w-2.5 rounded-full ${n.length ? (done === n.length ? "tf-grad" : "bg-primary/30") : "bg-line"} ${d === today ? "ring-2 ring-primary/40 ring-offset-1 ring-offset-canvas" : ""}`} style={{ height: 8 + Math.min(n.length, 4) * 6 }} />
                  <span className={`text-[9px] font-bold uppercase ${d === today ? "text-primary" : "text-muted"}`}>{weekday.slice(0, 2)}</span>
                </div>
              );
            })}
          </div>
          <div className="relative h-12 w-12" role="img" aria-label={t("{n}% din lecțiile săptămânii", { n: pct })}>
            <svg viewBox="0 0 48 48" className="h-12 w-12 -rotate-90">
              <circle cx="24" cy="24" r={r} fill="none" strokeWidth="5" className="stroke-line" />
              <circle cx="24" cy="24" r={r} fill="none" strokeWidth="5" strokeLinecap="round" stroke="url(#tfwp)" strokeDasharray={c}
                className="tf-ring" style={{ ["--ring-to" as string]: `${c * (1 - pct / 100)}`, strokeDashoffset: c * (1 - pct / 100) }} />
              <defs><linearGradient id="tfwp" x1="0" y1="0" x2="48" y2="48"><stop style={{ stopColor: "var(--color-coral)" }} /><stop offset="1" style={{ stopColor: "var(--color-magenta)" }} /></linearGradient></defs>
            </svg>
            <span className="absolute inset-0 grid place-items-center text-[11px] font-extrabold text-ink">{pct}%</span>
          </div>
        </div>
      )}
    </div>
  );
}
