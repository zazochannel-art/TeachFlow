import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { buildLeaderboard, shortName, studentView, type BoardInput } from "@/lib/leaderboard";

const now = new Date("2026-12-15T10:00:00Z");
const base: BoardInput = {
  students: [{ id: "a", full_name: "Ana Maria Popescu" }, { id: "b", full_name: "Ion Rusu" }, { id: "c", full_name: "Dan" }, { id: "h", full_name: "Hidden Kid", hidden: true }],
  homework: [
    // Ana: one on time this month (15), one last month (15).
    { student_id: "a", status: "submitted", due_at: null, submitted_at: "2026-12-14T10:00:00Z", grade: null },
    { student_id: "a", status: "submitted", due_at: null, submitted_at: "2026-11-10T10:00:00Z", grade: null },
    { student_id: "h", status: "submitted", due_at: null, submitted_at: "2026-12-14T10:00:00Z", grade: null }
  ],
  quizzes: [{ student_id: "b", status: "submitted", score: 10, max_score: 10, submitted_at: "2026-12-15T09:00:00Z" }],
  lessons: [{ student_id: null, course_id: "g", status: "completed", starts_at: "2026-12-01T10:00:00Z" }],
  enrollments: [{ student_id: "c", course_id: "g", enrolled_at: "2026-11-01T00:00:00Z" }],
  rewards: [{ student_id: "c", points: 3, reason: "x", created_at: "2026-10-01T00:00:00Z" }],
  timezone: "Europe/Chisinau",
  now
};

describe("class leaderboard", () => {
  it("ranks by this month's points and leaves hidden students out", () => {
    const rows = buildLeaderboard(base, "month");
    expect(rows.map(r => [r.studentId, r.monthPoints, r.rank])).toEqual([["b", 25, 1], ["a", 15, 2], ["c", 5, 3]]);
  });

  it("ranks by all points, with shared ranks for equal scores", () => {
    const rows = buildLeaderboard({ ...base, rewards: [{ student_id: "c", points: 20, reason: "x", created_at: "2026-10-01T00:00:00Z" }] }, "all");
    expect(rows.map(r => [r.studentId, r.points, r.rank])).toEqual([["a", 30, 1], ["b", 25, 2], ["c", 25, 2]]);
    expect(rows[0].streak).toBe(1);
  });

  it("shows students short names, the top rows and their own place", () => {
    expect(shortName("Ana Maria Popescu")).toBe("Ana P.");
    expect(shortName("Dan")).toBe("Dan");
    const rows = buildLeaderboard(base, "month");
    const view = studentView(rows, "c", 1);
    expect(view.map(r => [r.name, r.me])).toEqual([["Ion R.", false], ["Dan", true]]);
  });
});

describe("leaderboard migration", () => {
  const sql = readFileSync(new URL("../supabase/migrations/0028_leaderboard.sql", import.meta.url), "utf8");
  it("is off by default and opens no new access", () => {
    expect(sql).toMatch(/add column if not exists leaderboard boolean not null default false/);
    expect(sql).not.toMatch(/grant|create policy/i);
  });
});
