import Link from "next/link";
import { Card } from "@/components/ui";
import { ActionForm, ConfirmSubmit, SubmitButton } from "@/components/forms";
import { addTopic, deleteTopic, saveTopicNote, setTopicStatus } from "@/lib/actions/topics";
import { loadTopics } from "@/lib/data/topics";
import { sortTopics, topicSummary, TOPIC_LABEL, TOPIC_STATUSES } from "@/lib/topics";
import { TOPIC_DOT, TOPIC_TONE } from "@/components/TopicProgress";
import type { Workspace } from "@/lib/data/workspace";
import type { Student } from "@/types/database";
import type { T } from "@/lib/i18n/core";

/** One student's topics on the student card (migration 0039): set the state, add a note, add topics. */
export async function StudentTopics({ ws, student, t }: { ws: Workspace; student: Student; t: T }) {
  const demo = ws.mode === "demo";
  const all = await loadTopics("all", demo);
  if (!all.ready) return null;
  const mine = sortTopics(all.rows.filter(r => r.student_id === student.id));
  const known = [...new Set(all.rows.map(r => r.topic))].filter(x => !mine.some(m => m.topic === x)).slice(0, 200);
  const courses = ws.courses.filter(c => ws.enrollments.some(e => e.course_id === c.id && e.student_id === student.id && e.status === "active"));
  const s = topicSummary(mine);

  return (
    <div id="teme-elev" className="mt-6 scroll-mt-6 border-t border-line pt-5">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[13px] font-extrabold">{t("Progres pe teme")}</h3>
        <Link href={`/students/topics${courses[0] ? `?c=${courses[0].id}` : ""}`} className="text-[11px] font-bold text-primary">{t("Tabelul grupei")} →</Link>
      </div>
      <p className="mb-3 text-[12px] text-muted">{t("Marchează ce a stăpânit elevul și ce trebuie recapitulat. Elevul și părinții văd asta în portal.")}</p>
      {mine.length > 0 && (
        <Card className="mb-3 divide-y divide-line/70">
          <div className="flex items-center gap-3 px-4 py-3 text-[12px]">
            <div className="flex h-2 flex-1 overflow-hidden rounded-full bg-soft">
              {(["mastered", "learning", "review", "todo"] as const).map(k => s.counts[k] > 0 && <span key={k} className={TOPIC_DOT[k]} style={{ width: `${(s.counts[k] / s.total) * 100}%` }} />)}
            </div>
            <span className="shrink-0 font-bold text-muted">{t("{n} din {total} stăpânite", { n: s.counts.mastered, total: s.total })}</span>
          </div>
          {mine.map(r => (
            <div key={r.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-[12px]">
              <span className="min-w-[120px] flex-1 font-extrabold">{r.topic}</span>
              <div className="flex flex-wrap gap-1">
                {TOPIC_STATUSES.map(k => (
                  <form key={k} action={setTopicStatus}>
                    <input type="hidden" name="student_id" value={student.id} /><input type="hidden" name="topic" value={r.topic} /><input type="hidden" name="status" value={k} />
                    <SubmitButton className={`rounded-full px-2.5 py-1 text-[10px] font-extrabold ${r.status === k ? TOPIC_TONE[k] + " ring-1 ring-current" : "bg-soft text-muted hover:text-ink"}`}>{t(TOPIC_LABEL[k])}</SubmitButton>
                  </form>
                ))}
              </div>
              <form action={saveTopicNote} className="flex w-full items-center gap-2 sm:w-auto">
                <input type="hidden" name="id" value={r.id} />
                <input name="note" defaultValue={r.note ?? ""} maxLength={300} placeholder={t("Notă scurtă")} aria-label={t("Notă la {topic}", { topic: r.topic })} className="tf-input h-8 min-w-0 flex-1 py-1 text-[11px] sm:w-40" />
                <SubmitButton className="rounded-lg bg-soft px-2 py-1 text-[10px] font-bold text-muted hover:text-ink">{t("Salvează")}</SubmitButton>
              </form>
              <form action={deleteTopic}><input type="hidden" name="id" value={r.id} /><ConfirmSubmit label="×" confirm={t("Șterge")} className="px-2 py-1" /></form>
            </div>
          ))}
        </Card>
      )}
      <ActionForm action={addTopic} demo={demo} submitLabel={t("Adaugă tema")} resetOnOk className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_160px_160px]">
        <input type="hidden" name="student_id" value={student.id} />
        <input name="topic" required maxLength={80} list={`topics-${student.id}`} className="tf-input" aria-label={t("Temă nouă")} placeholder={t("Temă nouă, ex. Present Perfect")} />
        <datalist id={`topics-${student.id}`}>{known.map(k => <option key={k} value={k} />)}</datalist>
        <select name="status" defaultValue="learning" className="tf-input" aria-label={t("Stare")}>
          {TOPIC_STATUSES.map(k => <option key={k} value={k}>{t(TOPIC_LABEL[k])}</option>)}
        </select>
        <select name="course_id" defaultValue={courses[0]?.id ?? ""} className="tf-input" aria-label={t("Curs")}>
          <option value="">—</option>
          {courses.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
      </ActionForm>
    </div>
  );
}
