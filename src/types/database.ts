export type AppRole = "teacher" | "student" | "admin" | "parent";
export type LessonStatus = "scheduled" | "completed" | "cancelled" | "no_show";
export type SubscriptionStatus = "trialing" | "active" | "past_due" | "cancelled" | "expired";
export type Currency = "MDL" | "EUR" | "RON" | "USD";

export interface Profile {
  id: string;
  full_name: string;
  avatar_url: string | null;
  preferred_language: "ro" | "ru" | "en";
  timezone: string;
  created_at: string;
  updated_at: string;
}

export interface TeacherProfile {
  user_id: string;
  headline: string | null;
  bio: string | null;
  subject_specialties: string[];
  hourly_rate: number | null;
  currency: Currency;
  /** Migration 0004; undefined before it is applied. */
  email_reminders?: boolean;
  /** Migration 0013; undefined before it is applied. */
  parent_reports?: boolean;
  /** Migration 0042: modules the teacher hid from the menu (FeatureKey values). */
  hidden_features?: string[];
  /** Migration 0043: the Sunday summary and the reminders for overdue payments (both off by default). */
  weekly_summary?: boolean;
  payment_reminders?: boolean;
}

/** How a student pays (migration 0042): monthly bills, lesson packages only, or by hand. */
export type BillingMode = "monthly" | "package" | "manual";

export interface Student {
  id: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  notes: string | null;
  status: "active" | "inactive";
  created_at: string;
  /** Linked auth user once the student accepted an invite (migration 0003). */
  user_id?: string | null;
  /** Photo set by the teacher (migration 0011). */
  avatar_url?: string | null;
  /** Profile fields (migration 0012). */
  birth_date?: string | null;
  grade_level?: string | null;
  goals?: string | null;
  parent_name?: string | null;
  parent_phone?: string | null;
  parent_email?: string | null;
  /** Migration 0042; "monthly" before it is applied. */
  billing_mode?: BillingMode;
}

export interface Course {
  id: string;
  title: string;
  description: string | null;
  subject: string | null;
  level: string | null;
  format: "individual" | "group";
  price: number | null;
  currency: Currency;
  is_active: boolean;
  created_at: string;
  /** Colour picked by the teacher, #rrggbb (migration 0011); null = automatic. */
  color?: string | null;
}

export interface Enrollment {
  id: string;
  course_id: string;
  student_id: string;
  enrolled_at: string;
  status: "active" | "completed" | "paused";
}

export interface Lesson {
  id: string;
  course_id: string | null;
  student_id: string | null;
  title: string;
  description: string | null;
  starts_at: string;
  ends_at: string;
  status: LessonStatus;
  meeting_url: string | null;
  /** Shared by the lessons of one weekly series (migration 0017). */
  series_id?: string | null;
  /** What was done, written when the lesson is closed; students and parents see it (migration 0033). */
  summary?: string | null;
}

/** Who was at a lesson (migration 0033): one row per student, written when the lesson is closed. */
export interface LessonAttendance {
  lesson_id: string;
  student_id: string;
  present: boolean;
}

export interface Subscription {
  plan_code: "free" | "starter" | "pro" | "premium";
  status: SubscriptionStatus;
  current_period_end: string | null;
}

export type HomeworkStatus = "assigned" | "submitted" | "reviewed";

export interface Homework {
  id: string;
  student_id: string;
  course_id: string | null;
  lesson_id: string | null;
  title: string;
  description: string | null;
  due_at: string | null;
  status: HomeworkStatus;
  submitted_at: string | null;
  grade: string | null;
  feedback: string | null;
  created_at: string;
  /** Text the student submitted from the portal (migration 0003). */
  submission?: string | null;
  /** Files the teacher attached / the student handed in (migration 0010). */
  attachments?: unknown;
  submission_files?: unknown;
}

export interface Message {
  id: string;
  student_id: string;
  direction: "outgoing" | "incoming";
  body: string;
  read_at: string | null;
  created_at: string;
  /** Conversation with the student or with the student's parents (migration 0012; missing = "student"). */
  channel?: "student" | "parent";
  /** Parent account that wrote an incoming parent message (migration 0012). */
  author_id?: string | null;
}

export interface Payment {
  id: string;
  student_id: string;
  course_id: string | null;
  amount: number;
  currency: Currency;
  /** "cancelled": an invoiced payment that was withdrawn (migration 0017); it never counts in totals. */
  status: "paid" | "pending" | "cancelled";
  due_date: string | null;
  paid_at: string | null;
  method: "cash" | "card" | "transfer" | "other" | null;
  note: string | null;
  created_at: string;
  /** Invoice number, e.g. TF-2026-0007 (migration 0015). */
  invoice_no?: string | null;
}

