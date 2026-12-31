"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  contestPayload,
  DAY_TYPE_LABELS,
  MAX_TARGET_KCAL,
  MAX_WORKOUT_MIN,
  MIN_TARGET_KCAL,
  targetRow,
  workoutDraft,
  type ContestProposal,
  type TargetProposal,
  type TargetRow,
  type WorkoutProposal,
} from "@/lib/ai/proposals";
import { todayISO } from "@/lib/prep";
import { SET_TYPES } from "@/lib/strength";
import { cn } from "@/lib/utils";
import { dayLabel, field, Saved, Shell } from "./proposal-parts";
import { outcomeOf, useProposalActions, type CardState, type SaveOutcome } from "./useProposals";

const SHORT = new Map<string, string>(SET_TYPES.map((t) => [t.key, t.short]));
const md = (date: string) => `${Number(date.slice(5, 7))}/${Number(date.slice(8))}`;
/** "自重" or "自重+10" for a bodyweight set, else the weight itself (as the workout screen writes it). */
function weightLabel(weight: number, bw: number | null) {
  if (bw === null) return String(weight);
  const added = Math.round((weight - bw) * 100) / 100;
  return added > 0 ? `自重+${added}` : added < 0 ? `自重${added}` : "自重";
}
const numberOf = (text: string) => (text.trim() === "" ? NaN : Number(text));

