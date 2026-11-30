import { describe, expect, it } from "vitest";
import { applyDeckEvent, freshTrail, LASER_TTL, sanitizeDeck, sanitizeDeckEvent, sanitizeLaser, slideRect } from "@/lib/board/deck";
import type { Stroke } from "@/lib/board/model";

const line = (id: string): Stroke => ({ id, tool: "pen", color: "#000000", size: 4, points: [1, 1, 20, 20] });
const meta = { id: "d1", name: "Lecția 3", srcs: ["lesson/11111111-2222-3333-4444-555555555555/a.jpg", "lesson/11111111-2222-3333-4444-555555555555/b.jpg", "lesson/11111111-2222-3333-4444-555555555555/c.jpg"] };

describe("presentation deck", () => {
  it("puts the board away while presenting and brings it back on close", () => {
    const board = [line("b")];
    let r = applyDeckEvent(null, board, { type: "deck", deck: meta });
    expect(r.strokes).toEqual([]);
    expect(r.deck).toMatchObject({ page: 0, board });
    r = applyDeckEvent(r.deck, [line("s1")], { type: "slide", page: 2 });
    expect(r.deck?.page).toBe(2);
    expect(r.strokes).toEqual([]);
    r = applyDeckEvent(r.deck, [line("s3")], { type: "slide", page: 0 });
    expect(r.strokes.map(s => s.id)).toEqual(["s1"]);
    expect(r.deck?.pages["2"]?.map(s => s.id)).toEqual(["s3"]);
    r = applyDeckEvent(r.deck, r.strokes, { type: "deck", deck: null });
    expect(r.deck).toBeNull();
    expect(r.strokes).toEqual(board);
  });

  it("ignores repeated and out-of-range events", () => {
    const open = applyDeckEvent(null, [], { type: "deck", deck: meta });
    expect(applyDeckEvent(open.deck, open.strokes, { type: "deck", deck: meta }).deck).toBe(open.deck);
    expect(applyDeckEvent(open.deck, open.strokes, { type: "slide", page: 99 }).deck?.page).toBe(2);
    expect(applyDeckEvent(null, [line("x")], { type: "slide", page: 1 }).strokes).toHaveLength(1);
  });

  it("sanitizes saved decks and live events", () => {
    expect(sanitizeDeck({ ...meta, srcs: ["javascript:alert(1)"] })).toBeNull();
    const d = sanitizeDeck({ ...meta, page: 7, pages: { "1": [line("p")], "9": [line("q")] } });
    expect(d?.page).toBe(2);
    expect(Object.keys(d!.pages)).toEqual(["1"]);
    expect(sanitizeDeckEvent({ type: "slide", page: -1 })).toBeNull();
    expect(sanitizeDeckEvent({ type: "deck", deck: null })).toEqual({ type: "deck", deck: null });
    expect(sanitizeDeckEvent({ type: "nope" })).toBeNull();
  });

  it("fits slides and keeps laser trails short", () => {
    expect(slideRect(1600, 900, 1600, 1000)).toEqual({ x: 0, y: 50, w: 1600, h: 900 });
    expect(sanitizeLaser({ by: "u:1", x: 10, y: 20 })).toEqual({ by: "u:1", x: 10, y: 20 });
    expect(sanitizeLaser({ by: "u:1", x: null })).toMatchObject({ x: null });
    expect(sanitizeLaser({ x: 1, y: 1 })).toBeNull();
    const now = 10_000;
    expect(freshTrail([{ x: 0, y: 0, at: now - LASER_TTL - 1 }, { x: 1, y: 1, at: now - 10 }], now)).toHaveLength(1);
  });
});
