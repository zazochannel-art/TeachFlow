/** Card style (Settings → Aspect): tinted cards or frosted glass. Kept in a cookie so the server renders it without a flash. */
export type CardStyle = "glass" | "tinted";
export const CARD_STYLE_COOKIE = "tf-cards";
export const CARD_STYLES: CardStyle[] = ["glass", "tinted"];
export const DEFAULT_CARD_STYLE: CardStyle = "glass";
export const isCardStyle = (v: unknown): v is CardStyle => typeof v === "string" && (CARD_STYLES as string[]).includes(v);
/** Class for <html>; tinted cards need none. */
export const cardStyleClass = (v: CardStyle) => (v === "glass" ? "tfcards-glass" : "");
