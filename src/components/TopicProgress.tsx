import { Target } from "lucide-react";
import { Card, EmptyNote } from "@/components/ui";
import { sortTopics, topicSummary, TOPIC_LABEL, type StudentTopic, type TopicStatus } from "@/lib/topics";
import type { T } from "@/lib/i18n/core";

export const TOPIC_TONE: Record<TopicStatus, string> = {
  mastered: "bg-[#e7f7ef] text-[#1b8a5a]",
  learning: "bg-[#fff4de] text-[#a2660a]",
  review: "bg-[#fdecec] text-[#c03a3a]",
  todo: "bg-soft text-muted"
};
export const TOPIC_DOT: Record<TopicStatus, string> = {
  mastered: "bg-[#1b8a5a]", learning: "bg-[#e6a23c]", review: "bg-[#d64545]", todo: "bg-[#c9c3cc]"
};

/** Student / parent view (migration 0039): what is mastered and what to revise, per course. */
export function TopicProgress({ rows, courses, t, empty }: { rows: StudentTopic[]; courses: Array<{ id: string; title: string }>; t: T; empty?: string }) {
  if (!rows.length) return empty ? <EmptyNote>{empty}</EmptyNote> : null;
  const title = new Map(courses.map(c => [c.id, c.title]));
  const groups = new Map<string, StudentTopic[]>();
  for (const r of rows) {
    const k = r.course_id && title.has(r.course_id) ? r.course_id : "";
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  return (
    <div className="space-y-3">
      {[...groups.entries()].map(([cid, list]) => {
        const s = topicSummary(list);
        const order: TopicStatus[] = ["mastered", "learning", "review", "todo"];
        return (
          <Card key={cid || "none"} className="p-5">
            <div className="mb-2 flex items-center justify-between gap-3 text-[12px]">
              <span className="flex min-w-0 items-center gap-2 font-extrabold"><Target className="h-4 w-4 shrink-0 text-primary-2" /><span className="truncate">{cid ? title.get(cid) : t("Teme")}</span></span>
              <span className="shrink-0 font-bold text-muted">{t("{n} din {total} stăpânite", { n: s.counts.mastered, total: s.total })}</span>
            </div>
            <div className="flex h-2.5 overflow-hidden rounded-full bg-soft" role="img" aria-label={t("{n} din {total} stăpânite", { n: s.counts.mastered, total: s.total })}>
              {order.map(k => s.counts[k] > 0 && <span key={k} className={TOPIC_DOT[k]} style={{ width: `${(s.counts[k] / s.total) * 100}%` }} />)}
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {sortTopics(list).map(r => (
                <span key={r.id} title={r.note ?? t(TOPIC_LABEL[r.status])} className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${TOPIC_TONE[r.status]}`}>
                  <span className={`h-1.5 w-1.5 rounded-full ${TOPIC_DOT[r.status]}`} />{r.topic}
                </span>
              ))}
            </div>
            {list.some(r => r.status === "review") && (
              <p className="mt-3 rounded-xl bg-[#fdecec]/60 px-3 py-2 text-[11px] text-[#9b2c2c]">
                <b>{t("De recapitulat:")}</b> {sortTopics(list).filter(r => r.status === "review").map(r => r.note ? `${r.topic} (${r.note})` : r.topic).join(", ")}
              </p>
            )}
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[10px] font-bold text-muted">
              {order.map(k => <span key={k} className="flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${TOPIC_DOT[k]}`} />{t(TOPIC_LABEL[k])}</span>)}
            </div>
          </Card>
        );
      })}
    </div>
  );
}
