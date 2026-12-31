"use client";

import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useAppData } from "@/components/providers/AppDataProvider";
import {
  bests,
  exerciseDays,
  metricChange,
  metricValue,
  METRICS,
  MIN_DROP_DAYS,
  MIN_REST_PAIRS,
  prHistory,
  repDropoff,
  restEffect,
  type Metric,
} from "@/lib/exercise-analysis";
import { comparable, contextGroups, contextLabel } from "@/lib/load-context";
import { assignmentOf, detailLabel } from "@/lib/muscle-detail";
import { plateauNote } from "@/lib/plateau";
import { addDaysISO, todayISO } from "@/lib/prep";
import { useGyms } from "@/lib/queries/gyms";
import { useExerciseHistory, useExercises } from "@/lib/queries/training";
import { formatRest } from "@/lib/rest-timer";
import { SET_TYPES } from "@/lib/strength";
import { cn } from "@/lib/utils";
import { MetricChart } from "./MetricChart";
import { MuscleEditor } from "./MuscleEditor";

const PERIODS = [
  { key: "3m", label: "3か月", days: 91 },
  { key: "6m", label: "6か月", days: 182 },
  { key: "1y", label: "1年", days: 365 },
  { key: "all", label: "すべて", days: null },
] as const;

const PLATEAU_MIN = 5;
const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;
const ymd = (d: string) => `${d.slice(0, 4)}/${md(d)}`;
const n1 = (n: number) => Number(n.toFixed(1)).toLocaleString("ja-JP");
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${n1(Math.abs(n))}`;

function Chips<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { key: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="-mx-1 flex gap-1.5 overflow-x-auto px-1">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          role="radio"
          aria-checked={o.key === value}
          onClick={() => onChange(o.key)}
          className={cn(
            "h-12 shrink-0 rounded-md border px-3 text-sm",
            o.key === value
              ? "border-accent bg-accent text-bg font-bold"
              : "border-border text-muted",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="surface flex flex-col gap-2.5 px-4 py-3">
      <h2 className="text-base font-bold">{title}</h2>
      {children}
    </section>
  );
}

const Basis = ({ children }: { children: React.ReactNode }) => (
  <p className="text-ghost text-xs leading-relaxed">{children}</p>
);

/** One exercise: trends, bests, plateau, rep drop-off and rest, all from the logged sets. */
export function ExerciseAnalysis({ exerciseId }: { exerciseId: string }) {
  const { trainingPhase, userId } = useAppData();
  const [editingMuscles, setEditingMuscles] = useState(false);
  const exercises = useExercises();
  const history = useExerciseHistory([exerciseId]);
  const [metric, setMetric] = useState<Metric>("e1rm");
  const [period, setPeriod] = useState<(typeof PERIODS)[number]["key"]>("3m");

  const gyms = useGyms();
  const [picked, setPicked] = useState<string | null>(null);

  const exercise = exercises.data?.find((e) => e.id === exerciseId);
  const equipment = exercise?.equipment;
  // Records written a different way (or, for machines, at another gym) are never mixed.
  const groups = useMemo(
    () => contextGroups(history.data ?? [], equipment),
    [history.data, equipment],
  );
  const group = groups.find((g) => g.key === picked) ?? groups[0];
  const all = useMemo(
    () => exerciseDays(group ? comparable(history.data ?? [], group, equipment) : []),
    [history.data, group, equipment],
  );
  const span = PERIODS.find((p) => p.key === period)!;
  const from = span.days === null ? "" : addDaysISO(todayISO(), -span.days);
  const days = all.filter((d) => d.date >= from);

  const back = (
    <Link
      href="/analysis"
      className="text-muted -ml-1 flex h-12 w-fit items-center gap-0.5 pr-3 text-sm"
    >
      <ChevronLeft aria-hidden className="size-5" />
      分析
    </Link>
  );

  if (history.isError || exercises.isError) {
    return (
      <div className="flex flex-col gap-3">
        {back}
        <p className="text-warn text-sm">
          読み込めませんでした。電波の良い場所で開き直してください
        </p>
      </div>
    );
  }
  if (history.isPending || exercises.isPending) {
    return (
      <div className="flex flex-col gap-3">
        {back}
        <div className="surface h-64 animate-pulse" aria-busy />
      </div>
    );
  }
  if (!exercise) {
    return (
      <div className="flex flex-col gap-3">
        {back}
        <p className="text-muted text-sm">この種目は見つかりませんでした</p>
      </div>
    );
  }

  const gymName = (id: string) => gyms.data?.find((g) => g.id === id)?.name;
  const groupLabel = (g: (typeof groups)[number]) =>
    contextLabel(g, gymName) || (groups.length > 1 ? "未設定" : "");
  const muscles = assignmentOf(exercise);
  const own = exercise.user_id === userId;
  const meta = METRICS.find((m) => m.key === metric)!;
  const change = metricChange(days, metric);
  const best = bests(all);
  const prs = prHistory(all);
  const e1rms = all.flatMap((d) => (d.e1rmKg === null ? [] : [d.e1rmKg]));
  const plateau = plateauNote(e1rms, trainingPhase);
  const drop = repDropoff(all);
  const rest = restEffect(all);
  const short = rest.buckets[0]!;
  const long = rest.buckets.at(-1)!;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col">
        {back}
        <h1 className="text-xl font-bold">{exercise.name_ja}</h1>
        <p className="text-muted text-xs leading-relaxed">
          {muscles.prime.length > 0
            ? `主動筋 ${muscles.prime.map(detailLabel).join("、")}`
            : "細かい部位が未設定"}
          {muscles.assist.length > 0 && `・補助 ${muscles.assist.map(detailLabel).join("、")}`}
          {`・記録 ${all.length} 回`}
        </p>
        {own && (
          <button
            type="button"
            onClick={() => setEditingMuscles(true)}
            className="text-muted h-12 w-fit text-sm underline underline-offset-4"
          >
            {muscles.prime.length > 0 ? "使う部位を変える" : "使う部位を決める"}
          </button>
        )}
        {editingMuscles && (
          <MuscleEditor exercise={exercise} onClose={() => setEditingMuscles(false)} />
        )}
      </div>

      {groups.length > 1 && group && (
        <section className="flex flex-col gap-1.5">
          <Chips
            label="どの記録を見るか"
            options={groups.map((g) => ({ key: g.key, label: groupLabel(g) }))}
            value={group.key}
            onChange={setPicked}
          />
          <Basis>
            ジム（マシン・ケーブルの種目）や重さの書き方が違う記録は、数字の意味が違うため分けて出しています。
          </Basis>
        </section>
      )}
      {groups.length === 1 && group && groupLabel(group) && (
        <p className="text-muted text-xs">{groupLabel(group)}の記録</p>
      )}

      {all.length === 0 ? (
        <div className="surface px-4 py-4">
          <p className="text-muted text-sm leading-relaxed">
            まだ記録がありません。この種目をトレーニングで記録すると、ここに推移が出ます。
          </p>
        </div>
      ) : (
        <>
          <section className="surface grid grid-cols-2 gap-3 px-4 py-3">
            <div className="flex flex-col">
              <span className="text-muted text-[11px]">推定1RM の最高</span>
              <span className="num text-2xl leading-tight">
                {best.e1rm ? n1(best.e1rm.valueKg) : "—"}
                <span className="text-muted ml-0.5 text-xs">kg</span>
              </span>
              <span className="text-ghost num text-[11px]">
                {best.e1rm ? `${ymd(best.e1rm.date)}・${best.e1rm.set}` : "重量の記録なし"}
              </span>
            </div>
            <div className="flex flex-col">
              <span className="text-muted text-[11px]">最高重量</span>
              <span className="num text-2xl leading-tight">
                {best.weight ? n1(best.weight.valueKg) : "—"}
                <span className="text-muted ml-0.5 text-xs">kg</span>
              </span>
              <span className="text-ghost num text-[11px]">
                {best.weight
                  ? `${ymd(best.weight.date)}・${best.weight.reps} 回`
                  : "重量の記録なし"}
              </span>
            </div>
          </section>

          <Section title="推移">
            <Chips label="見る数字" options={METRICS} value={metric} onChange={setMetric} />
            {days.length > 0 ? (
              <MetricChart
                points={days.map((d) => ({ date: d.date, value: metricValue(d, metric) }))}
                label={`${exercise.name_ja}の${meta.label}`}
                unit={meta.unit === "kg" ? "kg" : ""}
              />
            ) : (
              <p className="text-muted py-6 text-sm">この期間の記録はありません</p>
            )}
            <Chips label="期間" options={PERIODS} value={period} onChange={setPeriod} />
            {change ? (
              <p className="text-sm leading-relaxed">
                {md(change.from.date)} の{" "}
                <span className="num text-base">{n1(change.from.value)}</span> から{" "}
                {md(change.to.date)} の <span className="num text-base">{n1(change.to.value)}</span>{" "}
                {meta.unit}（<span className="num text-base">{signed(change.diff)}</span>
                {change.pct !== null && `、${signed(change.pct)}%`}）
              </p>
            ) : (
              days.length > 0 && (
                <p className="text-muted text-sm">比べるには 2 回分の記録が必要です</p>
              )
            )}
            <Basis>
              ウォームアップを除いた、回数を記録したセットから計算しています。推定1RM は「重量 ×（1
              ＋ 回数 ÷ 30）」の最も高いセットです。
            </Basis>
          </Section>

          <Section title="停滞のサイン">
            {plateau ? (
              <>
                <p className="text-warn text-sm font-bold">{plateau.title}</p>
                <ul className="flex flex-col gap-1">
                  {plateau.suggestions.map((s) => (
                    <li key={s} className="border-border border-l-2 pl-2 text-sm leading-relaxed">
                      {s}
                    </li>
                  ))}
                </ul>
                <Basis>{plateau.reason}</Basis>
              </>
            ) : e1rms.length < PLATEAU_MIN ? (
              <p className="text-muted text-sm leading-relaxed">
                重量を記録した日が {PLATEAU_MIN} 回たまると判定します（今 {e1rms.length} 回）
              </p>
            ) : (
              <>
                <p className="text-sm">今は出ていません</p>
                <Basis>
                  {trainingPhase === "cut"
                    ? "減量中は維持できていれば十分として、直近 3 回の推定1RM の平均が以前の最高より 5% 以上低いときだけ知らせます。"
                    : "直近 3 回のうちに、それ以前の推定1RM の最高を超えた日があるためです。"}
                </Basis>
              </>
            )}
          </Section>

          <Section title="自己ベストの更新">
            {prs.length > 0 ? (
              <ul className="flex flex-col">
                {prs.slice(0, 8).map((p) => (
                  <li
                    key={`${p.date}${p.kind}`}
                    className="border-border grid grid-cols-[4.5rem_1fr_auto] items-baseline gap-2 border-b py-2 last:border-b-0"
                  >
                    <span className="num text-muted text-sm">{ymd(p.date).slice(2)}</span>
                    <span className="text-sm">
                      {p.kind === "e1rm" ? "推定1RM" : "最高重量"}
                      <span className="text-ghost num ml-1.5 text-xs">{p.set}</span>
                    </span>
                    <span className="num text-base">
                      {n1(p.valueKg)}
                      <span className="text-accent ml-1.5 text-sm">+{n1(p.gainKg)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted text-sm">
                {all.length < 2
                  ? "2 回目の記録から、更新した日をここに残します"
                  : "初回の記録を超えた日はまだありません"}
              </p>
            )}
            <Basis>
              初めて記録した日を基準に、それまでの最高を超えた日だけを新しい順に並べています。
            </Basis>
          </Section>

          <Section title="セットごとの回数">
            {drop.days.length > 0 ? (
              <>
                <ul className="flex flex-col gap-1.5">
                  {drop.days.map((d) => (
                    <li key={d.date} className="grid grid-cols-[3rem_4.5rem_1fr] items-baseline">
                      <span className="num text-muted text-sm">{md(d.date)}</span>
                      <span className="num text-sm">{n1(d.weightKg)}kg</span>
                      <span className="num text-base">{d.reps.join(" → ")}</span>
                    </li>
                  ))}
                </ul>
                {drop.avgDropPct !== null ? (
                  <p className="text-sm leading-relaxed">
                    1 セット目から最後のセットまでに、回数は平均{" "}
                    <span className="num text-base">{drop.avgDropPct}</span>% 落ちています。
                    {drop.avgDropPct >= 30 &&
                      "落ち方が大きめなので、休憩を延ばすか、2 セット目からの重量を少し下げると回数を保ちやすくなります。"}
                    {drop.avgDropPct <= 10 &&
                      "ほとんど落ちていないので、1 セット目の回数か重量を上げる余地があるか確かめてみてください。"}
                  </p>
                ) : (
                  <p className="text-muted text-sm">
                    平均は {MIN_DROP_DAYS} 回分たまると出します（今 {drop.days.length} 回）
                  </p>
                )}
              </>
            ) : (
              <p className="text-muted text-sm leading-relaxed">
                同じ重量で 2 セット以上続けた日があると表示します
              </p>
            )}
            <Basis>
              その日の最初の重量で行った通常・限界のセットだけを、行った順に並べています（直近{" "}
              {drop.days.length || 5} 回）。ドロップセットなどは含みません。
            </Basis>
          </Section>

          <Section title="休憩と回数">
            {rest.enough ? (
              <>
                <ul className="flex flex-col">
                  {rest.buckets.map((b) => (
                    <li
                      key={b.key}
                      className="border-border grid grid-cols-[5rem_1fr_auto] items-baseline gap-2 border-b py-2 last:border-b-0"
                    >
                      <span className="text-sm">{b.label}</span>
                      <span className="text-ghost num text-xs">
                        {b.pairs} 組{b.avgRestSec !== null && `・平均 ${formatRest(b.avgRestSec)}`}
                      </span>
                      <span className="num text-base">
                        {b.keptPct !== null ? `${b.keptPct}%` : "—"}
                      </span>
                    </li>
                  ))}
                </ul>
                {short.keptPct !== null &&
                  long.keptPct !== null &&
                  long.keptPct - short.keptPct >= 10 && (
                    <p className="text-sm leading-relaxed">
                      この種目は、休憩が 3 分以上のときのほうが回数を保てています（{long.keptPct}%
                      と {short.keptPct}%）。
                    </p>
                  )}
              </>
            ) : (
              <p className="text-muted text-sm leading-relaxed">
                同じ重量で続けた 2 セットの組が {MIN_REST_PAIRS} 組たまると表示します（今{" "}
                {rest.pairs} 組）
              </p>
            )}
            <Basis>
              前のセットの回数を 100%
              として、次のセットで保てた割合です。休憩はセット完了を押した時刻の間隔で、15
              分を超えるものは除いています。組が 3 つ未満の区分は「—」です。
            </Basis>
          </Section>

          <Section title="最近の記録">
            <ul className="flex flex-col">
              {[...all]
                .reverse()
                .slice(0, 5)
                .map((d) => (
                  <li key={d.workoutId} className="border-border border-b last:border-b-0">
                    <Link
                      href={`/report/${d.date}`}
                      className="flex min-h-12 flex-col justify-center gap-0.5 py-2"
                    >
                      <span className="num text-muted text-xs">{ymd(d.date)}</span>
                      <span className="num text-sm leading-relaxed">
                        {d.sets
                          .map((s) => {
                            const type = SET_TYPES.find((t) => t.key === s.set_type)?.short;
                            return `${s.weight_kg == null ? "—" : n1(s.weight_kg)}×${s.reps ?? "—"}${type ? type : ""}`;
                          })
                          .join("　")}
                      </span>
                    </Link>
                  </li>
                ))}
            </ul>
            <Basis>
              重量 × 回数。W はウォームアップ、F は限界、D はドロップ。日付を押すと日報を開きます。
            </Basis>
          </Section>
        </>
      )}
    </div>
  );
}
