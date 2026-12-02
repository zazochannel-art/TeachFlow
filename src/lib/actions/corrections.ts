"use server";

import { parseFileRefs, storedFiles, MAX_FILES } from "@/lib/files";
import { correctedFiles } from "@/lib/data/corrections";
import { notifyHomeworkCorrected } from "@/lib/push/notify";
import { refresh, teacherCtx } from "./common";

/**
 * Saves a photo the teacher drew on (migration 0039). The browser already uploaded the picture
 * to hw/<teacher>/; here it joins homework.corrected_files, replacing an earlier correction of
 * the same photo. Returns an error text (Romanian source) or null.
 */
export async function saveHomeworkCorrection(homeworkId: string, source: string, file: unknown): Promise<string | null> {
  const ctx = await teacherCtx();
  if (!ctx) return "Mod demonstrativ: corectura nu se salvează.";
  const [ref] = parseFileRefs([file], `hw/${ctx.userId}/`);
  if (!ref || typeof homeworkId !== "string" || typeof source !== "string") return "Nu am putut salva corectura. Încearcă din nou.";
  const { data: h, error } = await ctx.supabase.from("homework").select("id, submission_files, corrected_files").eq("id", homeworkId).eq("teacher_id", ctx.userId).maybeSingle();
  if (error) return /corrected_files/.test(error.message) ? "Corectarea pe poză nu este activată încă (lipsește migrarea 0039)." : "Nu am putut salva corectura. Încearcă din nou.";
  if (!h) return "Tema nu a fost găsită.";
  const fromStudent = storedFiles(h.submission_files).some(f => f.path === source);
  const fromCorrection = correctedFiles(h.corrected_files).find(f => f.path === source);
  if (!fromStudent && !fromCorrection) return "Poza nu mai face parte din temă.";
  // Drawing again on a corrected copy keeps pointing at the student's original photo.
  const original = fromCorrection?.source ?? source;
  const old = correctedFiles(h.corrected_files);
  const replaced = old.filter(f => (f.source ?? f.path) === original);
  const next = [...old.filter(f => (f.source ?? f.path) !== original), { ...ref, source: original }].slice(-MAX_FILES);
  const { error: upErr } = await ctx.supabase.from("homework").update({ corrected_files: next }).eq("id", homeworkId).eq("teacher_id", ctx.userId);
  if (upErr) return "Nu am putut salva corectura. Încearcă din nou.";
  // The replaced copies are no longer listed anywhere; remove them from Storage (best effort).
  if (replaced.length) await ctx.supabase.storage.from("teachflow-files").remove(replaced.map(f => f.path).filter(p => p.startsWith(`hw/${ctx.userId}/`)));
  if (!replaced.length) notifyHomeworkCorrected(homeworkId);
  refresh();
  return null;
}

/** Removes a corrected copy (the student sees the original photo again). */
export async function deleteHomeworkCorrection(formData: FormData) {
  const ctx = await teacherCtx();
  const id = String(formData.get("id") ?? "");
  const path = String(formData.get("path") ?? "");
  if (!ctx || !id || !path) return;
  const { data: h } = await ctx.supabase.from("homework").select("corrected_files").eq("id", id).eq("teacher_id", ctx.userId).maybeSingle();
  if (!h) return;
  const next = correctedFiles(h.corrected_files).filter(f => f.path !== path);
  const { error } = await ctx.supabase.from("homework").update({ corrected_files: next }).eq("id", id).eq("teacher_id", ctx.userId);
  if (!error && path.startsWith(`hw/${ctx.userId}/`)) await ctx.supabase.storage.from("teachflow-files").remove([path]);
  refresh();
}
