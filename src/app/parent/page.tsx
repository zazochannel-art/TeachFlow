import Link from "next/link";
import { loadPortalTimeOff } from "@/lib/data/timeoff";
import { PortalTimeOff } from "@/components/PortalTimeOff";
import { CalendarDays, ClipboardCheck, ListChecks, MessageCircle, Wallet, FileText, FileDown } from "lucide-react";
import { loadMyQuizAssignments } from "@/lib/data/quizzes";
import { percent } from "@/lib/quiz";
import { Avatar, Card, DemoNotice, EmptyNote, Pill, SectionTitle, SubjectIcon } from "@/components/ui";
import { loadParentPortal, lessonsOfChild } from "@/lib/data/parent";
import { LessonNotes, wasPresent } from "@/components/LessonNotes";
import { PortalPackages } from "@/components/Packages";
import { PortalMoveLesson } from "@/components/LessonRequests";
import { colorOf, currencyTotals, subjectKind } from "@/lib/data/derive";
import { colorVar } from "@/lib/colors";
import { ageOn, dateKey, formatDate, formatMoney, formatTime } from "@/lib/time";
import { getT } from "@/lib/i18n/server";
import { ChildPicker } from "./ChildPicker";
import { demoProgress, loadPortalProgress } from "@/lib/data/progress";
import { ProgressSummary } from "@/components/ProgressView";
import { monthLabel, previousMonth } from "@/lib/reports/monthly";
import { loadCorrections } from "@/lib/data/corrections";
import { CorrectedPhotos } from "@/components/CorrectedPhotos";
import { signFiles } from "@/lib/data/files";
import { demoFileLinks } from "@/lib/files";
import { loadTopics } from "@/lib/data/topics";
import { TopicProgress } from "@/components/TopicProgress";
import { loadMyReviews } from "@/lib/data/reviews";
import { ReviewForm } from "@/components/ReviewForm";
import { loadMyAgreements } from "@/lib/data/agreements";
import { PortalAgreements } from "@/components/Agreements";

const hwLabel = { assigned: "De făcut", submitted: "Predată", reviewed: "Verificată" } as const;
const hwTone = { assigned: "amber", submitted: "blue", reviewed: "green" } as const;

