// Lesson recordings made in the teacher's browser (migration 0029).
// A recording is a folder of parts, each a complete video file of up to PART_SECONDS:
//   teachflow-recordings/<lesson_id>/<recording_id>/part-001.webm

export const RECORDINGS_BUCKET = "teachflow-recordings";
export const PART_SECONDS = 10 * 60;
export const MAX_PARTS = 60;
export const KEEP_DAYS = 30;
/** About 90 MB per hour: the board changes slowly, so a low video rate is enough. */
export const VIDEO_BPS = 160_000;
export const AUDIO_BPS = 48_000;
export const FRAME_RATE = 10;
export const REC_W = 1280;
export const REC_H = 800;

export type RecordingMime = "video/webm" | "video/mp4";

export interface RecordingRow {
  id: string;
  lesson_id: string;
  mime: string;
  parts: number;
  duration_s: number;
  size_bytes: number;
  created_at: string;
  finished_at: string | null;
  expires_at: string;
}

const CANDIDATES = [
  "video/webm;codecs=vp9,opus",
  "video/webm;codecs=vp8,opus",
  "video/webm",
  "video/mp4;codecs=avc1,mp4a.40.2",
  "video/mp4"
];

/** The first format this browser records, with the container type stored for the recording. */
export function pickMime(isSupported: (type: string) => boolean): { type: string; mime: RecordingMime } | null {
  for (const type of CANDIDATES) {
    try {
      if (isSupported(type)) return { type, mime: type.startsWith("video/mp4") ? "video/mp4" : "video/webm" };
    } catch { /* ignore */ }
  }
  return null;
}

export const partExt = (mime: string) => (mime === "video/mp4" ? "mp4" : "webm");

/** Storage path of part `n` (counted from 1). */
export function partPath(lessonId: string, recordingId: string, n: number, mime: string) {
  return `${lessonId}/${recordingId}/part-${String(n).padStart(3, "0")}.${partExt(mime)}`;
}

export function partPaths(r: Pick<RecordingRow, "lesson_id" | "id" | "parts" | "mime">) {
  return Array.from({ length: Math.min(Math.max(r.parts, 0), MAX_PARTS) }, (_, i) => partPath(r.lesson_id, r.id, i + 1, r.mime));
}

/** 75 → "1:15", 3725 → "1:02:05". */
export function formatDuration(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  const two = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${two(m)}:${two(r)}` : `${m}:${two(r)}`;
}

/** Whole days left until `expires` (0 on the last day). */
export function daysLeft(expires: string, now = new Date()) {
  return Math.max(0, Math.floor((new Date(expires).getTime() - now.getTime()) / 86_400_000));
}
