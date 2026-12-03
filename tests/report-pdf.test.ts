import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { buildMonthlyReport } from "@/lib/reports/monthly";
import { buildReportPdf, reportFileName } from "@/lib/reports/pdf";
import { makeT } from "@/lib/i18n/dicts";

const input = {
  timezone: "Europe/Chisinau", month: "2026-10", studentName: "Ана Țurcanu", teacherName: "Prof. Ion",
  courses: [], payments: [{ amount: 300, currency: "MDL", status: "pending", due_date: "2026-10-01" }],
  lessons: Array.from({ length: 45 }, (_, i) => ({ id: String(i), title: `Lecția ${i}`, starts_at: `2026-10-${String((i % 28) + 1).padStart(2, "0")}T12:00:00Z`, status: i % 5 ? "completed" : "no_show", course_id: null })),
  homework: [{ id: "h", title: "Ex. 3", status: "reviewed", grade: "9", due_at: null, submitted_at: "2026-10-09T10:00:00Z", created_at: "2026-10-03T10:00:00Z" }],
  quizzes: [
    { id: "b", title: "Test 2", status: "submitted", score: 2, max_score: 4, submitted_at: "2026-10-21T10:00:00Z" },
    { id: "a", title: "Test 1", status: "submitted", score: 4, max_score: 4, submitted_at: "2026-10-20T10:00:00Z" }
  ]
};

describe("monthly report PDF", () => {
  it("keeps the test scores in order for the chart", () => {
    const r = buildMonthlyReport(input, makeT("ro"));
    expect(r.quizzes.scores.map(q => [q.title, q.pct])).toEqual([["Test 1", 100], ["Test 2", 50]]);
  });

  it("builds a valid multi-page PDF with Romanian and Russian letters in every language", async () => {
    for (const lang of ["ro", "ru", "en"] as const) {
      const t = makeT(lang);
      const r = buildMonthlyReport(input, t);
      const bytes = await buildReportPdf(r, t, { studentName: input.studentName, teacherName: "Prof. Ion", progress: { points: 120, level: 2, levelName: "Explorator", streak: 3, badges: 2 } });
      const doc = await PDFDocument.load(bytes);
      expect(doc.getPageCount()).toBeGreaterThan(1);
      expect(doc.getTitle()).toContain("Ана Țurcanu");
    }
  });

  it("names the file in ASCII", () => {
    expect(reportFileName({ month: "2026-10" }, "Ana-Maria Țurcanu", makeT("ro"))).toBe("Raport-Ana-Maria-Turcanu-2026-10.pdf");
    expect(reportFileName({ month: "2026-10" }, "Ана", makeT("en"))).toBe("Report-elev-2026-10.pdf");
  });
});
