import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { DemoNotice, PageHeader } from "@/components/ui";
import { ExerciseBank } from "@/components/lesson/ExerciseBank";
import { loadWorkspace } from "@/lib/data/workspace";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT();
  return { title: `${t("Bancă de exerciții")} · TeachFlow` };
}

/** The teacher's exercise bank (migration 0038). In a lesson, the same bank puts exercises on the board. */
export default async function ExercisesPage() {
  const [ws, t] = await Promise.all([loadWorkspace(), getT()]);
  return (
    <div>
      <Link href="/library" className="mb-3 inline-flex items-center gap-1.5 text-[12px] font-bold text-muted hover:text-primary"><ArrowLeft className="h-3.5 w-3.5" /> {t("Bibliotecă")}</Link>
      <PageHeader title={t("Bancă de exerciții")} subtitle={t("Exercițiile tale pe teme. În lecție, din „Unelte lecție” › Exerciții, le pui pe tablă dintr-un clic.")} />
      <div className="rounded-card border border-line/70 bg-white p-4 shadow-card">
        <ExerciseBank live={ws.mode === "live"} />
      </div>
      {ws.mode === "demo" && <DemoNotice />}
    </div>
  );
}
