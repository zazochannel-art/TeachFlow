"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Circle, Loader2, Square } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useT } from "@/lib/i18n/client";
import { saveBlob } from "@/lib/download";
import { KEEP_DAYS, MAX_PARTS, RECORDINGS_BUCKET, formatDuration, partExt, partPath } from "@/lib/recording/model";
import { LessonRecorder, recordingSupported, type PartDone } from "@/lib/recording/recorder";
import { RecordingPlayer } from "./RecordingPlayer";

type Status = "idle" | "starting" | "recording" | "finishing";

/** Tells the whiteboard (which owns the live channel) to show students that the lesson is recorded. */
export const REC_EVENT = "tf-recording";
const announce = (on: boolean) => window.dispatchEvent(new CustomEvent(REC_EVENT, { detail: { on } }));

/** Asks for the microphone, giving up after a few seconds (a prompt nobody answers). */
async function ownMic(): Promise<MediaStream | null> {
  if (!navigator.mediaDevices?.getUserMedia) return null;
  return Promise.race([
    navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }).catch(() => null),
    new Promise<null>(resolve => setTimeout(() => resolve(null), 8000))
  ]);
}

/**
 * Teacher: records the lesson (whiteboard + call sound) in this browser and uploads it in parts.
 * Demo mode keeps the recording in the page.
 */
