import { Suspense } from "react";
import { effectivePlan } from "@/lib/plans";
import { NAV_COOKIE, Sidebar } from "@/components/shell/Sidebar";
import { cookies } from "next/headers";
import { TopBar, type CurrentLessonChip } from "@/components/shell/TopBar";
import { loadWorkspace } from "@/lib/data/workspace";
import { badges, currentLesson, notifications } from "@/lib/data/derive";
import { dateKey, formatTime } from "@/lib/time";
import { getT } from "@/lib/i18n/server";
import { CommandPalette } from "@/components/shell/CommandPalette";
import { Welcome } from "@/components/shell/Welcome";
import { hiddenFeatures, hiddenHrefs } from "@/lib/features";

/**
 * Full-screen app shell: black side menu (wide or collapsed, tf-nav cookie) pinned to the left edge, white workspace filling
 * the rest of the viewport, top bar spanning the main content.
 * The layout stays mounted between pages (only the page segment re-renders), and
 * loading.tsx next to it shows a skeleton instantly while the next page loads.
 * The auth/role guard runs inside loadWorkspace() for every page.
 */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [ws, t, jar] = await Promise.all([loadWorkspace(), getT(), cookies()]);
  const now = new Date();
  const lesson = currentLesson(ws, now);
  const current: CurrentLessonChip | null = lesson ? {
    title: lesson.title,
    time: formatTime(lesson.starts_at, ws.timezone, t.locale),
    running: new Date(lesson.starts_at) <= now,
    href: `/classroom/${lesson.id}`,
    external: false
  } : null;
  const hidden = hiddenHrefs(hiddenFeatures(ws.teacherProfile?.hidden_features));
  const name = ws.profile?.full_name || ws.email?.split("@")[0] || t("Profesor");

  return (
    <div className="flex min-h-dvh w-full">
      <Sidebar badges={badges(ws)} admin={ws.isAdmin} collapsed={jar.get(NAV_COOKIE)?.value === "mini"} upgrade={!ws.isAdmin && effectivePlan(ws.subscription, now).code === "free"} hidden={hidden} />
      <div data-shell-main className="flex min-w-0 flex-1 flex-col px-4 pb-28 pt-5 md:px-8 md:pb-7 md:pt-7 xl:px-10 2xl:px-12">
        <Suspense fallback={<div data-shell className="mb-7 h-[54px]" />}>
          <TopBar
            todayKey={dateKey(now, ws.timezone)}
            name={name}
            avatarUrl={ws.profile?.avatar_url ?? null}
            current={current}
            unread={notifications(ws, now, t).length}
            canSignOut={ws.mode === "live"}
          />
        </Suspense>
        {children}
      </div>
      <CommandPalette hidden={hidden} students={ws.students.map(s => ({ id: s.id, name: s.full_name }))} courses={ws.courses.map(c => ({ id: c.id, title: c.title }))} />
      <Welcome firstRun={ws.mode === "demo" || ws.students.length === 0} />
    </div>
  );
}
