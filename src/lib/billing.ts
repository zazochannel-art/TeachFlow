import { YEAR_MONTHS, planOf, type PlanCode } from "@/lib/plans";

/** The owner's payment details shown to teachers (table billing_settings, migration 0032). */
export interface BillingSettings {
  recipient_name: string | null;
  mia_phone: string | null;
  iban: string | null;
  bank_name: string | null;
  note: string | null;
}

/** An open order for a paid plan (table plan_requests). */
export interface PlanOrder {
  id: string;
  plan_code: PlanCode;
  billing_period: "month" | "year";
  amount: number | null;
  reference: string | null;
  paid_at: string | null;
  created_at: string;
}

/** Price in MDL for a plan and period: the yearly price is 10 months. The database repeats it in private.plan_price(). */
export function planPrice(code: PlanCode, period: "month" | "year") {
  const month = planOf(code).priceMonth;
  return period === "year" ? month * YEAR_MONTHS : month;
}

/** "MD24AG000225100013104168" → "MD24 AG00 0225 1000 1310 4168" (easier to read and type). */
export function formatIban(iban: string) {
  return iban.replace(/\s+/g, "").toUpperCase().replace(/(.{4})(?=.)/g, "$1 ");
}

/** True when teachers have at least one way to pay. */
export function canPay(s: BillingSettings | null): s is BillingSettings {
  return Boolean(s && (s.mia_phone || s.iban));
}
