"use server";

import { isMonthKey } from "@/lib/reports/monthly";
import { readMonthBilling, chargeKey } from "@/lib/billing/load";
import { insertMonthBills } from "@/lib/billing/write";
import { DEMO_STATE, type FormState, refresh, teacherCtx, teacherTimezone, dbError } from "./common";

/**
 * Makes the month's bills (migration 0035): one pending payment per student and course, for the
 * lessons held that month. Bills already made for that month are skipped, so it can be run again.
 */
export async function createMonthBills(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await teacherCtx();
  if (!ctx) return DEMO_STATE;
  const month = String(formData.get("month") ?? "");
  if (!isMonthKey(month)) return { error: "Alege luna." };
  const tz = await teacherTimezone(ctx);
  const billing = await readMonthBilling(ctx.supabase, ctx.userId, month, tz);
  if (!billing.ready) return { error: "Facturarea lunară are nevoie de actualizarea bazei de date (migrarea 0035)." };
  const todo = billing.charges.filter(c => !billing.billed.has(chargeKey(c)));
  if (!todo.length) return { ok: "Nu sunt plăți noi de creat pentru luna aceasta." };
  const { error } = await insertMonthBills(ctx.supabase, ctx.userId, month, todo);
  if (error) return { error: dbError(error) };
  refresh();
  return { ok: "Plățile lunii au fost create." };
}

/** Turns the automatic bills on the 1st of the month on or off. */
export async function setAutoBilling(formData: FormData) {
  const ctx = await teacherCtx();
  if (!ctx) return;
  await ctx.supabase.from("teacher_profiles").update({ auto_billing: formData.get("on") === "1" }).eq("user_id", ctx.userId);
  refresh();
}
