import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PLANS, YEAR_MONTHS } from "@/lib/plans";
import { canPay, formatIban, planPrice } from "@/lib/billing";
import { mentionsUpgrade } from "@/components/UpgradeLink";
import { QUOTA_EXCEEDED_MSG } from "@/lib/ai/quota";
import { dbError } from "@/lib/actions/common";

const sql = readFileSync(new URL("../supabase/migrations/0032_buy_subscription.sql", import.meta.url), "utf8");

describe("buying a plan (migration 0032)", () => {
  it("charges the same prices as src/lib/plans.ts", () => {
    for (const plan of PLANS.filter(p => p.code !== "free")) {
      expect(sql).toMatch(new RegExp(`when '${plan.code}' then ${plan.priceMonth}\\b`));
    }
    expect(sql).toMatch(new RegExp(`when 'year' then ${YEAR_MONTHS}\\b`));
    expect(planPrice("pro", "month")).toBe(299);
    expect(planPrice("pro", "year")).toBe(2990);
  });

  it("sets amount, code and paid time in the database, never from the browser", () => {
    expect(sql).toMatch(/before insert on public\.plan_requests/);
    expect(sql).toMatch(/new\.amount := private\.plan_price/);
    expect(sql).toMatch(/new\.paid_at := null/);
    expect(sql).toMatch(/new\.reference := code/);
  });

  it("lets only the owner confirm and edit payment details; teachers mark only their own order", () => {
    for (const fn of ["admin_save_billing_settings", "admin_confirm_plan_request", "admin_list_teachers"]) {
      const body = sql.slice(sql.indexOf(`function public.${fn}`));
      expect(body.slice(0, 900)).toMatch(/if not private\.is_admin\(\) then raise exception 'not_admin'/);
    }
    expect(sql).toMatch(/teacher_id = \(select auth\.uid\(\)\) and status = 'pending'/);
    expect(sql).toMatch(/revoke all on public\.billing_settings from anon, authenticated/);
    expect(sql).not.toMatch(/grant (insert|update|delete)[^;]*billing_settings/);
  });

  it("extends a running plan from its end date", () => {
    expect(sql).toMatch(/current_period_end > now\(\) then s\.current_period_end/);
    expect(sql).toMatch(/interval '1 year' else interval '1 month'/);
  });
});

describe("billing helpers", () => {
  it("groups an IBAN in blocks of four", () => {
    expect(formatIban("md24ag000225100013104168")).toBe("MD24 AG00 0225 1000 1310 4168");
  });
  it("needs a phone or an IBAN to pay", () => {
    expect(canPay(null)).toBe(false);
    expect(canPay({ recipient_name: "X", mia_phone: null, iban: null, bank_name: null, note: null })).toBe(false);
    expect(canPay({ recipient_name: null, mia_phone: "+37369000000", iban: null, bank_name: null, note: null })).toBe(true);
  });
  it("offers the upgrade link on limit messages only", () => {
    expect(mentionsUpgrade(QUOTA_EXCEEDED_MSG)).toBe(true);
    expect(mentionsUpgrade(dbError({ message: "student_limit_reached" }))).toBe(true);
    expect(mentionsUpgrade("Introdu suma.")).toBe(false);
  });
});
