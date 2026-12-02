// Demo data (no Supabase) for migration 0039: corrected photos, topic progress, reviews, and a
// longer payment history for the income statistics. The UI labels the demo as such.
import type { AgreementAcceptance, AgreementTemplate } from "@/lib/agreements";
import type { Payment } from "@/types/database";
import type { FileRef } from "@/lib/files";
import type { TopicRow } from "./topics";
import type { PublicReviews, Review } from "./reviews";
import type { TopicStatus } from "@/lib/topics";

/** Photos of handwritten homework in the demo (served from /public/demo). */
export const DEMO_PHOTO: FileRef = { path: "demo/tema-maria.jpg", name: "tema-maria.jpg", size: 182_000, type: "image/jpeg" };
export const DEMO_PHOTO_2: FileRef = { path: "demo/tema-present-perfect.jpg", name: "present-perfect.jpg", size: 164_000, type: "image/jpeg" };
export const DEMO_CORRECTED: FileRef & { source: string } = { path: "demo/tema-present-perfect-corectat.jpg", name: "corectat-present-perfect.jpg", size: 201_000, type: "image/jpeg", source: DEMO_PHOTO_2.path };

export const DEMO_CORRECTIONS: Record<string, Array<FileRef & { source?: string }>> = { "demo-h4": [DEMO_CORRECTED] };

const ago = (days: number) => new Date(Date.now() - days * 86400000).toISOString();

const SYLLABUS: Record<string, { students: string[]; topics: string[] }> = {
  "demo-c0": { students: ["demo-s0", "demo-s1", "demo-s2", "demo-s3"], topics: ["Present Simple", "Past Simple", "Present Perfect", "Conditionals", "Phrasal verbs", "Reported speech"] },
  "demo-c1": { students: ["demo-s4", "demo-s5", "demo-s6"], topics: ["Ecuații de gradul II", "Trigonometrie", "Logaritmi", "Derivate", "Integrale"] }
};
// A fixed pattern per student, so the demo grid looks lived-in but never changes between loads.
const PATTERN: TopicStatus[][] = [
  ["mastered", "mastered", "review", "learning", "todo", "todo"],
  ["mastered", "learning", "learning", "review", "todo", "todo"],
  ["mastered", "mastered", "mastered", "learning", "learning", "todo"],
  ["learning", "review", "todo", "todo", "todo", "todo"]
];

export function demoTopics(): TopicRow[] {
  const rows: TopicRow[] = [];
  for (const [course_id, c] of Object.entries(SYLLABUS)) {
    c.students.forEach((student_id, si) => c.topics.forEach((topic, ti) => {
      rows.push({
        id: `demo-t-${student_id}-${ti}-${course_id}`, student_id, course_id, topic,
        status: PATTERN[si % PATTERN.length][ti] ?? "todo",
        note: student_id === "demo-s0" && topic === "Present Perfect" ? "Confundă încă „since” și „for”." : null,
        created_at: ago(60 - ti * 7), updated_at: ago(ti)
      });
    }));
  }
  return rows;
}

export function demoReviews(): Review[] {
  return [
    { id: "demo-r0", student_id: "demo-s0", author_name: "Mama Mariei", rating: 5, body: "Maria vine de la lecții cu chef de învățat. În trei luni a trecut de la nota 6 la 9 la engleză. Mulțumim!", status: "pending", created_at: ago(1), updated_at: ago(1) },
    { id: "demo-r1", student_id: "demo-s4", author_name: "Tatăl Anei", rating: 5, body: "Explică foarte clar, iar raportul lunar ne ajută să știm exact ce are de recapitulat.", status: "approved", created_at: ago(12), updated_at: ago(11) },
    { id: "demo-r2", student_id: "demo-s2", author_name: "Elena M.", rating: 4, body: "Lecții bine organizate și teme verificate în aceeași zi. Aș vrea mai multe ore libere seara.", status: "approved", created_at: ago(30), updated_at: ago(29) }
  ];
}

export const DEMO_PUBLIC_REVIEWS: PublicReviews = {
  count: 3, average: 4.7,
  items: [
    { name: "Tatăl Anei", rating: 5, body: "Explică foarte clar, iar raportul lunar ne ajută să știm exact ce are de recapitulat.", created_at: ago(12) },
    { name: "Elena M.", rating: 4, body: "Lecții bine organizate și teme verificate în aceeași zi. Aș vrea mai multe ore libere seara.", created_at: ago(30) },
    { name: "Mama lui Victor", rating: 5, body: "Victor a luat 9,50 la BAC la matematică. Recomand din toată inima!", created_at: ago(64) }
  ]
};

