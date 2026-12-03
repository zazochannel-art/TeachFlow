"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { DEFAULT_LANG, makeTFrom, type Dict, type Lang } from "./core";

const LangContext = createContext<{ lang: Lang; dict: Dict }>({ lang: DEFAULT_LANG, dict: {} });

/** `dict`: the active language's dictionary only (empty for Romanian). */
export function I18nProvider({ lang, dict, children }: { lang: Lang; dict: Dict; children: ReactNode }) {
  const value = useMemo(() => ({ lang, dict }), [lang, dict]);
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export function useT() {
  const { lang, dict } = useContext(LangContext);
  return useMemo(() => makeTFrom(lang, dict), [lang, dict]);
}