/** Reusable course material (migration 0013). */
export interface LibraryItem {
  id: string;
  course_id: string | null;
  title: string;
  description: string | null;
  kind: "file" | "link";
  file: unknown;
  url: string | null;
  shared: boolean;
  created_at: string;
}

/** A quiz question (migration 0013). `correct` = option indexes, `accept` = accepted short answers. */
export type QuizType = "single" | "multi" | "truefalse" | "short" | "open" | "fill" | "match" | "order" | "numeric";
export type QuizDifficulty = "easy" | "medium" | "hard";
export type QuizStatus = "draft" | "published" | "finished" | "archived";
export type ShowAnswers = "after_submit" | "after_due" | "never";
export interface QuizPair { left: string; right: string }

/** A question with its answer key (teacher side, quizzes.questions and attempt snapshots). */
export interface QuizQuestion {
  id: string;
  type: QuizType;
  text: string;
  /** Choices (single, multi, truefalse) or the steps in the right order (order). */
  options: string[];
  /** Indexes of the right choices. */
  correct: number[];
  /** Accepted answers (short). */
  accept: string[];
  /** Accepted answers per blank `___` (fill). */
  blanks: string[][];
  /** Left item and its right match (match). */
  pairs: QuizPair[];
  answer_num: number | null;
  tolerance: number;
  unit: string;
  /** Model answer or marking notes (open). */
  model_answer: string;
  explanation: string;
  difficulty: QuizDifficulty | null;
  /** Storage path qz/<teacher>/<quiz>/<file>. */
  image: string | null;
  points: number;
}

/** A question as the student gets it from the database: no answers. */
export interface PublicQuestion {
  id: string;
  type: QuizType;
  text: string;
  points: number;
  image?: string;
  unit?: string;
  options?: string[];
  left?: string[];
  blanks_count?: number;
}

export interface Quiz {
  id: string;
  course_id: string | null;
  title: string;
  description: string | null;
  questions: QuizQuestion[];
  created_at: string;
  updated_at: string;
  subject: string | null;
  level: string | null;
  language: string | null;
  topic: string | null;
  difficulty: "easy" | "medium" | "hard" | "mixed" | null;
  time_limit_min: number | null;
  pass_percent: number;
  status: QuizStatus;
  version: number;
  parent_id: string | null;
  share_code: string | null;
  question_types: QuizType[];
  max_attempts: number;
  shuffle: boolean;
  show_answers: ShowAnswers;
}

export interface QuizAssignment {
  id: string;
  quiz_id: string;
  student_id: string;
  course_id: string | null;
  title: string;
  due_at: string | null;
  starts_at: string | null;
  status: "assigned" | "submitted";
  answers: Record<string, unknown> | null;
  correct_ids: string[] | null;
  score: number | null;
  max_score: number | null;
  submitted_at: string | null;
  created_at: string;
  time_limit_min: number | null;
  max_attempts: number;
  shuffle: boolean;
  show_answers: ShowAnswers;
  attempts_used: number;
  needs_review: boolean;
  last_attempt_id: string | null;
  time_spent_sec: number | null;
}

export interface QuizAttempt {
  id: string;
  assignment_id: string;
  quiz_id: string;
  student_id: string;
  attempt_no: number;
  status: "in_progress" | "submitted";
  questions: QuizQuestion[];
  answers: Record<string, unknown>;
  question_scores: Record<string, number>;
  manual_scores: Record<string, number>;
  feedback: Record<string, string>;
  auto_score: number | null;
  score: number | null;
  max_score: number | null;
  needs_review: boolean;
  started_at: string;
  deadline_at: string | null;
  submitted_at: string | null;
}

/** Lessons paid in advance by a student (migration 0034); `lessons_used` comes from lesson_package_usage. */
export interface LessonPackage {
  id: string;
  student_id: string;
  course_id: string | null;
  lessons_total: number;
  price: number | null;
  currency: Currency;
  starts_at: string;
  payment_id: string | null;
  note: string | null;
  created_at: string;
  lessons_used: number;
}

/** A student's or parent's request to move a lesson (migration 0036). */
export interface LessonRequest {
  id: string;
  lesson_id: string;
  student_id: string;
  from_parent: boolean;
  proposed_starts_at: string;
  message: string | null;
  status: "pending" | "accepted" | "declined";
  created_at: string;
  decided_at: string | null;
}

/** Homework saved for reuse (migration 0037). */
export interface HomeworkTemplate {
  id: string;
  course_id: string | null;
  title: string;
  description: string | null;
  attachments: unknown;
  updated_at: string;
}
