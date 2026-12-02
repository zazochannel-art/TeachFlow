import { DEFAULT_TZ, addDays, dateKey, zonedToUtc } from "@/lib/time";
import type { Workspace } from "./workspace";
import type { PublicPage } from "./public-page";
import { countLessons, lessonWindow } from "./lesson-counts";
import { DEMO_PHOTO, DEMO_PHOTO_2 } from "./demo-extras";
import type { Course, Enrollment, Homework, HomeworkTemplate, Lesson, LessonAttendance, Message, Payment, Student } from "@/types/database";

// Shown only when Supabase is not configured (see README). The UI labels it as demo data.

const studentNames = [
  "Maria Popescu", "Andrei Rusu", "Elena Munteanu", "Ion Ciobanu", "Ana Lungu",
  "Victor Cebotari", "Daniela Rotaru", "Mihai Sandu", "Cristina Bivol", "Alexandru Țurcan"
];

const demoCourses: Array<Pick<Course, "title" | "subject" | "level" | "format" | "price">> = [
  { title: "Engleză B2", subject: "Engleză", level: "B2", format: "group", price: 250 },
  { title: "Matematică BAC", subject: "Matematică", level: "Clasa XII", format: "group", price: 300 },
  { title: "Engleză A1", subject: "Engleză", level: "A1", format: "group", price: 200 },
  { title: "Pian începători", subject: "Muzică", level: "Începător", format: "individual", price: 350 }
];

