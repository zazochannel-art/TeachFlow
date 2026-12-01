import { Video } from "lucide-react";
import { Card, SectionTitle } from "@/components/ui";
import { ConfirmSubmit } from "@/components/forms";
import { RecordingPlayer } from "./RecordingPlayer";
import { deleteRecording } from "@/lib/actions/recordings";
import { loadLessonRecordings } from "@/lib/data/recordings";
import { daysLeft, formatDuration } from "@/lib/recording/model";
import { formatDate, formatTime } from "@/lib/time";
import { formatSize } from "@/lib/files";
import { getT } from "@/lib/i18n/server";

/** Saved recordings of a lesson, to replay (students) or delete (the teacher). */
export async function RecordingsSection({ lessonId, timezone, teacher }: { lessonId: string; timezone: string; teacher: boolean }) {
  const [t, recs] = await Promise.all([getT(), loadLessonRecordings(lessonId)]);
  if (!recs.ready || recs.list.length === 0) return null;
  return (
    <section id="recordings" data-focus-hide className="mt-6 scroll-mt-20">
      <SectionTitle>{t("Înregistrările lecției")}</SectionTitle>
      <div className="grid gap-4 lg:grid-cols-2">
        {recs.list.map(r => {
          const title = `${formatDate(r.created_at, timezone, t.locale)} · ${formatTime(r.created_at, timezone, t.locale)}`;
          const left = daysLeft(r.expires_at);
          return (
            <Card key={r.id} className="space-y-3 p-4">
              <div className="flex items-start gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-tint text-primary-2"><Video className="h-4 w-4" /></span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-extrabold">{title}</p>
                  <p className="text-[11px] text-muted">
                    {formatDuration(r.duration_s)}{teacher && r.size_bytes ? ` · ${formatSize(r.size_bytes)}` : ""} · {left > 0 ? t("se șterge în {n} zile", { n: left }) : t("se șterge azi")}
                    {!r.finished_at && ` · ${t("încă se încarcă")}`}
                  </p>
                </div>
                {teacher && (
                  <form action={deleteRecording}>
                    <input type="hidden" name="id" value={r.id} />
                    <ConfirmSubmit label={t("Șterge")} className="!px-2.5 !py-1.5 text-[11px]" />
                  </form>
                )}
              </div>
              <RecordingPlayer urls={r.urls} title={`${t("Înregistrarea lecției")} ${title}`} />
            </Card>
          );
        })}
      </div>
    </section>
  );
}
