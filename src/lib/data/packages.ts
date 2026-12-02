import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { buildDemoWorkspace } from "./demo";
import type { FeedItem } from "./derive";
import type { Workspace } from "./workspace";
import type { T } from "@/lib/i18n/core";
import type { LessonPackage } from "@/types/database";

/** A package is "low" when this many lessons (or fewer) are left. */
export const PACKAGE_LOW = 2;

const COLS = "id, student_id, course_id, lessons_total, price, currency, starts_at, payment_id, note, created_at";

/** Packages (migration 0034) with their used lessons, oldest first; [] before the migration. */
export async function readPackages(db: SupabaseClient, studentIds?: string[]): Promise<LessonPackage[]> {
  let q = db.from("lesson_packages").select(COLS).order("starts_at").order("created_at").limit(2000);
  if (studentIds) q = q.in("student_id", studentIds.length ? studentIds : ["00000000-0000-0000-0000-000000000000"]);
  const [{ data, error }, usage] = await Promise.all([q, db.from("lesson_package_usage").select("package_id, lessons_used").limit(2000)]);
  if (error) return [];
  const used = new Map((usage.data ?? []).map(u => [u.package_id as string, Number(u.lessons_used)]));
  return (data ?? []).map(p => ({ ...p, price: p.price == null ? null : Number(p.price), lessons_used: used.get(p.id as string) ?? 0 })) as LessonPackage[];
}

/** The signed-in teacher's packages (RLS keeps them to their own). */
export async function loadPackages(ws: Workspace): Promise<LessonPackage[]> {
  if (ws.mode === "demo") return demoPackages();
  const db = await createClient();
  return db ? readPackages(db) : [];
}

/** The package that counts now for each student and course: the latest one started. */
export function currentPackages(list: LessonPackage[], now = new Date()): LessonPackage[] {
  const latest = new Map<string, LessonPackage>();
  for (const p of list) {
    if (new Date(p.starts_at) > now) continue;
    const key = `${p.student_id}|${p.course_id ?? ""}`;
    const cur = latest.get(key);
    if (!cur || cur.starts_at < p.starts_at || (cur.starts_at === p.starts_at && cur.created_at < p.created_at)) latest.set(key, p);
  }
  return [...latest.values()];
}

export const remaining = (p: LessonPackage) => p.lessons_total - p.lessons_used;

/** "ok", "low" (PACKAGE_LOW or fewer left) or "done" (used up, or more lessons than paid). */
export function packageState(p: LessonPackage): "ok" | "low" | "done" {
  const left = remaining(p);
  return left <= 0 ? "done" : left <= PACKAGE_LOW ? "low" : "ok";
}

/** Dashboard task: students whose current package is nearly or fully used. */
export function packageTasks(ws: Workspace, list: LessonPackage[], t: T): FeedItem[] {
  const active = new Set(ws.students.filter(s => s.status === "active").map(s => s.id));
  const ending = currentPackages(list).filter(p => active.has(p.student_id) && packageState(p) !== "ok")
    .sort((a, b) => remaining(a) - remaining(b));
  if (!ending.length) return [];
  const first = ending[0];
  const name = ws.students.find(s => s.id === first.student_id)?.full_name ?? t("Elev");
  const left = remaining(first);
  return [{
    id: "t-packages", kind: "payment",
    title: ending.length > 1 ? t("Pachete pe terminate") : name,
    emphasis: String(ending.length),
    body: ending.length > 1
      ? t("elevi cu 0–{n} lecții rămase · propune un pachet nou", { n: PACKAGE_LOW })
      : left <= 0 ? t("pachetul de lecții s-a terminat") : t.n("mai are {n} lecție în pachet|mai are {n} lecții în pachet|mai are {n} de lecții în pachet", left),
    href: ending.length > 1 ? "/students" : `/students?edit=${first.student_id}#pachete`
  }];
}

/** Demo packages: one nearly used (Maria), one fresh (Elena's piano lessons). */
export function demoPackages(): LessonPackage[] {
  const ws = buildDemoWorkspace();
  const ago = (days: number) => new Date(Date.now() - days * 86400000).toISOString();
  const used = (studentId: string, courseId: string, since: string) => ws.lessons.filter(l => l.status === "completed" && l.course_id === courseId
    && l.starts_at >= since && (l.student_id === studentId || !l.student_id)).length;
  const rows: Array<Omit<LessonPackage, "lessons_used">> = [
    { id: "demo-pk0", student_id: "demo-s0", course_id: "demo-c0", lessons_total: 8, price: 1800, currency: "MDL", starts_at: ago(44), payment_id: "demo-p0", note: null, created_at: ago(44) },
    { id: "demo-pk1", student_id: "demo-s2", course_id: "demo-c3", lessons_total: 8, price: 2600, currency: "MDL", starts_at: ago(15), payment_id: "demo-p1", note: null, created_at: ago(15) }
  ];
  return rows.map(r => ({ ...r, lessons_used: used(r.student_id, r.course_id!, r.starts_at) }));
}
