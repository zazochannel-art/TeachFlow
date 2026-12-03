"use server";

import { after } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { pushConfigured, pushToUsers, serviceClient, clip } from "@/lib/push/server";
import { sendEmail } from "@/lib/reminders/email";
import { isLang } from "@/lib/i18n/core";
import { makeT } from "@/lib/i18n/dicts";
import { getT } from "@/lib/i18n/server";
import { SLUG_RE } from "@/lib/slug";
import { clientIp } from "@/lib/rate-limit";
import { hashIp, turnstileEnabled, verifyTurnstile } from "@/lib/security/turnstile";
import { DEFAULT_TZ, formatDate, formatTime } from "@/lib/time";
import { hoursFromForm, BOOKING_LENGTHS } from "@/lib/booking";
import { DEMO_STATE, type FormState, optText, parseForm, refresh, teacherCtx, dbError } from "./common";

// Public teacher page (migration 0015): the teacher's settings, the visitors' sign-up form and
// the teacher's handling of the requests.

const pageSchema = z.object({
  public_slug: z.string().trim().toLowerCase().min(3, "Adresa paginii are cel puțin 3 caractere.").max(40).refine(v => SLUG_RE.test(v), "Adresa poate avea doar litere mici fără diacritice, cifre și cratime (ex. ana-popescu)."),
  public_enabled: z.literal("on").optional(),
  public_prices: z.literal("on").optional(),
  public_city: optText(80),
  public_phone: optText(40)
});

export async function savePublicPage(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await teacherCtx();
  if (!ctx) return DEMO_STATE;
  const parsed = parseForm(pageSchema, formData);
  if ("error" in parsed) return parsed;
  const v = parsed.data;
  const { error } = await ctx.supabase.from("teacher_profiles").update({
    public_slug: v.public_slug, public_enabled: v.public_enabled === "on", public_prices: v.public_prices === "on",
    public_city: v.public_city, public_phone: v.public_phone
  }).eq("user_id", ctx.userId);
  if (error) {
    if (/public_slug_idx|duplicate key/.test(error.message)) return { error: "Adresa aceasta este deja folosită de alt profesor. Alege alta." };
    if (/public_/.test(error.message)) return { error: "Pagina publică nu este activată încă (lipsește migrarea 0015)." };
    return { error: dbError(error) };
  }
  // Courses shown on the page: the checked ones among the teacher's courses.
  const shown = new Set(formData.getAll("course").map(String));
  const all = formData.getAll("course_all").map(String);
  if (all.length) {
    const on = all.filter(id => shown.has(id));
    const off = all.filter(id => !shown.has(id));
    await Promise.all([
      on.length ? ctx.supabase.from("courses").update({ is_public: true }).in("id", on).eq("teacher_id", ctx.userId) : null,
      off.length ? ctx.supabase.from("courses").update({ is_public: false }).in("id", off).eq("teacher_id", ctx.userId) : null
    ]);
  }
  refresh();
  return { ok: "Pagina publică a fost salvată." };
}

const signupSchema = z.object({
  slug: z.string().trim().min(1).max(40),
  name: z.string().trim().min(2, "Scrie numele tău.").max(120),
  student_name: optText(120),
  email: z.string().trim().max(200).optional().transform(v => (v ? v : null)).refine(v => !v || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v), "Email invalid."),
  phone: z.string().trim().max(40).optional().transform(v => (v ? v : null)).refine(v => !v || /^[0-9+() .-]{6,40}$/.test(v), "Telefon invalid."),
  course_id: z.string().trim().optional().transform(v => (v && /^[0-9a-f-]{36}$/i.test(v) ? v : null)),
  message: optText(1000),
  start: z.string().trim().optional().transform(v => (v && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null)),
  website: z.string().optional()
}).refine(v => v.email || v.phone, { message: "Lasă un email sau un număr de telefon, ca profesorul să te poată contacta." });

