import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { freeSlots, hmToMinutes, hoursFromForm, isoWeekday, minutesToHm, sanitizeHours, toBookingInfo, type BookingInfo } from "@/lib/booking";

const TZ = "Europe/Chisinau";
// Monday 7 Dec 2026, 08:00 in Chișinău (UTC+2).
const now = new Date("2026-12-07T06:00:00Z");
const base: BookingInfo = { minutes: 60, notice_hours: 0, days: 2, timezone: TZ, busy: [], hours: [{ d: 1, s: 540, e: 720 }] };

describe("online booking slots", () => {
  it("cuts the weekly window into back-to-back lessons in the teacher's zone", () => {
    const days = freeSlots(base, now);
    expect(days).toEqual([{ day: "2026-12-07", starts: ["2026-12-07T07:00:00.000Z", "2026-12-07T08:00:00.000Z", "2026-12-07T09:00:00.000Z"] }]);
  });

  it("skips busy times, times inside the notice and times already past", () => {
    const busy: Array<[string, string]> = [["2026-12-07T08:30:00Z", "2026-12-07T09:15:00Z"]];
    expect(freeSlots({ ...base, busy }, now)[0].starts).toEqual(["2026-12-07T07:00:00.000Z"]);
    expect(freeSlots({ ...base, notice_hours: 2 }, now)[0].starts).toEqual(["2026-12-07T08:00:00.000Z", "2026-12-07T09:00:00.000Z"]);
    expect(freeSlots(base, new Date("2026-12-07T08:30:00Z"))[0].starts).toEqual(["2026-12-07T09:00:00.000Z"]);
  });

  it("looks only as many days ahead as the teacher allows", () => {
    const all = { ...base, hours: [1, 2, 3, 4, 5, 6, 7].map(d => ({ d, s: 600, e: 660 })) };
    expect(freeSlots({ ...all, days: 3 }, now).map(d => d.day)).toEqual(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10"]);
  });

  it("reads hours safely from the database and the form", () => {
    expect(sanitizeHours([{ d: 8, s: 0, e: 60 }, { d: 2, s: 600, e: 500 }, "x", { d: 3, s: 60, e: 120 }])).toEqual([{ d: 3, s: 60, e: 120 }]);
    expect(toBookingInfo({ minutes: 5 })).toBeNull();
    expect(toBookingInfo({ minutes: 45, hours: [], busy: [[1, 2], ["a", "b"]] })?.busy).toEqual([["a", "b"]]);
    expect(hmToMinutes("09:30")).toBe(570);
    expect(hmToMinutes("25:00")).toBeNull();
    expect(minutesToHm(570)).toBe("09:30");
    expect(isoWeekday("2026-12-13")).toBe(7);
    const form: Record<string, string> = { day_1: "on", from_1: "09:00", to_1: "12:00", from_2: "10:00", to_2: "11:00" };
    expect(hoursFromForm(n => form[n] ?? null)).toEqual({ hours: [{ d: 1, s: 540, e: 720 }] });
    expect(hoursFromForm(n => ({ ...form, to_1: "08:00" })[n] ?? null)).toHaveProperty("error");
  });
});

// Migration 0027: the database checks the picked time again and holds it for the request.
describe("online booking migration", () => {
  const sql = readFileSync(new URL("../supabase/migrations/0027_online_booking.sql", import.meta.url), "utf8");

  it("checks the time under a per-teacher lock against lessons and open requests", () => {
    expect(sql).toMatch(/pg_advisory_xact_lock\(hashtextextended\('tf_booking:'/);
    expect(sql).toMatch(/from public\.lessons l\s+where l\.teacher_id = tid and l\.status <> 'cancelled' and l\.starts_at < v_end and l\.ends_at > p_start/);
    expect(sql).toMatch(/r\.status = 'new' and r\.requested_start is not null\s+and r\.requested_start < v_end and r\.requested_end > p_start/);
  });

  it("keeps the sign-up server-only and shows visitors busy times only", () => {
    expect(sql).toMatch(/revoke all on function public\.public_signup\([^)]*timestamptz\) from public, anon, authenticated/);
    expect(sql).toMatch(/grant execute on function public\.public_signup\([^)]*timestamptz\) to service_role;/);
    const booking = sql.slice(sql.indexOf("function public.public_booking"), sql.indexOf("revoke all on function public.public_booking"));
    expect(booking).not.toMatch(/title|full_name|student_id/);
  });
});
