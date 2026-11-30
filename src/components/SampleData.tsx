"use client";

import { useActionState, useState } from "react";
import { Sparkles, Trash2 } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { useToastOnOk } from "@/components/fx/Toaster";
import { loadSampleData, removeSampleData } from "@/lib/actions/samples";
import type { FormState } from "@/lib/actions/common";

/** "Încarcă exemple" button: fills the account with tagged sample data (see lib/actions/samples). */
export function LoadSamplesButton({ onGrad = false, demo = false }: { onGrad?: boolean; demo?: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState<FormState, FormData>(loadSampleData, {});
  useToastOnOk(state);
  return (
    <form action={action} className="inline-flex flex-col items-start gap-1.5">
      <button disabled={pending || demo} className={onGrad
        ? "inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white/15 px-4 py-2 text-[12px] font-extrabold uppercase tracking-wide text-white hover:bg-white/25 disabled:opacity-60"
        : "tf-btn inline-flex items-center gap-1.5"}>
        <Sparkles className="h-3.5 w-3.5" /> {pending ? t("Se adaugă…") : t("Încarcă exemple")}
      </button>
      {state.error && <p role="alert" className={`text-[11px] font-semibold ${onGrad ? "text-white" : "text-[#c03a3a]"}`}>{t(state.error)}</p>}
    </form>
  );
}

/** "Șterge exemplele" with a second click to confirm (no browser dialog). */
export function RemoveSamplesButton({ demo = false }: { demo?: boolean }) {
  const t = useT();
  const [state, action, pending] = useActionState<FormState, FormData>(removeSampleData, {});
  const [armed, setArmed] = useState(false);
  useToastOnOk(state);
  return (
    <form action={action} className="inline-flex flex-col items-start gap-1.5">
      {armed ? (
        <span className="inline-flex flex-wrap items-center gap-2">
          <button disabled={pending || demo} className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#c03a3a] px-4 py-2 text-[12px] font-extrabold text-white hover:brightness-110 disabled:opacity-60">
            <Trash2 className="h-3.5 w-3.5" /> {pending ? t("Se șterge…") : t("Da, șterge exemplele")}
          </button>
          <button type="button" onClick={() => setArmed(false)} className="cursor-pointer text-[12px] font-bold text-muted hover:text-ink">{t("Anulează")}</button>
        </span>
      ) : (
        <button type="button" disabled={demo} onClick={() => setArmed(true)} className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-line px-4 py-2 text-[12px] font-extrabold text-ink hover:bg-soft disabled:opacity-60">
          <Trash2 className="h-3.5 w-3.5" /> {t("Șterge exemplele")}
        </button>
      )}
      {state.error && <p role="alert" className="text-[11px] font-semibold text-[#c03a3a]">{t(state.error)}</p>}
    </form>
  );
}
