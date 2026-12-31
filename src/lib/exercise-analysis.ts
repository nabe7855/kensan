import { setIntervals } from "./rest-timer";
import { jstDate } from "./sessions";
import { estimated1RM } from "./strength";

/*
 * One exercise over time, worked out from the logged sets alone. Values that were not
 * recorded stay null; they never become 0.
 */

export type AnalysisSet = {
  workout_id: string;
  set_no: number;
  set_type: string;
  weight_kg: number | null;
  reps: number | null;
  done_at: string | null;
};

export type DaySet = AnalysisSet & { restSec: number | null };

export type ExerciseDay = {
  workoutId: string;
  /** JST date of the first set. */
  date: string;
  hardSets: number;
  topWeightKg: number | null;
  /** Most reps done at the top weight. */
  topReps: number | null;
  totalReps: number;
  volumeKg: number | null;
  e1rmKg: number | null;
  /** The set behind `e1rmKg`, e.g. "100kg×8". */
  bestSet: string | null;
  sets: DaySet[];
};

const hard = (s: AnalysisSet) => s.set_type !== "warmup" && (s.reps ?? 0) > 0;
const loaded = (s: AnalysisSet) => hard(s) && (s.weight_kg ?? 0) > 0;
/** Sets done the plain way, so reps can be compared from one to the next. */
const straight = (s: AnalysisSet) =>
  loaded(s) && (s.set_type === "normal" || s.set_type === "failure");
const r1 = (n: number) => Math.round(n * 10) / 10;
const kg = (n: number) => `${Number(n.toFixed(2))}kg`;

/** A row per workout that included the exercise, oldest first. */
export function exerciseDays(sets: AnalysisSet[]): ExerciseDay[] {
  const byWorkout = new Map<string, AnalysisSet[]>();
  for (const s of sets) {
    if (!s.done_at) continue;
    byWorkout.set(s.workout_id, [...(byWorkout.get(s.workout_id) ?? []), s]);
  }
  return [...byWorkout.entries()]
    .map(([workoutId, list]) => {
      const ordered = [...list].sort(
        (a, b) => a.done_at!.localeCompare(b.done_at!) || a.set_no - b.set_no,
      );
      const rests = setIntervals(ordered.map((s) => s.done_at));
      const lifts = ordered.filter(loaded);
      const top = lifts.length ? Math.max(...lifts.map((s) => s.weight_kg!)) : null;
      const best = lifts.reduce<AnalysisSet | null>(
        (b, s) =>
          !b || estimated1RM(s.weight_kg!, s.reps!) > estimated1RM(b.weight_kg!, b.reps!) ? s : b,
        null,
      );
      return {
        workoutId,
        at: ordered[0]!.done_at!,
        date: jstDate(ordered[0]!.done_at!),
        hardSets: ordered.filter(hard).length,
        topWeightKg: top,
        topReps:
          top === null
            ? null
            : Math.max(...lifts.filter((s) => s.weight_kg === top).map((s) => s.reps!)),
        totalReps: ordered.filter(hard).reduce((n, s) => n + s.reps!, 0),
        volumeKg: lifts.length
          ? Math.round(lifts.reduce((v, s) => v + s.weight_kg! * s.reps!, 0))
          : null,
        e1rmKg: best ? r1(estimated1RM(best.weight_kg!, best.reps!)) : null,
        bestSet: best ? `${kg(best.weight_kg!)}×${best.reps}` : null,
        sets: ordered.map((s, i) => ({ ...s, restSec: rests[i] ?? null })),
      };
    })
    .sort((a, b) => a.at.localeCompare(b.at))
    .map((d): ExerciseDay => {
      const { at, ...day } = d;
      void at;
      return day;
    });
}

export const METRICS = [
  { key: "e1rm", label: "推定1RM", unit: "kg" },
  { key: "weight", label: "最高重量", unit: "kg" },
  { key: "volume", label: "ボリューム", unit: "kg" },
  { key: "reps", label: "回数", unit: "回" },
  { key: "sets", label: "セット", unit: "セット" },
] as const;

