import { ActionForm } from "@/components/forms";
import { Field } from "@/components/ui";
import { sendGroupMessage } from "@/lib/actions/messages";
import type { Workspace } from "@/lib/data/workspace";
import type { T } from "@/lib/i18n/core";

/** Message to every active student of a group, their parents, or both. */
export function GroupMessageForm({ ws, courseId, t }: { ws: Workspace; courseId?: string; t: T }) {
  const count = (id: string) => ws.enrollments.filter(e => e.course_id === id && e.status === "active").length;
  const courses = ws.courses.filter(c => c.is_active && count(c.id) > 0);
  return (
    <ActionForm action={sendGroupMessage} demo={ws.mode === "demo"} resetOnOk className="flex flex-col gap-4" submitLabel={t("Trimite grupei")}>
      <Field label={t("Grupa")} htmlFor="gm_course">
        <select id="gm_course" name="course_id" required defaultValue={courseId ?? courses[0]?.id ?? ""} className="tf-input">
          {courses.map(c => <option key={c.id} value={c.id}>{c.title} · {t.n("{n} elev|{n} elevi|{n} de elevi", count(c.id))}</option>)}
        </select>
      </Field>
      <fieldset>
        <legend className="mb-2 text-[11px] font-bold uppercase tracking-wide text-muted">{t("Către")}</legend>
        <div className="flex flex-wrap gap-2">
          {([["both", "Elevi și părinți"], ["students", "Doar elevi"], ["parents", "Doar părinți"]] as const).map(([v, label]) => (
            <label key={v} className="cursor-pointer">
              <input type="radio" name="to" value={v} defaultChecked={v === "both"} className="peer sr-only" />
              <span className="inline-block rounded-full bg-soft px-3.5 py-2 text-[12px] font-bold peer-checked:bg-primary peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-primary">{t(label)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field label={t("Mesaj")} htmlFor="gm_body">
        <textarea id="gm_body" name="body" required rows={4} maxLength={4000} className="tf-input" placeholder={t("ex. Mâine lecția începe la 17:30, nu la 17:00.")} />
      </Field>
      <p className="text-[11px] text-muted">{t("Fiecare primește mesajul în conversația sa, iar răspunsurile vin aici, ca de obicei.")}</p>
    </ActionForm>
  );
}
