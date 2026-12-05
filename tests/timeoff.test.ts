import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { makeT } from "@/lib/i18n/dicts";
import {
  buildWeekSummary, isDayOff, periodDays, periodsBetween, planTimeOff, reminderHour, reminderText, remindersDue,
  summaryIsEmpty, summaryLines, summaryWeek
} from "@/lib/timeoff";

const TZ = "Europe/Chisinau"; // UTC+2 in winter
const lesson = (id: string, starts_at: string, minutes = 60, status = "scheduled") =>
  ({ id, starts_at, ends_at: new Date(Date.parse(starts_at) + minutes * 60000).toISOString(), status });

describe("days off", () => {
  // Holiday Mon 21 Dec – Sun 27 Dec 2026.
  const period = { starts_on: "2026-12-21", ends_on: "2026-12-27" };
  const lessons = [
    lesson("a", "2026-12-22T15:00:00Z"), // Tue 17:00 local
    lesson("b", "2026-12-27T21:30:00Z"), // Sun 23:30 local, still inside
    lesson("c", "2026-12-27T22:30:00Z"), // Mon 28 00:30 local, outside
    lesson("d", "2026-12-23T09:00:00Z", 60, "cancelled"),
    lesson("e", "2026-12-20T21:59:00Z") // Sun 20 23:59 local, outside
  ];

  it("picks the scheduled lessons whose local day is in the period", () => {
    const plan = planTimeOff(lessons, period, "cancel", TZ);
    expect(plan.map(p => p.lesson.id)).toEqual(["a", "b"]);
    expect(plan.every(p => p.to === null)).toBe(true);
    expect(planTimeOff(lessons, period, "keep", TZ).map(p => p.to)).toEqual([null, null]);
  });

  it("moves a lesson to the same weekday and hour after the holiday", () => {
    const [a] = planTimeOff([lessons[0]], period, "move", TZ);
    expect(a.to).toEqual({ starts_at: "2026-12-29T15:00:00.000Z", ends_at: "2026-12-29T16:00:00.000Z" });
  });

  it("skips a taken week, another day off, and lessons moved before it", () => {
    const busy = [lesson("x", "2026-12-29T15:30:00Z")];
    const [a] = planTimeOff([lessons[0]], period, "move", TZ, busy);
    expect(a.to?.starts_at).toBe("2027-01-05T15:00:00.000Z");
    const [b] = planTimeOff([lessons[0]], period, "move", TZ, [], [{ starts_on: "2026-12-28", ends_on: "2027-01-03" }]);
    expect(b.to?.starts_at).toBe("2027-01-05T15:00:00.000Z");
    const two = planTimeOff([lessons[0], lesson("a2", "2026-12-22T15:00:00Z")], period, "move", TZ);
    expect(two.map(p => p.to?.starts_at)).toEqual(["2026-12-29T15:00:00.000Z", "2027-01-05T15:00:00.000Z"]);
  });

  it("cancels a lesson when no free week is found", () => {
    const busy = Array.from({ length: 10 }, (_, i) => lesson(`x${i}`, new Date(Date.parse("2026-12-29T15:00:00Z") + i * 7 * 86400000).toISOString()));
    expect(planTimeOff([lessons[0]], period, "move", TZ, busy)[0].to).toBeNull();
  });

  it("long holidays move past the end", () => {
    const [a] = planTimeOff([lessons[0]], { starts_on: "2026-12-21", ends_on: "2027-01-10" }, "move", TZ);
    expect(a.to?.starts_at).toBe("2027-01-12T15:00:00.000Z");
  });

  it("days and periods", () => {
    expect(periodDays(period)).toBe(7);
    expect(isDayOff("2026-12-27", [period])).toBe(true);
    expect(isDayOff("2026-12-28", [period])).toBe(false);
    expect(periodsBetween([period, { starts_on: "2027-02-01", ends_on: "2027-02-02" }], "2026-12-28", "2027-01-03")).toEqual([]);
    expect(periodsBetween([period], "2026-12-27", "2027-01-03")).toEqual([period]);
  });
});

