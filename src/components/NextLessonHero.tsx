"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CalendarPlus, Clock, Video } from "lucide-react";
import { Avatar } from "@/components/ui";
import { colorVar } from "@/lib/colors";
import { useT } from "@/lib/i18n/client";

export interface HeroLesson {
  id: string;
  title: string;
  subtitle: string;
  startsAt: string;
  endsAt: string;
  /** "14:00 - 15:00", or "joi, 14:00 - 15:00" when it is not today. */
  when: string;
  color: string;
  people: Array<{ name: string; src: string | null }>;
}

function useNow(stepMs = 30000) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, stepMs);
    return () => { clearTimeout(first); clearInterval(id); };
  }, [stepMs]);
  return now;
}

/** Big card at the top of the dashboard: the lesson in progress or the next one, with a countdown. */
export function NextLessonHero({ lesson, greeting }: { lesson: HeroLesson | null; greeting: string }) {
  const t = useT();
  const now = useNow();

  if (!lesson) {
    return (
      <div className="tf-rise mb-7 flex flex-wrap items-center justify-between gap-4 rounded-card border border-line bg-panel p-5 sm:p-7">
        <div>
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-muted">{greeting}</p>
          <h2 className="tf-display mt-2 text-[20px] text-ink sm:text-[24px]">{t("Nicio lecție programată în curând")}</h2>
          <p className="mt-1 text-[12px] text-muted">{t("Programează următoarea lecție și o vei vedea aici.")}</p>
        </div>
        <Link href="/calendar?new=1" className="tf-btn"><CalendarPlus className="h-4 w-4" /> {t("Programează o lecție")}</Link>
      </div>
    );
  }

  const start = new Date(lesson.startsAt).getTime();
  const end = new Date(lesson.endsAt).getTime();
  const running = now != null && now >= start && now < end;
  const mins = now == null ? null : Math.max(0, Math.round(((running ? end : start) - now) / 60000));
  const span = (m: number) => m < 60 ? t("{n} min", { n: m }) : m < 24 * 60 ? t("{h} h {m} min", { h: Math.floor(m / 60), m: m % 60 }) : t("{n} zile", { n: Math.round(m / 1440) });
  const countdown = mins == null ? "" : running ? t("În desfășurare · mai sunt {time}", { time: span(mins) }) : mins === 0 ? t("Începe acum") : t("Începe în {time}", { time: span(mins) });
  const soon = running || (mins != null && mins <= 15);

  // A "ticket": gradient stub with the lesson on the left, perforated edge, actions on the right.
  return (
    <div style={colorVar(lesson.color)} className="tf-grad tf-grad-flow tf-rise relative mb-7 overflow-hidden rounded-card shadow-lift">
      <span aria-hidden className="tf-float pointer-events-none absolute -right-16 -top-24 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
      <span aria-hidden className="tf-sheen pointer-events-none absolute inset-0" />
      <div className="relative flex flex-col sm:flex-row">
        <div className="min-w-0 flex-1 p-5 sm:p-7">
          <p className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-wider text-white/85">
            <span className="tf-c-dot h-2.5 w-2.5 rounded-full ring-2 ring-white/70" />
            {greeting ? `${greeting} · ` : ""}{running ? t("Lecția de acum") : t("Următoarea lecție")}
          </p>
          <h2 className="tf-display mt-3 truncate text-[26px] italic sm:text-[36px]">{lesson.title}</h2>
          <p className="mt-2 truncate text-[13px] font-semibold text-white/90">{[lesson.when, lesson.subtitle].filter(Boolean).join(" · ")}</p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {lesson.people.length > 0 && (
              <div className="flex -space-x-2">
                {lesson.people.slice(0, 4).map((p, i) => <Avatar key={i} name={p.name} src={p.src} size={30} className="ring-2 ring-white/50" />)}
              </div>
            )}
            {countdown && (
              <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-extrabold uppercase tracking-wide ${soon ? "tf-solid-white" : "bg-black/20"}`}>
                <Clock className="h-3.5 w-3.5" /> {countdown}
              </span>
            )}
          </div>
        </div>
        {/* Perforation: dashed line with a notch cut out at each end. */}
        <div aria-hidden className="relative mx-5 border-t-2 border-dashed border-black/25 sm:mx-0 sm:my-5 sm:border-l-2 sm:border-t-0">
          <span className="absolute -left-[31px] -top-[11px] h-5 w-5 rounded-full bg-canvas sm:-left-[11px] sm:-top-[31px]" />
          <span className="absolute -right-[31px] -top-[11px] h-5 w-5 rounded-full bg-canvas sm:-bottom-[31px] sm:-left-[11px] sm:right-auto sm:top-auto" />
        </div>
        <div className="flex shrink-0 flex-row flex-wrap items-center gap-2 p-5 sm:w-[230px] sm:flex-col sm:items-stretch sm:justify-center sm:p-7">
          <Link href={`/classroom/${lesson.id}`} className="inline-flex items-center justify-center gap-2 tf-solid-white rounded-full px-5 py-3 text-[12px] font-extrabold uppercase tracking-wide shadow-md hover:brightness-95">
            <Video className="h-4 w-4" fill="currentColor" /> {t("Intră în lecție")}
          </Link>
          <Link href={`/calendar?lesson=${lesson.id}`} className="inline-flex items-center justify-center rounded-full border-[1.5px] border-white/70 px-5 py-2.5 text-[12px] font-extrabold uppercase tracking-wide hover:bg-white/10">{t("Detalii")}</Link>
        </div>
      </div>
    </div>
  );
}
