import { daysUntilContest } from "./prep";

/** What a contest is entered as. */
export type ContestBase = {
  id: string;
  name: string;
  date: string;
  category: string | null;
  location: string | null;
  note: string | null;
};

/** What it was aimed at and how it went. All of it is the person's own words and numbers. */
export type ContestDetails = {
  goal: string | null;
  target_weight_kg: number | null;
  result: string | null;
  stage_weight_kg: number | null;
  reflection: string | null;
};

export type Contest = ContestBase & ContestDetails;

export const NO_DETAILS: ContestDetails = {
  goal: null,
  target_weight_kg: null,
  result: null,
  stage_weight_kg: null,
  reflection: null,
};

export const DETAIL_LIMITS = { goal: 300, result: 100, reflection: 2000 } as const;

/** A weight typed on a contest: empty is "not set", anything else must be a real body weight. */
export function contestWeight(text: string): number | null | undefined {
  const t = text.trim();
  if (t === "") return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n < 20 || n > 300) return undefined;
  return Math.round(n * 10) / 10;
}

/** The detail fields as they are saved: trimmed, empty as null. Null when one can't be saved. */
export function contestDetails(input: {
  goal: string;
  targetWeight: string;
  result: string;
  stageWeight: string;
  reflection: string;
}): ContestDetails | null {
  const text = (v: string, max: number) => {
    const t = v.trim();
    return t.length > max ? undefined : t || null;
  };
  const goal = text(input.goal, DETAIL_LIMITS.goal);
  const result = text(input.result, DETAIL_LIMITS.result);
  const reflection = text(input.reflection, DETAIL_LIMITS.reflection);
  const target_weight_kg = contestWeight(input.targetWeight);
  const stage_weight_kg = contestWeight(input.stageWeight);
  if (
    goal === undefined ||
    result === undefined ||
    reflection === undefined ||
    target_weight_kg === undefined ||
    stage_weight_kg === undefined
  )
    return null;
  return { goal, target_weight_kg, result, stage_weight_kg, reflection };
}

export type Routine = { id: string; title: string; days_before: number; daily: boolean };
export type Check = { task_key: string; on_date: string };

/** Suggested items by days before the contest. Each says why in one line. */
export const SUGGESTIONS = [
  {
    key: "entry",
    days: 28,
    title: "エントリーと選手登録の内容を確認する",
    note: "締切や必要書類の漏れは直前では取り返せないため",
  },
  {
    key: "routine",
    days: 28,
    title: "ポージングの流れ（順番・音源・時間）を決める",
    note: "流れが決まると、残りの期間を練習の質に使えるため",
  },
  {
    key: "suit",
    days: 21,
    title: "大会用の水着・パンツの規定とサイズを確認する",
    note: "体が絞れてサイズが変わるので、早めに試着しておく",
  },
  {
    key: "color",
    days: 14,
    title: "カラーリング剤を用意し、肌に合うか少量で試す",
    note: "当日に初めて使うと、肌荒れや色むらに対応できないため",
  },
  {
    key: "photo",
    days: 14,
    title: "ポーズ写真を撮って、前回と見比べる",
    note: "仕上がりの変化は鏡より写真の方が比べやすいため",
  },
  {
    key: "meals",
    days: 7,
    title: "前日と当日の食事を決め、同じものを一度試す",
    note: "お腹の張りや体調の変化を事前に確かめておくため",
  },
  {
    key: "steady",
    days: 7,
    title: "食事とトレの内容を大きく変えない",
    note: "急な水抜き・塩抜きは見た目と体調を崩しやすく、自己判断では行わない",
  },
  {
    key: "packing",
    days: 3,
    title: "持ち物を揃える（水着・カラーリング・タオル・補食・チューブ・書類）",
    note: "前日に慌てないよう、余裕のあるうちにまとめておく",
  },
  {
    key: "travel",
    days: 2,
    title: "会場までの移動と受付時間を確認する",
    note: "当日の流れが決まっていると、仕上げに集中できるため",
  },
  {
    key: "sleep",
    days: 1,
    title: "早めに寝る。新しいことは試さない",
    note: "直前の睡眠は見た目と集中に影響するため",
  },
  {
    key: "day",
    days: 0,
    title: "決めておいた食事とパンプアップの流れどおりに進める",
    note: "当日は準備したことをそのまま行うのが一番安定するため",
  },
] as const;

export type ChecklistItem = {
  key: string;
  title: string;
  note?: string;
  days: number;
  daily: boolean;
  own: boolean;
  done: boolean;
};

export type Checklist = { now: ChecklistItem[]; upcoming: ChecklistItem[]; done: ChecklistItem[] };

export const sysKey = (k: string) => `sys:${k}`;
export const ownKey = (id: string) => `own:${id}`;

/**
 * Items for a contest on `today`. One-off items open on their day and stay until checked;
 * daily routine items open on their day and reset every day until the contest.
 */
export function checklist(
  contestDate: string,
  today: string,
  routines: Routine[],
  checks: Check[],
): Checklist {
  const left = daysUntilContest(contestDate, today);
  const doneEver = new Set(checks.map((c) => c.task_key));
  const doneToday = new Set(checks.filter((c) => c.on_date === today).map((c) => c.task_key));

  const items: ChecklistItem[] = [
    ...SUGGESTIONS.map((s) => ({
      key: sysKey(s.key),
      title: s.title,
      note: s.note,
      days: s.days,
      daily: false,
      own: false,
    })),
    ...routines.map((r) => ({
      key: ownKey(r.id),
      title: r.title,
      days: r.days_before,
      daily: r.daily,
      own: true,
    })),
  ].map((i) => ({ ...i, done: i.daily ? doneToday.has(i.key) : doneEver.has(i.key) }));

  const byDays = (a: ChecklistItem, b: ChecklistItem) => b.days - a.days;
  const open = (i: ChecklistItem) => left <= i.days && (!i.daily || left >= 0);
  return {
    now: items.filter((i) => open(i) && !i.done).sort(byDays),
    upcoming: items.filter((i) => !open(i) && !i.done && left >= 0).sort(byDays),
    done: items.filter((i) => i.done).sort(byDays),
  };
}

/** The next contest on or after today, or null. */
export function nextContest<T extends { date: string }>(contests: T[], today: string): T | null {
  return (
    [...contests].filter((c) => c.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0] ??
    null
  );
}

export type ContestStatus =
  | { state: "upcoming" | "finished"; contestId: string | null; date: string; days: number }
  | { state: "unset" };

/**
 * The one answer to "which contest are we counting to": the nearest one ahead from the contest
 * list or the prep, else the latest one that is over, else none. Every countdown reads this.
 */
export function contestStatus(
  contests: { id: string; date: string }[],
  prepContestDate: string | null | undefined,
  today: string,
): ContestStatus {
  const all: { id: string | null; date: string }[] = [...contests];
  if (prepContestDate && !contests.some((c) => c.date === prepContestDate))
    all.push({ id: null, date: prepContestDate });
  const hit =
    nextContest(all, today) ?? all.sort((a, b) => b.date.localeCompare(a.date))[0] ?? null;
  if (!hit) return { state: "unset" };
  const days = daysUntilContest(hit.date, today);
  return {
    state: days >= 0 ? "upcoming" : "finished",
    contestId: hit.id,
    date: hit.date,
    days: Math.max(0, days),
  };
}

/** "あと 23 日" / "今日" / "終了". */
export function countdownLabel(date: string, today: string): string {
  const d = daysUntilContest(date, today);
  return d > 0 ? `あと ${d} 日` : d === 0 ? "今日" : "終了";
}
