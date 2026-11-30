import { createHash } from "node:crypto";

/**
 * Cloudflare Turnstile (a free, privacy-friendly "are you a person" check) for public forms.
 * It is on only when both keys are set in Vercel: NEXT_PUBLIC_TURNSTILE_SITE_KEY (shown in the page)
 * and TURNSTILE_SECRET_KEY (server only). Without them the form works as before.
 */
export const turnstileSiteKey = () => process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || null;
export const turnstileEnabled = () => Boolean(turnstileSiteKey() && process.env.TURNSTILE_SECRET_KEY);

/** Asks Cloudflare whether the token the widget gave the browser is valid. Fails closed. */
export async function verifyTurnstile(token: string | null | undefined, ip: string | null, fetcher: typeof fetch = fetch): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true;
  if (!token || token.length > 4096) return false;
  const body = new URLSearchParams({ secret, response: token });
  if (ip && ip !== "unknown") body.set("remoteip", ip);
  try {
    const res = await fetcher("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body, signal: AbortSignal.timeout(8000) });
    const data = (await res.json()) as { success?: boolean };
    return data.success === true;
  } catch {
    return false;
  }
}

/** A one-way hash of the visitor's address: lets the database count requests per address without storing it. */
export function hashIp(ip: string, salt = process.env.SIGNUP_IP_SALT || process.env.CRON_SECRET || "teachflow"): string | null {
  if (!ip || ip === "unknown") return null;
  return createHash("sha256").update(`${salt}:${ip}`).digest("hex").slice(0, 32);
}
