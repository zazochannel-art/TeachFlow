import Link from "next/link";
import { Check, ChevronRight } from "lucide-react";
import type { Workspace } from "@/lib/data/workspace";
import { totalLessons } from "@/lib/data/lesson-counts";
import { getT } from "@/lib/i18n/server";
import { LoadSamplesButton } from "@/components/SampleData";

interface Step { id: string; title: string; text: string; href: string; done: boolean }

/** First-run checklist built from the teacher's real data. Hidden once every step is done. Titles are Romanian source text. */
export function gettingStartedSteps(ws: Workspace): Step[] {
  const firstStudent = ws.students[0];
  return [
    { id: "profile", title: "Completează profilul", text: "Numele și fusul orar apar în orar și în mesaje.", href: "/settings", done: Boolean(ws.profile?.full_name?.trim()) },
    { id: "student", title: "Adaugă primul elev", text: "Nume și date de contact.", href: "/students?new=1", done: ws.students.length > 0 },
    { id: "course", title: "Creează un curs sau o grupă", text: "Materie, nivel și preț.", href: "/courses/new", done: ws.courses.length > 0 },
    { id: "enroll", title: "Înscrie elevul la curs", text: "Leagă elevii de cursurile lor.", href: firstStudent ? `/students?edit=${firstStudent.id}` : "/students", done: ws.enrollments.length > 0 },
    { id: "lesson", title: "Programează o lecție", text: "Poate fi și săptămânală, cu repetare.", href: "/calendar?new=1", done: ws.lessons.length > 0 || totalLessons(ws.lessonCounts) > 0 },
  ];
}

export async function GettingStarted({ steps, offerSamples = false }: { steps: Step[]; offerSamples?: boolean }) {
  const t = await getT();
  const done = steps.filter(s => s.done).length;
  if (done === steps.length) return null;
  const next = steps.find(s => !s.done)!;
  const pct = Math.round((done / steps.length) * 100);

  return (
    <section aria-labelledby="getting-started" className="mb-7 rounded-card tf-grad p-5 md:p-6 shadow-lift">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="getting-started" className="tf-display text-[18px]">{t("Primii pași în TeachFlow")}</h2>
          <p className="mt-1 text-[12px] text-white/85">{t("{done} din {total} pași gata. Următorul: {next}.", { done, total: steps.length, next: t(next.title).toLowerCase() })}</p>
        </div>
        <div className="flex flex-wrap items-start gap-2">
          {offerSamples && <LoadSamplesButton onGrad />}
          <Link href={next.href} className="inline-flex items-center gap-1.5 rounded-full tf-solid-white px-4 py-2 text-[12px] font-extrabold uppercase tracking-wide hover:brightness-95">
            {t("Continuă")} <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
      {offerSamples && <p className="mt-2 text-[11px] text-white/75">{t("Vrei să vezi mai întâi cum arată? Încarcă câțiva elevi, cursuri și lecții de exemplu. Le ștergi cu un clic.")}</p>}
      <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-white/15" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={t("Progres")}>
        <div className="h-full rounded-full bg-white" style={{ width: `${pct}%` }} />
      </div>
      <ol className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {steps.map((s, i) => (
          <li key={s.id}>
            <Link href={s.href} className={`flex h-full items-start gap-3 rounded-2xl p-3 transition-colors ${s.done ? "bg-white/5 text-white/60" : s.id === next.id ? "bg-white/15 hover:bg-white/20" : "bg-white/5 hover:bg-white/10"}`}>
              <span className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-extrabold ${s.done ? "bg-[#3fbf7f] text-white" : "bg-white/15"}`}>
                {s.done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}
              </span>
              <span className="min-w-0">
                <span className={`block text-[12.5px] font-bold ${s.done ? "line-through decoration-white/40" : ""}`}>{t(s.title)}</span>
                {!s.done && <span className="mt-0.5 block text-[11px] leading-snug text-white/65">{t(s.text)}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
