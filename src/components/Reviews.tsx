import { Check, EyeOff, Star } from "lucide-react";
import { Card, EmptyNote, Pill, SectionTitle } from "@/components/ui";
import { ConfirmSubmit, SubmitButton } from "@/components/forms";
import { moderateReview } from "@/lib/actions/reviews";
import type { PublicReviews, Review } from "@/lib/data/reviews";
import { formatDate } from "@/lib/time";
import type { T } from "@/lib/i18n/core";

export function Stars({ value, size = "h-4 w-4", label }: { value: number; size?: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-0.5" role="img" aria-label={label}>
      {[1, 2, 3, 4, 5].map(n => <Star key={n} className={`${size} ${n <= Math.round(value) ? "text-[#f5a623]" : "text-[#d9d3dc]"}`} fill="currentColor" />)}
    </span>
  );
}

/** The teacher's list of reviews on "Pagina mea publică": approve, hide or delete (migration 0039). */
export function TeacherReviews({ reviews, ready, tz, t }: { reviews: Review[]; ready: boolean; tz: string; t: T; demo?: boolean }) {
  const pending = reviews.filter(r => r.status === "pending").length;
  return (
    <section id="recenzii" className="mt-8 scroll-mt-6">
      <SectionTitle action={pending > 0 && <Pill tone="amber">{t.n("{n} de aprobat|{n} de aprobat|{n} de aprobat", pending)}</Pill>}>{t("Recenzii")}</SectionTitle>
      {!ready ? (
        <div className="rounded-card border border-[#f3dfb3] bg-[#fff8e8] p-4 text-[12px] text-[#7a5410]">{t("Recenziile nu sunt activate încă. Aplică supabase/migrations/0039_corrections_topics_reviews.sql în Supabase SQL Editor.")}</div>
      ) : reviews.length === 0 ? (
        <EmptyNote>{t("Părinții și elevii pot lăsa o recenzie din portalul lor. Apare pe pagina ta doar după ce o aprobi.")}</EmptyNote>
      ) : (
        <div className="space-y-3">
          {reviews.map(r => (
            <Card key={r.id} className="p-5">
              <div className="flex flex-wrap items-center gap-3">
                <Stars value={r.rating} label={t.n("{n} stea|{n} stele|{n} de stele", r.rating)} />
                <span className="min-w-0 flex-1 truncate text-[13px] font-extrabold">{r.author_name}</span>
                <span className="text-[11px] text-muted">{formatDate(r.updated_at, tz, t.locale)}</span>
                <Pill tone={r.status === "approved" ? "green" : r.status === "pending" ? "amber" : "gray"}>{r.status === "approved" ? t("Publicată") : r.status === "pending" ? t("De aprobat") : t("Ascunsă")}</Pill>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-[13px] leading-relaxed text-ink">{r.body}</p>
              {(
                <div className="mt-4 flex flex-wrap items-center gap-2">
                  {r.status !== "approved" && (
                    <form action={moderateReview}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="do" value="approved" />
                      <SubmitButton className="inline-flex items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-[12px] font-bold text-white hover:bg-primary-2"><Check className="h-3.5 w-3.5" /> {t("Aprobă și publică")}</SubmitButton>
                    </form>
                  )}
                  {r.status !== "hidden" && (
                    <form action={moderateReview}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="do" value="hidden" />
                      <SubmitButton className="tf-btn-ghost py-2 text-[12px]"><EyeOff className="h-3.5 w-3.5" /> {t("Ascunde")}</SubmitButton>
                    </form>
                  )}
                  <form action={moderateReview}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="do" value="delete" /><ConfirmSubmit label={t("Șterge")} /></form>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}

/** Approved reviews on the public page. */
export function PublicReviewList({ data, t, locale }: { data: PublicReviews; t: T; locale: string }) {
  return (
    <section id="recenzii">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h2 className="text-[17px] font-extrabold">{t("Ce spun părinții și elevii")}</h2>
        {data.average != null && (
          <span className="inline-flex items-center gap-2 rounded-full bg-[#fff4de] px-3 py-1 text-[12px] font-extrabold text-[#a2660a]">
            <Stars value={data.average} size="h-3.5 w-3.5" label={t("Nota medie {n} din 5", { n: data.average.toLocaleString(locale) })} />
            {data.average.toLocaleString(locale, { minimumFractionDigits: 1 })} · {t.n("{n} recenzie|{n} recenzii|{n} de recenzii", data.count)}
          </span>
        )}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {data.items.map((r, i) => (
          <Card key={i} className="flex flex-col p-5">
            <Stars value={r.rating} label={t.n("{n} stea|{n} stele|{n} de stele", r.rating)} />
            <p className="mt-3 flex-1 whitespace-pre-line text-[13px] leading-relaxed text-ink">„{r.body}”</p>
            <p className="mt-3 text-[12px] font-extrabold">{r.name} <span className="font-semibold text-muted">· {new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(new Date(r.created_at))}</span></p>
          </Card>
        ))}
      </div>
    </section>
  );
}
