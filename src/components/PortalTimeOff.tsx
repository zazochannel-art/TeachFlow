import { Palmtree } from "lucide-react";
import type { T } from "@/lib/i18n/core";
import type { TimeOff } from "@/lib/timeoff";
import { periodLabel } from "@/components/TimeOffPanel";

/** The teacher's coming days off in the student and parent portals (migration 0043). */
export function PortalTimeOff({ periods, teacherName, today, t }: {
  periods: Array<TimeOff & { teacher_id: string }>; teacherName?: (teacherId: string) => string | null; today: string; t: T;
}) {
  if (!periods.length) return null;
  return (
    <div className="mt-6 space-y-2">
      {periods.map(p => {
        const who = teacherName?.(p.teacher_id);
        const now = p.starts_on <= today;
        return (
          <div key={p.id} className="flex items-start gap-3 rounded-card border border-[#f5d9a8] bg-[#fff8ea] px-4 py-3 text-[12px] text-[#8a5a00] dark:border-[#5a4520] dark:bg-[#3a2e17] dark:text-[#f3d49a]">
            <Palmtree className="mt-0.5 h-4 w-4 shrink-0" />
            <p className="min-w-0">
              <b>{now ? t("Profesorul este în vacanță") : t("Profesorul nu predă")}{who ? ` (${who})` : ""}: {periodLabel(p, t.locale)}</b>
              {p.note ? ` · ${p.note}` : ""}
              <span className="block opacity-80">{t("Lecțiile din aceste zile sunt anulate sau mutate; orarul de mai jos este deja actualizat.")}</span>
            </p>
          </div>
        );
      })}
    </div>
  );
}
