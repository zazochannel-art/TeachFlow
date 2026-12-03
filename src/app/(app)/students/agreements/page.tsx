import Link from "next/link";
import { ArrowLeft, FileSignature, Plus } from "lucide-react";
import { Avatar, Card, DemoNotice, EmptyState, Field, PageHeader, Panel, Pill, SectionTitle } from "@/components/ui";
import { ActionForm, ConfirmSubmit } from "@/components/forms";
import { AgreementText } from "@/components/Agreements";
import { loadWorkspace } from "@/lib/data/workspace";
import { loadTeacherAgreements } from "@/lib/data/agreements";
import { deleteAgreement, saveAgreement } from "@/lib/actions/agreements";
import { agreementState, agreementsFor, stateLabel, type AgreementState, type AgreementTemplate } from "@/lib/agreements";
import { createClient } from "@/lib/supabase/server";
import { getT } from "@/lib/i18n/server";
import type { T } from "@/lib/i18n/core";

const TONE: Record<AgreementState, "green" | "amber" | "red" | "gray"> = { signed: "green", outdated: "amber", pending: "red", none: "gray" };
const ORDER: Record<AgreementState, number> = { pending: 0, outdated: 1, signed: 2, none: 3 };

/** A model text the teacher starts from (they change it before saving). */
function suggestion(t: T) {
  return {
    title: t("Acord pentru lecții"),
    rules: t("• Elevul vine la lecții pregătit și își face temele.\n• Lecțiile încep la ora stabilită; întârzierea nu prelungește lecția.\n• Comunicăm prin mesajele din TeachFlow."),
    price_terms: t("• O lecție costă cât scrie în fișa cursului.\n• Plata se face până la prima lecție din lună."),
    cancellation: t("• O lecție se poate anula sau muta cu cel puțin 24 de ore înainte, fără plată.\n• O lecție anulată mai târziu sau ratată se plătește.\n• Dacă anulez eu, lecția se mută fără cost.")
  };
}

function AgreementForm({ template, courseId, demo, t }: { template?: AgreementTemplate; courseId?: string | null; demo: boolean; t: T }) {
  const v = template ?? suggestion(t);
  const key = template?.id ?? `new-${courseId ?? "general"}`;
  return (
    <ActionForm action={saveAgreement} demo={demo} submitLabel={template ? t("Salvează acordul") : t("Creează acordul")} className="grid gap-4 sm:grid-cols-2"
      extra={template ? <span className="text-[11px] text-muted">{t("Versiunea {n}", { n: template.version })}</span> : undefined}>
      {template && <input type="hidden" name="id" value={template.id} />}
      {!template && courseId && <input type="hidden" name="course_id" value={courseId} />}
      <Field label={t("Titlu")} htmlFor={`title-${key}`} wide><input id={`title-${key}`} name="title" required minLength={2} maxLength={120} defaultValue={v.title} className="tf-input" /></Field>
      <Field label={t("Reguli")} htmlFor={`rules-${key}`} wide><textarea id={`rules-${key}`} name="rules" rows={4} maxLength={6000} defaultValue={v.rules} className="tf-input" /></Field>
      <Field label={t("Preț și plată")} htmlFor={`price-${key}`}><textarea id={`price-${key}`} name="price_terms" rows={5} maxLength={3000} defaultValue={v.price_terms} className="tf-input" /></Field>
      <Field label={t("Anulări și mutări")} htmlFor={`cancel-${key}`}><textarea id={`cancel-${key}`} name="cancellation" rows={5} maxLength={3000} defaultValue={v.cancellation} className="tf-input" /></Field>
      <label className="flex cursor-pointer items-start gap-2.5 text-[12px] font-semibold text-ink sm:col-span-2">
        <input type="checkbox" name="is_active" defaultChecked={template?.is_active ?? true} className="mt-0.5 h-4 w-4 accent-primary" />
        <span>{t("Cere acceptarea acordului")}<span className="block text-[11px] font-normal text-muted">{t("Părinții și elevii îl văd în contul lor până îl acceptă. Dacă schimbi textul, îl acceptă din nou.")}</span></span>
      </label>
    </ActionForm>
  );
}

/**
 * Agreements with parents (migration 0040): the teacher writes the rules, the price and the
 * cancellation policy; parents (or adult students) accept online; this page shows who signed.
 */
