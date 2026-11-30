import { NextResponse, type NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { hasCronSecret } from "@/lib/cron/auth";
import { timeBudget, workSeconds } from "@/lib/cron/budget";
import { serviceClient } from "@/lib/push/server";
import { RECORDINGS_BUCKET } from "@/lib/recording/model";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Every file in <lessonId>/<recordingId>/. */
async function removeFolder(db: SupabaseClient, folder: string) {
  const { data } = await db.storage.from(RECORDINGS_BUCKET).list(folder, { limit: 1000 });
  const paths = (data ?? []).filter(f => f.id).map(f => `${folder}/${f.name}`);
  if (paths.length) await db.storage.from(RECORDINGS_BUCKET).remove(paths);
  return paths.length;
}

/**
 * Daily (Vercel Cron, `Authorization: Bearer $CRON_SECRET`): deletes lesson recordings older than
 * 30 days (migration 0029), files first, then the rows. It also removes folders left behind by
 * recordings whose row is gone (a deleted lesson takes its rows with it, not its files).
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  if (!hasCronSecret(request.headers.get("authorization"), secret)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const db = serviceClient();
  if (!db) return NextResponse.json({ error: "not configured", missing: ["SUPABASE_SECRET_KEY"] }, { status: 503 });
  const budget = timeBudget(workSeconds(maxDuration));
  const result = { expired: 0, files: 0, orphans: 0, deferred: false };

  const { data: expired, error } = await db.from("lesson_recordings").select("id, lesson_id")
    .lt("expires_at", new Date().toISOString()).order("expires_at").limit(500);
  if (error) return NextResponse.json({ error: "apply supabase/migrations/0029_lesson_recordings.sql", detail: error.message }, { status: 503 });
  for (const r of (expired ?? []) as { id: string; lesson_id: string }[]) {
    if (budget.spent()) { result.deferred = true; break; }
    result.files += await removeFolder(db, `${r.lesson_id}/${r.id}`);
    await db.from("lesson_recordings").delete().eq("id", r.id);
    result.expired++;
  }

  // Folders without a recording row.
  const { data: lessons } = await db.storage.from(RECORDINGS_BUCKET).list("", { limit: 1000 });
  for (const l of (lessons ?? []).filter(f => !f.id && UUID_RE.test(f.name))) {
    if (budget.spent()) { result.deferred = true; break; }
    const { data: recs } = await db.storage.from(RECORDINGS_BUCKET).list(l.name, { limit: 1000 });
    const ids = (recs ?? []).filter(f => !f.id && UUID_RE.test(f.name)).map(f => f.name);
    if (!ids.length) continue;
    const { data: known } = await db.from("lesson_recordings").select("id").in("id", ids);
    const keep = new Set(((known ?? []) as { id: string }[]).map(k => k.id));
    for (const id of ids) {
      if (keep.has(id)) continue;
      result.files += await removeFolder(db, `${l.name}/${id}`);
      result.orphans++;
    }
  }
  return NextResponse.json(result);
}
