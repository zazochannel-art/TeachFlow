import Link from "next/link";
import { Check, ChevronLeft, ChevronRight, Palmtree, Plus, Video } from "lucide-react";
import { DemoNotice, PageHeader, Panel, Pill } from "@/components/ui";
import { TeacherRequests } from "@/components/LessonRequests";
import { loadLessonRequests } from "@/lib/data/requests";
import { ConfirmSubmit, SubmitButton } from "@/components/forms";
import { LessonForm } from "@/components/LessonForm";
import { loadAttendance, loadLesson, loadLessonsBetween, loadWorkspace } from "@/lib/data/workspace";
import { CloseLessonForm } from "@/components/CloseLessonForm";
import { currentLesson, lessonsBetween, toSlot } from "@/lib/data/derive";
import { deleteLesson, setLessonStatus } from "@/lib/actions/lessons";
import { getT } from "@/lib/i18n/server";
import { safeNext } from "@/lib/auth-errors";
import { addDays, dateKey, dayRange, formatDayHeading, formatShortDay, formatTime, isDateKey, minutesInTz, startOfWeek } from "@/lib/time";
import { WeekGrid, type WeekDay } from "@/components/WeekGrid";
import { colorVar } from "@/lib/colors";
import { TimeOffPanel, periodLabel } from "@/components/TimeOffPanel";
import { loadTimeOff } from "@/lib/data/timeoff";
import { periodsBetween } from "@/lib/timeoff";

const statusLabel = { scheduled: "Programată", completed: "Finalizată", cancelled: "Anulată", no_show: "Absent" } as const;
const statusTone = { scheduled: "blue", completed: "green", cancelled: "gray", no_show: "red" } as const;

type Params = { date?: string; new?: string; lesson?: string; course?: string; back?: string; time?: string; close?: string; off?: string };

