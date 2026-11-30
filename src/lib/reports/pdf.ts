import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { fit, footer, latin, loadFonts, wrap } from "@/lib/invoices/pdf";
import type { MonthlyReport } from "./monthly";
import type { T } from "@/lib/i18n/core";

// Monthly progress report as a PDF (A4): the same facts as the e-mail, laid out to print or keep,
// with the test scores as a small bar chart and the points/level when the teacher uses them.

const NAVY = rgb(0.067, 0.063, 0.31);
const PRIMARY = rgb(0.32, 0.41, 0.91);
const MUTED = rgb(0.45, 0.47, 0.6);
const INK = rgb(0.13, 0.14, 0.29);
const LINE = rgb(0.9, 0.91, 0.95);
const SOFT = rgb(0.945, 0.95, 1);
const GREEN = rgb(0.07, 0.55, 0.35);
const AMBER = rgb(0.64, 0.4, 0.04);
const RED = rgb(0.75, 0.23, 0.23);
const WHITE = rgb(1, 1, 1);

export interface ReportPdfOptions {
  studentName: string;
  teacherName: string;
  /** Points, level and streak, when the teacher has them on. */
  progress?: { points: number; level: number; levelName: string; streak: number; badges: number } | null;
}

/** "Raport-Ana-Popescu-2026-11.pdf" (ASCII only, safe in every mail client). */
export function reportFileName(r: Pick<MonthlyReport, "month">, studentName: string, t: T) {
  const word = { ro: "Raport", ru: "Otchet", en: "Report" }[t.lang];
  const name = latin(studentName).replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "elev";
  return `${word}-${name}-${r.month}.pdf`;
}

