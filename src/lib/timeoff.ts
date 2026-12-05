import { addDays, dateKey, startOfWeek, zonedToUtc } from "@/lib/time";

/**
 * Days off (migration 0043): what happens to the lessons of a holiday, the Sunday summary and the
 * reminders for overdue payments. Pure functions, so the rules are tested without a database.
 */

export type TimeOffAction = "cancel" | "move" | "keep";
export const TIME_OFF_ACTIONS: readonly TimeOffAction[] = ["cancel", "move", "keep"];

export interface TimeOff {
  id: string;
  starts_on: string;
  ends_on: string;
  note: string | null;
  lesson_action: TimeOffAction;
  lessons_affected: number;
  created_at?: string;
}

/** The longest period one form saves (the table allows a year). */
export const MAX_TIME_OFF_DAYS = 120;
/** How far a moved lesson may go: the same weekday and hour, at most this many weeks later. */
export const MAX_MOVE_WEEKS = 8;

type PlanLesson = { id: string; starts_at: string; ends_at: string; status: string };

export interface LessonPlan<L extends PlanLesson = PlanLesson> {
  lesson: L;
  /** New start and end when the lesson moves; null when it is cancelled (or left as it is). */
  to: { starts_at: string; ends_at: string } | null;
}

/** True when the teacher-local day of an instant is inside a period (both ends included). */
export function inPeriod(iso: string, period: Pick<TimeOff, "starts_on" | "ends_on">, tz: string) {
  const day = dateKey(new Date(iso), tz);
  return day >= period.starts_on && day <= period.ends_on;
}

/** True when the day falls in any of the periods. */
export function isDayOff(day: string, periods: ReadonlyArray<Pick<TimeOff, "starts_on" | "ends_on">>) {
  return periods.some(p => day >= p.starts_on && day <= p.ends_on);
}

/** The periods that touch the days [from, to] (date keys). */
export function periodsBetween<P extends Pick<TimeOff, "starts_on" | "ends_on">>(periods: readonly P[], from: string, to: string): P[] {
  return periods.filter(p => p.ends_on >= from && p.starts_on <= to).sort((a, b) => a.starts_on.localeCompare(b.starts_on));
}

const overlaps = (a: { s: number; e: number }, b: { s: number; e: number }) => a.s < b.e && b.s < a.e;

/**
 * What happens to each scheduled lesson in the period. "cancel" and "keep" leave the time alone;
 * "move" puts the lesson on the same weekday and hour in the first week after the holiday where
 * that time is free and not another day off (up to MAX_MOVE_WEEKS later). A lesson with no free
 * week is cancelled instead (`to` stays null). `others` are the teacher's other scheduled lessons,
 * so a moved lesson never lands on another one (or on a lesson moved before it).
 */
export function planTimeOff<L extends PlanLesson>(
  lessons: readonly L[],
  period: Pick<TimeOff, "starts_on" | "ends_on">,
  action: TimeOffAction,
  tz: string,
  others: ReadonlyArray<Pick<PlanLesson, "id" | "starts_at" | "ends_at">> = [],
  daysOff: ReadonlyArray<Pick<TimeOff, "starts_on" | "ends_on">> = []
): LessonPlan<L>[] {
  const affected = lessons
    .filter(l => l.status === "scheduled" && inPeriod(l.starts_at, period, tz))
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at) || a.id.localeCompare(b.id));
  if (action !== "move") return affected.map(lesson => ({ lesson, to: null }));

  const ids = new Set(affected.map(l => l.id));
  const taken = others.filter(o => !ids.has(o.id)).map(o => ({ s: Date.parse(o.starts_at), e: Date.parse(o.ends_at) }));
  const blocked = [...daysOff, period];
  return affected.map(lesson => {
    const day = dateKey(new Date(lesson.starts_at), tz);
    const start = new Date(lesson.starts_at);
    const [hh, mm] = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .format(start).split(":").map(Number);
    const length = Date.parse(lesson.ends_at) - start.getTime();
    // First week whose same weekday is after the holiday.
    let weeks = 1;
    while (addDays(day, weeks * 7) <= period.ends_on) weeks++;
    for (let w = weeks; w < weeks + MAX_MOVE_WEEKS; w++) {
      const target = addDays(day, w * 7);
      if (isDayOff(target, blocked)) continue;
      const [y, m, d] = target.split("-").map(Number);
      const s = zonedToUtc(y, m, d, hh, mm, tz).getTime();
      const slot = { s, e: s + length };
      if (taken.some(o => overlaps(o, slot))) continue;
      taken.push(slot);
      return { lesson, to: { starts_at: new Date(slot.s).toISOString(), ends_at: new Date(slot.e).toISOString() } };
    }
    return { lesson, to: null };
  });
}

