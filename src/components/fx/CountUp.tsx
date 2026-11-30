"use client";

import { useEffect, useRef, useState } from "react";

type Format = { kind: "number" } | { kind: "money"; currency: string } | { kind: "hours" };

function fmt(n: number, f: Format, locale: string) {
  if (f.kind === "money") return new Intl.NumberFormat(locale, { style: "currency", currency: f.currency, maximumFractionDigits: 0 }).format(n);
  if (f.kind === "hours") return new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(n);
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(n);
}

/**
 * A number that counts up from 0 when it first scrolls into view (ease-out, about 1 s).
 * The server renders the final value, so it reads right without JavaScript and for screen readers.
 */
export function CountUp({ value, format = { kind: "number" }, locale, className = "" }: { value: number; format?: Format; locale: string; className?: string }) {
  const [shown, setShown] = useState<number | null>(null);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !value || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const run = () => {
      const start = performance.now(), dur = 1100;
      const step = (now: number) => {
        const p = Math.min(1, (now - start) / dur);
        setShown(p >= 1 ? null : value * (1 - Math.pow(1 - p, 3)));
        if (p < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };
    const io = new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting)) { io.disconnect(); run(); } });
    io.observe(el);
    return () => { io.disconnect(); cancelAnimationFrame(raf); };
  }, [value]);
  return (
    <span ref={ref} className={`tabular-nums ${className}`}>
      {fmt(shown ?? value, format, locale)}
    </span>
  );
}
