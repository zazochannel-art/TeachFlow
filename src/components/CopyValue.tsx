"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { useT } from "@/lib/i18n/client";

/** One payment detail (label + value) with a copy button. */
export function CopyValue({ label, value, display, strong = false }: { label: string; value: string; display?: string; strong?: boolean }) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* clipboard blocked: the text stays selectable */ }
  };
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-soft px-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="text-[11px] text-muted">{label}</p>
        <p className={`select-all break-all ${strong ? "text-[18px] font-extrabold" : "text-[14px] font-bold"} text-ink`}>{display ?? value}</p>
      </div>
      <button type="button" onClick={copy} aria-label={t("Copiază {what}", { what: label })}
        className="tf-btn-ghost shrink-0 cursor-pointer px-3 py-2 text-[12px]">
        {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}<span className="hidden sm:inline"> {copied ? t("Copiat") : t("Copiază")}</span>
      </button>
    </div>
  );
}
