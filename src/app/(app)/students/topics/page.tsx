import Link from "next/link";
import { ArrowLeft, Target } from "lucide-react";
import { Avatar, Card, DemoNotice, EmptyState, PageHeader } from "@/components/ui";
import { ActionForm, ConfirmSubmit, SubmitButton } from "@/components/forms";
import { loadWorkspace } from "@/lib/data/workspace";
import { loadTopics } from "@/lib/data/topics";
import { addTopic, deleteTopic, setTopicStatus } from "@/lib/actions/topics";
import { TOPIC_LABEL, TOPIC_STATUSES, topicColumns, topicSummary, type TopicStatus } from "@/lib/topics";
import { TOPIC_DOT, TOPIC_TONE } from "@/components/TopicProgress";
import { getT } from "@/lib/i18n/server";

const MARK: Record<TopicStatus, string> = { todo: "·", learning: "…", mastered: "✓", review: "!" };

/**
 * Progress per topic for a whole course (migration 0039): students down, topics across. A click
 * on a cell moves it to the next state: not started → in progress → mastered → to revise.
 */
export default async function TopicsPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const [ws, t, sp] = await Promise.all([loadWorkspace(), getT(), searchParams]);
  const demo = ws.mode === "demo";
  const back = <Link href="/students" className="tf-btn-ghost"><ArrowLeft className="h-4 w-4" /> {t("Elevi")}</Link>;
  const { ready, rows } = await loadTopics("all", demo);

  if (!ready) {
    return (
      <div>
        <PageHeader title={t("Progres pe teme")} action={back} />
        <div className="rounded-card border border-[#f3dfb3] bg-[#fff8e8] p-4 text-[12px] text-[#7a5410]">{t("Progresul pe teme nu este activat încă. Aplică supabase/migrations/0039_corrections_topics_reviews.sql în Supabase SQL Editor.")}</div>
      </div>
    );
  }

  const seats = (id: string) => ws.enrollments.filter(e => e.course_id === id && e.status === "active").length;
  const courses = ws.courses.filter(c => c.is_active && seats(c.id) > 0);
  const course = courses.find(c => c.id === sp.c) ?? courses[0];
  const name = new Map(ws.students.map(s => [s.id, s]));
  const students = course
    ? ws.enrollments.filter(e => e.course_id === course.id && e.status === "active").map(e => name.get(e.student_id)).filter(s => s && s.status === "active").sort((a, b) => a!.full_name.localeCompare(b!.full_name))
    : [];
  const ids = new Set(students.map(s => s!.id));
  const inCourse = rows.filter(r => ids.has(r.student_id) && r.course_id === course?.id);
  const columns = topicColumns(inCourse);
  const cell = new Map(inCourse.map(r => [`${r.student_id}|${r.topic}`, r]));
  const studentList = [...ids].join(",");

  return (
    <div>
      <PageHeader title={t("Progres pe teme")} subtitle={t("Vezi dintr-o privire ce stăpânește fiecare elev și ce trebuie recapitulat. Apasă pe o căsuță ca să schimbi starea.")} action={back} />

      {courses.length === 0 ? (
        <EmptyState icon={Target} title={t("Niciun curs cu elevi")} text={t("Înscrie elevi într-un curs, apoi adaugă temele cursului aici.")} action={<Link href="/courses" className="tf-btn">{t("Cursuri")}</Link>} />
      ) : (
        <>
          <div className="tf-scroll mb-5 flex items-center gap-2 overflow-x-auto pb-1 text-[11px] font-bold">
            {courses.map(c => (
              <Link key={c.id} href={`/students/topics?c=${c.id}`} className={`shrink-0 rounded-full px-3.5 py-2 ${c.id === course?.id ? "bg-ink text-white" : "bg-soft text-muted hover:text-ink"}`}>{c.title}</Link>
            ))}
          </div>

          <Card className="mb-5 p-4">
            <ActionForm action={addTopic} demo={demo} submitLabel={t("Adaugă tema pentru toată grupa")} resetOnOk className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
              <input type="hidden" name="course_id" value={course!.id} />
              <input name="topic" required maxLength={80} className="tf-input" aria-label={t("Temă nouă")} placeholder={t("Temă nouă, ex. Ecuații de gradul II")} />
            </ActionForm>
          </Card>

          {columns.length === 0 ? (
            <EmptyState icon={Target} title={t("Nicio temă încă")} text={t("Scrie temele din programa cursului (capitole, reguli, deprinderi). Apoi marchezi pentru fiecare elev ce a stăpânit.")} />
          ) : (
            <Card className="overflow-hidden">
              <div className="tf-scroll overflow-x-auto">
                <table className="w-full border-collapse text-[12px]">
                  <thead>
                    <tr className="border-b border-line">
                      <th className="sticky left-0 z-10 bg-white px-4 py-3 text-left text-[10px] font-extrabold uppercase tracking-wider text-muted">{t("Elev")}</th>
                      {columns.map(topic => {
                        const col = inCourse.filter(r => r.topic === topic);
                        const s = topicSummary(col);
                        return (
                          <th key={topic} className="min-w-[104px] px-2 py-3 text-center align-bottom">
                            <span className="block text-[11px] font-extrabold leading-tight text-ink">{topic}</span>
                            <span className="mt-1 block text-[10px] font-bold text-muted">{t("{n}/{total} stăpânită", { n: s.counts.mastered, total: students.length })}</span>
                            {s.counts.review > 0 && <span className="mt-0.5 block text-[10px] font-bold text-[#c03a3a]">{t.n("{n} de recapitulat|{n} de recapitulat|{n} de recapitulat", s.counts.review)}</span>}
                            {!demo && (
                              <form action={deleteTopic} className="mt-1">
                                <input type="hidden" name="topic" value={topic} /><input type="hidden" name="students" value={studentList} />
                                <ConfirmSubmit label="×" confirm={t("Șterge tema")} className="px-2 py-0.5 text-[10px]" />
                              </form>
                            )}
                          </th>
                        );
                      })}
                      <th className="px-4 py-3 text-right text-[10px] font-extrabold uppercase tracking-wider text-muted">{t("Stăpânite")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {students.map(st => {
                      const mine = inCourse.filter(r => r.student_id === st!.id);
                      const s = topicSummary(mine);
                      return (
                        <tr key={st!.id} className="border-b border-line/60 last:border-0">
                          <td className="sticky left-0 z-10 bg-white px-4 py-2.5">
                            <Link href={`/students?edit=${st!.id}#teme-elev`} className="flex items-center gap-2 font-extrabold hover:text-primary">
                              <Avatar name={st!.full_name} src={st!.avatar_url} size={26} /><span className="max-w-[150px] truncate">{st!.full_name}</span>
                            </Link>
                          </td>
                          {columns.map(topic => {
                            const r = cell.get(`${st!.id}|${topic}`);
                            const status: TopicStatus = r?.status ?? "todo";
                            return (
                              <td key={topic} className="px-2 py-2 text-center">
                                <form action={setTopicStatus}>
                                  <input type="hidden" name="student_id" value={st!.id} /><input type="hidden" name="topic" value={topic} />
                                  <input type="hidden" name="course_id" value={course!.id} /><input type="hidden" name="current" value={status} />
                                  <SubmitButton className={`mx-auto grid h-9 w-full max-w-[92px] place-items-center rounded-xl text-[11px] font-extrabold ${TOPIC_TONE[status]} ${demo ? "" : "cursor-pointer hover:brightness-95"}`}>
                                    <span title={r?.note ? `${t(TOPIC_LABEL[status])} · ${r.note}` : t(TOPIC_LABEL[status])} className="flex items-center gap-1"><span aria-hidden>{MARK[status]}</span><span className="sr-only">{`${topic}: `}</span>{t(TOPIC_LABEL[status])}</span>
                                  </SubmitButton>
                                </form>
                              </td>
                            );
                          })}
                          <td className="px-4 py-2 text-right">
                            <span className="font-extrabold">{s.total ? Math.round((s.counts.mastered / columns.length) * 100) : 0}%</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-line px-4 py-3 text-[10px] font-bold text-muted">
                {TOPIC_STATUSES.map(k => <span key={k} className="flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${TOPIC_DOT[k]}`} />{t(TOPIC_LABEL[k])}</span>)}
                <span className="ml-auto">{t("Elevii și părinții văd progresul în portalul lor.")}</span>
              </div>
            </Card>
          )}
        </>
      )}
      {demo && <DemoNotice />}
    </div>
  );
}
