import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { requireTeacher } from "./workspace";
import type { Currency } from "@/types/database";
import { DEMO_PUBLIC_PAGE } from "./demo";
import { sanitizeHours, toBookingInfo, type BookingInfo, type BookingWindow } from "@/lib/booking";

/** What public_teacher_page() returns (migration 0015). */
export interface PublicPage {
  teacher_id: string;
  slug: string;
  name: string;
  avatar_url: string | null;
  headline: string | null;
  bio: string | null;
  specialties: string[];
  hourly_rate: number | null;
  currency: Currency;
  city: string | null;
  phone: string | null;
  prices: boolean;
  lessons_done: number;
  students: number;
  courses: Array<{ id: string; title: string; description: string | null; subject: string | null; level: string | null; format: "individual" | "group"; color: string | null; price: number | null; currency: Currency }>;
}

/** The public page for a slug, for anyone (no account). Null when missing or switched off. */
export const loadPublicPage = cache(async (slug: string): Promise<PublicPage | null> => {
  if (!/^[a-z0-9-]{3,40}$/i.test(slug)) return null;
  const supabase = await createClient();
  if (!supabase) return slug === "demo" ? DEMO_PUBLIC_PAGE : null;
  const { data, error } = await supabase.rpc("public_teacher_page", { p_slug: slug });
  if (error || !data || typeof data !== "object") return null;
  const p = data as PublicPage;
  return {
    ...p,
    hourly_rate: p.hourly_rate == null ? null : Number(p.hourly_rate),
    specialties: Array.isArray(p.specialties) ? p.specialties : [],
    courses: (p.courses ?? []).map(c => ({ ...c, price: c.price == null ? null : Number(c.price) }))
  };
});

export interface SignupRequest {
  id: string; course_id: string | null; name: string; student_name: string | null; email: string | null; phone: string | null;
  message: string | null; status: "new" | "accepted" | "declined"; student_id: string | null; created_at: string;
  /** Migration 0027: the time the visitor picked, and the lesson made from it. */
  requested_start?: string | null; lesson_id?: string | null;
}

/** The teacher's sign-up requests and which courses are shown publicly. `ready: false` before migration 0015. */
export async function loadSignupRequests(): Promise<{ ready: boolean; requests: SignupRequest[]; publicCourses: Set<string> }> {
  const { supabase, userId } = await requireTeacher();
  if (!supabase || !userId) return { ready: false, requests: [], publicCourses: new Set() };
  const cols = "id, course_id, name, student_name, email, phone, message, status, student_id, created_at";
  const [r0, c] = await Promise.all([
    supabase.from("signup_requests").select(`${cols}, requested_start, lesson_id`).eq("teacher_id", userId).order("created_at", { ascending: false }).limit(300),
    supabase.from("courses").select("id, is_public").eq("teacher_id", userId)
  ]);
  // Before migration 0027 the booking columns do not exist.
  const r = r0.error ? await supabase.from("signup_requests").select(cols).eq("teacher_id", userId).order("created_at", { ascending: false }).limit(300) : r0;
  if (r.error || c.error) return { ready: false, requests: [], publicCourses: new Set() };
  return { ready: true, requests: (r.data ?? []) as SignupRequest[], publicCourses: new Set((c.data ?? []).filter(x => x.is_public).map(x => x.id as string)) };
}

/** Free times of the public page (migration 0027). Null when booking is off or not set up. */
export const loadPublicBooking = cache(async (slug: string): Promise<BookingInfo | null> => {
  if (!/^[a-z0-9-]{3,40}$/i.test(slug)) return null;
  const supabase = await createClient();
  if (!supabase) return slug === "demo" ? demoBooking() : null;
  const { data, error } = await supabase.rpc("public_booking", { p_slug: slug });
  if (error || !data) return null;
  const info = toBookingInfo(data);
  return info && info.hours.length ? info : null;
});

/** Demo mode: weekdays 15:00–19:00 and Saturday morning, with a couple of times taken. */
function demoBooking(): BookingInfo {
  const now = Date.now();
  const busy: Array<[string, string]> = [1, 2, 4].map(d => {
    const s = new Date(now + d * 86400_000);
    s.setUTCHours(14, 0, 0, 0);
    return [s.toISOString(), new Date(s.getTime() + 3600_000).toISOString()];
  });
  return {
    minutes: 60, notice_hours: 12, days: 14, timezone: "Europe/Chisinau", busy,
    hours: [1, 2, 3, 4, 5].map(d => ({ d, s: 900, e: 1140 })).concat({ d: 6, s: 600, e: 780 })
  };
}

export interface BookingSettings { enabled: boolean; minutes: number; notice_hours: number; days: number; hours: BookingWindow[] }

/** The teacher's booking settings. `ready: false` before migration 0027. */
export async function loadBookingSettings(): Promise<{ ready: boolean; settings: BookingSettings }> {
  const fallback: BookingSettings = { enabled: false, minutes: 60, notice_hours: 12, days: 14, hours: [1, 2, 3, 4, 5].map(d => ({ d, s: 900, e: 1140 })) };
  const { supabase, userId } = await requireTeacher();
  if (!supabase || !userId) return { ready: true, settings: { ...fallback, enabled: true } };
  const { data, error } = await supabase.from("teacher_profiles").select("booking_enabled, booking_minutes, booking_notice_hours, booking_days, booking_hours").eq("user_id", userId).maybeSingle();
  if (error || !data) return { ready: false, settings: fallback };
  const hours = sanitizeHours(data.booking_hours);
  return {
    ready: true,
    settings: { enabled: Boolean(data.booking_enabled), minutes: Number(data.booking_minutes) || 60, notice_hours: Number(data.booking_notice_hours) || 0, days: Number(data.booking_days) || 14, hours: hours.length ? hours : fallback.hours }
  };
}