export default async function ParentHome({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const [p, t, sp, quizData] = await Promise.all([loadParentPortal(), getT(), searchParams, loadMyQuizAssignments()]);
  const now = new Date();
  const tz = p.timezone;
  const today = dateKey(now, tz);
  const first = p.name.split(" ")[0];

  if (p.children.length === 0) {
    return (
      <Card className="mx-auto max-w-lg p-8 text-center">
        <h1 className="text-[19px] font-display font-bold">{t("Bun venit, {name}!", { name: first })}</h1>
        <p className="mt-2 text-[13px] text-muted">{t("Contul tău nu este încă legat de niciun copil. Deschide linkul de invitație primit de la profesor.")}</p>
      </Card>
    );
  }

  const child = p.children.find(c => c.studentId === sp.c) ?? p.children[0];
  const course = new Map(p.courses.map(c => [c.id, c]));
  const lessons = lessonsOfChild(p, child.studentId);
  const upcoming = lessons.filter(l => l.status === "scheduled" && new Date(l.ends_at) > now).slice(0, 6);
  const past = lessons.filter(l => new Date(l.ends_at) <= now && l.status !== "scheduled").reverse();
  const monthAgo = now.getTime() - 30 * 86400000;
  const recent = past.filter(l => new Date(l.starts_at).getTime() >= monthAgo && l.status !== "cancelled");
  // Attendance rows (migration 0033) say whether this child was at a group lesson.
  const held = recent.filter(l => wasPresent(l, p.attendance, child.studentId) === true).length;
  const missed = recent.filter(l => wasPresent(l, p.attendance, child.studentId) === false).length;
  const homework = p.homework.filter(h => h.student_id === child.studentId);
  const todo = homework.filter(h => h.status === "assigned");
  const payments = p.payments.filter(x => x.student_id === child.studentId);
  const pending = payments.filter(x => x.status === "pending");
  const dueTotal = pending.length ? currencyTotals(pending).map(x => formatMoney(x.amount, x.currency, t.locale)).join(" + ") : null;
  const age = child.birthDate ? ageOn(child.birthDate, now) : null;
  const unread = p.messages.filter(m => m.student_id === child.studentId && m.direction === "outgoing" && !m.read_at).length;
  const q = p.children.length > 1 ? `?c=${child.studentId}` : "";
  const quizzes = quizData.assignments.filter(a => a.student_id === child.studentId).slice(0, 10);
  const demo = p.mode === "demo";
  // Migration 0039: corrected photos, progress per topic, and this parent's review of the teacher.
  const [corrections, topics, myReviews, agreements, progress, timeOff] = await Promise.all([
    loadCorrections(homework.filter(h => h.status !== "assigned").slice(0, 15).map(h => h.id), demo),
    loadTopics([child.studentId], demo),
    loadMyReviews(p.userId, demo),
    // Migration 0040: agreements still to accept, for every child (not only the one shown).
    loadMyAgreements(demo ? { studentId: child.studentId, studentName: child.name } : null),
    p.mode === "demo"
      ? Promise.resolve(demoProgress({ homework, lessons }, tz))
      : loadPortalProgress([{ studentId: child.studentId, teacherId: child.teacherId }], tz),
    // Migration 0043: the teacher's coming days off.
    loadPortalTimeOff(today, demo)
  ]);
  const corrected = Object.values(corrections).flat();
  // Signing needs the corrected photos; skipped when there are none.
  const links = demo ? demoFileLinks(corrected) : corrected.length ? await signFiles(corrected) : {};

  return (
    <div>
      <ChildPicker items={p.children} active={child.studentId} base="/parent" />
      <PortalAgreements rows={agreements} demo={demo} pendingOnly timezone={tz} />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-4">
            <Avatar name={child.name} src={child.avatarUrl} size={56} className="ring-4 ring-tint" />
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-[22px] font-display font-bold tracking-tight">{child.name}</h1>
              <p className="mt-0.5 text-[13px] text-muted">{[age != null ? t.n("{n} an|{n} ani|{n} de ani", age) : null, child.gradeLevel, t("profesor: {name}", { name: child.teacherName })].filter(Boolean).join(" · ")}</p>
            </div>
            <Link href={`/parent/messages${q}`} className="tf-btn-ghost w-full sm:w-auto"><MessageCircle className="h-4 w-4" /> {t("Scrie profesorului")}{unread > 0 && <span className="ml-1 rounded-full bg-primary px-1.5 text-[10px] font-extrabold text-white">{unread}</span>}</Link>
          </div>

          <PortalTimeOff periods={timeOff.filter(o => demo || o.teacher_id === child.teacherId)} today={today} t={t} />

          <div className="mt-8"><SectionTitle>{t("Pe scurt · ultimele 30 de zile")}</SectionTitle></div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Tile label={t("Lecții ținute")} value={String(held)} />
            <Tile label={t("Absențe")} value={String(missed)} tone={missed ? "red" : undefined} />
            <Tile label={t("Teme de făcut")} value={String(todo.length)} tone={todo.length ? "amber" : undefined} />
            <Tile label={t("De achitat")} value={dueTotal ?? t("La zi")} tone={dueTotal ? "amber" : "green"} />
          </div>

          {topics.ready && topics.rows.length > 0 && (
            <>
              <div className="mt-8"><SectionTitle>{t("Progres pe teme")}</SectionTitle></div>
              <TopicProgress rows={topics.rows} courses={p.courses} t={t} />
            </>
          )}

          <div className="mt-8"><SectionTitle>{t("Prezența")}</SectionTitle></div>
          <LessonNotes lessons={lessons} attendance={p.attendance} studentId={child.studentId} tz={tz} t={t} limit={12} empty={t("Nicio lecție încă.")} />

          <div className="mt-8"><SectionTitle>{t("Teme")}</SectionTitle></div>
          {homework.length === 0 ? <EmptyNote>{t("Nicio temă încă.")}</EmptyNote> : (
            <Card className="divide-y divide-line">
              {homework.slice(0, 15).map(h => {
                const overdue = h.status === "assigned" && h.due_at && new Date(h.due_at) < now;
                return (
                  <div key={h.id} className="px-4 py-3 text-[12px]">
                    <div className="flex items-center gap-3">
                      <ClipboardCheck className="h-4 w-4 shrink-0 text-primary-2" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-extrabold text-ink">{h.title}</p>
                        <p className="truncate text-[11px] text-muted">{[h.course_id ? course.get(h.course_id)?.title : null, h.due_at ? t("termen {date}", { date: formatDate(h.due_at, tz, t.locale) }) : null].filter(Boolean).join(" · ")}</p>
                      </div>
                      {h.grade && <Pill tone="green">{t("Nota: {grade}", { grade: h.grade })}</Pill>}
                      <Pill tone={overdue ? "red" : hwTone[h.status]}>{overdue ? t("Întârziată") : t(hwLabel[h.status])}</Pill>
                    </div>
                    {h.status === "reviewed" && h.feedback && <p className="ml-7 mt-2 rounded-xl bg-[#e7f6ee] px-3 py-2 text-[12px] text-[#11603f]">{h.feedback}</p>}
                    <CorrectedPhotos files={corrections[h.id]} links={links} t={t} className="ml-7 mt-2 max-w-md" />
                  </div>
                );
              })}
            </Card>
          )}
          {quizzes.length > 0 && (
            <>
              <div className="mt-8"><SectionTitle>{t("Teste")}</SectionTitle></div>
              <Card className="divide-y divide-line">
                {quizzes.map(a => {
                  const pc = percent(a.score, a.max_score);
                  return (
                    <div key={a.id} className="flex items-center gap-3 px-4 py-3 text-[12px]">
                      <ListChecks className="h-4 w-4 shrink-0 text-primary-2" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-extrabold text-ink">{a.title}</p>
                        <p className="truncate text-[11px] text-muted">{a.status === "submitted" && a.submitted_at ? t("trimis {date}", { date: formatDate(a.submitted_at, tz, t.locale) }) : a.due_at ? t("termen {date}", { date: formatDate(a.due_at, tz, t.locale) }) : null}</p>
                      </div>
                      {a.needs_review && <Pill tone="amber">{t("De verificat")}</Pill>}
                      {a.status === "submitted" ? <Pill tone={pc != null && pc >= 50 ? "green" : "amber"}>{`${a.score}/${a.max_score} · ${pc}%`}</Pill> : <Pill tone="blue">{t("De rezolvat")}</Pill>}
                    </div>
                  );
                })}
              </Card>
            </>
          )}
          {p.mode === "demo" && <DemoNotice />}
        </div>

        <aside className="space-y-8">
          <PortalPackages packages={p.packages} courses={p.courses} studentId={child.studentId} tz={tz} t={t} />
          {progress && (
            <section>
              <SectionTitle>{t("Puncte și insigne")}</SectionTitle>
              <ProgressSummary p={progress} t={t} />
              <div className="mt-3 flex flex-wrap gap-1.5">
                {progress.badges.filter(b => b.earned).map(b => <Pill key={b.id} tone="amber">{t(b.title)}</Pill>)}
                {!progress.badges.some(b => b.earned) && <p className="text-[11px] text-muted">{t("Nicio insignă încă.")}</p>}
              </div>
            </section>
          )}
          <section>
            <SectionTitle>{t("Raport lunar (PDF)")}</SectionTitle>
            <Card className="divide-y divide-line/70 overflow-hidden">
              {[previousMonth(now, tz), today.slice(0, 7)].map((m, i) => (
                <a key={m} href={`/parent/report?c=${child.studentId}&month=${m}`} download className="flex items-center gap-3 px-4 py-3 text-[12px] hover:bg-soft">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-tint text-primary-2"><FileDown className="h-4 w-4" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-extrabold">{monthLabel(m, t.locale)}</span>
                    <span className="block text-muted">{i === 0 ? t("lecții, teme, teste și prezență") : t("luna în curs, până azi")}</span>
                  </span>
                  <span className="text-[11px] font-bold text-primary">PDF</span>
                </a>
              ))}
            </Card>
          </section>

          <section>
            <SectionTitle>{t("Orar")}</SectionTitle>
            <Card className="overflow-hidden">
              {upcoming.length === 0 && <p className="p-5 text-[12px] text-muted">{t("Nicio lecție programată.")}</p>}
              {upcoming.map(l => {
                const c = l.course_id ? course.get(l.course_id) : undefined;
                return (
                  <div key={l.id} className="flex items-center gap-3 border-b border-line/70 px-4 py-3 last:border-0">
                    <span style={colorVar(colorOf(p, l.course_id))} className="tf-c-soft tf-c-ink grid h-10 w-10 shrink-0 place-items-center rounded-full"><SubjectIcon kind={subjectKind(c?.subject ?? null, l.title)} className="h-4 w-4" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-extrabold">{l.title}</p>
                      <p className="text-[11px] text-muted"><CalendarDays className="mr-1 inline h-3 w-3" />{dateKey(new Date(l.starts_at), tz) === today ? t("Astăzi") : formatDate(l.starts_at, tz, t.locale)} · {formatTime(l.starts_at, tz, t.locale)}–{formatTime(l.ends_at, tz, t.locale)}</p>
                    </div>
                  </div>
                );
              })}
            </Card>
          </section>
          {myReviews.ready && (
            <section>
              <SectionTitle>{t("Recenzie pentru {name}", { name: child.teacherName })}</SectionTitle>
              <Card className="p-5"><ReviewForm studentId={child.studentId} defaultName={t("Părintele lui {name}", { name: child.name.split(" ")[0] })} existing={myReviews.byTeacher[child.teacherId]} demo={demo} /></Card>
            </section>
          )}
          <PortalMoveLesson lessons={lessons} requests={p.requests} studentId={child.studentId} tz={tz} t={t} demo={p.mode === "demo"} />

          <section>
            <SectionTitle>{t("Plăți")}</SectionTitle>
            <Card className="overflow-hidden">
              {payments.length === 0 && <p className="p-5 text-[12px] text-muted">{t("Nicio plată înregistrată.")}</p>}
              {[...pending, ...payments.filter(x => x.status === "paid").slice(0, 6)].map(x => {
                const late = x.status === "pending" && x.due_date && x.due_date < today;
                return (
                  <div key={x.id} className="flex items-center gap-3 border-b border-line/70 px-4 py-3 text-[12px] last:border-0">
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${late ? "bg-[#fdecec] text-[#c03a3a]" : "bg-tint text-primary-2"}`}><Wallet className="h-4 w-4" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="font-extrabold">{formatMoney(x.amount, x.currency, t.locale)}</p>
                      <p className="truncate text-muted">{x.status === "paid" ? t("achitat {date}", { date: x.paid_at ? formatDate(x.paid_at, tz, t.locale) : "" }) : x.due_date ? t("termen {date}", { date: formatDate(`${x.due_date}T12:00:00Z`, "UTC", t.locale) }) : t("de achitat")}{x.course_id && course.get(x.course_id) ? ` · ${course.get(x.course_id)!.title}` : ""}</p>
                    </div>
                    <Pill tone={x.status === "paid" ? "green" : late ? "red" : "amber"}>{x.status === "paid" ? t("Achitat") : late ? t("Restant") : t("De achitat")}</Pill>
                    <a href={`/invoices/${x.id}`} target="_blank" rel="noopener noreferrer" aria-label={t("Factura PDF")} title={t("Factura PDF")} className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-soft text-muted hover:text-primary"><FileText className="h-3.5 w-3.5" /></a>
                  </div>
                );
              })}
            </Card>
          </section>
        </aside>
      </div>
    </div>
  );
}

function Tile({ label, value, tone }: { label: string; value: string; tone?: "red" | "amber" | "green" }) {
  const color = tone === "red" ? "text-[#c03a3a]" : tone === "amber" ? "text-[#a2660a]" : tone === "green" ? "text-[#1b8a5a]" : "text-ink";
  return (
    <div className="rounded-2xl bg-soft px-4 py-3">
      <p className="text-[11px] text-muted">{label}</p>
      <p className={`truncate text-[18px] font-extrabold ${color}`}>{value}</p>
    </div>
  );
}
