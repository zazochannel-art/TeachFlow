import { getT } from "@/lib/i18n/server";

/** Shown when a page's data could not be read (a database error); the rest of the page still works. */
export async function LoadError() {
  const t = await getT();
  return (
    <div className="mb-6 rounded-card border border-[#f3dfb3] bg-[#fff8e8] p-4 text-[12px] text-[#7a5410]">
      {t("Nu am putut încărca datele. Reîncarcă pagina peste câteva secunde.")}
    </div>
  );
}
