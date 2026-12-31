import { describe, expect, it } from "vitest";
import {
  bests,
  exerciseDays,
  exerciseList,
  metricChange,
  metricValue,
  prHistory,
  repDropoff,
  restEffect,
  type AnalysisSet,
} from "@/lib/exercise-analysis";

let no = 0;
/** A set done `min` minutes after 18:00 JST on the date. */
const set = (
  date: string,
  min: number,
  kg: number | null,
  reps: number | null,
  type = "normal",
): AnalysisSet => ({
  workout_id: date,
  set_no: ++no,
  set_type: type,
  weight_kg: kg,
  reps,
  done_at: new Date(Date.parse(`${date}T18:00:00+09:00`) + min * 60_000).toISOString(),
});

const history = [
  set("2026-11-02", 0, 40, 10, "warmup"),
  set("2026-11-02", 3, 80, 8),
  set("2026-11-02", 6, 80, 7),
  set("2026-11-02", 9, 80, 6),
  set("2026-11-09", 0, 82.5, 8),
  set("2026-11-09", 2, 82.5, 6),
  set("2026-11-16", 0, 82.5, 7),
  set("2026-11-16", 4, 82.5, 7),
  set("2026-11-16", 8, 60, 15, "drop"),
];

describe("exercise days", () => {
  const days = exerciseDays([...history].reverse());

  it("makes a row per workout, oldest first, without warm-ups in the figures", () => {
    expect(days.map((d) => d.date)).toEqual(["2026-11-02", "2026-11-09", "2026-11-16"]);
    expect(days[0]).toMatchObject({
      hardSets: 3,
      topWeightKg: 80,
      topReps: 8,
      totalReps: 21,
      volumeKg: 1680,
      e1rmKg: 101.3,
      bestSet: "80kg×8",
    });
    expect(days[0]!.sets.map((s) => s.restSec)).toEqual([null, 180, 180, 180]);
  });

  it("uses the Japan date, also for a late-night set", () => {
    const late = exerciseDays([
      { ...set("2026-11-20", 0, 50, 5), done_at: "2026-11-20T15:30:00Z" },
    ]);
    expect(late[0]!.date).toBe("2026-11-21");
  });

  it("keeps what was not recorded as null instead of 0", () => {
    const [day] = exerciseDays([
      set("2026-11-03", 0, null, 12),
      set("2026-11-03", 2, 50, null),
      { ...set("2026-11-03", 4, 50, 8), done_at: null },
    ]);
    expect(day).toMatchObject({
      hardSets: 1,
      totalReps: 12,
      topWeightKg: null,
      topReps: null,
      volumeKg: null,
      e1rmKg: null,
      bestSet: null,
    });
    expect(metricValue(day!, "volume")).toBeNull();
    expect(metricValue(day!, "reps")).toBe(12);
  });

  it("gives the change from the first recorded value to the last", () => {
    expect(metricChange(days, "weight")).toEqual({
      from: { date: "2026-11-02", value: 80 },
      to: { date: "2026-11-16", value: 82.5 },
      diff: 2.5,
      pct: 3,
    });
    expect(metricChange(days.slice(0, 1), "e1rm")).toBeNull();
  });
});

describe("personal bests", () => {
  const days = exerciseDays(history);

  it("lists each time a best was beaten, newest first; the first day is the baseline", () => {
    expect(prHistory(days)).toEqual([
      { date: "2026-11-09", kind: "weight", valueKg: 82.5, gainKg: 2.5, set: "82.5kg×8" },
      { date: "2026-11-09", kind: "e1rm", valueKg: 104.5, gainKg: 3.2, set: "82.5kg×8" },
    ]);
    expect(prHistory(days.slice(0, 1))).toEqual([]);
  });

  it("finds the all-time bests, the earliest day winning a tie", () => {
    expect(bests(days)).toEqual({
      e1rm: { valueKg: 104.5, date: "2026-11-09", set: "82.5kg×8" },
      weight: { valueKg: 82.5, date: "2026-11-09", reps: 8 },
    });
    expect(bests([])).toEqual({ e1rm: null, weight: null });
  });
});

describe("rep drop-off", () => {
  it("compares sets at the first working weight, leaving out drop sets and warm-ups", () => {
    const d = repDropoff(exerciseDays(history));
    expect(d.days).toEqual([
      { date: "2026-11-16", weightKg: 82.5, reps: [7, 7] },
      { date: "2026-11-09", weightKg: 82.5, reps: [8, 6] },
      { date: "2026-11-02", weightKg: 80, reps: [8, 7, 6] },
    ]);
    // (0 + 25 + 25) / 3
    expect(d.avgDropPct).toBe(17);
  });

  it("gives no average from fewer than 3 days", () => {
    const d = repDropoff(exerciseDays(history.slice(0, 6)));
    expect(d.days).toHaveLength(2);
    expect(d.avgDropPct).toBeNull();
  });

  it("skips days with a single set at that weight", () => {
    expect(repDropoff(exerciseDays([set("2026-11-01", 0, 60, 10)])).days).toEqual([]);
  });
});

describe("rest and reps", () => {
  it("says nothing until there are enough pairs", () => {
    const r = restEffect(exerciseDays(history));
    expect(r.pairs).toBe(4);
    expect(r.enough).toBe(false);
    expect(r.buckets.every((b) => b.keptPct === null)).toBe(true);
  });

  it("groups pairs by the rest before the later set", () => {
    const many: AnalysisSet[] = [];
    for (let day = 1; day <= 4; day++) {
      const date = `2026-10-0${day}`;
      // rests: 1 min (keeps 6/10), 4 min (keeps 6/6)
      many.push(set(date, 0, 70, 10), set(date, 1, 70, 6), set(date, 5, 70, 6));
    }
    const r = restEffect(exerciseDays(many));
    expect(r.pairs).toBe(8);
    expect(r.enough).toBe(true);
    expect(r.buckets).toEqual([
      { key: "short", label: "2 分未満", pairs: 4, keptPct: 60, avgRestSec: 60 },
      { key: "mid", label: "2〜3 分", pairs: 0, keptPct: null, avgRestSec: null },
      { key: "long", label: "3 分以上", pairs: 4, keptPct: 100, avgRestSec: 240 },
    ]);
  });

  it("ignores pairs across a weight change or a break over 15 minutes", () => {
    const r = restEffect(
      exerciseDays([
        set("2026-10-10", 0, 70, 10),
        set("2026-10-10", 2, 75, 6),
        set("2026-10-10", 30, 75, 6),
      ]),
    );
    expect(r.pairs).toBe(0);
  });
});

describe("exercise list", () => {
  it("lists exercises by the last day trained, with the latest e1RM and its change", () => {
    const rows = exerciseList([
      ...history.map((s) => ({ ...s, exercise_id: "bench", name: "ベンチプレス" })),
      { ...set("2026-11-20", 0, 20, 12), exercise_id: "raise", name: "サイドレイズ" },
    ]);
    expect(rows).toEqual([
      {
        exerciseId: "raise",
        name: "サイドレイズ",
        days: 1,
        lastDate: "2026-11-20",
        e1rmKg: 28,
        e1rmDiff: null,
      },
      {
        exerciseId: "bench",
        name: "ベンチプレス",
        days: 3,
        lastDate: "2026-11-16",
        e1rmKg: 101.8,
        e1rmDiff: 0.5,
      },
    ]);
  });
});
