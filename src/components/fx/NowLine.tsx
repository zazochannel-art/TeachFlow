"use client";

import { useEffect, useState } from "react";
import { minutesInTz } from "@/lib/time";

/** The red "now" line in the week grid; it moves every 30 s without reloading the page. */
export function NowLine({ start, tz, from, to, hour }: { start: number; tz: string; from: number; to: number; hour: number }) {
  const [min, setMin] = useState(start);
  useEffect(() => {
    const tick = () => setMin(minutesInTz(new Date().toISOString(), tz));
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, [tz]);
  if (min < from * 60 || min > to * 60) return null;
  return (
    <div className="pointer-events-none absolute inset-x-0 z-20 transition-[top] duration-700 ease-out" style={{ top: ((min - from * 60) / 60) * hour }}>
      <div className="relative h-0.5 bg-gradient-to-r from-coral to-magenta">
        <span className="tf-ping absolute -left-1 -top-[3px] h-2 w-2 rounded-full bg-coral" />
        <span className="absolute -left-1 -top-[3px] h-2 w-2 rounded-full bg-coral" />
      </div>
    </div>
  );
}
