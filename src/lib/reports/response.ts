import type { Progress } from "@/lib/gamification";

/** The bits of the points shown in the PDF report. */
export const progressSummary = (p: Progress | null | undefined) =>
  p ? { points: p.points, level: p.level, levelName: p.levelName, streak: p.streak, badges: p.badges.filter(b => b.earned).length } : null;

/** A PDF download that is never cached (it holds a child's data). */
export function pdfResponse(bytes: Uint8Array, filename: string) {
  return new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store"
    }
  });
}
