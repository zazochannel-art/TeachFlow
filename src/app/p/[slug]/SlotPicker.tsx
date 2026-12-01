"use client";

import { useState, useSyncExternalStore } from "react";
import { CalendarClock } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { formatShortDay, formatTime } from "@/lib/time";
import type { SlotDay } from "@/lib/booking";

const noop = () => () => {};

/** Free times of the teacher (migration 0027): pick a day, then a time. The choice goes in `start`. */
export function SlotPicker({ days, timezone, minutes, value, onChange }: { days: SlotDay[]; timezone: string; minutes: number; value: string | null; onChange: (v: string | null) => void }) {
  const t = useT();
  const [day, setDay] = useState(() => days.find(d => value && d.starts.includes(value))?.day ?? days[0]?.day);
  const current = days.find(d => d.day === day) ?? days[0];
  // The visitor's own zone, read after hydration (the server does not know it).
  const localTz = useSyncExternalStore(noop, () => Intl.DateTimeFormat().resolvedOptions().timeZone, () => timezone);

  return (
    <fieldset className="min-w-0 rounded-2xl border border-line p-3" data-testid="slot-picker">
      <legend className="flex items-center gap-1.5 px-1 text-[12px] font-extrabold"><CalendarClock className="h-3.5 w-3.5 text-primary" />{t("Alege ora primei lecții")}</legend>
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-2" role="tablist" aria-label={t("Ziua")}>
        {days.map(d => {
          const f = formatShortDay(d.day, t.locale);
          const on = d.day === current?.day;
          return (
            <button key={d.day} type="button" role="tab" aria-selected={on} onClick={() => setDay(d.day)}
              className={`flex min-w-[52px] shrink-0 cursor-pointer flex-col items-center rounded-xl px-2 py-1.5 text-[11px] font-bold transition ${on ? "bg-primary text-white" : "bg-soft text-muted hover:text-ink"}`}>
              <span>{f.weekday}</span><span className="text-[15px] leading-tight">{f.day}</span>
            </button>
          );
        })}
      </div>
      {current && (
        <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 lg:grid-cols-3" role="radiogroup" aria-label={t("Ora")}>
          {current.starts.map(s => {
            const on = value === s;
            return (
              <button key={s} type="button" role="radio" aria-checked={on} onClick={() => onChange(on ? null : s)}
                className={`cursor-pointer rounded-xl border px-2 py-2 text-[13px] font-bold transition ${on ? "border-primary bg-tint text-primary-2" : "border-line hover:border-primary"}`}>
                {formatTime(s, timezone, t.locale)}
              </button>
            );
          })}
        </div>
      )}
      <p className="mt-2 text-[10px] text-muted">
        {t("Lecția durează {n} min. Orele sunt după fusul orar {tz}.", { n: minutes, tz: timezone })}
        {localTz && localTz !== timezone ? ` ${t("Tu ești în {tz}.", { tz: localTz })}` : ""}
      </p>
    </fieldset>
  );
}
