import { requireTeacher } from "./workspace";
import { createClient } from "@/lib/supabase/server";
import type { LibraryItem } from "@/types/database";

const COLUMNS = "id, course_id, title, description, kind, file, url, shared, created_at";

/** The signed-in teacher's materials (migration 0013). `ready` is false before the migration. */
export async function loadTeacherLibrary(): Promise<{ ready: boolean; items: LibraryItem[] }> {
  const { supabase, userId } = await requireTeacher();
  if (!supabase || !userId) return { ready: true, items: [] };
  const { data, error } = await supabase.from("library_items").select(COLUMNS).eq("teacher_id", userId).order("created_at", { ascending: false }).limit(1000);
  if (error) return { ready: false, items: [] };
  return { ready: true, items: (data as LibraryItem[]) ?? [] };
}

/** Shared materials of the signed-in student's courses (RLS decides which). */
export async function loadStudentLibrary(): Promise<{ ready: boolean; items: LibraryItem[] }> {
  const supabase = await createClient();
  if (!supabase) return { ready: true, items: [] };
  const { data, error } = await supabase.from("library_items").select(COLUMNS).eq("shared", true).order("created_at", { ascending: false }).limit(500);
  if (error) return { ready: false, items: [] };
  return { ready: true, items: (data as LibraryItem[]) ?? [] };
}

export interface BoardPdfItem { lessonId: string; title: string; startsAt: string; file: { path: string; name: string; size: number } }

/** Whiteboards of the student's lessons sent as PDF (lesson tools, migration 0038; RLS decides which). */
export async function loadStudentBoardPdfs(): Promise<BoardPdfItem[]> {
  const supabase = await createClient();
  if (!supabase) return [];
  const { data, error } = await supabase.from("lesson_live").select("lesson_id, board_pdf, lessons(title, starts_at)").not("board_pdf", "is", null).order("updated_at", { ascending: false }).limit(60);
  if (error || !data) return [];
  const out: BoardPdfItem[] = [];
  for (const row of data as unknown as Array<{ lesson_id: string; board_pdf: { path?: unknown; name?: unknown; size?: unknown } | null; lessons: { title: string; starts_at: string } | { title: string; starts_at: string }[] | null }>) {
    const l = Array.isArray(row.lessons) ? row.lessons[0] : row.lessons;
    const f = row.board_pdf;
    if (!l || !f || typeof f.path !== "string" || !f.path.startsWith(`lesson/${row.lesson_id}/`)) continue;
    out.push({ lessonId: row.lesson_id, title: l.title, startsAt: l.starts_at, file: { path: f.path, name: typeof f.name === "string" ? f.name : "tabla.pdf", size: Number(f.size) || 0 } });
  }
  return out.sort((a, b) => b.startsAt.localeCompare(a.startsAt));
}
