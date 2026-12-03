import { en } from "./en";
import { ru } from "./ru";
import { makeTFrom, type Dict, type Lang, type T } from "./core";

/** Every dictionary. Server code only: client components get the active one through I18nProvider. */
export const DICTS: Record<Lang, Dict> = { ro: {}, ru, en };

export function makeT(lang: Lang): T {
  return makeTFrom(lang, DICTS[lang]);
}
