import { ActionForm } from "@/components/forms";
import { Avatar, Field } from "@/components/ui";
import { closeLesson } from "@/lib/actions/lessons";
import type { Workspace } from "@/lib/data/workspace";
import { addDays, dateKey } from "@/lib/time";
import { getT } from "@/lib/i18n/server";
import type { Lesson, LessonAttendance } from "@/types/database";

/** The students of a lesson: its own student, or the active students of its course. */
export function lessonParticipants(ws: Workspace, lesson: Lesson) {
  const ids = lesson.student_id
    ? [lesson.student_id]
    : ws.enrollments.filter(e => e.course_id === lesson.course_id && e.status === "active").map(e => e.student_id);
  return ids.map(id => ws.students.find(s => s.id === id)).filter(Boolean) as Workspace["students"];
}

/**
 * "Încheie lecția": who was there, what was done and (optionally) the homework, in one form.
 * Opened from the lesson panel in the calendar and from the lesson room.
 */
export async function CloseLessonForm({ ws, lesson, attendance, back }: { ws: Workspace; lesson: Lesson; attendance: LessonAttendance[]; back?: string }) {
  const t = await getT();
  const people = lessonParticipants(ws, lesson);
  const known = new Map(attendance.filter(a => a.lesson_id === lesson.id).map(a => [a.student_id, a.present]));
  const closed = lesson.status === "completed" || lesson.status === "no_show";
  const nextWeek = addDays(dateKey(new Date(lesson.starts_at), ws.timezone), 7);
  return (
    <ActionForm action={closeLesson} demo={ws.mode === "demo"} className="flex flex-col gap-4" submitLabel={closed ? t("Salvează notițele") : t("Încheie lecția")}>
      <input type="hidden" name="id" value={lesson.id} />
      {back && <input type="hidden" name="back" value={back} />}
      {people.length > 0 && (
        <fieldset>
          <legend className="mb-2 text-[11px] font-extrabold uppercase tracking-wide text-muted">{t("Prezența")}</legend>
          <div className="flex flex-wrap gap-2">
            {people.map(s => (
              <label key={s.id} className="flex cursor-pointer items-center gap-2 rounded-full border border-line bg-soft py-1 pl-1 pr-3 text-[12px] font-bold has-[:checked]:border-primary has-[:checked]:bg-tint has-[:checked]:text-primary-2">
                <input type="checkbox" name="present" value={s.id} defaultChecked={known.get(s.id) ?? lesson.status !== "no_show"} className="sr-only" />
                <Avatar name={s.full_name} src={s.avatar_url} size={24} />{s.full_name}
              </label>
            ))}
          </div>
          <p className="mt-1.5 text-[11px] text-muted">{t("Bifat = a fost la lecție. Debifează cine a lipsit.")}</p>
        </fieldset>
      )}
      <Field label={t("Ce ați făcut azi (văd elevii și părinții)")} htmlFor="summary">
        <textarea id="summary" name="summary" rows={3} defaultValue={lesson.summary ?? ""} maxLength={4000} className="tf-input" placeholder={t("ex. Present Perfect: exerciții orale, 10 propoziții scrise. Data viitoare: test scurt.")} />
      </Field>
      <details className="rounded-xl bg-soft px-4 py-3" open={!closed}>
        <summary className="cursor-pointer text-[12px] font-extrabold">{closed ? t("Dă încă o temă (opțional)") : t("Temă pentru acasă (opțional)")}</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1fr)_170px]">
          <Field label={t("Tema")} htmlFor="hw_title"><input id="hw_title" name="hw_title" maxLength={160} className="tf-input" placeholder={t("ex. Exercițiile 3-5, pagina 42")} /></Field>
          <Field label={t("Termen")} htmlFor="hw_due"><input id="hw_due" name="hw_due" type="date" defaultValue={nextWeek} className="tf-input" /></Field>
          <div className="sm:col-span-2"><Field label={t("Detalii")} htmlFor="hw_description"><textarea id="hw_description" name="hw_description" rows={2} maxLength={4000} className="tf-input" /></Field></div>
        </div>
        <p className="mt-2 text-[11px] text-muted">{people.length > 1 ? t("Tema ajunge la toți elevii lecției.") : t("Tema ajunge la elev și apare în portalul lui.")}</p>
      </details>
    </ActionForm>
  );
}
