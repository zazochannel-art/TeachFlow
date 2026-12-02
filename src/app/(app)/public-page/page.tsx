import Link from "next/link";
import { headers } from "next/headers";
import { CalendarClock, ExternalLink, Globe, Inbox, Mail, Phone, X } from "lucide-react";
import { Card, DemoNotice, EmptyState, Field, PageHeader, Pill, SectionTitle, Tabs } from "@/components/ui";
import { ActionForm, ConfirmSubmit, SubmitButton } from "@/components/forms";
import { CopyLink } from "@/components/CopyLink";
import { loadWorkspace } from "@/lib/data/workspace";
import { loadTeacherExtras } from "@/lib/data/teacher-extras";
import { loadBookingSettings, loadSignupRequests } from "@/lib/data/public-page";
import { BOOKING_LENGTHS, WEEKDAYS, minutesToHm } from "@/lib/booking";
import { acceptSignup, declineSignup, deleteSignup, saveBooking, savePublicPage } from "@/lib/actions/public-page";
import { suggestSlug } from "@/lib/slug";
import { addDays, formatDate, formatShortDay, formatTime } from "@/lib/time";
import { getT } from "@/lib/i18n/server";
import { loadTeacherReviews } from "@/lib/data/reviews";
import { TeacherReviews } from "@/components/Reviews";

type Params = { status?: string };

