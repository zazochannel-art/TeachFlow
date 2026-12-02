import { createClient } from "@/lib/supabase/server";
import type { AgreementAcceptance, AgreementTemplate, MyAgreement } from "@/lib/agreements";
import { demoAgreementAcceptances, demoAgreementTemplates } from "./demo-extras";

const TEMPLATE_COLS = "id, course_id, title, rules, price_terms, cancellation, is_active, version, updated_at";
const ACCEPT_COLS = "id, student_id, template_id, version, accepted_role, accepted_name, accepted_email, accepted_at";

export interface TeacherAgreements { ready: boolean; templates: AgreementTemplate[]; acceptances: AgreementAcceptance[] }

/** The teacher's agreements and every acceptance (migration 0040); ready is false before it. */
export async function loadTeacherAgreements(demo = false): Promise<TeacherAgreements> {
  if (demo) return { ready: true, templates: demoAgreementTemplates(), acceptances: demoAgreementAcceptances() };
  const db = await createClient();
  if (!db) return { ready: false, templates: [], acceptances: [] };
  const [t, a] = await Promise.all([
    db.from("agreement_templates").select(TEMPLATE_COLS).order("created_at"),
    db.from("agreement_acceptances").select(ACCEPT_COLS).order("accepted_at", { ascending: false }).limit(3000)
  ]);
  if (t.error || a.error) return { ready: false, templates: [], acceptances: [] };
  return { ready: true, templates: (t.data ?? []) as AgreementTemplate[], acceptances: (a.data ?? []) as AgreementAcceptance[] };
}

/**
 * The agreements of the signed-in parent's children, or of the signed-in student, with whether the
 * current text is accepted. Empty before the migration or when the teacher has none.
 */
export async function loadMyAgreements(demo: { studentId: string; studentName: string } | null = null): Promise<MyAgreement[]> {
  if (demo) {
    const t = demoAgreementTemplates()[0];
    return [{
      student_id: demo.studentId, student_name: demo.studentName, teacher_name: "Profesor Demo", template_id: t.id, course_title: null,
      title: t.title, rules: t.rules, price_terms: t.price_terms, cancellation: t.cancellation, version: t.version, accepted_at: null, accepted_name: null
    }];
  }
  const db = await createClient();
  if (!db) return [];
  const { data, error } = await db.rpc("my_agreements");
  return error || !Array.isArray(data) ? [] : (data as MyAgreement[]);
}
