/** Agreements with parents (migration 0040): pure helpers shared by the pages and the tests. */

import type { T } from "@/lib/i18n/core";

export interface AgreementTemplate {
  id: string;
  course_id: string | null;
  title: string;
  rules: string;
  price_terms: string;
  cancellation: string;
  is_active: boolean;
  version: number;
  updated_at: string;
}

export interface AgreementAcceptance {
  id: string;
  student_id: string;
  template_id: string | null;
  version: number;
  accepted_role: "parent" | "student";
  accepted_name: string;
  accepted_email: string | null;
  accepted_at: string;
}

/** One agreement as the parent or the student sees it (rpc my_agreements). */
export interface MyAgreement {
  student_id: string;
  student_name: string;
  teacher_name: string | null;
  template_id: string;
  course_title: string | null;
  title: string;
  rules: string;
  price_terms: string;
  cancellation: string;
  version: number;
  accepted_at: string | null;
  accepted_name: string | null;
}

/**
 * The agreements a student must accept, the same rule as private.student_agreements() in SQL: for
 * each course they are actively enrolled in, that course's agreement if it has one, otherwise the
 * general one. A student with no course gets the general one.
 */
export function agreementsFor(studentId: string, templates: AgreementTemplate[], enrollments: Array<{ student_id: string; course_id: string; status: string }>): AgreementTemplate[] {
  const active = templates.filter(t => t.is_active);
  const general = active.find(t => t.course_id === null);
  const courses = enrollments.filter(e => e.student_id === studentId && e.status === "active").map(e => e.course_id);
  const out = new Map<string, AgreementTemplate>();
  if (courses.length === 0 && general) out.set(general.id, general);
  for (const c of courses) {
    const own = active.find(t => t.course_id === c) ?? general;
    if (own) out.set(own.id, own);
  }
  return [...out.values()];
}

export type AgreementState = "none" | "signed" | "outdated" | "pending";

/**
 * Where a student stands: "none" (no agreement applies), "signed" (every current version accepted),
 * "outdated" (an older version was accepted, the new text not yet), "pending" (never accepted).
 */
export function agreementState(required: AgreementTemplate[], acceptances: AgreementAcceptance[], studentId: string): { state: AgreementState; latest: AgreementAcceptance | null } {
  const mine = acceptances.filter(a => a.student_id === studentId).sort((a, b) => b.accepted_at.localeCompare(a.accepted_at));
  if (required.length === 0) return { state: "none", latest: mine[0] ?? null };
  const current = required.every(t => mine.some(a => a.template_id === t.id && a.version === t.version));
  if (current) {
    const latest = mine.find(a => required.some(t => t.id === a.template_id && t.version === a.version)) ?? null;
    return { state: "signed", latest };
  }
  const older = required.some(t => mine.some(a => a.template_id === t.id && a.version < t.version));
  return { state: older ? "outdated" : "pending", latest: mine[0] ?? null };
}

/** The agreements still waiting for this account, one entry per child and agreement. */
export const pendingAgreements = (rows: MyAgreement[]) => rows.filter(r => !r.accepted_at);

export const stateLabel = (s: AgreementState, t: T) =>
  s === "signed" ? t("Semnat") : s === "outdated" ? t("De semnat din nou") : s === "pending" ? t("Nesemnat") : t("Fără acord");