/** Demo data; homework rows are complete here (the demo has no database to load the long texts from). */
export function buildDemoWorkspace(): Omit<Workspace, "homework"> & { homework: Homework[] } {
  const tz = DEFAULT_TZ;
  const now = new Date();
  const today = dateKey(now, tz);
  const iso = (key: string, h: number, m: number) => {
    const [y, mo, d] = key.split("-").map(Number);
    return zonedToUtc(y, mo, d, h, m, tz).toISOString();
  };

  const students: Student[] = studentNames.map((full_name, i) => ({
    id: `demo-s${i}`, full_name, email: null, phone: null, notes: null,
    status: i === 9 ? "inactive" : "active",
    created_at: new Date(now.getTime() - (i < 2 ? i + 1 : 20 + i) * 86400000).toISOString()
  }));

  const courses: Course[] = demoCourses.map((c, i) => ({
    ...c, id: `demo-c${i}`, description: null, currency: "MDL", is_active: true,
    created_at: new Date(now.getTime() - 60 * 86400000).toISOString()
  }));

  const groups = [[0, 1, 2, 3], [4, 5, 6], [7, 0, 1], [2]];
  const enrollments: Enrollment[] = groups.flatMap((ids, ci) => ids.map((si, k) => ({
    id: `demo-e${ci}-${si}`, course_id: `demo-c${ci}`, student_id: `demo-s${si}`,
    enrolled_at: new Date(now.getTime() - (ci === 0 && k === 0 ? 1 : 30) * 86400000).toISOString(),
    status: "active" as const
  })));

  const lessons: Lesson[] = [];
  const add = (key: string, h: number, m: number, dur: number, ci: number, status: Lesson["status"], url = true) => {
    const c = courses[ci];
    lessons.push({
      id: `demo-l${lessons.length}`, course_id: c.id, student_id: c.format === "individual" ? "demo-s2" : null,
      title: c.title, description: null, starts_at: iso(key, h, m), ends_at: iso(key, h, m + dur),
      status, meeting_url: url ? "https://meet.example.com/teachflow-demo" : null
    });
  };

  // Past lessons give the course cards their progress.
  for (let w = 1; w <= 6; w++) {
    add(addDays(today, -7 * w), 10, 0, 60, 0, "completed");
    add(addDays(today, -7 * w + 1), 15, 0, 60, 1, w === 2 ? "no_show" : "completed");
    if (w <= 3) add(addDays(today, -7 * w + 2), 17, 0, 45, 2, "completed");
    add(addDays(today, -7 * w + 3), 12, 0, 45, 3, "completed");
  }
  add(addDays(today, -1), 16, 0, 60, 1, "scheduled"); // ended but not marked → task

  // Today and the coming days. Future weeks count towards course progress.
  for (const off of [0, 1, 2, 3, 4, 7, 8, 9]) {
    const key = addDays(today, off);
    add(key, 8, 0, 45, 2, "scheduled");
    add(key, 9, 5, 45, 0, "scheduled");
    add(key, 10, 30, 60, 1, "scheduled", off !== 1);
    add(key, 12, 0, 45, 3, "scheduled");
    add(key, 14, 0, 60, 0, "scheduled");
    add(key, 16, 0, 45, 2, "scheduled");
    add(key, 18, 0, 60, 1, "scheduled");
  }
  lessons.sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  // Notes of the latest closed lessons (what students and parents read).
  const notes: Record<string, string> = {
    "demo-c0": "Present Perfect vs Past Simple: exerciții orale și 10 propoziții scrise. Data viitoare: test scurt.",
    "demo-c1": "Ecuații de gradul II: discriminantul și formulele lui Viète. Am rezolvat fișa 2.",
    "demo-c2": "Vocabular: familia și casa. Am citit dialogul de la pagina 14.",
    "demo-c3": "Gama Do major cu ambele mâini, tempo 70. Începem piesa nouă."
  };
  for (const cid of Object.keys(notes)) {
    const last = lessons.filter(l => l.course_id === cid && l.status === "completed").at(-1);
    if (last) last.summary = notes[cid];
  }

  const ago = (days: number, h = 0) => new Date(now.getTime() - days * 86400000 - h * 3600000).toISOString();
  const homework: Homework[] = [
    { id: "demo-h0", student_id: "demo-s0", course_id: "demo-c0", lesson_id: null, title: "Essay: My city", description: "200 de cuvinte", due_at: ago(-2), status: "submitted", submitted_at: ago(0, 3), grade: null, feedback: null, created_at: ago(5), submission: "Am scris eseul de mână, vedeți poza.", submission_files: [DEMO_PHOTO] },
    { id: "demo-h1", student_id: "demo-s1", course_id: "demo-c0", lesson_id: null, title: "Essay: My city", description: "200 de cuvinte", due_at: ago(-2), status: "submitted", submitted_at: ago(1), grade: null, feedback: null, created_at: ago(5) },
    { id: "demo-h2", student_id: "demo-s4", course_id: "demo-c1", lesson_id: null, title: "Ecuații de gradul II — fișa 3", description: null, due_at: ago(-4), status: "assigned", submitted_at: null, grade: null, feedback: null, created_at: ago(2) },
    { id: "demo-h3", student_id: "demo-s2", course_id: "demo-c3", lesson_id: null, title: "Gama Do major", description: null, due_at: ago(1), status: "reviewed", submitted_at: ago(2), grade: "9", feedback: "Ritm bun, atenție la degetul 4.", created_at: ago(8) },
    { id: "demo-h4", student_id: "demo-s0", course_id: "demo-c0", lesson_id: null, title: "Present Perfect — exercițiile 1–6", description: "Pagina 42 din manual", due_at: ago(3), status: "reviewed", submitted_at: ago(4), grade: "8", feedback: "Bine! Uită-te la corecturile de pe poză: „since” cu un moment, „for” cu o perioadă.", created_at: ago(7), submission_files: [DEMO_PHOTO_2] }
  ];
  const messages: Message[] = [
    { id: "demo-m0", student_id: "demo-s0", direction: "incoming", body: "Bună ziua! Am trimis eseul, puteți să-l verificați?", read_at: null, created_at: ago(0, 2) },
    { id: "demo-m1", student_id: "demo-s0", direction: "outgoing", body: "Mulțumesc, Maria! Îl verific până mâine.", read_at: ago(0, 1), created_at: ago(0, 1) },
    { id: "demo-m2", student_id: "demo-s4", direction: "incoming", body: "Putem muta lecția de joi la 17:00?", read_at: null, created_at: ago(0, 5) },
    { id: "demo-m3", student_id: "demo-s2", direction: "outgoing", body: "Exersează gama de 10 minute pe zi.", read_at: ago(3), created_at: ago(3) }
  ];
  const payments: Payment[] = [
    { id: "demo-p0", student_id: "demo-s0", course_id: "demo-c0", amount: 1000, currency: "MDL", status: "paid", due_date: null, paid_at: ago(3), method: "transfer", note: "Abonament 4 lecții", created_at: ago(3) },
    { id: "demo-p1", student_id: "demo-s2", course_id: "demo-c3", amount: 1400, currency: "MDL", status: "paid", due_date: null, paid_at: ago(6), method: "card", note: null, created_at: ago(6) },
    { id: "demo-p2", student_id: "demo-s4", course_id: "demo-c1", amount: 1200, currency: "MDL", status: "pending", due_date: ago(1).slice(0, 10), paid_at: null, method: null, note: null, created_at: ago(10) },
    { id: "demo-p3", student_id: "demo-s7", course_id: "demo-c2", amount: 800, currency: "MDL", status: "pending", due_date: ago(-5).slice(0, 10), paid_at: null, method: null, note: null, created_at: ago(2) }
  ];

  return {
    mode: "demo", userId: null, email: null, isAdmin: false, timezone: tz,
    profile: { full_name: "Profesor Demo", avatar_url: null, preferred_language: "ro", timezone: tz },
    teacherProfile: null,
    subscription: { plan_code: "free", status: "trialing", current_period_end: new Date(now.getTime() + 5 * 86400000).toISOString() },
    students, courses, enrollments, lessons, lessonWindow: lessonWindow(now), lessonCounts: countLessons(lessons), homework, messages, payments, missingTables: []
  };
}

