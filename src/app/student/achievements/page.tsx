import { Card, DemoNotice, PageHeader, SectionTitle } from "@/components/ui";
import { BadgeGrid, PointHistory, PointRules, ProgressSummary, StreakDays } from "@/components/ProgressView";
import { loadStudentPortal } from "@/lib/data/student";
import { demoProgress, loadPortalProgress } from "@/lib/data/progress";
import { getT } from "@/lib/i18n/server";
import { Confetti } from "@/components/fx/Confetti";
import { Tabs } from "@/components/ui";
import { LeaderboardList } from "@/components/Leaderboard";
import { demoStudentBoard, loadStudentLeaderboards } from "@/lib/data/leaderboard";

/** Points, level, streak and badges of the signed-in student (migration 0015). */
export default async function StudentAchievements({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const [p, t, sp] = await Promise.all([loadStudentPortal(), getT(), searchParams]);
  const period = sp.p === "all" ? "all" : "month";
  const [progress, boards] = await Promise.all([
    p.mode === "demo" ? demoProgress(p, p.timezone) : loadPortalProgress(p.links, p.timezone),
    p.mode === "demo" ? [demoStudentBoard(period)] : loadStudentLeaderboards(p.links, p.timezone, period)
  ]);

  if (!progress) {
    return (
      <Card className="mx-auto max-w-lg p-8 text-center">
        <h1 className="text-[19px] font-display font-bold">{t("Realizări")}</h1>
        <p className="mt-2 text-[13px] text-muted">{t("Punctele și insignele nu sunt activate de profesorul tău.")}</p>
      </Card>
    );
  }

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title={t("Realizările mele")} subtitle={t("Câștigi puncte pentru teme, teste și lecții. Adună insigne și nu pierde seria!")} />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-8">
          <ProgressSummary p={progress} t={t} />
          <StreakDays p={progress} t={t} />
          {boards.map(b => (
            <section key={b.teacherId} id="clasament" className="scroll-mt-6">
              <SectionTitle>{boards.length > 1 ? t("Clasament · {teacher}", { teacher: b.teacherName }) : t("Clasament")}</SectionTitle>
              <Tabs active={period} items={[
                { key: "month", label: t("Luna aceasta"), href: "/student/achievements#clasament" },
                { key: "all", label: t("Tot timpul"), href: "/student/achievements?p=all#clasament" }
              ]} />
              <LeaderboardList rows={b.rows} period={period} t={t} />
              <p className="mt-2 text-[11px] text-muted">{t.n("{n} elev în clasament|{n} elevi în clasament|{n} de elevi în clasament", b.total)}</p>
            </section>
          ))}
          <section>
            <SectionTitle>{t("Insigne · {n} din {total}", { n: progress.badges.filter(b => b.earned).length, total: progress.badges.length })}</SectionTitle>
            <BadgeGrid p={progress} t={t} />
          </section>
        </div>
        <aside className="space-y-8">
          <section><SectionTitle>{t("Puncte câștigate")}</SectionTitle><PointHistory p={progress} t={t} tz={p.timezone} /></section>
          <section><SectionTitle>{t("Cum câștigi puncte")}</SectionTitle><PointRules t={t} /></section>
        </aside>
      </div>
      {progress.badges.some(b => b.earned) && <Confetti id={`badges-${progress.badges.filter(b => b.earned).map(b => b.id).join(",")}`} />}
      {p.mode === "demo" && <DemoNotice />}
    </div>
  );
}
