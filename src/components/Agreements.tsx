"use client";

import { useActionState } from "react";
import { BadgeCheck, FileSignature } from "lucide-react";
import { acceptAgreement } from "@/lib/actions/agreements";
import type { FormState } from "@/lib/actions/common";
import type { MyAgreement } from "@/lib/agreements";
import { useT } from "@/lib/i18n/client";

/** The three parts of an agreement, as the teacher wrote them. */
export function AgreementText({ rules, price_terms, cancellation }: { rules: string; price_terms: string; cancellation: string }) {
  const t = useT();
  const parts = [[t("Reguli"), rules], [t("Preț și plată"), price_terms], [t("Anulări și mutări"), cancellation]].filter(([, v]) => v.trim());
  return (
    <div className="grid gap-3">
      {parts.map(([label, text]) => (
        <section key={label}>
          <h4 className="mb-1 text-[10px] font-extrabold uppercase tracking-wider text-muted">{label}</h4>
          <p className="whitespace-pre-line text-[12.5px] leading-relaxed text-ink">{text}</p>
        </section>
      ))}
    </div>
  );
}

function AcceptForm({ a, demo }: { a: MyAgreement; demo: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState<FormState, FormData>(acceptAgreement, {});
  if (state.ok) return <p role="status" className="flex items-center gap-2 rounded-xl bg-[#e7f7ef] px-3 py-2 text-[12px] font-bold text-[#1b8a5a]"><BadgeCheck className="h-4 w-4" /> {t(state.ok)}</p>;
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="student_id" value={a.student_id} />
      <input type="hidden" name="template_id" value={a.template_id} />
      <input type="hidden" name="version" value={a.version} />
      <label className="flex cursor-pointer items-start gap-2.5 text-[12px] font-semibold text-ink">
        <input type="checkbox" name="agree" required className="mt-0.5 h-4 w-4 shrink-0 accent-primary" />
        <span>{t("Am citit acordul și sunt de acord cu regulile, prețul și condițiile de anulare.")}</span>
      </label>
      {state.error && <p role="alert" className="text-[12px] font-semibold text-[#c03a3a]">{t(state.error)}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button className="tf-btn" disabled={pending || demo}><FileSignature className="h-4 w-4" /> {pending ? t("Se salvează…") : t("Accept acordul")}</button>
        {demo && <span className="text-[11px] text-muted">{t("Indisponibil în modul demonstrativ.")}</span>}
      </div>
      <p className="text-[10.5px] text-muted">{t("Profesorul vede cine a acceptat, data și ora. Dacă textul se schimbă, ți-l arătăm din nou.")}</p>
    </form>
  );
}

/**
 * Agreements in the parent / student portal (migration 0040). With `pendingOnly`, only the ones
 * still to accept (the home page); otherwise all, with the date each one was accepted (profile).
 */
export function PortalAgreements({ rows, demo = false, pendingOnly = false, timezone }: {
  rows: MyAgreement[]; demo?: boolean; pendingOnly?: boolean; timezone: string;
}) {
  const t = useT();
  const list = pendingOnly ? rows.filter(r => !r.accepted_at) : rows;
  if (list.length === 0) return null;
  const several = new Set(rows.map(r => r.student_id)).size > 1;
  const when = (iso: string) => new Intl.DateTimeFormat(t.locale, { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: timezone }).format(new Date(iso));

  return (
    <div className="mb-6 grid gap-4">
      {list.map(a => (
        <div key={`${a.student_id}|${a.template_id}`} className={`rounded-card border bg-white p-5 ${a.accepted_at ? "border-line/70" : "border-primary/40 shadow-card"}`}>
          <div className="mb-3 flex flex-wrap items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-tint text-primary"><FileSignature className="h-5 w-5" /></span>
            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-primary-2">
                {a.accepted_at ? t("Acord acceptat") : t("Acord de acceptat")}
              </div>
              <h3 className="text-[15px] font-display font-bold text-ink">{a.title}</h3>
              <p className="text-[11.5px] text-muted">
                {[a.teacher_name, a.course_title, several || pendingOnly ? t("pentru {name}", { name: a.student_name }) : null].filter(Boolean).join(" · ")}
              </p>
            </div>
          </div>
          {a.accepted_at ? (
            <details className="group">
              <summary className="cursor-pointer text-[12px] font-bold text-primary-2">
                <BadgeCheck className="mr-1 inline h-4 w-4 text-[#1b8a5a]" />
                {t("Acceptat de {name} pe {date}", { name: a.accepted_name || "—", date: when(a.accepted_at) })}
              </summary>
              <div className="mt-3"><AgreementText {...a} /></div>
            </details>
          ) : (
            <>
              <div className="tf-scroll mb-4 max-h-[340px] overflow-y-auto rounded-xl bg-soft p-4"><AgreementText {...a} /></div>
              <AcceptForm a={a} demo={demo} />
            </>
          )}
        </div>
      ))}
    </div>
  );
}
