"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { Logo } from "@/components/Logo";

const KEY = "tf-welcome-done";

function Art({ step }: { step: number }) {
  // Three small illustrations in the accent colours: students, timetable, online lesson.
  const g = <defs><linearGradient id={`tfw${step}`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" style={{ stopColor: "var(--color-coral)" }} /><stop offset="1" style={{ stopColor: "var(--color-magenta)" }} /></linearGradient></defs>;
  return (
    <svg viewBox="0 0 220 150" className="h-[150px] w-[220px]" aria-hidden>
      {g}
      <ellipse cx="110" cy="80" rx="100" ry="64" fill="var(--color-tint)" />
      {step === 0 && <>
        <g className="tf-float"><circle cx="78" cy="66" r="20" fill={`url(#tfw${step})`} /><rect x="54" y="92" width="48" height="26" rx="13" fill={`url(#tfw${step})`} opacity=".85" /></g>
        <g className="tf-float" style={{ animationDelay: "-2s" }}><circle cx="140" cy="60" r="16" fill="var(--color-panel)" stroke={`url(#tfw${step})`} strokeWidth="4" /><rect x="120" y="82" width="40" height="22" rx="11" fill="var(--color-panel)" stroke={`url(#tfw${step})`} strokeWidth="4" /></g>
        <circle className="tf-twinkle" cx="176" cy="34" r="5" fill="var(--color-primary)" />
        <path className="tf-twinkle" style={{ animationDelay: "-1s" }} d="M36 34l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="var(--color-primary)" />
      </>}
      {step === 1 && <>
        <rect x="50" y="30" width="120" height="96" rx="14" fill="var(--color-panel)" />
        <rect x="50" y="30" width="120" height="24" rx="12" fill={`url(#tfw${step})`} />
        {[0, 1, 2].map(r => [0, 1, 2, 3].map(c => <rect key={`${r}${c}`} x={62 + c * 26} y={64 + r * 20} width="20" height="12" rx="4" fill={(r + c) % 3 === 0 ? `url(#tfw${step})` : "var(--color-soft)"} className={(r + c) % 3 === 0 ? "tf-twinkle" : undefined} style={{ animationDelay: `${-(r + c) * 0.4}s` }} />))}
      </>}
      {step === 2 && <>
        <rect x="40" y="34" width="140" height="88" rx="14" fill="var(--color-panel)" />
        <path d="M58 100c14-30 28-34 40-16s26 10 34-8 22-10 30 6" fill="none" stroke={`url(#tfw${step})`} strokeWidth="5" strokeLinecap="round" className="tf-draw" />
        <g className="tf-float"><circle cx="160" cy="34" r="18" fill={`url(#tfw${step})`} /><path d="M154 27v14l12-7z" fill="#fff" /></g>
      </>}
    </svg>
  );
}

/** First-visit tour: three illustrated steps. Shown once per browser (localStorage). */
export function Welcome({ firstRun }: { firstRun: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!firstRun) return;
    let done = false;
    try { done = !!localStorage.getItem(KEY); } catch { /* ignore */ }
    if (done) return;
    const id = setTimeout(() => setOpen(true), 400);
    return () => clearTimeout(id);
  }, [firstRun]);
  if (!open) return null;

  const close = () => { try { localStorage.setItem(KEY, "1"); } catch { /* ignore */ } setOpen(false); };
  const steps = [
    { title: t("Adaugă elevii"), text: t("Pune-ți elevii într-un singur loc, cu contacte, cursuri și plăți. Le poți da acces la portalul lor."), href: "/students?new=1", cta: t("Adaugă primul elev") },
    { title: t("Fă-ți orarul"), text: t("Creează cursuri și lecții, iar calendarul îți arată ziua și săptămâna dintr-o privire."), href: "/calendar?new=1", cta: t("Planifică o lecție") },
    { title: t("Predă online"), text: t("Intră în lecție cu un clic: apel video, tablă comună și teme trimise direct elevilor."), href: "/classroom", cta: t("Vezi lecțiile online") }
  ];
  const s = steps[step];
  const last = step === steps.length - 1;

  return (
    <div className="tf-fade fixed inset-0 z-[75] grid place-items-center bg-black/45 p-4 backdrop-blur-[2px]">
      <div role="dialog" aria-modal="true" aria-label={t("Bun venit în TeachFlow")} className="tf-sheet relative w-full max-w-md overflow-hidden rounded-card border border-line bg-panel text-center shadow-[0_30px_80px_-20px_rgba(0,0,0,.5)]">
        <button type="button" onClick={close} aria-label={t("Închide")} className="absolute right-3 top-3 z-10 grid h-8 w-8 cursor-pointer place-items-center rounded-full text-muted hover:bg-soft hover:text-ink"><X className="h-4 w-4" /></button>
        <div className="tf-grad tf-grad-flow px-6 pb-5 pt-6 text-left">
          <span className="tf-solid-white inline-flex items-center rounded-full px-3 py-1.5"><Logo variant="wordmark" height={20} tone="onLight" /></span>
          <p className="tf-display mt-3 text-[22px] italic">{t("Bun venit!")}</p>
          <p className="text-[12px] font-semibold text-white/85">{t("Trei pași ca să pornești")}</p>
        </div>
        <div key={step} className="tf-step px-6 pt-5">
          <div className="flex justify-center"><Art step={step} /></div>
          <p className="mt-2 text-[11px] font-extrabold uppercase tracking-[.14em] text-primary">{t("Pasul {n} din {total}", { n: step + 1, total: steps.length })}</p>
          <h2 className="mt-1 font-display text-[19px] font-bold text-ink">{s.title}</h2>
          <p className="mx-auto mt-2 max-w-sm text-[13px] leading-relaxed text-muted">{s.text}</p>
          <Link href={s.href} onClick={close} className="mt-3 inline-block text-[12px] font-bold text-primary hover:underline">{s.cta} →</Link>
        </div>
        <div className="mt-5 flex items-center justify-between gap-3 border-t border-line px-5 py-4">
          <button type="button" onClick={() => setStep(x => x - 1)} disabled={step === 0} className="tf-btn-ghost px-3 disabled:invisible" aria-label={t("Înapoi")}><ArrowLeft className="h-4 w-4" /></button>
          <div className="flex gap-1.5" aria-hidden>{steps.map((_, i) => <span key={i} className={`h-2 rounded-full transition-all duration-300 ${i === step ? "tf-grad w-6" : "w-2 bg-line"}`} />)}</div>
          {last
            ? <button type="button" onClick={close} className="tf-btn">{t("Începe")}</button>
            : <button type="button" onClick={() => setStep(x => x + 1)} className="tf-btn">{t("Mai departe")} <ArrowRight className="h-4 w-4" /></button>}
        </div>
      </div>
    </div>
  );
}
