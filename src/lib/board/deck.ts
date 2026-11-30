import { IMAGE_SRC_RE, sanitizeBoard, type Stroke } from "./model";

// Presentation mode: PDF pages turned into pictures and shown under the drawings, one at a time.
// Drawings belong to a slide; the board as it was before the presentation is kept and comes back
// when the presentation ends. Every client runs the same transitions on its own (already synced)
// strokes, so the live channel only says "open", "go to page N" or "close".

export const MAX_SLIDES = 60;

export interface DeckMeta { id: string; name: string; srcs: string[] }
export interface Deck extends DeckMeta {
  page: number;
  /** Drawings of the slides that are not on screen, by page index. */
  pages: Record<string, Stroke[]>;
  /** The ordinary board, put away while the presentation runs. */
  board: Stroke[];
}

export type DeckEvent = { type: "deck"; deck: DeckMeta | null } | { type: "slide"; page: number };

export function sanitizeDeckMeta(raw: unknown): DeckMeta | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Record<string, unknown>;
  if (typeof d.id !== "string" || !d.id || d.id.length > 64) return null;
  if (!Array.isArray(d.srcs)) return null;
  const srcs = d.srcs.filter((x): x is string => typeof x === "string" && IMAGE_SRC_RE.test(x)).slice(0, MAX_SLIDES);
  if (!srcs.length) return null;
  return { id: d.id, name: typeof d.name === "string" ? d.name.slice(0, 120) : "", srcs };
}

/** The deck saved with the board (lesson_boards.data.deck), or null. */
export function sanitizeDeck(raw: unknown): Deck | null {
  const meta = sanitizeDeckMeta(raw);
  if (!meta) return null;
  const d = raw as Record<string, unknown>;
  const page = typeof d.page === "number" && Number.isInteger(d.page) ? Math.min(Math.max(d.page, 0), meta.srcs.length - 1) : 0;
  const pages: Record<string, Stroke[]> = {};
  if (d.pages && typeof d.pages === "object") {
    for (const [k, v] of Object.entries(d.pages as Record<string, unknown>)) {
      const i = Number(k);
      if (Number.isInteger(i) && i >= 0 && i < meta.srcs.length && i !== page) pages[String(i)] = sanitizeBoard({ strokes: v });
    }
  }
  return { ...meta, page, pages, board: sanitizeBoard({ strokes: d.board }) };
}

export function sanitizeDeckEvent(raw: unknown): DeckEvent | null {
  if (!raw || typeof raw !== "object") return null;
  const e = raw as Record<string, unknown>;
  if (e.type === "slide") return typeof e.page === "number" && Number.isInteger(e.page) && e.page >= 0 && e.page < MAX_SLIDES ? { type: "slide", page: e.page } : null;
  if (e.type === "deck") {
    if (e.deck === null) return { type: "deck", deck: null };
    const deck = sanitizeDeckMeta(e.deck);
    return deck ? { type: "deck", deck } : null;
  }
  return null;
}

/** Applies a presentation event to the deck and the strokes on screen (pure). */
export function applyDeckEvent(deck: Deck | null, strokes: Stroke[], ev: DeckEvent): { deck: Deck | null; strokes: Stroke[] } {
  if (ev.type === "deck") {
    if (ev.deck === null) return deck ? { deck: null, strokes: deck.board } : { deck, strokes };
    // Opening a deck while another runs keeps the board saved by the first one.
    if (deck?.id === ev.deck.id) return { deck, strokes };
    return { deck: { ...ev.deck, page: 0, pages: {}, board: deck ? deck.board : strokes }, strokes: [] };
  }
  if (!deck) return { deck, strokes };
  const page = Math.min(Math.max(ev.page, 0), deck.srcs.length - 1);
  if (page === deck.page) return { deck, strokes };
  const pages = { ...deck.pages, [String(deck.page)]: strokes };
  const next = pages[String(page)] ?? [];
  delete pages[String(page)];
  return { deck: { ...deck, page, pages }, strokes: next };
}

/** Where a slide of `w`×`h` pixels sits on the board: fitted, centred. */
export function slideRect(w: number, h: number, boardW: number, boardH: number) {
  const k = Math.min(boardW / Math.max(1, w), boardH / Math.max(1, h));
  const sw = w * k, sh = h * k;
  return { x: (boardW - sw) / 2, y: (boardH - sh) / 2, w: sw, h: sh };
}

// ---- Laser pointer: a short-lived trail, never saved ----

export const LASER_TTL = 700;
export interface LaserPoint { x: number; y: number; at: number }

export function sanitizeLaser(raw: unknown): { by: string; x: number | null; y: number | null } | null {
  if (!raw || typeof raw !== "object") return null;
  const l = raw as Record<string, unknown>;
  if (typeof l.by !== "string" || !l.by) return null;
  if (l.x === null) return { by: l.by.slice(0, 64), x: null, y: null };
  if (typeof l.x !== "number" || typeof l.y !== "number" || !Number.isFinite(l.x) || !Number.isFinite(l.y)) return null;
  return { by: l.by.slice(0, 64), x: Math.round(Math.min(Math.max(l.x, 0), 1600)), y: Math.round(Math.min(Math.max(l.y, 0), 1000)) };
}

/** Keeps the trail points younger than the time to live. */
export const freshTrail = (trail: LaserPoint[], now: number) => trail.filter(p => now - p.at < LASER_TTL).slice(-40);
