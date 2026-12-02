"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Hand, ListTodo, SmilePlus, Timer, Users, X } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { REACTIONS, formatClock, timerLeft } from "@/lib/lesson/live";
import { useLessonLive, type LessonLiveValue } from "./LessonLive";
import { StepClock, useNow } from "./LessonTools";

/**
 * Floating lesson strip, over the page and over the full-screen call: the shared timer, the plan
 * step, the breakout room, the quick poll (students answer here), raised hands and reactions.
 */
export function LessonOverlay() {
  const v = useLessonLive();
  if (!v) return null;
  return (
    <>
      <div className="pointer-events-none fixed right-3 top-[88px] z-[80] flex w-[min(320px,calc(100vw-24px))] flex-col items-end gap-2" data-testid="lesson-overlay">
        <Chips v={v} />
        {!v.isTeacher && <PollCard v={v} />}
        {v.isTeacher && <Hands v={v} />}
        {!v.isTeacher && <StudentDock v={v} />}
      </div>
      <Reactions v={v} />
      {v.isTeacher && <TeacherReact v={v} />}
    </>
  );
}

const chip = "pointer-events-auto flex items-center gap-1.5 rounded-full bg-[#1c1530]/85 px-3 py-1.5 text-[12px] font-bold text-white shadow-card backdrop-blur";

function Chips({ v }: { v: LessonLiveValue }) {
  const t = useT();
  const now = useNow(v);
  const s = v.state;
  const timer = s.timer;
  const left = timer ? timerLeft(timer, now) : 0;
  useTimerBeep(timer ? left : null, !!timer?.endsAt);
  const step = s.step !== null ? s.plan[s.step] : null;
  const room = v.myRoom;
  if (!timer && !step && room === null && !s.groups?.open) return null;
  return (
    <div className="flex flex-wrap justify-end gap-1.5">
      {timer && (
        <span className={`${chip} ${left === 0 ? "!bg-[#e5484d] animate-pulse" : ""}`} data-testid="overlay-timer" title={timer.label || t("Cronometru comun")}>
          <Timer className="h-3.5 w-3.5" />
          {timer.label && <span className="max-w-[120px] truncate font-semibold text-white/80">{timer.label}</span>}
          <span className="text-[15px] tabular-nums">{left === 0 ? t("Gata!") : formatClock(left)}</span>
          {!timer.endsAt && left > 0 && <span className="text-[10px] text-white/70">{t("pauză")}</span>}
        </span>
      )}
      {step && (
        <span className={chip} data-testid="overlay-step" title={t("Etapa lecției")}>
          <ListTodo className="h-3.5 w-3.5" />
          <span className="text-white/70">{s.step! + 1}/{s.plan.length}</span>
          <span className="max-w-[150px] truncate">{step.title}</span>
          {v.isTeacher && <><span className="text-white/50">·</span><StepClock v={v} compact /></>}
          {v.isTeacher && s.step! < s.plan.length - 1 && (
            <button type="button" onClick={() => v.update(st => ({ ...st, step: st.step! + 1, stepStartedAt: Date.now() }))} className="ml-0.5 cursor-pointer rounded-full bg-white/15 px-2 py-0.5 text-[11px] hover:bg-white/25">{t("Următorul")}</button>
          )}
        </span>
      )}
      {s.groups?.open && (
        <span className={chip} data-testid="overlay-room">
          <Users className="h-3.5 w-3.5" />
          {room === null ? t("Sala mare") : t("Grupa {n}", { n: room + 1 })}
          {room !== null && !v.isTeacher && <span className="max-w-[140px] truncate font-semibold text-white/70">{s.groups.rooms[room].members.filter(m => m !== v.me.id.toLowerCase()).map(m => v.nameOf(m).split(" ")[0]).filter(Boolean).join(", ")}</span>}
        </span>
      )}
    </div>
  );
}

