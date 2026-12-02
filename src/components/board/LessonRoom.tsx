import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { Whiteboard } from "./Whiteboard";
import { ScreenShare } from "./ScreenShare";
import { VideoCall } from "./VideoCall";
import { CallAttendance } from "@/components/call/CallAttendance";
import { DemoNotice } from "@/components/ui";
import { FocusToggle } from "./FocusToggle";
import { RecordLesson } from "./RecordLesson";
import { RecordingsSection } from "./RecordingsSection";
import { LessonLiveProvider } from "@/components/lesson/LessonLive";
import { LessonTools } from "@/components/lesson/LessonTools";
import { LessonOverlay } from "@/components/lesson/LessonOverlay";
import type { BoardRoom } from "@/lib/data/board";
import { formatDate, formatTime } from "@/lib/time";
import { getT } from "@/lib/i18n/server";

/** Lesson room: built-in video call, the teacher's screen share and the shared whiteboard. */
export async function LessonRoom({ room, backHref, backLabel, toolbar }: { room: BoardRoom; backHref: string; backLabel: string; toolbar?: ReactNode }) {
  const t = await getT();
  const { lesson, timezone: tz } = room;
  const isTeacher = room.me.role === "teacher";
  const live = room.mode === "live" && room.boardReady;

  return (
    <LessonLiveProvider lessonId={lesson.id} live={live} ready={room.liveReady} me={room.me} teacherId={room.teacherId}
      students={room.access.students} initial={room.liveState}>
    <div>
      <LessonOverlay />
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <Link href={backHref} aria-label={backLabel} title={backLabel} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-soft text-muted hover:text-primary">
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-[20px] font-display font-bold tracking-tight text-ink">{lesson.title}</h1>
            <p className="truncate text-[13px] text-muted">
              {formatDate(lesson.starts_at, tz, t.locale)} · {formatTime(lesson.starts_at, tz, t.locale)} - {formatTime(lesson.ends_at, tz, t.locale)}{room.subtitle ? ` · ${room.subtitle}` : ""}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <FocusToggle />
          {lesson.meeting_url && (
            <a href={lesson.meeting_url} target="_blank" rel="noopener noreferrer" className="tf-btn-ghost" title={t("Linkul extern salvat la lecție (Zoom, Meet…)")}>
              <ExternalLink className="h-4 w-4" /> {t("Link extern")}
            </a>
          )}
        </div>
      </div>

      {toolbar && <div data-focus-hide>{toolbar}</div>}

      {isTeacher && <LessonTools title={lesson.title} endsAt={lesson.ends_at} />}

      {room.mode === "live" && !room.boardReady && (
        <p className="mb-4 rounded-2xl border border-dashed border-[#f0c46b] bg-[#fff8e8] p-4 text-[12px] text-[#7a5208]">
          {isTeacher
            ? <>{t("Tabla partajată nu este activă încă: aplică migrarea")} <code>supabase/migrations/0006_lesson_whiteboard.sql</code> {t("în Supabase (SQL Editor). Până atunci apelul video, tabla și ecranul partajat funcționează doar la tine.")}</>
            : t("Sala online nu este activă încă: apelul video și tabla nu ajung la profesor. Anunță-l pe profesor.")}
        </p>
      )}

      <VideoCall lessonId={lesson.id} live={live} me={room.me} teacherId={room.teacherId} transport={room.transport} lessonTitle={lesson.title} access={room.access} />

      {isTeacher && room.mode === "live" && <CallAttendance lessonId={lesson.id} timezone={tz} />}

      <ScreenShare lessonId={lesson.id} live={live} me={room.me} teacherId={room.teacherId} />

      <Whiteboard lessonId={lesson.id} initial={room.board} live={live} me={room.me} title={lesson.title} access={room.access} />

      {isTeacher && (live || room.mode === "demo") && <RecordLesson lessonId={lesson.id} live={live} />}

      <p data-focus-hide className="mt-3 text-[11px] text-muted">
        {isTeacher
          ? room.access.ready
            ? t("Elevii intră în apel și văd tabla din pagina lecției din portalul lor. Pe tablă desenează doar elevii cărora le dai acces din „Acces elevi”. Cu „Partajează ecranul” elevii văd ecranul tău deasupra tablei.")
            : t("Elevii intră în apel și văd tabla din pagina lecției din portalul lor. Pot desena și ei pe tablă. Cu „Partajează ecranul” elevii văd ecranul tău deasupra tablei.")
          : room.access.ready
            ? t("Apelul video și tabla sunt comune cu profesorul: vezi în timp real ce scrie. Poți desena și tu când profesorul îți dă acces. Când profesorul îți partajează ecranul, îl vezi deasupra tablei.")
            : t("Apelul video și tabla sunt comune cu profesorul: vezi în timp real ce scrie și poți desena și tu. Când profesorul îți partajează ecranul, îl vezi deasupra tablei.")}
      </p>
      {room.mode === "live" && <RecordingsSection lessonId={lesson.id} timezone={tz} teacher={isTeacher} />}
      {room.mode === "demo" && <DemoNotice />}
    </div>
    </LessonLiveProvider>
  );
}
