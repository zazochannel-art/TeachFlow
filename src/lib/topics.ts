// Progress per topic (migration 0039): for each student, which topics are mastered and which
// need to be revised. Pure helpers shared by the teacher's pages and the portals.

export type TopicStatus = "todo" | "learning" | "mastered" | "review";
export const TOPIC_STATUSES: TopicStatus[] = ["todo", "learning", "mastered", "review"];

export interface StudentTopic {
  id: string;
  student_id: string;
  course_id: string | null;
  topic: string;
  status: TopicStatus;
  note: string | null;
  updated_at: string;
}

/** Romanian source labels (translated with t()). */
export const TOPIC_LABEL: Record<TopicStatus, string> = {
  todo: "Neînceput",
  learning: "În lucru",
  mastered: "Stăpânită",
  review: "De recapitulat"
};

/** Order used when a cell is clicked: not started → in progress → mastered → to revise → not started. */
export function nextStatus(s: TopicStatus): TopicStatus {
  return TOPIC_STATUSES[(TOPIC_STATUSES.indexOf(s) + 1) % TOPIC_STATUSES.length];
}

export const isTopicStatus = (v: unknown): v is TopicStatus => typeof v === "string" && (TOPIC_STATUSES as string[]).includes(v);

/** Trims and squeezes spaces; "" when nothing is left. Max 80 characters. */
export function cleanTopic(v: unknown): string {
  return typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 80) : "";
}

/** Counts per status and the share mastered (0..1, null when there are no topics). */
export function topicSummary(rows: Pick<StudentTopic, "status">[]) {
  const counts: Record<TopicStatus, number> = { todo: 0, learning: 0, mastered: 0, review: 0 };
  for (const r of rows) counts[r.status]++;
  return { counts, total: rows.length, mastered: rows.length ? counts.mastered / rows.length : null };
}

/** Topics in a stable order: to revise first (what needs attention), then in progress, not started, mastered. */
export function sortTopics<T extends Pick<StudentTopic, "status" | "topic">>(rows: T[]): T[] {
  const rank: Record<TopicStatus, number> = { review: 0, learning: 1, todo: 2, mastered: 3 };
  return [...rows].sort((a, b) => rank[a.status] - rank[b.status] || a.topic.localeCompare(b.topic));
}

/**
 * Columns of the course grid: every topic used by these students, in the order they were first
 * added (oldest first), so a course's syllabus reads left to right.
 */
export function topicColumns(rows: Array<Pick<StudentTopic, "topic"> & { created_at?: string }>): string[] {
  const first = new Map<string, string>();
  for (const r of rows) {
    const prev = first.get(r.topic);
    const at = r.created_at ?? "";
    if (prev == null || at < prev) first.set(r.topic, at);
  }
  return [...first.entries()].sort((a, b) => a[1].localeCompare(b[1]) || a[0].localeCompare(b[0])).map(([k]) => k);
}
