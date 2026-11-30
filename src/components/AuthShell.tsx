import Link from "next/link";
import type { ReactNode } from "react";
import { CalendarDays, GraduationCap, Users, Video } from "lucide-react";
import { LanguageSwitcher } from "@/components/LanguageSwitcher";
import { getT } from "@/lib/i18n/server";
import { LegalLinks } from "@/components/LegalPage";

/** Login / register frame in the same visual language as the app panel. */
export async function AuthShell({ children }: { children: ReactNode }) {
  const t = await getT();
  const tape = `TEACHFLOW • ${t("Predă mai simplu").toUpperCase()} • `;
  return (
    <main className="flex min-h-screen items-center justify-center bg-canvas p-4 md:p-8">
      <div className="flex w-full max-w-[960px] overflow-hidden rounded-card border border-line bg-white shadow-[0_24px_60px_-24px_rgba(0,0,0,0.25)]">
        <aside className="relative hidden w-[380px] shrink-0 flex-col justify-between overflow-hidden border-r border-line bg-tint p-9 text-ink md:flex">
          <Link href="/" className="relative z-10 flex items-center gap-3">
            <span className="tf-grad grid h-10 w-10 place-items-center rounded-full"><GraduationCap className="h-5 w-5" strokeWidth={2} /></span>
            <span className="font-display text-[18px] font-extrabold uppercase italic tracking-tight">TeachFlow</span>
          </Link>
          <div className="relative z-10">
            <span className="tf-grad inline-block px-3 py-1.5 text-[11px] font-extrabold uppercase italic tracking-wide">{t("Platforma pentru profesori independenți.")}</span>
            <p className="tf-display mt-5 pr-4 text-[38px]"><em className="tf-grad-text box-decoration-clone pr-2">{t("Predă mai simplu")}</em></p>
            <div className="mt-7 space-y-2">
              {[[Users, "Elevi și grupe într-un singur loc"], [CalendarDays, "Orar clar pentru fiecare zi"], [Video, "Lecții online dintr-un clic"]].map(([Icon, text], i) => {
                const I = Icon as typeof Users;
                return (
                  <div key={i} className="flex items-center gap-3 rounded-lg bg-panel/70 px-4 py-3 text-[12px] font-semibold">
                    <I className="h-4 w-4 text-primary" />{t(text as string)}
                  </div>
                );
              })}
            </div>
          </div>
          {/* Tilted ribbon with a scrolling line, a nod to festival tape. */}
          <div aria-hidden className="relative -mx-16 mt-8 -rotate-6 overflow-hidden">
            <div className="tf-grad py-2"><div className="tf-marquee whitespace-nowrap font-display text-[13px] font-extrabold">{tape.repeat(8)}</div></div>
          </div>
        </aside>
        <div className="flex-1 p-8 md:p-12">
          <div className="mb-6 flex justify-end"><LanguageSwitcher /></div>
          {children}
          <LegalLinks className="mt-8" />
        </div>
      </div>
    </main>
  );
}
