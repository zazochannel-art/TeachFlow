/** Page background pattern (Settings → Aspect). Kept in a cookie so the server renders it without a flash. */
export type PageBg = "plain" | "gradient" | "aurora" | "dots" | "grid" | "sunset";
export const PAGE_BG_COOKIE = "tf-bg";
export const PAGE_BGS: PageBg[] = ["gradient", "aurora", "dots", "grid", "sunset", "plain"];
export const DEFAULT_PAGE_BG: PageBg = "gradient";
export const isPageBg = (v: unknown): v is PageBg => typeof v === "string" && (PAGE_BGS as string[]).includes(v);
/** Class for <html>; the plain background needs none. */
export const pageBgClass = (v: PageBg) => (v === "plain" ? "" : `tfbg-${v}`);
