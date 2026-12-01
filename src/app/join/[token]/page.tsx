import Link from "next/link";
import { redirect } from "next/navigation";
import { BookOpen, UserPlus } from "lucide-react";
import { AuthShell } from "@/components/AuthShell";
import { ActionForm } from "@/components/forms";
import { createClient } from "@/lib/supabase/server";
import { joinCourse } from "@/lib/actions/student";
import { isInviteToken, pendingJoinToken } from "@/lib/invite-token";
import { getT } from "@/lib/i18n/server";

type Preview = { teacher_name: string | null; course_title: string | null; course_subject: string | null; status: "valid" | "disabled" | "invalid" };

/** Public page behind a course sign-up link: create an account (or sign in) and join the course. */
export default async function JoinCoursePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const [supabase, t] = await Promise.all([createClient(), getT()]);
  const here = `/join/${token}`;

  let preview: Preview = { teacher_name: null, course_title: null, course_subject: null, status: "invalid" };
  let notReady = false;
  if (supabase && isInviteToken(token)) {
    const { data, error } = await supabase.rpc("course_join_preview", { p_token: token });
    if (error) notReady = true;
    else if (Array.isArray(data) && data[0]) preview = data[0] as Preview;
  }
  const { data: claims } = supabase ? await supabase.auth.getClaims() : { data: null };
  const signedIn = Boolean(claims?.claims?.sub);
  const email = typeof claims?.claims?.email === "string" ? claims.claims.email : null;

  // Just signed up from this very link: join straight away instead of asking for one more click.
  if (supabase && signedIn && preview.status === "valid" && pendingJoinToken(claims?.claims) === token) {
    const { error } = await supabase.rpc("join_course", { p_token: token });
    if (!error) redirect("/student");
  }

  const message = !supabase ? t("Configurează Supabase pentru a folosi invitațiile.")
    : notReady ? t("Înscrierea prin link nu este activată încă. Anunță profesorul.")
    : preview.status === "disabled" ? t("Înscrierea la acest curs este închisă. Anunță profesorul.")
    : preview.status === "invalid" ? t("Linkul de înscriere nu este valid. Cere profesorului linkul corect.")
    : null;

  return (
    <AuthShell>
      <div className="mx-auto w-full max-w-[400px]">
        <span className="grid h-14 w-14 place-items-center rounded-full bg-tint text-primary"><BookOpen className="h-7 w-7" /></span>
        {message ? (
          <>
            <h1 className="mt-5 text-[20px] font-display font-bold tracking-tight text-ink">{t("Înscriere indisponibilă")}</h1>
            <p className="mt-2 text-[13px] text-muted">{message}</p>
            <Link href={signedIn ? "/student" : "/login"} className="tf-btn-ghost mt-6 inline-flex">{signedIn ? t("Mergi la contul tău") : t("Autentificare")}</Link>
          </>
        ) : (
          <>
            <p className="mt-5 text-[12px] font-bold uppercase tracking-wide text-muted">{t("Înscriere la curs")}</p>
            <h1 className="mt-1 text-[22px] font-display font-bold tracking-tight text-ink">{preview.course_title}</h1>
            <p className="mt-2 text-[13px] text-muted">
              {t("{name} te invită la acest curs.", { name: preview.teacher_name || t("Profesorul tău") })} {t("Îți faci cont de elev și intri direct în curs: vezi orarul cu linkurile de lecție, temele, plățile și poți scrie profesorului.")}
            </p>
            {signedIn ? (
              <div className="mt-6">
                {email && <p className="mb-3 text-[12px] text-muted">{t("Autentificat ca")} <b className="text-ink">{email}</b>.</p>}
                <ActionForm action={joinCourse} submitLabel={t("Înscrie-te la curs")} className="grid gap-3">
                  <input type="hidden" name="token" value={token} />
                </ActionForm>
              </div>
            ) : (
              <div className="mt-6 grid gap-3">
                <Link href={`/register?next=${encodeURIComponent(here)}`} className="tf-btn"><UserPlus className="h-4 w-4" /> {t("Creează cont de elev")}</Link>
                <Link href={`/login?next=${encodeURIComponent(here)}`} className="tf-btn-ghost">{t("Am deja cont")}</Link>
              </div>
            )}
          </>
        )}
      </div>
    </AuthShell>
  );
}
