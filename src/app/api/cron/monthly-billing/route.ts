import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { hasCronSecret } from "@/lib/cron/auth";
import { timeBudget, workSeconds } from "@/lib/cron/budget";
import { eachLimit } from "@/lib/concurrency";
import { readAll } from "@/lib/data/paged";
import { chargeKey, readMonthBilling } from "@/lib/billing/load";
import { insertMonthBills } from "@/lib/billing/write";
import { isMonthKey, previousMonth } from "@/lib/reports/monthly";
import { DEFAULT_TZ } from "@/lib/time";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Monthly bills (migration 0035), called by Vercel Cron on the 1st of every month (vercel.json)
 * with `Authorization: Bearer $CRON_SECRET`. For every teacher with "automatic" on, it creates the
 * previous month's payments to collect: lessons attended × course price, for students without a
 * lesson package. The unique month key makes later runs skip what is already billed, so the
 * second run of the day finishes the teachers the first one had no time for.
 * `?dry=1` counts the bills without writing; `?month=YYYY-MM` picks another month.
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  if (!hasCronSecret(request.headers.get("authorization"), secret)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SECRET_KEY;
  const missing = [!url && "NEXT_PUBLIC_SUPABASE_URL", !serviceKey && "SUPABASE_SECRET_KEY"].filter(Boolean);
  if (missing.length) return NextResponse.json({ error: "not configured", missing }, { status: 503 });

  const dry = request.nextUrl.searchParams.get("dry") === "1";
  const forced = request.nextUrl.searchParams.get("month");
  const budget = timeBudget(workSeconds(maxDuration));
  const db = createClient(url!, serviceKey!, { auth: { persistSession: false, autoRefreshToken: false } });
  const now = new Date();

  const { data: teachers, error } = await readAll<{ user_id: string }>((a, b) =>
    db.from("teacher_profiles").select("user_id").eq("auto_billing", true).order("user_id").range(a, b), 500_000);
  if (error || !teachers) return NextResponse.json({ error: "apply supabase/migrations/0035_monthly_billing.sql", detail: error?.message }, { status: 503 });

  const result = { teachers: teachers.length, bills: 0, alreadyBilled: 0, failed: 0, deferred: 0 };
  await eachLimit(teachers, 4, async ({ user_id: teacherId }) => {
    if (budget.spent()) { result.deferred++; return; }
    try {
      const { data: profile } = await db.from("profiles").select("timezone").eq("id", teacherId).maybeSingle();
      const tz = profile?.timezone || DEFAULT_TZ;
      const month = isMonthKey(forced) ? forced : previousMonth(now, tz);
      const billing = await readMonthBilling(db, teacherId, month, tz);
      const todo = billing.charges.filter(c => !billing.billed.has(chargeKey(c)));
      result.alreadyBilled += billing.charges.length - todo.length;
      if (dry) { result.bills += todo.length; return; }
      const { count, error } = await insertMonthBills(db, teacherId, month, todo);
      if (error) throw new Error(error.message);
      result.bills += count;
    } catch (e) {
      result.failed++;
      console.error("monthly billing failed", teacherId, e instanceof Error ? e.message : e);
    }
  });
  return NextResponse.json(result);
}
