import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  EMPTY_LIVE, countAnswers, formatClock, roomOf, sanitizeGroups, sanitizeMessage, sanitizePlan, sanitizePoll, sanitizeState,
  sanitizeTimer, splitRooms, timerLeft, toRow, wrapText
} from "@/lib/lesson/live";
import { liveKitRoomName } from "@/lib/call/tokens";

const L = "11111111-1111-4111-8111-111111111111";
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const C = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const TEACHER = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";

describe("lesson plan", () => {
  it("keeps valid steps, trims and clamps", () => {
    expect(sanitizePlan([{ title: "  Teorie  ", minutes: 10.4 }, { title: "", minutes: 5 }, { title: "Exerciții", minutes: 999 }, "x", null]))
      .toEqual([{ title: "Teorie", minutes: 10 }, { title: "Exerciții", minutes: 240 }]);
    expect(sanitizePlan("nope")).toEqual([]);
    expect(sanitizePlan(Array.from({ length: 50 }, (_, i) => ({ title: `S${i}`, minutes: 1 })))).toHaveLength(30);
  });

  it("drops a running step that is out of the plan and reads database rows", () => {
    const s = sanitizeState({ plan: [{ title: "A", minutes: 1 }], step: 7, step_started_at: "2026-12-02T10:00:00Z" }, L);
    expect(s.step).toBe(0);
    expect(s.stepStartedAt).toBe(Date.parse("2026-12-02T10:00:00Z"));
    expect(sanitizeState({ plan: [], step: 0 }, L).step).toBeNull();
    expect(sanitizeState(null, L)).toEqual(EMPTY_LIVE);
  });
});

describe("timer", () => {
  it("validates and counts down", () => {
    const t = sanitizeTimer({ endsAt: 10_000, total: 60_000, label: "Ex. 3" })!;
    expect(timerLeft(t, 4_000)).toBe(6_000);
    expect(timerLeft(t, 20_000)).toBe(0);
    const paused = sanitizeTimer({ endsAt: null, left: 30_000, total: 60_000 })!;
    expect(timerLeft(paused, 99_999_999)).toBe(30_000);
    expect(sanitizeTimer({ total: 0 })).toBeNull();
    expect(sanitizeTimer({ total: 1e12, endsAt: 5 })!.total).toBe(3 * 3600_000);
  });
  it("formats the clock", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(61_000)).toBe("1:01");
    expect(formatClock(59_001)).toBe("1:00");
    expect(formatClock(3_725_000)).toBe("1:02:05");
  });
});

describe("quick poll", () => {
  it("needs an id and two options", () => {
    expect(sanitizePoll({ id: "x", options: ["A", "B"] })).toBeNull();
    expect(sanitizePoll({ id: L, options: ["A"] })).toBeNull();
    const p = sanitizePoll({ id: L.toUpperCase(), question: "2+2?", options: ["3", "4", "", "5", "6", "7", "8", "9"], open: true, counts: [1, 2] })!;
    expect(p.id).toBe(L);
    expect(p.options).toEqual(["3", "4", "5", "6", "7"]);
    expect(p.counts).toBeNull();
    expect(p.open).toBe(true);
    expect(p.reveal).toBe(false);
  });
  it("counts answers per option", () => {
    expect(countAnswers(new Map([[A, 0], [B, 1], [C, 1]]), 3)).toEqual([1, 2, 0]);
    expect(countAnswers({ [A]: 5 }, 2)).toEqual([0, 0]);
  });
});

describe("breakout groups", () => {
  it("splits evenly and puts everyone in one room", () => {
    const rooms = splitRooms([A, B, C], 2, () => 0);
    expect(rooms).toHaveLength(2);
    expect(rooms.flatMap(r => r.members).sort()).toEqual([A, B, C].sort());
    expect(Math.abs(rooms[0].members.length - rooms[1].members.length)).toBeLessThanOrEqual(1);
  });
  it("knows who is in which room (teacher goes where they visit)", () => {
    const g = sanitizeGroups({ open: true, teacherIn: 1, rooms: [{ name: "1", members: [A, "not-a-uuid"] }, { name: "2", members: [B, A] }] })!;
    expect(g.rooms[0].members).toEqual([A]);
    expect(g.rooms[1].members).toEqual([B]); // A only once
    expect(roomOf(g, A, TEACHER)).toBe(0);
    expect(roomOf(g, B, TEACHER)).toBe(1);
    expect(roomOf(g, C, TEACHER)).toBeNull();
    expect(roomOf(g, TEACHER, TEACHER)).toBe(1);
    expect(roomOf({ ...g, open: false }, A, TEACHER)).toBeNull();
    expect(sanitizeGroups({ open: true, rooms: [{ members: [] }], teacherIn: 9 })!.teacherIn).toBe(0);
  });
  it("gives every group its own LiveKit room", () => {
    expect(liveKitRoomName(L)).toBe(`lesson_${L}`);
    expect(liveKitRoomName(L, 2)).toBe(`lesson_${L}_g2`);
  });
});

