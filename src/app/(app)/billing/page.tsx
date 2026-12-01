import Link from "next/link";
import { Check, CheckCircle2, Clock, CreditCard, Smartphone } from "lucide-react";
import { Card, DemoNotice, PageHeader, Pill, SectionTitle } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/forms";
import { CopyValue } from "@/components/CopyValue";
import { loadWorkspace, requireTeacher } from "@/lib/data/workspace";
import { cancelPlanRequest, markPlanPaid, requestPlan } from "@/lib/actions/billing";
import { AI_DAILY_UNITS, PLANS, YEAR_MONTHS, effectivePlan, planOf, type PlanCode } from "@/lib/plans";
import { canPay, formatIban, planPrice, type BillingSettings, type PlanOrder } from "@/lib/billing";
import { formatDate, formatMoney } from "@/lib/time";
import { getT } from "@/lib/i18n/server";

const statusNames = { trialing: "Perioadă de probă", active: "Activ", past_due: "Plată restantă", cancelled: "Anulat", expired: "Expirat" } as const;

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const [ws, t, { supabase, userId }, { plan: wanted }] = await Promise.all([loadWorkspace(), getT(), requireTeacher(), searchParams]);
  const demo = ws.mode === "demo";
  const now = new Date();
  const sub = ws.subscription;
  const current = effectivePlan(sub, now);
  const lapsed = sub && planOf(sub.plan_code).code !== current.code;
  const active = ws.students.filter(s => s.status === "active").length;
  const money = (n: number) => formatMoney(n, "MDL", t.locale);
  const date = (d: string) => formatDate(d, ws.timezone, t.locale);
  // A link such as /billing?plan=pro (from a limit message) highlights that plan; otherwise the next plan up.
  const nextUp = PLANS[Math.min(PLANS.length - 1, PLANS.findIndex(p => p.code === current.code) + 1)].code;
  const highlight: PlanCode = PLANS.some(p => p.code === wanted && p.code !== "free") ? (wanted as PlanCode) : nextUp;

  let order: PlanOrder | null = null;
  let settings: BillingSettings | null = null;
  let notReady = false;
  let needs032 = false;
  if (supabase && userId) {
    const [o, s] = await Promise.all([
      supabase.from("plan_requests").select("id, plan_code, billing_period, amount, reference, paid_at, created_at").eq("teacher_id", userId).eq("status", "pending").maybeSingle(),
      supabase.from("billing_settings").select("recipient_name, mia_phone, iban, bank_name, note").maybeSingle()
    ]);
    if (o.error) {
      // Before 0032 the new columns are missing; fall back to the old request without payment details.
      if (/reference|amount|paid_at/.test(o.error.message)) {
        needs032 = true;
        const old = await supabase.from("plan_requests").select("id, plan_code, billing_period, created_at").eq("teacher_id", userId).eq("status", "pending").maybeSingle();
        order = old.data ? { ...(old.data as Omit<PlanOrder, "amount" | "reference" | "paid_at">), amount: null, reference: null, paid_at: null } : null;
      } else notReady = true;
    } else order = (o.data as PlanOrder | null) ?? null;
    if (s.error) needs032 = true;
    settings = (s.data as BillingSettings | null) ?? null;
  }
  const payable = canPay(settings);

  return (
    <div>
      <PageHeader title={t("Abonament TeachFlow")} subtitle={t("Planul tău, limitele și cumpărarea unui plan")}
        action={<Link href="/settings" className="tf-btn-ghost">{t("Înapoi")}</Link>} />

      <div className="mb-8 grid gap-4 md:grid-cols-3">
        <div className="flex items-center gap-4 rounded-card tf-grad p-5 shadow-lift">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/20"><CreditCard className="h-5 w-5" /></span>
          <div>
            <p className="text-[11px] text-white/80">{t("Planul curent")}</p>
            <p className="text-[18px] font-extrabold">{current.name}</p>
            {sub && <p className="text-[10px] text-white/80">{t(statusNames[sub.status])}{sub.current_period_end ? ` · ${t("până la {date}", { date: date(sub.current_period_end) })}` : ""}</p>}
          </div>
        </div>
        <Card className="p-5">
          <p className="text-[11px] text-muted">{t("Elevi activi")}</p>
          <p className="text-[18px] font-extrabold">{current.studentLimit == null ? active : `${active} / ${current.studentLimit}`}</p>
          {current.studentLimit != null && (
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-soft">
              <div className={`h-full rounded-full ${active >= current.studentLimit ? "bg-[#c03a3a]" : "bg-primary"}`} style={{ width: `${Math.min(100, Math.round((active / current.studentLimit) * 100))}%` }} />
            </div>
          )}
        </Card>
        <Card className="p-5">
          <p className="text-[11px] text-muted">{t("Cum se plătește")}</p>
          <p className="mt-1 text-[12px] leading-relaxed text-ink">{t("Alegi planul și plătești prin MIA sau transfer bancar, cu codul comenzii. Apeși „Am plătit”, iar planul se activează după ce vedem plata, de obicei în aceeași zi.")}</p>
        </Card>
      </div>

      {lapsed && (
        <div className="mb-6 rounded-card border border-[#f3dfb3] bg-[#fff8e8] p-4 text-[12px] text-[#7a5410]">
          {t("Planul {plan} nu mai este activ, așa că se aplică limitele planului Free. Cumpără-l din nou mai jos ca să-l reînnoiești.", { plan: planOf(sub!.plan_code).name })}
        </div>
      )}
      {notReady && !demo && (
        <div className="mb-6 rounded-card border border-[#f3dfb3] bg-[#fff8e8] p-4 text-[12px] text-[#7a5410]">{t("Aplică migrarea 0005_manual_billing.sql în Supabase pentru abonamente.")}</div>
      )}
      {needs032 && !notReady && !demo && ws.isAdmin && (
        <div className="mb-6 rounded-card border border-[#f3dfb3] bg-[#fff8e8] p-4 text-[12px] text-[#7a5410]">{t("Aplică migrarea 0032_buy_subscription.sql în Supabase pentru plata abonamentelor.")}</div>
      )}

      {order && <OrderCard order={order} settings={payable ? settings : null} money={money} date={date} t={t} />}

      <SectionTitle>{t("Planuri")}</SectionTitle>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {PLANS.map(plan => {
          const isCurrent = plan.code === current.code;
          const featured = !order && plan.code === highlight && !isCurrent;
          return (
            <Card key={plan.code} className={`flex flex-col p-5 ${isCurrent ? "ring-2 ring-primary" : featured ? "ring-2 ring-[#f3c46b]" : ""}`}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[16px] font-extrabold">{plan.name}</h3>
                {isCurrent ? <Pill tone="blue">{t("Planul tău")}</Pill> : featured ? <Pill tone="amber">{t("Recomandat")}</Pill> : null}
              </div>
              <p className="mt-2 text-[22px] font-extrabold">{plan.priceMonth ? money(plan.priceMonth) : t("Gratuit")}<span className="text-[12px] font-bold text-muted">{plan.priceMonth ? ` / ${t("lună")}` : ""}</span></p>
              {plan.priceMonth > 0 && <p className="text-[11px] text-muted">{t("sau {price} pe an (2 luni gratuite)", { price: money(plan.priceMonth * YEAR_MONTHS) })}</p>}
              <p className="mt-3 text-[12px] text-muted">{t(plan.blurb)}</p>
              <ul className="mt-3 space-y-1.5 text-[12px]">
                <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-primary" />{plan.studentLimit == null ? t("Elevi activi nelimitați") : t.n("Până la {n} elev activ|Până la {n} elevi activi|Până la {n} de elevi activi", plan.studentLimit)}</li>
                <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-primary" />{t.n("{n} cerere AI pe zi|{n} cereri AI pe zi|{n} de cereri AI pe zi", AI_DAILY_UNITS[plan.code])}</li>
                <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-primary" />{t("Toate funcțiile: orar, teme, plăți, portalul elevilor")}</li>
              </ul>
              {plan.code !== "free" && !order && (
                <div className="mt-auto pt-5">
                  <ActionForm action={requestPlan} demo={demo} submitLabel={isCurrent ? t("Prelungește {plan}", { plan: plan.name }) : t("Cumpără {plan}", { plan: plan.name })} className="grid gap-2">
                    <input type="hidden" name="plan_code" value={plan.code} />
                    <select name="billing_period" defaultValue="month" aria-label={t("Perioada de plată")} className="tf-input w-full py-2 text-[12px]">
                      <option value="month">{t("Lunar")} · {money(planPrice(plan.code, "month"))}</option>
                      <option value="year">{t("Anual")} · {money(planPrice(plan.code, "year"))}</option>
                    </select>
                  </ActionForm>
                </div>
              )}
            </Card>
          );
        })}
      </div>
      {demo && <DemoNotice />}
    </div>
  );
}

