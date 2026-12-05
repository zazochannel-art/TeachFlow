import { CalendarCheck } from "lucide-react";
import { Card } from "@/components/ui";
import type { Workspace } from "@/lib/data/workspace";
import type { T } from "@/lib/i18n/core";
import { addDays, dateKey, startOfWeek } from "@/lib/time";
import { buildWeekSummary, summaryIsEmpty, summaryLines, summaryWeek } from "@/lib/timeoff";

/**
 * The Sunday summary in the app (migration 0043): on the dashboard from Sunday 18:00 until the end
 * of Monday, for teachers who turned it on in Settings. The push carries the same lines.
 */
export function WeekSummaryCard({ ws, now, t }: { ws: Workspace; now: Date; t: T }) {
  if (ws.mode === "live" && !ws.teacherProfile?.weekly_summary) return null;
  const today = dateKey(now, ws.timezone);
  const monday = new Date(`${today}T12:00:00Z`).getUTCDay() === 1;
  const week = summaryWeek(now, ws.timezone) ?? (monday ? startOfWeek(addDays(today, -1)) : null);
  if (!week) return null;
  const s = buildWeekSummary({
    lessons: ws.lessons,
    homework: ws.homework,
    payments: ws.payments.map(p => ({ ...p, amount: Number(p.amount) }))
  }, week, now, ws.timezone);
  if (summaryIsEmpty(s)) return null;
  return (
    <Card className="tf-rise mb-6 p-5">
      <div id="saptamana" className="mb-3 flex scroll-mt-6 items-center gap-2.5">
        <span className="grid h-9 w-9 place-items-center rounded-full bg-tint text-primary-2"><CalendarCheck className="h-[18px] w-[18px]" /></span>
        <h2 className="font-display text-[13px] font-bold uppercase tracking-wide text-ink">{t("Rezumatul săptămânii")}</h2>
      </div>
      <ul className="space-y-1.5 text-[13px] text-ink">
        {summaryLines(s, t).map(line => <li key={line} className="flex gap-2"><span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />{line}</li>)}
      </ul>
    </Card>
  );
}
