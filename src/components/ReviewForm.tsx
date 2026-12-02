"use client";

import { useState } from "react";
import { Star } from "lucide-react";
import { ActionForm } from "@/components/forms";
import { submitReview } from "@/lib/actions/reviews";
import { useT } from "@/lib/i18n/client";

/** A parent or student rates the teacher (migration 0039); the teacher approves before it is public. */
export function ReviewForm({ studentId, defaultName, existing, demo = false }: {
  studentId: string; defaultName: string; demo?: boolean;
  existing?: { rating: number; body: string; author_name: string; status: "pending" | "approved" | "hidden" } | null;
}) {
  const t = useT();
  const [rating, setRating] = useState(existing?.rating ?? 5);
  const [hover, setHover] = useState(0);
  const shown = hover || rating;
  return (
    <div>
      {existing && (
        <p className={`mb-3 rounded-xl px-3 py-2 text-[11px] font-bold ${existing.status === "approved" ? "bg-[#e7f7ef] text-[#1b8a5a]" : "bg-[#fff4de] text-[#a2660a]"}`}>
          {existing.status === "approved" ? t("Recenzia ta apare pe pagina profesorului. Mulțumim!") : existing.status === "hidden" ? t("Profesorul a ales să nu afișeze recenzia. O poți modifica.") : t("Recenzia așteaptă aprobarea profesorului.")}
        </p>
      )}
      <ActionForm action={submitReview} demo={demo} submitLabel={existing ? t("Actualizează recenzia") : t("Trimite recenzia")} className="flex flex-col gap-3">
        <input type="hidden" name="student_id" value={studentId} />
        <input type="hidden" name="rating" value={rating} />
        <div className="flex items-center gap-1" role="radiogroup" aria-label={t("Câte stele dai")} onMouseLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map(n => (
            <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={t.n("{n} stea|{n} stele|{n} de stele", n)}
              onClick={() => setRating(n)} onMouseEnter={() => setHover(n)} className="cursor-pointer p-0.5">
              <Star className={`h-7 w-7 ${n <= shown ? "text-[#f5a623]" : "text-[#d9d3dc]"}`} fill="currentColor" />
            </button>
          ))}
        </div>
        <textarea name="body" required minLength={10} maxLength={1000} rows={4} defaultValue={existing?.body ?? ""} className="tf-input" aria-label={t("Recenzia ta")}
          placeholder={t("Ce v-a plăcut? Ce s-a schimbat de când învață cu profesorul?")} />
        <input name="name" required minLength={2} maxLength={60} defaultValue={existing?.author_name ?? defaultName} className="tf-input" aria-label={t("Semnătura")}
          placeholder={t("Semnătura, ex. Mama lui Andrei")} />
        <p className="text-[10px] text-muted">{t("Pe pagina publică apar doar stelele, textul și semnătura aleasă de tine.")}</p>
      </ActionForm>
    </div>
  );
}
