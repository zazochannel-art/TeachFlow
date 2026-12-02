"use client";

import { BOARD_H, BOARD_W, type Stroke } from "./model";
import { drawGrid, drawStroke } from "./draw";
import { slideRect } from "./deck";

export interface PdfPage { strokes: Stroke[]; slide?: string }

/** A4 landscape width; the height keeps the board's 16:10 shape. */
const PAGE_W = 842;
const PAGE_H = Math.round((PAGE_W * BOARD_H) / BOARD_W);

/**
 * Renders board pages (drawings, pictures, presentation slides) into a PDF, one page each.
 * Pictures come from `image`, which waits until they are loaded (null = leave it out).
 */
export async function boardPdf(pages: PdfPage[], opts: { grid: boolean; font: string; image: (src: string) => Promise<HTMLImageElement | null>; title?: string }): Promise<Blob> {
  const { PDFDocument } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  if (opts.title) pdf.setTitle(opts.title);
  pdf.setCreator("TeachFlow");
  const canvas = document.createElement("canvas");
  canvas.width = BOARD_W;
  canvas.height = BOARD_H;
  const ctx = canvas.getContext("2d")!;
  for (const page of pages) {
    const srcs = [...new Set(page.strokes.filter(s => s.tool === "image" && s.src).map(s => s.src!))];
    const loaded = new Map<string, HTMLImageElement>();
    await Promise.all([...srcs, ...(page.slide ? [page.slide] : [])].map(async src => {
      const img = await opts.image(src);
      if (img) loaded.set(src, img);
    }));
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, BOARD_W, BOARD_H);
    if (opts.grid) drawGrid(ctx);
    const slide = page.slide ? loaded.get(page.slide) : undefined;
    if (slide) {
      const r = slideRect(slide.naturalWidth, slide.naturalHeight, BOARD_W, BOARD_H);
      ctx.drawImage(slide, r.x, r.y, r.w, r.h);
    }
    const images = (src: string) => loaded.get(src) ?? null;
    for (const s of page.strokes) if (s.tool === "image") drawStroke(ctx, s, opts.font, images);
    for (const s of page.strokes) if (s.tool !== "image") drawStroke(ctx, s, opts.font);
    const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, "image/jpeg", 0.9));
    if (!blob) continue;
    const jpg = await pdf.embedJpg(new Uint8Array(await blob.arrayBuffer()));
    const p = pdf.addPage([PAGE_W, PAGE_H]);
    p.drawImage(jpg, { x: 0, y: 0, width: PAGE_W, height: PAGE_H });
  }
  const bytes = await pdf.save();
  return new Blob([bytes as BlobPart], { type: "application/pdf" });
}