/** Number of days of a period, both ends included. */
export function periodDays(p: Pick<TimeOff, "starts_on" | "ends_on">) {
  return Math.round((Date.parse(`${p.ends_on}T00:00:00Z`) - Date.parse(`${p.starts_on}T00:00:00Z`)) / 86400000) + 1;
}

// ---------------------------------------------------------------------------------------------
// The Sunday summary

/**
 * Which week a summary run is for, or null when it is not time: Sunday from 18:00 (the week that
 * ends that day) until Monday noon (the week that ended yesterday), in the teacher's time zone.
 * The answer is the Monday that starts that week.
 */
export function summaryWeek(now: Date, tz: string): string | null {
  const today = dateKey(now, tz);
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(now));
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  if (weekday === 0 && hour >= 18) return startOfWeek(today);
  if (weekday === 1 && hour < 12) return startOfWeek(addDays(today, -1));
  return null;
}

export interface WeekSummary {
  /** Monday of the week. */
  week: string;
  held: number;
  cancelled: number;
  missed: number;
  /** Past lessons still marked "scheduled": the teacher has not closed them. */
  unclosed: number;
  nextWeek: number;
  toReview: number;
  unpaid: { count: number; overdue: number; totals: Array<{ currency: string; amount: number }> };
}

export interface SummaryInput {
  lessons: ReadonlyArray<{ starts_at: string; status: string }>;
  homework: ReadonlyArray<{ status: string }>;
  payments: ReadonlyArray<{ amount: number; currency: string; status: string; due_date: string | null }>;
}

/** Counts the week (Monday `week` … Sunday) and the next one, in the teacher's time zone. */
export function buildWeekSummary(input: SummaryInput, week: string, now: Date, tz: string): WeekSummary {
  const end = addDays(week, 6);
  const nextEnd = addDays(week, 13);
  const today = dateKey(now, tz);
  const s: WeekSummary = { week, held: 0, cancelled: 0, missed: 0, unclosed: 0, nextWeek: 0, toReview: 0, unpaid: { count: 0, overdue: 0, totals: [] } };
  for (const l of input.lessons) {
    const day = dateKey(new Date(l.starts_at), tz);
    if (day >= week && day <= end) {
      if (l.status === "completed") s.held++;
      else if (l.status === "cancelled") s.cancelled++;
      else if (l.status === "no_show") s.missed++;
      else if (l.status === "scheduled" && Date.parse(l.starts_at) < now.getTime()) s.unclosed++;
    } else if (day > end && day <= nextEnd && l.status === "scheduled") s.nextWeek++;
  }
  s.toReview = input.homework.filter(h => h.status === "submitted").length;
  const totals = new Map<string, number>();
  for (const p of input.payments) {
    if (p.status !== "pending") continue;
    s.unpaid.count++;
    if (p.due_date && p.due_date < today) s.unpaid.overdue++;
    totals.set(p.currency, Math.round(((totals.get(p.currency) ?? 0) + Number(p.amount)) * 100) / 100);
  }
  s.unpaid.totals = [...totals].map(([currency, amount]) => ({ currency, amount })).sort((a, b) => b.amount - a.amount);
  return s;
}

/** True when the summary has nothing to say (no lessons, nothing to review, nothing unpaid). */
export function summaryIsEmpty(s: WeekSummary) {
  return !s.held && !s.cancelled && !s.missed && !s.unclosed && !s.nextWeek && !s.toReview && !s.unpaid.count;
}

// ---------------------------------------------------------------------------------------------
// Overdue payment reminders

/** At most this many reminders per payment, this many days apart. */
export const MAX_REMINDERS = 3;
export const REMINDER_GAP_DAYS = 7;
/** Payments overdue longer than this are left to the teacher (no surprise reminders for old debts). */
export const REMINDER_LOOKBACK_DAYS = 90;

export interface ReminderPayment {
  id: string;
  student_id: string;
  status: string;
  due_date: string | null;
  reminders_sent: number | null;
  last_reminded_at: string | null;
}

