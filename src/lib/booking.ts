import { addDays, dateKey, zonedToUtc } from "@/lib/time";

// Online booking from the public page (migration 0027): weekly hours in the teacher's time zone,
// minus lessons and open requests, give the free start times a visitor can pick.

/** One window of the week: ISO weekday (Monday = 1 … Sunday = 7), start and end minute of the day. */
export interface BookingWindow { d: number; s: number; e: number }

export interface BookingInfo {
  minutes: number;
  notice_hours: number;
  days: number;
  hours: BookingWindow[];
  timezone: string;
  /** Taken intervals as [start, end] ISO strings. */
  busy: Array<[string, string]>;
}

export const BOOKING_LENGTHS = [30, 45, 60, 90, 120] as const;
export const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

/** Keeps only well-formed windows (the column is jsonb, so check what comes back). */
export function sanitizeHours(raw: unknown): BookingWindow[] {
  if (!Array.isArray(raw)) return [];
  const out: BookingWindow[] = [];
  for (const w of raw) {
    if (!w || typeof w !== "object") continue;
    const { d, s, e } = w as Record<string, unknown>;
    if (![d, s, e].every(n => typeof n === "number" && Number.isInteger(n))) continue;
    const win = { d: d as number, s: s as number, e: e as number };
    if (win.d < 1 || win.d > 7 || win.s < 0 || win.e > 1440 || win.e <= win.s) continue;
    out.push(win);
  }
  return out.sort((a, b) => a.d - b.d || a.s - b.s).slice(0, 28);
}

export function toBookingInfo(raw: unknown): BookingInfo | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const minutes = Number(r.minutes);
  if (!Number.isInteger(minutes) || minutes < 15) return null;
  const busy = Array.isArray(r.busy)
    ? (r.busy as unknown[]).filter((b): b is [string, string] => Array.isArray(b) && typeof b[0] === "string" && typeof b[1] === "string")
    : [];
  return {
    minutes,
    notice_hours: Math.max(0, Number(r.notice_hours) || 0),
    days: Math.min(60, Math.max(1, Number(r.days) || 14)),
    hours: sanitizeHours(r.hours),
    timezone: typeof r.timezone === "string" && r.timezone ? r.timezone : "Europe/Chisinau",
    busy
  };
}

/** "HH:MM" ↔ minutes of the day. */
export const minutesToHm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
export function hmToMinutes(v: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2]);
  if (min > 59 || h > 24 || (h === 24 && min > 0)) return null;
  return h * 60 + min;
}

/** ISO weekday (1–7) of a "YYYY-MM-DD" key. */
export function isoWeekday(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return wd === 0 ? 7 : wd;
}

export interface SlotDay { day: string; starts: string[] }

/**
 * Free start times, grouped by day (teacher's time zone), from `now + notice` to `days` days ahead.
 * Slots follow each other from the start of each window and never overlap a busy interval.
 */
export function freeSlots(info: BookingInfo, now: Date, limitPerDay = 24): SlotDay[] {
  const tz = info.timezone;
  const earliest = now.getTime() + info.notice_hours * 3600_000;
  const busy = info.busy.map(([s, e]) => [new Date(s).getTime(), new Date(e).getTime()] as const).filter(([s, e]) => e > s);
  const len = info.minutes * 60_000;
  const today = dateKey(now, tz);
  const out: SlotDay[] = [];
  for (let i = 0; i <= info.days; i++) {
    const day = addDays(today, i);
    const wd = isoWeekday(day);
    const [y, m, d] = day.split("-").map(Number);
    const starts: string[] = [];
    for (const w of info.hours.filter(x => x.d === wd)) {
      for (let t = w.s; t + info.minutes <= w.e && starts.length < limitPerDay; t += info.minutes) {
        const start = zonedToUtc(y, m, d, Math.floor(t / 60), t % 60, tz).getTime();
        if (start < earliest || start > now.getTime() + (info.days + 1) * 86400_000) continue;
        // Daylight saving days: the local time must exist as written.
        if (dateKey(new Date(start), tz) !== day) continue;
        if (busy.some(([s, e]) => s < start + len && e > start)) continue;
        starts.push(new Date(start).toISOString());
      }
    }
    if (starts.length) out.push({ day, starts: [...new Set(starts)].sort() });
  }
  return out;
}

/** Reads the weekly hours from the settings form: day_<n> (on), from_<n>, to_<n> ("HH:MM"). */
export function hoursFromForm(get: (name: string) => string | null): { hours: BookingWindow[] } | { error: string } {
  const hours: BookingWindow[] = [];
  for (const d of WEEKDAYS) {
    if (get(`day_${d}`) !== "on") continue;
    const s = hmToMinutes(get(`from_${d}`) ?? "");
    const e = hmToMinutes(get(`to_${d}`) ?? "");
    if (s == null || e == null || e <= s) return { error: "Verifică orele: sfârșitul trebuie să fie după început." };
    hours.push({ d, s, e });
  }
  return { hours };
}
