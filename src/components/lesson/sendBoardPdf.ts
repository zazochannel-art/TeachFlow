"use client";

import { createClient } from "@/lib/supabase/client";
import { boardBridge } from "@/lib/board/bridge";
import { FILES_BUCKET, storageName } from "@/lib/files";
import { newId } from "@/lib/board/model";
import { saveBlob } from "@/lib/download";
import { announceBoardPdf } from "@/lib/actions/lesson-tools";
import type { BoardPdf, LiveState } from "@/lib/lesson/live";

export type SendResult = "sent" | "empty" | "error" | "demo";

/**
 * Turns the lesson's whiteboard into a PDF, stores it with the lesson's files and lets the students
 * know: it appears in their Materials and they get a notification. In demo mode it is downloaded.
 */
export async function sendBoardPdf(lessonId: string, title: string, previous: BoardPdf | null, update: (fn: (s: LiveState) => LiveState) => void): Promise<SendResult> {
  const bridge = boardBridge(lessonId);
  if (!bridge) return "error";
  let blob: Blob | null;
  try { blob = await bridge.exportPdf(); } catch { return "error"; }
  if (!blob) return "empty";
  const name = `Tabla - ${title}`.slice(0, 120) + ".pdf";
  const supabase = createClient();
  if (!supabase) { saveBlob(blob, storageName(name, newId()).slice(9)); return "demo"; }
  const path = `lesson/${lessonId}/${storageName(name, newId())}`;
  const { error } = await supabase.storage.from(FILES_BUCKET).upload(path, blob, { contentType: "application/pdf", upsert: false });
  if (error) return "error";
  const pdf: BoardPdf = { path, name, size: blob.size, at: Date.now() };
  // Saved right away (the teacher may be leaving the page), then shared with the open pages.
  const { error: rowError } = await supabase.from("lesson_live").upsert({ lesson_id: lessonId, board_pdf: { ...pdf, at: new Date(pdf.at).toISOString() } }, { onConflict: "lesson_id" });
  if (rowError) { await supabase.storage.from(FILES_BUCKET).remove([path]); return "error"; }
  update(s => ({ ...s, boardPdf: pdf }));
  if (previous && previous.path !== path) void supabase.storage.from(FILES_BUCKET).remove([previous.path]);
  void announceBoardPdf(lessonId).catch(() => {});
  return "sent";
}
