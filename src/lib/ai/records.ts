import { mondayOf } from "@/lib/analysis";
import { workoutDuration } from "@/lib/duration";
import { assistKg, comparable, contextGroups, contextLabel } from "@/lib/load-context";
import { exerciseDays, prHistory, repDropoff, restEffect } from "@/lib/exercise-analysis";
import { detailLabel, detailSets, isDetailMuscle, type SetTarget } from "@/lib/muscle-detail";
import { muscleLabel } from "@/lib/muscles";
import {
  dayTypeFor,
  macrosFor,
  sumMacros,
  targetFor,
  type DayType,
  type Macros,
  type Target,
} from "@/lib/nutrition";
import { isRepPR } from "@/lib/plateau";
import { addDaysISO } from "@/lib/prep";
import { formatRest, setIntervals } from "@/lib/rest-timer";
import { painLabel } from "@/lib/safety";
import {
  BODY_PARTS,
  exercisesOf,
  jstDate,
  partLabel,
  sessionParts,
  type BodyPart,
  type Session,
  type SessionSet,
} from "@/lib/sessions";
import { estimated1RM, SET_TYPES } from "@/lib/strength";
import { SET_RANGES, weeklyPartSets, weeklySetTotals } from "@/lib/weekly-sets";
import { jstTime, mealTime, saltFromSodium, type MealFood } from "./daily";

/*
 * Turns stored records into what the coach reads. Every total, average and difference is
 * worked out here, so the AI quotes numbers instead of calculating them. Missing values stay
 * null or are listed as unrecorded; they never become 0.
 */

export type Period = { from: string; to: string };

const r1 = (n: number) => Math.round(n * 10) / 10;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const avg = (xs: number[]) => {
  const m = mean(xs);
  return m === null ? null : Math.round(m * 100) / 100;
};
const isHard = (s: { set_type: string; reps: number | null }) =>
  s.set_type !== "warmup" && (s.reps ?? 0) > 0;
const e1rm = (s: { weight_kg: number | null; reps: number | null }) =>
  estimated1RM(s.weight_kg ?? 0, s.reps ?? 0);
const volume = (sets: { set_type: string; weight_kg: number | null; reps: number | null }[]) =>
  Math.round(sets.filter(isHard).reduce((v, s) => v + (s.weight_kg ?? 0) * s.reps!, 0));
const bestE1rm = (
  sets: { set_type: string; weight_kg: number | null; reps: number | null }[],
): number | null => {
  const best = Math.max(0, ...sets.filter(isHard).map(e1rm));
  return best > 0 ? r1(best) : null;
};

export const daysIn = ({ from, to }: Period): string[] => {
  const out: string[] = [];
  for (let d = from; d <= to && out.length < 1000; d = addDaysISO(d, 1)) out.push(d);
  return out;
};

export const partOfMuscles = (groups: string[] | undefined): BodyPart | null =>
  BODY_PARTS.find((p) => (p.groups as readonly string[]).includes(groups?.[0] ?? ""))?.key ?? null;