describe("Sunday summary", () => {
  it("is due Sunday evening and Monday morning only", () => {
    expect(summaryWeek(new Date("2026-12-06T15:59:00Z"), TZ)).toBeNull(); // Sun 17:59
    expect(summaryWeek(new Date("2026-12-06T16:00:00Z"), TZ)).toBe("2026-11-30"); // Sun 18:00
    expect(summaryWeek(new Date("2026-12-07T09:00:00Z"), TZ)).toBe("2026-11-30"); // Mon 11:00
    expect(summaryWeek(new Date("2026-12-07T10:00:00Z"), TZ)).toBeNull(); // Mon 12:00
    expect(summaryWeek(new Date("2026-12-05T18:00:00Z"), TZ)).toBeNull(); // Sat
  });

  it("counts the week, the next week, homework and unpaid bills", () => {
    const now = new Date("2026-12-06T17:00:00Z");
    const s = buildWeekSummary({
      lessons: [
        { starts_at: "2026-12-01T10:00:00Z", status: "completed" },
        { starts_at: "2026-12-02T10:00:00Z", status: "completed" },
        { starts_at: "2026-12-03T10:00:00Z", status: "cancelled" },
        { starts_at: "2026-12-04T10:00:00Z", status: "no_show" },
        { starts_at: "2026-12-05T10:00:00Z", status: "scheduled" },
        { starts_at: "2026-12-08T10:00:00Z", status: "scheduled" },
        { starts_at: "2026-12-20T10:00:00Z", status: "scheduled" }
      ],
      homework: [{ status: "submitted" }, { status: "assigned" }],
      payments: [
        { amount: 300, currency: "MDL", status: "pending", due_date: "2026-12-01" },
        { amount: 150.5, currency: "MDL", status: "pending", due_date: "2026-12-10" },
        { amount: 20, currency: "EUR", status: "pending", due_date: null },
        { amount: 999, currency: "MDL", status: "paid", due_date: "2026-11-01" }
      ]
    }, "2026-11-30", now, TZ);
    expect(s).toMatchObject({ held: 2, cancelled: 1, missed: 1, unclosed: 1, nextWeek: 1, toReview: 1 });
    expect(s.unpaid).toEqual({ count: 3, overdue: 1, totals: [{ currency: "MDL", amount: 450.5 }, { currency: "EUR", amount: 20 }] });
    expect(summaryIsEmpty(s)).toBe(false);
    const ro = summaryLines(s, makeT("ro"));
    expect(ro[0]).toBe("2 lecții ținute, 1 anulată, 1 absență");
    expect(ro).toContain("Săptămâna viitoare: 1 lecție");
    const ru = summaryLines(s, makeT("ru"));
    expect(ru.join(" ")).not.toMatch(/[ăîșțâ]/);
    expect(summaryIsEmpty(buildWeekSummary({ lessons: [], homework: [], payments: [] }, "2026-11-30", now, TZ))).toBe(true);
  });
});

describe("overdue payment reminders", () => {
  const now = new Date("2026-12-05T10:00:00Z"); // 12:00 local
  const p = (id: string, due_date: string | null, extra: Partial<{ status: string; reminders_sent: number; last_reminded_at: string | null }> = {}) =>
    ({ id, student_id: "s", status: "pending", due_date, reminders_sent: 0, last_reminded_at: null, ...extra });

  it("only pending, overdue, recent, at most 3 and a week apart", () => {
    const due = remindersDue([
      p("ok", "2026-12-04"),
      p("today", "2026-12-05"),
      p("paid", "2026-12-01", { status: "paid" }),
      p("nodate", null),
      p("old", "2026-08-01"),
      p("three", "2026-11-01", { reminders_sent: 3 }),
      p("recent", "2026-11-01", { reminders_sent: 1, last_reminded_at: "2026-12-01T10:00:00Z" }),
      p("week", "2026-11-01", { reminders_sent: 1, last_reminded_at: "2026-11-28T12:00:00Z" })
    ], now, TZ);
    expect(due.map(x => x.id)).toEqual(["ok", "week"]);
  });

  it("goes out in the daytime", () => {
    expect(reminderHour(now, TZ)).toBe(true);
    expect(reminderHour(new Date("2026-12-05T05:00:00Z"), TZ)).toBe(false); // 07:00
    expect(reminderHour(new Date("2026-12-05T18:00:00Z"), TZ)).toBe(false); // 20:00
  });

  it("says amount, course and due date in the reader's language", () => {
    const info = { amount: 450, currency: "MDL", due_date: "2026-12-10", course: "Engleză", teacher: "Ana Pop" };
    expect(reminderText(info, makeT("ro"))).toEqual({ title: "Plată restantă: 450 MDL", body: "Engleză · scadentă pe 10 decembrie · Ana Pop" });
    expect(reminderText(info, makeT("en")).body).toContain("due on");
  });
});

describe("migration 0043", () => {
  const sql = readFileSync("supabase/migrations/0043_time_off_weekly_summary_payment_reminders.sql", "utf8");
  it("keeps both switches off by default and the logs private", () => {
    expect(sql).toMatch(/weekly_summary boolean not null default false/);
    expect(sql).toMatch(/payment_reminders boolean not null default false/);
    expect(sql).toMatch(/revoke all on public\.weekly_summary_log from anon, authenticated/);
    expect(sql).toMatch(/grant select, insert, delete on public\.teacher_time_off to authenticated/);
  });
});

describe("groupByStudent", () => {
  it("puts each student's payments together, oldest first", async () => {
    const { groupByStudent } = await import("@/lib/timeoff");
    const groups = groupByStudent([
      { id: "a", student_id: "s1", due_date: "2026-11-20" },
      { id: "b", student_id: "s2", due_date: "2026-11-01" },
      { id: "c", student_id: "s1", due_date: "2026-10-05" }
    ]);
    expect(groups.map(g => g.map(p => p.id))).toEqual([["c", "a"], ["b"]]);
  });
});
