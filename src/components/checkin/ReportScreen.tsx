"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useAppData } from "@/components/providers/AppDataProvider";
import { useSync } from "@/components/providers/SyncProvider";
import { Button } from "@/components/ui/button";
import { adjustedTargets } from "@/lib/ai/checkin";
import { jstTime } from "@/lib/ai/daily";
import {
  factsChanged,
  KIND_LABELS,
  latestPerPeriod,
  MAX_CUSTOM_DAYS,
  monthPeriod,
  periodLabel,
  periodProblem,
  periodStatus,
  REPORT_KINDS,
  reportGaps,
  shiftPeriod,
  trustedChangePct,
  weekPeriod,
  type ReportFacts,
  type ReportKind,
  type ReportPeriod,
} from "@/lib/ai/report";
import type { Target } from "@/lib/nutrition";
import { addDaysISO, todayISO } from "@/lib/prep";
import { aiKeys, useAiReports, useAiReportVersions, type AiReport } from "@/lib/queries/ai";
import { nutritionKeys, useTargets } from "@/lib/queries/nutrition";
import { PAIN_AREAS } from "@/lib/safety";
import { BODY_PARTS, jstDate } from "@/lib/sessions";
import { cn } from "@/lib/utils";
import { usePeriodFacts } from "./usePeriodFacts";

async function requestReport(facts: ReportFacts): Promise<AiReport> {
  const res = await fetch("/api/ai/report", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(facts),
  });
  const json = (await res.json().catch(() => null)) as {
    report?: AiReport;
    error?: string;
  } | null;
  if (!res.ok || !json?.report) throw new Error(json?.error ?? "振り返りを作れませんでした");
  return json.report;
}

/** Where each kind opens: the last one that is over, so the numbers are final. */
function initialPeriod(kind: ReportKind, today: string): ReportPeriod {
  if (kind === "week") return shiftPeriod(weekPeriod(today), -1);
  if (kind === "month") return shiftPeriod(monthPeriod(today), -1);
  return { kind, from: addDaysISO(today, -28), to: addDaysISO(today, -1) };
}

const same = (r: AiReport, p: ReportPeriod) =>
  r.kind === p.kind && r.period_start === p.from && r.period_end === p.to;
const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;
const madeAt = (iso: string) => `${md(jstDate(iso))} ${jstTime(iso)}`;
const signed = (n: number, digits = 1) =>
  `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(n).toFixed(digits)}`;

