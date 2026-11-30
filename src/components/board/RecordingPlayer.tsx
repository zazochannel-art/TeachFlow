"use client";

import { useState } from "react";
import { useT } from "@/lib/i18n/client";

/** Plays a recording's parts one after another (each part is its own file). */
export function RecordingPlayer({ urls, title }: { urls: string[]; title: string }) {
  const t = useT();
  const [part, setPart] = useState(0);
  const [auto, setAuto] = useState(false);
  if (!urls.length) return <p className="text-[12px] text-muted">{t("Înregistrarea nu se poate deschide acum.")}</p>;
  const i = Math.min(part, urls.length - 1);
  return (
    <div className="space-y-2">
      <video
        key={urls[i]}
        src={urls[i]}
        controls
        preload="metadata"
        playsInline
        autoPlay={auto}
        aria-label={title}
        data-testid="recording-video"
        className="aspect-[16/10] w-full rounded-xl bg-[#111]"
        onEnded={() => { if (i < urls.length - 1) { setAuto(true); setPart(i + 1); } }}
      />
      {urls.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
          <span className="text-muted">{t("Părți:")}</span>
          {urls.map((_, n) => (
            <button key={n} type="button" onClick={() => { setAuto(true); setPart(n); }} aria-pressed={n === i}
              className={`h-7 min-w-7 cursor-pointer rounded-full px-2 ${n === i ? "bg-primary text-white" : "bg-soft text-ink hover:bg-tint"}`}>
              {n + 1}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
