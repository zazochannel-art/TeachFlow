"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";
import { joinSignal, type Sender, type SignalHandle } from "@/lib/board/signal";
import { RateLimiter } from "@/lib/board/call";
import { newId } from "@/lib/board/model";
import {
  EMPTY_LIVE, countAnswers, roomOf, sanitizeMessage, sanitizeState, toRow,
  type ClassMessage, type LiveState, type Reaction
} from "@/lib/lesson/live";

export interface LessonPerson { userId: string | null; name: string }
export interface Hand { userId: string; name: string; at: number }
export interface FloatingReaction { id: string; emoji: Reaction; name: string; left: number }

export interface LessonLiveValue {
  lessonId: string;
  /** Supabase is there (not demo mode): changes are shared and saved. */
  live: boolean;
  /** Migration 0038 is applied (always true in demo mode, where everything stays local). */
  ready: boolean;
  isTeacher: boolean;
  me: { id: string; name: string; role: "teacher" | "student" };
  teacherId: string;
  students: LessonPerson[];
  state: LiveState;
  /** The current time on the teacher's clock (timers and plan steps are in the teacher's time). */
  now: () => number;
  /** Teacher: changes the state, sends it to everybody and saves it. */
  update: (fn: (s: LiveState) => LiveState) => void;
  saveError: boolean;
  /** Teacher: the answers of the current poll (user id → option). */
  answers: Map<string, number>;
  /** Student: this user's answer to the current poll. */
  myAnswer: number | null;
  answer: (choice: number) => void;
  answerError: boolean;
  hands: Hand[];
  myHand: boolean;
  setHand: (up: boolean) => void;
  /** Teacher: lowers one student's hand (or everybody's with null). */
  lower: (userId: string | null) => void;
  reactions: FloatingReaction[];
  react: (emoji: Reaction) => void;
  /** Breakout room this user is in (null = the main room) and whether another user is in the same one. */
  myRoom: number | null;
  inMyRoom: (userId: string) => boolean;
  nameOf: (userId: string) => string;
}

const Ctx = createContext<LessonLiveValue | null>(null);

export const useLessonLive = () => useContext(Ctx);

/** For the call: the breakout room to be in, and a filter for whom to connect to. Without lesson tools: everybody, one room. */
export function useCallRoom() {
  const v = useContext(Ctx);
  // inMyRoom reads the provider's latest state, so this object never has to change.
  const fn = v?.inMyRoom;
  const ref = useMemo(() => ({ current: fn ?? (() => true) }), [fn]);
  const g = v?.state.groups;
  const version = g?.open ? JSON.stringify([g.rooms.map(r => r.members), g.teacherIn]) : "";
  return { room: v?.myRoom ?? null, inRoom: ref, version };
}

const SAVE_DELAY = 400;
const REACTION_MS = 3200;

