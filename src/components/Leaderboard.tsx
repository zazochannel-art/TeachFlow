import { Flame, Trophy } from "lucide-react";
import { Avatar, Card } from "@/components/ui";
import type { BoardPeriod, BoardRow } from "@/lib/leaderboard";
import type { T } from "@/lib/i18n/core";
import type { ReactNode } from "react";

const MEDALS = ["from-[#ffd36b] to-[#f0a020]", "from-[#e3e6ef] to-[#a9afc2]", "from-[#f2b98a] to-[#c0713a]"];

/** Ranked list: medal for the top three, level, day streak and points of the period. */
export function LeaderboardList({ rows, period, t, action }: { rows: Array<BoardRow & { me?: boolean }>; period: BoardPeriod; t: T; action?: (r: BoardRow) => ReactNode }) {
  return (
    <div data-testid="leaderboard">
    <Card className="divide-y divide-line overflow-hidden p-0">
      {rows.map((r, i) => {
        const pts = period === "month" ? r.monthPoints : r.points;
        const gap = i > 0 && r.rank > rows[i - 1].rank + 1;
        return (
          <div key={r.studentId}>
            {gap && <div className="px-5 py-1 text-center text-[11px] text-muted">…</div>}
            <div className={`flex items-center gap-3 px-4 py-3 sm:px-5 ${r.me ? "bg-tint" : ""}`} aria-current={r.me ? "true" : undefined}>
              <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-[13px] font-extrabold ${r.rank <= 3 ? `bg-gradient-to-br ${MEDALS[r.rank - 1]} text-white shadow-sm` : "bg-soft text-muted"}`}>
                {r.rank <= 3 ? <Trophy className="h-4 w-4" /> : r.rank}
              </span>
              <Avatar name={r.name} size={34} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-extrabold">{r.name}{r.me && <span className="ml-1.5 text-[11px] font-bold text-primary">· {t("tu")}</span>}</p>
                <p className="flex items-center gap-2 text-[11px] text-muted">
                  <span>{t("Nivelul {n}", { n: r.level })}</span>
                  {r.streak > 0 && <span className="inline-flex items-center gap-0.5 font-bold text-[#e0861a]"><Flame className="h-3 w-3" fill="currentColor" />{r.streak}</span>}
                </p>
              </div>
              <span className="shrink-0 text-right">
                <span className="block text-[16px] font-extrabold leading-tight">{pts}</span>
                <span className="block text-[10px] text-muted">{t("puncte")}</span>
              </span>
              {action?.(r)}
            </div>
          </div>
        );
      })}
    </Card>
    </div>
  );
}
