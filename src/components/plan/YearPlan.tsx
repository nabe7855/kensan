"use client";

import { ChevronLeft, ChevronRight, Trash2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useContestActions } from "@/components/contest/useContestActions";
import { useAppData } from "@/components/providers/AppDataProvider";
import { Button } from "@/components/ui/button";
import { countdownLabel } from "@/lib/contest";
import { todayISO } from "@/lib/prep";
import { useContests, useSeasonPhases } from "@/lib/queries/contests";
import {
  dayAfter,
  daysInclusive,
  PHASE_KINDS,
  PHASE_LABELS,
  phaseProblem,
  seasonNow,
  sortPhases,
  unplannedDays,
  yearTimeline,
  type PhaseKind,
  type SeasonPhase,
} from "@/lib/season";
import { cn } from "@/lib/utils";

// One accent, told apart by strength and outline; the label under the bar names each phase.
const BAR: Record<PhaseKind, string> = {
  bulk: "bg-accent/30",
  maintain: "bg-border",
  cut: "bg-accent/65",
  peak: "bg-accent",
  recover: "border-ghost border bg-transparent",
};
const SETTING_LABELS: Record<string, string> = { bulk: "増量", maintain: "維持", cut: "減量" };
const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;
const ymd = (d: string) => d.replaceAll("-", "/");
const weeks = (days: number) =>
  days < 14 ? `${days} 日` : `${Math.round((days / 7) * 10) / 10} 週`;
const field =
  "border-border bg-bg text-fg focus:border-accent h-12 rounded-md border px-3 text-base focus:outline-none [color-scheme:dark]";

