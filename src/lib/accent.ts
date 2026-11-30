/** Accent colour set (Settings → Aspect). Kept in a cookie so the server renders it without a flash. */
export type Accent = "festival" | "ocean" | "lime";
export const ACCENT_COOKIE = "tf-accent";
export const ACCENTS: Accent[] = ["festival", "ocean", "lime"];
export const isAccent = (v: unknown): v is Accent => v === "festival" || v === "ocean" || v === "lime";