/** Reports by week, month or any period: the app's figures first, then the AI's review. */
export function ReportScreen() {
  const { aiEnabled } = useAppData();
  const queryClient = useQueryClient();
  const today = todayISO();
  const [period, setPeriod] = useState<ReportPeriod>(() => initialPeriod("week", today));
  const history = useAiReports();
  const problem = periodProblem(period, today);
  const { facts, failed } = usePeriodFacts(problem ? initialPeriod("week", today) : period, today);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Asked for on its own, so an old period shows its report however many came after it.
  const saved = useAiReportVersions(period);
  const versions = saved.data ?? [];
  const latest = versions[0] ?? null;
  const others = useMemo(
    () => latestPerPeriod(history.data ?? []).filter((r) => !same(r, period)),
    [history.data, period],
  );

  const status = periodStatus(period, today);
  const next = shiftPeriod(period, 1);
  const shown = problem ? null : facts;
  const stale = !!(latest && shown && factsChanged(latest.facts, shown));
  const lastWeek = initialPeriod("week", today);

  function go(p: ReportPeriod) {
    setError(null);
    setPeriod(p);
  }

  async function run() {
    if (!shown) return;
    if (!navigator.onLine) return setError("振り返りには通信が必要です");
    setError(null);
    setBusy(true);
    try {
      const report = await requestReport(shown);
      queryClient.setQueryData<AiReport[]>(aiKeys.reports, (list = []) => [report, ...list]);
      queryClient.setQueryData<AiReport[]>(
        aiKeys.versions(report.kind, report.period_start, report.period_end),
        (list = []) => [report, ...list],
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "振り返りを作れませんでした");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-bold">レポート</h1>
        <p className="text-muted text-xs leading-relaxed">
          週・月・好きな期間で、記録をまとめて振り返ります。数字はアプリが計算したものです。
        </p>
      </div>

      <div
        role="radiogroup"
        aria-label="期間の種類"
        className="border-border grid grid-cols-3 overflow-hidden rounded-md border"
      >
        {REPORT_KINDS.map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={k === period.kind}
            onClick={() => k !== period.kind && go(initialPeriod(k, today))}
            className={cn(
              "border-border h-12 border-l text-sm first:border-l-0",
              k === period.kind ? "bg-accent text-bg font-bold" : "text-muted",
            )}
          >
            {KIND_LABELS[k]}
          </button>
        ))}
      </div>

      {period.kind === "custom" ? (
        <div className="surface divide-border flex flex-col divide-y">
          {(["from", "to"] as const).map((key) => (
            <label key={key} className="flex h-14 items-center justify-between gap-4 px-4">
              <span className="shrink-0 text-sm">{key === "from" ? "始まり" : "終わり"}</span>
              <input
                type="date"
                max={today}
                value={period[key]}
                onChange={(e) => go({ ...period, [key]: e.target.value })}
                className="num bg-transparent text-right text-lg [color-scheme:dark] outline-none"
              />
            </label>
          ))}
          <p className="text-ghost px-4 py-2 text-xs">最長 {MAX_CUSTOM_DAYS} 日</p>
        </div>
      ) : (
        <div className="surface grid grid-cols-[3rem_1fr_3rem] items-center">
          <button
            type="button"
            aria-label="前の期間"
            onClick={() => go(shiftPeriod(period, -1))}
            className="text-muted flex size-12 items-center justify-center"
          >
            <ChevronLeft aria-hidden className="size-5" />
          </button>
          <p className="num text-center text-lg">{periodLabel(period)}</p>
          <button
            type="button"
            aria-label="次の期間"
            disabled={next.from > today}
            onClick={() => go(next)}
            className="text-muted flex size-12 items-center justify-center disabled:opacity-30"
          >
            <ChevronRight aria-hidden className="size-5" />
          </button>
        </div>
      )}

      {problem ? (
        <p className="text-warn text-sm">{problem}</p>
      ) : failed ? (
        <p className="text-warn text-sm">
          記録を読み込めませんでした。電波の良い場所で開き直してください
        </p>
      ) : !shown ? (
        <div className="surface h-64 animate-pulse" aria-busy />
      ) : (
        <>
          <p className="text-muted flex items-center gap-2 text-xs">
            <span
              className={cn(
                "border-border rounded-sm border px-1.5 py-0.5",
                status === "finished" ? "text-fg" : "text-warn",
              )}
            >
              {status === "finished" ? "確定" : "途中"}
            </span>
            {status === "finished"
              ? `${shown.days} 日間の記録`
              : `${shown.days} 日のうち ${shown.elapsed_days} 日分。今日の分は、日が変わってから入ります`}
          </p>

          <Figures f={shown} />
          <Gaps f={shown} />

          <section className="flex flex-col gap-3">
            <h2 className="text-muted text-xs">AI の振り返り</h2>
            {!aiEnabled ? (
              <div className="surface flex flex-col gap-3 px-4 py-4">
                <p className="text-sm">AI 機能がオフになっています。上の数字はそのまま使えます。</p>
                <Button asChild variant="secondary">
                  <Link href="/settings">設定でオンにする</Link>
                </Button>
              </div>
            ) : shown.elapsed_days === 0 ? (
              <p className="text-muted text-sm">この期間はまだ 1 日目です。明日から振り返れます</p>
            ) : (
              <>
                {saved.isPending ? (
                  <div className="surface h-24 animate-pulse" aria-busy />
                ) : saved.isError ? (
                  <p className="text-warn text-sm">
                    保存済みの振り返りを読み込めませんでした。電波の良い場所で開き直してください
                  </p>
                ) : latest ? (
                  <>
                    <p className="text-ghost text-xs">
                      <span className="num">{madeAt(latest.created_at)}</span> に作成
                      {latest.is_partial && "（期間の途中の記録で作ったもの）"}
                    </p>
                    <ReportView report={latest} />
                    {latest.kind === "week" &&
                      latest.period_start === lastWeek.from &&
                      latest.kcal_delta !== 0 && <Adjustment report={latest} />}
                    {(stale || (latest.is_partial && status === "finished")) && (
                      <p className="border-warn text-muted border-l-2 pl-2 text-xs leading-relaxed">
                        {stale
                          ? "この振り返りを作ったあとで、記録が変わっています。作り直すと今の記録で書き直します。"
                          : "期間が終わりました。作り直すと、確定した記録で書き直します。"}
                        前の版は消えません。
                      </p>
                    )}
                    <Button
                      variant={stale ? "primary" : "ghost"}
                      onClick={() => void run()}
                      disabled={busy}
                    >
                      {busy ? "作り直し中…" : "今の記録で作り直す"}
                    </Button>
                  </>
                ) : (
                  <div className="surface flex flex-col gap-3 px-4 py-4">
                    <p className="text-muted text-sm leading-relaxed">
                      上の数字を AI が読み、気づいた点と次への提案を書きます。
                      {shown.partial && "途中の期間は「ここまでの記録」として書きます。"}
                    </p>
                    <Button onClick={() => void run()} disabled={busy}>
                      {busy ? "振り返り中…" : "AI に振り返ってもらう"}
                    </Button>
                  </div>
                )}
                {error && <p className="text-warn text-sm">{error}</p>}
                {versions.length > 1 && (
                  <details className="surface px-4 py-1">
                    <summary className="text-muted flex min-h-12 cursor-pointer items-center text-sm">
                      以前の版（{versions.length - 1}）
                    </summary>
                    <div className="divide-border flex flex-col divide-y pb-2">
                      {versions.slice(1).map((v) => (
                        <div key={v.id} className="flex flex-col gap-2 py-3">
                          <p className="text-ghost text-xs">
                            <span className="num">{madeAt(v.created_at)}</span> に作成
                            {v.is_partial && "（途中）"}
                          </p>
                          <ReportView report={v} compact />
                        </div>
                      ))}
                    </div>
                  </details>
                )}
              </>
            )}
          </section>
        </>
      )}

      {others.length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="text-muted text-xs">これまでのレポート</h2>
          <ul className="surface divide-border flex flex-col divide-y">
            {others.slice(0, 20).map((r) => {
              const p = { kind: r.kind, from: r.period_start, to: r.period_end };
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    onClick={() => {
                      go(p);
                      window.scrollTo({ top: 0 });
                    }}
                    className="grid min-h-14 w-full grid-cols-[1fr_1.25rem] items-center gap-2 px-4 py-2 text-left"
                  >
                    <span className="flex flex-col gap-0.5">
                      <span className="text-sm">
                        <span className="text-muted mr-2 text-xs">{KIND_LABELS[r.kind]}</span>
                        <span className="num text-base">{periodLabel(p)}</span>
                        {r.is_partial && <span className="text-ghost ml-2 text-xs">途中</span>}
                      </span>
                      <span className="text-ghost line-clamp-1 text-xs">{r.result.summary}</span>
                    </span>
                    <ChevronRight aria-hidden className="text-ghost size-5" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

function Row({
  label,
  value,
  unit,
  note,
}: {
  label: string;
  value: string;
  unit?: string;
  note?: string;
}) {
  return (
    <li className="border-border grid grid-cols-[1fr_auto] items-baseline gap-x-3 border-b py-2 last:border-b-0">
      <span className="text-sm">{label}</span>
      <span className="num text-right text-lg">
        {value}
        {unit && <span className="text-muted ml-0.5 text-[11px]">{unit}</span>}
      </span>
      {note && <span className="text-ghost col-span-2 text-xs leading-relaxed">{note}</span>}
    </li>
  );
}

function Card({
  title,
  basis,
  children,
}: {
  title: string;
  basis: string;
  children: React.ReactNode;
}) {
  return (
    <section className="surface flex flex-col px-4 py-3">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-base font-bold">{title}</h2>
        <span className="text-ghost num text-xs">{basis}</span>
      </div>
      <ul className="flex flex-col">{children}</ul>
    </section>
  );
}

const n0 = (n: number) => Math.round(n).toLocaleString("ja-JP");

/** The app's own figures, each with how many days of records it rests on. */
function Figures({ f }: { f: ReportFacts }) {
  const change = trustedChangePct(f);
  const parts = f.training.parts.filter((p) => p.sets > 0);
  const { avg, target_avg: target } = f.nutrition;
  const c = f.condition;
  return (
    <div className="flex flex-col gap-3">
      {f.weight.avg !== null && (
        <Card title="体重" basis={`${f.weight.days} 日分`}>
          <Row label="平均" value={f.weight.avg.toFixed(1)} unit="kg" />
          {change !== null && f.weight.prev_avg !== null && (
            <Row
              label="前の期間の平均との差"
              value={signed(change, 2)}
              unit="%"
              note={`前の期間の平均 ${f.weight.prev_avg.toFixed(1)} kg（${f.weight.prev_days} 日分）`}
            />
          )}
          {f.kind !== "week" && f.weight.rate_pct_per_week !== null && (
            <Row
              label="1 週間あたりの変化"
              value={signed(f.weight.rate_pct_per_week, 2)}
              unit="%/週"
              note="記録が 3 日以上ある最初の週と最後の週の、週平均どうしを比べています"
            />
          )}
        </Card>
      )}

      {avg && (
        <Card title="食事" basis={`${f.nutrition.days_logged} 日分`}>
          <Row
            label="カロリーの平均"
            value={n0(avg.kcal)}
            unit="kcal"
            note={target ? `同じ日の目標の平均 ${n0(target.kcal)} kcal` : undefined}
          />
          <Row
            label="P / F / C の平均"
            value={`${n0(avg.protein_g)} / ${n0(avg.fat_g)} / ${n0(avg.carb_g)}`}
            unit="g"
            note={
              target
                ? `同じ日の目標の平均 ${n0(target.protein_g)} / ${n0(target.fat_g)} / ${n0(target.carb_g)} g`
                : undefined
            }
          />
        </Card>
      )}

      {f.training.sessions > 0 && (
        <Card title="トレーニング" basis={`${f.training.sessions} 回`}>
          <Row
            label="セット数"
            value={n0(f.training.hard_sets)}
            unit="セット"
            note={
              f.partial
                ? "ウォームアップを除く。期間の途中なので、前の期間とは比べていません"
                : `ウォームアップを除く。前の期間は ${n0(f.training.prev_hard_sets)} セット`
            }
          />
          {parts.length > 0 && (
            <Row
              label="部位ごと"
              value={parts
                .map(
                  (p) => `${BODY_PARTS.find((b) => b.key === p.part)?.label ?? p.part} ${p.sets}`,
                )
                .join("　")}
            />
          )}
        </Card>
      )}

      {c.days > 0 && (
        <Card title="コンディション" basis={`${c.days} 日分`}>
          {(
            [
              ["睡眠", c.sleep, c.prev_sleep],
              ["気分", c.mood, c.prev_mood],
              ["活力", c.energy, c.prev_energy],
            ] as const
          ).map(
            ([label, v, prev]) =>
              v !== null && (
                <Row
                  key={label}
                  label={label}
                  value={v.toFixed(1)}
                  unit="/5"
                  note={prev !== null ? `前の期間 ${prev.toFixed(1)}` : undefined}
                />
              ),
          )}
          {c.rhr !== null && (
            <Row
              label="安静時心拍"
              value={n0(c.rhr)}
              unit="拍/分"
              note={c.prev_rhr !== null ? `前の期間 ${n0(c.prev_rhr)}` : undefined}
            />
          )}
          {f.pain.length > 0 && (
            <Row
              label="痛みを記録した日"
              value={f.pain
                .map(
                  (p) => `${PAIN_AREAS.find((a) => a.key === p.area)?.label ?? p.area} ${p.days}日`,
                )
                .join("　")}
            />
          )}
        </Card>
      )}
    </div>
  );
}

function Gaps({ f }: { f: ReportFacts }) {
  // Being part-way through is already said next to the period.
  const gaps = reportGaps(f).filter((g) => g.area !== "期間");
  if (gaps.length === 0) return null;
  return (
    <section className="surface flex flex-col gap-2 px-4 py-3">
      <h2 className="text-base font-bold">分析できなかったこと</h2>
      <ul className="flex flex-col gap-1.5">
        {gaps.map((g) => (
          <li key={g.area + g.text} className="grid grid-cols-[5.5rem_1fr] gap-2 text-sm">
            <span className="text-muted text-xs leading-6">{g.area}</span>
            <span className="leading-relaxed">{g.text}</span>
          </li>
        ))}
      </ul>
      <p className="text-ghost text-xs leading-relaxed">
        記録が少ないところは、推測で埋めずにそのまま出しています。
      </p>
    </section>
  );
}

function ReportView({ report, compact = false }: { report: AiReport; compact?: boolean }) {
  const { result } = report;
  return (
    <div className="flex flex-col gap-4">
      <p
        className={
          compact ? "text-sm leading-relaxed" : "surface px-4 py-4 text-base leading-relaxed"
        }
      >
        {result.summary}
      </p>

      {result.points.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="text-muted text-xs">気づいた点</h3>
          {result.points.map((p, i) => (
            <div key={i} className="surface flex flex-col gap-1 px-4 py-3">
              <span className="text-muted text-xs">{p.area}</span>
              <p className="text-sm leading-relaxed">{p.text}</p>
            </div>
          ))}
        </section>
      )}

      {result.actions.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="text-muted text-xs">次への提案</h3>
          {result.actions.map((a, i) => (
            <div key={i} className="surface flex flex-col gap-1 px-4 py-3">
              <p className="text-sm leading-relaxed font-bold">{a.text}</p>
              <p className="text-muted text-xs leading-relaxed">{a.reason}</p>
            </div>
          ))}
        </section>
      )}

      {!compact && (
        <p className="text-ghost text-xs leading-relaxed">
          AI による振り返りです。体調に不安があるときは、専門家に相談してください。
        </p>
      )}
    </div>
  );
}

/** The rule-based calorie change, applied only when the user says so. */
function Adjustment({ report }: { report: AiReport }) {
  const { userId } = useAppData();
  const { write } = useSync();
  const queryClient = useQueryClient();
  const targets = useTargets();
  const today = todayISO();
  const [done, setDone] = useState(!!report.applied_at);
  const next = targets.data ? adjustedTargets(targets.data, today, report.kcal_delta) : null;
  const sign = report.kcal_delta > 0 ? "+" : "";

  async function apply() {
    if (!next) return;
    queryClient.setQueryData<Target[]>(nutritionKeys.targets, (t) => [
      ...next.map((r) => ({ ...r, effective_from: today })),
      ...(t ?? []).filter((x) => x.effective_from !== today),
    ]);
    await write({
      table: "nutrition_targets",
      kind: "upsert",
      onConflict: "user_id,effective_from,day_type",
      payload: next.map((r) => ({ ...r, user_id: userId, effective_from: today })),
    });
    await write({
      table: "ai_reports",
      kind: "update",
      match: { id: report.id },
      payload: { applied_at: new Date().toISOString() },
    });
    setDone(true);
    void queryClient.invalidateQueries({ queryKey: aiKeys.reports });
  }

  return (
    <section className="surface flex flex-col gap-3 px-4 py-4">
      <h3 className="text-sm font-bold">
        カロリー目標の調整{" "}
        <span className="num">
          {sign}
          {report.kcal_delta}kcal
        </span>
      </h3>
      {report.result.adjustment_note && (
        <p className="text-muted text-sm leading-relaxed">{report.result.adjustment_note}</p>
      )}
      {next ? (
        <p className="num text-muted text-xs">
          {next
            .map(
              (t) =>
                `${t.day_type === "train" ? "トレ日" : "オフ日"} ${t.kcal}kcal（炭水化物 ${t.carb_g}g）`,
            )
            .join("　")}
        </p>
      ) : (
        <p className="text-muted text-xs">
          今の目標からは調整できません。目標は食事タブから見直してください。
        </p>
      )}
      {done ? (
        <p className="text-muted text-sm">今日から目標に反映しました</p>
      ) : (
        next && <Button onClick={() => void apply()}>今日から目標に反映する</Button>
      )}
    </section>
  );
}
