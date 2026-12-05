import { NextResponse, type NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { hasCronSecret, schedulerKey } from "@/lib/cron/auth";
import { timeBudget, workSeconds } from "@/lib/cron/budget";
import { eachLimit } from "@/lib/concurrency";
import { readAll, readByIds } from "@/lib/data/paged";
import { pushConfigured, pushToUsers, serviceClient } from "@/lib/push/server";
import { sendEmail } from "@/lib/reminders/email";
import { isLang, type T } from "@/lib/i18n/core";
import { makeT } from "@/lib/i18n/dicts";
import { DEFAULT_TZ, addDays, dateKey, dayRange } from "@/lib/time";
import {
  REMINDER_LOOKBACK_DAYS, buildWeekSummary, groupByStudent, reminderHour, reminderText, remindersDue, summaryIsEmpty, summaryLines, summaryWeek,
  type ReminderPayment
} from "@/lib/timeoff";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

type Profile = { id: string; full_name: string | null; timezone: string | null; preferred_language: string | null };

/**
 * Hourly jobs (migration 0043), called by the database's pg_cron job with `Authorization: Scheduler
 * <Vault key>` (or by hand with `Bearer $CRON_SECRET`):
 * - the Sunday summary for teachers who turned it on: Sunday from 18:00 (or Monday morning, if the
 *   Sunday run was missed), once per week (weekly_summary_log). Push, plus e-mail when Resend is set.
 * - reminders for overdue payments, for teachers who turned them on: to the student and the parents,
 *   between 10:00 and 20:00 of the teacher's day, at most 3 per payment, a week apart.
 * `?dry=1` counts without sending or writing anything.
 */
export async function GET(request: NextRequest) {
  const authorization = request.headers.get("authorization");
  const dbKey = schedulerKey(authorization);
  const secret = process.env.CRON_SECRET;
  const db = serviceClient();
  if (!db) return NextResponse.json({ error: "not configured", missing: ["SUPABASE_SECRET_KEY"] }, { status: 503 });
  if (dbKey) {
    const { data: ok } = await db.rpc("lesson_scheduler_key_ok", { p_key: dbKey });
    if (ok !== true) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  } else if (!secret || !hasCronSecret(authorization, secret)) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const dry = request.nextUrl.searchParams.get("dry") === "1";
  const now = new Date();
  const budget = timeBudget(workSeconds(maxDuration));
  const mail = process.env.RESEND_API_KEY && process.env.REMINDER_FROM ? { apiKey: process.env.RESEND_API_KEY, from: process.env.REMINDER_FROM } : null;
  const appUrl = (process.env.APP_URL ?? request.nextUrl.origin).replace(/\/$/, "");

  const [summary, reminders] = await Promise.all([
    weeklySummaries(db, now, budget, { dry, mail, appUrl }),
    paymentReminders(db, now, budget, { dry, mail, appUrl })
  ]);
  return NextResponse.json({ summary, reminders, push: pushConfigured(), email: Boolean(mail) });
}

type Opts = { dry: boolean; mail: { apiKey: string; from: string } | null; appUrl: string };
type Budget = ReturnType<typeof timeBudget>;

async function profilesOf(db: SupabaseClient, ids: string[]) {
  const { data } = await readByIds(ids, chunk => db.from("profiles").select("id, full_name, timezone, preferred_language").in("id", chunk));
  return new Map((data ?? []).map(p => [p.id as string, p as Profile]));
}

/**
 * Sends one e-mail and reports whether it went out. A Resend error (sender domain not verified, a
 * bad address) must not stop the run: the push already went out, and the log or counter written
 * after it is what keeps the next hourly run from sending the same push again.
 */
async function mailSafely(msg: Parameters<typeof sendEmail>[0], env: { apiKey: string; from: string }) {
  try {
    await sendEmail(msg, env);
    return true;
  } catch (e) {
    console.error("hourly e-mail failed", e instanceof Error ? e.message : e);
    return false;
  }
}

const tOf = (p?: Profile | null) => makeT(isLang(p?.preferred_language) ? p.preferred_language : "ro");
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function simpleEmail(lang: string, title: string, lines: string[], link: { label: string; url: string }, footer: string) {
  const html = `<!doctype html><html lang="${lang}"><body style="margin:0;background:#f1f2ff;font-family:Arial,Helvetica,sans-serif;color:#1d1b4b">
<div style="max-width:560px;margin:0 auto;padding:24px"><div style="background:#ffffff;border-radius:20px;padding:28px">
<p style="margin:0 0 16px;font-size:20px;font-weight:bold">${esc(title)}</p>
<ul style="margin:0;padding-left:18px;font-size:14px;line-height:1.7">${lines.map(l => `<li>${esc(l)}</li>`).join("")}</ul>
<p style="margin:20px 0 0;font-size:14px"><a href="${esc(link.url)}" style="color:#5269e8;font-weight:bold">${esc(link.label)}</a></p>
</div><p style="margin:16px 8px 0;font-size:11px;color:#8a8fb3">${esc(footer)}</p></div></body></html>`;
  return { html, text: [title, "", ...lines.map(l => `- ${l}`), "", link.url, "", footer].join("\n") };
}

async function weeklySummaries(db: SupabaseClient, now: Date, budget: Budget, o: Opts) {
  const result = { teachers: 0, sent: 0, empty: 0, alreadySent: 0, failed: 0, deferred: 0 };
  const { data: teachers, error } = await readAll<{ user_id: string }>((a, b) =>
    db.from("teacher_profiles").select("user_id").eq("weekly_summary", true).order("user_id").range(a, b), 500_000);
  if (error) return { ...result, error: "apply supabase/migrations/0043_time_off_weekly_summary_payment_reminders.sql" };
  const profile = await profilesOf(db, (teachers ?? []).map(r => r.user_id));
  const due = (teachers ?? []).map(r => ({ id: r.user_id, tz: profile.get(r.user_id)?.timezone || DEFAULT_TZ }))
    .map(r => ({ ...r, week: summaryWeek(now, r.tz) })).filter((r): r is { id: string; tz: string; week: string } => !!r.week);
  result.teachers = due.length;
  if (!due.length) return result;
  const { data: logs } = await readByIds(due.map(r => r.id), chunk => db.from("weekly_summary_log").select("teacher_id, week_start").in("teacher_id", chunk).gte("week_start", addDays(dateKey(now, "UTC"), -10)));
  const done = new Set((logs ?? []).map(l => `${l.teacher_id}|${l.week_start}`));

  await eachLimit(due, 4, async ({ id, tz, week }) => {
    if (done.has(`${id}|${week}`)) { result.alreadySent++; return; }
    if (budget.spent()) { result.deferred++; return; }
    try {
      const from = dayRange(week, tz).start.toISOString();
      const to = dayRange(addDays(week, 13), tz).end.toISOString();
      const [lessons, homework, payments] = await Promise.all([
        readAll<{ starts_at: string; status: string }>((a, b) => db.from("lessons").select("starts_at, status").eq("teacher_id", id).gte("starts_at", from).lt("starts_at", to).order("starts_at").range(a, b), 20_000),
        readAll<{ status: string }>((a, b) => db.from("homework").select("status").eq("teacher_id", id).eq("status", "submitted").order("id").range(a, b), 20_000),
        readAll<{ amount: number; currency: string; status: string; due_date: string | null }>((a, b) => db.from("payments").select("amount, currency, status, due_date").eq("teacher_id", id).eq("status", "pending").order("id").range(a, b), 20_000)
      ]);
      const s = buildWeekSummary({ lessons: lessons.data ?? [], homework: homework.data ?? [], payments: (payments.data ?? []).map(p => ({ ...p, amount: Number(p.amount) })) }, week, now, tz);
      if (o.dry) { result.sent++; return; }
      if (summaryIsEmpty(s)) {
        result.empty++;
      } else {
        const p = profile.get(id);
        const t = tOf(p);
        const lines = summaryLines(s, t);
        const title = t("Rezumatul săptămânii");
        const r = await pushToUsers(db, [id], tt => ({ title: tt("Rezumatul săptămânii"), body: summaryLines(s, tt).join(" · "), url: "/dashboard#saptamana", tag: "week-summary" }));
        let mailed = false;
        if (o.mail) {
          const { data: user } = await db.auth.admin.getUserById(id);
          const email = user.user?.email;
          if (email) {
            const m = simpleEmail(t.lang, title, lines, { label: t("Deschide în TeachFlow"), url: `${o.appUrl}/dashboard` }, t("Primești acest rezumat pentru că l-ai activat în Setări."));
            mailed = await mailSafely({ to: email, subject: title, ...m }, o.mail);
          }
        }
        if (r.sent || mailed) result.sent++; else result.empty++;
      }
      await db.from("weekly_summary_log").upsert({ teacher_id: id, week_start: week }, { onConflict: "teacher_id,week_start", ignoreDuplicates: true });
    } catch (e) {
      result.failed++;
      console.error("weekly summary failed", id, e instanceof Error ? e.message : e);
    }
  });
  return result;
}

type PaymentRow = ReminderPayment & { teacher_id: string; amount: number; currency: string; course_id: string | null };

async function paymentReminders(db: SupabaseClient, now: Date, budget: Budget, o: Opts) {
  const result = { teachers: 0, payments: 0, sent: 0, emailed: 0, unreachable: 0, failed: 0, deferred: 0 };
  const { data: teachers, error } = await readAll<{ user_id: string }>((a, b) =>
    db.from("teacher_profiles").select("user_id").eq("payment_reminders", true).order("user_id").range(a, b), 500_000);
  if (error) return { ...result, error: "apply supabase/migrations/0043_time_off_weekly_summary_payment_reminders.sql" };
  const profile = await profilesOf(db, (teachers ?? []).map(r => r.user_id));
  const active = (teachers ?? []).filter(r => reminderHour(now, profile.get(r.user_id)?.timezone || DEFAULT_TZ));
  result.teachers = active.length;

  await eachLimit(active, 4, async ({ user_id: teacherId }) => {
    if (budget.spent()) { result.deferred++; return; }
    try {
      const tz = profile.get(teacherId)?.timezone || DEFAULT_TZ;
      const today = dateKey(now, tz);
      const { data } = await readAll<PaymentRow>((a, b) => db.from("payments")
        .select("id, teacher_id, student_id, course_id, amount, currency, status, due_date, reminders_sent, last_reminded_at")
        .eq("teacher_id", teacherId).eq("status", "pending").lt("due_date", today).gte("due_date", addDays(today, -REMINDER_LOOKBACK_DAYS))
        .order("due_date").order("id").range(a, b), 5000);
      const todo = remindersDue(data ?? [], now, tz);
      if (!todo.length) return;
      result.payments += todo.length;
      if (o.dry) return;
      const studentIds = [...new Set(todo.map(p => p.student_id))];
      const courseIds = [...new Set(todo.map(p => p.course_id).filter((x): x is string => !!x))];
      const [{ data: students }, { data: parents }, { data: courses }] = await Promise.all([
        readByIds(studentIds, chunk => db.from("students").select("id, user_id, full_name, status").in("id", chunk)),
        readByIds(studentIds, chunk => db.from("parent_links").select("student_id, user_id").in("student_id", chunk)),
        readByIds(courseIds, chunk => db.from("courses").select("id, title").in("id", chunk))
      ]);
      const userOf = new Map((students ?? []).map(s => [s.id as string, s.user_id as string | null]));
      // A student the teacher set to inactive (left, or deleted later) gets no more reminders.
      const inactive = new Set((students ?? []).filter(s => s.status !== "active").map(s => s.id as string));
      const parentsOf = new Map<string, string[]>();
      for (const p of parents ?? []) parentsOf.set(p.student_id as string, [...(parentsOf.get(p.student_id as string) ?? []), p.user_id as string]);
      const courseOf = new Map((courses ?? []).map(c => [c.id as string, c.title as string]));
      const teacher = profile.get(teacherId)?.full_name ?? null;
      const parentProfiles = o.mail ? await profilesOf(db, [...new Set((parents ?? []).map(p => p.user_id as string))]) : new Map<string, Profile>();

      for (const group of groupByStudent(todo)) {
        const p = group[0];
        if (inactive.has(p.student_id) || !userOf.has(p.student_id)) continue;
        const info = { amount: Number(p.amount), currency: p.currency, due_date: p.due_date!, course: p.course_id ? courseOf.get(p.course_id) ?? null : null, teacher, others: group.length - 1 };
        const msg = (url: string) => (t: T) => ({ ...reminderText(info, t), url, tag: `payment-${p.student_id}` });
        const pushed = (await pushToUsers(db, [userOf.get(p.student_id)], msg("/student"))).sent
          + (await pushToUsers(db, parentsOf.get(p.student_id) ?? [], msg("/parent"))).sent;
        let mailed = 0;
        if (o.mail) {
          for (const uid of parentsOf.get(p.student_id) ?? []) {
            const { data: user } = await db.auth.admin.getUserById(uid);
            const email = user.user?.email;
            if (!email) continue;
            const t = tOf(parentProfiles.get(uid));
            const text = reminderText(info, t);
            const m = simpleEmail(t.lang, text.title, [text.body], { label: t("Deschide în TeachFlow"), url: `${o.appUrl}/parent` }, t("Mesaj automat de la profesor prin TeachFlow. Dacă ai plătit deja, ignoră-l."));
            if (await mailSafely({ to: email, subject: text.title, ...m }, o.mail)) mailed++;
          }
        }
        result.sent += pushed;
        result.emailed += mailed;
        // A reminder nobody could get is not counted: it goes out once the family turns notifications on.
        if (!pushed && !mailed) { result.unreachable++; continue; }
        // Every payment named in the message counts as reminded, so the family hears once a week.
        const updates = await Promise.all(group.map(g => db.from("payments")
          .update({ reminders_sent: (g.reminders_sent ?? 0) + 1, last_reminded_at: now.toISOString() }).eq("id", g.id).eq("teacher_id", teacherId)));
        for (const u of updates) if (u.error) console.error("payment reminder not recorded", u.error.message);
      }
    } catch (e) {
      result.failed++;
      console.error("payment reminders failed", teacherId, e instanceof Error ? e.message : e);
    }
  });
  return result;
}
