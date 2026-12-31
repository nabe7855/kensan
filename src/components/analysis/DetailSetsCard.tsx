"use client";

import Link from "next/link";
import { useState } from "react";
import { detailSets, targetRange, type MuscleWeek } from "@/lib/muscle-detail";
import { addDaysISO } from "@/lib/prep";
import { useSetTargetActions, useSetTargets } from "@/lib/queries/set-targets";
import { jstMidnight, useSessions } from "@/lib/queries/training";
import { BODY_PARTS, partLabel } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { rangeStatus } from "@/lib/weekly-sets";
import { RangeSheet } from "./RangeSheet";

const SUGGESTED: [number, number] = [6, 12];

/** This week's hard sets per detailed muscle: prime and assist apart, against the person's own range. */
export function DetailSetsCard({ monday, today }: { monday: string; today: string }) {
  const week = useSessions(jstMidnight(monday), jstMidnight(addDaysISO(today, 1)));
  const targets = useSetTargets();
  const { save, clear } = useSetTargetActions();
  const [editing, setEditing] = useState<MuscleWeek | null>(null);
  const detail = detailSets(week.data ?? []);
  const list = targets.data ?? [];

  return (
    <section className="surface flex flex-col gap-3 px-4 py-3">
      <div className="flex items-baseline justify-between">
        <h2 className="text-base font-bold">細かい部位ごとのセット</h2>
        <span className="text-ghost text-xs">今週・月曜から</span>
      </div>
      {week.isPending ? (
        <div className="h-64 animate-pulse" aria-busy />
      ) : (
        BODY_PARTS.map((part) => (
          <div key={part.key} className="flex flex-col">
            <h3 className="text-muted text-xs">{part.label}</h3>
            <ul className="flex flex-col">
              {detail.muscles
                .filter((m) => m.part === part.key)
                .map((m) => {
                  const range = targetRange(list, m.muscle);
                  const scale = Math.max((range?.[1] ?? 0) * 1.25, m.prime, 10);
                  const status = range ? rangeStatus(m.prime, range) : null;
                  return (
                    <li key={m.muscle}>
                      <button
                        type="button"
                        onClick={() => setEditing(m)}
                        aria-label={`${m.label} 主動 ${m.prime} セット、補助 ${m.assist} セット、${
                          range ? `目標 ${range[0]}〜${range[1]}` : "目標なし"
                        }。目標を決める`}
                        className="grid min-h-12 w-full grid-cols-[6.5rem_1fr_5.5rem] items-center gap-2 text-left"
                      >
                        <span className="text-sm">{m.label}</span>
                        <span className="bg-border relative h-2.5 overflow-hidden rounded-full">
                          {range && (
                            <span
                              className="bg-muted/25 absolute inset-y-0"
                              style={{
                                left: `${(range[0] / scale) * 100}%`,
                                width: `${((range[1] - range[0]) / scale) * 100}%`,
                              }}
                            />
                          )}
                          <span
                            className={cn(
                              "animate-grow-x absolute inset-y-0 left-0 origin-left rounded-full",
                              status === "above" ? "bg-warn" : "bg-accent",
                              status === "below" && "bg-accent/50",
                            )}
                            style={{ width: `${Math.min(1, m.prime / scale) * 100}%` }}
                          />
                        </span>
                        <span className="flex flex-col items-end leading-tight">
                          <span className="num text-base">
                            <span
                              className={cn(
                                status === "in"
                                  ? "text-accent"
                                  : status === "above"
                                    ? "text-warn"
                                    : "text-fg",
                              )}
                            >
                              {m.prime}
                            </span>
                            <span className="text-ghost text-xs">
                              {range ? `/${range[0]}〜${range[1]}` : "/目標なし"}
                            </span>
                          </span>
                          <span className="num text-ghost text-[10px]">
                            補助 {m.assist}
                            {m.days > 0 && `・週${m.days}回`}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
            </ul>
          </div>
        ))
      )}
      {detail.unset.length > 0 && (
        <div className="border-border flex flex-col gap-1 border-t pt-2">
          <p className="text-muted text-xs leading-relaxed">
            細かい部位が決まっていない種目（上の数には入っていません）
          </p>
          <ul className="flex flex-col">
            {detail.unset.map((u) => (
              <li key={u.exerciseId}>
                <Link
                  href={`/analysis/exercise/${u.exerciseId}`}
                  className="flex min-h-12 items-center justify-between gap-2 text-sm"
                >
                  <span className="truncate">
                    {u.name}
                    {u.part && (
                      <span className="text-ghost ml-1.5 text-xs">{partLabel(u.part)}</span>
                    )}
                  </span>
                  <span className="text-muted shrink-0 text-xs underline underline-offset-4">
                    <span className="num text-sm no-underline">{u.sets}</span> セット・部位を決める
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-ghost text-xs leading-relaxed">
        大きい数字は主動筋として使ったセット、「補助」は補助として使ったセットで、別々に数えています。ウォームアップと回数が未入力のセットは含みません。行を押すと、その部位の目標の範囲を自分で決められます。
      </p>

      {editing && (
        <RangeSheet
          label={editing.label}
          current={targetRange(list, editing.muscle)}
          suggested={SUGGESTED}
          note="範囲と比べるのは、主動筋として数えたセットです。筋肥大でよく使われる目安は部位全体で週 10〜20 セットなので、細かい部位はその一部として少なめから始め、回復を見て調整してください。"
          onSave={(min, max) => {
            void save({ key: editing.muscle, min_sets: min, max_sets: max });
            setEditing(null);
          }}
          onClear={() => {
            void clear(editing.muscle);
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </section>
  );
}