/** Twelve months of paid lessons for the demo income statistics (not shown in the payment list). */
export function demoPaymentHistory(now = new Date()): Payment[] {
  const out: Payment[] = [];
  const plan: Array<[string, string, number]> = [
    ["demo-s0", "demo-c0", 1000], ["demo-s1", "demo-c0", 1000], ["demo-s2", "demo-c3", 1400],
    ["demo-s4", "demo-c1", 1200], ["demo-s5", "demo-c1", 1200], ["demo-s7", "demo-c2", 800], ["demo-s3", "demo-c0", 1000]
  ];
  for (let m = 1; m <= 11; m++) {
    plan.forEach(([student_id, course_id, amount], i) => {
      // Fewer students in summer, more from September.
      const month = new Date(now.getFullYear(), now.getMonth() - m, 1).getMonth();
      if ((month === 6 || month === 7) && i % 2 === 0) return;
      if (m > 8 && i >= 5) return;
      const paid = new Date(now.getFullYear(), now.getMonth() - m, 3 + i * 3, 12);
      out.push({ id: `demo-ph-${m}-${i}`, student_id, course_id, amount, currency: "MDL", status: "paid", due_date: null, paid_at: paid.toISOString(), method: "transfer", note: null, created_at: paid.toISOString() });
    });
  }
  return out;
}

// Agreements with parents (migration 0040) -------------------------------------------------------
export function demoAgreementTemplates(): AgreementTemplate[] {
  return [
    {
      id: "demo-ag0", course_id: null, title: "Acord pentru lecții", is_active: true, version: 2, updated_at: "2026-11-25T10:00:00Z",
      rules: "• Elevul vine la lecții pregătit și își face temele.\n• Lecțiile încep la ora stabilită; întârzierea nu prelungește lecția.\n• Comunicăm prin mesajele din TeachFlow.",
      price_terms: "• O lecție costă cât scrie în fișa cursului.\n• Plata se face până la prima lecție din lună.",
      cancellation: "• O lecție se poate anula sau muta cu cel puțin 24 de ore înainte, fără plată.\n• O lecție anulată mai târziu sau ratată se plătește.\n• Dacă anulez eu, lecția se mută fără cost."
    },
    {
      id: "demo-ag1", course_id: "demo-c1", title: "Acord · Matematică BAC", is_active: true, version: 1, updated_at: "2026-11-20T10:00:00Z",
      rules: "• Grupa lucrează după programa de bacalaureat.\n• O dată pe lună dăm o simulare de examen.",
      price_terms: "• Abonament lunar: 8 lecții, 2 200 MDL.",
      cancellation: "• Lecțiile de grup ratate nu se recuperează, dar primești materialele."
    }
  ];
}

export function demoAgreementAcceptances(): AgreementAcceptance[] {
  const at = (d: number) => new Date(Date.now() - d * 86400000).toISOString();
  return [
    { id: "demo-aa0", student_id: "demo-s1", template_id: "demo-ag0", version: 2, accepted_role: "parent", accepted_name: "Elena Rusu", accepted_email: "elena@example.com", accepted_at: at(2) },
    { id: "demo-aa1", student_id: "demo-s2", template_id: "demo-ag0", version: 2, accepted_role: "parent", accepted_name: "Ion Munteanu", accepted_email: null, accepted_at: at(4) },
    { id: "demo-aa2", student_id: "demo-s3", template_id: "demo-ag0", version: 1, accepted_role: "parent", accepted_name: "Mariana Ciobanu", accepted_email: null, accepted_at: at(20) },
    { id: "demo-aa3", student_id: "demo-s4", template_id: "demo-ag1", version: 1, accepted_role: "student", accepted_name: "Ana Lungu", accepted_email: null, accepted_at: at(6) },
    { id: "demo-aa4", student_id: "demo-s7", template_id: "demo-ag0", version: 2, accepted_role: "parent", accepted_name: "Natalia Sandu", accepted_email: null, accepted_at: at(1) }
  ];
}