export default async function CalendarPage({ searchParams }: { searchParams: Promise<Params> }) {
  const [ws, t] = await Promise.all([loadWorkspace(), getT()]);
  const sp = await searchParams;
  const now = new Date();
  const today = dateKey(now, ws.timezone);
  const selected = (sp.lesson ? await loadLesson(ws, sp.lesson) : null) ?? undefined;
  // A lesson that has started (or was closed already) gets the closing form: attendance, notes, homework.
  const closing = selected && (sp.close === "1" || selected.status === "completed" || selected.status === "no_show"
    || (selected.status === "scheduled" && new Date(selected.starts_at) <= now));
  const [attendance, requests, timeOff] = await Promise.all([closing && selected ? loadAttendance(ws, [selected.id]) : [], loadLessonRequests(ws), loadTimeOff(ws)]);
  const key = isDateKey(sp.date) ? sp.date : selected ? dateKey(new Date(selected.starts_at), ws.timezone) : today;
  const monday = startOfWeek(key);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const cur = currentLesson(ws, now);
  // A week long ago or far ahead is outside the lessons every page loads: read that week.
  const weekLessons = await loadLessonsBetween(ws, dayRange(days[0], ws.timezone).start.toISOString(), dayRange(days[6], ws.timezone).end.toISOString());
  const weekWs = { ...ws, lessons: weekLessons };
  const live = ws.mode === "live";
  const back = safeNext(sp.back, "") || undefined;
  const self = `/calendar${key === today ? "" : `?date=${key}`}`;
  const weekOff = periodsBetween(timeOff, days[0], days[6]);
  const week: WeekDay[] = days.map(day => {
    const { start, end } = dayRange(day, ws.timezone);
    const { weekday, day: num } = formatShortDay(day, t.locale);
    const off = weekOff.find(p => day >= p.starts_on && day <= p.ends_on);
    return {
      key: day, weekday, num, isToday: day === today, off: off ? off.note ?? "" : null,
      slots: lessonsBetween(weekWs, start, end).map(l => ({
        ...toSlot(ws, l, now, cur?.id ?? null, t),
        startMin: minutesInTz(l.starts_at, ws.timezone),
        endMin: dateKey(new Date(l.ends_at), ws.timezone) === day ? Math.max(minutesInTz(l.ends_at, ws.timezone), minutesInTz(l.starts_at, ws.timezone) + 15) : 24 * 60
      }))
    };
  });
  const nowMin = days.includes(today) ? minutesInTz(now.toISOString(), ws.timezone) : null;
  const weekLabel = `${formatDayHeading(monday, t.locale).rest.replace(/ \d{4}$/, "")} – ${formatDayHeading(addDays(monday, 6), t.locale).rest}`;

  return (
    <div>
      <PageHeader title={t("Calendar")} subtitle={weekLabel}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/calendar?date=${addDays(monday, -7)}`} aria-label={t("Săptămâna anterioară")} className="tf-btn-ghost px-3"><ChevronLeft className="h-4 w-4" /></Link>
            <Link href="/calendar" className="tf-btn-ghost">{t("Astăzi")}</Link>
            <Link href={`/calendar?date=${addDays(monday, 7)}`} aria-label={t("Săptămâna următoare")} className="tf-btn-ghost px-3"><ChevronRight className="h-4 w-4" /></Link>
            <Link href={`/calendar?off=1${key === today ? "" : `&date=${key}`}`} className="tf-btn-ghost"><Palmtree className="h-4 w-4" /> {t("Zile libere")}</Link>
            <Link href={`/calendar?new=1&date=${key}`} className="tf-btn"><Plus className="h-4 w-4" /> {t("Lecție nouă")}</Link>
          </div>
        } />

      <TeacherRequests ws={ws} requests={requests} t={t} />

      {sp.off && (
        <Panel title={t("Zile libere și vacanțe")} closeHref={self}>
          <TimeOffPanel periods={timeOff} today={today} demo={!live} t={t} />
        </Panel>
      )}
      {!sp.off && weekOff.length > 0 && (
        <Link href={`/calendar?off=1${key === today ? "" : `&date=${key}`}`} className="mb-4 flex items-center gap-3 rounded-card border border-[#f5d9a8] bg-[#fff8ea] px-4 py-3 text-[12px] text-[#8a5a00] hover:shadow-card dark:border-[#5a4520] dark:bg-[#3a2e17] dark:text-[#f3d49a]">
          <Palmtree className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1"><b>{t("Zile libere")}:</b> {weekOff.map(p => `${periodLabel(p, t.locale)}${p.note ? ` (${p.note})` : ""}`).join(", ")}</span>
        </Link>
      )}

      {sp.new && (
        <Panel title={t("Programează o lecție")} closeHref={self}>
          <LessonForm ws={ws} date={key < today ? today : key} time={sp.time} courseId={sp.course} back={back} />
        </Panel>
      )}
      {selected && (
        <Panel title={`${selected.title} · ${formatTime(selected.starts_at, ws.timezone, t.locale)}`} closeHref={back ?? self} aside={
          <div className="flex flex-wrap items-center gap-2">
            {selected.series_id && (
              <form action={deleteLesson}><input type="hidden" name="id" value={selected.id} /><input type="hidden" name="scope" value="following" />
                <ConfirmSubmit label={t("Șterge seria")} confirm={t("Șterge aceasta și următoarele")} className="py-1.5" /></form>
            )}
            <form action={deleteLesson}><input type="hidden" name="id" value={selected.id} /><ConfirmSubmit label={t("Șterge")} confirm={t("Șterge lecția")} className="py-1.5" /></form>
          </div>
        }>
          <div className="mb-5 flex flex-wrap items-center gap-2">
            <span className="text-[12px] font-bold text-muted">{t("Status")}:</span>
            {!live && <Pill tone={statusTone[selected.status]}>{t(statusLabel[selected.status])}</Pill>}
            {live && (["scheduled", "completed", "no_show", "cancelled"] as const).map(st => (
              <form key={st} action={setLessonStatus}>
                <input type="hidden" name="id" value={selected.id} />
                <input type="hidden" name="status" value={st} />
                <SubmitButton className={`rounded-xl px-3 py-1.5 text-[12px] font-bold ${selected.status === st ? "bg-primary text-white" : "bg-soft text-ink hover:bg-tint"}`}>{t(statusLabel[st])}</SubmitButton>
              </form>
            ))}
          </div>
          {closing ? (
            <>
              <h3 className="mb-3 font-display text-[12px] font-bold uppercase tracking-wide text-muted">{selected.status === "scheduled" ? t("Încheie lecția") : t("Notițele lecției")}</h3>
              <CloseLessonForm ws={ws} lesson={selected} attendance={attendance} back={back} />
              <details className="mt-6 border-t border-line pt-4">
                <summary className="cursor-pointer text-[12px] font-extrabold text-muted hover:text-ink">{t("Editează ora, durata sau cursul")}</summary>
                <div className="mt-4"><LessonForm ws={ws} lesson={selected} date={key} back={back} /></div>
              </details>
            </>
          ) : <LessonForm ws={ws} lesson={selected} date={key} back={back} />}
        </Panel>
      )}

      <div className="hidden lg:block">
        <WeekGrid days={week} nowMin={nowMin} selectedId={selected?.id} t={t} tz={ws.timezone} />
      </div>

      {/* Phones and tablets: one card per day. */}
      <div className="grid gap-3 lg:hidden">
        {week.map(({ key: day, slots, weekday, num, isToday, off }) => {
          return (
            <div key={day} className={`min-w-0 rounded-card bg-soft p-3 ${slots.length === 0 ? "flex items-center gap-3" : ""} ${isToday ? "ring-1 ring-primary/25" : ""}`}>
              <div className={`flex items-center justify-between px-1 ${slots.length === 0 ? "flex-1" : "mb-3"}`}>
                <Link href={`/dashboard?date=${day}`} className={`-my-2 inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg px-1 text-[11px] font-bold hover:bg-soft ${isToday ? "text-primary" : "text-muted"}`}>{weekday}</Link>
                <span className="flex items-center gap-1.5">
                  {off != null && <span className="rounded-full bg-[#fff1d6] px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wide text-[#8a5a00]">{t("Liber")}</span>}
                  <span className={`grid h-7 w-7 place-items-center rounded-full text-[12px] font-extrabold ${isToday ? "bg-primary text-white" : "text-ink"}`}>{num}</span>
                </span>
              </div>
              <div className={slots.length === 0 ? "w-24 shrink-0" : "space-y-2"}>
                {slots.map(s => {
                  const active = s.state === "now" || s.state === "next";
                  const needsStatus = s.state === "past" && s.status === "scheduled";
                  return (
                    <div key={s.id} style={colorVar(s.color)} className={`rounded-2xl text-[11px] transition-shadow ${active ? "tf-c-tile shadow-lift" : "tf-c-edge bg-white shadow-card hover:shadow-md"} ${s.status === "cancelled" ? "opacity-60" : ""} ${selected?.id === s.id ? "ring-2 ring-primary" : ""}`}>
                      <Link href={`/calendar?date=${day}&lesson=${s.id}`} className="block p-3 pb-2">
                        <div className={`font-bold ${active ? "text-white/80" : "text-muted"}`}>{s.start} - {s.end}</div>
                        <div className={`mt-0.5 truncate text-[12px] font-extrabold ${s.status === "cancelled" ? "line-through" : ""}`}>{s.title}</div>
                        {s.subtitle && <div className={`truncate ${active ? "text-white/80" : "text-muted"}`}>{s.subtitle}</div>}
                      </Link>
                      <div className="flex flex-wrap items-center gap-1.5 px-3 pb-3">
                        {s.status !== "scheduled" && <Pill tone={statusTone[s.status]}>{t(statusLabel[s.status])}</Pill>}
                        {active && s.meetingUrl && <a href={s.meetingUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-white/80 px-2 py-1 font-bold"><Video className="h-3 w-3" /> {t("Începe")}</a>}
                        {needsStatus && live && (
                          <form action={setLessonStatus}>
                            <input type="hidden" name="id" value={s.id} />
                            <input type="hidden" name="status" value="completed" />
                            <SubmitButton className="inline-flex items-center gap-1 rounded-lg bg-tint px-2 py-1 font-bold text-primary-2 hover:bg-[#f1d6e8]"><Check className="h-3 w-3" /> {t("Finalizată")}</SubmitButton>
                          </form>
                        )}
                        {needsStatus && !live && <Pill tone="amber">{t("Fără status")}</Pill>}
                      </div>
                    </div>
                  );
                })}
                <Link href={`/calendar?new=1&date=${day}`} aria-label={t("Adaugă lecție · {day}", { day: `${weekday} ${num}` })}
                  className="flex items-center justify-center rounded-2xl border border-dashed border-line py-2 text-muted hover:border-primary hover:text-primary">
                  <Plus className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          );
        })}
      </div>
      {ws.mode === "demo" && <DemoNotice />}
    </div>
  );
}