type Tr = Awaited<ReturnType<typeof getT>>;

/** The open order: what to pay, where, and the "Am plătit" button. */
function OrderCard({ order, settings, money, date, t }: { order: PlanOrder; settings: BillingSettings | null; money: (n: number) => string; date: (d: string) => string; t: Tr }) {
  const plan = planOf(order.plan_code);
  const amount = order.amount ?? planPrice(order.plan_code, order.billing_period);
  const period = order.billing_period === "year" ? t("anual") : t("lunar");
  const code = order.reference;

  return (
    <Card className="mb-8 overflow-hidden p-0">
      <div className="flex flex-wrap items-center gap-4 border-b border-line p-5">
        <span className={`grid h-11 w-11 place-items-center rounded-full ${order.paid_at ? "bg-[#e6f6ec] text-[#1f7a43]" : "bg-[#fff4de] text-[#a2660a]"}`}>
          {order.paid_at ? <Clock className="h-5 w-5" /> : <Smartphone className="h-5 w-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-extrabold text-ink">{t("Comanda ta: {plan}", { plan: plan.name })} · {period} · {money(amount)}</p>
          <p className="text-[12px] text-muted">
            {order.paid_at
              ? t("Verificăm contul și activăm planul, de obicei în aceeași zi. Plată marcată: {date}", { date: date(order.paid_at) })
              : t("Plătește cu datele de mai jos, apoi apasă „Am plătit”. Comandă creată: {date}", { date: date(order.created_at) })}
          </p>
        </div>
        {order.paid_at ? <Pill tone="green">{t("Plata e în verificare")}</Pill> : <Pill tone="amber">{t("Așteaptă plata")}</Pill>}
      </div>

      {!order.paid_at && (
        <div className="grid gap-6 p-5 lg:grid-cols-[1fr_1.2fr]">
          <ol className="space-y-3 text-[13px] text-ink">
            {[
              t("Deschide aplicația băncii tale și alege transfer MIA (la număr de telefon) sau transfer la IBAN."),
              code ? t("Trimite exact {amount}. La comentariu scrie codul {code}, ca să știm că plata e a ta.", { amount: money(amount), code }) : t("Trimite exact {amount}. La comentariu scrie e-mailul contului tău TeachFlow.", { amount: money(amount) }),
              t("Revino aici și apasă „Am plătit”. Planul se activează după ce vedem plata.")
            ].map((step, i) => (
              <li key={i} className="flex gap-3">
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full tf-grad text-[11px] font-extrabold">{i + 1}</span>
                <span className="pt-0.5 leading-relaxed">{step}</span>
              </li>
            ))}
          </ol>

          <div className="grid gap-2">
            {settings ? (
              <>
                {settings.recipient_name && <CopyValue label={t("Destinatar")} value={settings.recipient_name} />}
                {settings.mia_phone && <CopyValue label={t("Telefon pentru MIA")} value={settings.mia_phone.replace(/[\s()-]/g, "")} display={settings.mia_phone} />}
                {settings.iban && <CopyValue label={settings.bank_name ? t("IBAN · {bank}", { bank: settings.bank_name }) : t("IBAN")} value={settings.iban.replace(/\s+/g, "")} display={formatIban(settings.iban)} />}
                <CopyValue label={t("Suma")} value={String(amount)} display={money(amount)} strong />
                {code && <CopyValue label={t("Cod pentru comentariu")} value={code} strong />}
                {settings.note && <p className="px-1 text-[12px] text-muted">{settings.note}</p>}
              </>
            ) : (
              <p className="rounded-2xl bg-soft p-4 text-[12px] text-muted">{t("Datele de plată nu sunt încă publicate. Te contactăm pe e-mail cu ele.")}</p>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3 border-t border-line bg-soft/50 px-5 py-4">
        {!order.paid_at && settings && (
          <form action={markPlanPaid}><input type="hidden" name="id" value={order.id} />
            <SubmitButton className="tf-btn"><CheckCircle2 className="h-4 w-4" /> {t("Am plătit")}</SubmitButton>
          </form>
        )}
        {!order.paid_at && (
          <form action={cancelPlanRequest}><input type="hidden" name="id" value={order.id} /><SubmitButton className="tf-btn-ghost">{t("Anulează comanda")}</SubmitButton></form>
        )}
        {order.paid_at && <p className="text-[12px] text-muted">{code ? t("Dacă planul nu se activează în 24 de ore, verifică dacă ai scris codul {code} la comentariul plății.", { code }) : t("Dacă planul nu se activează în 24 de ore, scrie-ne.")}</p>}
      </div>
    </Card>
  );
}