export async function buildReportPdf(r: MonthlyReport, t: T, o: ReportPdfOptions): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  const files = await loadFonts();
  const font = files ? await doc.embedFont(files.regular, { subset: true }) : await doc.embedFont(StandardFonts.Helvetica);
  const bold = files ? await doc.embedFont(files.bold, { subset: true }) : await doc.embedFont(StandardFonts.HelveticaBold);
  const clean = files ? (s: string) => s : latin;
  doc.setTitle(`${t("Raport lunar")} · ${o.studentName} · ${r.monthLabel}`);
  doc.setAuthor(o.teacherName || "TeachFlow");
  doc.setCreator("TeachFlow");
  doc.setProducer("TeachFlow");

  const W = 595.28, H = 841.89, M = 48, BOTTOM = 76;
  let page: PDFPage = doc.addPage([W, H]);
  let y = H;
  const pages: PDFPage[] = [page];

  type Opt = { size?: number; f?: PDFFont; color?: ReturnType<typeof rgb> };
  const text = (s: string, x: number, yy: number, op: Opt = {}) => page.drawText(clean(s), { x, y: yy, size: op.size ?? 10, font: op.f ?? font, color: op.color ?? INK });
  const width = (s: string, f: PDFFont, size: number) => f.widthOfTextAtSize(clean(s), size);
  const newPage = () => { page = doc.addPage([W, H]); pages.push(page); y = H - M; };
  const need = (h: number) => { if (y - h < BOTTOM) newPage(); };

  // Header band.
  page.drawRectangle({ x: 0, y: H - 132, width: W, height: 132, color: NAVY });
  text(t("RAPORT LUNAR"), M, H - 52, { size: 11, f: bold, color: rgb(0.75, 0.79, 1) });
  text(fit(clean(o.studentName), bold, 24, W - 2 * M - 150), M, H - 82, { size: 24, f: bold, color: WHITE });
  text(fit(clean(t("profesor: {name}", { name: o.teacherName })), font, 11, W - 2 * M - 150), M, H - 104, { size: 11, color: rgb(0.85, 0.87, 1) });
  const ml = r.monthLabel;
  text(ml, W - M - width(ml, bold, 14), H - 82, { size: 14, f: bold, color: WHITE });
  y = H - 170;

  // Four tiles.
  const tiles = [
    { label: t("Lecții făcute"), value: String(r.lessons.held) },
    { label: t("Prezență"), value: r.attendance != null ? `${r.attendance}%` : "—" },
    { label: t("Teme predate"), value: `${r.homework.handedIn}/${r.homework.given}` },
    { label: t("Media la teste"), value: r.quizzes.average != null ? `${r.quizzes.average}%` : "—" }
  ];
  const gap = 10, tw = (W - 2 * M - gap * 3) / 4;
  tiles.forEach((tile, i) => {
    const x = M + i * (tw + gap);
    page.drawRectangle({ x, y: y - 44, width: tw, height: 62, color: SOFT });
    text(tile.value, x + (tw - width(tile.value, bold, 20)) / 2, y - 8, { size: 20, f: bold, color: i === 1 && r.attendance != null && r.attendance < 75 ? AMBER : INK });
    const lab = fit(clean(tile.label), font, 9, tw - 10);
    text(lab, x + (tw - font.widthOfTextAtSize(lab, 9)) / 2, y - 30, { size: 9, color: MUTED });
  });
  y -= 72;

  if (o.progress) {
    const p = o.progress;
    page.drawRectangle({ x: M, y: y - 16, width: W - 2 * M, height: 32, color: rgb(1, 0.965, 0.9) });
    const line = [
      t("Nivelul {n} · {name}", { n: p.level, name: t(p.levelName) }),
      t.n("{n} punct|{n} puncte|{n} de puncte", p.points),
      t.n("{n} zi la rând|{n} zile la rând|{n} de zile la rând", p.streak),
      t("{n} insigne", { n: p.badges })
    ].join("   ·   ");
    text(fit(clean(line), bold, 10, W - 2 * M - 24), M + 12, y - 4, { size: 10, f: bold, color: AMBER });
    y -= 44;
  }

  const heading = (s: string) => {
    need(48);
    y -= 8;
    text(s, M, y, { size: 13, f: bold });
    page.drawLine({ start: { x: M, y: y - 6 }, end: { x: W - M, y: y - 6 }, thickness: 1, color: LINE });
    y -= 24;
  };
  const note = (s: string, color = MUTED) => {
    for (const l of wrap(clean(s), font, 10, W - 2 * M)) { need(14); text(l, M, y, { color }); y -= 14; }
  };
  const bullets = (items: string[], max = 40) => {
    for (const item of items.slice(0, max)) {
      const lines = wrap(clean(item), font, 10, W - 2 * M - 14);
      need(lines.length * 14);
      page.drawCircle({ x: M + 3, y: y + 3.5, size: 1.6, color: PRIMARY });
      lines.forEach((l, i) => text(l, M + 14, y - i * 14));
      y -= lines.length * 14 + 2;
    }
    if (items.length > max) note(t("… și încă {n}", { n: items.length - max }));
  };

  heading(t("Lecții"));
  if (r.lessons.list.length) bullets(r.lessons.list);
  else note(t("Nicio lecție luna aceasta."));
  if (r.attendance != null) {
    y -= 4;
    note(t("Prezență: {n}%", { n: r.attendance }) + (r.lessons.cancelled ? ` · ${t.n("{n} lecție anulată|{n} lecții anulate|{n} de lecții anulate", r.lessons.cancelled)}` : ""));
  }

  heading(t("Teme"));
  if (r.homework.given) note(t("{done} din {total} teme predate, {onTime} la timp", { done: r.homework.handedIn, total: r.homework.given, onTime: r.homework.onTime }), INK);
  else note(t("Nicio temă luna aceasta."));
  if (r.homework.grades.length) { y -= 4; bullets(r.homework.grades); }

  heading(t("Teste"));
  if (!r.quizzes.scores.length) note(t("Niciun test rezolvat luna aceasta."));
  else {
    // One bar per test, 0–100%.
    const labelW = 190, barX = M + labelW + 10, barW = W - M - barX - 44;
    for (const q of r.quizzes.scores.slice(0, 20)) {
      need(20);
      text(fit(clean(q.title), font, 10, labelW), M, y, { size: 10 });
      page.drawRectangle({ x: barX, y: y - 2, width: barW, height: 11, color: SOFT });
      page.drawRectangle({ x: barX, y: y - 2, width: Math.max(2, (barW * Math.min(100, q.pct)) / 100), height: 11, color: q.pct >= 80 ? GREEN : q.pct >= 50 ? PRIMARY : AMBER });
      const pct = `${q.pct}%`;
      text(pct, W - M - width(pct, bold, 10), y, { size: 10, f: bold });
      y -= 20;
    }
    if (r.quizzes.average != null) note(t("Media: {n}%", { n: r.quizzes.average }), INK);
  }

  if (r.payments.pending) {
    need(50);
    y -= 12;
    page.drawRectangle({ x: M, y: y - 14, width: W - 2 * M, height: 34, color: r.payments.overdue ? rgb(0.99, 0.925, 0.925) : rgb(1, 0.973, 0.91) });
    text(fit(clean(t("De achitat: {amount}", { amount: r.payments.pending }) + (r.payments.overdue ? ` · ${t("există plăți restante")}` : "")), bold, 11, W - 2 * M - 28), M + 14, y - 1, { size: 11, f: bold, color: r.payments.overdue ? RED : AMBER });
    y -= 34;
  }
  if (r.nextMonthLessons) {
    y -= 10;
    note(t.n("Luna aceasta sunt programate deja {n} lecție.|Luna aceasta sunt programate deja {n} lecții.|Luna aceasta sunt programate deja {n} de lecții.", r.nextMonthLessons));
  }

  const foot = clean(t("Raport generat de TeachFlow pentru {name} · {month}", { name: o.studentName, month: r.monthLabel }));
  pages.forEach((pg, i) => {
    footer(pg, font, foot, W, M);
    if (pages.length > 1) {
      const n = `${i + 1}/${pages.length}`;
      pg.drawText(n, { x: W - M - font.widthOfTextAtSize(n, 8), y: 40, size: 8, font, color: MUTED });
    }
  });
  return doc.save();
}
