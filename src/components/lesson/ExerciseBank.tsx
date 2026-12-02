"use client";

import { useEffect, useMemo, useState } from "react";
import { BookOpenCheck, Check, Loader2, Pencil, Plus, Presentation, Search, Trash2, X } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import type { T } from "@/lib/i18n/core";
import { createClient } from "@/lib/supabase/client";
import { boardBridge } from "@/lib/board/bridge";
import { newId } from "@/lib/board/model";
import { wrapText } from "@/lib/lesson/live";
import { COLORS } from "@/components/board/WhiteboardParts";

export interface Exercise { id: string; topic: string; title: string | null; body: string; answer: string | null; used_count: number }

/** Demo mode (no Supabase): a few examples, kept only on this page. */
const demoItems = (t: T): Exercise[] => [
  { id: "demo-1", topic: t("Ecuații"), title: t("Ecuație de gradul I"), body: t("Rezolvă: 3x + 7 = 22"), answer: "x = 5", used_count: 3 },
  { id: "demo-2", topic: t("Ecuații"), title: t("Sistem"), body: t("Rezolvă sistemul:\nx + y = 10\nx - y = 2"), answer: "x = 6, y = 4", used_count: 1 },
  { id: "demo-3", topic: t("Fracții"), title: null, body: t("Calculează: 2/3 + 3/4 și scrie rezultatul ca fracție ireductibilă."), answer: "17/12", used_count: 0 }
];

const WIDTH = 70;
const CHUNK = 280;

/**
 * The teacher's exercise bank (migration 0038), by topic. In a lesson (`lessonId`), every exercise
 * goes on the whiteboard with one click; on the library page it is only managed.
 */
