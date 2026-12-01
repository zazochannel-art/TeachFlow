"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, Loader2, Plus, Save, Send } from "lucide-react";
import { Card } from "@/components/ui-base";
import { QuestionEditor } from "./QuestionEditor";
import { QuizPlayer } from "./QuizPlayer";
import { TYPE_ICONS } from "./icons";
import { QUIZ_TYPES, QUIZ_TYPE_INFO, blankQuestion, newQuestionId, parseQuestions, toPublic, totalPoints } from "@/lib/quiz";
import { saveQuizDraft } from "@/lib/actions/quizzes";
import { useT } from "@/lib/i18n/client";
import type { Quiz, QuizQuestion } from "@/types/database";

type Difficulty = "easy" | "medium" | "hard" | "mixed";
interface Settings {
  title: string; description: string; course_id: string; subject: string; level: string; language: string; languageOther: string;
  topic: string; difficulty: Difficulty; timed: boolean; time_limit_min: number; pass_percent: number;
}
const DIFFICULTIES: Array<{ key: Difficulty; label: string }> = [
  { key: "easy", label: "Ușor" }, { key: "medium", label: "Mediu" }, { key: "hard", label: "Dificil" }, { key: "mixed", label: "Mixt" }
];
const LANGS = [{ key: "ro", label: "Română" }, { key: "ru", label: "Rusă" }, { key: "en", label: "Engleză" }, { key: "other", label: "Altă limbă" }];

/**
 * The test builder: settings, the question editor, preview as the student sees it,
 * and saving (draft or go to publishing).
 */
