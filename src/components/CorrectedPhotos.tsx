import { PenLine } from "lucide-react";
import type { CorrectedFile } from "@/lib/data/corrections";
import type { T } from "@/lib/i18n/core";

/** Photos the teacher corrected (migration 0039), as large previews that open full size. */
export function CorrectedPhotos({ files, links, t, className = "" }: { files: CorrectedFile[] | undefined; links: Record<string, string>; t: T; className?: string }) {
  const shown = (files ?? []).filter(f => links[f.path]);
  if (!shown.length) return null;
  return (
    <div className={className}>
      <p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wide text-[#c03a3a]"><PenLine className="h-3 w-3" /> {t("Corectat de profesor pe poză")}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {shown.map(f => (
          <a key={f.path} href={links[f.path]} target="_blank" rel="noopener noreferrer" className="group relative block overflow-hidden rounded-xl bg-soft ring-1 ring-line">
            {/* eslint-disable-next-line @next/next/no-img-element -- signed Storage URL, not a static asset */}
            <img src={links[f.path]} alt={t("Poza corectată: {name}", { name: f.name })} className="aspect-[4/5] w-full object-cover object-top transition-transform group-hover:scale-[1.03]" />
            <span className="absolute bottom-1.5 right-1.5 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-bold text-white">{t("Deschide")}</span>
          </a>
        ))}
      </div>
    </div>
  );
}
