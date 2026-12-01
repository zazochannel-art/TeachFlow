"use client";

import { MAX_SLIDES } from "./deck";

/** Pixel width of a rendered slide: the board's width, sharp enough for full screen. */
const SLIDE_W = 1600;

/**
 * Turns the pages of a PDF into JPEG pictures in the browser (pdf.js, loaded only when used).
 * `onPage(done, total)` reports progress. At most MAX_SLIDES pages.
 */
export async function pdfToSlides(file: File, onPage?: (done: number, total: number) => void): Promise<Blob[]> {
  const pdfjs = await import("pdfjs-dist");
  if (!pdfjs.GlobalWorkerOptions.workerPort) {
    pdfjs.GlobalWorkerOptions.workerPort = new Worker(new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url), { type: "module" });
  }
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  const total = Math.min(doc.numPages, MAX_SLIDES);
  const out: Blob[] = [];
  try {
    for (let i = 1; i <= total; i++) {
      const page = await doc.getPage(i);
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: SLIDE_W / base.width });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport }).promise;
      const blob = await new Promise<Blob | null>(r => canvas.toBlob(r, "image/jpeg", 0.85));
      if (blob) out.push(blob);
      page.cleanup();
      onPage?.(i, total);
    }
  } finally {
    void task.destroy();
  }
  return out;
}