function PhaseForm({
  phase,
  others,
  onDone,
}: {
  phase: SeasonPhase;
  others: SeasonPhase[];
  onDone: () => void;
}) {
  const { savePhase } = useContestActions();
  const [draft, setDraft] = useState(phase);
  const problem = phaseProblem(draft, others);
  const days = problem ? null : daysInclusive(draft.start_date, draft.end_date);

  return (
    <form
      className="surface flex flex-col gap-3 px-4 py-4"
      onSubmit={async (e) => {
        e.preventDefault();
        if (problem) return;
        await savePhase({ ...draft, note: draft.note?.trim() || null });
        onDone();
      }}
    >
      <div className="grid grid-cols-5 gap-1" role="group" aria-label="期間の種類">
        {PHASE_KINDS.map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={draft.kind === k}
            onClick={() => setDraft((d) => ({ ...d, kind: k }))}
            className={cn(
              "h-12 rounded-md border text-sm",
              draft.kind === k ? "border-accent text-accent font-bold" : "border-border text-muted",
            )}
          >
            {PHASE_LABELS[k]}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1">
          <span className="text-muted text-xs">開始日</span>
          <input
            type="date"
            required
            value={draft.start_date}
            onChange={(e) => setDraft((d) => ({ ...d, start_date: e.target.value }))}
            className={cn(field, "num")}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-muted text-xs">終了日</span>
          <input
            type="date"
            required
            value={draft.end_date}
            onChange={(e) => setDraft((d) => ({ ...d, end_date: e.target.value }))}
            className={cn(field, "num")}
          />
        </label>
      </div>
      <label className="flex flex-col gap-1">
        <span className="text-muted text-xs">メモ（任意）</span>
        <input
          maxLength={200}
          value={draft.note ?? ""}
          onChange={(e) => setDraft((d) => ({ ...d, note: e.target.value }))}
          placeholder="週 +0.25% を目安に、など"
          className={field}
        />
      </label>
      <p className={cn("text-xs", problem ? "text-warn" : "text-muted")}>
        {problem ?? `${weeks(days!)}（${days} 日）`}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="ghost" onClick={onDone}>
          やめる
        </Button>
        <Button type="submit" disabled={!!problem}>
          保存する
        </Button>
      </div>
    </form>
  );
}

/** The year around the contests: phases the person plans, on one line with the contest days. */
export function YearPlan() {
  const today = todayISO();
  const { trainingPhase } = useAppData();
  const phases = useSeasonPhases();
  const contests = useContests();
  const { removePhase } = useContestActions();
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [editing, setEditing] = useState<SeasonPhase | null>(null);

  const all = phases.data ?? [];
  const list = contests.data ?? [];
  const line = yearTimeline(all, list, year);
  const now = seasonNow(all, today);
  const todayLeft = line.todayLeft(today);
  const inYear = sortPhases(all).filter(
    (p) => p.start_date <= `${year}-12-31` && p.end_date >= `${year}-01-01`,
  );
  const gap = unplannedDays(all, year);
  const differs =
    now.current &&
    now.current.kind in SETTING_LABELS &&
    trainingPhase &&
    trainingPhase !== now.current.kind;

  function add() {
    const last = sortPhases(all).at(-1);
    const start = last && last.end_date >= today ? dayAfter(last.end_date) : today;
    setEditing({
      id: crypto.randomUUID(),
      kind: "maintain",
      start_date: start,
      end_date: start,
      note: null,
    });
  }

  if (phases.isPending || contests.isPending)
    return <div className="surface h-64 animate-pulse" aria-busy />;
  if (phases.isError || contests.isError)
    return (
      <p className="text-warn text-sm">読み込めませんでした。電波の良い場所で開き直してください</p>
    );

  return (
    <div className="flex flex-col gap-5 pb-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-bold">年間計画</h1>
        <p className="text-muted text-xs leading-relaxed">
          大会に向けた 1
          年の流れを、自分で決めて置いておく場所です。ここで決めても、栄養目標や設定は自動では変わりません。
        </p>
      </div>

      <section className="surface flex flex-col gap-1 px-4 py-4" aria-label="今の期間">
        <p className="text-muted text-xs">今</p>
        {now.current ? (
          <>
            <p className="text-lg font-bold">
              {PHASE_LABELS[now.current.kind]}
              <span className="num text-muted ml-2 text-sm font-normal">
                {md(now.current.start_date)}〜{md(now.current.end_date)}・残り{" "}
                {now.current.daysLeft} 日
              </span>
            </p>
            {now.current.note && <p className="text-muted text-xs">{now.current.note}</p>}
          </>
        ) : (
          <p className="text-ghost text-base">未設定</p>
        )}
        {now.next && (
          <p className="num text-muted text-xs">
            次は {PHASE_LABELS[now.next.kind]}（{md(now.next.start_date)} から・あと{" "}
            {now.next.startsIn} 日）
          </p>
        )}
        {differs && (
          <p className="text-muted mt-1 text-xs leading-relaxed">
            設定の時期は「{SETTING_LABELS[trainingPhase] ?? trainingPhase}
            」のままです。計画に合わせるときは
            <Link href="/settings" className="text-accent underline underline-offset-4">
              設定
            </Link>
            で変えられます。
          </p>
        )}
      </section>

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <button
            type="button"
            aria-label="前の年"
            onClick={() => setYear((y) => y - 1)}
            className="text-muted flex size-12 items-center justify-center"
          >
            <ChevronLeft aria-hidden className="size-5" />
          </button>
          <h2 className="num text-2xl">{year}</h2>
          <button
            type="button"
            aria-label="次の年"
            onClick={() => setYear((y) => y + 1)}
            className="text-muted flex size-12 items-center justify-center"
          >
            <ChevronRight aria-hidden className="size-5" />
          </button>
        </div>

        <div className="surface px-3 pt-8 pb-3" aria-hidden>
          <div className="relative h-6">
            <div className="bg-card border-border absolute inset-0 rounded-sm border" />
            {line.bars.map((b) => (
              <span
                key={b.phase.id}
                style={{ left: `${b.left}%`, width: `${b.width}%` }}
                className={cn("absolute inset-y-0 rounded-sm", BAR[b.phase.kind])}
              />
            ))}
            {line.months.slice(1).map((m) => (
              <span
                key={m.month}
                style={{ left: `${m.left}%` }}
                className="bg-bg/60 absolute inset-y-0 w-px"
              />
            ))}
            {line.marks.map((m) => (
              <span
                key={m.contest.id}
                style={{ left: `${m.left}%` }}
                className="bg-fg absolute -top-2 -bottom-1 w-0.5"
              />
            ))}
            {todayLeft !== null && (
              <span
                style={{ left: `${todayLeft}%` }}
                className="text-accent num absolute -top-7 -translate-x-1/2 text-[10px] whitespace-nowrap"
              >
                今日
                <span className="bg-accent absolute top-4 left-1/2 h-9 w-px" />
              </span>
            )}
          </div>
          <div className="relative mt-1 h-4">
            {line.months.map((m) => (
              <span
                key={m.month}
                style={{ left: `${m.left}%` }}
                className="num text-ghost absolute text-[10px]"
              >
                {m.month}
              </span>
            ))}
          </div>
        </div>
        <p className="text-ghost text-xs">
          色の濃さが期間の種類（下の一覧と同じ）、白い線が大会の日です。
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-base font-bold">{year} 年の期間</h2>
        {inYear.length === 0 && !editing && (
          <p className="text-ghost text-sm">この年の期間は未設定です</p>
        )}
        <ul className="flex flex-col gap-1.5">
          {inYear.map((p) =>
            editing?.id === p.id ? (
              <li key={p.id}>
                <PhaseForm phase={editing} others={all} onDone={() => setEditing(null)} />
              </li>
            ) : (
              <li key={p.id} className="surface flex min-h-14 items-center gap-3 pl-3">
                <span aria-hidden className={cn("h-8 w-2 shrink-0 rounded-sm", BAR[p.kind])} />
                <button
                  type="button"
                  onClick={() => setEditing(p)}
                  className="flex min-h-14 min-w-0 flex-1 flex-col justify-center py-2 text-left"
                >
                  <span className="text-base font-bold">
                    {PHASE_LABELS[p.kind]}
                    {p.start_date <= today && today <= p.end_date && (
                      <span className="text-accent ml-2 text-xs font-normal">今ここ</span>
                    )}
                  </span>
                  <span className="num text-muted text-xs">
                    {ymd(p.start_date)}〜{ymd(p.end_date)}・
                    {weeks(daysInclusive(p.start_date, p.end_date))}
                  </span>
                  {p.note && <span className="text-ghost truncate text-xs">{p.note}</span>}
                </button>
                <button
                  type="button"
                  aria-label={`${PHASE_LABELS[p.kind]}（${md(p.start_date)}〜）を削除`}
                  onClick={() => {
                    if (window.confirm(`${PHASE_LABELS[p.kind]}の期間を削除します。`))
                      void removePhase(p.id);
                  }}
                  className="text-ghost flex size-12 shrink-0 items-center justify-center"
                >
                  <Trash2 className="size-4" />
                </button>
              </li>
            ),
          )}
        </ul>
        {inYear.length > 0 && gap > 0 && (
          <p className="num text-ghost text-xs">この年のうち {gap} 日は未設定です</p>
        )}
        {editing && !all.some((p) => p.id === editing.id) ? (
          <PhaseForm phase={editing} others={all} onDone={() => setEditing(null)} />
        ) : (
          !editing && (
            <Button size="lg" onClick={add}>
              ＋ 期間を追加
            </Button>
          )
        )}
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-base font-bold">{year} 年の大会</h2>
        {line.marks.length === 0 ? (
          <p className="text-ghost text-sm">この年の大会は未設定です</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {line.marks.map(({ contest: c }) => (
              <li key={c.id}>
                <Link
                  href={`/contest/${c.id}`}
                  className="surface flex min-h-14 items-center justify-between gap-3 px-4 py-2"
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-bold">{c.name}</span>
                    <span className="num text-muted text-xs">
                      {ymd(c.date)}
                      {c.date < today && `・${c.result ?? "結果は未設定"}`}
                    </span>
                  </span>
                  <span
                    className={cn(
                      "num shrink-0 text-base",
                      c.date >= today ? "text-accent" : "text-ghost",
                    )}
                  >
                    {countdownLabel(c.date, today)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Button asChild variant="secondary">
          <Link href="/contest">大会を追加・見る</Link>
        </Button>
      </section>
    </div>
  );
}
