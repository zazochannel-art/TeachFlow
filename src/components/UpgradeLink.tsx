"use client";

import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { useT } from "@/lib/i18n/client";

/**
 * Limit messages (student limit, daily AI requests) point to the subscription page in their text;
 * the Romanian source text is the i18n key, so it is stable to match on.
 */
export function mentionsUpgrade(message: string | null | undefined) {
  return Boolean(message && /pagina Abonament|plan superior/.test(message));
}

/** "Mărește planul" link next to a limit message. */
export function UpgradeLink({ plan }: { plan?: string }) {
  const t = useT();
  return (
    <Link href={plan ? `/billing?plan=${plan}` : "/billing"} className="inline-flex items-center gap-0.5 whitespace-nowrap font-extrabold text-primary underline underline-offset-2">
      {t("Mărește planul")}<ArrowUpRight className="h-3.5 w-3.5" />
    </Link>
  );
}