export function RecordLesson({ lessonId, live }: { lessonId: string; live: boolean }) {
  const t = useT();
  const router = useRouter();
  const [status, setStatus] = useState<Status>("idle");
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [local, setLocal] = useState<string[]>([]);
  const recRef = useRef<LessonRecorder | null>(null);
  const idRef = useRef("");
  const queueRef = useRef<Promise<void>>(Promise.resolve());
  const totalsRef = useRef({ parts: 0, seconds: 0, bytes: 0 });

  const busy = status === "recording" || status === "finishing";

  useEffect(() => {
    if (status !== "recording") return;
    const tick = window.setInterval(() => setElapsed(recRef.current?.elapsed ?? 0), 1000);
    // Students who join later learn about the recording from the next reminder.
    const ping = window.setInterval(() => announce(true), 15000);
    return () => { clearInterval(tick); clearInterval(ping); };
  }, [status]);

  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  // Leaving the room stops the recording (the part so far is still delivered).
  useEffect(() => () => { recRef.current?.stop(); }, []);

  const upload = async (part: PartDone, mime: string) => {
    if (!live) {
      setLocal(list => [...list, URL.createObjectURL(part.blob)]);
      return;
    }
    const supabase = createClient();
    const id = idRef.current;
    if (!supabase || !id) return;
    const path = partPath(lessonId, id, part.n, mime);
    let failed = true;
    for (let attempt = 0; attempt < 4 && failed; attempt++) {
      if (attempt) await new Promise(r => setTimeout(r, 2000 * attempt));
      const { error: e } = await supabase.storage.from(RECORDINGS_BUCKET).upload(path, part.blob, { contentType: mime, upsert: true });
      failed = !!e;
      if (e) console.warn("[recording] upload", e.message);
    }
    if (failed) {
      // Nothing is lost: the part goes to the teacher's computer instead.
      saveBlob(part.blob, `lectie-partea-${part.n}.${partExt(mime)}`);
      setError(t("Partea {n} nu s-a putut încărca, așa că am descărcat-o pe calculatorul tău.", { n: part.n }));
      return;
    }
    const tot = totalsRef.current;
    tot.parts = part.n;
    tot.seconds += part.seconds;
    tot.bytes += part.blob.size;
    await supabase.from("lesson_recordings")
      .update({ parts: tot.parts, duration_s: Math.min(43200, Math.round(tot.seconds)), size_bytes: tot.bytes })
      .eq("id", id);
  };

  const start = async () => {
    setError(""); setNote("");
    if (!recordingSupported()) { setError(t("Browserul acesta nu poate înregistra. Folosește Chrome, Edge sau Firefox pe calculator.")); return; }
    setStatus("starting");
    let rec: LessonRecorder;
    try {
      rec = new LessonRecorder({
        ownMic,
        onPart: part => {
          queueRef.current = queueRef.current.then(() => upload(part, rec.mime)).catch(e => console.warn("[recording]", e));
          if (part.n >= MAX_PARTS) rec.stop();
        },
        onEnd: () => { void finish(); }
      });
    } catch {
      setError(t("Browserul acesta nu poate înregistra. Folosește Chrome, Edge sau Firefox pe calculator."));
      setStatus("idle");
      return;
    }
    if (live) {
      const supabase = createClient();
      const { data, error: e } = supabase
        ? await supabase.from("lesson_recordings").insert({ lesson_id: lessonId, mime: rec.mime }).select("id").single()
        : { data: null, error: { message: "no client" } };
      if (e || !data) {
        setError(/lesson_recordings/.test(e?.message ?? "")
          ? t("Înregistrările nu sunt activate încă: aplică în Supabase (SQL Editor) migrarea 0029_lesson_recordings.sql.")
          : t("Nu am putut porni înregistrarea. Încearcă din nou."));
        setStatus("idle");
        return;
      }
      idRef.current = (data as { id: string }).id;
    }
    totalsRef.current = { parts: 0, seconds: 0, bytes: 0 };
    recRef.current = rec;
    try {
      await rec.start();
    } catch (e) {
      console.warn("[recording] start", e);
      setError(t("Nu am putut porni înregistrarea. Încearcă din nou."));
      setStatus("idle");
      return;
    }
    setElapsed(0);
    setStatus("recording");
    announce(true);
  };

  const stop = () => {
    setStatus("finishing");
    announce(false);
    recRef.current?.stop();
  };

  const finish = async () => {
    await queueRef.current;
    recRef.current = null;
    announce(false);
    if (live && idRef.current) {
      const supabase = createClient();
      await supabase?.from("lesson_recordings").update({ finished_at: new Date().toISOString() }).eq("id", idRef.current);
      if (totalsRef.current.parts === 0) await supabase?.from("lesson_recordings").delete().eq("id", idRef.current);
      idRef.current = "";
      setNote(t("Înregistrarea e salvată. Elevii o găsesc la lecție timp de {days} de zile.", { days: KEEP_DAYS }));
      router.refresh();
    } else {
      setNote(t("Mod demo: înregistrarea rămâne doar în pagina aceasta."));
    }
    setStatus("idle");
  };

  return (
    <div data-focus-hide className="mt-4 space-y-3" data-testid="recorder">
      <div className="flex flex-wrap items-center gap-3 rounded-card border border-line/70 bg-white p-3 shadow-card">
        {status === "recording" ? (
          <button type="button" onClick={stop} className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-[#c03a3a] px-3.5 py-2 text-[12px] font-extrabold text-white hover:brightness-110">
            <Square className="h-3.5 w-3.5 fill-current" /> {t("Oprește înregistrarea")}
          </button>
        ) : (
          <button type="button" onClick={() => { void start(); }} disabled={status !== "idle"}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-soft px-3.5 py-2 text-[12px] font-extrabold text-ink hover:bg-tint disabled:cursor-wait disabled:opacity-60">
            {status === "idle" ? <Circle className="h-3.5 w-3.5 fill-[#e0414f] text-[#e0414f]" /> : <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {status === "finishing" ? t("Salvez înregistrarea…") : t("Înregistrează lecția")}
          </button>
        )}
        {status === "recording" && (
          <span role="status" className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[#c03a3a]" data-testid="recording-time">
            <span className="h-2 w-2 animate-pulse rounded-full bg-[#e0414f]" /> {formatDuration(elapsed)}
          </span>
        )}
        <p className="min-w-0 flex-1 text-[11px] text-muted">
          {t("Se înregistrează tabla și sunetul apelului, în browserul tău. Elevii văd că lecția se înregistrează. Înregistrarea se șterge singură după {days} de zile.", { days: KEEP_DAYS })}
        </p>
      </div>
      {error && <p role="alert" className="text-[12px] font-semibold text-[#c03a3a]">{error}</p>}
      {note && <p role="status" className="text-[12px] font-bold text-primary-2">{note}</p>}
      {local.length > 0 && (
        <div className="rounded-card border border-line/70 bg-white p-4 shadow-card">
          <p className="mb-2 text-[13px] font-extrabold">{t("Înregistrarea de acum")}</p>
          <RecordingPlayer urls={local} title={t("Înregistrarea de acum")} />
        </div>
      )}
    </div>
  );
}