/** Demo mode only (no Supabase): /p/demo shows an example page. */
export const DEMO_PUBLIC_PAGE: PublicPage = {
  teacher_id: "demo", slug: "demo", name: "Ana Popescu", avatar_url: null,
  headline: "Profesoară de engleză și matematică · pregătire BAC și IELTS",
  bio: "Predau de 8 ani, online și la Chișinău. Lecții clare, teme cu feedback în aceeași zi și un raport lunar pentru părinți.",
  specialties: ["Engleză", "Matematică", "IELTS"], hourly_rate: 300, currency: "MDL", city: "Chișinău", phone: "+373 69 123 456", prices: true,
  lessons_done: 1240, students: 34,
  courses: [
    { id: "00000000-0000-0000-0000-000000000001", title: "Engleză B2", description: "Grupă de 4–6 elevi, de două ori pe săptămână. Vorbire, gramatică și pregătire pentru examene.", subject: "Engleză", level: "B2", format: "group", color: "#5269e8", price: 250, currency: "MDL" },
    { id: "00000000-0000-0000-0000-000000000002", title: "Matematică BAC", description: "Pregătire intensivă pentru bacalaureat, cu teste de antrenament în fiecare lună.", subject: "Matematică", level: "Clasa XII", format: "group", color: "#1b8a5a", price: 300, currency: "MDL" },
    { id: "00000000-0000-0000-0000-000000000003", title: "Engleză individual", description: "Lecții unu la unu, în ritmul tău.", subject: "Engleză", level: "A1–C1", format: "individual", color: "#c0661b", price: 350, currency: "MDL" }
  ]
};

/** Demo mode only: the teacher's billing details printed on demo invoices. */
export const DEMO_INVOICE_DETAILS = {
  invoice_name: "Profesor Demo", invoice_code: "2003600123456", invoice_address: "str. Ștefan cel Mare 1, Chișinău",
  invoice_bank: "MAIB", invoice_iban: "MD24AG000225100013104168", invoice_note: null
};

/** Demo mode only: a sample bonus from the teacher. */
export const DEMO_REWARD_REASON = "Activ la lecție";

/**
 * Demo attendance: the latest closed group lessons, with one absent student each, so the notes,
 * the parent's attendance list and the lesson panel have something to show.
 */
export function demoAttendance(): LessonAttendance[] {
  const ws = buildDemoWorkspace();
  const rows: LessonAttendance[] = [];
  for (const l of ws.lessons.filter(x => x.status === "completed" && !x.student_id && x.summary)) {
    const ids = ws.enrollments.filter(e => e.course_id === l.course_id).map(e => e.student_id);
    ids.forEach((student_id, i) => rows.push({ lesson_id: l.id, student_id, present: i !== 1 }));
  }
  return rows;
}

/** Demo mode only: saved homework templates. */
export const DEMO_TEMPLATES: HomeworkTemplate[] = [
  { id: "demo-tp0", course_id: "demo-c0", title: "Essay: 200 words", description: "Scrie un eseu de 200 de cuvinte pe tema lecției. Folosește cel puțin 5 cuvinte noi.", attachments: [], updated_at: "2026-11-20T10:00:00Z" },
  { id: "demo-tp1", course_id: "demo-c1", title: "Fișa de exerciții — capitolul curent", description: "Rezolvă exercițiile 1–10. Scrie rezolvarea completă, nu doar răspunsul.", attachments: [], updated_at: "2026-11-18T10:00:00Z" },
  { id: "demo-tp2", course_id: "demo-c3", title: "Exersează 15 minute pe zi", description: "Gama și piesa nouă, tempo lent. Trimite o înregistrare scurtă la final.", attachments: [], updated_at: "2026-11-10T10:00:00Z" }
];

/** Demo mode only: why the demo student asks to move a lesson. */
export const DEMO_MOVE_MESSAGE = "Am concurs de șah în ziua aceea. Putem muta lecția pe a doua zi, la aceeași oră?";