/** Reminders go out in the teacher's daytime only. */
export function reminderHour(now: Date, tz: string) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" }).format(now));
  return hour >= 10 && hour < 20;
}

/**
 * The payments that get a reminder now: still pending, due before today (teacher's day), not more
 * than REMINDER_LOOKBACK_DAYS ago, fewer than MAX_REMINDERS sent and the last one at least
 * REMINDER_GAP_DAYS ago (a few hours of slack, since the job runs hourly).
 */
export function remindersDue<P extends ReminderPayment>(payments: readonly P[], now: Date, tz: string): P[] {
  const today = dateKey(now, tz);
  const oldest = addDays(today, -REMINDER_LOOKBACK_DAYS);
  const gap = REMINDER_GAP_DAYS * 86400000 - 6 * 3600000;
  return payments.filter(p => p.status === "pending" && p.due_date && p.due_date < today && p.due_date >= oldest
    && (p.reminders_sent ?? 0) < MAX_REMINDERS
    && (!p.last_reminded_at || now.getTime() - Date.parse(p.last_reminded_at) >= gap));
}

// ---------------------------------------------------------------------------------------------
// Texts (push and e-mail)

type Tr = ((key: string, vars?: Record<string, string | number>) => string) & {
  n: (key: string, n: number, vars?: Record<string, string | number>) => string;
  locale: string;
};

const money = (amount: number, currency: string, locale: string) =>
  `${new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(amount)} ${currency}`;

/** The lines of the Sunday summary, in the teacher's language. */
export function summaryLines(s: WeekSummary, t: Tr): string[] {
  const lines: string[] = [];
  const lessons = [
    s.held ? t.n("{n} lecție ținută|{n} lecții ținute|{n} de lecții ținute", s.held) : "",
    s.cancelled ? t.n("{n} anulată|{n} anulate|{n} de anulate", s.cancelled) : "",
    s.missed ? t.n("{n} absență|{n} absențe|{n} de absențe", s.missed) : ""
  ].filter(Boolean);
  lines.push(lessons.length ? lessons.join(", ") : t("Nicio lecție săptămâna aceasta"));
  if (s.unclosed) lines.push(t.n("{n} lecție fără status (de închis)|{n} lecții fără status (de închis)|{n} de lecții fără status (de închis)", s.unclosed));
  if (s.toReview) lines.push(t.n("{n} temă de verificat|{n} teme de verificat|{n} de teme de verificat", s.toReview));
  if (s.unpaid.count) {
    const sum = s.unpaid.totals.map(x => money(x.amount, x.currency, t.locale)).join(" + ");
    lines.push(t.n("{n} plată neachitată|{n} plăți neachitate|{n} de plăți neachitate", s.unpaid.count) + ` (${sum})`
      + (s.unpaid.overdue ? ` · ${t.n("{n} restantă|{n} restante|{n} de restante", s.unpaid.overdue)}` : ""));
  }
  lines.push(s.nextWeek ? t.n("Săptămâna viitoare: {n} lecție|Săptămâna viitoare: {n} lecții|Săptămâna viitoare: {n} de lecții", s.nextWeek) : t("Săptămâna viitoare nu ai lecții programate"));
  return lines;
}

/**
 * The reminder to the student and the parents: the oldest overdue payment, plus how many other
 * payments of the same student are overdue (one message per family, not one per payment).
 */
export function reminderText(p: { amount: number; currency: string; due_date: string; course: string | null; teacher: string | null; others?: number }, t: Tr) {
  const due = new Intl.DateTimeFormat(t.locale, { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${p.due_date}T12:00:00Z`));
  const more = p.others ? t.n("încă {n} plată restantă|încă {n} plăți restante|încă {n} de plăți restante", p.others) : null;
  return {
    title: t("Plată restantă: {amount}", { amount: money(p.amount, p.currency, t.locale) }),
    body: [p.course, t("scadentă pe {date}", { date: due }), more, p.teacher].filter(Boolean).join(" · ")
  };
}

/** Payments grouped by student, each group oldest first (the input order is kept otherwise). */
export function groupByStudent<P extends { student_id: string; due_date: string | null }>(payments: readonly P[]): P[][] {
  const groups = new Map<string, P[]>();
  for (const p of payments) groups.set(p.student_id, [...(groups.get(p.student_id) ?? []), p]);
  return [...groups.values()].map(g => [...g].sort((a, b) => (a.due_date ?? "").localeCompare(b.due_date ?? "")));
}