/** "80kg×8 RIR2 [限界]（間隔 2:30）"; missing values are named, not zeroed. */
export function setLine(s: SessionSet, interval: number | null): string {
  const w = s.weight_kg == null ? "重量未入力" : `${s.weight_kg}kg`;
  const reps = s.reps == null ? "回数未入力" : `${s.reps}`;
  const type =
    s.set_type === "normal"
      ? ""
      : (SET_TYPES.find((t) => t.key === s.set_type)?.label ?? s.set_type);
  const assist = assistKg(s.weight_kg, s.bodyweight_kg);
  return [
    `${w}×${reps}`,
    s.load_mode === "per_hand" ? "(片手ずつの重さ)" : s.load_mode === "total" ? "(両手の合計)" : "",
    assist != null
      ? `(体重${s.bodyweight_kg}kg−補助${assist}kg)`
      : s.bodyweight_kg != null
        ? `(体重${s.bodyweight_kg}kg込み)`
        : "",
    s.rir != null ? `RIR${s.rir}` : "",
    type ? `[${type}]` : "",
    interval != null ? `(前のセットから${formatRest(interval)})` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export type GymName = (id: string) => string | undefined;
const noGym: GymName = () => undefined;

export function workoutDetail(session: Session, gymName: GymName = noGym) {
  const date = jstDate(session.started_at);
  const duration = session.ended_at
    ? workoutDuration(
        session.started_at,
        session.ended_at,
        session.sets.map((s) => s.done_at),
      )
    : null;
  return {
    date,
    start: jstTime(session.started_at),
    minutes: duration?.minutes ?? null,
    ...(duration?.adjusted ? { minutes_note: "長い中断を除いた時間" } : {}),
    gym: session.gym_id ? (gymName(session.gym_id) ?? "削除したジム") : null,
    parts: sessionParts(session, BODY_PARTS.length).map(partLabel),
    hard_sets: session.sets.filter(isHard).length,
    volume_kg: volume(session.sets),
    feel_1to4: {
      pump: session.pump,
      soreness: session.soreness,
      joint_strain: session.joint,
      load: session.load_feel,
    },
    pain: (session.pain_areas ?? []).map(painLabel),
    exercises: exercisesOf(session).map((e) => {
      const muscles = e.sets[0]?.exercise?.muscle_groups ?? [];
      const intervals = setIntervals(e.sets.map((s) => s.done_at));
      const part = partOfMuscles(muscles);
      return {
        name: e.name,
        part: part ? partLabel(part) : "未設定",
        hard_sets: e.sets.filter(isHard).length,
        volume_kg: volume(e.sets),
        best_e1rm_kg: bestE1rm(e.sets),
        sets: e.sets.map((s, i) => setLine(s, intervals[i] ?? null)),
      };
    }),
    link: `/report/${date}`,
  };
}

/** One exercise over time: a row per day trained, plus the change across the period. */
export function exerciseHistory(
  sessions: Session[],
  exerciseId: string,
  maxDays = 20,
  gymName: GymName = noGym,
) {
  // Records written another way (or, for machines, at another gym) mean different numbers,
  // so only the way used most recently is summarised; the others are listed, not mixed in.
  const tagged = sessions.flatMap((w) =>
    w.sets
      .filter((x) => x.exercise_id === exerciseId)
      .map((x) => ({ ...x, workout_id: w.id, gym_id: w.gym_id ?? null })),
  );
  const equipment = tagged[0]?.exercise?.equipment;
  const groups = contextGroups(tagged, equipment);
  const main = groups[0];
  const kept = main ? comparable(tagged, main, equipment) : [];
  const keptIds = new Set(kept.map((x) => x.id));
  const way = (g: (typeof groups)[number]) => contextLabel(g, gymName) || "未設定";
  const days = [...sessions]
    .sort((a, b) => a.started_at.localeCompare(b.started_at))
    .flatMap((s) => {
      const sets = exercisesOf(s)
        .find((e) => e.exerciseId === exerciseId)
        ?.sets.filter((x) => keptIds.has(x.id));
      if (!sets?.length) return [];
      const intervals = setIntervals(sets.map((x) => x.done_at));
      const hard = sets.filter(isHard);
      const date = jstDate(s.started_at);
      return [
        {
          date,
          hard_sets: hard.length,
          top_weight_kg: hard.length
            ? Math.max(...hard.map((x) => x.weight_kg ?? 0)) || null
            : null,
          total_reps: hard.reduce((n, x) => n + x.reps!, 0),
          volume_kg: volume(sets),
          best_e1rm_kg: bestE1rm(sets),
          sets: sets.map((x, i) => setLine(x, intervals[i] ?? null)),
          link: `/report/${date}`,
        },
      ];
    });
  const analysed = exerciseDays(kept);
  const bestAt = analysed.reduce(
    (b, d, i) => (d.e1rmKg !== null && d.e1rmKg > (analysed[b]?.e1rmKg ?? 0) ? i : b),
    -1,
  );
  const drop = repDropoff(analysed);
  const rest = restEffect(analysed);
  const first = days[0];
  const last = days.at(-1);
  const diff = (a: number | null | undefined, b: number | null | undefined) =>
    a != null && b != null ? r1(b - a) : null;
  return {
    ...(main && (groups.length > 1 || contextLabel(main, gymName))
      ? { recorded_as: way(main) }
      : {}),
    ...(groups.length > 1
      ? {
          other_ways_not_included: groups.slice(1).map((g) => ({
            recorded_as: way(g),
            sets: g.sets,
            last_date: g.lastAt ? jstDate(g.lastAt) : null,
          })),
          other_ways_note:
            "ジム（マシン・ケーブル）や重さの書き方（両手の合計／片手ずつ）が違う記録は数字の意味が違うため、下の集計に入れていない。別の書き方の記録と重さを比べない",
        }
      : {}),
    days_trained: days.length,
    ...(days.length > maxDays ? { note: `新しい ${maxDays} 日分だけ表示` } : {}),
    days: days.slice(-maxDays),
    change_first_to_last:
      first && last && first !== last
        ? {
            from: first.date,
            to: last.date,
            top_weight_kg: diff(first.top_weight_kg, last.top_weight_kg),
            best_e1rm_kg: diff(first.best_e1rm_kg, last.best_e1rm_kg),
            volume_kg: diff(first.volume_kg, last.volume_kg),
            hard_sets: diff(first.hard_sets, last.hard_sets),
          }
        : null,
    analysis: {
      note: "この期間の記録だけで計算。期間の最初の日が基準なので、全期間の自己ベストは get_personal_records で確かめる",
      best_e1rm_in_period:
        bestAt >= 0
          ? {
              date: analysed[bestAt]!.date,
              e1rm_kg: analysed[bestAt]!.e1rmKg,
              set: analysed[bestAt]!.bestSet,
              days_trained_since: analysed.length - 1 - bestAt,
            }
          : null,
      best_updates_in_period: prHistory(analysed)
        .slice(0, 6)
        .map((p) => ({
          date: p.date,
          what: p.kind === "e1rm" ? "推定1RM" : "最高重量",
          kg: p.valueKg,
          gain_kg: p.gainKg,
          set: p.set,
        })),
      reps_across_sets_same_weight: {
        days: drop.days.map((d) => ({ date: d.date, weight_kg: d.weightKg, reps: d.reps })),
        avg_drop_first_to_last_pct: drop.avgDropPct,
      },
      rest_and_reps_kept: rest.enough
        ? rest.buckets.map((b) => ({
            rest: b.label,
            pairs: b.pairs,
            reps_kept_vs_previous_set_pct: b.keptPct,
          }))
        : `同じ重量で続けた組が ${rest.pairs} 組しかなく、傾向は言えない`,
    },
    screen: `/analysis/exercise/${exerciseId}`,
  };
}

export function trainingSummary(sessions: Session[], period: Period) {
  const inside = sessions.filter((s) => {
    const d = jstDate(s.started_at);
    return d >= period.from && d <= period.to;
  });
  const totals = weeklySetTotals(inside);
  const hard = inside.flatMap((s) => s.sets).filter(isHard);
  const prime = new Map<string, number>();
  const assist = new Map<string, number>();
  for (const s of hard) {
    const [first, ...rest] = s.exercise?.muscle_groups ?? [];
    if (first) prime.set(first, (prime.get(first) ?? 0) + 1);
    for (const m of rest) assist.set(m, (assist.get(m) ?? 0) + 1);
  }
  const labels = (m: Map<string, number>) =>
    Object.fromEntries([...m].map(([k, v]) => [muscleLabel(k), v]));
  const detail = detailSets(inside);
  return {
    period,
    workouts: inside.length,
    days_trained: new Set(inside.map((s) => jstDate(s.started_at))).size,
    hard_sets_total: totals.total,
    hard_sets_without_part: totals.unassigned,
    sets_missing_reps: totals.noReps,
    volume_kg: volume(hard),
    parts: weeklyPartSets(inside).map((p) => ({
      part: partLabel(p.part),
      hard_sets: p.sets,
      days: p.days,
    })),
    prime_muscle_sets: labels(prime),
    assist_muscle_sets: labels(assist),
    detail_muscle_sets: detail.muscles
      .filter((m) => m.prime + m.assist > 0)
      .map((m) => ({ muscle: m.label, prime_sets: m.prime, assist_sets: m.assist, days: m.days })),
    sets_without_detail_muscle: detail.unset.map((u) => ({ exercise: u.name, hard_sets: u.sets })),
  };
}

export function comparePeriods(
  sessions: Session[],
  a: Period,
  b: Period | null,
  today: string,
  targets: SetTarget[] = [],
) {
  const current = trainingSummary(sessions, a);
  const before = b ? trainingSummary(sessions, b) : null;
  return {
    current: { ...current, in_progress: a.to >= today },
    compared_with: before,
    difference: before
      ? {
          workouts: current.workouts - before.workouts,
          hard_sets_total: current.hard_sets_total - before.hard_sets_total,
          volume_kg: current.volume_kg - before.volume_kg,
          hard_sets_by_part: Object.fromEntries(
            current.parts.map((p, i) => [p.part, p.hard_sets - before.parts[i]!.hard_sets]),
          ),
        }
      : null,
    general_weekly_range: Object.fromEntries(
      BODY_PARTS.map((p) => [p.label, SET_RANGES[p.key].join("〜")]),
    ),
    own_weekly_set_targets: targets.length
      ? Object.fromEntries(
          targets.map((t) => [
            isDetailMuscle(t.key)
              ? detailLabel(t.key)
              : (BODY_PARTS.find((p) => `part:${p.key}` === t.key)?.label ?? t.key),
            `${t.min_sets}〜${t.max_sets}（主動筋のセット）`,
          ]),
        )
      : "本人が決めた目標はなし",
    link: "/analysis",
  };
}

export type HistoryRow = {
  exercise_id: string;
  set_type: string;
  weight_kg: number | null;
  reps: number | null;
  /** JST date of the workout. */
  date: string;
};

/** Personal bests set within a period, judged against everything recorded before it. */
export function personalRecords(
  rows: HistoryRow[],
  period: Period,
  exercises: { id: string; name: string }[],
) {
  const lift = (r: HistoryRow) => ({ weightKg: r.weight_kg, reps: r.reps, setType: r.set_type });
  const usable = rows.filter((r) => isHard(r) && (r.weight_kg ?? 0) > 0);
  return exercises.map((ex) => {
    const own = usable.filter((r) => r.exercise_id === ex.id);
    const before = own.filter((r) => r.date < period.from);
    const inside = own.filter((r) => r.date >= period.from && r.date <= period.to);
    const top = (list: HistoryRow[], score: (r: HistoryRow) => number) =>
      list.reduce<HistoryRow | null>((b, r) => (!b || score(r) > score(b) ? r : b), null);
    const show = (r: HistoryRow | null) =>
      r && { date: r.date, set: `${r.weight_kg}kg×${r.reps}`, e1rm_kg: r1(e1rm(r)) };
    const bestNow = top(inside, e1rm);
    const bestBefore = top(before, e1rm);
    const heavyNow = top(inside, (r) => r.weight_kg!);
    const heavyBefore = top(before, (r) => r.weight_kg!);
    const repPr = inside.filter((r) => isRepPR(lift(r), before.map(lift)));
    const updated: string[] = [];
    if (bestNow && bestBefore && e1rm(bestNow) > e1rm(bestBefore) + 1e-9) updated.push("推定1RM");
    if (heavyNow && heavyBefore && heavyNow.weight_kg! > heavyBefore.weight_kg!)
      updated.push("最高重量");
    if (repPr.length) updated.push("同じ重量以上での回数");
    return {
      name: ex.name,
      status: !inside.length
        ? "期間内に有効なセットなし"
        : !before.length
          ? "初めての記録（比べる過去なし）"
          : updated.length
            ? "自己ベスト更新"
            : "更新なし",
      updated,
      best_in_period: show(bestNow),
      best_before: show(bestBefore),
      heaviest_in_period: show(heavyNow),
      heaviest_before: show(heavyBefore),
    };
  });
}

export type MealRow = {
  date: string;
  eaten_at: string | null;
  slot: string;
  title: string | null;
  items: { grams: number; food: MealFood }[];
};

const roundMacros = (m: Macros) => ({
  kcal: Math.round(m.kcal),
  protein_g: r1(m.protein_g),
  fat_g: r1(m.fat_g),
  carb_g: r1(m.carb_g),
});

export function mealReport(input: {
  period: Period;
  today: string;
  meals: MealRow[];
  targets: Target[];
  trainedDates: Set<string>;
  overrides: Map<string, DayType>;
  detail: boolean;
}) {
  const eaten = input.meals.filter((m) => m.eaten_at !== null && m.items.length > 0);
  const totals: { type: DayType; macros: Macros }[] = [];
  const unrecorded: string[] = [];
  const days = daysIn(input.period).flatMap((date) => {
    const list = eaten
      .filter((m) => m.date === date)
      .sort((a, b) => a.eaten_at!.localeCompare(b.eaten_at!));
    if (!list.length) {
      if (date <= input.today) unrecorded.push(date);
      return [];
    }
    const type = dayTypeFor(input.trainedDates.has(date), input.overrides.get(date) ?? null);
    const items = list.flatMap((m) => m.items);
    const total = sumMacros(items.map((i) => macrosFor(i.food, i.grams)));
    totals.push({ type, macros: total });
    const target = targetFor(input.targets, date, type);
    const salted = items.filter((i) => i.food.sodium_mg != null);
    return [
      {
        date,
        ...(date === input.today ? { note: "今日はまだ途中" } : {}),
        day_type: type === "train" ? "トレ日" : "オフ日",
        meals_count: list.length,
        total: roundMacros(total),
        target_that_day: target ? roundMacros(target) : null,
        difference_from_target: target
          ? roundMacros({
              kcal: total.kcal - target.kcal,
              protein_g: total.protein_g - target.protein_g,
              fat_g: total.fat_g - target.fat_g,
              carb_g: total.carb_g - target.carb_g,
            })
          : null,
        first_meal: mealTime(date, list[0]!.eaten_at!),
        last_meal: mealTime(date, list.at(-1)!.eaten_at!),
        ...(input.detail
          ? {
              salt_g: salted.length
                ? r1(
                    salted.reduce(
                      (g, i) => g + saltFromSodium((i.food.sodium_mg! * i.grams) / 100),
                      0,
                    ),
                  )
                : null,
              foods_without_salt_data: items.length - salted.length,
              meals: list.map((m) => ({
                at: mealTime(date, m.eaten_at!),
                name: m.title ?? m.slot,
                ...roundMacros(sumMacros(m.items.map((i) => macrosFor(i.food, i.grams)))),
                foods: m.items.map((i) => `${i.food.name} ${r1(i.grams)}g`),
              })),
              link: `/report/${date}`,
            }
          : {}),
      },
    ];
  });
  // Today is unfinished, so it would drag the averages down.
  const done = days.filter((d) => d.date !== input.today);
  const average = (type: DayType | null) => {
    const list = totals
      .filter((_, i) => days[i]!.date !== input.today)
      .filter((t) => type === null || t.type === type)
      .map((t) => t.macros);
    if (!list.length) return null;
    const s = sumMacros(list);
    return {
      days: list.length,
      ...roundMacros({
        kcal: s.kcal / list.length,
        protein_g: s.protein_g / list.length,
        fat_g: s.fat_g / list.length,
        carb_g: s.carb_g / list.length,
      }),
    };
  };
  return {
    period: input.period,
    days_recorded: days.length,
    unrecorded_days: unrecorded,
    average_of_finished_recorded_days: done.length
      ? { all: average(null), train_days: average("train"), off_days: average("off") }
      : null,
    days,
  };
}

export type ConditionRow = {
  date: string;
  weight_kg: number | null;
  weighed_at: string | null;
  hunger: number | null;
  sleep: number | null;
  mood: number | null;
  energy: number | null;
  libido: number | null;
  bowel: string | null;
  salt_level: string | null;
  rhr: number | null;
  temp_c: number | null;
  pain_areas: string[];
  note: string | null;
};

const BOWEL: Record<string, string> = { good: "良い", normal: "普通", bad: "悪い" };
const SALT: Record<string, string> = { low: "少", normal: "普通", high: "多" };
const SCORES = ["hunger", "sleep", "mood", "energy", "libido", "rhr"] as const;

const conditionStats = (rows: ConditionRow[]) => {
  const weights = rows.flatMap((r) => (r.weight_kg != null ? [r.weight_kg] : []));
  return {
    weight_avg_kg: avg(weights),
    weight_days: weights.length,
    ...Object.fromEntries(
      SCORES.map((k) => [`${k}_avg`, avg(rows.flatMap((r) => (r[k] != null ? [r[k]] : [])))]),
    ),
  };
};

/** Daily rows for up to a month; longer periods come as weekly averages only. */
export function conditionReport(
  rows: ConditionRow[],
  period: Period,
  today: string,
  health: {
    date: string;
    steps: number | null;
    sleep_min: number | null;
    active_kcal: number | null;
  }[] = [],
) {
  const measured = health.filter((h) => h.date >= period.from && h.date <= period.to);
  const inside = rows
    .filter((r) => r.date >= period.from && r.date <= period.to)
    .sort((a, b) => a.date.localeCompare(b.date));
  const all = daysIn(period).filter((d) => d <= today);
  const seen = new Set(inside.map((r) => r.date));
  const daily = all.length <= 31;
  const weeks = [...new Set(inside.map((r) => mondayOf(r.date)))].map((monday) => ({
    week: `${monday}〜${addDaysISO(monday, 6)}`,
    ...conditionStats(inside.filter((r) => mondayOf(r.date) === monday)),
  }));
  return {
    period,
    days_recorded: inside.length,
    ...(daily
      ? { unrecorded_days: all.filter((d) => !seen.has(d)) }
      : { unrecorded_days_count: all.filter((d) => !seen.has(d)).length }),
    average: conditionStats(inside),
    weekly_averages: weeks,
    daily: daily
      ? inside.map((r) => ({
          date: r.date,
          weight_kg: r.weight_kg,
          weighed_at: r.weight_kg != null && r.weighed_at ? jstTime(r.weighed_at) : null,
          hunger: r.hunger,
          sleep: r.sleep,
          mood: r.mood,
          energy: r.energy,
          libido: r.libido,
          bowel: r.bowel ? (BOWEL[r.bowel] ?? r.bowel) : null,
          previous_day_salt: r.salt_level ? (SALT[r.salt_level] ?? r.salt_level) : null,
          resting_heart_rate: r.rhr,
          temperature_c: r.temp_c,
          pain: r.pain_areas.map(painLabel),
          note: r.note?.slice(0, 200) ?? null,
        }))
      : "31 日を超えるため週平均のみ",
    ...(measured.length
      ? {
          // Sent from the person's phone. `sleep` above is how they rated it, 1 to 5.
          apple_health: {
            meaning: "本人の iPhone（Apple Health）から届いた計測値。睡眠の 1〜5 の評価とは別",
            days: measured.length,
            steps_avg: avg(measured.flatMap((h) => (h.steps != null ? [h.steps] : []))),
            sleep_hours_avg: avg(
              measured.flatMap((h) => (h.sleep_min != null ? [h.sleep_min / 60] : [])),
            ),
            active_kcal_avg: avg(
              measured.flatMap((h) => (h.active_kcal != null ? [h.active_kcal] : [])),
            ),
            ...(daily
              ? {
                  daily: measured.map((h) => ({
                    date: h.date,
                    steps: h.steps,
                    sleep_hours: h.sleep_min != null ? Math.round(h.sleep_min / 6) / 10 : null,
                    active_kcal: h.active_kcal,
                  })),
                }
              : {}),
          },
        }
      : {}),
    link: "/weight",
  };
}

export function targetReport(targets: Target[], today: string, todayType: DayType) {
  const of = (type: DayType) => {
    const list = targets
      .filter((t) => t.day_type === type)
      .sort((a, b) => a.effective_from.localeCompare(b.effective_from));
    const current = targetFor(targets, today, type);
    const row = (t: Target, i: number) => {
      const next = list[i + 1];
      return {
        from: t.effective_from,
        until: next ? addDaysISO(next.effective_from, -1) : null,
        ...roundMacros(t),
      };
    };
    const all = list.map(row);
    return {
      current: current ? all[list.indexOf(current)]! : null,
      scheduled: all.filter((t) => t.from > today),
      past: all.filter((t) => t.until !== null && t.until < today).slice(-12),
    };
  };
  return {
    today,
    today_is: todayType === "train" ? "トレ日" : "オフ日",
    train_day: of("train"),
    off_day: of("off"),
    link: "/nutrition",
  };
}

/** Training days next to that morning's sleep and energy. Shows a tendency, never a cause. */
export function sleepAndTraining(sessions: Session[], rows: ConditionRow[], period: Period) {
  const byDate = new Map(rows.map((r) => [r.date, r]));
  const lastBest = new Map<string, number>();
  const days: {
    date: string;
    sleep: number | null;
    energy: number | null;
    hard_sets: number;
    volume_kg: number;
    e1rm_change_pct: number | null;
  }[] = [];
  for (const s of [...sessions].sort((a, b) => a.started_at.localeCompare(b.started_at))) {
    const changes: number[] = [];
    for (const e of exercisesOf(s)) {
      const best = bestE1rm(e.sets);
      if (best === null) continue;
      const prev = lastBest.get(e.exerciseId);
      if (prev) changes.push(((best - prev) / prev) * 100);
      lastBest.set(e.exerciseId, best);
    }
    const date = jstDate(s.started_at);
    if (date < period.from || date > period.to) continue;
    const c = byDate.get(date);
    const change = mean(changes);
    days.push({
      date,
      sleep: c?.sleep ?? null,
      energy: c?.energy ?? null,
      hard_sets: s.sets.filter(isHard).length,
      volume_kg: volume(s.sets),
      e1rm_change_pct: change === null ? null : r1(change),
    });
  }
  const group = (label: string, test: (n: number) => boolean) => {
    const list = days.filter((d) => d.sleep !== null && test(d.sleep));
    return {
      sleep: label,
      workouts: list.length,
      e1rm_change_pct_avg: avg(list.flatMap((d) => d.e1rm_change_pct ?? [])),
      hard_sets_avg: avg(list.map((d) => d.hard_sets)),
      energy_avg: avg(list.flatMap((d) => d.energy ?? [])),
    };
  };
  const paired = days.filter((d) => d.sleep !== null && d.e1rm_change_pct !== null).length;
  return {
    period,
    workouts: days.length,
    workouts_with_sleep_record: days.filter((d) => d.sleep !== null).length,
    comparable_workouts: paired,
    enough_to_see_a_tendency: paired >= 10,
    groups: [
      group("1〜2（悪い）", (n) => n <= 2),
      group("3（普通）", (n) => n === 3),
      group("4〜5（良い）", (n) => n >= 4),
    ],
    days: days.slice(-30),
    e1rm_change_meaning: "同じ種目の前回と比べた推定1RMの変化（%）の、その日の種目平均",
  };
}

export { matchExercises } from "./match";