export default async function AgreementsPage({ searchParams }: { searchParams: Promise<{ add?: string; view?: string }> }) {
  const [ws, t, sp] = await Promise.all([loadWorkspace(), getT(), searchParams]);
  const demo = ws.mode === "demo";
  const back = <Link href="/students" className="tf-btn-ghost"><ArrowLeft className="h-4 w-4" /> {t("Elevi")}</Link>;
  const { ready, templates, acceptances } = await loadTeacherAgreements(demo);

  if (!ready) {
    return (
      <div>
        <PageHeader title={t("Acorduri cu părinții")} action={back} />
        <div className="rounded-card border border-[#f3dfb3] bg-[#fff8e8] p-4 text-[12px] text-[#7a5410]">{t("Acordurile nu sunt activate încă. Aplică supabase/migrations/0040_parent_agreements.sql în Supabase SQL Editor.")}</div>
      </div>
    );
  }

  const general = templates.find(x => x.course_id === null);
  const courseTitle = new Map(ws.courses.map(c => [c.id, c.title]));
  const perCourse = templates.filter(x => x.course_id !== null);
  const free = ws.courses.filter(c => c.is_active && !perCourse.some(x => x.course_id === c.id));
  const adding = sp.add ? free.find(c => c.id === sp.add) : undefined;

  const students = ws.students.filter(s => s.status === "active").map(s => {
    const required = agreementsFor(s.id, templates, ws.enrollments);
    return { s, required, ...agreementState(required, acceptances, s.id) };
  }).sort((a, b) => ORDER[a.state] - ORDER[b.state] || a.s.full_name.localeCompare(b.s.full_name));
  const needing = students.filter(x => x.state !== "none");
  const signed = needing.filter(x => x.state === "signed").length;
  const when = (iso: string) => new Intl.DateTimeFormat(t.locale, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: ws.timezone }).format(new Date(iso));

  // The exact text someone accepted (a copy kept with the acceptance).
  let viewed: { title: string; rules: string; price_terms: string; cancellation: string; accepted_name: string; accepted_email: string | null; accepted_role: string; accepted_at: string; version: number; student: string } | null = null;
  if (sp.view) {
    const a = acceptances.find(x => x.id === sp.view);
    if (a) {
      const name = ws.students.find(s => s.id === a.student_id)?.full_name ?? "";
      const tpl = templates.find(x => x.id === a.template_id);
      if (demo) viewed = { ...a, title: tpl?.title ?? "", rules: tpl?.rules ?? "", price_terms: tpl?.price_terms ?? "", cancellation: tpl?.cancellation ?? "", student: name };
      else {
        const db = await createClient();
        const { data } = db ? await db.from("agreement_acceptances").select("title, rules, price_terms, cancellation").eq("id", a.id).maybeSingle() : { data: null };
        if (data) viewed = { ...a, ...(data as { title: string; rules: string; price_terms: string; cancellation: string }), student: name };
      }
    }
  }

  return (
    <div>
      <PageHeader title={t("Acorduri cu părinții")} subtitle={t("Scrie o dată regulile, prețul și anulările. Părintele (sau elevul adult) le acceptă online cu un clic, iar tu vezi cine și când a semnat.")} action={back} />

      {viewed && (
        <Panel title={t("Acord semnat · {name}", { name: viewed.student })} closeHref="/students/agreements">
          <p className="mb-4 rounded-xl bg-[#e7f7ef] px-3 py-2 text-[12px] font-bold text-[#1b8a5a]">
            {t("Acceptat de {name} ({role}) pe {date}, versiunea {n}.", { name: viewed.accepted_name || "—", role: viewed.accepted_role === "parent" ? t("părinte") : t("elev"), date: when(viewed.accepted_at), n: viewed.version })}
            {viewed.accepted_email ? ` ${viewed.accepted_email}` : ""}
          </p>
          <h3 className="mb-3 text-[15px] font-display font-bold">{viewed.title}</h3>
          <AgreementText rules={viewed.rules} price_terms={viewed.price_terms} cancellation={viewed.cancellation} />
        </Panel>
      )}

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="min-w-0">
          <SectionTitle>{t("Acordul general")}</SectionTitle>
          <Card className="p-5">
            {!general && <p className="mb-4 rounded-xl bg-soft px-3 py-2 text-[12px] text-muted">{t("Ți-am pregătit un model. Schimbă-l cum vrei și apasă „Creează acordul”.")}</p>}
            <AgreementForm template={general} demo={demo} t={t} />
            {general && <form action={deleteAgreement} className="mt-3"><input type="hidden" name="id" value={general.id} /><ConfirmSubmit label={t("Șterge acordul")} confirm={t("Confirmă ștergerea")} /></form>}
          </Card>

          <div className="mt-8"><SectionTitle>{t("Acorduri pentru un curs")}</SectionTitle></div>
          <p className="-mt-2 mb-3 text-[12px] text-muted">{t("Un curs cu acordul lui îl folosește pe acesta în locul celui general (alt preț, alte reguli pentru grupă).")}</p>
          <div className="grid gap-3">
            {perCourse.map(x => (
              <Card key={x.id} className="p-5">
                <details>
                  <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-[13px] font-extrabold">
                    <span className="min-w-0 flex-1 truncate">{courseTitle.get(x.course_id!) ?? t("Curs")} · <span className="font-semibold text-muted">{x.title}</span></span>
                    {!x.is_active && <Pill tone="gray">{t("Oprit")}</Pill>}
                    <Pill tone="blue">{t("Versiunea {n}", { n: x.version })}</Pill>
                  </summary>
                  <div className="mt-4"><AgreementForm template={x} demo={demo} t={t} /></div>
                  <form action={deleteAgreement} className="mt-3"><input type="hidden" name="id" value={x.id} /><ConfirmSubmit label={t("Șterge acordul")} confirm={t("Confirmă ștergerea")} /></form>
                </details>
              </Card>
            ))}
            {adding ? (
              <Card className="p-5">
                <h3 className="mb-4 text-[13px] font-extrabold">{t("Acord nou pentru {course}", { course: adding.title })}</h3>
                <AgreementForm courseId={adding.id} demo={demo} t={t} />
              </Card>
            ) : free.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {free.map(c => <Link key={c.id} href={`/students/agreements?add=${c.id}`} className="tf-btn-ghost py-2 text-[12px]"><Plus className="h-3.5 w-3.5" /> {c.title}</Link>)}
              </div>
            )}
          </div>
        </div>

        <div className="min-w-0">
          <SectionTitle>{t("Cine a semnat")}</SectionTitle>
          {needing.length === 0 ? (
            <EmptyState icon={FileSignature} title={templates.length ? t("Niciun elev activ") : t("Niciun acord încă")} text={templates.length ? t("Elevii activi apar aici cu starea acordului.") : t("Creează acordul general și îl vei vedea aici pentru fiecare elev.")} />
          ) : (
            <Card className="overflow-hidden">
              <div className="flex items-center gap-3 border-b border-line px-4 py-3 text-[12px]">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-soft"><div className="h-full rounded-full bg-[#1b8a5a]" style={{ width: `${Math.round((signed / needing.length) * 100)}%` }} /></div>
                <b className="text-ink">{t("{a} din {b} au semnat", { a: signed, b: needing.length })}</b>
              </div>
              {students.map(({ s, state, latest }) => (
                <div key={s.id} className="flex flex-wrap items-center gap-3 border-b border-line/70 px-4 py-3 text-[12px] last:border-0">
                  <Avatar name={s.full_name} src={s.avatar_url} size={32} />
                  <div className="min-w-0 flex-1">
                    <Link href={`/students?edit=${s.id}`} className="block truncate font-extrabold text-ink hover:text-primary">{s.full_name}</Link>
                    <span className="block truncate text-[11px] text-muted">
                      {latest
                        ? <Link href={`/students/agreements?view=${latest.id}`} className="hover:text-primary">{t("{name} ({role}), {date}", { name: latest.accepted_name || "—", role: latest.accepted_role === "parent" ? t("părinte") : t("elev"), date: when(latest.accepted_at) })}</Link>
                        : state === "none" ? t("Niciun acord nu se aplică") : t("Încă nu a acceptat nimeni")}
                    </span>
                  </div>
                  <Pill tone={TONE[state]}>{stateLabel(state, t)}</Pill>
                </div>
              ))}
            </Card>
          )}
          <p className="mt-3 text-[11px] text-muted">{t("Părintele vede acordul pe prima pagină a contului, imediat după ce acceptă invitația. Elevul adult îl vede după ce intră prin linkul de înscriere.")}</p>
        </div>
      </div>
      {demo && <DemoNotice />}
    </div>
  );
}