export type Metric = (typeof METRICS)[number]["key"];

export function metricValue(day: ExerciseDay, metric: Metric): number | null {
  switch (metric) {
    case "e1rm":
      return day.e1rmKg;
    case "weight":
      return day.topWeightKg;
    case "volume":
      return day.volumeKg;
    case "reps":
      return day.hardSets > 0 ? day.totalReps : null;
    case "sets":
      return day.hardSets > 0 ? day.hardSets : null;
  }
}

export type MetricChange = {
  from: { date: string; value: number };
  to: { date: string; value: number };
  diff: number;
  pct: number | null;
};

/** First recorded value to the last one; null with fewer than two. */
export function metricChange(days: ExerciseDay[], metric: Metric): MetricChange | null {
  const points = days.flatMap((d) => {
    const value = metricValue(d, metric);
    return value === null ? [] : [{ date: d.date, value }];
  });
  if (points.length < 2) return null;
  const from = points[0]!;
  const to = points.at(-1)!;
  return {
    from,
    to,
    diff: r1(to.value - from.value),
    pct: from.value > 0 ? Math.round(((to.value - from.value) / from.value) * 100) : null,
  };
}

export type PrEvent = {
  date: string;
  kind: "e1rm" | "weight";
  valueKg: number;
  gainKg: number;
  set: string;
};

/** Each time the best e1RM or the heaviest weight was beaten, newest first. The first day sets the baseline. */
export function prHistory(days: ExerciseDay[]): PrEvent[] {
  const out: PrEvent[] = [];
  let bestE: number | null = null;
  let bestW: number | null = null;
  for (const d of days) {
    if (d.e1rmKg !== null) {
      if (bestE !== null && d.e1rmKg > bestE + 1e-9)
        out.push({
          date: d.date,
          kind: "e1rm",
          valueKg: d.e1rmKg,
          gainKg: r1(d.e1rmKg - bestE),
          set: d.bestSet!,
        });
      bestE = Math.max(bestE ?? 0, d.e1rmKg);
    }
    if (d.topWeightKg !== null) {
      if (bestW !== null && d.topWeightKg > bestW + 1e-9)
        out.push({
          date: d.date,
          kind: "weight",
          valueKg: d.topWeightKg,
          gainKg: r1(d.topWeightKg - bestW),
          set: `${kg(d.topWeightKg)}×${d.topReps}`,
        });
      bestW = Math.max(bestW ?? 0, d.topWeightKg);
    }
  }
  return out.reverse();
}

export type Bests = {
  e1rm: { valueKg: number; date: string; set: string } | null;
  weight: { valueKg: number; date: string; reps: number } | null;
};

/** All-time bests; the earliest day wins a tie. */
export function bests(days: ExerciseDay[]): Bests {
  let e1rm: Bests["e1rm"] = null;
  let weight: Bests["weight"] = null;
  for (const d of days) {
    if (d.e1rmKg !== null && (!e1rm || d.e1rmKg > e1rm.valueKg))
      e1rm = { valueKg: d.e1rmKg, date: d.date, set: d.bestSet! };
    if (d.topWeightKg !== null && (!weight || d.topWeightKg > weight.valueKg))
      weight = { valueKg: d.topWeightKg, date: d.date, reps: d.topReps! };
  }
  return { e1rm, weight };
}

/** Plain sets at the day's first working weight, in the order done. */
function straightRun(day: ExerciseDay): DaySet[] {
  const first = day.sets.find(straight);
  return first ? day.sets.filter((s) => straight(s) && s.weight_kg === first.weight_kg) : [];
}

export type Dropoff = {
  days: { date: string; weightKg: number; reps: number[] }[];
  /** Average fall from the first set to the last; null with fewer than `MIN_DROP_DAYS` days. */
  avgDropPct: number | null;
};

export const MIN_DROP_DAYS = 3;