export function QuizBuilder({ quiz, quizId, isNew, teacherId, courses, images: initialImages, defaultCourse }: {
  quiz: Quiz | null; quizId: string; isNew: boolean; teacherId: string | null; courses: Array<{ id: string; title: string }>;
  images: Record<string, string>; defaultCourse?: string;
}) {
  const t = useT();
  const router = useRouter();
  const knownLang = !quiz?.language || ["ro", "ru", "en"].includes(quiz.language);
  const [s, setS] = useState<Settings>(() => ({
    title: quiz?.title ?? "", description: quiz?.description ?? "", course_id: quiz?.course_id ?? defaultCourse ?? "", subject: quiz?.subject ?? "",
    level: quiz?.level ?? "", language: knownLang ? quiz?.language || (t.lang === "ro" ? "ro" : t.lang) : "other", languageOther: knownLang ? "" : quiz?.language ?? "",
    topic: quiz?.topic ?? "", difficulty: (quiz?.difficulty as Difficulty) ?? "mixed",
    timed: quiz ? quiz.time_limit_min != null : true, time_limit_min: quiz?.time_limit_min ?? 30, pass_percent: quiz?.pass_percent ?? 50
  }));
  const [questions, setQuestions] = useState<QuizQuestion[]>(quiz?.questions ?? []);
  const [images, setImages] = useState(initialImages);
  const [saving, setSaving] = useState<"" | "draft" | "publish">("");
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState(false);
  const [newRecord, setNewRecord] = useState(isNew);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState(false);
  const [previewDeadline, setPreviewDeadline] = useState<string | null>(null);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);

  const total = totalPoints(questions);
  const language = s.language === "other" ? s.languageOther.trim() : s.language;
  const imageFolder = teacherId ? `qz/${teacherId}/${quizId}` : null;
  const validity = useMemo(() => (questions.length ? parseQuestions(questions) : null), [questions]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const change = (patch: Partial<Settings>) => { setS(v => ({ ...v, ...patch })); setDirty(true); setSaved(false); };
  const editList = (fn: (list: QuizQuestion[]) => QuizQuestion[]) => { setQuestions(fn); setDirty(true); setSaved(false); };

  const payload = () => ({
    id: quizId, is_new: newRecord, title: s.title.trim(), description: s.description.trim() || null, course_id: s.course_id || null,
    subject: s.subject.trim() || null, level: s.level.trim() || null, language: language || null, topic: s.topic.trim() || null, difficulty: s.difficulty,
    time_limit_min: s.timed ? Math.min(240, Math.max(1, Math.round(s.time_limit_min))) : null, pass_percent: Math.min(100, Math.max(0, Math.round(s.pass_percent))),
    question_types: [...new Set(questions.map(q => q.type))], max_attempts: quiz?.max_attempts ?? 1, shuffle: quiz?.shuffle ?? false,
    show_answers: quiz?.show_answers ?? "after_submit", questions
  });

  const save = async (then: "stay" | "publish") => {
    setSaveError("");
    if (!s.title.trim()) { setSaveError("Adaugă un titlu."); document.getElementById("quiz-title")?.focus(); return; }
    setSaving(then === "publish" ? "publish" : "draft");
    const r = await saveQuizDraft(payload());
    setSaving("");
    if (r.error) { setSaveError(r.error); return; }
    setNewRecord(false); setDirty(false); setSaved(true);
    if (then === "publish") router.push(`/quizzes/${r.id}?tab=publish`);
    else if (isNew) router.replace(`/quizzes/${r.id}/edit`);
    else router.refresh();
  };

  // Drag and drop reordering (desktop); the arrows do the same on phones.
  const onDrop = (to: number) => {
    if (dragFrom == null || dragFrom === to) return;
    editList(list => { const copy = [...list]; const [m] = copy.splice(dragFrom, 1); copy.splice(to, 0, m); return copy; });
    setDragFrom(null); setDragOver(null);
  };

  const field = "tf-input";
  return (
    <div className="pb-28">
      <Card className="p-5 sm:p-6">
          <h2 className="mb-4 text-[15px] font-extrabold text-ink">{t("Configurarea testului")}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="tf-label" htmlFor="quiz-title">{t("Titlul testului")}</label>
              <input id="quiz-title" value={s.title} onChange={e => change({ title: e.target.value })} maxLength={160} className={field} placeholder={t("ex. Ecuații de gradul doi · test de verificare")} />
            </div>
            <div>
              <label className="tf-label" htmlFor="quiz-subject">{t("Disciplina")}</label>
              <input id="quiz-subject" value={s.subject} onChange={e => change({ subject: e.target.value })} maxLength={80} className={field} placeholder={t("ex. Matematică")} />
            </div>
            <div>
              <label className="tf-label" htmlFor="quiz-course">{t("Cursul sau grupa")}</label>
              <select id="quiz-course" value={s.course_id} onChange={e => change({ course_id: e.target.value })} className={field}>
                <option value="">—</option>
                {courses.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
            </div>
            <div>
              <label className="tf-label" htmlFor="quiz-level">{t("Clasa / nivelul elevilor")}</label>
              <input id="quiz-level" value={s.level} onChange={e => change({ level: e.target.value })} maxLength={80} className={field} placeholder={t("ex. clasa a IX-a, B1")} />
            </div>
            <div>
              <label className="tf-label" htmlFor="quiz-lang">{t("Limba testului")}</label>
              <div className="flex gap-2">
                <select id="quiz-lang" value={s.language} onChange={e => change({ language: e.target.value })} className={field}>
                  {LANGS.map(l => <option key={l.key} value={l.key}>{t(l.label)}</option>)}
                </select>
                {s.language === "other" && <input value={s.languageOther} onChange={e => change({ languageOther: e.target.value })} maxLength={40} className={field} placeholder={t("ex. franceză")} aria-label={t("Altă limbă")} />}
              </div>
            </div>
            <div className="sm:col-span-2">
              <label className="tf-label" htmlFor="quiz-topic">{t("Tema sau capitolul")}</label>
              <input id="quiz-topic" value={s.topic} onChange={e => change({ topic: e.target.value })} maxLength={200} className={field} placeholder={t("ex. Ecuații de gradul doi, formula lui Viète")} />
            </div>
            <div>
              <span className="tf-label">{t("Dificultatea")}</span>
              <div className="grid grid-cols-4 gap-1 rounded-xl bg-soft p-1">
                {DIFFICULTIES.map(d => (
                  <button key={d.key} type="button" onClick={() => change({ difficulty: d.key })} aria-pressed={s.difficulty === d.key}
                    className={`cursor-pointer rounded-lg py-1.5 text-[11px] font-bold ${s.difficulty === d.key ? "bg-white text-primary-2 shadow-card" : "text-muted hover:text-ink"}`}>{t(d.label)}</button>
                ))}
              </div>
            </div>
            <div>
              <label className="tf-label flex items-center justify-between" htmlFor="quiz-time">
                <span>{t("Durata")} {s.timed && <span className="font-extrabold text-primary-2">{t("{n} min", { n: s.time_limit_min })}</span>}</span>
                <span className="flex items-center gap-1.5 text-[11px] font-semibold normal-case text-muted">
                  <input type="checkbox" checked={!s.timed} onChange={e => change({ timed: !e.target.checked })} className="h-3.5 w-3.5 accent-primary" /> {t("fără limită")}
                </span>
              </label>
              <input id="quiz-time" type="range" min={10} max={120} step={5} value={s.time_limit_min} disabled={!s.timed} onChange={e => change({ time_limit_min: Number(e.target.value) })} className="w-full accent-primary disabled:opacity-40" />
            </div>
            <div>
              <label className="tf-label" htmlFor="quiz-pass">{t("Punctaj minim pentru promovare")} <span className="font-extrabold text-primary-2">{s.pass_percent}%</span></label>
              <input id="quiz-pass" type="range" min={0} max={100} step={5} value={s.pass_percent} onChange={e => change({ pass_percent: Number(e.target.value) })} className="w-full accent-primary" />
            </div>
            <div className="sm:col-span-2">
              <label className="tf-label" htmlFor="quiz-instructions">{t("Instrucțiuni pentru elevi (opțional)")}</label>
              <input id="quiz-instructions" value={s.description} onChange={e => change({ description: e.target.value })} maxLength={2000} className={field} placeholder={t("ex. Citește atent fiecare întrebare. Nu folosi calculatorul.")} />
            </div>
          </div>
        </Card>

      <div id="quiz-questions" className="mt-6 scroll-mt-4">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <h2 className="text-[16px] font-extrabold text-ink">{t("Întrebări")}</h2>
          <span className="rounded-full bg-tint px-2.5 py-1 text-[11px] font-extrabold text-primary-2">{t.n("{n} întrebare|{n} întrebări|{n} de întrebări", questions.length)} · {t("total {n} p", { n: total })}</span>
          <span className="flex-1" />
          {questions.length > 0 && (
            <button type="button" onClick={() => { setPreviewDeadline(s.timed ? new Date(Date.now() + s.time_limit_min * 60000).toISOString() : null); setPreview(true); }} className="tf-btn-ghost px-3 py-1.5 text-[12px]"><Eye className="h-3.5 w-3.5" /> {t("Previzualizează ca elev")}</button>
          )}
        </div>

        {questions.length === 0 && (
          <div className="rounded-card border-2 border-dashed border-[#e2d6dd] p-8 text-center">
            <p className="text-[13px] font-bold text-ink">{t("Încă nu ai întrebări")}</p>
            <p className="mt-1 text-[12px] text-muted">{t("Adaugă prima întrebare cu butoanele de mai jos.")}</p>
          </div>
        )}

        <ol className="space-y-3">
          {questions.map((q, i) => (
            <QuestionEditor key={q.id} q={q} index={i} total={questions.length}
              onChange={next => editList(list => list.map(x => (x.id === q.id ? next : x)))}
              onDuplicate={() => editList(list => { const copy = [...list]; copy.splice(i + 1, 0, { ...q, id: newQuestionId() }); return copy; })}
              onDelete={() => editList(list => list.filter(x => x.id !== q.id))}
              onMove={d => editList(list => { const j = i + d; if (j < 0 || j >= list.length) return list; const copy = [...list]; [copy[i], copy[j]] = [copy[j], copy[i]]; return copy; })}
              imageFolder={imageFolder} imageUrl={q.image ? images[q.image] : undefined} onImageUrl={(p, u) => setImages(m => ({ ...m, [p]: u }))}
              drag={{
                onDragStart: e => { setDragFrom(i); e.dataTransfer.effectAllowed = "move"; },
                onDragOver: e => { if (dragFrom != null) { e.preventDefault(); setDragOver(i); } },
                onDrop: e => { e.preventDefault(); onDrop(i); },
                onDragEnd: () => { setDragFrom(null); setDragOver(null); },
                over: dragOver === i && dragFrom !== i
              }} />
          ))}
        </ol>

        <div className="mt-3 flex flex-wrap gap-2">
          {QUIZ_TYPES.map(k => {
            const Icon = TYPE_ICONS[k];
            return (
              <button key={k} type="button" onClick={() => editList(list => [...list, blankQuestion(k)])} disabled={questions.length >= 100}
                className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-dashed border-[#e2d6dd] px-3 py-2 text-[11px] font-bold text-primary-2 hover:border-primary hover:bg-soft disabled:opacity-40">
                <Plus className="h-3.5 w-3.5" /><Icon className="h-3.5 w-3.5" /> {t(QUIZ_TYPE_INFO[k].label)}
              </button>
            );
          })}
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+70px)] z-30 px-3 md:bottom-4 md:left-[92px] md:px-6">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-2 rounded-2xl border border-line bg-white/95 px-4 py-3 shadow-xl backdrop-blur">
          <div className="min-w-0 flex-1 text-[12px]">
            <p className="font-extrabold text-ink">{t.n("{n} întrebare|{n} întrebări|{n} de întrebări", questions.length)} · {t("total {n} p", { n: total })}</p>
            <p className={`truncate ${saveError || (validity && "error" in validity) ? "text-[#c03a3a]" : "text-muted"}`}>
              {saveError ? t(saveError) : validity && "error" in validity ? t(validity.error) : saved ? t("Salvat") : dirty ? t("Modificări nesalvate") : t("Ciornă")}
            </p>
          </div>
          <button type="button" onClick={() => save("stay")} disabled={!!saving} className="tf-btn-ghost">{saving === "draft" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} {t("Salvează ciorna")}</button>
          <button type="button" onClick={() => save("publish")} disabled={!!saving || !questions.length} className="tf-btn">{saving === "publish" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} {t("Salvează și publică")}</button>
        </div>
      </div>

      {preview && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-canvas p-4 sm:p-8" role="dialog" aria-modal="true" aria-label={t("Previzualizare")}>
          <QuizPlayer preview title={s.title || t("Test")} instructions={s.description} questions={questions.map(q => toPublic(q))} images={images}
            deadlineAt={previewDeadline} onClose={() => setPreview(false)} />
        </div>
      )}
    </div>
  );
}