const SIGNUP_ERRORS: Record<string, string> = {
  page_not_found: "Pagina nu mai este disponibilă.",
  too_many: "Ai trimis deja câteva cereri. Profesorul te va contacta în curând.",
  invalid_course: "Cursul ales nu mai este disponibil.",
  invalid_email: "Email invalid.",
  invalid_phone: "Telefon invalid.",
  contact_required: "Lasă un email sau un număr de telefon, ca profesorul să te poată contacta.",
  invalid_name: "Scrie numele tău.",
  slot_taken: "Ora aleasă tocmai a fost ocupată. Alege alta.",
  booking_off: "Programarea online nu mai este disponibilă. Trimite cererea fără oră."
};

/** A visitor of /p/<slug> asks to join (no account needed). */
export async function publicSignup(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = parseForm(signupSchema, formData);
  if ("error" in parsed) return parsed;
  const v = parsed.data;
  // Honeypot: people never see this field, bots fill it in. Pretend it worked.
  if (v.website) return { ok: "sent" };
  const hdrs = await headers();
  const ip = clientIp(hdrs);
  if (turnstileEnabled() && !(await verifyTurnstile(String(formData.get("cf-turnstile-response") ?? ""), ip))) {
    return { error: "Confirmă că nu ești robot și trimite din nou." };
  }
  // Migration 0026: only the server may call public_signup (with the visitor's hashed address).
  // Without the secret key (local/demo) or before 0026 is applied, fall back to the old call.
  const args = { p_slug: v.slug, p_name: v.name, p_email: v.email, p_phone: v.phone, p_course_id: v.course_id, p_student_name: v.student_name, p_message: v.message };
  const db = serviceClient() ?? await createClient();
  if (!db) return { ok: "sent" };
  // Migration 0027 adds the chosen time (p_start); a request without a time works with older versions.
  let { data: teacherId, error } = await db.rpc("public_signup", { ...args, p_ip_hash: hashIp(ip), ...(v.start ? { p_start: v.start } : {}) });
  if (error && v.start && error.code === "PGRST202") return { error: "Programarea online nu mai este disponibilă. Trimite cererea fără oră." };
  if (error && (error.code === "PGRST202" || /p_ip_hash/.test(error.message))) {
    ({ data: teacherId, error } = await db.rpc("public_signup", args));
  }
  if (error) {
    const code = Object.keys(SIGNUP_ERRORS).find(k => error.message.includes(k));
    return { error: code ? SIGNUP_ERRORS[code] : "Cererea nu a putut fi trimisă. Încearcă din nou." };
  }
  if (typeof teacherId === "string") notifyTeacher(teacherId, v, hdrs.get("origin"));
  return { ok: "sent" };
}

const when = (iso: string, tz: string, locale: string) => `${formatDate(iso, tz, locale)}, ${formatTime(iso, tz, locale)}`;

