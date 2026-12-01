"use client";

import { Logo } from "@/components/Logo";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MailCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { authErrorMessage } from "@/lib/auth-errors";
import { AuthMessage } from "@/components/auth/AuthMessage";
import { setLanguage } from "@/lib/actions/language";
import { useT } from "@/lib/i18n/client";

export function RegisterForm({ next = "/dashboard" }: { next?: string }) {
  const asParent = next.startsWith("/invite/parent/");
  const asJoin = next.startsWith("/join/");
  const asStudent = (next.startsWith("/invite/") && !asParent) || asJoin;
  const inviteToken = asParent ? next.slice("/invite/parent/".length).split(/[?#/]/)[0]
    : asStudent && !asJoin ? next.slice("/invite/".length).split(/[?#/]/)[0] : "";
  // Course sign-up link (migration 0031): the account starts as a student and joins the course.
  const joinToken = asJoin ? next.slice("/join/".length).split(/[?#/]/)[0] : "";
  const router = useRouter();
  const t = useT();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setError(""); setLoading(true);
    const supabase = createClient();
    if (!supabase) { setError(t("Configurează Supabase în .env.local pentru înregistrare.")); setLoading(false); return; }
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      // An invite token in the metadata makes the account a student from the start (migration 0007)
      // and lets the app link it to the teacher even if the student never returns to the invite page.
      options: { data: { full_name: name.trim(), ...(inviteToken ? { invite_token: inviteToken } : {}), ...(joinToken ? { join_token: joinToken } : {}) }, emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}` }
    });
    setLoading(false);
    if (error) { setError(authErrorMessage(error.message, t)); return; }
    // Email confirmation disabled in Supabase: the user is signed in right away.
    if (data.session) {
      // Keep the language picked on this screen for the new account.
      const fd = new FormData(); fd.set("lang", t.lang); await setLanguage(fd);
      router.replace(next); router.refresh(); return;
    }
    // Supabase hides existing accounts by returning a user without identities.
    if (data.user && data.user.identities?.length === 0) { setError(authErrorMessage("User already registered", t)); return; }
    setSentTo(email);
  }

  if (sentTo) {
    return (
      <div className="mx-auto w-full max-w-[380px] text-center">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-tint text-primary"><MailCheck className="h-7 w-7" /></span>
        <h1 className="mt-5 text-[20px] font-display font-bold tracking-tight text-ink">{t("Verifică-ți emailul")}</h1>
        <p className="mt-2 text-[13px] text-muted">{t("Am trimis un link de confirmare la")} <b className="text-ink">{sentTo}</b>. {t("Deschide-l ca să-ți activezi contul.")}</p>
        <p className="mt-6 text-[12px] text-muted">{t("Nu a ajuns? Verifică folderul Spam sau")} <button type="button" onClick={() => setSentTo("")} className="font-bold text-primary">{t("încearcă din nou")}</button>.</p>
        <Link href="/login" className="tf-btn-ghost mt-6 inline-flex">{t("Înapoi la autentificare")}</Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="mx-auto w-full max-w-[380px]">
      <Link href="/" aria-label="TeachFlow" className="block w-fit md:hidden"><Logo variant="wordmark" height={36} /></Link>
      <h1 className="mt-6 text-[22px] font-display font-bold tracking-tight text-ink md:mt-0">{asParent ? t("Creează contul de părinte") : asStudent ? t("Creează contul de elev") : t("Creează cont de profesor")}</h1>
      <p className="mb-7 mt-1.5 text-[13px] text-muted">{asJoin ? t("După confirmare intri direct în curs.") : asStudent || asParent ? t("După confirmare, revii la invitație și o accepți.") : t("Începe să-ți organizezi lecțiile într-un singur loc.")}</p>
      <label className="tf-label" htmlFor="name">{t("Nume complet")}</label>
      <input id="name" className="tf-input mb-4" autoComplete="name" required value={name} onChange={e => setName(e.target.value)} />
      <label className="tf-label" htmlFor="email">{t("Email")}</label>
      <input id="email" className="tf-input mb-4" type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} />
      <label className="tf-label" htmlFor="password">{t("Parolă (minimum 8 caractere)")}</label>
      <input id="password" className="tf-input mb-5" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={e => setPassword(e.target.value)} />
      {error && <AuthMessage tone="error">{error}</AuthMessage>}
      <p className="mb-4 text-[11px] text-muted">{t("Creând contul, accepți")} <Link href="/terms" target="_blank" className="font-bold text-primary">{t("Termenii de utilizare")}</Link> {t("și")} <Link href="/privacy" target="_blank" className="font-bold text-primary">{t("Politica de confidențialitate")}</Link>.</p>
      <button className="tf-btn w-full" disabled={loading}>{loading ? t("Se creează contul...") : t("Creează cont")}</button>
      <p className="mt-5 text-center text-[12px] text-muted">{t("Ai deja cont?")} <Link href={next === "/dashboard" ? "/login" : `/login?next=${encodeURIComponent(next)}`} className="font-bold text-primary">{t("Autentifică-te")}</Link></p>
    </form>
  );
}