/** How reps fall across sets at the same weight, over the latest days that had 2+ such sets. */
export function repDropoff(days: ExerciseDay[], recent = 5): Dropoff {
  const rows = days
    .map((d) => ({ date: d.date, run: straightRun(d) }))
    .filter((d) => d.run.length >= 2)
    .slice(-recent)
    .map((d) => ({
      date: d.date,
      weightKg: d.run[0]!.weight_kg!,
      reps: d.run.map((s) => s.reps!),
    }));
  const drops = rows.map((r) => (r.reps[0]! - r.reps.at(-1)!) / r.reps[0]!);
  return {
    days: rows.reverse(),
    avgDropPct:
      rows.length >= MIN_DROP_DAYS
        ? Math.round((drops.reduce((a, b) => a + b, 0) / drops.length) * 100)
        : null,
  };
}

export const REST_BUCKETS = [
  { key: "short", label: "2 分未満", max: 120 },
  { key: "mid", label: "2〜3 分", max: 180 },
  { key: "long", label: "3 分以上", max: Infinity },
] as const;

export const MIN_REST_PAIRS = 8;
const MIN_BUCKET_PAIRS = 3;

export type RestEffect = {
  pairs: number;
  enough: boolean;
  buckets: {
    key: string;
    label: string;
    pairs: number;
    /** Reps kept against the set before, in %; null with too few pairs to say. */
    keptPct: number | null;
    avgRestSec: number | null;
  }[];
};

/**
 * Rest before a set against the reps kept from the set before it, for back-to-back plain
 * sets at the same weight. Says nothing until there are enough pairs.
 */
export function restEffect(days: ExerciseDay[]): RestEffect {
  const pairs: { rest: number; kept: number }[] = [];
  for (const d of days) {
    for (let i = 1; i < d.sets.length; i++) {
      const prev = d.sets[i - 1]!;
      const cur = d.sets[i]!;
      if (!straight(prev) || !straight(cur) || prev.weight_kg !== cur.weight_kg) continue;
      if (cur.restSec === null) continue;
      pairs.push({ rest: cur.restSec, kept: cur.reps! / prev.reps! });
    }
  }
  const enough = pairs.length >= MIN_REST_PAIRS;
  let min = 0;
  const buckets = REST_BUCKETS.map((b) => {
    const inside = pairs.filter((p) => p.rest >= min && p.rest < b.max);
    min = b.max;
    const mean = (xs: number[]) => xs.reduce((a, c) => a + c, 0) / xs.length;
    return {
      key: b.key,
      label: b.label,
      pairs: inside.length,
      keptPct:
        enough && inside.length >= MIN_BUCKET_PAIRS
          ? Math.round(mean(inside.map((p) => p.kept)) * 100)
          : null,
      avgRestSec: inside.length ? Math.round(mean(inside.map((p) => p.rest))) : null,
    };
  });
  return { pairs: pairs.length, enough, buckets };
}

export type ExerciseRow = {
  exerciseId: string;
  name: string;
  days: number;
  lastDate: string;
  e1rmKg: number | null;
  /** Change in e1RM from the first day in the period to the last; null with one day. */
  e1rmDiff: number | null;
};

/** Exercises trained in the given sets, most recently trained first. */
export function exerciseList(
  sets: (AnalysisSet & { exercise_id: string; name: string })[],
): ExerciseRow[] {
  const byExercise = new Map<string, typeof sets>();
  for (const s of sets)
    byExercise.set(s.exercise_id, [...(byExercise.get(s.exercise_id) ?? []), s]);
  return [...byExercise.entries()]
    .flatMap(([exerciseId, list]) => {
      const days = exerciseDays(list);
      const last = days.at(-1);
      if (!last) return [];
      return [
        {
          exerciseId,
          name: list[0]!.name,
          days: days.length,
          lastDate: last.date,
          e1rmKg: last.e1rmKg,
          e1rmDiff: metricChange(days, "e1rm")?.diff ?? null,
        },
      ];
    })
    .sort((a, b) => b.lastDate.localeCompare(a.lastDate) || b.days - a.days);
}
