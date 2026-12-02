"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  BarChart3, BookOpenCheck, ChevronDown, ChevronUp, DoorOpen, Eye, EyeOff, FileDown, ListTodo, Loader2, Lock, LockOpen,
  Pause, Play, Plus, RotateCcw, Send, Shuffle, SkipBack, SkipForward, Square, Timer, Trash2, Users, X
} from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { createClient } from "@/lib/supabase/client";
import { newId } from "@/lib/board/model";
import {
  MAX_POLL_OPTIONS, MAX_ROOMS, MAX_STEPS, countAnswers, formatClock, planTotal, sanitizePlan, splitRooms, timerLeft,
  type LiveState, type PlanStep
} from "@/lib/lesson/live";
import { useLessonLive, type LessonLiveValue } from "./LessonLive";
import { ExerciseBank } from "./ExerciseBank";
import { sendBoardPdf, type SendResult } from "./sendBoardPdf";

type Tab = "plan" | "poll" | "timer" | "groups" | "bank";
const TAB_KEY = "tf-lesson-tool";

/** The teacher's lesson tools, above the call and the board. */
export function LessonTools({ title, endsAt }: { title: string; endsAt: string }) {
  const t = useT();
  const v = useLessonLive();
  const [tab, setTabState] = useState<Tab | null>(() => {
    try {
      const saved = typeof window !== "undefined" ? localStorage.getItem(TAB_KEY) : null;
      return saved === "" ? null : (["plan", "poll", "timer", "groups", "bank"] as const).find(x => x === saved) ?? "plan";
    } catch { return "plan"; }
  });
  const setTab = (next: Tab | null) => {
    setTabState(next);
    try { localStorage.setItem(TAB_KEY, next ?? ""); } catch { /* storage blocked */ }
  };
  if (!v || !v.isTeacher) return null;

  const s = v.state;
  const tabs: Array<{ key: Tab; label: string; icon: typeof ListTodo; badge?: string }> = [
    { key: "plan", label: t("Plan"), icon: ListTodo, badge: s.step !== null ? `${s.step + 1}/${s.plan.length}` : undefined },
    { key: "poll", label: t("Întrebare"), icon: BarChart3, badge: s.poll?.open ? `${v.answers.size}` : undefined },
    { key: "timer", label: t("Cronometru"), icon: Timer, badge: s.timer ? "●" : undefined },
    { key: "groups", label: t("Grupe"), icon: Users, badge: s.groups?.open ? `${s.groups.rooms.length}` : undefined },
    { key: "bank", label: t("Exerciții"), icon: BookOpenCheck }
  ];

  return (
    <section data-focus-hide data-testid="lesson-tools" className="mb-4 rounded-card border border-line/70 bg-white p-3 shadow-card">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-[11px] font-bold uppercase tracking-wide text-muted">{t("Unelte lecție")}</span>
        <div role="tablist" className="tf-scroll flex min-w-0 flex-1 gap-1 overflow-x-auto">
          {tabs.map(({ key, label, icon: Icon, badge }) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setTab(tab === key ? null : key)} data-testid={`tool-${key}`}
              className={`flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-[12px] font-bold transition-colors ${tab === key ? "bg-primary text-white" : "bg-soft text-ink hover:bg-tint"}`}>
              <Icon className="h-3.5 w-3.5" />{label}
              {badge && <span className={`rounded-full px-1.5 text-[10px] ${tab === key ? "bg-white/25" : "bg-tint text-primary-2"}`}>{badge}</span>}
            </button>
          ))}
        </div>
        <BoardPdfButton title={title} endsAt={endsAt} />
      </div>
      {!v.ready && (
        <p className="mt-3 rounded-[14px] border border-dashed border-[#f0c46b] bg-[#fff8e8] px-3 py-2 text-[12px] text-[#7a5208]">
          {t("Uneltele merg acum doar la tine. Ca elevii să le vadă, aplică în Supabase (SQL Editor) migrarea")} <code>supabase/migrations/0038_lesson_tools.sql</code>.
        </p>
      )}
      {v.saveError && <p role="alert" className="mt-2 text-[12px] font-semibold text-[#c03a3a]">{t("Nu am putut salva starea lecției. Verifică internetul.")}</p>}
      {tab && (
        <div className="mt-3 border-t border-line/60 pt-3" role="tabpanel">
          {tab === "plan" && <PlanTab v={v} />}
          {tab === "poll" && <PollTab v={v} />}
          {tab === "timer" && <TimerTab v={v} />}
          {tab === "groups" && <GroupsTab v={v} />}
          {tab === "bank" && <ExerciseBank lessonId={v.lessonId} live={v.live} />}
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Whiteboard as PDF
// ---------------------------------------------------------------------------

function BoardPdfButton({ title, endsAt }: { title: string; endsAt: string }) {
  const t = useT();
  const v = useLessonLive()!;
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SendResult | null>(null);
  const prevRef = useRef(v.state.boardPdf);
  useEffect(() => { prevRef.current = v.state.boardPdf; });
  const send = async () => {
    setBusy(true);
    const r = await sendBoardPdf(v.lessonId, title, prevRef.current, v.update);
    setResult(r);
    setBusy(false);
    return r;
  };
  const sendRef = useRef(send);
  useEffect(() => { sendRef.current = send; });

  // When the lesson's time is over and the teacher is still here, the board goes to the students by itself.
  const end = Date.parse(endsAt);
  useEffect(() => {
    if (!v.live || !v.ready || !Number.isFinite(end)) return;
    const already = (v.state.boardPdf?.at ?? 0) >= end;
    const wait = end - Date.now();
    if (already || wait < -6 * 3600_000) return;
    const tm = setTimeout(() => { void sendRef.current(); }, Math.max(0, wait) + 5000);
    return () => clearTimeout(tm);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [v.live, v.ready, end]);

  const sentAt = v.state.boardPdf?.at;
  const label = busy ? t("Trimit tabla…")
    : result === "empty" ? t("Tabla este goală.")
      : result === "error" ? t("Nu am putut trimite tabla. Încearcă din nou.")
        : sentAt ? t("Tabla trimisă la {time}", { time: new Date(sentAt).toLocaleTimeString(t.locale, { hour: "2-digit", minute: "2-digit" }) })
          : null;
  return (
    <div className="flex items-center gap-2">
      {label && <span role="status" className={`text-[11px] font-bold ${result === "error" ? "text-[#c03a3a]" : "text-muted"}`} data-testid="board-pdf-status">{label}</span>}
      <button type="button" onClick={() => { void send(); }} disabled={busy} data-testid="board-pdf-send"
        title={t("Tabla (cu toate slide-urile) ajunge ca PDF la Materiale la elevi. Se trimite și singură la finalul lecției.")}
        className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-tint px-3 py-2 text-[12px] font-bold text-primary-2 hover:bg-[#f1d6e8] disabled:opacity-50">
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
        {sentAt ? t("Trimite din nou tabla") : t("Trimite tabla (PDF)")}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 1. Lesson plan
// ---------------------------------------------------------------------------

const PRESETS: Array<{ name: string; steps: PlanStep[] }> = [
  { name: "Lecție clasică · 50 min", steps: [
    { title: "Salut și verificarea temei", minutes: 5 }, { title: "Teorie nouă", minutes: 15 }, { title: "Exerciții", minutes: 20 },
    { title: "Recapitulare", minutes: 5 }, { title: "Tema pentru acasă", minutes: 5 }
  ] },
  { name: "Lecție scurtă · 30 min", steps: [
    { title: "Încălzire", minutes: 5 }, { title: "Explicație", minutes: 10 }, { title: "Exerciții", minutes: 12 }, { title: "Concluzii", minutes: 3 }
  ] },
  { name: "Pregătire pentru test · 60 min", steps: [
    { title: "Întrebări de recapitulare", minutes: 10 }, { title: "Probleme tip test", minutes: 30 }, { title: "Corectare împreună", minutes: 15 }, { title: "Sfaturi pentru test", minutes: 5 }
  ] }
];

function PlanTab({ v }: { v: LessonLiveValue }) {
  const t = useT();
  const s = v.state;
  const [draft, setDraft] = useState<PlanStep[]>(s.plan);
  const [recent, setRecent] = useState<PlanStep[][]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const planKey = JSON.stringify(s.plan);
  // Keep the editor in step with the saved plan (another tab of the teacher may change it).
  const lastSent = useRef(planKey);
  useEffect(() => {
    if (planKey !== lastSent.current) { lastSent.current = planKey; setDraft(JSON.parse(planKey) as PlanStep[]); }
  }, [planKey]);

  const commit = (next: PlanStep[], now = false) => {
    setDraft(next);
    if (timer.current) clearTimeout(timer.current);
    const run = () => {
      const plan = sanitizePlan(next);
      lastSent.current = JSON.stringify(plan);
      v.update(st => ({ ...st, plan, step: st.step !== null && st.step >= plan.length ? (plan.length ? plan.length - 1 : null) : plan.length ? st.step : null }));
    };
    if (now) run(); else timer.current = setTimeout(run, 600);
  };

  // Plans of the teacher's other lessons, to reuse.
  useEffect(() => {
    if (!v.live || !v.ready) return;
    const supabase = createClient();
    if (!supabase) return;
    let cancelled = false;
    void supabase.from("lesson_live").select("lesson_id, plan").eq("teacher_id", v.me.id).neq("lesson_id", v.lessonId)
      .order("updated_at", { ascending: false }).limit(20)
      .then(({ data }) => {
        if (cancelled || !data) return;
        const seen = new Set<string>();
        const plans: PlanStep[][] = [];
        for (const row of data) {
          const p = sanitizePlan(row.plan);
          const k = JSON.stringify(p);
          if (p.length && !seen.has(k)) { seen.add(k); plans.push(p); }
        }
        setRecent(plans.slice(0, 4));
      });
    return () => { cancelled = true; };
  }, [v.live, v.ready, v.me.id, v.lessonId]);

  const set = (i: number, patch: Partial<PlanStep>) => commit(draft.map((st, j) => (j === i ? { ...st, ...patch } : st)));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= draft.length) return;
    const next = draft.slice();
    [next[i], next[j]] = [next[j], next[i]];
    commit(next, true);
  };
  const goTo = (step: number | null) => v.update(st => ({ ...st, step, stepStartedAt: step === null ? null : Date.now() }));
  const running = s.step !== null;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
      <div>
        {draft.length === 0 ? (
          <div className="rounded-2xl bg-soft p-4">
            <p className="text-[13px] font-extrabold">{t("Pregătește etapele lecției")}</p>
            <p className="mt-1 text-[12px] text-muted">{t("În lecție vezi pasul curent și cât timp a mai rămas. Elevii văd la ce etapă sunteți.")}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {PRESETS.map(p => (
                <button key={p.name} type="button" onClick={() => commit(p.steps.map(st => ({ ...st, title: t(st.title) })), true)} className="tf-btn-ghost !py-1.5 text-[12px]">{t(p.name)}</button>
              ))}
              <button type="button" onClick={() => commit([{ title: "", minutes: 10 }])} className="tf-btn-ghost !py-1.5 text-[12px]"><Plus className="h-3.5 w-3.5" /> {t("Pas gol")}</button>
            </div>
          </div>
        ) : (
          <ol className="space-y-1.5" data-testid="plan-steps">
            {draft.map((st, i) => {
              const current = s.step === i;
              return (
                <li key={i} className={`flex items-center gap-2 rounded-xl p-1.5 pl-2 ${current ? "bg-tint ring-2 ring-primary/40" : "bg-soft"}`}>
                  <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full text-[11px] font-extrabold ${current ? "bg-primary text-white" : s.step !== null && i < s.step ? "bg-[#30a46c] text-white" : "bg-white text-muted"}`}>{i + 1}</span>
                  <input value={st.title} onChange={e => set(i, { title: e.target.value })} onBlur={() => commit(draft, true)} maxLength={80}
                    placeholder={t("Ce faceți în acest pas")} aria-label={t("Pasul {n}", { n: i + 1 })} className="tf-input min-w-0 flex-1 !py-1.5 text-[13px]" />
                  <label className="flex shrink-0 items-center gap-1 text-[11px] text-muted">
                    <input type="number" min={0} max={240} value={st.minutes} onChange={e => set(i, { minutes: Math.max(0, Math.min(240, Number(e.target.value) || 0)) })}
                      onBlur={() => commit(draft, true)} aria-label={t("Minute")} className="tf-input w-16 !px-2 !py-1.5 text-right text-[13px]" />
                    {t("min")}
                  </label>
                  <div className="flex shrink-0">
                    <IconBtn label={t("Mai sus")} onClick={() => move(i, -1)} disabled={i === 0}><ChevronUp className="h-3.5 w-3.5" /></IconBtn>
                    <IconBtn label={t("Mai jos")} onClick={() => move(i, 1)} disabled={i === draft.length - 1}><ChevronDown className="h-3.5 w-3.5" /></IconBtn>
                    <IconBtn label={t("Pornește de aici")} onClick={() => goTo(i)}><Play className="h-3.5 w-3.5" /></IconBtn>
                    <IconBtn label={t("Șterge pasul")} onClick={() => commit(draft.filter((_, j) => j !== i), true)}><Trash2 className="h-3.5 w-3.5" /></IconBtn>
                  </div>
                </li>
              );
            })}
            {draft.length < MAX_STEPS && (
              <li className="flex flex-wrap items-center gap-2 pt-1">
                <button type="button" onClick={() => commit([...draft, { title: "", minutes: 5 }])} className="tf-btn-ghost !py-1.5 text-[12px]"><Plus className="h-3.5 w-3.5" /> {t("Adaugă pas")}</button>
                <span className="text-[12px] text-muted">{t("Total: {n} min", { n: planTotal(draft) })}</span>
                {!running && <button type="button" onClick={() => { if (window.confirm(t("Ștergi tot planul?"))) commit([], true); }} className="ml-auto text-[12px] font-bold text-muted hover:text-[#c03a3a]">{t("Șterge planul")}</button>}
              </li>
            )}
          </ol>
        )}
      </div>

      <div className="space-y-3">
        <div className="rounded-2xl bg-soft p-3">
          {running ? (
            <>
              <p className="text-[11px] font-bold uppercase tracking-wide text-muted">{t("Acum")}</p>
              <p className="mt-0.5 text-[15px] font-extrabold" data-testid="plan-current">{s.plan[s.step!]?.title}</p>
              <StepClock v={v} />
              <div className="mt-3 flex flex-wrap gap-1.5">
                <button type="button" onClick={() => goTo(Math.max(0, s.step! - 1))} disabled={s.step === 0} className="tf-btn-ghost !px-2.5 !py-1.5 text-[12px]" aria-label={t("Pasul anterior")}><SkipBack className="h-3.5 w-3.5" /></button>
                {s.step! < s.plan.length - 1
                  ? <button type="button" onClick={() => goTo(s.step! + 1)} className="tf-btn !py-1.5 text-[12px]" data-testid="plan-next"><SkipForward className="h-3.5 w-3.5" /> {t("Pasul următor")}</button>
                  : <button type="button" onClick={() => goTo(null)} className="tf-btn !py-1.5 text-[12px]"><Square className="h-3.5 w-3.5" /> {t("Gata planul")}</button>}
                <button type="button" onClick={() => goTo(null)} className="tf-btn-ghost !px-2.5 !py-1.5 text-[12px]" aria-label={t("Oprește planul")}><X className="h-3.5 w-3.5" /></button>
              </div>
            </>
          ) : (
            <>
              <p className="text-[12px] text-muted">{s.plan.length ? t("Când începe lecția, pornește planul: cronometrul pasului merge singur.") : t("Planul apare aici când are cel puțin un pas.")}</p>
              <button type="button" onClick={() => goTo(0)} disabled={!s.plan.length} className="tf-btn mt-2 !py-1.5 text-[12px]" data-testid="plan-start"><Play className="h-3.5 w-3.5" /> {t("Pornește planul")}</button>
            </>
          )}
        </div>
        {recent.length > 0 && !running && (
          <div>
            <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-muted">{t("Planuri din alte lecții")}</p>
            <div className="space-y-1.5">
              {recent.map((p, i) => (
                <button key={i} type="button" onClick={() => commit(p, true)} className="block w-full cursor-pointer rounded-xl bg-soft px-3 py-2 text-left hover:bg-tint">
                  <span className="line-clamp-1 text-[12px] font-bold">{p.map(st => st.title).join(" · ")}</span>
                  <span className="text-[11px] text-muted">{t.n("{n} pas|{n} pași|{n} de pași", p.length)} · {t("{n} min", { n: planTotal(p) })}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

/** Time spent on the current step against its planned minutes. */
export function StepClock({ v, compact = false }: { v: LessonLiveValue; compact?: boolean }) {
  const t = useT();
  const now = useNow(v);
  const s = v.state;
  if (s.step === null || !s.stepStartedAt) return null;
  const planned = (s.plan[s.step]?.minutes ?? 0) * 60_000;
  const spent = Math.max(0, now - s.stepStartedAt);
  const over = planned > 0 && spent > planned;
  const pct = planned > 0 ? Math.min(100, (spent / planned) * 100) : 0;
  if (compact) {
    return <span className={`tabular-nums ${over ? "text-[#e5484d]" : ""}`}>{planned ? (over ? `+${formatClock(spent - planned)}` : formatClock(planned - spent)) : formatClock(spent)}</span>;
  }
  return (
    <div className="mt-2">
      <div className="flex items-baseline justify-between text-[12px]">
        <span className={`text-[20px] font-extrabold tabular-nums ${over ? "text-[#e5484d]" : ""}`}>
          {planned ? (over ? `+${formatClock(spent - planned)}` : formatClock(planned - spent)) : formatClock(spent)}
        </span>
        <span className="text-muted">{planned ? (over ? t("peste timp") : t("rămase din {n} min", { n: planned / 60_000 })) : t("fără limită")}</span>
      </div>
      {planned > 0 && <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white"><div className={`h-full rounded-full ${over ? "bg-[#e5484d]" : "bg-primary"}`} style={{ width: `${pct}%` }} /></div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. Quick poll
// ---------------------------------------------------------------------------

const POLL_PRESETS: Array<{ label: string; options: string[] }> = [
  { label: "A · B · C · D", options: ["A", "B", "C", "D"] },
  { label: "Da / Nu", options: ["Da", "Nu"] },
  { label: "Adevărat / Fals", options: ["Adevărat", "Fals"] },
  { label: "Ai înțeles?", options: ["Am înțeles", "Aproape", "Nu am înțeles"] }
];

function PollTab({ v }: { v: LessonLiveValue }) {
  const t = useT();
  const poll = v.state.poll;
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState<string[]>(["A", "B", "C", "D"]);
  const withAccount = v.students.filter(st => st.userId);

  const launch = () => {
    const opts = options.map(o => o.trim()).filter(Boolean).slice(0, MAX_POLL_OPTIONS);
    if (opts.length < 2) return;
    v.update(s => ({ ...s, poll: { id: newId(), question: question.trim().slice(0, 200), options: opts, open: true, reveal: false, counts: null } }));
  };
  const patch = (p: Partial<NonNullable<LiveState["poll"]>>) => v.update(s => (s.poll ? { ...s, poll: { ...s.poll, ...p } } : s));

  if (poll) {
    const counts = countAnswers(v.answers, poll.options.length);
    const total = v.answers.size;
    const missing = withAccount.filter(st => !v.answers.has(st.userId!.toLowerCase()));
    return (
      <div className="grid gap-4 lg:grid-cols-[1fr_260px]" data-testid="poll-results">
        <div>
          <p className="text-[14px] font-extrabold">{poll.question || t("Întrebare rapidă")}</p>
          <p className="text-[12px] text-muted">{t("{n} din {total} au răspuns", { n: total, total: withAccount.length })} · {poll.open ? t("votul e deschis") : t("votul e închis")}</p>
          <div className="mt-3 space-y-2">
            {poll.options.map((o, i) => {
              const pct = total ? Math.round((counts[i] / total) * 100) : 0;
              const who = [...v.answers.entries()].filter(([, c]) => c === i).map(([uid]) => v.nameOf(uid).split(" ")[0]).filter(Boolean);
              return (
                <div key={i}>
                  <div className="flex items-baseline justify-between text-[12px] font-bold"><span>{o}</span><span className="tabular-nums text-muted">{counts[i]} · {pct}%</span></div>
                  <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-soft"><div className="h-full rounded-full bg-primary transition-[width] duration-500" style={{ width: `${pct}%` }} /></div>
                  {who.length > 0 && <p className="mt-0.5 text-[11px] text-muted">{who.join(", ")}</p>}
                </div>
              );
            })}
          </div>
          {missing.length > 0 && <p className="mt-3 text-[11px] text-muted">{t("Nu au răspuns încă:")} {missing.map(st => st.name.split(" ")[0]).join(", ")}</p>}
        </div>
        <div className="flex flex-col gap-2">
          <button type="button" onClick={() => patch({ open: !poll.open })} className="tf-btn-ghost justify-center !py-2 text-[12px]">
            {poll.open ? <><Lock className="h-3.5 w-3.5" /> {t("Închide votul")}</> : <><LockOpen className="h-3.5 w-3.5" /> {t("Redeschide votul")}</>}
          </button>
          <button type="button" onClick={() => patch({ reveal: !poll.reveal, counts: poll.reveal ? null : counts })} className="tf-btn-ghost justify-center !py-2 text-[12px]" data-testid="poll-reveal">
            {poll.reveal ? <><EyeOff className="h-3.5 w-3.5" /> {t("Ascunde rezultatele")}</> : <><Eye className="h-3.5 w-3.5" /> {t("Arată rezultatele elevilor")}</>}
          </button>
          <button type="button" onClick={() => { setQuestion(""); v.update(s => ({ ...s, poll: null })); }} className="tf-btn justify-center !py-2 text-[12px]">
            <RotateCcw className="h-3.5 w-3.5" /> {t("Întrebare nouă")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <input value={question} onChange={e => setQuestion(e.target.value)} maxLength={200} className="tf-input w-full text-[13px]"
        placeholder={t("Întrebarea (opțional: o poți spune și cu voce)")} aria-label={t("Întrebarea")} data-testid="poll-question" />
      <div className="flex flex-wrap gap-1.5">
        {POLL_PRESETS.map(p => (
          <button key={p.label} type="button" onClick={() => setOptions(p.options.map(o => t(o)))}
            className={`cursor-pointer rounded-full px-3 py-1 text-[12px] font-bold ${options.join() === p.options.map(o => t(o)).join() ? "tf-chip-on" : "bg-soft hover:bg-tint"}`}>{t(p.label)}</button>
        ))}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((o, i) => (
          <div key={i} className="flex items-center gap-1.5">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-soft text-[11px] font-extrabold">{i + 1}</span>
            <input value={o} onChange={e => setOptions(options.map((x, j) => (j === i ? e.target.value : x)))} maxLength={60} className="tf-input min-w-0 flex-1 !py-1.5 text-[13px]" aria-label={t("Varianta {n}", { n: i + 1 })} />
            {options.length > 2 && <IconBtn label={t("Șterge varianta")} onClick={() => setOptions(options.filter((_, j) => j !== i))}><X className="h-3.5 w-3.5" /></IconBtn>}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {options.length < MAX_POLL_OPTIONS && <button type="button" onClick={() => setOptions([...options, ""])} className="tf-btn-ghost !py-1.5 text-[12px]"><Plus className="h-3.5 w-3.5" /> {t("Variantă")}</button>}
        <button type="button" onClick={launch} disabled={options.filter(o => o.trim()).length < 2} className="tf-btn !py-1.5 text-[12px]" data-testid="poll-launch"><Send className="h-3.5 w-3.5" /> {t("Trimite elevilor")}</button>
        <span className="text-[11px] text-muted">{t("Elevii răspund dintr-un clic, și de pe telefon.")}</span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 6. Shared timer
// ---------------------------------------------------------------------------

function TimerTab({ v }: { v: LessonLiveValue }) {
  const t = useT();
  const timer = v.state.timer;
  const now = useNow(v);
  const [minutes, setMinutes] = useState(5);
  const [label, setLabel] = useState("");
  const start = (min: number) => {
    const total = Math.round(min * 60_000);
    if (total < 1000) return;
    v.update(s => ({ ...s, timer: { endsAt: Date.now() + total, left: 0, total, label: label.trim().slice(0, 60) } }));
  };
  if (timer) {
    const left = timerLeft(timer, now);
    const running = timer.endsAt !== null;
    return (
      <div className="flex flex-wrap items-center gap-4" data-testid="timer-panel">
        <div>
          <p className={`text-[34px] font-extrabold leading-none tabular-nums ${left === 0 ? "text-[#e5484d]" : ""}`}>{formatClock(left)}</p>
          <p className="mt-1 text-[12px] text-muted">{timer.label || t("Cronometru comun")} · {left === 0 ? t("timpul a expirat") : running ? t("merge") : t("pe pauză")}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {left > 0 && (running
            ? <button type="button" onClick={() => v.update(s => (s.timer ? { ...s, timer: { ...s.timer, endsAt: null, left: timerLeft(s.timer, Date.now()) } } : s))} className="tf-btn-ghost !py-1.5 text-[12px]"><Pause className="h-3.5 w-3.5" /> {t("Pauză")}</button>
            : <button type="button" onClick={() => v.update(s => (s.timer ? { ...s, timer: { ...s.timer, endsAt: Date.now() + s.timer.left, left: 0 } } : s))} className="tf-btn-ghost !py-1.5 text-[12px]"><Play className="h-3.5 w-3.5" /> {t("Continuă")}</button>)}
          <button type="button" onClick={() => v.update(s => {
            if (!s.timer) return s;
            const l = timerLeft(s.timer, Date.now()) + 60_000;
            return { ...s, timer: { ...s.timer, total: s.timer.total + 60_000, endsAt: s.timer.endsAt || l === 60_000 ? Date.now() + l : null, left: s.timer.endsAt || l === 60_000 ? 0 : l } };
          })} className="tf-btn-ghost !py-1.5 text-[12px]"><Plus className="h-3.5 w-3.5" /> {t("1 min")}</button>
          <button type="button" onClick={() => v.update(s => ({ ...s, timer: null }))} className="tf-btn-ghost !py-1.5 text-[12px]"><Square className="h-3.5 w-3.5" /> {t("Oprește")}</button>
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-[12px] text-muted">{t("Toți văd același cronometru pe ecran, și în apel. La final sună scurt.")}</p>
      <div className="flex flex-wrap gap-1.5">
        {[1, 2, 3, 5, 10, 15].map(m => (
          <button key={m} type="button" onClick={() => start(m)} className="cursor-pointer rounded-full bg-soft px-3.5 py-1.5 text-[13px] font-extrabold hover:bg-tint" data-testid={`timer-${m}`}>{t("{n} min", { n: m })}</button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <input type="number" min={1} max={180} value={minutes} onChange={e => setMinutes(Math.max(1, Math.min(180, Number(e.target.value) || 1)))} className="tf-input w-20 !py-1.5 text-[13px]" aria-label={t("Minute")} />
        <input value={label} onChange={e => setLabel(e.target.value)} maxLength={60} placeholder={t("Pentru ce (ex.: Exercițiul 3)")} className="tf-input min-w-0 flex-1 !py-1.5 text-[13px]" aria-label={t("Eticheta cronometrului")} />
        <button type="button" onClick={() => start(minutes)} className="tf-btn !py-1.5 text-[12px]"><Play className="h-3.5 w-3.5" /> {t("Pornește")}</button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. Breakout groups
// ---------------------------------------------------------------------------

function GroupsTab({ v }: { v: LessonLiveValue }) {
  const t = useT();
  const g = v.state.groups;
  const withAccount = useMemo(() => v.students.filter(st => st.userId).map(st => ({ id: st.userId!.toLowerCase(), name: st.name })), [v.students]);
  const noAccount = v.students.filter(st => !st.userId);
  const [count, setCount] = useState(g?.rooms.length ?? 2);
  const [minutes, setMinutes] = useState(0);

  const shuffle = (n = count) => v.update(s => ({ ...s, groups: { open: s.groups?.open ?? false, teacherIn: null, rooms: splitRooms(withAccount.map(x => x.id), n) } }));
  const roomOfStudent = (id: string) => g?.rooms.findIndex(r => r.members.includes(id)) ?? -1;
  const moveStudent = (id: string, to: number) => v.update(s => {
    if (!s.groups) return s;
    const rooms = s.groups.rooms.map((r, i) => ({ ...r, members: i === to ? [...r.members.filter(m => m !== id), id] : r.members.filter(m => m !== id) }));
    return { ...s, groups: { ...s.groups, rooms } };
  });
  const open = () => v.update(s => {
    if (!s.groups) return s;
    const timer = minutes > 0 ? { endsAt: Date.now() + minutes * 60_000, left: 0, total: minutes * 60_000, label: t("Lucru în grupe") } : s.timer;
    return { ...s, groups: { ...s.groups, open: true, teacherIn: null }, timer };
  });

  if (withAccount.length < 2) {
    return <p className="text-[12px] text-muted">{t("Grupele au nevoie de cel puțin doi elevi cu cont în această lecție (lecție de grup a unui curs).")}</p>;
  }

  return (
    <div className="space-y-3">
      {!g?.open && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[12px] font-bold">{t("Câte grupe")}</span>
          {[2, 3, 4, 5, 6].filter(n => n <= Math.min(MAX_ROOMS, withAccount.length)).map(n => (
            <button key={n} type="button" onClick={() => { setCount(n); shuffle(n); }}
              className={`grid h-8 w-8 cursor-pointer place-items-center rounded-full text-[13px] font-extrabold ${g?.rooms.length === n ? "tf-chip-on" : "bg-soft hover:bg-tint"}`}>{n}</button>
          ))}
          <button type="button" onClick={() => shuffle()} className="tf-btn-ghost !py-1.5 text-[12px]" data-testid="groups-shuffle"><Shuffle className="h-3.5 w-3.5" /> {t("Împarte aleator")}</button>
        </div>
      )}

      {g && (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3" data-testid="groups-rooms">
          {g.rooms.map((r, i) => {
            const here = g.open && g.teacherIn === i;
            return (
              <div key={i} className={`rounded-2xl p-3 ${here ? "bg-tint ring-2 ring-primary/40" : "bg-soft"}`}>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[13px] font-extrabold">{t("Grupa {n}", { n: i + 1 })}</p>
                  {g.open && (here
                    ? <span className="text-[11px] font-bold text-primary-2">{t("Ești aici")}</span>
                    : <button type="button" onClick={() => v.update(s => (s.groups ? { ...s, groups: { ...s.groups, teacherIn: i } } : s))} className="flex cursor-pointer items-center gap-1 rounded-lg bg-white px-2 py-1 text-[11px] font-bold hover:bg-tint" data-testid={`groups-enter-${i}`}><DoorOpen className="h-3 w-3" /> {t("Intră")}</button>)}
                </div>
                <ul className="mt-2 space-y-1">
                  {r.members.map(id => (
                    <li key={id} className="flex items-center justify-between gap-2 text-[12px]">
                      <span className="truncate">{withAccount.find(x => x.id === id)?.name ?? "?"}</span>
                      {!g.open && (
                        <select value={i} onChange={e => moveStudent(id, Number(e.target.value))} aria-label={t("Mută în altă grupă")} className="rounded-lg border border-line bg-white px-1 py-0.5 text-[11px]">
                          {g.rooms.map((_, j) => <option key={j} value={j}>{t("Grupa {n}", { n: j + 1 })}</option>)}
                        </select>
                      )}
                    </li>
                  ))}
                  {r.members.length === 0 && <li className="text-[11px] text-muted">{t("Nimeni încă")}</li>}
                </ul>
              </div>
            );
          })}
        </div>
      )}
      {g && !g.open && withAccount.some(x => roomOfStudent(x.id) === -1) && (
        <p className="text-[11px] text-muted">{t("Fără grupă (rămân în sala mare):")} {withAccount.filter(x => roomOfStudent(x.id) === -1).map(x => x.name).join(", ")}</p>
      )}
      {noAccount.length > 0 && <p className="text-[11px] text-muted">{t("Fără cont TeachFlow (nu pot intra în apel):")} {noAccount.map(x => x.name).join(", ")}</p>}

      {g && (
        <div className="flex flex-wrap items-center gap-2 border-t border-line/60 pt-3">
          {!g.open ? (
            <>
              <label className="flex items-center gap-1.5 text-[12px]">
                {t("Cu cronometru")}
                <select value={minutes} onChange={e => setMinutes(Number(e.target.value))} className="rounded-lg border border-line bg-white px-1.5 py-1 text-[12px]">
                  <option value={0}>{t("fără")}</option>
                  {[3, 5, 10, 15, 20].map(m => <option key={m} value={m}>{t("{n} min", { n: m })}</option>)}
                </select>
              </label>
              <button type="button" onClick={open} className="tf-btn !py-1.5 text-[12px]" data-testid="groups-open"><Play className="h-3.5 w-3.5" /> {t("Pornește grupele")}</button>
              <span className="text-[11px] text-muted">{t("Fiecare grupă are apelul ei. Tabla rămâne comună.")}</span>
            </>
          ) : (
            <>
              {g.teacherIn !== null && <button type="button" onClick={() => v.update(s => (s.groups ? { ...s, groups: { ...s.groups, teacherIn: null } } : s))} className="tf-btn-ghost !py-1.5 text-[12px]">{t("Înapoi în sala mare")}</button>}
              <button type="button" onClick={() => v.update(s => (s.groups ? { ...s, groups: { ...s.groups, open: false, teacherIn: null } } : s))} className="tf-btn !py-1.5 text-[12px]" data-testid="groups-close"><Square className="h-3.5 w-3.5" /> {t("Încheie grupele, toți în sala mare")}</button>
            </>
          )}
        </div>
      )}
      {!g && <p className="text-[12px] text-muted">{t("Alege câte grupe vrei: elevii se împart aleator, apoi îi poți muta.")}</p>}
    </div>
  );
}

// ---------------------------------------------------------------------------

function IconBtn({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label} title={label}
      className="grid h-7 w-7 cursor-pointer place-items-center rounded-lg text-muted hover:bg-white hover:text-ink disabled:cursor-default disabled:opacity-30">
      {children}
    </button>
  );
}

/** The teacher's time, ticking every half second. */
export function useNow(v: LessonLiveValue, every = 500) {
  const [now, setNow] = useState(() => v.now());
  useEffect(() => {
    const id = setInterval(() => setNow(v.now()), every);
    return () => clearInterval(id);
  }, [v, every]);
  return now;
}
