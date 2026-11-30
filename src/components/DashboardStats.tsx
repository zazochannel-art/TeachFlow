import Link from "next/link";
import { Clock, TrendingDown, TrendingUp, Users, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { CountUp } from "@/components/fx/CountUp";
import { change, monthStats } from "@/lib/data/month-stats";
import type { Workspace } from "@/lib/data/workspace";
import type { T } from "@/lib/i18n/core";

/** This month at a glance: money received, hours taught, active students. Numbers count up on load. */
export function DashboardStats({ ws, now, t }: { ws: Workspace; now: Date; t: T }) {
  const s = monthStats(ws, now, ws.timezone, ws.teacherProfile?.currency ?? "MDL");
  if (!ws.students.length && !ws.payments.length && !s.hours) return null;
  const items: Array<{ icon: LucideIcon; label: string; href: string; value: React.ReactNode; delta: number | null; note?: string }> = [
    { icon: Wallet, label: t("Încasat luna aceasta"), href: "/payments", value: <CountUp value={s.revenue} format={{ kind: "money", currency: s.currency }} locale={t.locale} />, delta: change(s.revenue, s.revenuePrev) },
    { icon: Clock, label: t("Ore predate luna aceasta"), href: "/calendar", value: <><CountUp value={s.hours} format={{ kind: "hours" }} locale={t.locale} /> <span className="text-[13px] font-bold text-muted">{t("ore")}</span></>, delta: change(s.hours, s.hoursPrev) },
    { icon: Users, label: t("Elevi activi"), href: "/students", value: <CountUp value={s.activeStudents} locale={t.locale} />, delta: null, note: s.newStudents ? t("+{n} noi luna aceasta", { n: s.newStudents }) : undefined }
  ];
  return (
    <div className="tf-stagger mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
      {items.map((it, i) => (
        <Link key={it.label} href={it.href} className={`tf-lift min-w-0 rounded-card border border-line/70 bg-white p-4 ${i === 0 ? "col-span-2 sm:col-span-1" : ""}`}>
          <span className="flex items-center gap-2">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-tint text-primary-2"><it.icon className="h-4 w-4" /></span>
            <span className="min-w-0 text-[11px] leading-tight text-muted">{it.label}</span>
          </span>
          <span className="mt-2.5 block whitespace-nowrap font-display text-[22px] font-bold leading-tight text-ink">{it.value}</span>
          {it.delta != null ? (
            <span className={`mt-1 flex items-center gap-1 text-[10px] font-extrabold ${it.delta >= 0 ? "text-[#16a37b]" : "text-[#c03a3a]"}`}>
              {it.delta >= 0 ? <TrendingUp className="h-3 w-3 shrink-0" /> : <TrendingDown className="h-3 w-3 shrink-0" />}
              {t("{n}% față de luna trecută", { n: `${it.delta > 0 ? "+" : ""}${it.delta}` })}
            </span>
          ) : it.note ? <span className="mt-1 block text-[10px] font-bold text-primary">{it.note}</span> : null}
        </Link>
      ))}
    </div>
  );
}
