"use client";

import { useEffect, useState } from "react";
import { Focus, Minimize2 } from "lucide-react";
import { useT } from "@/lib/i18n/client";

/**
 * Lesson focus mode: hides the menu, the top bar and the hints so the call and the board
 * get the whole screen. Esc or the button turns it off; leaving the page turns it off too.
 */
export function FocusToggle() {
  const t = useT();
  const [on, setOn] = useState(false);
  useEffect(() => {
    document.documentElement.classList.toggle("tf-focus", on);
    if (!on) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.fullscreenElement) setOn(false); };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [on]);
  useEffect(() => () => document.documentElement.classList.remove("tf-focus"), []);
  const label = on ? t("Ieși din modul focus") : t("Mod focus");
  return (
    <button type="button" onClick={() => setOn(o => !o)} aria-pressed={on} title={on ? `${label} (Esc)` : label}
      className={on ? "tf-btn" : "tf-btn-ghost"}>
      {on ? <Minimize2 className="h-4 w-4" /> : <Focus className="h-4 w-4" />} {label}
    </button>
  );
}
