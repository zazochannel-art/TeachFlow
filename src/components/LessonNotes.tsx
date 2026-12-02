import { CheckCircle2, NotebookPen, XCircle } from "lucide-react";
import { Card, EmptyNote, Pill } from "@/components/ui";
import { formatDate, formatTime } from "@/lib/time";
import type { T } from "@/lib/i18n/core";
import type { Lesson, LessonAttendance } from "@/types/database";

/** Whether `studentId` was at `lesson`: their attendance row, else the lesson's own status. */
export function wasPresent(lesson: Lesson, attendance: LessonAttendance[], studentId?: string): boolean | null {
  if (lesson.status === "cancelled" || lesson.status === "scheduled") return null;
  // Without a student id: the rows are already only the signed-in student's own (RLS).
  const row = attendance.find(a => a.lesson_id === lesson.id && (!studentId || a.student_id === studentId));
  if (row) return row.present;
  return lesson.status === "completed";
}

/**
 * Past lessons of one student with the teacher's notes and their own attendance
 * (student home and parent portal).
 */
export function LessonNotes({ lessons, attendance, studentId, tz, t, limit = 8, empty }: {
  lessons: Lesson[]; attendance: LessonAttendance[]; studentId?: string; tz: string; t: T; limit?: number; empty: string;
}) {
  const past = lessons.filter(l => l.status !== "scheduled" && new Date(l.ends_at) <= new Date()).reverse().slice(0, limit);
  if (past.length === 0) return <EmptyNote>{empty}</EmptyNote>;
  return (
    <Card className="divide-y divide-line">
      {past.map(l => {
        const present = wasPresent(l, attendance, studentId);
        const label = l.status === "cancelled" ? t("Anulată") : present ? t("Prezent") : t("Absent");
        const tone = l.status === "cancelled" ? "gray" : present ? "green" : "red";
        return (
          <div key={l.id} className="px-4 py-3 text-[12px]">
            <div className="flex items-center gap-3">
              {present === false ? <XCircle className="h-4 w-4 shrink-0 text-[#c03a3a]" /> : <CheckCircle2 className={`h-4 w-4 shrink-0 ${l.status === "cancelled" ? "text-muted" : "text-[#1b8a5a]"}`} />}
              <div className="min-w-0 flex-1">
                <p className="truncate font-extrabold text-ink">{l.title}</p>
                <p className="text-[11px] text-muted">{formatDate(l.starts_at, tz, t.locale)}, {formatTime(l.starts_at, tz, t.locale)}{!l.student_id ? ` · ${t("lecție de grup")}` : ""}</p>
              </div>
              <Pill tone={tone}>{label}</Pill>
            </div>
            {l.summary && (
              <p className="ml-7 mt-2 flex gap-2 rounded-xl bg-soft px-3 py-2 text-[12px] text-ink">
                <NotebookPen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary-2" /><span className="whitespace-pre-line">{l.summary}</span>
              </p>
            )}
          </div>
        );
      })}
    </Card>
  );
}
