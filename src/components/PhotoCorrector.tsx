"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { Check, Download, Eraser, Highlighter, Loader2, PenLine, Save, Type, Undo2, X } from "lucide-react";
import { loadClient } from "@/lib/supabase/lazy";
import { FILES_BUCKET, storageName } from "@/lib/files";
import { newId } from "@/lib/board/model";
import { saveHomeworkCorrection } from "@/lib/actions/corrections";
import { useT } from "@/lib/i18n/client";

export interface CorrectablePhoto {
  /** Path of the photo to draw on (the student's photo, or an earlier corrected copy). */
  path: string;
  name: string;
  url: string;
  corrected?: boolean;
}

type Tool = "pen" | "marker" | "text" | "check" | "cross";
type Op =
  | { kind: "line"; color: string; width: number; alpha: number; pts: Array<[number, number]> }
  | { kind: "text"; color: string; size: number; x: number; y: number; text: string }
  | { kind: "stamp"; mark: "check" | "cross"; color: string; size: number; x: number; y: number };

const COLORS = ["#e53935", "#1b8a5a", "#2f6fe0", "#f08c00"];
const SIZES = [1, 2, 3.5];
/** The saved picture is at most this many pixels on its longest side. */
const MAX_SIDE = 2200;

function drawOp(ctx: CanvasRenderingContext2D, op: Op) {
  ctx.save();
  if (op.kind === "line") {
    ctx.globalAlpha = op.alpha;
    ctx.strokeStyle = op.color;
    ctx.lineWidth = op.width;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    op.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    if (op.pts.length === 1) ctx.lineTo(op.pts[0][0] + 0.1, op.pts[0][1]);
    ctx.stroke();
  } else if (op.kind === "text") {
    ctx.fillStyle = op.color;
    ctx.font = `700 ${op.size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
    ctx.textBaseline = "middle";
    op.text.split("\n").forEach((line, i) => ctx.fillText(line, op.x, op.y + i * op.size * 1.2));
  } else {
    const s = op.size;
    ctx.strokeStyle = op.color;
    ctx.lineWidth = s * 0.16;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    if (op.mark === "check") {
      ctx.moveTo(op.x - s * 0.45, op.y);
      ctx.lineTo(op.x - s * 0.1, op.y + s * 0.38);
      ctx.lineTo(op.x + s * 0.5, op.y - s * 0.42);
    } else {
      ctx.moveTo(op.x - s * 0.4, op.y - s * 0.4);
      ctx.lineTo(op.x + s * 0.4, op.y + s * 0.4);
      ctx.moveTo(op.x + s * 0.4, op.y - s * 0.4);
      ctx.lineTo(op.x - s * 0.4, op.y + s * 0.4);
    }
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * "Corectează pe poză": the teacher draws on a photo of handwritten homework (pen, marker, text,
 * ✓ and ✗), and the corrected copy is saved next to the homework for the student and parents.
 * Works with a mouse, a finger or a stylus.
 */
export function PhotoCorrector({ homeworkId, photos, folder, demo = false }: { homeworkId: string; photos: CorrectablePhoto[]; folder: string | null; demo?: boolean }) {
  const t = useT();
  const [open, setOpen] = useState<CorrectablePhoto | null>(null);
  if (!photos.length) return null;
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {photos.map(p => (
          <button key={p.path} type="button" onClick={() => setOpen(p)}
            className="group relative flex cursor-pointer items-center gap-2 rounded-xl bg-tint py-1.5 pl-1.5 pr-3 text-[12px] font-bold text-primary-2 hover:brightness-95">
            {/* eslint-disable-next-line @next/next/no-img-element -- signed Storage URL */}
            <img src={p.url} alt="" className="h-9 w-9 rounded-lg object-cover" />
            <PenLine className="h-3.5 w-3.5" />
            {p.corrected ? t("Continuă corectura") : t("Corectează pe poză")}
          </button>
        ))}
      </div>
      {/* A portal: cards and panels use transforms, which would trap a fixed full-screen layer. */}
      {open && createPortal(<Editor key={open.path} photo={open} homeworkId={homeworkId} folder={folder} demo={demo} onClose={() => setOpen(null)} />, document.body)}
    </>
  );
}

function Editor({ photo, homeworkId, folder, demo, onClose }: { photo: CorrectablePhoto; homeworkId: string; folder: string | null; demo: boolean; onClose: () => void }) {
  const t = useT();
  const router = useRouter();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const opsRef = useRef<Op[]>([]);
  const liveRef = useRef<Op | null>(null);
  const [count, setCount] = useState(0);
  const [tool, setTool] = useState<Tool>("pen");
  const [color, setColor] = useState(COLORS[0]);
  const [size, setSize] = useState(1);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [typing, setTyping] = useState<{ x: number; y: number; left: number; top: number } | null>(null);
  const [text, setText] = useState("");
  // One "unit" is 1/1000 of the picture's longer side, so marks look the same on any photo size.
  const unit = useRef(1);

  const redraw = useCallback(() => {
    const c = canvasRef.current, img = imgRef.current;
    if (!c || !img) return;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0, c.width, c.height);
    for (const op of opsRef.current) drawOp(ctx, op);
    if (liveRef.current) drawOp(ctx, liveRef.current);
  }, []);

  useEffect(() => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const c = canvasRef.current;
      if (!c) return;
      const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
      c.width = Math.max(1, Math.round(img.naturalWidth * scale));
      c.height = Math.max(1, Math.round(img.naturalHeight * scale));
      unit.current = Math.max(c.width, c.height) / 1000;
      imgRef.current = img;
      setState("ready");
      redraw();
    };
    img.onerror = () => setState("error");
    img.src = photo.url;
  }, [photo.url, redraw]);

  const undo = useCallback(() => { opsRef.current.pop(); setCount(opsRef.current.length); redraw(); }, [redraw]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typing) return;
      if (e.key === "Escape") onClose();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); undo(); }
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [onClose, undo, typing]);

  const point = (e: React.PointerEvent): [number, number] => {
    const c = canvasRef.current!;
    const r = c.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height];
  };

  const push = (op: Op) => { opsRef.current.push(op); setCount(opsRef.current.length); redraw(); };

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (state !== "ready" || busy) return;
    const [x, y] = point(e);
    const u = unit.current;
    if (tool === "check" || tool === "cross") { push({ kind: "stamp", mark: tool, color, size: 46 * u * size, x, y }); return; }
    if (tool === "text") {
      // A box already open is saved by its own blur; the next tap opens a new one.
      if (typing) return;
      // Keep the browser from moving focus to the page, which would close the new text box at once.
      e.preventDefault();
      const r = e.currentTarget.getBoundingClientRect();
      setText("");
      setTyping({ x, y, left: e.clientX - r.left, top: e.clientY - r.top });
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    liveRef.current = tool === "marker"
      ? { kind: "line", color, width: 22 * u * size, alpha: 0.32, pts: [[x, y]] }
      : { kind: "line", color, width: 4 * u * size, alpha: 1, pts: [[x, y]] };
    redraw();
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const live = liveRef.current;
    if (!live || live.kind !== "line") return;
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [e.nativeEvent];
    for (const ev of events) {
      const c = canvasRef.current!;
      const r = c.getBoundingClientRect();
      live.pts.push([((ev.clientX - r.left) / r.width) * c.width, ((ev.clientY - r.top) / r.height) * c.height]);
    }
    redraw();
  };
  const onUp = () => {
    if (liveRef.current) { opsRef.current.push(liveRef.current); liveRef.current = null; setCount(opsRef.current.length); redraw(); }
  };

  const commitText = () => {
    if (typing && text.trim()) push({ kind: "text", color, size: 30 * unit.current * size, x: typing.x, y: typing.y, text: text.trim().slice(0, 200) });
    setTyping(null);
    setText("");
  };

  const blob = () => new Promise<Blob | null>(resolve => canvasRef.current!.toBlob(resolve, "image/jpeg", 0.9));

  const download = async () => {
    const b = await blob();
    if (!b) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(b);
    a.download = `corectat-${photo.name.replace(/\.[^.]+$/, "")}.jpg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  const save = async () => {
    if (typing) commitText();
    setMessage("");
    const supabase = await loadClient();
    if (demo || !supabase || !folder) { setMessage(t("Mod demonstrativ: corectura nu se salvează. O poți descărca.")); return; }
    setBusy(true);
    try {
      const b = await blob();
      if (!b) throw new Error("blob");
      const name = `corectat-${photo.name.replace(/\.[^.]+$/, "")}.jpg`;
      const path = `${folder}/${storageName(name, newId())}`;
      const { error } = await supabase.storage.from(FILES_BUCKET).upload(path, b, { contentType: "image/jpeg", upsert: false });
      if (error) throw error;
      const err = await saveHomeworkCorrection(homeworkId, photo.path, { path, name, size: b.size, type: "image/jpeg" });
      if (err) { setMessage(t(err)); await supabase.storage.from(FILES_BUCKET).remove([path]); return; }
      router.refresh();
      onClose();
    } catch {
      setMessage(t("Nu am putut salva corectura. Încearcă din nou."));
    } finally {
      setBusy(false);
    }
  };

  const tools: Array<{ key: Tool; label: string; icon: React.ReactNode }> = [
    { key: "pen", label: t("Pix"), icon: <PenLine className="h-4 w-4" /> },
    { key: "marker", label: t("Marker"), icon: <Highlighter className="h-4 w-4" /> },
    { key: "text", label: t("Text"), icon: <Type className="h-4 w-4" /> },
    { key: "check", label: t("Corect"), icon: <Check className="h-4 w-4" /> },
    { key: "cross", label: t("Greșit"), icon: <X className="h-4 w-4" /> }
  ];
  const btn = "grid h-10 min-w-10 shrink-0 cursor-pointer place-items-center rounded-xl px-2 text-[12px] font-bold";

  return (
    <div role="dialog" aria-modal="true" aria-label={t("Corectează pe poză")} className="fixed inset-0 z-[90] flex flex-col bg-[#14121a] text-white">
      <div className="tf-scroll flex shrink-0 items-center gap-1.5 overflow-x-auto border-b border-white/10 px-3 py-2">
        {tools.map(x => (
          <button key={x.key} type="button" onClick={() => setTool(x.key)} aria-pressed={tool === x.key} title={x.label}
            className={`${btn} gap-1 ${tool === x.key ? "bg-white text-[#14121a]" : "bg-white/10 hover:bg-white/20"} sm:flex sm:px-3`}>
            {x.icon}<span className="hidden sm:inline">{x.label}</span>
          </button>
        ))}
        <span className="mx-1 h-6 w-px shrink-0 bg-white/15" />
        {COLORS.map(c => (
          <button key={c} type="button" onClick={() => setColor(c)} aria-label={t("Culoare")} aria-pressed={color === c}
            className={`h-8 w-8 shrink-0 cursor-pointer rounded-full border-2 ${color === c ? "border-white" : "border-transparent"}`} style={{ background: c }} />
        ))}
        <span className="mx-1 h-6 w-px shrink-0 bg-white/15" />
        {SIZES.map((s, i) => (
          <button key={s} type="button" onClick={() => setSize(s)} aria-label={t("Grosime {n}", { n: i + 1 })} aria-pressed={size === s}
            className={`${btn} ${size === s ? "bg-white/25" : "bg-white/10 hover:bg-white/20"}`}>
            <span className="block rounded-full bg-white" style={{ width: 4 + i * 4, height: 4 + i * 4 }} />
          </button>
        ))}
      </div>
      {message && <p role="alert" className="shrink-0 bg-[#fff4e0] px-4 py-2 text-center text-[12px] font-semibold text-[#7a5410]">{message}</p>}
      <div className="relative grid min-h-0 flex-1 place-items-center overflow-auto p-3">
        {state === "loading" && <Loader2 className="h-8 w-8 animate-spin text-white/70" />}
        {state === "error" && <p className="max-w-sm text-center text-[13px] text-white/80">{t("Poza nu se poate deschide aici. Dacă e în format HEIC (iPhone), cere elevului să o trimită ca JPG.")}</p>}
        <div className={`relative ${state === "ready" ? "" : "hidden"}`}>
          <canvas ref={canvasRef} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
            className={`block max-h-[calc(100dvh-140px)] max-w-full touch-none select-none rounded-lg shadow-2xl ${tool === "text" ? "cursor-text" : "cursor-crosshair"}`} />
          {typing && (
            <textarea autoFocus value={text} onChange={e => setText(e.target.value)} rows={1}
              onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); commitText(); } if (e.key === "Escape") { setTyping(null); setText(""); } }}
              onBlur={commitText} placeholder={t("Scrie și apasă Enter")}
              style={{ left: typing.left, top: typing.top - 16, color }}
              className="absolute z-10 w-56 resize-none rounded-lg border-2 border-white/70 bg-white/90 px-2 py-1 text-[15px] font-bold shadow-lg outline-none" />
          )}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5 border-t border-white/10 px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <p className="mr-auto hidden text-[11px] text-white/50 md:block">{t("Desenează cu degetul, creionul sau mouse-ul. Elevul vede poza corectată la temă.")}</p>
        <button type="button" onClick={undo} disabled={!count} title={t("Anulează (Ctrl+Z)")} className={`${btn} bg-white/10 hover:bg-white/20 disabled:opacity-40`}><Undo2 className="h-4 w-4" /></button>
        <button type="button" onClick={() => { opsRef.current = []; setCount(0); redraw(); }} disabled={!count} title={t("Șterge tot")} className={`${btn} bg-white/10 hover:bg-white/20 disabled:opacity-40`}><Eraser className="h-4 w-4" /></button>
        <button type="button" onClick={download} disabled={state !== "ready"} title={t("Descarcă")} className={`${btn} bg-white/10 hover:bg-white/20 disabled:opacity-40`}><Download className="h-4 w-4" /></button>
        <button type="button" onClick={save} disabled={state !== "ready" || busy || !count}
          className="ml-auto flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-primary md:ml-0 px-4 text-[12px] font-extrabold text-white hover:bg-primary-2 disabled:opacity-50">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} {t("Salvează corectura")}
        </button>
        <button type="button" onClick={onClose} aria-label={t("Închide")} className={`${btn} bg-white/10 hover:bg-white/20`}><X className="h-4 w-4" /></button>
      </div>
    </div>
  );
}
