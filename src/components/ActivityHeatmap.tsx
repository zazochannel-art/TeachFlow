import { activityLevel, type ActivityDay } from "@/lib/data/activity";
import { formatDayHeading, formatShortDay } from "@/lib/time";
import type { T } from "@/lib/i18n/core";

const SHADES = ["bg-soft", "bg-primary/25", "bg-primary/45", "bg-primary/70", "tf-grad"];

/** GitHub-style grid of a student's activity (held lessons + homework handed in), one column per week. */
export function ActivityHeatmap({ grid, t }: { grid: ActivityDay[][]; t: T }) {
  const days = grid.flat().filter(d => !d.future);
  const active = days.filter(d => d.total > 0).length;
  // Month label above the first week that starts in a new month.
  const months = grid.map((w, i) => {
    const m = w[0].key.slice(0, 7);
    return i === 0 || m !== grid[i - 1][0].key.slice(0, 7)
      ? new Intl.DateTimeFormat(t.locale, { month: "short", timeZone: "UTC" }).format(new Date(`${w[0].key}T12:00:00Z`)).replace(".", "")
      : "";
  });
  const tip = (d: ActivityDay) => {
    const parts = [d.lessons ? t.n("{n} lecție|{n} lecții|{n} de lecții", d.lessons) : "", d.homework ? t.n("{n} temă predată|{n} teme predate|{n} de teme predate", d.homework) : ""].filter(Boolean);
    const h = formatDayHeading(d.key, t.locale);
    return `${h.weekday}, ${h.rest}: ${parts.length ? parts.join(", ") : t("fără activitate")}`;
  };

  return (
    <div className="mt-5">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[11px] font-extrabold uppercase tracking-wide text-muted">{t("Activitate")}</p>
        <p className="text-[11px] text-muted">{t("{n} zile active în ultimele {w} săptămâni", { n: active, w: grid.length })}</p>
      </div>
      <div className="tf-scroll overflow-x-auto pb-1">
        <div className="inline-grid grid-flow-col gap-[3px]" style={{ gridTemplateRows: "auto repeat(7, 12px)" }} role="img" aria-label={t("{n} zile active în ultimele {w} săptămâni", { n: active, w: grid.length })}>
          <span />
          {[0, 1, 2, 3, 4, 5, 6].map(i => (
            <span key={i} className="pr-1 text-[9px] font-bold leading-[12px] text-muted">{i % 2 === 0 ? formatShortDay(grid[0][i].key, t.locale).weekday.slice(0, 2) : ""}</span>
          ))}
          {grid.map((week, w) => [
            <span key={`m${w}`} className="h-3 w-3 overflow-visible whitespace-nowrap text-[9px] font-bold capitalize leading-3 text-muted">{months[w]}</span>,
            ...week.map((d, i) => (
              <span key={d.key} title={d.future ? undefined : tip(d)}
                className={`tf-pop-in block h-3 w-3 rounded-[3px] ${d.future ? "bg-transparent" : SHADES[activityLevel(d.total)]}`}
                style={{ animationDelay: `${(w * 7 + i) * 4}ms` }} />
            ))
          ])}
        </div>
      </div>
      <div className="mt-1.5 flex items-center justify-end gap-1 text-[9px] font-bold text-muted">
        {t("Mai puțin")}
        {SHADES.map(s => <span key={s} className={`h-2.5 w-2.5 rounded-[3px] ${s}`} />)}
        {t("Mai mult")}
      </div>
    </div>
  );
}
