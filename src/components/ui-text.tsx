"use client";

import Link from "next/link";
import { ViewTransition, type ReactNode } from "react";
import { Plus, TrendingUp } from "lucide-react";
import type { CourseCard } from "@/lib/data/derive";
import { useT } from "@/lib/i18n/client";
import { Card, SubjectIcon } from "./ui-base";
import { colorVar } from "@/lib/colors";

// Shared UI pieces that carry their own text; client components so they can read the language.

/** Compact blue course/group card, as in the reference "classes" row. */
export function CourseTile({ card }: { card: CourseCard; index?: number }) {
  const t = useT();
  return (
    // Same name as the course card on /courses, so the tile morphs into it (view transition).
    <ViewTransition name={`course-${card.id}`} share="tf-morph" default="none">
    <Link
      href={`/courses#${card.id}`}
      style={colorVar(card.color)}
      className="tf-c-tile relative flex h-[138px] min-w-0 flex-col justify-between overflow-hidden rounded-card p-4 tf-lift"
    >
      <SubjectIcon kind={card.subject} className="pointer-events-none absolute -bottom-3 -right-3 h-20 w-20 opacity-[0.12]" />
      <div className="line-clamp-2 font-display text-[14px] font-bold uppercase leading-[1.15] tracking-tight" title={card.title}>{card.title}</div>

      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold text-white/90">
        <span className="flex min-w-0 items-center gap-1.5" title={t("{done} din {total} lecții ținute", { done: card.lessonsDone, total: card.lessonsTotal })}>
          <SubjectIcon kind={card.subject} className="h-3.5 w-3.5 shrink-0" /> {card.lessonsDone}/{card.lessonsTotal}
        </span>
        <span className="flex items-center gap-1.5" title={t("Progresul cursului")}>
          <TrendingUp className="h-3.5 w-3.5" /> {card.progress == null ? "—" : `${card.progress}%`}
        </span>
      </div>

      <div className="flex items-center justify-between">
        <div className="flex -space-x-1.5">
          {card.avatars.length ? card.avatars.map((a, i) => a.src ? (
            <span key={i} role="img" aria-label={a.name} className="h-7 w-7 rounded-full bg-white bg-cover bg-center ring-2 ring-white/25" style={{ backgroundImage: `url(${JSON.stringify(a.src)})` }} />
          ) : (
            <span key={i} title={a.name} className="tf-c-ink grid h-7 w-7 place-items-center rounded-full bg-white text-[9px] font-extrabold ring-2 ring-white/25">{a.initials}</span>
          )) : <span className="text-[10px] text-white/70">{t("Fără elevi")}</span>}
        </div>
        <div className="text-right text-[10px] leading-tight text-white/85">
          <strong className="block text-[11px] font-extrabold text-white">{card.studentCount}</strong>
          {t.n("elev|elevi|de elevi", card.studentCount)}
        </div>
      </div>
    </Link>
    </ViewTransition>
  );
}

export function CreateCourseTile({ label }: { label?: string }) {
  const t = useT();
  return (
    <Link href="/courses/new" className="flex h-[138px] flex-col items-center justify-center rounded-card border-2 border-dashed border-line p-4 text-ink transition-colors hover:border-primary hover:text-primary">
      <span className="tf-grad mb-2 grid h-9 w-9 place-items-center rounded-full"><Plus className="h-5 w-5" strokeWidth={2.4} /></span>
      <span className="whitespace-pre-line text-center text-[11px] font-extrabold uppercase leading-snug tracking-wide text-ink/75">{label ?? t("Creează un curs\nsau o grupă nouă")}</span>
    </Link>
  );
}

export function DemoNotice() {
  const t = useT();
  return <p className="mt-6 text-[11px] text-muted">{t("Mod demonstrativ · Supabase nu este configurat, iar datele afișate sunt exemple. Configurează .env.local pentru datele tale reale.")}</p>;
}

/** Inline editor panel opened via a URL parameter (?new=1, ?edit=id), closed by a link. */
export function Panel({ title, closeHref, children, aside }: { title: string; closeHref: string; children: ReactNode; aside?: ReactNode }) {
  const t = useT();
  return (
    <Card className="tf-rise mb-6 p-6">
      <div className="mb-5 flex items-center justify-between gap-3">
        <h2 className="font-display text-[14px] font-bold uppercase tracking-wide text-ink">{title}</h2>
        <div className="flex items-center gap-2">{aside}<Link href={closeHref} className="tf-btn-ghost px-3 py-1.5 text-[12px]">{t("Închide")}</Link></div>
      </div>
      {children}
    </Card>
  );
}

export function MigrationNotice({ table }: { table: string }) {
  const t = useT();
  return (
    <div className="mb-6 rounded-card border border-[#f3dfb3] bg-[#fff8e8] p-4 text-[12px] text-[#7a5410]">
      {t("Tabelul {table} nu există încă în baza ta de date. Aplică supabase/migrations/0002_homework_messages_payments.sql în Supabase SQL Editor pentru a activa această pagină.", { table })}
    </div>
  );
}

