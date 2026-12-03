import Link from "next/link";
import { ChevronLeft, ChevronRight, Receipt } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Avatar, Card, Pill, SectionTitle } from "@/components/ui";
import { createMonthBills, setAutoBilling } from "@/lib/actions/monthly-billing";
import { chargeKey } from "@/lib/billing/load";
import type { loadMonthBilling } from "@/lib/data/billing";
import { colorOf, currencyTotals } from "@/lib/data/derive";
import type { Workspace } from "@/lib/data/workspace";
import { formatMoney } from "@/lib/time";
import type { T } from "@/lib/i18n/core";

/** "YYYY-MM" shifted by `by` months. */
export function shiftMonth(month: string, by: number) {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + by, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/**
 * Payments page: the month's bills for students without a lesson package (lessons attended ×
 * course price), the button that creates them as payments to collect, and the automatic switch.
 */
export function MonthlyBilling({ ws, billing, current, t }: { ws: Workspace; billing: Awaited<ReturnType<typeof loadMonthBilling>>; current: string; t: T }) {
  const { month, charges, billed } = billing;
  const name = new Intl.DateTimeFormat(t.locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${month}-15T12:00:00Z`));
  const todo = charges.filter(c => !billed.has(chargeKey(c)));
  const total = currencyTotals(todo).map(x => formatMoney(x.amount, x.currency, t.locale)).join(" + ");
  const student = new Map(ws.students.map(s => [s.id, s]));
  const course = new Map(ws.courses.map(c => [c.id, c]));
  const nav = "grid h-8 w-8 place-items-center rounded-full bg-soft text-muted hover:text-primary";
  const live = ws.mode === "live";

  return (
    <section id="facturare" className="mb-8 scroll-mt-6">
      <SectionTitle action={
        <span className="flex items-center gap-1.5">
          <Link href={`/payments?bill=${shiftMonth(month, -1)}#facturare`} aria-label={t("Luna anterioară")} className={nav}><ChevronLeft className="h-4 w-4" /></Link>
          {month < current && <Link href={`/payments?bill=${shiftMonth(month, 1)}#facturare`} aria-label={t("Luna următoare")} className={nav}><ChevronRight className="h-4 w-4" /></Link>}
        </span>
      }>{t("Plăți lunare · {month}", { month: name })}</SectionTitle>
      <Card className="p-4 sm:p-5">
        <p className="mb-4 text-[12px] text-muted">{t("Pentru elevii care plătesc lunar: lecțiile la care au fost prezenți în lună × prețul cursului. Un pachet acoperă întâi lecțiile lui, iar după ce se termină lecțiile se facturează. Elevii cu plata „doar pachete” sau „manual” nu apar aici (se alege în fișa elevului).")}</p>
        {!billing.ready ? (
          <p className="text-[12px] font-semibold text-[#8a5a00]">{t("Facturarea lunară are nevoie de actualizarea bazei de date (migrarea 0035).")}</p>
        ) : charges.length === 0 ? (
          <p className="text-[12px] text-muted">{t("Nicio lecție de facturat în luna aceasta (cursurile au nevoie de un preț).")}</p>
        ) : (
          <div className="mb-4 divide-y divide-line/70">
            {charges.map(c => {
              const s = student.get(c.student_id);
              const done = billed.has(chargeKey(c));
              return (
                <div key={chargeKey(c)} className="flex items-center gap-3 py-2.5 text-[12px]">
                  <Avatar name={s?.full_name ?? "?"} src={s?.avatar_url} size={30} ring={colorOf(ws, c.course_id)} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-extrabold">{s?.full_name ?? t("Elev șters")}</div>
                    <div className="truncate text-muted">{course.get(c.course_id)?.title} · {t.n("{n} lecție|{n} lecții|{n} de lecții", c.lessons)} × {formatMoney(c.price, c.currency, t.locale)}</div>
                  </div>
                  {done && <Pill tone="green">{t("creată")}</Pill>}
                  <div className={`w-24 text-right text-[13px] font-extrabold ${done ? "text-muted" : ""}`}>{formatMoney(c.amount, c.currency, t.locale)}</div>
                </div>
              );
            })}
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line/70 pt-4">
          {billing.ready && todo.length > 0 ? (
            <ActionForm action={createMonthBills} demo={!live} className="flex flex-col gap-2" submitLabel={t("Creează plățile de încasat ({n}) · {total}", { n: todo.length, total })}>
              <input type="hidden" name="month" value={month} />
            </ActionForm>
          ) : (
            <span className="text-[12px] text-muted">{billing.ready && charges.length > 0 ? t("Toate plățile lunii sunt create.") : ""}</span>
          )}
          {billing.ready && (
            <form action={setAutoBilling} className="flex items-center gap-2 text-[12px]">
              <input type="hidden" name="on" value={billing.auto ? "0" : "1"} />
              <Receipt className="h-4 w-4 text-primary-2" />
              <span className="text-muted">{t("Automat pe 1 ale lunii")}</span>
              <SubmitButton className={`rounded-full px-3 py-1.5 font-bold ${billing.auto ? "bg-primary text-white" : "bg-soft text-ink hover:bg-tint"}`}>
                {billing.auto ? t("Pornit") : t("Oprit")}
              </SubmitButton>
            </form>
          )}
        </div>
      </Card>
    </section>
  );
}