export function ExerciseBank({ lessonId, live }: { lessonId?: string; live: boolean }) {
  const t = useT();
  const [items, setItems] = useState<Exercise[] | null>(() => (live ? null : demoItems(t)));
  const [ready, setReady] = useState(true);
  const [topic, setTopic] = useState<string>("");
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Partial<Exercise> | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!live) return;
    const supabase = createClient();
    if (!supabase) return;
    let cancelled = false;
    void supabase.from("exercises").select("id, topic, title, body, answer, used_count").order("topic").order("created_at", { ascending: false }).limit(1000)
      .then(({ data, error: e }) => {
        if (cancelled) return;
        if (e) { setReady(false); setItems([]); return; }
        setItems((data as Exercise[]) ?? []);
      });
    return () => { cancelled = true; };
  }, [live]);

  const topics = useMemo(() => [...new Set((items ?? []).map(i => i.topic))].sort((a, b) => a.localeCompare(b)), [items]);
  const shown = (items ?? []).filter(i => (!topic || i.topic === topic) && (!query.trim() || `${i.title ?? ""} ${i.body} ${i.topic}`.toLowerCase().includes(query.trim().toLowerCase())));

  const flash = (text: string) => { setNote(text); setTimeout(() => setNote(n => (n === text ? "" : n)), 2500); };

  const toBoard = (ex: Exercise, withAnswer = false) => {
    const bridge = lessonId ? boardBridge(lessonId) : null;
    if (!bridge) { setError(t("Tabla nu este pregătită încă.")); return; }
    const blocks: { text: string; color?: string; size?: number }[] = [];
    if (ex.title) blocks.push({ text: wrapText(ex.title, WIDTH - 10, CHUNK)[0] ?? ex.title, color: COLORS[1].value, size: 7 });
    for (const chunk of wrapText(ex.body, WIDTH, CHUNK)) blocks.push({ text: chunk });
    if (withAnswer && ex.answer) for (const chunk of wrapText(`${t("Răspuns")}: ${ex.answer}`, WIDTH, CHUNK)) blocks.push({ text: chunk, color: COLORS[3].value });
    if (!bridge.insertText(blocks)) { setError(t("Tabla nu este pregătită încă.")); return; }
    setError("");
    flash(t("Pus pe tablă: {title}", { title: ex.title || ex.topic }));
    setItems(list => list?.map(i => (i.id === ex.id ? { ...i, used_count: i.used_count + 1 } : i)) ?? list);
    const supabase = live ? createClient() : null;
    if (supabase) void supabase.from("exercises").update({ used_count: ex.used_count + 1 }).eq("id", ex.id).then(() => {});
  };

  const save = async () => {
    if (!editing) return;
    const row = { topic: (editing.topic ?? "").trim().slice(0, 80), title: (editing.title ?? "").trim().slice(0, 160) || null, body: (editing.body ?? "").trim().slice(0, 2000), answer: (editing.answer ?? "").trim().slice(0, 1000) || null };
    if (!row.topic || !row.body) { setError(t("Scrie tema și textul exercițiului.")); return; }
    setError("");
    if (!live) {
      setItems(list => {
        const l = list ?? [];
        return editing.id ? l.map(i => (i.id === editing.id ? { ...i, ...row } : i)) : [{ id: newId(), used_count: 0, ...row }, ...l];
      });
      setEditing(null);
      return;
    }
    const supabase = createClient();
    if (!supabase) return;
    setBusy(true);
    const res = editing.id
      ? await supabase.from("exercises").update(row).eq("id", editing.id).select("id, topic, title, body, answer, used_count").single()
      : await supabase.from("exercises").insert(row).select("id, topic, title, body, answer, used_count").single();
    setBusy(false);
    if (res.error || !res.data) { setError(t("Nu am putut salva exercițiul.")); return; }
    const saved = res.data as Exercise;
    setItems(list => (editing.id ? (list ?? []).map(i => (i.id === saved.id ? saved : i)) : [saved, ...(list ?? [])]));
    setTopic(saved.topic);
    setEditing(null);
  };

  const remove = async (ex: Exercise) => {
    if (!window.confirm(t("Ștergi exercițiul?"))) return;
    if (live) {
      const supabase = createClient();
      if (!supabase) return;
      const { error: e } = await supabase.from("exercises").delete().eq("id", ex.id);
      if (e) { setError(t("Nu am putut șterge exercițiul.")); return; }
    }
    setItems(list => list?.filter(i => i.id !== ex.id) ?? list);
  };

  if (!ready) {
    return <p className="rounded-[14px] border border-dashed border-[#f0c46b] bg-[#fff8e8] px-3 py-2 text-[12px] text-[#7a5208]">{t("Banca de exerciții apare după migrarea")} <code>supabase/migrations/0038_lesson_tools.sql</code>.</p>;
  }

  return (
    <div className="space-y-3" data-testid="exercise-bank">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-[180px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder={t("Caută exerciții")} aria-label={t("Caută exerciții")} className="tf-input w-full !py-1.5 !pl-8 text-[13px]" />
        </label>
        <button type="button" onClick={() => setEditing({ topic: topic || topics[0] || "", title: "", body: "", answer: "" })} className="tf-btn !py-1.5 text-[12px]" data-testid="exercise-new">
          <Plus className="h-3.5 w-3.5" /> {t("Exercițiu nou")}
        </button>
      </div>
      {topics.length > 0 && (
        <div className="tf-scroll flex gap-1.5 overflow-x-auto pb-0.5">
          <button type="button" onClick={() => setTopic("")} className={`shrink-0 cursor-pointer rounded-full px-3 py-1 text-[12px] font-bold ${!topic ? "tf-chip-on" : "bg-soft hover:bg-tint"}`}>{t("Toate")} · {items?.length ?? 0}</button>
          {topics.map(tp => (
            <button key={tp} type="button" onClick={() => setTopic(tp === topic ? "" : tp)} className={`shrink-0 cursor-pointer rounded-full px-3 py-1 text-[12px] font-bold ${topic === tp ? "tf-chip-on" : "bg-soft hover:bg-tint"}`}>
              {tp} · {(items ?? []).filter(i => i.topic === tp).length}
            </button>
          ))}
        </div>
      )}

      {editing && (
        <div className="space-y-2 rounded-2xl bg-soft p-3" data-testid="exercise-form">
          <div className="grid gap-2 sm:grid-cols-2">
            <input value={editing.topic ?? ""} onChange={e => setEditing({ ...editing, topic: e.target.value })} list="tf-exercise-topics" maxLength={80}
              placeholder={t("Tema (ex.: Ecuații)")} aria-label={t("Tema")} className="tf-input !py-1.5 text-[13px]" />
            <datalist id="tf-exercise-topics">{topics.map(tp => <option key={tp} value={tp} />)}</datalist>
            <input value={editing.title ?? ""} onChange={e => setEditing({ ...editing, title: e.target.value })} maxLength={160}
              placeholder={t("Titlu (opțional)")} aria-label={t("Titlu")} className="tf-input !py-1.5 text-[13px]" />
          </div>
          <textarea value={editing.body ?? ""} onChange={e => setEditing({ ...editing, body: e.target.value })} maxLength={2000} rows={4}
            placeholder={t("Textul exercițiului, așa cum apare pe tablă")} aria-label={t("Textul exercițiului")} className="tf-input w-full text-[13px]" />
          <input value={editing.answer ?? ""} onChange={e => setEditing({ ...editing, answer: e.target.value })} maxLength={1000}
            placeholder={t("Răspunsul (îl vezi doar tu; opțional)")} aria-label={t("Răspuns")} className="tf-input w-full !py-1.5 text-[13px]" />
          <div className="flex gap-2">
            <button type="button" onClick={() => { void save(); }} disabled={busy} className="tf-btn !py-1.5 text-[12px]" data-testid="exercise-save">
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />} {t("Salvează")}
            </button>
            <button type="button" onClick={() => setEditing(null)} className="tf-btn-ghost !py-1.5 text-[12px]"><X className="h-3.5 w-3.5" /> {t("Renunță")}</button>
          </div>
        </div>
      )}

      {error && <p role="alert" className="text-[12px] font-semibold text-[#c03a3a]">{error}</p>}
      {note && <p role="status" className="text-[12px] font-bold text-primary-2" data-testid="exercise-note">{note}</p>}

      {items === null && <p className="flex items-center gap-2 text-[12px] text-muted"><Loader2 className="h-3.5 w-3.5 animate-spin" /> {t("Se încarcă…")}</p>}
      {items !== null && items.length === 0 && !editing && (
        <div className="flex items-start gap-3 rounded-2xl bg-soft p-4">
          <BookOpenCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary-2" />
          <p className="text-[12px] text-muted">{t("Salvează aici exercițiile pe care le dai des, pe teme. În lecție le pui pe tablă dintr-un clic, cu sau fără răspuns.")}</p>
        </div>
      )}
      <div className="grid gap-2 md:grid-cols-2">
        {shown.map(ex => (
          <div key={ex.id} className="flex flex-col rounded-2xl border border-line/70 bg-white p-3" data-testid="exercise-item">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-wide text-muted">{ex.topic}{ex.used_count ? ` · ${t.n("folosit o dată|folosit de {n} ori|folosit de {n} de ori", ex.used_count)}` : ""}</p>
                {ex.title && <p className="truncate text-[13px] font-extrabold">{ex.title}</p>}
              </div>
              <div className="flex shrink-0">
                <button type="button" onClick={() => setEditing(ex)} aria-label={t("Editează")} title={t("Editează")} className="grid h-7 w-7 cursor-pointer place-items-center rounded-lg text-muted hover:bg-soft hover:text-ink"><Pencil className="h-3.5 w-3.5" /></button>
                <button type="button" onClick={() => { void remove(ex); }} aria-label={t("Șterge")} title={t("Șterge")} className="grid h-7 w-7 cursor-pointer place-items-center rounded-lg text-muted hover:bg-soft hover:text-[#c03a3a]"><Trash2 className="h-3.5 w-3.5" /></button>
              </div>
            </div>
            <p className="mt-1 line-clamp-4 whitespace-pre-line text-[12px] text-ink/85">{ex.body}</p>
            {ex.answer && <p className="mt-1 line-clamp-2 text-[11px] text-muted">{t("Răspuns")}: {ex.answer}</p>}
            {lessonId && (
              <div className="mt-auto flex flex-wrap gap-1.5 pt-2">
                <button type="button" onClick={() => toBoard(ex)} className="flex cursor-pointer items-center gap-1 rounded-lg bg-tint px-2.5 py-1.5 text-[11px] font-bold text-primary-2 hover:bg-[#f1d6e8]" data-testid="exercise-to-board">
                  <Presentation className="h-3.5 w-3.5" /> {t("Pune pe tablă")}
                </button>
                {ex.answer && <button type="button" onClick={() => toBoard(ex, true)} className="cursor-pointer rounded-lg bg-soft px-2.5 py-1.5 text-[11px] font-bold hover:bg-tint">{t("cu răspuns")}</button>}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
