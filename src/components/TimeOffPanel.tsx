import { Palmtree } from "lucide-react";
import { ActionForm, ConfirmSubmit } from "@/components/forms";
import { Field } from "@/components/ui";
import { deleteTimeOff, saveTimeOff } from "@/lib/actions/timeoff";
import type { T } from "@/lib/i18n/core";
import { periodDays, type TimeOff, type TimeOffAction } from "@/lib/timeoff";

const actionLabel: Record<TimeOffAction, string> = {
  cancel: "Anulează lecțiile din perioadă",
  move: "Mută lecțiile după vacanță",
  keep: "Lasă lecțiile cum sunt"
};
const actionHint: Record<TimeOffAction, string> = {
  cancel: "Lecțiile programate în aceste zile devin „Anulată”.",
  move: "Fiecare lecție trece în aceeași zi a săptămânii și la aceeași oră, în prima săptămână liberă de după vacanță.",
  keep: "Doar marchezi zilele; lecțiile le muți tu."
};
const doneLabel: Record<TimeOffAction, string | null> = {
  cancel: "{n} lecție anulată|{n} lecții anulate|{n} de lecții anulate",
  move: "{n} lecție mutată|{n} lecții mutate|{n} de lecții mutate",
  keep: null
};

/** "12 dec. – 18 dec." for a period; one day when both ends match. */
export function periodLabel(p: Pick<TimeOff, "starts_on" | "ends_on">, locale: string) {
  const f = (key: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${key}T12:00:00Z`));
  return p.starts_on === p.ends_on ? f(p.starts_on) : `${f(p.starts_on)} – ${f(p.ends_on)}`;
}

/** Days off in the calendar: the form for a new period and the list of the coming ones. */
export function TimeOffPanel({ periods, today, demo, t }: { periods: TimeOff[]; today: string; demo: boolean; t: T }) {
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
      <ActionForm action={saveTimeOff} demo={demo} submitLabel={t("Salvează perioada")} resetOnOk>
        <Field label={t("Prima zi liberă")} htmlFor="starts_on"><input id="starts_on" name="starts_on" type="date" required min={today} defaultValue={today} className="tf-input" /></Field>
        <Field label={t("Ultima zi liberă")} htmlFor="ends_on"><input id="ends_on" name="ends_on" type="date" required min={today} defaultValue={today} className="tf-input" /></Field>
        <Field label={t("Motiv (îl văd elevii și părinții)")} htmlFor="note" wide><input id="note" name="note" maxLength={200} placeholder={t("ex. Vacanța de iarnă")} className="tf-input" /></Field>
        <fieldset className="grid gap-2 sm:col-span-2">
          <legend className="tf-label">{t("Ce se întâmplă cu lecțiile")}</legend>
          {(["cancel", "move", "keep"] as const).map(a => (
            <label key={a} className="flex cursor-pointer items-start gap-3 rounded-2xl bg-soft p-3.5">
              <input type="radio" name="lesson_action" value={a} defaultChecked={a === "cancel"} className="mt-0.5 h-4 w-4 accent-primary" />
              <span>
                <span className="block text-[13px] font-bold text-ink">{t(actionLabel[a])}</span>
                <span className="mt-0.5 block text-[12px] text-muted">{t(actionHint[a])}</span>
              </span>
            </label>
          ))}
        </fieldset>
        <p className="text-[12px] text-muted sm:col-span-2">{t("Elevii și părinții primesc o notificare, iar în portalul lor apare perioada. Pe pagina publică nu se mai pot programa lecții în aceste zile.")}</p>
      </ActionForm>
      <div>
        <h3 className="mb-3 font-display text-[12px] font-bold uppercase tracking-wide text-muted">{t("Perioadele tale libere")}</h3>
        {!periods.length && <p className="rounded-2xl bg-soft p-4 text-[12px] text-muted">{t("Nicio perioadă liberă planificată.")}</p>}
        <ul className="space-y-2">
          {periods.map(p => (
            <li key={p.id} className="flex items-start gap-3 rounded-2xl bg-soft p-3.5">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-tint text-primary-2"><Palmtree className="h-4 w-4" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-extrabold">{periodLabel(p, t.locale)}</span>
                <span className="block text-[11px] text-muted">
                  {[p.note, t.n("{n} zi|{n} zile|{n} de zile", periodDays(p)),
                    p.lessons_affected && doneLabel[p.lesson_action] ? t.n(doneLabel[p.lesson_action]!, p.lessons_affected) : ""
                  ].filter(Boolean).join(" · ")}
                </span>
              </span>
              {!demo && p.ends_on >= today && (
                <form action={deleteTimeOff}><input type="hidden" name="id" value={p.id} /><ConfirmSubmit label={t("Șterge")} confirm={t("Șterge perioada")} className="px-2.5 py-1.5" /></form>
              )}
            </li>
          ))}
        </ul>
        {periods.length > 0 && <p className="mt-3 text-[11px] text-muted">{t("Ștergerea unei perioade nu readuce lecțiile anulate sau mutate.")}</p>}
      </div>
    </div>
  );
}
