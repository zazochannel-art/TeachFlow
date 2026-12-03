/**
 * Modules a teacher can hide ("Funcții active" in Settings, migration 0042). Hiding only removes
 * them from the menu, the command palette and the buttons; data and links keep working.
 */
export const FEATURES = [
  { key: "classroom", label: "Lecții online", hint: "Apel video și tablă în lecție.", href: "/classroom" },
  { key: "quizzes", label: "Teste", hint: "Teste online, cu corectare automată.", href: "/quizzes" },
  { key: "library", label: "Bibliotecă", hint: "Materiale și banca de exerciții.", href: "/library" },
  { key: "public-page", label: "Pagina mea", hint: "Pagina publică, programări și recenzii.", href: "/public-page" },
  { key: "topics", label: "Progres pe teme", hint: "Tabelul cu temele parcurse de fiecare elev.", href: "/students/topics" },
  { key: "agreements", label: "Acorduri", hint: "Regulile acceptate online de părinți.", href: "/students/agreements" },
  { key: "leaderboard", label: "Clasament", hint: "Clasamentul elevilor după puncte.", href: "/students/leaderboard" }
] as const;

export type FeatureKey = (typeof FEATURES)[number]["key"];

const KEYS = new Set<string>(FEATURES.map(f => f.key));

export function isFeatureKey(v: unknown): v is FeatureKey {
  return typeof v === "string" && KEYS.has(v);
}

/** The hidden modules from a teacher profile (unknown values dropped). */
export function hiddenFeatures(list: unknown): FeatureKey[] {
  return Array.isArray(list) ? list.filter(isFeatureKey) : [];
}

/** The menu hrefs of the hidden modules. */
export function hiddenHrefs(hidden: readonly FeatureKey[]): string[] {
  return FEATURES.filter(f => hidden.includes(f.key)).map(f => f.href);
}
