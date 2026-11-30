import { type NextRequest } from "next/server";
import { loadParentPortal, lessonsOfChild } from "@/lib/data/parent";
import { loadMyQuizAssignments } from "@/lib/data/quizzes";
import { demoProgress, loadPortalProgress } from "@/lib/data/progress";
import { buildMonthlyReport, isMonthKey, monthRange, previousMonth } from "@/lib/reports/monthly";
import { buildReportPdf, reportFileName } from "@/lib/reports/pdf";
import { pdfResponse, progressSummary } from "@/lib/reports/response";
import { dateKey } from "@/lib/time";
import { getT } from "@/lib/i18n/server";

/**
 * The parent's PDF progress report for one child and month (?c=<student>&month=YYYY-MM): the
 * previous month by default, or the current one so far. RLS gives only the parent's own children.
 */
export async function GET(request: NextRequest) {
  const [p, t, quizData] = await Promise.all([loadParentPortal(), getT(), loadMyQuizAssignments()]);
  const sp = request.nextUrl.searchParams;
  const child = p.children.find(c => c.studentId === sp.get("c")) ?? p.children[0];
  if (!child) return new Response("Not found", { status: 404 });
  const tz = p.timezone;
  const now = new Date();
  // The portal holds the last 60 days of lessons: this month and the one before.
  const allowed = [previousMonth(now, tz), dateKey(now, tz).slice(0, 7)];
  const m = sp.get("month");
  const month = isMonthKey(m) && allowed.includes(m) ? m : allowed[0];
  const { end } = monthRange(month, tz);
  const lessons = lessonsOfChild(p, child.studentId);
  const homework = p.homework.filter(h => h.student_id === child.studentId);
  const report = buildMonthlyReport({
    timezone: tz, month, studentName: child.name, teacherName: child.teacherName,
    courses: p.courses,
    lessons: lessons.filter(l => new Date(l.starts_at) < end),
    homework,
    quizzes: quizData.assignments.filter(a => a.student_id === child.studentId),
    payments: p.payments.filter(x => x.student_id === child.studentId),
    nextMonthLessons: lessons.filter(l => l.status === "scheduled" && new Date(l.starts_at) >= end).length
  }, t);
  const progress = p.mode === "demo" ? demoProgress({ homework, lessons }, tz) : await loadPortalProgress([{ studentId: child.studentId, teacherId: child.teacherId }], tz);
  const bytes = await buildReportPdf(report, t, { studentName: child.name, teacherName: child.teacherName, progress: progressSummary(progress) });
  return pdfResponse(bytes, reportFileName(report, child.name, t));
}