function PollCard({ v }: { v: LessonLiveValue }) {
  const t = useT();
  const poll = v.state.poll;
  const [hidden, setHidden] = useState<string | null>(null);
  if (!poll || (!poll.open && !poll.reveal) || hidden === poll.id) return null;
  const total = poll.counts?.reduce((a, b) => a + b, 0) ?? 0;
  return (
    <div className="pointer-events-auto w-full rounded-[18px] border border-line/70 bg-white p-3 shadow-lift tf-rise" data-testid="overlay-poll" role="dialog" aria-label={t("Întrebare rapidă")}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-bold uppercase tracking-wide text-primary-2">{t("Întrebare rapidă")}</p>
        <button type="button" onClick={() => setHidden(poll.id)} aria-label={t("Ascunde")} className="-m-1 grid h-6 w-6 cursor-pointer place-items-center rounded-full text-muted hover:bg-soft"><X className="h-3.5 w-3.5" /></button>
      </div>
      {poll.question && <p className="mt-1 text-[14px] font-extrabold text-ink">{poll.question}</p>}
      <div className={`mt-2 grid gap-1.5 ${poll.options.length > 3 ? "grid-cols-2" : ""}`}>
        {poll.options.map((o, i) => {
          const mine = v.myAnswer === i;
          const pct = poll.reveal && poll.counts && total ? Math.round((poll.counts[i] / total) * 100) : null;
          return (
            <button key={i} type="button" onClick={() => v.answer(i)} disabled={!poll.open} data-testid={`poll-option-${i}`}
              className={`relative cursor-pointer overflow-hidden rounded-xl px-3 py-2.5 text-left text-[13px] font-extrabold transition-colors disabled:cursor-default ${mine ? "bg-primary text-white" : "bg-soft text-ink hover:bg-tint"}`}>
              {pct !== null && <span aria-hidden className={`absolute inset-y-0 left-0 ${mine ? "bg-white/20" : "bg-primary/15"}`} style={{ width: `${pct}%` }} />}
              <span className="relative flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">{mine && <Check className="h-3.5 w-3.5" />}{o}</span>
                {pct !== null && <span className="text-[11px] tabular-nums opacity-80">{pct}%</span>}
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-[11px] text-muted">
        {v.answerError ? <span className="font-semibold text-[#c03a3a]">{t("Răspunsul nu a ajuns. Încearcă din nou.")}</span>
          : !poll.open ? t("Votul s-a încheiat.")
            : v.myAnswer !== null ? t("Răspuns trimis. Îl poți schimba până se închide votul.") : t("Alege un răspuns.")}
      </p>
    </div>
  );
}

function StudentDock({ v }: { v: LessonLiveValue }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <div className="pointer-events-auto flex items-center gap-1.5">
      {open && (
        <div className="flex gap-0.5 rounded-full bg-white p-1 shadow-lift ring-1 ring-line/70 tf-rise" role="group" aria-label={t("Reacții")}>
          {REACTIONS.map(e => (
            <button key={e} type="button" onClick={() => { v.react(e); setOpen(false); }} className="grid h-8 w-8 cursor-pointer place-items-center rounded-full text-[18px] hover:bg-soft" aria-label={e}>{e}</button>
          ))}
        </div>
      )}
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-label={t("Reacții")} title={t("Reacții")}
        className="grid h-10 w-10 cursor-pointer place-items-center rounded-full bg-white text-ink shadow-lift ring-1 ring-line/70 hover:bg-soft">
        <SmilePlus className="h-[18px] w-[18px]" />
      </button>
      <button type="button" onClick={() => v.setHand(!v.myHand)} aria-pressed={v.myHand} data-testid="raise-hand"
        title={v.myHand ? t("Coboară mâna") : t("Ridică mâna: profesorul vede că vrei să spui ceva")}
        className={`flex h-10 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[12px] font-extrabold shadow-lift ring-1 ${v.myHand ? "bg-[#f5a524] text-white ring-[#f5a524]" : "bg-white text-ink ring-line/70 hover:bg-soft"}`}>
        <Hand className={`h-[18px] w-[18px] ${v.myHand ? "tf-sway" : ""}`} />
        {v.myHand ? t("Mâna e ridicată") : t("Ridică mâna")}
      </button>
    </div>
  );
}

function Hands({ v }: { v: LessonLiveValue }) {
  const t = useT();
  if (!v.hands.length) return null;
  const sorted = [...v.hands].sort((a, b) => a.at - b.at);
  return (
    <div className="pointer-events-auto w-full max-w-[260px] rounded-[18px] bg-[#f5a524] p-2.5 text-white shadow-lift tf-rise" data-testid="overlay-hands" role="status">
      <div className="flex items-center justify-between gap-2 px-1">
        <p className="flex items-center gap-1.5 text-[12px] font-extrabold"><Hand className="h-4 w-4 tf-sway" /> {t.n("{n} mână ridicată|{n} mâini ridicate|{n} de mâini ridicate", sorted.length)}</p>
        {sorted.length > 1 && <button type="button" onClick={() => v.lower(null)} className="cursor-pointer rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-bold hover:bg-white/30">{t("Coboară toate")}</button>}
      </div>
      <ul className="mt-1.5 space-y-1">
        {sorted.map((h, i) => (
          <li key={h.userId} className="flex items-center justify-between gap-2 rounded-xl bg-white/15 px-2.5 py-1.5 text-[12px] font-bold">
            <span className="truncate">{i + 1}. {h.name}</span>
            <button type="button" onClick={() => v.lower(h.userId)} aria-label={t("Coboară mâna lui {name}", { name: h.name })} className="grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-white/25"><Check className="h-3.5 w-3.5" /></button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The teacher reacts too (a 👍 for a good answer), from a small button at the bottom left. */
function TeacherReact({ v }: { v: LessonLiveValue }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <div className="fixed bottom-4 right-4 z-[80] hidden flex-row-reverse items-center gap-1.5 md:flex">
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-label={t("Reacții")} title={t("Reacții")}
        className="grid h-10 w-10 cursor-pointer place-items-center rounded-full bg-white text-ink shadow-lift ring-1 ring-line/70 hover:bg-soft">
        <SmilePlus className="h-[18px] w-[18px]" />
      </button>
      {open && (
        <div className="flex gap-0.5 rounded-full bg-white p-1 shadow-lift ring-1 ring-line/70 tf-rise">
          {REACTIONS.map(e => (
            <button key={e} type="button" onClick={() => { v.react(e); setOpen(false); }} className="grid h-8 w-8 cursor-pointer place-items-center rounded-full text-[18px] hover:bg-soft" aria-label={e}>{e}</button>
          ))}
        </div>
      )}
    </div>
  );
}

function Reactions({ v }: { v: LessonLiveValue }) {
  if (!v.reactions.length) return null;
  return (
    <div className="pointer-events-none fixed bottom-20 right-8 z-[80] h-0 w-40" aria-live="polite" data-testid="overlay-reactions">
      {v.reactions.map(r => (
        <span key={r.id} className="tf-react absolute bottom-0 flex flex-col items-center" style={{ right: `${r.left}%` }}>
          <span className="text-[34px] leading-none drop-shadow">{r.emoji}</span>
          <span className="mt-0.5 max-w-[110px] truncate rounded-full bg-[#1c1530]/80 px-2 py-0.5 text-[10px] font-bold text-white">{r.name.split(" ")[0]}</span>
        </span>
      ))}
    </div>
  );
}

/** A short beep when the shared timer reaches zero (only when it ran out while the page was open). */
function useTimerBeep(left: number | null, running: boolean) {
  const prev = useRef<number | null>(null);
  useEffect(() => {
    const was = prev.current;
    prev.current = left;
    if (!running || left !== 0 || was === null || was === 0) return;
    try {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      [0, 0.32].forEach(at => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.frequency.value = 880;
        g.gain.setValueAtTime(0.0001, ctx.currentTime + at);
        g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + at + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.25);
        o.connect(g).connect(ctx.destination);
        o.start(ctx.currentTime + at);
        o.stop(ctx.currentTime + at + 0.3);
      });
      setTimeout(() => { void ctx.close(); }, 1200);
    } catch { /* no audio */ }
  }, [left, running]);
}
