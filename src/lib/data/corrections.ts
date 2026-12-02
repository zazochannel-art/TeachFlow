import { createClient } from "@/lib/supabase/server";
import { storedFiles, type FileRef } from "@/lib/files";
import { DEMO_CORRECTIONS } from "./demo-extras";

/** One corrected photo: the copy the teacher drew on, and the photo it was made from. */
export type CorrectedFile = FileRef & { source?: string };

export function correctedFiles(raw: unknown): CorrectedFile[] {
  const list = Array.isArray(raw) ? raw : [];
  const files = storedFiles(raw);
  return files.map(f => {
    const src = (list.find(x => x && typeof x === "object" && (x as Record<string, unknown>).path === f.path) as Record<string, unknown> | undefined)?.source;
    return typeof src === "string" ? { ...f, source: src } : f;
  });
}

/**
 * Corrected photos per homework id (migration 0039). Loaded apart from the homework rows, so the
 * pages keep working before the migration (the column is missing → no corrections).
 */
export async function loadCorrections(ids: string[], demo = false): Promise<Record<string, CorrectedFile[]>> {
  if (demo) return Object.fromEntries(ids.filter(id => DEMO_CORRECTIONS[id]).map(id => [id, DEMO_CORRECTIONS[id]]));
  const unique = [...new Set(ids)].filter(Boolean);
  if (!unique.length) return {};
  const db = await createClient();
  if (!db) return {};
  const out: Record<string, CorrectedFile[]> = {};
  for (let i = 0; i < unique.length; i += 150) {
    const { data, error } = await db.from("homework").select("id, corrected_files").in("id", unique.slice(i, i + 150));
    if (error) return {};
    for (const r of data ?? []) {
      const files = correctedFiles(r.corrected_files);
      if (files.length) out[r.id as string] = files;
    }
  }
  return out;
}
