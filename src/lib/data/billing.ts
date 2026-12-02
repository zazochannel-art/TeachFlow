import { createClient } from "@/lib/supabase/server";
import { monthRange } from "@/lib/reports/monthly";
import { monthlyCharges } from "@/lib/billing/monthly";
import { readMonthBilling, type MonthBilling } from "@/lib/billing/load";
import { buildDemoWorkspace, demoAttendance } from "./demo";
import { demoPackages } from "./packages";
import type { Workspace } from "./workspace";

/** The signed-in teacher's bills for `month` ("YYYY-MM"); the demo computes them from its sample lessons. */
export async function loadMonthBilling(ws: Workspace, month: string): Promise<MonthBilling & { auto: boolean }> {
  if (ws.mode === "demo") {
    const demo = buildDemoWorkspace();
    const { start, end } = monthRange(month, ws.timezone);
    const lessons = demo.lessons.filter(l => new Date(l.starts_at) >= start && new Date(l.starts_at) < end);
    const charges = monthlyCharges({ courses: demo.courses, enrollments: demo.enrollments, lessons, attendance: demoAttendance(), packages: demoPackages() });
    return { month, charges, billed: new Set(), ready: true, auto: false };
  }
  const db = await createClient();
  if (!db || !ws.userId) return { month, charges: [], billed: new Set(), ready: false, auto: false };
  const [billing, tp] = await Promise.all([
    readMonthBilling(db, ws.userId, month, ws.timezone),
    db.from("teacher_profiles").select("auto_billing").eq("user_id", ws.userId).maybeSingle()
  ]);
  return { ...billing, auto: Boolean(tp.data?.auto_billing) };
}
