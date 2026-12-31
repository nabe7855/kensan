"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  CROSS_CAUTION,
  crossFindings,
  dayFacts,
  goodBadDays,
  MIN_GOOD_BAD,
  type CrossFinding,
} from "@/lib/cross-analysis";
import { addDaysISO, todayISO } from "@/lib/prep";
import { useEatenMeals } from "@/lib/queries/analysis";
import { useCheckins } from "@/lib/queries/checkins";
import { jstMidnight, useSessions } from "@/lib/queries/training";
import { cn } from "@/lib/utils";

const PERIODS = [
  { key: "8w", label: "8週", days: 56 },
  { key: "12w", label: "12週", days: 84 },
  { key: "24w", label: "24週", days: 168 },
] as const;

/** Earlier workouts give the first ones in the period something to compare with. */
const LEAD_DAYS = 30;

const fmt = (n: number, f: CrossFinding) => {
  const digits = f.unit === "kg" ? 2 : 1;
  const sign = f.unit === "kg" || f.unit === "%" ? (n > 0 ? "+" : n < 0 ? "−" : "±") : "";
  return `${sign}${Math.abs(n).toFixed(digits)}`;
};

function FindingCard({ f }: { f: CrossFinding }) {
  const means = f.groups.flatMap((g) => (g.mean === null ? [] : [Math.abs(g.mean)]));
  const top = Math.max(...means, 0.0001);
  return (
    <section className="surface flex flex-col gap-2.5 px-4 py-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-base font-bold">{f.title}</h2>
        <span className="text-ghost num shrink-0 text-xs">{f.pairs} 日分</span>
      </div>
      <p className="text-muted text-xs">{f.outcome}の平均</p>
      <ul className="flex flex-col gap-1.5">
        {f.groups.map((g) => (
          <li key={g.label} className="grid grid-cols-[6.5rem_1fr_4.5rem] items-center gap-2">
            <span className="flex flex-col leading-tight">
              <span className="text-sm">{g.label}</span>
              <span className="text-ghost num text-[11px]">{g.days} 日</span>
            </span>
            <span aria-hidden className="bg-border h-1.5 overflow-hidden rounded-full">
              {g.mean !== null && (
                <span
                  className={cn("block h-full", f.enough && f.clear ? "bg-accent" : "bg-ghost")}
                  style={{ width: `${Math.max(4, (Math.abs(g.mean) / top) * 100)}%` }}
                />
              )}
            </span>
            <span className="num text-right text-lg">
              {g.mean === null ? "—" : fmt(g.mean, f)}
              {g.mean !== null && f.unit && (
                <span className="text-muted ml-0.5 text-[10px]">{f.unit}</span>
              )}
            </span>
          </li>
        ))}
      </ul>
      <p className={cn("text-sm leading-relaxed", !f.enough && "text-muted")}>{f.summary}</p>
      <p className="text-ghost text-xs leading-relaxed">{f.basis}</p>
    </section>
  );
}

const clock = (hours: number) => {
  const h = Math.floor(hours);
  return `${h}:${String(Math.round((hours - h) * 60)).padStart(2, "0")}`;
};

/** Pairs of records side by side: food and weight, sleep and training, and so on. */
export function CrossAnalysis() {
  const today = todayISO();
  const [period, setPeriod] = useState<(typeof PERIODS)[number]["key"]>("12w");
  const span = PERIODS.find((p) => p.key === period)!;
  const from = addDaysISO(today, -span.days);
  // Today is still in progress, so the comparison ends yesterday.
  const to = addDaysISO(today, -1);

  const checkins = useCheckins(from, today);
  const meals = useEatenMeals(from, to);
  const sessions = useSessions(
    jstMidnight(addDaysISO(from, -LEAD_DAYS)),
    jstMidnight(addDaysISO(today, 1)),
  );

  const days = useMemo(
    () =>
      dayFacts({
        from,
        to: today,
        checkins: checkins.data ?? [],
        meals: meals.data ?? [],
        sessions: sessions.data ?? [],
      }),
    [from, today, checkins.data, meals.data, sessions.data],
  );
  const findings = useMemo(() => crossFindings(days), [days]);
  const goodBad = useMemo(() => goodBadDays(days), [days]);

  const back = (
    <Link
      href="/analysis"
      className="text-muted -ml-1 flex h-12 w-fit items-center gap-0.5 pr-3 text-sm"
    >
      <ChevronLeft aria-hidden className="size-5" />
      分析
    </Link>
  );

  const failed = checkins.isError || meals.isError || sessions.isError;
  const loading = checkins.isPending || meals.isPending || sessions.isPending;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col">
        {back}
        <h1 className="text-xl font-bold">記録どうしの関係</h1>
        <p className="text-muted text-xs leading-relaxed">
          食事・体重・睡眠・トレーニングの記録を並べて、日をグループに分けた平均を比べます。
        </p>
      </div>

      <div
        role="radiogroup"
        aria-label="期間"
        className="border-border grid grid-cols-3 overflow-hidden rounded-md border"
      >
        {PERIODS.map((p) => (
          <button
            key={p.key}
            type="button"
            role="radio"
            aria-checked={p.key === period}
            onClick={() => setPeriod(p.key)}
            className={cn(
              "border-border h-12 border-l text-sm first:border-l-0",
              p.key === period ? "bg-accent text-bg font-bold" : "text-muted",
            )}
          >
            {p.label}
          </button>
        ))}
      </div>

      <p className="border-border text-muted border-l-2 pl-2 text-xs leading-relaxed">
        {CROSS_CAUTION}
      </p>

      {failed ? (
        <p className="text-warn text-sm">
          読み込めませんでした。電波の良い場所で開き直してください
        </p>
      ) : loading ? (
        <div className="surface h-64 animate-pulse" aria-busy />
      ) : (
        <>
          {findings.map((f) => (
            <FindingCard key={f.key} f={f} />
          ))}

          <section className="surface flex flex-col gap-2.5 px-4 py-3">
            <h2 className="text-base font-bold">調子の良い日・悪い日</h2>
            {goodBad.enough ? (
              <>
                <div className="text-muted grid grid-cols-[1fr_5rem_5rem] gap-2 text-xs">
                  <span />
                  <span className="text-right">良い日（{goodBad.goodDays}）</span>
                  <span className="text-right">悪い日（{goodBad.badDays}）</span>
                </div>
                <ul className="flex flex-col">
                  {goodBad.rows.map((r) => {
                    const show = (v: number | null) =>
                      v === null ? "—" : r.unit === "時" ? clock(v) : v.toLocaleString("ja-JP");
                    return (
                      <li
                        key={r.label}
                        className="border-border grid grid-cols-[1fr_5rem_5rem] items-baseline gap-2 border-b py-2 last:border-b-0"
                      >
                        <span className="text-sm">
                          {r.label}
                          {r.unit !== "時" && (
                            <span className="text-ghost ml-1 text-[11px]">{r.unit}</span>
                          )}
                        </span>
                        <span className="num text-right text-lg">{show(r.good)}</span>
                        <span className="num text-right text-lg">{show(r.bad)}</span>
                      </li>
                    );
                  })}
                </ul>
              </>
            ) : (
              <p className="text-muted text-sm leading-relaxed">
                比べるには、良い日と悪い日がそれぞれ {MIN_GOOD_BAD} 日必要です（今 良い日{" "}
                {goodBad.goodDays} 日・悪い日 {goodBad.badDays} 日）
              </p>
            )}
            <p className="text-ghost text-xs leading-relaxed">{goodBad.basis}</p>
          </section>
        </>
      )}
    </div>
  );
}