/** Push and e-mail to the teacher about a new request, after the response is sent. */
function notifyTeacher(teacherId: string, v: { name: string; student_name: string | null; course_id: string | null; email: string | null; phone: string | null; message: string | null; start: string | null }, origin: string | null) {
  const db = serviceClient();
  if (!db) return;
  const job = async () => {
    const course = v.course_id ? (await db.from("courses").select("title").eq("id", v.course_id).maybeSingle()).data?.title : null;
    const tz = v.start ? ((await db.from("profiles").select("timezone").eq("id", teacherId).maybeSingle()).data?.timezone as string | undefined) || DEFAULT_TZ : DEFAULT_TZ;
    const who = v.student_name ? `${v.name} (${v.student_name})` : v.name;
    if (pushConfigured()) {
      await pushToUsers(db, [teacherId], t => ({
        title: v.start ? t("Lecție nouă programată online") : t("Cerere nouă de înscriere"),
        body: clip([who, v.start ? when(v.start, tz, t.locale) : null, course].filter(Boolean).join(" · ")), url: "/public-page", tag: "signup"
      }));
    }
    const apiKey = process.env.RESEND_API_KEY, from = process.env.REMINDER_FROM;
    if (!apiKey || !from) return;
    const [{ data: u }, { data: prof }] = await Promise.all([db.auth.admin.getUserById(teacherId), db.from("profiles").select("preferred_language").eq("id", teacherId).maybeSingle()]);
    const to = u.user?.email;
    if (!to) return;
    const t = makeT(isLang(prof?.preferred_language) ? prof.preferred_language : "ro");
    const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
    const rows = [
      [t("Nume"), who], ...(v.start ? [[t("Ora dorită"), `${when(v.start, tz, t.locale)} (${tz})`]] : []), [t("Curs"), course ?? "—"], [t("Email"), v.email ?? "—"], [t("Telefon"), v.phone ?? "—"], [t("Mesaj"), v.message ?? "—"]
    ];
    const appUrl = (process.env.APP_URL || origin || "").replace(/\/$/, "");
    await sendEmail({
      to, replyTo: v.email ?? undefined,
      subject: t("Cerere nouă de înscriere: {name}", { name: who }),
      html: `<!doctype html><body style="font-family:Arial,sans-serif;color:#1d1b4b;background:#f1f2ff;padding:24px"><div style="max-width:560px;margin:0 auto;background:#fff;border-radius:20px;padding:28px">
<p style="font-size:18px;font-weight:bold;margin:0 0 14px">${esc(t("Cerere nouă de înscriere"))}</p>
<table style="font-size:14px;line-height:1.6">${rows.map(([a, b]) => `<tr><td style="color:#6b6f93;padding-right:14px;vertical-align:top">${esc(a)}</td><td>${esc(b)}</td></tr>`).join("")}</table>
${appUrl ? `<p style="margin-top:18px"><a href="${esc(appUrl)}/public-page" style="color:#5269e8;font-weight:bold">${esc(t("Deschide în TeachFlow"))}</a></p>` : ""}</div></body>`,
      text: [t("Cerere nouă de înscriere"), ...rows.map(([a, b]) => `${a}: ${b}`), ...(appUrl ? [`${appUrl}/public-page`] : [])].join("\n")
    }, { apiKey, from });
  };
  const run = () => job().catch(e => console.error("signup notify failed", e instanceof Error ? e.message : e));
  try { after(run); } catch { void run(); }
}

