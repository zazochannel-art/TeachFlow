"use client";

import { useActionState, useEffect, useState } from "react";
import { Check, Copy, Link2, Power, RefreshCw, Share2 } from "lucide-react";
import { createCourseJoinLink, setCourseJoinLinkActive } from "@/lib/actions/invites";
import { SubmitButton } from "@/components/forms";
import type { FormState } from "@/lib/actions/common";
import { useT } from "@/lib/i18n/client";

/** One course's shareable sign-up link: create, copy/share, make a new one, switch off/on. */
export function CourseJoinLink({ courseId, courseTitle, url, active, joins, courseActive, demo, ready }: {
  courseId: string; courseTitle: string; url: string | null; active: boolean; joins: number; courseActive: boolean; demo: boolean; ready: boolean;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(createCourseJoinLink, {});
  const [copied, setCopied] = useState(false);
  const [confirmNew, setConfirmNew] = useState(false);
  const [canShare, setCanShare] = useState(false);
  // Known only in the browser (phones): checked after hydration so server and client HTML match.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setCanShare(typeof navigator.share === "function"), []);
  const t = useT();

  async function copy() {
    if (!url) return;
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* clipboard blocked: the field stays selectable */ }
  }
  async function share() {
    if (!url) return;
    try { await navigator.share({ title: courseTitle, text: t("Înscrie-te la cursul „{course}”:", { course: courseTitle }), url }); } catch { /* cancelled */ }
  }

  if (!ready && !demo) {
    return <p className="rounded-xl bg-[#fff8e8] p-3 text-[12px] text-[#7a5410]">{t("Aplică migrarea 0031 în Supabase ca să poți crea linkuri de înscriere.")}</p>;
  }

  return (
    <div>
      <p className="mb-3 text-[12px] text-muted">{t("Trimite linkul elevilor (WhatsApp, Telegram, email). Fiecare își face singur contul și apare automat la Elevi, înscris în acest curs.")}</p>
      {url ? (
        <>
          <div className="flex flex-wrap gap-2">
            <input readOnly value={url} aria-label={t("Link de înscriere")} className={`tf-input min-w-0 flex-1 font-mono text-[12px] ${active ? "" : "line-through opacity-60"}`} onFocus={e => e.currentTarget.select()} />
            <button type="button" onClick={copy} className="tf-btn shrink-0" disabled={!active}>{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? t("Copiat") : t("Copiază")}</button>
            {canShare && active && (
              <button type="button" onClick={share} className="tf-btn-ghost shrink-0"><Share2 className="h-4 w-4" /> {t("Trimite")}</button>
            )}
          </div>
          <p className="mt-2 text-[11px] text-muted">
            {active ? t.n("{n} elev s-a înscris prin acest link|{n} elevi s-au înscris prin acest link|{n} de elevi s-au înscris prin acest link", joins) : t("Linkul este oprit: nimeni nou nu se mai poate înscrie.")}
            {active && !courseActive && <> · <b className="text-[#c03a3a]">{t("Cursul este inactiv, linkul nu funcționează până îl activezi.")}</b></>}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <form action={setCourseJoinLinkActive}>
              <input type="hidden" name="course_id" value={courseId} />
              <input type="hidden" name="active" value={String(!active)} />
              <SubmitButton className="tf-btn-ghost px-3 py-1.5 text-[12px]"><Power className="h-3.5 w-3.5" /> {active ? t("Oprește linkul") : t("Pornește linkul")}</SubmitButton>
            </form>
            <form action={action} onSubmit={e => { if (!confirmNew) { e.preventDefault(); setConfirmNew(true); setTimeout(() => setConfirmNew(false), 4000); } }}>
              <input type="hidden" name="course_id" value={courseId} />
              <button className={confirmNew ? "cursor-pointer rounded-xl bg-[#c03a3a] px-3 py-1.5 text-[12px] font-bold text-white" : "tf-btn-ghost px-3 py-1.5 text-[12px]"} disabled={pending || demo}>
                <RefreshCw className="inline h-3.5 w-3.5" /> {pending ? t("Se creează…") : confirmNew ? t("Linkul vechi nu va mai merge. Confirmi?") : t("Generează alt link")}
              </button>
            </form>
          </div>
        </>
      ) : (
        <form action={action} className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="course_id" value={courseId} />
          <button className="tf-btn" disabled={pending || demo}><Link2 className="h-4 w-4" /> {pending ? t("Se creează…") : t("Creează link de înscriere")}</button>
          {demo && <span className="text-[11px] text-muted">{t("Indisponibil în modul demonstrativ.")}</span>}
        </form>
      )}
      {state.error && <p role="alert" className="mt-3 text-[12px] font-semibold text-[#c03a3a]">{t(state.error)}</p>}
      {state.ok && <p className="mt-3 text-[12px] font-semibold text-[#1b8a5a]">{t(state.ok)}</p>}
    </div>
  );
}
