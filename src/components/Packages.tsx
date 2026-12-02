import { Package } from "lucide-react";
import { ActionForm, ConfirmSubmit } from "@/components/forms";
import { Card, Field, Pill, SectionTitle } from "@/components/ui";
import { deletePackage, savePackage } from "@/lib/actions/packages";
import { PACKAGE_LOW, currentPackages, packageState, remaining } from "@/lib/data/packages";
import type { Workspace } from "@/lib/data/workspace";
import { dateKey, formatDate, formatMoney } from "@/lib/time";
import type { T } from "@/lib/i18n/core";
import type { Course, LessonPackage, Student } from "@/types/database";

const tone = { ok: "green", low: "amber", done: "red" } as const;

/** One package: lessons used out of the total, as a bar, with what is left. */
export function PackageBar({ p, courseTitle, tz, t, current = true }: { p: LessonPackage; courseTitle?: string; tz: string; t: T; current?: boolean }) {
  const state = packageState(p);
  const left = remaining(p);
  const pct = Math.min(100, Math.round((p.lessons_used / p.lessons_total) * 100));
  const bar = state === "done" ? "bg-[#c03a3a]" : state === "low" ? "bg-[#e3a008]" : "tf-grad";
  return (
    <div className={current ? "" : "opacity-60"}>
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[12px]">
        <span className="flex min-w-0 items-center gap-2 font-extrabold">
          <Package className="h-3.5 w-3.5 shrink-0 text-primary-2" />
          <span className="truncate">{t.n("{n} lecție|{n} lecții|{n} de lecții", p.lessons_total)}{courseTitle ? ` · ${courseTitle}` : ""}</span>
        </span>
        {current
          ? <Pill tone={tone[state]}>{left > 0 ? t.n("rămâne {n} lecție|rămân {n} lecții|rămân {n} de lecții", left) : left === 0 ? t("terminat") : t("depășit cu {n}", { n: -left })}</Pill>
          : <Pill tone="gray">{t("încheiat")}</Pill>}
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-soft"><div className={`h-full rounded-full ${bar}`} style={{ width: `${pct}%` }} /></div>
      <p className="mt-1 text-[11px] text-muted">
        {t("{used} din {total} folosite · din {date}", { used: p.lessons_used, total: p.lessons_total, date: formatDate(p.starts_at, tz, t.locale) })}
        {p.price != null ? ` · ${formatMoney(p.price, p.currency, t.locale)}` : ""}
      </p>
    </div>
  );
}

/** Student card section (teacher): the packages and the form for a new one. */
export function StudentPackages({ ws, student, packages, t }: { ws: Workspace; student: Student; packages: LessonPackage[]; t: T }) {
  const mine = packages.filter(p => p.student_id === student.id);
  const current = new Set(currentPackages(mine).map(p => p.id));
  const courses = ws.courses.filter(c => ws.enrollments.some(e => e.student_id === student.id && e.course_id === c.id && e.status === "active"));
  const title = (id: string | null) => (id ? ws.courses.find(c => c.id === id)?.title : undefined);
  const first = courses[0];
  const latest = [...mine].reverse();
  return (
    <div id="pachete" className="mt-6 scroll-mt-6 border-t border-line pt-5">
      <h3 className="mb-1 text-[13px] font-extrabold">{t("Pachete de lecții")}</h3>
      <p className="mb-3 text-[12px] text-muted">{t("Lecțiile plătite înainte. Fiecare lecție ținută scade din pachet; când rămân {n} sau mai puține, vezi un memento pe Dashboard, iar elevul și părintele îl văd în portal.", { n: PACKAGE_LOW })}</p>
      {latest.length > 0 && (
        <div className="mb-4 space-y-3">
          {latest.slice(0, 6).map(p => (
            <div key={p.id} className="flex items-start gap-3 rounded-2xl bg-soft p-3">
              <div className="min-w-0 flex-1"><PackageBar p={p} courseTitle={title(p.course_id)} tz={ws.timezone} t={t} current={current.has(p.id)} /></div>
              {ws.mode === "live" && <form action={deletePackage}><input type="hidden" name="id" value={p.id} /><ConfirmSubmit label="×" confirm={t("Șterge")} className="px-2 py-1" /></form>}
            </div>
          ))}
        </div>
      )}
      <details className="rounded-2xl border border-line p-4">
        <summary className="cursor-pointer text-[12px] font-extrabold text-primary-2">{latest.length ? t("Pachet nou (reînnoire)") : t("Adaugă un pachet")}</summary>
        <div className="mt-4">
          <ActionForm action={savePackage} demo={ws.mode === "demo"} submitLabel={t("Adaugă pachetul")} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="student_id" value={student.id} />
            <Field label={t("Număr de lecții")} htmlFor="pk_total"><input id="pk_total" name="lessons_total" type="number" min={1} max={200} defaultValue={8} required className="tf-input" /></Field>
            <Field label={t("Curs")} htmlFor="pk_course">
              <select id="pk_course" name="course_id" className="tf-input" defaultValue={first?.id ?? ""}>
                <option value="">{t("Toate lecțiile elevului")}</option>
                {courses.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
            </Field>
            <Field label={t("Preț (opțional)")} htmlFor="pk_price">
              <div className="flex gap-2">
                <input id="pk_price" name="price" inputMode="decimal" defaultValue={first?.price ? String(first.price * 8) : ""} className="tf-input min-w-0 flex-1" placeholder="0" />
                <select name="currency" aria-label={t("Moneda")} className="tf-input w-24" defaultValue={first?.currency ?? ws.teacherProfile?.currency ?? "MDL"}>
                  {["MDL", "EUR", "RON", "USD"].map(c => <option key={c}>{c}</option>)}
                </select>
              </div>
            </Field>
            <Field label={t("Începe pe")} htmlFor="pk_start"><input id="pk_start" name="start" type="date" required defaultValue={dateKey(new Date(), ws.timezone)} className="tf-input" /></Field>
            <Field label={t("Plata pachetului")} htmlFor="pk_payment" wide>
              <select id="pk_payment" name="payment" className="tf-input" defaultValue="pending">
                <option value="pending">{t("Creează plata „de achitat”")}</option>
                <option value="paid">{t("Înregistrează plata ca achitată acum")}</option>
                <option value="none">{t("Fără plată (o înregistrez separat)")}</option>
              </select>
            </Field>
          </ActionForm>
        </div>
      </details>
    </div>
  );
}

/** Portal card (student or parent): the current packages of one student. */
export function PortalPackages({ packages, courses, studentId, tz, t }: { packages: LessonPackage[]; courses: Course[]; studentId?: string; tz: string; t: T }) {
  const list = currentPackages(packages.filter(p => !studentId || p.student_id === studentId));
  if (!list.length) return null;
  const ending = list.some(p => packageState(p) !== "ok");
  return (
    <section>
      <SectionTitle>{t("Pachet de lecții")}</SectionTitle>
      <Card className="space-y-4 p-5">
        {list.map(p => <PackageBar key={p.id} p={p} courseTitle={courses.find(c => c.id === p.course_id)?.title} tz={tz} t={t} />)}
        {ending && <p className="rounded-xl bg-[#fff6e5] px-3 py-2 text-[12px] font-semibold text-[#8a5a00]">{t("Pachetul se termină în curând. Vorbește cu profesorul despre următorul pachet.")}</p>}
      </Card>
    </section>
  );
}