/** A finished workout to check. It is saved by the workout screen, not by this card. */
export function WorkoutCard({
  proposal: p,
  onClose,
}: {
  proposal: WorkoutProposal & { saved?: CardState };
  onClose: () => void;
}) {
  const router = useRouter();
  const { openWorkout, workoutState } = useProposalActions();
  const [start, setStart] = useState(p.start ?? "");
  const [minutes, setMinutes] = useState(p.minutes === null ? "" : String(p.minutes));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // An opened card follows its draft: still open, recorded, or thrown away (then it can reopen).
  const [state, setState] = useState<"draft" | "saved" | "gone" | null>(null);
  const wasOpened = p.saved === "opened";
  useEffect(() => {
    if (!wasOpened) return;
    let cancelled = false;
    void workoutState(p)
      .catch(() => "draft" as const)
      .then((s) => !cancelled && setState(s));
    return () => {
      cancelled = true;
    };
  }, [wasOpened, p, workoutState]);
  const recorded = wasOpened && state === "saved";
  const opened = wasOpened && state !== "gone";

  const mins = numberOf(minutes);
  const ready = workoutDraft(p, start || null, Number.isInteger(mins) ? mins : null) !== null;
  const total = p.exercises.reduce((n, e) => n + e.sets.length, 0);

  async function open() {
    setBusy(true);
    setError(null);
    try {
      const r = await openWorkout(p, start || null, Number.isInteger(mins) ? mins : null);
      if (r === "opened") router.push("/training/workout");
      else if (r === "busy")
        setError("進行中のワークアウトがあります。先に完了するか破棄してから開いてください");
      else setError("時刻と時間を確かめてください");
    } catch {
      setError("開けませんでした。もう一度お試しください");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell label="トレーニングの記録の確認" title={`${dayLabel(p.date)} のトレーニング`}>
      <ul className="flex flex-col">
        {p.exercises.map((e) => (
          <li key={e.exercise_id} className="border-border border-b py-2 last:border-b-0">
            <p className="text-sm font-bold">{e.name}</p>
            <ul className="mt-1 flex flex-col gap-0.5">
              {e.sets.map((s, i) => (
                <li key={s.id} className="num text-muted flex items-baseline gap-2 text-base">
                  <span className="text-ghost w-9 text-xs">{SHORT.get(s.set_type) || i + 1}</span>
                  <span className="text-fg">
                    {weightLabel(s.weight_kg, s.bodyweight_kg)}
                    <span className="text-muted mx-1 text-[11px]">
                      {s.bodyweight_kg === null ? "kg ×" : "×"}
                    </span>
                    {s.reps}
                  </span>
                  {s.rir !== null && <span className="text-xs">RIR {s.rir}</span>}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
      <p className="num text-muted text-sm">
        {p.exercises.length} 種目・{total} セット
      </p>

      {!opened && (
        <>
          <label className="flex min-h-12 items-center justify-between gap-3">
            <span className="text-sm">始めた時刻</span>
            <input
              type="time"
              aria-label="始めた時刻"
              value={start}
              onChange={(e) => setStart(e.target.value)}
              className={cn(field, "w-32")}
            />
          </label>
          <label className="flex min-h-12 items-center justify-between gap-3">
            <span className="text-sm">かかった時間</span>
            <span className="flex items-center gap-1">
              <input
                inputMode="numeric"
                aria-label="かかった時間（分）"
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
                className={cn(field, "w-20")}
              />
              <span className="text-muted text-xs">分</span>
            </span>
          </label>
          {!ready && (
            <p className="text-muted text-xs leading-relaxed">
              時刻と時間は推測で入れていません。入れると開けます（5〜{MAX_WORKOUT_MIN}{" "}
              分、終わった時刻が今より前）
            </p>
          )}
        </>
      )}
      {p.bodyweight && (
        <p className="text-muted text-xs leading-relaxed">
          自重のセットは、{md(p.bodyweight.date)} の体重 {p.bodyweight.kg.toFixed(1)} kg
          で計算しています。
        </p>
      )}
      {p.same_day > 0 && !opened && (
        <p className="text-muted text-xs leading-relaxed">
          この日にはすでに {p.same_day}{" "}
          件のトレーニングの記録があります。別の記録として追加され、今あるものは変わりません。
        </p>
      )}
      <p className="text-ghost text-xs leading-relaxed">
        セットごとの時刻は分からないため、休憩時間の分析には入りません。
      </p>
      {wasOpened && state === "gone" && (
        <p className="text-muted text-xs leading-relaxed">
          開いた下書きは保存されずに閉じられました。もう一度開けます。
        </p>
      )}
      {error && <p className="text-warn text-sm">{error}</p>}
      {opened ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm leading-relaxed">
            {recorded
              ? "トレーニング画面で保存され、記録されています。"
              : "トレーニング画面に下書きを開きました。まだ保存されていません。その画面で内容を確かめ、「変更を保存」を押すと記録されます。"}
          </p>
          <div className="flex gap-2">
            <Button asChild variant="secondary" className="flex-1">
              {recorded ? (
                <Link href={`/report/${p.date}`}>その日の記録を開く</Link>
              ) : (
                <Link href="/training/workout">トレーニング画面を開く</Link>
              )}
            </Button>
            <Button type="button" variant="ghost" onClick={onClose}>
              閉じる
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <Button
            type="button"
            className="flex-1"
            disabled={!ready || busy}
            onClick={() => void open()}
          >
            {busy ? "開いています…" : "トレーニング画面で確かめる"}
          </Button>
          <Button type="button" variant="ghost" onClick={onClose}>
            やめる
          </Button>
        </div>
      )}
    </Shell>
  );
}

const MACROS = [
  ["kcal", "カロリー", "kcal"],
  ["protein_g", "たんぱく質", "g"],
  ["fat_g", "脂質", "g"],
  ["carb_g", "炭水化物", "g"],
] as const;

/** New nutrition targets beside the ones in use. Carbs are always the app's own figure. */
export function TargetsCard({
  proposal: p,
  onClose,
}: {
  proposal: TargetProposal & { saved?: CardState };
  onClose: () => void;
}) {
  const { saveTargets } = useProposalActions();
  const [drafts, setDrafts] = useState(
    p.rows.map((r) => ({
      day_type: r.day_type,
      kcal: String(r.kcal),
      protein_g: String(r.protein_g),
      fat_g: String(r.fat_g),
    })),
  );
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<SaveOutcome | null>(outcomeOf(p.saved));
  const [error, setError] = useState<string | null>(null);

  const rows = drafts.map((d) =>
    targetRow(d.day_type, numberOf(d.kcal), numberOf(d.protein_g), numberOf(d.fat_g)),
  );
  const ok = rows.every((r) => r !== null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const r = ok ? await saveTargets(p, rows as TargetRow[]) : null;
      if (r) setOutcome(r);
      else setError("数字を確かめてください");
    } catch {
      setError("保存できませんでした。もう一度お試しください");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell label="栄養目標の変更の確認" title="栄養目標の変更">
      {drafts.map((d, i) => {
        const row = rows[i];
        const now = p.current.find((c) => c.day_type === d.day_type);
        return (
          <div key={d.day_type} className="flex flex-col">
            <p className="text-sm font-bold">{DAY_TYPE_LABELS[d.day_type]}</p>
            <ul className="flex flex-col">
              {MACROS.map(([key, label, unit]) => (
                <li
                  key={key}
                  className="border-border grid min-h-12 grid-cols-[1fr_auto] items-center gap-x-3 border-b py-1.5 last:border-b-0"
                >
                  <span className="text-sm">{label}</span>
                  {editing && !outcome && key !== "carb_g" ? (
                    <span className="flex items-center gap-1">
                      <input
                        inputMode="decimal"
                        aria-label={`${DAY_TYPE_LABELS[d.day_type]}の${label}（${unit}）`}
                        value={d[key]}
                        onChange={(e) =>
                          setDrafts((l) =>
                            l.map((x, j) => (j === i ? { ...x, [key]: e.target.value } : x)),
                          )
                        }
                        className={cn(field, "w-24")}
                      />
                      <span className="text-muted w-7 text-xs">{unit}</span>
                    </span>
                  ) : (
                    <span className="num text-lg">
                      {row ? row[key].toLocaleString("ja-JP") : "—"}
                      <span className="text-muted ml-0.5 text-[11px]">{unit}</span>
                    </span>
                  )}
                  {!outcome && (
                    <span className="num text-muted col-span-2 text-xs">
                      {now
                        ? `今の目標 ${now[key].toLocaleString("ja-JP")} ${unit}`
                        : "今の目標 未設定"}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        );
      })}
      {!ok && (
        <p className="text-warn text-xs leading-relaxed">
          カロリーは {MIN_TARGET_KCAL}〜{MAX_TARGET_KCAL} kcal
          で、たんぱく質と脂質の分より多くしてください
        </p>
      )}
      <p className="text-muted text-xs leading-relaxed">理由：{p.reason}</p>
      {!outcome && (
        <p className="text-ghost text-xs leading-relaxed">
          炭水化物は、カロリーからたんぱく質と脂質を引いた残りをアプリが計算しています。保存すると今日からの目標になり、これまでの目標は履歴に残ります。
        </p>
      )}
      {error && <p className="text-warn text-sm">{error}</p>}
      {outcome ? (
        <Saved outcome={outcome} href="/nutrition" link="食事を開く" onClose={onClose} />
      ) : (
        <div className="flex gap-2">
          <Button
            type="button"
            className="flex-1"
            disabled={!ok || busy}
            onClick={() => void save()}
          >
            {busy ? "保存中…" : "保存する"}
          </Button>
          {!editing && (
            <Button type="button" variant="secondary" onClick={() => setEditing(true)}>
              直す
            </Button>
          )}
          <Button type="button" variant="ghost" onClick={onClose}>
            やめる
          </Button>
        </div>
      )}
    </Shell>
  );
}

const CONTEST_FIELDS = [
  ["name", "大会名"],
  ["date", "日付"],
  ["category", "カテゴリー"],
  ["location", "場所"],
] as const;

/** A contest to add. Existing contests are changed on the contest screen, not here. */
export function ContestCard({
  proposal: p,
  onClose,
}: {
  proposal: ContestProposal & { saved?: CardState };
  onClose: () => void;
}) {
  const { saveContest } = useProposalActions();
  const [draft, setDraft] = useState({
    name: p.contest.name,
    date: p.contest.date,
    category: p.contest.category ?? "",
    location: p.contest.location ?? "",
  });
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<SaveOutcome | null>(outcomeOf(p.saved));
  const [error, setError] = useState<string | null>(null);

  const today = todayISO();
  const contest = contestPayload({ ...p.contest, ...draft }, today);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const r = contest ? await saveContest(p, contest) : null;
      if (r === "duplicate") setError("同じ名前・同じ日の大会がすでに登録されています");
      else if (r) setOutcome(r);
      else setError("大会名と日付を確かめてください");
    } catch {
      setError("保存できませんでした。もう一度お試しください");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell label="大会の登録の確認" title="大会の登録">
      <ul className="flex flex-col">
        {CONTEST_FIELDS.filter(([key]) => editing || draft[key] !== "").map(([key, label]) => (
          <li
            key={key}
            className="border-border flex min-h-12 items-center justify-between gap-3 border-b py-1.5 last:border-b-0"
          >
            <span className="text-sm">{label}</span>
            {editing && !outcome ? (
              <input
                type={key === "date" ? "date" : "text"}
                aria-label={label}
                value={draft[key]}
                onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
                className={cn(field, "w-48 text-base", key !== "date" && "font-sans")}
              />
            ) : (
              <span className={cn("text-right", key === "date" ? "num text-lg" : "text-sm")}>
                {key === "date" ? draft.date.replaceAll("-", "/") : draft[key]}
              </span>
            )}
          </li>
        ))}
      </ul>
      {p.contest.note && (
        <p className="text-muted text-xs leading-relaxed">メモ：{p.contest.note}</p>
      )}
      {!outcome && draft.date < today && contest && (
        <p className="text-muted text-xs leading-relaxed">
          過去の日付です。終わった大会として登録されます。
        </p>
      )}
      {!contest && (
        <p className="text-warn text-xs leading-relaxed">大会名と日付を確かめてください</p>
      )}
      {error && <p className="text-warn text-sm">{error}</p>}
      {outcome ? (
        <Saved outcome={outcome} href="/contest" link="大会を開く" onClose={onClose} />
      ) : (
        <div className="flex gap-2">
          <Button
            type="button"
            className="flex-1"
            disabled={!contest || busy}
            onClick={() => void save()}
          >
            {busy ? "保存中…" : "保存する"}
          </Button>
          {!editing && (
            <Button type="button" variant="secondary" onClick={() => setEditing(true)}>
              直す
            </Button>
          )}
          <Button type="button" variant="ghost" onClick={onClose}>
            やめる
          </Button>
        </div>
      )}
    </Shell>
  );
}
