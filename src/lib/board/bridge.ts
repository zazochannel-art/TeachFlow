"use client";

// The lesson page's other tools talk to the whiteboard through this small registry (one board per
// lesson page): the exercise bank puts text on it and the lesson tools turn it into a PDF.

export interface BoardBridge {
  /** Puts text on the board (as the teacher's own strokes, undoable). False when not allowed. */
  insertText: (blocks: { text: string; color?: string; size?: number }[]) => boolean;
  /** The board (and every slide of a presentation) as a PDF; null when there is nothing on it. */
  exportPdf: () => Promise<Blob | null>;
}

const bridges = new Map<string, BoardBridge>();

export function registerBoard(lessonId: string, bridge: BoardBridge) {
  bridges.set(lessonId, bridge);
  return () => { if (bridges.get(lessonId) === bridge) bridges.delete(lessonId); };
}

export const boardBridge = (lessonId: string) => bridges.get(lessonId) ?? null;