/** Turns a request into a student (and enrolls them in the chosen course). */
export async function acceptSignup(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await teacherCtx();
  if (!ctx) return DEMO_STATE;
  const id = String(formData.get("id") ?? "");
  const cols = "id, name, student_name, email, phone, message, course_id, status";
  let { data: r } = await ctx.supabase.from("signup_requests").select(`${cols}, requested_start, requested_end`).eq("id", id).eq("teacher_id", ctx.userId).maybeSingle();
  // Before migration 0027 there is no requested time.
  if (!r) ({ data: r } = await ctx.supabase.from("signup_requests").select(cols).eq("id", id).eq("teacher_id", ctx.userId).maybeSingle());
  if (!r) return { error: "Cererea nu a fost găsită." };
  if (r.status === "accepted") return { ok: "Elevul a fost deja adăugat." };

  const child = Boolean(r.student_name);
  const fields: Record<string, unknown> = {
    teacher_id: ctx.userId,
    full_name: child ? r.student_name : r.name,
    email: child ? null : r.email,
    phone: child ? null : r.phone,
    notes: r.message ? r.message.slice(0, 1000) : null
  };
  if (child) Object.assign(fields, { parent_name: r.name, parent_email: r.email, parent_phone: r.phone });
  let ins = await ctx.supabase.from("students").insert(fields).select("id").single();
  // Before migration 0012 the parent fields do not exist: keep the parent contact in the notes.
  if (ins.error && child && /parent_/.test(ins.error.message)) {
    ins = await ctx.supabase.from("students").insert({ teacher_id: ctx.userId, full_name: r.student_name, notes: [`${r.name}: ${[r.email, r.phone].filter(Boolean).join(", ")}`, r.message].filter(Boolean).join("\n").slice(0, 1000) }).select("id").single();
  }
  if (ins.error) {
    return { error: dbError(ins.error) };
  }
  if (r.course_id) await ctx.supabase.from("course_enrollments").insert({ teacher_id: ctx.userId, course_id: r.course_id, student_id: ins.data.id });
  // A booked time becomes an individual lesson with the new student.
  const req = r as { requested_start?: string | null; requested_end?: string | null };
  let lessonId: string | null = null;
  if (req.requested_start && req.requested_end && new Date(req.requested_end) > new Date()) {
    const t = await getT();
    const courseTitle = r.course_id ? (await ctx.supabase.from("courses").select("title").eq("id", r.course_id).maybeSingle()).data?.title : null;
    const lesson = await ctx.supabase.from("lessons").insert({
      teacher_id: ctx.userId, student_id: ins.data.id, title: courseTitle ? `${courseTitle} · ${t("Prima lecție")}` : t("Prima lecție"),
      starts_at: req.requested_start, ends_at: req.requested_end
    }).select("id").single();
    lessonId = lesson.data?.id ?? null;
  }
  await ctx.supabase.from("signup_requests").update({ status: "accepted", student_id: ins.data.id, ...(lessonId ? { lesson_id: lessonId } : {}) }).eq("id", r.id).eq("teacher_id", ctx.userId);
  refresh();
  return { ok: lessonId ? "Elevul a fost adăugat, iar lecția este în calendar." : "Elevul a fost adăugat. Îl găsești în pagina Elevi." };
}

export async function declineSignup(formData: FormData) {
  const ctx = await teacherCtx();
  const id = String(formData.get("id") ?? "");
  if (!ctx || !id) return;
  await ctx.supabase.from("signup_requests").update({ status: "declined" }).eq("id", id).eq("teacher_id", ctx.userId).eq("status", "new");
  refresh();
}

export async function deleteSignup(formData: FormData) {
  const ctx = await teacherCtx();
  const id = String(formData.get("id") ?? "");
  if (!ctx || !id) return;
  await ctx.supabase.from("signup_requests").delete().eq("id", id).eq("teacher_id", ctx.userId);
  refresh();
}

const bookingSchema = z.object({
  booking_enabled: z.literal("on").optional(),
  booking_minutes: z.coerce.number().int().refine(v => (BOOKING_LENGTHS as readonly number[]).includes(v), "Alege durata lecției."),
  booking_notice_hours: z.coerce.number().int().min(0).max(336),
  booking_days: z.coerce.number().int().min(1).max(60)
});

/** Online booking settings of the public page (migration 0027). */
export async function saveBooking(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await teacherCtx();
  if (!ctx) return DEMO_STATE;
  const parsed = parseForm(bookingSchema, formData);
  if ("error" in parsed) return parsed;
  const hours = hoursFromForm(name => { const v = formData.get(name); return typeof v === "string" ? v : null; });
  if ("error" in hours) return hours;
  const on = parsed.data.booking_enabled === "on";
  if (on && !hours.hours.length) return { error: "Bifează cel puțin o zi în care primești lecții." };
  const { error } = await ctx.supabase.from("teacher_profiles").update({
    booking_enabled: on, booking_minutes: parsed.data.booking_minutes, booking_notice_hours: parsed.data.booking_notice_hours,
    booking_days: parsed.data.booking_days, booking_hours: hours.hours
  }).eq("user_id", ctx.userId);
  if (error) return { error: /booking_/.test(error.message) ? "Programarea online nu este activată încă (lipsește migrarea 0027)." : dbError(error) };
  refresh();
  return { ok: on ? "Programarea online este activă." : "Programarea online este oprită." };
}
