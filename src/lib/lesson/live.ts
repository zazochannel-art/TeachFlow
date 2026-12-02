// Live lesson tools (migration 0038): the lesson plan with its current step, the shared timer,
// the quick poll, breakout groups, raised hands and reactions. The teacher owns the state; it is
// saved in public.lesson_live and sent to everybody on the lesson's signed channel ("class" event).
// Everything received is validated here (pure functions, unit tested).

export const MAX_STEPS = 30;
export const MAX_STEP_MINUTES = 240;
export const MAX_POLL_OPTIONS = 6;
export const MAX_ROOMS = 8;
export const MAX_TIMER_MS = 3 * 3600_000;
export const REACTIONS = ["👍", "👏", "❤️", "😂", "😮", "🎉", "🤔"] as const;
export type Reaction = (typeof REACTIONS)[number];

export interface PlanStep { title: string; minutes: number }
/** Running: endsAt is set. Paused: endsAt is null and `left` is what remains (ms). */
export interface TimerState { endsAt: number | null; left: number; total: number; label: string }
export interface PollState { id: string; question: string; options: string[]; open: boolean; reveal: boolean; counts: number[] | null }
export interface Room { name: string; members: string[] }
export interface GroupsState { open: boolean; rooms: Room[]; teacherIn: number | null }
export interface BoardPdf { path: string; name: string; size: number; at: number }

export interface LiveState {
  plan: PlanStep[];
  /** Current plan step, or null when the plan is not running. */
  step: number | null;
  stepStartedAt: number | null;
  timer: TimerState | null;
  poll: PollState | null;
  groups: GroupsState | null;
  boardPdf: BoardPdf | null;
}

export const EMPTY_LIVE: LiveState = { plan: [], step: null, stepStartedAt: null, timer: null, poll: null, groups: null, boardPdf: null };

/** Messages on the "class" event of the lesson channel. */
export type ClassMessage =
  | { type: "state"; state: LiveState; now: number }
  | { type: "sync" }
  | { type: "answer"; pollId: string; choice: number }
  | { type: "hand"; up: boolean }
  | { type: "lower"; user: string | null }
  | { type: "hands?" }
  | { type: "react"; emoji: Reaction };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
const int = (v: unknown, lo: number, hi: number) => {
  const n = num(v);
  return n === null ? null : Math.min(hi, Math.max(lo, Math.round(n)));
};
/** A timestamp (ms) or an ISO date from the database. */
const time = (v: unknown) => {
  if (typeof v === "string") { const t = Date.parse(v); return Number.isFinite(t) ? t : null; }
  const n = num(v);
  return n !== null && n > 0 ? Math.round(n) : null;
};

export function sanitizePlan(raw: unknown): PlanStep[] {
  if (!Array.isArray(raw)) return [];
  const out: PlanStep[] = [];
  for (const item of raw.slice(0, MAX_STEPS)) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    const title = str(r.title, 80);
    if (!title) continue;
    out.push({ title, minutes: int(r.minutes, 0, MAX_STEP_MINUTES) ?? 0 });
  }
  return out;
}

export function sanitizeTimer(raw: unknown): TimerState | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const totalRaw = num(r.total);
  if (totalRaw === null || totalRaw < 1000) return null;
  const total = Math.min(MAX_TIMER_MS, Math.round(totalRaw));
  const endsAt = time(r.endsAt);
  const left = int(r.left, 0, MAX_TIMER_MS) ?? 0;
  return { endsAt, left: endsAt ? 0 : left, total, label: str(r.label, 60) };
}

export function sanitizePoll(raw: unknown): PollState | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.id !== "string" || !UUID_RE.test(r.id)) return null;
  const options = Array.isArray(r.options) ? r.options.slice(0, MAX_POLL_OPTIONS).map(o => str(o, 60)).filter(Boolean) : [];
  if (options.length < 2) return null;
  const counts = Array.isArray(r.counts) && r.counts.length === options.length
    ? r.counts.map(c => int(c, 0, 10_000) ?? 0)
    : null;
  return { id: r.id.toLowerCase(), question: str(r.question, 200), options, open: r.open === true, reveal: r.reveal === true, counts };
}

export function sanitizeGroups(raw: unknown): GroupsState | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.rooms)) return null;
  const seen = new Set<string>();
  const rooms: Room[] = r.rooms.slice(0, MAX_ROOMS).map((x, i) => {
    const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
    const members = (Array.isArray(o.members) ? o.members : [])
      .filter((m): m is string => typeof m === "string" && UUID_RE.test(m) && !seen.has(m.toLowerCase()))
      .slice(0, 100)
      .map(m => { seen.add(m.toLowerCase()); return m.toLowerCase(); });
    return { name: str(o.name, 40) || `${i + 1}`, members };
  });
  if (rooms.length < 1) return null;
  const teacherIn = int(r.teacherIn, 0, rooms.length - 1);
  return { open: r.open === true, rooms, teacherIn: r.teacherIn === null || r.teacherIn === undefined ? null : teacherIn };
}

export function sanitizeBoardPdf(raw: unknown, lessonId: string): BoardPdf | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.path !== "string" || !r.path.startsWith(`lesson/${lessonId}/`) || r.path.length > 220 || r.path.includes("..")) return null;
  return { path: r.path, name: str(r.name, 140) || "tabla.pdf", size: int(r.size, 0, 100_000_000) ?? 0, at: time(r.at) ?? 0 };
}

