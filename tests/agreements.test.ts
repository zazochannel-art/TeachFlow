import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { agreementState, agreementsFor, type AgreementAcceptance, type AgreementTemplate } from "@/lib/agreements";

const tpl = (id: string, course_id: string | null, version = 1, is_active = true): AgreementTemplate =>
  ({ id, course_id, title: id, rules: "r", price_terms: "", cancellation: "", is_active, version, updated_at: "2026-12-01T00:00:00Z" });
const acc = (template_id: string, version: number, at = "2026-12-01T10:00:00Z"): AgreementAcceptance =>
  ({ id: `${template_id}-${version}`, student_id: "s", template_id, version, accepted_role: "parent", accepted_name: "Maria", accepted_email: null, accepted_at: at });
const enr = (course_id: string, status = "active") => ({ student_id: "s", course_id, status });

describe("agreementsFor", () => {
  const general = tpl("g", null);
  const math = tpl("m", "c-math");
  it("gives the general agreement to a student without courses", () => {
    expect(agreementsFor("s", [general, math], []).map(x => x.id)).toEqual(["g"]);
  });
  it("uses the course's own agreement instead of the general one", () => {
    expect(agreementsFor("s", [general, math], [enr("c-math")]).map(x => x.id)).toEqual(["m"]);
  });
  it("adds the general one for a course without its own", () => {
    expect(agreementsFor("s", [general, math], [enr("c-math"), enr("c-eng")]).map(x => x.id).sort()).toEqual(["g", "m"]);
  });
  it("ignores agreements that are off and enrolments that ended", () => {
    expect(agreementsFor("s", [general, tpl("m", "c-math", 1, false)], [enr("c-math")]).map(x => x.id)).toEqual(["g"]);
    expect(agreementsFor("s", [general, math], [enr("c-math", "completed")]).map(x => x.id)).toEqual(["g"]);
  });
  it("gives nothing when the teacher has no agreement", () => {
    expect(agreementsFor("s", [], [enr("c-math")])).toEqual([]);
  });
});

describe("agreementState", () => {
  it("is signed only when every current version is accepted", () => {
    expect(agreementState([tpl("g", null, 2)], [acc("g", 2)], "s").state).toBe("signed");
    expect(agreementState([tpl("g", null, 2), tpl("m", "c", 1)], [acc("g", 2)], "s").state).toBe("pending");
  });
  it("asks again after the text changed", () => {
    const r = agreementState([tpl("g", null, 3)], [acc("g", 2)], "s");
    expect(r.state).toBe("outdated");
    expect(r.latest?.version).toBe(2);
  });
  it("is pending with no acceptance and none without an agreement", () => {
    expect(agreementState([tpl("g", null)], [], "s").state).toBe("pending");
    expect(agreementState([], [], "s").state).toBe("none");
  });
});

describe("agreements migration", () => {
  const sql = readFileSync(new URL("../supabase/migrations/0040_parent_agreements.sql", import.meta.url), "utf8");
  it("never lets the API write or change acceptances directly", () => {
    expect(sql).toMatch(/revoke all on public\.agreement_acceptances from anon, authenticated;\s*grant select on public\.agreement_acceptances to authenticated;/);
  });
  it("keeps the same rule as the app for which agreement applies", () => {
    expect(sql).toMatch(/private\.student_agreements/);
    expect(sql).toMatch(/where not exists \(select 1 from enrolled\)/);
  });
});
