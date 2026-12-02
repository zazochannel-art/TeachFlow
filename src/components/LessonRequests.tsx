import { ArrowRight, CalendarClock, Check, X } from "lucide-react";
import { ActionForm, SubmitButton } from "@/components/forms";
import { Avatar, Card, Field, Pill, SectionTitle } from "@/components/ui";
import { answerLessonRequest } from "@/lib/actions/lessons";
import { requestLessonMove } from "@/lib/actions/student";
import type { FeedItem } from "@/lib/data/derive";
import type { Workspace } from "@/lib/data/workspace";
import { dateKey, formatDate, formatTime } from "@/lib/time";
import type { T } from "@/lib/i18n/core";
import type { Lesson, LessonRequest } from "@/types/database";

const when = (iso: string, tz: string, t: T) => `${formatDate(iso, tz, t.locale)}, ${formatTime(iso, tz, t.locale)}`;
const statusPill = (r: LessonRequest, t: T) => r.status === "pending"
  ? <Pill tone="amber">{t("În așteptare")}</Pill>
  : r.status === "accepted" ? <Pill tone="green">{t("Acceptată")}</Pill> : <Pill tone="gray">{t("Refuzată")}</Pill>;

/** Pending requests that still make sense: the lesson is scheduled and has not started. */
export function openRequests(requests: LessonRequest[], lessons: Lesson[], now = new Date()) {
  const lesson = new Map(lessons.map(l => [l.id, l]));
  return requests.filter(r => {
    const l = lesson.get(r.lesson_id);
    return r.status === "pending" && l && l.status === "scheduled" && new Date(l.starts_at) > now;
  });
}

/** Dashboard task for the teacher. */
export function requestTasks(ws: Workspace, requests: LessonRequest[], t: T): FeedItem[] {
  const open = openRequests(requests, ws.lessons);
  if (!open.length) return [];
  const name = ws.students.find(s => s.id === open[0].student_id)?.full_name ?? t("Elev");
  return [{
    id: "t-moves", kind: "lesson", emphasis: String(open.length),
    title: open.length > 1 ? t("Cereri de mutare a lecțiilor") : name,
    body: open.length > 1 ? t("elevi sau părinți cer altă oră") : t("cere mutarea lecției pe {when}", { when: when(open[0].proposed_starts_at, ws.timezone, t) }),
    href: "/calendar#cereri"
  }];
}

/** Calendar (teacher): the pending requests, each accepted or declined with one click. */
export function TeacherRequests({ ws, requests, t }: { ws: Workspace; requests: LessonRequest[]; t: T }) {
  const open = openRequests(requests, ws.lessons);
  if (!open.length) return null;
  const lesson = new Map(ws.lessons.map(l => [l.id, l]));
  const student = new Map(ws.students.map(s => [s.id, s]));
  const btn = "inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-[12px] font-bold";
  return (
    <section id="cereri" className="mb-6 scroll-mt-6">
      <SectionTitle>{t("Cereri de mutare")}</SectionTitle>
      <Card className="divide-y divide-line/70 overflow-hidden">
        {open.map(r => {
          const l = lesson.get(r.lesson_id)!;
          const s = student.get(r.student_id);
          return (
            <div key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3.5 sm:px-5">
              <Avatar name={s?.full_name ?? "?"} src={s?.avatar_url} size={38} />
              <div className="min-w-0 flex-1 text-[12px]">
                <p className="font-extrabold">{s?.full_name ?? t("Elev")}{r.from_parent && <span className="font-semibold text-muted"> · {t("prin părinte")}</span>} · {l.title}</p>
                <p className="flex flex-wrap items-center gap-1.5 text-muted">
                  <span className="line-through">{when(l.starts_at, ws.timezone, t)}</span>
                  <ArrowRight className="h-3 w-3" />
                  <span className="font-bold text-ink">{when(r.proposed_starts_at, ws.timezone, t)}</span>
                </p>
                {r.message && <p className="mt-1 text-ink">“{r.message}”</p>}
                {!l.student_id && <p className="mt-1 text-[11px] text-[#8a5a00]">{t("Lecție de grup: se mută pentru toată grupa.")}</p>}
              </div>
              <div className="flex items-center gap-2">
                <form action={answerLessonRequest}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="answer" value="accept" />
                  <SubmitButton className={`${btn} bg-primary text-white hover:bg-primary-2`}><Check className="h-3.5 w-3.5" /> {t("Acceptă")}</SubmitButton>
                </form>
                <form action={answerLessonRequest}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="answer" value="decline" />
                  <SubmitButton className={`${btn} bg-soft text-ink hover:bg-tint`}><X className="h-3.5 w-3.5" /> {t("Refuză")}</SubmitButton>
                </form>
              </div>
            </div>
          );
        })}
      </Card>
    </section>
  );
}

/** Student and parent portals: ask to move one of the next lessons, and see the answers. */
export function PortalMoveLesson({ lessons, requests, studentId, tz, t, demo }: { lessons: Lesson[]; requests: LessonRequest[]; studentId?: string; tz: string; t: T; demo: boolean }) {
  const now = new Date();
  const movable = lessons.filter(l => l.status === "scheduled" && new Date(l.starts_at) > now).slice(0, 12);
  const mine = requests.filter(r => !studentId || r.student_id === studentId).slice(0, 4);
  const title = new Map(lessons.map(l => [l.id, l.title]));
  if (!movable.length && !mine.length) return null;
  const first = movable[0];
  const defaultWhen = first ? `${dateKey(new Date(first.starts_at), tz)}T${formatTime(first.starts_at, tz, "ro")}` : "";
  return (
    <section>
      <SectionTitle>{t("Mută o lecție")}</SectionTitle>
      <Card className="p-4">
        {mine.length > 0 && (
          <div className="mb-4 space-y-2.5">
            {mine.map(r => (
              <div key={r.id} className="flex items-start gap-2.5 text-[12px]">
                <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-primary-2" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-extrabold">{title.get(r.lesson_id) ?? t("Lecție")}</p>
                  <p className="text-muted">{t("pe {when}", { when: when(r.proposed_starts_at, tz, t) })}</p>
                </div>
                {statusPill(r, t)}
              </div>
            ))}
          </div>
        )}
        {movable.length > 0 && (
          <details className={mine.length ? "border-t border-line/70 pt-3" : ""}>
            <summary className="cursor-pointer text-[12px] font-extrabold text-primary-2">{t("Cere altă oră")}</summary>
            <div className="mt-3">
              <ActionForm action={requestLessonMove} demo={demo} resetOnOk className="flex flex-col gap-3" submitLabel={t("Trimite cererea")}>
                {studentId && <input type="hidden" name="student_id" value={studentId} />}
                <input type="hidden" name="tz" value={tz} />
                <Field label={t("Lecția")} htmlFor="mv_lesson">
                  <select id="mv_lesson" name="lesson_id" required className="tf-input">
                    {movable.map(l => <option key={l.id} value={l.id}>{l.title} · {when(l.starts_at, tz, t)}</option>)}
                  </select>
                </Field>
                <Field label={t("Ora dorită")} htmlFor="mv_when"><input id="mv_when" name="when" type="datetime-local" required defaultValue={defaultWhen} className="tf-input" /></Field>
                <Field label={t("Motiv (opțional)")} htmlFor="mv_msg"><input id="mv_msg" name="message" maxLength={500} className="tf-input" placeholder={t("ex. am concurs în ziua aceea")} /></Field>
              </ActionForm>
            </div>
          </details>
        )}
      </Card>
    </section>
  );
}