export function LessonLiveProvider({ lessonId, live, ready, me, teacherId, students, initial, children }: {
  lessonId: string;
  live: boolean;
  ready: boolean;
  me: { id: string; name: string; role: "teacher" | "student" };
  teacherId: string;
  students: LessonPerson[];
  initial: unknown;
  children: ReactNode;
}) {
  const isTeacher = me.role === "teacher";
  const shared = live && ready;
  const [state, setState] = useState<LiveState>(() => (initial ? sanitizeState(initial, lessonId) : EMPTY_LIVE));
  const stateRef = useRef(state);
  const offsetRef = useRef(0);
  const [saveError, setSaveError] = useState(false);
  // Answers belong to one poll: a new poll starts from nothing.
  const [pollData, setPollData] = useState<{ id: string | null; answers: Map<string, number>; mine: number | null; error: boolean }>({ id: null, answers: new Map(), mine: null, error: false });
  const [hands, setHands] = useState<Hand[]>([]);
  const [myHand, setMyHand] = useState(false);
  const myHandRef = useRef(false);
  const [reactions, setReactions] = useState<FloatingReaction[]>([]);
  const signalRef = useRef<SignalHandle | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const studentIds = useMemo(() => new Set(students.map(s => s.userId?.toLowerCase()).filter((x): x is string => !!x)), [students]);
  const nameOf = useCallback((userId: string) => {
    if (userId === teacherId) return "";
    return students.find(s => s.userId?.toLowerCase() === userId.toLowerCase())?.name ?? "";
  }, [students, teacherId]);

  const send = useCallback((msg: ClassMessage) => { signalRef.current?.send(msg); }, []);

  const save = useCallback(() => {
    if (!shared || !isTeacher) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      const supabase = createClient();
      if (!supabase) return;
      void supabase.from("lesson_live").upsert(toRow(lessonId, stateRef.current), { onConflict: "lesson_id" })
        .then(({ error }) => setSaveError(!!error));
    }, SAVE_DELAY);
  }, [shared, isTeacher, lessonId]);

  const update = useCallback((fn: (s: LiveState) => LiveState) => {
    if (!isTeacher) return;
    const next = fn(stateRef.current);
    if (next === stateRef.current) return;
    stateRef.current = next;
    setState(next);
    send({ type: "state", state: next, now: Date.now() });
    save();
  }, [isTeacher, send, save]);

  const addReaction = useCallback((emoji: Reaction, name: string) => {
    const id = newId();
    setReactions(list => [...list.slice(-14), { id, emoji, name, left: 8 + Math.random() * 30 }]);
    setTimeout(() => setReactions(list => list.filter(r => r.id !== id)), REACTION_MS);
  }, []);

  // ---------- live channel ----------

  useEffect(() => {
    if (!shared) return;
    const limit = new RateLimiter(40, 10_000);
    const reactLimit = new RateLimiter(8, 10_000);
    const fromTeacher = (s: Sender) => s.userId === teacherId && (!s.verified || s.role === "teacher");
    const fromStudent = (s: Sender) => studentIds.has(s.userId.toLowerCase()) && (!s.verified || s.role === "student");
    const senderName = (s: Sender) => (s.verified && s.name ? s.name : nameOf(s.userId)) || "?";

    const onMessage = (raw: unknown, sender: Sender) => {
      if (!limit.allow(sender.key)) return;
      const msg = sanitizeMessage(raw, lessonId);
      if (!msg) return;
      switch (msg.type) {
        case "state":
          if (isTeacher || !fromTeacher(sender)) return;
          offsetRef.current = Date.now() - msg.now;
          stateRef.current = msg.state;
          setState(msg.state);
          return;
        case "sync":
          if (isTeacher) send({ type: "state", state: stateRef.current, now: Date.now() });
          return;
        case "hands?":
          if (!isTeacher && fromTeacher(sender) && myHandRef.current) send({ type: "hand", up: true });
          return;
        case "answer": {
          if (!isTeacher || !fromStudent(sender)) return;
          const poll = stateRef.current.poll;
          if (!poll?.open || poll.id !== msg.pollId || msg.choice >= poll.options.length) return;
          const uid = sender.userId.toLowerCase();
          setPollData(d => {
            const base = d.id === poll.id ? d : { id: poll.id, answers: new Map<string, number>(), mine: null, error: false };
            const answers = new Map(base.answers);
            answers.set(uid, msg.choice);
            return { ...base, answers };
          });
          return;
        }
        case "hand": {
          if (!isTeacher || !fromStudent(sender)) return;
          const uid = sender.userId.toLowerCase();
          setHands(list => {
            const rest = list.filter(h => h.userId !== uid);
            return msg.up ? [...rest, { userId: uid, name: senderName(sender), at: Date.now() }] : rest;
          });
          return;
        }
        case "lower":
          if (isTeacher || !fromTeacher(sender)) return;
          if (msg.user === null || msg.user === me.id.toLowerCase()) { myHandRef.current = false; setMyHand(false); }
          return;
        case "react":
          if ((!fromStudent(sender) && !fromTeacher(sender)) || !reactLimit.allow(sender.userId)) return;
          addReaction(msg.emoji, senderName(sender));
          return;
      }
    };

    const handle = joinSignal(`screen:${lessonId}`, "class", onMessage, () => {
      if (isTeacher) {
        send({ type: "state", state: stateRef.current, now: Date.now() });
        send({ type: "hands?" });
      } else {
        send({ type: "sync" });
        if (myHandRef.current) send({ type: "hand", up: true });
      }
    }, { id: me.id, role: me.role, name: me.name });
    signalRef.current = handle;
    return () => { signalRef.current = null; handle?.leave(); };
  }, [shared, lessonId, isTeacher, teacherId, me.id, me.role, me.name, studentIds, nameOf, send, addReaction]);

  // Students who open the page late get the saved state again (the teacher may be offline).
  useEffect(() => {
    if (!shared || isTeacher) return;
    const supabase = createClient();
    if (!supabase) return;
    let cancelled = false;
    void supabase.from("lesson_live").select("*").eq("lesson_id", lessonId).maybeSingle().then(({ data }) => {
      if (cancelled || !data || offsetRef.current !== 0) return;
      const s = sanitizeState(data, lessonId);
      stateRef.current = s;
      setState(s);
    });
    return () => { cancelled = true; };
  }, [shared, isTeacher, lessonId]);

  // ---------- poll ----------

  const pollId = state.poll?.id ?? null;
  const current = pollData.id === pollId ? pollData : null;
  const answers = useMemo(() => current?.answers ?? new Map<string, number>(), [current]);
  const myAnswer = current?.mine ?? null;
  const answerError = current?.error ?? false;
  useEffect(() => {
    if (!shared || !pollId) return;
    const supabase = createClient();
    if (!supabase) return;
    let cancelled = false;
    void supabase.from("lesson_poll_answers").select("user_id, choice").eq("poll_id", pollId).then(({ data }) => {
      if (cancelled || !data) return;
      setPollData(d => {
        const base = d.id === pollId ? d : { id: pollId, answers: new Map<string, number>(), mine: null, error: false };
        const merged = new Map(base.answers);
        for (const r of data) if (!merged.has(r.user_id)) merged.set(r.user_id, r.choice);
        return { ...base, answers: isTeacher ? merged : base.answers, mine: isTeacher ? base.mine : base.mine ?? data.find(r => r.user_id === me.id)?.choice ?? null };
      });
    });
    return () => { cancelled = true; };
  }, [shared, pollId, isTeacher, me.id]);

  // Results shown to the students follow the answers.
  const reveal = !!state.poll?.reveal;
  useEffect(() => {
    if (!isTeacher || !reveal) return;
    const t = setTimeout(() => update(s => {
      if (!s.poll) return s;
      const counts = countAnswers(answers, s.poll.options.length);
      return s.poll.counts && s.poll.counts.join() === counts.join() ? s : { ...s, poll: { ...s.poll, counts } };
    }), 300);
    return () => clearTimeout(t);
  }, [isTeacher, reveal, answers, update]);

  const answer = useCallback((choice: number) => {
    const poll = stateRef.current.poll;
    if (isTeacher || !poll?.open) return;
    setPollData(d => ({ ...(d.id === poll.id ? d : { id: poll.id, answers: new Map<string, number>() }), mine: choice, error: false }));
    if (!shared) return;
    const supabase = createClient();
    if (!supabase) return;
    void supabase.from("lesson_poll_answers")
      .upsert({ poll_id: poll.id, lesson_id: lessonId, user_id: me.id, choice, updated_at: new Date().toISOString() }, { onConflict: "poll_id,user_id" })
      .then(({ error }) => {
        if (error) { setPollData(d => (d.id === poll.id ? { ...d, error: true } : d)); return; }
        send({ type: "answer", pollId: poll.id, choice });
      });
  }, [isTeacher, shared, lessonId, me.id, send]);

  // ---------- hands and reactions ----------

  const setHand = useCallback((up: boolean) => {
    if (isTeacher) return;
    myHandRef.current = up;
    setMyHand(up);
    send({ type: "hand", up });
  }, [isTeacher, send]);

  const lower = useCallback((userId: string | null) => {
    if (!isTeacher) return;
    setHands(list => (userId ? list.filter(h => h.userId !== userId) : []));
    send({ type: "lower", user: userId });
  }, [isTeacher, send]);

  const react = useCallback((emoji: Reaction) => {
    addReaction(emoji, me.name);
    send({ type: "react", emoji });
  }, [addReaction, me.name, send]);

  // ---------- rooms ----------

  const myRoom = roomOf(state.groups, me.id, teacherId);
  const inMyRoom = useCallback((userId: string) => roomOf(stateRef.current.groups, userId, teacherId) === roomOf(stateRef.current.groups, me.id, teacherId), [teacherId, me.id]);

  const now = useCallback(() => Date.now() - offsetRef.current, []);

  const value = useMemo<LessonLiveValue>(() => ({
    lessonId, live, ready, isTeacher, me, teacherId, students, state, now, update, saveError,
    answers, myAnswer, answer, answerError, hands, myHand, setHand, lower, reactions, react, myRoom, inMyRoom, nameOf
  }), [lessonId, live, ready, isTeacher, me, teacherId, students, state, now, update, saveError, answers, myAnswer, answer, answerError, hands, myHand, setHand, lower, reactions, react, myRoom, inMyRoom, nameOf]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