describe("messages", () => {
  it("accepts only known, valid messages", () => {
    expect(sanitizeMessage({ type: "hand", up: true }, L)).toEqual({ type: "hand", up: true });
    expect(sanitizeMessage({ type: "hand", up: "yes" }, L)).toEqual({ type: "hand", up: false });
    expect(sanitizeMessage({ type: "react", emoji: "👍" }, L)).toEqual({ type: "react", emoji: "👍" });
    expect(sanitizeMessage({ type: "react", emoji: "<script>" }, L)).toBeNull();
    expect(sanitizeMessage({ type: "answer", pollId: L, choice: 2 }, L)).toEqual({ type: "answer", pollId: L, choice: 2 });
    expect(sanitizeMessage({ type: "answer", pollId: L, choice: "2" }, L)).toBeNull();
    expect(sanitizeMessage({ type: "lower", user: A }, L)).toEqual({ type: "lower", user: A });
    expect(sanitizeMessage({ type: "lower", user: "x" }, L)).toEqual({ type: "lower", user: null });
    expect(sanitizeMessage({ type: "state", state: { plan: [{ title: "A", minutes: 2 }] }, now: 5 }, L)).toMatchObject({ type: "state", now: 5 });
    expect(sanitizeMessage({ type: "state", state: {} }, L)).toBeNull();
    expect(sanitizeMessage({ type: "drop-table" }, L)).toBeNull();
  });
  it("keeps the board PDF only inside the lesson's folder", () => {
    expect(sanitizeState({ board_pdf: { path: `lesson/${L}/abc-tabla.pdf`, name: "t.pdf", size: 10, at: "2026-12-02T10:00:00Z" } }, L).boardPdf?.path).toBe(`lesson/${L}/abc-tabla.pdf`);
    expect(sanitizeState({ board_pdf: { path: `lesson/${A}/x.pdf` } }, L).boardPdf).toBeNull();
    expect(sanitizeState({ board_pdf: { path: `lesson/${L}/../x.pdf` } }, L).boardPdf).toBeNull();
  });
  it("maps the state to the database row", () => {
    const row = toRow(L, { ...EMPTY_LIVE, plan: [{ title: "A", minutes: 1 }], step: 0, stepStartedAt: Date.parse("2026-12-02T10:00:00Z") });
    expect(row).toMatchObject({ lesson_id: L, step: 0, step_started_at: "2026-12-02T10:00:00.000Z", board_pdf: null });
  });
});

describe("exercise text on the board", () => {
  it("wraps long lines and splits into strokes of limited size", () => {
    const chunks = wrapText("Rezolvă ecuația: " + "x ".repeat(200), 30, 120);
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) {
      expect(c.length).toBeLessThanOrEqual(120);
      for (const line of c.split("\n")) expect(line.length).toBeLessThanOrEqual(30);
    }
    expect(wrapText("a\nb", 10, 100)).toEqual(["a\nb"]);
    expect(wrapText("x".repeat(25), 10, 100)).toEqual(["xxxxxxxxxx\nxxxxxxxxxx\nxxxxx"]);
  });
});

describe("migration 0038", () => {
  const sql = readFileSync("supabase/migrations/0038_lesson_tools.sql", "utf8");
  it("protects every new table with RLS", () => {
    for (const table of ["lesson_live", "lesson_poll_answers", "exercises"]) {
      expect(sql).toContain(`alter table public.${table} enable row level security`);
      expect(sql).toMatch(new RegExp(`revoke all on public\\.${table} from anon`));
    }
  });
  it("lets students answer only open polls and only for themselves", () => {
    expect(sql).toMatch(/lesson_poll_answers_insert[\s\S]*user_id = \(select auth\.uid\(\)\)[\s\S]*private\.is_open_poll/);
    expect(sql).toMatch(/lesson_poll_answers_select[\s\S]*user_id = \(select auth\.uid\(\)\) or private\.is_lesson_teacher/);
  });
  it("lets only the lesson's teacher change the live state", () => {
    expect(sql).toMatch(/lesson_live_update[\s\S]*using \(private\.is_lesson_teacher\(lesson_id\)\)/);
    expect(sql).toMatch(/lesson_live_select[\s\S]*private\.can_use_lesson_board\(lesson_id\)/);
  });
});
