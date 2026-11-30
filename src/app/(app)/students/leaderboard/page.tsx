import Link from "next/link";
import { ArrowLeft, Eye, EyeOff, Trophy } from "lucide-react";
import { Card, DemoNotice, EmptyState, PageHeader, SectionTitle, Tabs } from "@/components/ui";
import { SubmitButton } from "@/components/forms";
import { LeaderboardList } from "@/components/Leaderboard";
import { loadWorkspace } from "@/lib/data/workspace";
import { loadTeacherLeaderboard } from "@/lib/data/leaderboard";
import { setLeaderboard, setLeaderboardHidden } from "@/lib/actions/rewards";
import { getT } from "@/lib/i18n/server";

/** The teacher's class leaderboard and its switch (migration 0028). */
export default async function LeaderboardPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const [ws, t, sp] = await Promise.all([loadWorkspace(), getT(), searchParams]);
  const board = await loadTeacherLeaderboard(ws.timezone);
  const demo = ws.mode === "demo";
  const period = sp.p === "all" ? "all" : "month";
  const rows = period === "month" ? board.month : board.all;
  const back = <Link href="/students" className="tf-btn-ghost"><ArrowLeft className="h-4 w-4" /> {t("Elevi")}</Link>;

  if (!board.ready) {
    return (
      <div>
        <PageHeader title={t("Clasament")} action={back} />
        <div className="rounded-card border border-[#f3dfb3] bg-[#fff8e8] p-4 text-[12px] text-[#7a5410]">{t("Clasamentul nu este activat încă. Aplică supabase/migrations/0028_leaderboard.sql în Supabase SQL Editor.")}</div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={t("Clasament")} subtitle={t("Elevii tăi după punctele din teme, teste și lecții. Seria arată câte zile la rând au lucrat.")} action={back} />

      {!board.gamification ? (
        <Card className="mb-6 p-5 text-[13px] text-muted">{t("Punctele sunt oprite. Pornește-le din Setări ca să apară clasamentul.")} <Link href="/settings" className="font-bold text-primary">{t("Setări")} →</Link></Card>
      ) : (
        <Card className="mb-6 flex flex-wrap items-center gap-4 p-5">
          <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full ${board.enabled ? "tf-grad text-white" : "bg-soft text-muted"}`}><Trophy className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-extrabold">{board.enabled ? t("Elevii văd clasamentul") : t("Clasamentul e vizibil doar pentru tine")}</p>
            <p className="text-[12px] text-muted">{t("Elevii văd primii 10 și locul lor, cu prenumele și inițiala, fără note sau teme.")}</p>
          </div>
          <form action={setLeaderboard}>
            <input type="hidden" name="on" value={board.enabled ? "0" : "1"} />
            <SubmitButton className={board.enabled ? "tf-btn-ghost" : "tf-btn"}>{board.enabled ? t("Ascunde de elevi") : t("Arată elevilor")}</SubmitButton>
          </form>
        </Card>
      )}

      <Tabs active={period} items={[
        { key: "month", label: t("Luna aceasta"), href: "/students/leaderboard" },
        { key: "all", label: t("Tot timpul"), href: "/students/leaderboard?p=all" }
      ]} />
      {rows.length === 0 ? (
        <EmptyState icon={Trophy} title={t("Niciun elev activ")} text={t("Adaugă elevi și clasamentul se completează singur din temele, testele și lecțiile lor.")} />
      ) : (
        <LeaderboardList rows={rows} period={period} t={t} action={r => !demo && (
          <form action={setLeaderboardHidden}>
            <input type="hidden" name="student_id" value={r.studentId} />
            <input type="hidden" name="hidden" value="1" />
            <SubmitButton className="grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-soft hover:text-ink"><EyeOff className="h-4 w-4" /><span className="sr-only">{t("Scoate din clasament")}</span></SubmitButton>
          </form>
        )} />
      )}

      {board.hidden.length > 0 && (
        <section className="mt-8">
          <SectionTitle>{t("Nu apar în clasament")}</SectionTitle>
          <Card className="divide-y divide-line p-0">
            {board.hidden.map(s => (
              <form key={s.id} action={setLeaderboardHidden} className="flex items-center gap-3 px-5 py-3 text-[13px]">
                <input type="hidden" name="student_id" value={s.id} />
                <input type="hidden" name="hidden" value="0" />
                <span className="flex-1 font-bold">{s.full_name}</span>
                <SubmitButton className="tf-btn-ghost py-2 text-[12px]"><Eye className="h-3.5 w-3.5" /> {t("Pune înapoi")}</SubmitButton>
              </form>
            ))}
          </Card>
        </section>
      )}
      {demo && <DemoNotice />}
    </div>
  );
}
