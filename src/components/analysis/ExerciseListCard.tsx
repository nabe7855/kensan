"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { exerciseList } from "@/lib/exercise-analysis";
import { addDaysISO } from "@/lib/prep";
import { jstMidnight, useSessions } from "@/lib/queries/training";

const WEEKS = 12;
const FIRST = 5;
const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;

/** Exercises trained in the last 12 weeks; each opens its own analysis. */
export function ExerciseListCard({ today }: { today: string }) {
  const sessions = useSessions(
    jstMidnight(addDaysISO(today, -WEEKS * 7)),
    jstMidnight(addDaysISO(today, 1)),
  );
  const [all, setAll] = useState(false);
  const rows = useMemo(
    () =>
      exerciseList(
        (sessions.data ?? []).flatMap((w) =>
          w.sets.map((s) => ({ ...s, workout_id: w.id, name: s.exercise?.name_ja ?? "" })),
        ),
      ),
    [sessions.data],
  );
  const shown = all ? rows : rows.slice(0, FIRST);

  return (
    <section className="surface flex flex-col gap-1 px-4 py-3">
      <div className="flex items-baseline justify-between">
        <h2 className="text-base font-bold">種目ごとの分析</h2>
        <span className="text-ghost text-xs">直近 {WEEKS} 週</span>
      </div>
      {sessions.isPending ? (
        <div className="h-40 animate-pulse" aria-busy />
      ) : sessions.isError ? (
        <p className="text-warn py-2 text-sm">読み込めませんでした</p>
      ) : rows.length === 0 ? (
        <p className="text-muted py-2 text-sm leading-relaxed">
          トレーニングを記録すると、種目ごとの推移や停滞をここから見られます
        </p>
      ) : (
        <>
          <ul className="flex flex-col">
            {shown.map((r) => (
              <li key={r.exerciseId} className="border-border border-b last:border-b-0">
                <Link
                  href={`/analysis/exercise/${r.exerciseId}`}
                  className="grid min-h-14 grid-cols-[1fr_auto_1.25rem] items-center gap-2 py-2"
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-sm">{r.name}</span>
                    <span className="text-ghost num text-[11px]">
                      {r.days} 回・最後 {md(r.lastDate)}
                    </span>
                  </span>
                  <span className="flex flex-col items-end leading-tight">
                    <span className="num text-base">
                      {r.e1rmKg !== null ? r.e1rmKg.toFixed(1) : "—"}
                      <span className="text-muted ml-0.5 text-[10px]">kg</span>
                    </span>
                    {r.e1rmDiff !== null && (
                      <span className="num text-ghost text-[11px]">
                        {r.e1rmDiff > 0 ? "+" : r.e1rmDiff < 0 ? "−" : "±"}
                        {Math.abs(r.e1rmDiff).toFixed(1)}
                      </span>
                    )}
                  </span>
                  <ChevronRight aria-hidden className="text-ghost size-5" />
                </Link>
              </li>
            ))}
          </ul>
          {rows.length > FIRST && (
            <button
              type="button"
              onClick={() => setAll((v) => !v)}
              aria-expanded={all}
              className="text-muted h-12 text-sm underline underline-offset-4"
            >
              {all ? "閉じる" : `すべて見る（${rows.length} 種目）`}
            </button>
          )}
          <p className="text-ghost text-xs leading-relaxed">
            右の数字は最後に行った日の推定1RM と、{WEEKS} 週の最初の記録からの差です。
          </p>
        </>
      )}
    </section>
  );
}
