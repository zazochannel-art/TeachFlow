"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireTeacher } from "@/lib/data/workspace";
import { DEMO_STATE, type FormState, parseForm, dbError, optText } from "./common";
import { pushToUsers, serviceClient } from "@/lib/push/server";
import { planOf } from "@/lib/plans";

const MIGRATION_MSG = "Aplică migrarea 0005_manual_billing.sql în Supabase pentru abonamente.";
const MIGRATION_032 = "Aplică migrarea 0032_buy_subscription.sql în Supabase pentru plata abonamentelor.";

const requestSchema = z.object({
  plan_code: z.enum(["starter", "pro", "premium"]),
  billing_period: z.enum(["month", "year"]),
  note: z.string().trim().max(500).optional().transform(v => (v ? v : null))
});

/** Teacher starts buying a paid plan; the database sets the price and the payment code. The owner confirms after the payment arrives. */
export async function requestPlan(_: FormState, formData: FormData): Promise<FormState> {
  const { supabase, userId } = await requireTeacher();
  if (!supabase || !userId) return DEMO_STATE;
  const parsed = parseForm(requestSchema, formData);
  if ("error" in parsed) return parsed;
  const { error } = await supabase.from("plan_requests").insert(parsed.data);
  if (error) {
    if (error.code === "23505") return { error: "Ai deja o cerere în așteptare." };
    if (error.code === "42P01" || /plan_requests/.test(error.message)) return { error: MIGRATION_MSG };
    return { error: dbError(error) };
  }
  revalidatePath("/billing");
  return { ok: "Comanda a fost creată. Plătește cu datele de mai jos." };
}

/** Owners' user ids (the admin role), read with the secret key; empty when it is not configured. */
async function ownerIds() {
  const db = serviceClient();
  if (!db) return { db: null, ids: [] as string[] };
  const { data } = await db.from("user_roles").select("user_id").eq("role", "admin");
  return { db, ids: (data ?? []).map(r => r.user_id as string) };
}

/** Teacher: "Am plătit". The owner gets a push notification to check the account and confirm. */
export async function markPlanPaid(formData: FormData) {
  const { supabase, userId } = await requireTeacher();
  const id = String(formData.get("id") ?? "");
  if (!supabase || !userId || !id) return;
  const { error } = await supabase.rpc("mark_plan_request_paid", { p_request: id });
  if (error) { console.error("mark paid", error.message); return; }
  const { data: req } = await supabase.from("plan_requests").select("plan_code, amount, reference").eq("id", id).maybeSingle();
  const { db, ids } = await ownerIds();
  if (db && req) {
    await pushToUsers(db, ids, t => ({
      title: t("Plată de confirmat"),
      body: t("{code} · {plan} · {amount} MDL", { code: req.reference ?? "", plan: planOf(req.plan_code).name, amount: Number(req.amount ?? 0) }),
      url: "/admin",
      tag: "plan-paid"
    }));
  }
  revalidatePath("/billing");
}

/** Owner: the money arrived, so the plan is activated (or extended) by one month or one year. */
export async function adminConfirmPlanRequest(formData: FormData) {
  const { supabase, isAdmin } = await requireTeacher();
  const id = String(formData.get("id") ?? "");
  if (!supabase || !isAdmin || !id) return;
  const { data: req } = await supabase.from("plan_requests").select("teacher_id, plan_code").eq("id", id).maybeSingle();
  const { error } = await supabase.rpc("admin_confirm_plan_request", { p_request: id });
  if (error) { console.error("confirm plan", error.message); return; }
  const db = serviceClient();
  if (db && req) {
    await pushToUsers(db, [req.teacher_id as string], t => ({
      title: t("Abonamentul tău este activ"),
      body: t("Plata a fost confirmată. Planul {plan} este activ.", { plan: planOf(req.plan_code).name }),
      url: "/billing",
      tag: "plan-active"
    }));
  }
  revalidatePath("/admin");
}

const settingsSchema = z.object({
  recipient_name: optText(120),
  mia_phone: optText(30).refine(v => !v || /^\+?[0-9 ()-]{6,30}$/.test(v), "Numărul de telefon nu pare corect."),
  iban: optText(40).refine(v => !v || /^[A-Za-z]{2}[0-9A-Za-z ]{10,38}$/.test(v), "IBAN-ul nu pare corect."),
  bank_name: optText(80),
  note: optText(500)
});

/** Owner: the payment details shown to teachers on the subscription page. */
export async function adminSaveBillingSettings(_: FormState, formData: FormData): Promise<FormState> {
  const { supabase, isAdmin } = await requireTeacher();
  if (!supabase) return DEMO_STATE;
  if (!isAdmin) return { error: "Doar administratorul poate modifica abonamentele." };
  const parsed = parseForm(settingsSchema, formData);
  if ("error" in parsed) return parsed;
  const v = parsed.data;
  if (!v.mia_phone && !v.iban) return { error: "Completează cel puțin numărul pentru MIA sau IBAN-ul." };
  const { error } = await supabase.rpc("admin_save_billing_settings", {
    p_recipient: v.recipient_name ?? "", p_phone: v.mia_phone ?? "", p_iban: v.iban ?? "", p_bank: v.bank_name ?? "", p_note: v.note ?? ""
  });
  if (error) return { error: error.message.includes("admin_save_billing_settings") ? MIGRATION_032 : dbError(error) };
  revalidatePath("/admin");
  revalidatePath("/billing");
  return { ok: "Datele de plată au fost salvate." };
}

export async function cancelPlanRequest(formData: FormData) {
  const { supabase, userId } = await requireTeacher();
  const id = String(formData.get("id") ?? "");
  if (!supabase || !userId || !id) return;
  await supabase.from("plan_requests").delete().eq("id", id).eq("teacher_id", userId).eq("status", "pending");
  revalidatePath("/billing");
}

const setSchema = z.object({
  teacher_id: z.string().uuid(),
  plan_code: z.enum(["free", "starter", "pro", "premium"]),
  status: z.enum(["trialing", "active", "past_due", "cancelled", "expired"]),
  paid_until: z.string().optional().transform(v => (v ? v : null)).refine(v => !v || /^\d{4}-\d{2}-\d{2}$/.test(v), "Dată invalidă.")
});

/** Admin only (checked again in the database function): set a teacher's plan by hand. */
export async function adminSetSubscription(_: FormState, formData: FormData): Promise<FormState> {
  const { supabase, isAdmin } = await requireTeacher();
  if (!supabase) return DEMO_STATE;
  if (!isAdmin) return { error: "Doar administratorul poate modifica abonamentele." };
  const parsed = parseForm(setSchema, formData);
  if ("error" in parsed) return parsed;
  const v = parsed.data;
  const { error } = await supabase.rpc("admin_set_subscription", {
    p_teacher: v.teacher_id, p_plan: v.plan_code, p_status: v.status,
    p_period_end: v.paid_until ? new Date(`${v.paid_until}T23:59:59Z`).toISOString() : null
  });
  if (error) return { error: dbError(error) };
  revalidatePath("/admin");
  return { ok: "Abonament actualizat." };
}

export async function adminCloseRequest(formData: FormData) {
  const { supabase, isAdmin } = await requireTeacher();
  const id = String(formData.get("id") ?? "");
  if (!supabase || !isAdmin || !id) return;
  await supabase.rpc("admin_close_request", { p_request: id });
  revalidatePath("/admin");
}