/** The teacher's public page settings and the sign-up requests it brings in (migration 0015). */
export default async function PublicPageSettings({ searchParams }: { searchParams: Promise<Params> }) {
  const [ws, t, extras, req, sp, h, booking] = await Promise.all([loadWorkspace(), getT(), loadTeacherExtras(), loadSignupRequests(), searchParams, headers(), loadBookingSettings()]);
  const demo = ws.mode === "demo";
  const origin = process.env.APP_URL?.replace(/\/$/, "") || `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host") ?? "teachflow.app"}`;

  if (!demo && (!extras || !req.ready)) {
    return (
      <div>
        <PageHeader title={t("Pagina mea publică")} />
        <div className="rounded-card border border-[#f3dfb3] bg-[#fff8e8] p-4 text-[12px] text-[#7a5410]">{t("Pagina publică nu este activată încă. Aplică supabase/migrations/0015_gamification_invoices_public_page.sql în Supabase SQL Editor.")}</div>
      </div>
    );
  }

  const slug = extras?.public_slug || (demo ? "demo" : suggestSlug(ws.profile?.full_name || ws.email?.split("@")[0] || ""));
  const url = `${origin}/p/${slug}`;
  const live = demo || Boolean(extras?.public_enabled && extras.public_slug);
  const courses = ws.courses.filter(c => c.is_active);
  const course = new Map(ws.courses.map(c => [c.id, c.title]));
  const filter = sp.status === "all" ? "all" : "new";
  const requests = req.requests.filter(r => filter === "all" || r.status === "new");
  const fresh = req.requests.filter(r => r.status === "new").length;
  const reviews = await loadTeacherReviews(ws.userId, demo);

  return (
    <div>
      <PageHeader title={t("Pagina mea publică")} subtitle={t("O pagină cu tine și cursurile tale, cu formular de înscriere. Trimite linkul părinților sau pune-l pe Facebook și Instagram.")}
        action={live && <a href={demo ? "/p/demo" : `/p/${slug}`} target="_blank" rel="noopener noreferrer" className="tf-btn"><ExternalLink className="h-4 w-4" /> {t("Deschide pagina")}</a>} />

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_420px]">
        <section className="min-w-0">
          <SectionTitle>{t("Cereri de înscriere")}</SectionTitle>
          <Tabs active={filter} items={[
            { key: "new", label: t("Noi"), href: "/public-page", count: fresh },
            { key: "all", label: t("Toate"), href: "/public-page?status=all", count: req.requests.length }
          ]} />
          {requests.length === 0 ? (
            <EmptyState icon={Inbox} title={t("Nicio cerere nouă")} text={live ? t("Când cineva completează formularul de pe pagina ta, cererea apare aici și primești o notificare.") : t("Activează pagina și trimite linkul. Cererile vor apărea aici.")} />
          ) : (
            <div className="space-y-3">
              {requests.map(r => (
                <Card key={r.id} className="p-5">
                  <div className="flex flex-wrap items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-[14px] font-extrabold">{r.student_name ? t("{child} (părinte: {parent})", { child: r.student_name, parent: r.name }) : r.name}</p>
                      <p className="text-[11px] text-muted">{[r.course_id ? course.get(r.course_id) ?? t("curs șters") : t("fără curs ales"), `${formatDate(r.created_at, ws.timezone, t.locale)}, ${formatTime(r.created_at, ws.timezone, t.locale)}`].join(" · ")}</p>
                    </div>
                    <Pill tone={r.status === "new" ? "blue" : r.status === "accepted" ? "green" : "gray"}>{r.status === "new" ? t("Nouă") : r.status === "accepted" ? t("Adăugat ca elev") : t("Respinsă")}</Pill>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[12px]">
                    {r.phone && <a href={`tel:${r.phone.replace(/[^0-9+]/g, "")}`} className="inline-flex items-center gap-1.5 font-bold text-primary"><Phone className="h-3.5 w-3.5" />{r.phone}</a>}
                    {r.email && <a href={`mailto:${r.email}`} className="inline-flex items-center gap-1.5 font-bold text-primary"><Mail className="h-3.5 w-3.5" />{r.email}</a>}
                  </div>
                  {r.requested_start && (
                    <p className={`mt-3 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-bold ${r.status === "new" ? "bg-tint text-primary-2" : "bg-soft text-muted"}`}>
                      <CalendarClock className="h-3.5 w-3.5" />
                      {t("Ora dorită: {when}", { when: `${formatDate(r.requested_start, ws.timezone, t.locale)}, ${formatTime(r.requested_start, ws.timezone, t.locale)}` })}
                      {r.status === "accepted" && r.lesson_id ? ` · ${t("în calendar")}` : ""}
                    </p>
                  )}
                  {r.message && <p className="mt-3 whitespace-pre-wrap rounded-xl bg-soft px-3 py-2 text-[12px]">{r.message}</p>}
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    {r.status !== "accepted" && (
                      <ActionForm action={acceptSignup} demo={demo} submitLabel={r.requested_start && r.status === "new" ? t("Acceptă și programează") : t("Adaugă ca elev")} className="flex flex-wrap items-center gap-2">
                        <input type="hidden" name="id" value={r.id} />
                      </ActionForm>
                    )}
                    {r.status === "accepted" && r.student_id && <Link href={`/students?edit=${r.student_id}`} className="tf-btn-ghost py-2 text-[12px]">{t("Deschide fișa elevului")}</Link>}
                    {r.status === "new" && <form action={declineSignup}><input type="hidden" name="id" value={r.id} /><SubmitButton className="tf-btn-ghost py-2 text-[12px]"><X className="h-3.5 w-3.5" /> {t("Respinge")}</SubmitButton></form>}
                    {r.status !== "new" && <form action={deleteSignup}><input type="hidden" name="id" value={r.id} /><ConfirmSubmit label={t("Șterge")} /></form>}
                  </div>
                </Card>
              ))}
            </div>
          )}
          <TeacherReviews reviews={reviews.reviews} ready={reviews.ready} tz={ws.timezone} t={t} demo={demo} />
        </section>

        <section>
          <SectionTitle>{t("Setările paginii")}</SectionTitle>
          <Card className="p-6">
            {live && (
              <div className="mb-5 rounded-2xl bg-tint p-4">
                <p className="mb-2 flex items-center gap-2 text-[12px] font-extrabold text-primary-2"><Globe className="h-4 w-4" /> {t("Pagina ta este publică")}</p>
                <CopyLink url={demo ? `${origin}/p/demo` : url} />
              </div>
            )}
            <ActionForm action={savePublicPage} demo={demo} className="flex flex-col gap-4">
              <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-soft p-4">
                <input type="checkbox" name="public_enabled" defaultChecked={demo || extras?.public_enabled} className="mt-0.5 h-4 w-4 accent-primary" />
                <span>
                  <span className="block text-[13px] font-bold text-ink">{t("Pagina este publică")}</span>
                  <span className="mt-0.5 block text-[12px] text-muted">{t("Oricine are linkul o poate vedea. Debifează ca s-o ascunzi.")}</span>
                </span>
              </label>
              <Field label={t("Adresa paginii")} htmlFor="public_slug">
                <div className="flex items-center gap-1 rounded-[12px] border border-line bg-white pl-3 text-[13px] focus-within:border-primary">
                  <span className="shrink-0 text-muted">/p/</span>
                  <input id="public_slug" name="public_slug" required minLength={3} maxLength={40} pattern="[a-z0-9]+(-[a-z0-9]+)*" defaultValue={slug} className="min-w-0 flex-1 bg-transparent py-[11px] pr-3 outline-none" />
                </div>
              </Field>
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
                <Field label={t("Oraș (opțional)")} htmlFor="public_city"><input id="public_city" name="public_city" maxLength={80} defaultValue={extras?.public_city ?? ""} placeholder={t("ex. Chișinău sau online")} className="tf-input" /></Field>
                <Field label={t("Telefon afișat (opțional)")} htmlFor="public_phone"><input id="public_phone" name="public_phone" maxLength={40} defaultValue={extras?.public_phone ?? ""} placeholder="+373 …" className="tf-input" /></Field>
              </div>
              <label className="flex cursor-pointer items-center gap-3 text-[13px]">
                <input type="checkbox" name="public_prices" defaultChecked={demo || (extras?.public_prices ?? true)} className="h-4 w-4 accent-primary" /> {t("Arată prețurile cursurilor")}
              </label>
              {courses.length > 0 && (
                <fieldset className="rounded-2xl border border-line p-4">
                  <legend className="px-1 text-[12px] font-extrabold">{t("Cursuri afișate pe pagină")}</legend>
                  <div className="grid gap-2">
                    {courses.map(c => (
                      <label key={c.id} className="flex cursor-pointer items-center gap-3 text-[13px]">
                        <input type="hidden" name="course_all" value={c.id} />
                        <input type="checkbox" name="course" value={c.id} defaultChecked={demo || req.publicCourses.has(c.id)} className="h-4 w-4 accent-primary" /> {c.title}
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
              <p className="text-[11px] text-muted">{t("Numele, poza, titlul profesional, descrierea și tariful vin din Setări.")} <Link href="/settings" className="font-bold text-primary">{t("Setări")} →</Link></p>
            </ActionForm>
          </Card>

          <div className="mt-8"><SectionTitle>{t("Programare online")}</SectionTitle></div>
          <Card className="p-6">
            {!booking.ready ? (
              <p className="rounded-2xl bg-[#fff8e8] p-4 text-[12px] text-[#7a5410]">{t("Programarea online nu este activată încă. Aplică supabase/migrations/0027_online_booking.sql în Supabase SQL Editor.")}</p>
            ) : (
              <ActionForm action={saveBooking} demo={demo} className="flex flex-col gap-4">
                <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-soft p-4">
                  <input type="checkbox" name="booking_enabled" defaultChecked={booking.settings.enabled} className="mt-0.5 h-4 w-4 accent-primary" />
                  <span>
                    <span className="block text-[13px] font-bold text-ink">{t("Elevii noi își aleg singuri ora")}</span>
                    <span className="mt-0.5 block text-[12px] text-muted">{t("Pe pagina ta apar orele libere. Ora aleasă rămâne rezervată până o accepți sau o respingi.")}</span>
                  </span>
                </label>
                <div className="grid gap-4 sm:grid-cols-3 xl:grid-cols-1">
                  <Field label={t("Durata lecției")} htmlFor="booking_minutes">
                    <select id="booking_minutes" name="booking_minutes" defaultValue={String(booking.settings.minutes)} className="tf-input">
                      {BOOKING_LENGTHS.map(m => <option key={m} value={m}>{t("{n} min", { n: m })}</option>)}
                    </select>
                  </Field>
                  <Field label={t("Cu cât timp înainte")} htmlFor="booking_notice_hours">
                    <select id="booking_notice_hours" name="booking_notice_hours" defaultValue={String(booking.settings.notice_hours)} className="tf-input">
                      {[0, 2, 6, 12, 24, 48, 72].map(h => <option key={h} value={h}>{h === 0 ? t("oricând") : t.n("{n} oră|{n} ore|{n} de ore", h)}</option>)}
                    </select>
                  </Field>
                  <Field label={t("Cât de departe")} htmlFor="booking_days">
                    <select id="booking_days" name="booking_days" defaultValue={String(booking.settings.days)} className="tf-input">
                      {[7, 14, 21, 30, 60].map(d => <option key={d} value={d}>{t.n("{n} zi|{n} zile|{n} de zile", d)}</option>)}
                    </select>
                  </Field>
                </div>
                <fieldset className="rounded-2xl border border-line p-4">
                  <legend className="px-1 text-[12px] font-extrabold">{t("Orele în care primești lecții")}</legend>
                  <div className="grid gap-2">
                    {WEEKDAYS.map(d => {
                      const w = booking.settings.hours.find(x => x.d === d);
                      // 2026-11-30 is a Monday: d - 1 days later is the weekday d.
                      const name = formatShortDay(addDays("2026-11-30", d - 1), t.locale).weekday;
                      return (
                        <div key={d} className="flex flex-wrap items-center gap-3 text-[13px]">
                          <label className="flex w-24 cursor-pointer items-center gap-2 font-bold">
                            <input type="checkbox" name={`day_${d}`} defaultChecked={Boolean(w)} className="h-4 w-4 accent-primary" /> {name}
                          </label>
                          <input type="time" name={`from_${d}`} step={900} defaultValue={minutesToHm(w?.s ?? 900)} aria-label={t("De la")} className="tf-input w-[110px] py-2" />
                          <span className="text-muted">–</span>
                          <input type="time" name={`to_${d}`} step={900} defaultValue={minutesToHm(Math.min(w?.e ?? 1140, 1439))} aria-label={t("Până la")} className="tf-input w-[110px] py-2" />
                        </div>
                      );
                    })}
                  </div>
                </fieldset>
                <p className="text-[11px] text-muted">{t("Orele sunt după fusul tău orar ({tz}). Lecțiile din calendar ocupă automat orele lor.", { tz: ws.timezone })}</p>
              </ActionForm>
            )}
          </Card>
        </section>
      </div>
      {demo && <DemoNotice />}
    </div>
  );
}
