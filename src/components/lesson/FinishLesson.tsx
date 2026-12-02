"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { useLessonLive } from "./LessonLive";
import { sendBoardPdf } from "./sendBoardPdf";

/** "Finish the lesson": first the whiteboard goes to the students as a PDF, then the closing form opens. */
export function FinishLesson({ href, title, className }: { href: string; title: string; className: string }) {
  const t = useT();
  const router = useRouter();
  const v = useLessonLive();
  const [busy, setBusy] = useState(false);
  const finish = async () => {
    if (busy) return;
    setBusy(true);
    if (v?.live && v.ready && v.isTeacher) {
      // Never block the teacher for long: after 15 s the form opens anyway.
      await Promise.race([sendBoardPdf(v.lessonId, title, v.state.boardPdf, v.update).catch(() => null), new Promise(r => setTimeout(r, 15_000))]);
    }
    router.push(href);
  };
  return (
    <button type="button" onClick={() => { void finish(); }} disabled={busy} className={className} data-testid="finish-lesson"
      title={t("Tabla pleacă la elevi ca PDF, apoi notezi prezența și rezumatul.")}>
      {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />} {busy ? t("Trimit tabla…") : t("Încheie lecția")}
    </button>
  );
}
