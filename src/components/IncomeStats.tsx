import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, CalendarRange, Crown, Sparkles, Users } from "lucide-react";
import { Avatar, Card, SectionTitle } from "@/components/ui";
import type { IncomeStats as Stats } from "@/lib/income";
import type { Student } from "@/types/database";
import { formatMoney } from "@/lib/time";
import type { T } from "@/lib/i18n/core";

const monthName = (key: string, locale: string, style: "short" | "long" = "short") => {
  const [y, m] = key.split("-").map(Number);
  return new Intl.DateTimeFormat(locale, { month: style, ...(style === "long" ? { year: "numeric" } : {}), timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 15))).replace(".", "");
};

/** "Statistici de venit" on the Finance page: 12 months, forecast, and who brings the most. */
export function IncomeStats({ s, students, t }: { s: Stats; students: Pick<Student, "id" | "full_name" | "avatar_url">[]; t: T }) {
  if (!s.total12 && !s.next.scheduled && !s.thisMonth.expected) return null;
  const money = (n: number) => formatMoney(n, s.currency, t.locale);
  const short = (n: number) => (n >= 10000 ? `${Math.round(n / 1000)}k` : n >= 1000 ? `${(n / 1000).toFixed(1).replace(".0", "")}k` : String(Math.round(n)));
  const name = new Map(students.map(x => [x.id, x]));
  const bars = [...s.months, { key: s.next.key, paid: s.next.forecast, forecast: true as const }];
  const max = Math.max(1, ...bars.map(b => b.paid));
  const tile = "p-4 sm:p-5";

  return (
    <section className="mb-8">
      <SectionTitle>{t("Statistici de venit")}</SectionTitle>
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className={tile}>
          <p className="text-[11px] text-muted">{t("Ultimele 12 luni")}</p>
          <p className="text-[18px] font-extrabold">{money(s.total12)}</p>
          {s.best && <p className="text-[10px] text-muted">{t("cea mai bună lună: {month}", { month: monthName(s.best.key, t.locale, "long") })}</p>}
        </Card>
        <Card className={tile}>
          <p className="text-[11px] text-muted">{t("Media pe lună")}</p>
          <p className="text-[18px] font-extrabold">{money(s.avg3)}</p>
          <p className="flex items-center gap-1 text-[10px] text-muted">
            {s.change != null && <span className={`inline-flex items-center font-extrabold ${s.change >= 0 ? "text-[#1b8a5a]" : "text-[#c03a3a]"}`}>{s.change >= 0 ? <ArrowUpRight className="h-3 w-3" /> : <ArrowDownRight className="h-3 w-3" />}{Math.abs(s.change)}%</span>}
            {t("ultimele 3 luni întregi")}
          </p>
        </Card>
        <div className={`${tile} rounded-card tf-grad text-white shadow-lift`}>
          <p className="flex items-center gap-1.5 text-[11px] text-white/80"><Sparkles className="h-3.5 w-3.5" /> {t("Prognoză pentru {month}", { month: monthName(s.next.key, t.locale, "long") })}</p>
          <p className="text-[18px] font-extrabold">{money(s.next.forecast)}</p>
          <p className="text-[10px] text-white/80">{s.next.scheduled > 0 ? t.n("din {n} lecție programată|din {n} lecții programate|din {n} de lecții programate", s.next.lessons) : t("după media ultimelor 3 luni")}</p>
        </div>
        <Card className={tile}>
          <p className="flex items-center gap-1.5 text-[11px] text-muted"><CalendarRange className="h-3.5 w-3.5" /> {t("Luna aceasta, cu restanțele")}</p>
          <p className="text-[18px] font-extrabold">{money(s.thisMonth.expected)}</p>
          <p className="text-[10px] text-muted">{t("{paid} încasat + {pending} de încasat", { paid: money(s.thisMonth.paid), pending: money(s.thisMonth.pending) })}</p>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card className="p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[14px] font-extrabold">{t("Venit pe 12 luni și prognoza")}</h3>
            <div className="flex items-center gap-3 text-[11px] font-bold text-muted">
              <span className="flex items-center gap-1.5"><span className="tf-bar h-2.5 w-2.5 rounded-sm" />{t("Încasat")}</span>
              <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm border border-dashed border-primary bg-primary/15" />{t("Prognoză")}</span>
            </div>
          </div>
          <div className="flex h-[230px] items-end gap-1 sm:gap-2" role="img" aria-label={t("Venit pe 12 luni și prognoza")}>
            {bars.map((b, i) => {
              const fc = "forecast" in b;
              const best = !fc && s.best?.key === b.key;
              return (
                <div key={b.key} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
                  <span className={`hidden text-[9px] font-extrabold sm:block ${b.paid ? (fc ? "text-primary" : "text-ink") : "text-transparent"}`}>{short(b.paid)}</span>
                  <div title={`${monthName(b.key, t.locale, "long")}: ${money(b.paid)}${fc ? ` (${t("prognoză")})` : ""}`} style={{ height: `${(b.paid / max) * 185}px`, minHeight: 3, animationDelay: `${i * 0.04}s` }}
                    className={`tf-grow-y w-full max-w-[34px] rounded-t-[8px] rounded-b-[3px] ${fc ? "border-2 border-dashed border-primary bg-primary/15" : b.paid ? (best ? "tf-bar" : "tf-bar opacity-70") : "bg-line"}`} />
                  <span className={`text-[9px] font-bold capitalize sm:text-[10px] ${fc ? "text-primary" : "text-muted"}`}>{monthName(b.key, t.locale)}</span>
                </div>
              );
            })}
          </div>
          {s.otherCurrencies && <p className="mt-3 text-[10px] text-muted">{t("Sumele sunt în {cur}; plățile în alte monede nu apar în grafic.", { cur: s.currency })}</p>}
        </Card>

        <Card className="p-5">
          <h3 className="mb-1 flex items-center gap-2 text-[14px] font-extrabold"><Crown className="h-4 w-4 text-[#f5a623]" /> {t("Elevii care aduc cel mai mult")}</h3>
          <p className="mb-4 text-[11px] text-muted">{s.perStudent != null ? t("În medie {sum} pe lună de la un elev care plătește", { sum: money(s.perStudent) }) : t("Încasat în ultimele 12 luni")}</p>
          {s.top.length === 0 ? <p className="text-[12px] text-muted">{t("Încă nu ai încasări în această perioadă.")}</p> : (
            <ol className="space-y-3">
              {s.top.map((x, i) => {
                const st = name.get(x.studentId);
                return (
                  <li key={x.studentId} className="text-[12px]">
                    <div className="mb-1 flex items-center gap-2.5">
                      <span className="w-4 shrink-0 text-center font-extrabold text-muted">{i + 1}</span>
                      <Avatar name={st?.full_name ?? "?"} src={st?.avatar_url} size={24} />
                      <Link href={st ? `/students?edit=${st.id}` : "/students"} className="min-w-0 flex-1 truncate font-bold hover:text-primary">{st?.full_name ?? t("Elev șters")}</Link>
                      <span className="shrink-0 text-muted">{Math.round(x.share * 100)}%</span>
                      <span className="w-24 shrink-0 text-right font-extrabold">{money(x.amount)}</span>
                    </div>
                    <div className="ml-[26px] h-1.5 overflow-hidden rounded-full bg-soft"><div className="tf-bar h-full rounded-full" style={{ width: `${Math.max(3, (x.amount / s.top[0].amount) * 100)}%` }} /></div>
                  </li>
                );
              })}
            </ol>
          )}
          {s.top.length > 0 && <p className="mt-4 flex items-center gap-1.5 text-[10px] text-muted"><Users className="h-3 w-3" /> {t("Primii {n} aduc {pct}% din venit.", { n: s.top.length, pct: Math.round(s.top.reduce((a, x) => a + x.share, 0) * 100) })}</p>}
        </Card>
      </div>
    </section>
  );
}