export function sanitizeState(raw: unknown, lessonId: string): LiveState {
  if (!raw || typeof raw !== "object") return EMPTY_LIVE;
  const r = raw as Record<string, unknown>;
  const plan = sanitizePlan(r.plan);
  const step = r.step === null || r.step === undefined ? null : int(r.step, 0, Math.max(0, plan.length - 1));
  return {
    plan,
    step: plan.length ? step : null,
    stepStartedAt: step === null ? null : time(r.stepStartedAt ?? r.step_started_at),
    timer: sanitizeTimer(r.timer),
    poll: sanitizePoll(r.poll),
    groups: sanitizeGroups(r.groups),
    boardPdf: sanitizeBoardPdf(r.boardPdf ?? r.board_pdf, lessonId)
  };
}

/** The database row (public.lesson_live) for a state. */
export function toRow(lessonId: string, s: LiveState) {
  return {
    lesson_id: lessonId,
    plan: s.plan,
    step: s.step,
    step_started_at: s.stepStartedAt ? new Date(s.stepStartedAt).toISOString() : null,
    timer: s.timer,
    poll: s.poll,
    groups: s.groups,
    board_pdf: s.boardPdf ? { ...s.boardPdf, at: new Date(s.boardPdf.at || Date.now()).toISOString() } : null
  };
}

export function sanitizeMessage(raw: unknown, lessonId: string): ClassMessage | null {
  if (!raw || typeof raw !== "object") return null;
  const m = raw as Record<string, unknown>;
  switch (m.type) {
    case "state": {
      const now = time(m.now);
      return now ? { type: "state", state: sanitizeState(m.state, lessonId), now } : null;
    }
    case "sync":
    case "hands?":
      return { type: m.type };
    case "answer": {
      const choice = int(m.choice, 0, MAX_POLL_OPTIONS - 1);
      if (typeof m.pollId !== "string" || !UUID_RE.test(m.pollId) || choice === null) return null;
      return { type: "answer", pollId: m.pollId.toLowerCase(), choice };
    }
    case "hand":
      return { type: "hand", up: m.up === true };
    case "lower":
      return { type: "lower", user: typeof m.user === "string" && UUID_RE.test(m.user) ? m.user.toLowerCase() : null };
    case "react":
      return typeof m.emoji === "string" && (REACTIONS as readonly string[]).includes(m.emoji) ? { type: "react", emoji: m.emoji as Reaction } : null;
    default:
      return null;
  }
}

// ---------- derived values ----------

/** Milliseconds left on the timer at `now` (never negative). */
export function timerLeft(t: TimerState, now: number) {
  return t.endsAt ? Math.max(0, t.endsAt - now) : t.left;
}

export function formatClock(ms: number) {
  const s = Math.ceil(Math.max(0, ms) / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const mm = h ? String(m).padStart(2, "0") : String(m);
  return `${h ? `${h}:` : ""}${mm}:${String(sec).padStart(2, "0")}`;
}

/** The breakout room a user is in right now (null = the main room). The teacher is where they went. */
export function roomOf(g: GroupsState | null, userId: string, teacherId: string): number | null {
  if (!g?.open) return null;
  if (userId === teacherId) return g.teacherIn;
  const id = userId.toLowerCase();
  const i = g.rooms.findIndex(r => r.members.includes(id));
  return i === -1 ? null : i;
}

/** Splits the students into `n` rooms at random, as evenly as possible. */
export function splitRooms(userIds: string[], n: number, random: () => number = Math.random): Room[] {
  const count = Math.min(MAX_ROOMS, Math.max(1, Math.round(n)));
  const ids = [...userIds];
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  const rooms: Room[] = Array.from({ length: count }, (_, i) => ({ name: `${i + 1}`, members: [] }));
  ids.forEach((id, i) => rooms[i % count].members.push(id.toLowerCase()));
  return rooms;
}

/** Answers per option, from a map user → chosen option. */
export function countAnswers(answers: Map<string, number> | Record<string, number>, options: number) {
  const counts = Array.from({ length: options }, () => 0);
  const values = answers instanceof Map ? [...answers.values()] : Object.values(answers);
  for (const c of values) if (c >= 0 && c < options) counts[c]++;
  return counts;
}

/** The end of each plan step, in minutes from the start of the plan. */
export function planTotal(plan: PlanStep[]) {
  return plan.reduce((sum, s) => sum + s.minutes, 0);
}

/**
 * Wraps text into lines of at most `width` characters (words longer than that are cut) and then
 * groups the lines into chunks of at most `maxChars`, for text strokes on the whiteboard.
 */
export function wrapText(text: string, width: number, maxChars: number): string[] {
  const lines: string[] = [];
  for (const para of text.replace(/\r/g, "").split("\n")) {
    if (!para.trim()) { lines.push(""); continue; }
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      let w = word;
      while (w.length > width) {
        if (line) { lines.push(line); line = ""; }
        lines.push(w.slice(0, width));
        w = w.slice(width);
      }
      if (!line) line = w;
      else if (line.length + 1 + w.length <= width) line += ` ${w}`;
      else { lines.push(line); line = w; }
    }
    if (line) lines.push(line);
  }
  while (lines.length && !lines[lines.length - 1]) lines.pop();
  while (lines.length && !lines[0]) lines.shift();
  const chunks: string[][] = [];
  let cur: string[] = [];
  let len = 0;
  for (const l of lines) {
    const add = l.length + (cur.length ? 1 : 0);
    if (cur.length && len + add > maxChars) { chunks.push(cur); cur = []; len = 0; }
    cur.push(l);
    len += l.length + (cur.length > 1 ? 1 : 0);
  }
  if (cur.length) chunks.push(cur);
  return chunks.map(c => c.join("\n").replace(/^\n+|\n+$/g, "")).filter(Boolean).map(c => c || " ");
}

export const isUuid = (v: string) => UUID_RE.test(v);
