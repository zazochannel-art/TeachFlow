"use client";

import { useEffect, useState } from "react";

const COLORS = ["#ff7b7d", "#c21cf0", "#ffb547", "#16a37b", "#5269e8", "#f0509f"];

/**
 * One burst of CSS confetti. It plays once per `id` (remembered in localStorage), so a
 * result page does not celebrate again on every visit. Nothing plays with reduced motion.
 */
export function Confetti({ id, pieces = 70 }: { id: string; pieces?: number }) {
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const key = `tf-confetti:${id}`;
    try { if (localStorage.getItem(key)) return; } catch { /* private mode: still play */ }
    // Mark as seen only when it actually starts (a dev double-run of the effect must not skip it).
    const start = setTimeout(() => { try { localStorage.setItem(key, "1"); } catch { /* ignore */ } setOn(true); }, 150);
    const stop = setTimeout(() => setOn(false), 3800);
    return () => { clearTimeout(start); clearTimeout(stop); };
  }, [id]);
  if (!on) return null;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[80] overflow-hidden">
      {Array.from({ length: pieces }, (_, i) => {
        const left = (i * 37) % 100;
        const delay = ((i * 53) % 60) / 100;
        const dur = 2.2 + ((i * 29) % 12) / 10;
        const drift = ((i * 41) % 160) - 80;
        const size = 6 + (i % 4) * 2;
        return (
          <span key={i} className="tf-confetti" style={{
            left: `${left}%`, width: size, height: size * (i % 3 === 0 ? 1 : 0.45), background: COLORS[i % COLORS.length],
            borderRadius: i % 5 === 0 ? 99 : 2, animationDelay: `${delay}s`, animationDuration: `${dur}s`, ["--drift" as string]: `${drift}px`
          }} />
        );
      })}
    </div>
  );
}
