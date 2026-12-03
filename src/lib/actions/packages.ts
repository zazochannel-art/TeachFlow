"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { emailInvoice } from "@/lib/invoices/notify";
import { zonedToUtc } from "@/lib/time";
import { DEMO_STATE, type FormState, currency, optId, optMoney, optText, parseForm, refresh, teacherCtx, teacherTimezone, dbError } from "./common";

const packageSchema = z.object({
  student_id: z.string().uuid("Alege elevul."),
  course_id: optId,
  lessons_total: z.coerce.number().int().min(1, "Minim o lecție.").max(200, "Maxim 200 de lecții."),
  price: optMoney,
  currency,
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Alege data."),
  payment: z.enum(["none", "pending", "paid"]).default("none"),
  note: optText(300)
});

/**
 * New lesson package (migration 0034). With a price it can also record the payment: "paid" now
 * or "pending" (to collect), linked to the package and with the usual invoice e-mail.
 */
export async function savePackage(_: FormState, formData: FormData): Promise<FormState> {
  const ctx = await teacherCtx();
  if (!ctx) return DEMO_STATE;
  const parsed = parseForm(packageSchema, formData);
  if ("error" in parsed) return parsed;
  const v = parsed.data;
  if (v.payment !== "none" && !v.price) return { error: "Scrie prețul pachetului ca să înregistrezi plata." };

  const tz = await teacherTimezone(ctx);
  const [y, m, d] = v.start.split("-").map(Number);
  const starts_at = zonedToUtc(y, m, d, 0, 0, tz).toISOString();

  let payment_id: string | null = null;
  if (v.payment !== "none" && v.price) {
    const { data, error } = await ctx.supabase.from("payments").insert({
      teacher_id: ctx.userId, student_id: v.student_id, course_id: v.course_id, amount: v.price, currency: v.currency, status: v.payment,
      paid_at: v.payment === "paid" ? new Date().toISOString() : null, due_date: v.payment === "pending" ? v.start : null,
      note: v.note ?? `Pachet ${v.lessons_total} lecții`
    }).select("id").single();
    if (error) return { error: dbError(error) };
    payment_id = data.id as string;
  }

  const { error } = await ctx.supabase.from("lesson_packages").insert({
    teacher_id: ctx.userId, student_id: v.student_id, course_id: v.course_id, lessons_total: v.lessons_total,
    price: v.price, currency: v.currency, starts_at, payment_id, note: v.note
  });
  if (error) {
    // No package: take the payment back too, so it is not left on its own (and no invoice goes out).
    if (payment_id) await ctx.supabase.from("payments").delete().eq("id", payment_id).eq("teacher_id", ctx.userId);
    if (/lesson_packages/.test(error.message)) return { error: "Pachetele de lecții au nevoie de actualizarea bazei de date (migrarea 0034)." };
    return { error: dbError(error) };
  }
  if (payment_id) emailInvoice(payment_id, v.payment === "paid" ? "paid" : "issued", (await headers()).get("origin"));
  refresh();
  return { ok: "Pachetul a fost adăugat." };
}

export async function deletePackage(formData: FormData) {
  const ctx = await teacherCtx();
  const id = String(formData.get("id") ?? "");
  if (!ctx || !id) return;
  await ctx.supabase.from("lesson_packages").delete().eq("id", id).eq("teacher_id", ctx.userId);
  refresh();
}
