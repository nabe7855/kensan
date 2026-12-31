import { describe, expect, it } from "vitest";
import {
  crossFindings,
  dayFacts,
  goodBadDays,
  MIN_GROUP,
  MIN_PAIRS,
  trainingByDay,
  type CrossCheckin,
  type CrossMeal,
  type DayFacts,
} from "@/lib/cross-analysis";
import { addDaysISO } from "@/lib/prep";
import type { Session, SessionSet } from "@/lib/sessions";

const START = "2026-10-01";
const day = (i: number) => addDaysISO(START, i);

const checkin = (date: string, over: Partial<CrossCheckin> = {}): CrossCheckin => ({
  date,
  weight_kg: null,
  sleep: null,
  mood: null,
  energy: null,
  bowel: null,
  salt_level: null,
  ...over,
});
const meal = (date: string, hm: string, carb: number, kcal = 500): CrossMeal => ({
  date,
  eaten_at: `${date}T${hm}:00+09:00`,
  items: [{ grams: 100, food: { kcal, carb_g: carb } }],
});
let n = 0;
const set = (ex: string, kg: number, reps: number, over: Partial<SessionSet> = {}): SessionSet => ({
  id: `s${n++}`,
  exercise_id: ex,
  set_no: n,
  set_type: "normal",
  weight_kg: kg,
  reps,
  rir: null,
  is_pr: false,
  done_at: null,
  bodyweight_kg: null,
  load_mode: null,
  exercise: { name_ja: ex, muscle_groups: [], equipment: "barbell" },
  ...over,
});
const session = (date: string, sets: SessionSet[], gym_id: string | null = null) =>
  ({ started_at: `${date}T18:00:00+09:00`, gym_id, sets }) satisfies Pick<
    Session,
    "started_at" | "gym_id" | "sets"
  >;
const blank = (date: string, over: Partial<DayFacts> = {}): DayFacts => ({
  date,
  weightKg: null,
  sleep: null,
  mood: null,
  energy: null,
  bowel: null,
  saltFelt: null,
  kcal: null,
  carbG: null,
  lastMealMin: null,
  trained: false,
  hardSets: 0,
  e1rmChangePct: null,
  ...over,
});
const finding = (days: DayFacts[], key: string) => crossFindings(days).find((f) => f.key === key)!;

describe("dayFacts", () => {
  const facts = dayFacts({
    from: day(0),
    to: day(2),
    checkins: [checkin(day(0), { weight_kg: 70, sleep: 4 })],
    meals: [
      meal(day(0), "08:00", 50),
      meal(day(0), "21:30", 80),
      { ...meal(day(1), "12:00", 999), eaten_at: null },
      { date: day(0), eaten_at: `${day(1)}T00:30:00+09:00`, items: [] },
    ],
    sessions: [
      session(day(0), [set("bench", 100, 5), set("bench", 40, 10, { set_type: "warmup" })]),
    ],
  });

  it("has a row for every day, recorded or not", () => {
    expect(facts.map((f) => f.date)).toEqual([day(0), day(1), day(2)]);
  });
  it("sums what was eaten and takes the last meal's time", () => {
    expect(facts[0]).toMatchObject({ kcal: 1000, carbG: 130, lastMealMin: 21 * 60 + 30 });
  });
  it("leaves a day with only planned meals as unrecorded, not zero", () => {
    expect(facts[1]).toMatchObject({ kcal: null, carbG: null, lastMealMin: null });
  });
  it("counts hard sets without warm-ups", () => {
    expect(facts[0]).toMatchObject({ trained: true, hardSets: 1, weightKg: 70, sleep: 4 });
    expect(facts[1]).toMatchObject({ trained: false, hardSets: 0, e1rmChangePct: null });
  });
});

describe("trainingByDay", () => {
  it("compares each exercise with the last time it was done", () => {
    const t = trainingByDay([
      session(day(0), [set("bench", 100, 1)]),
      session(day(7), [set("bench", 105, 1), set("squat", 140, 1)]),
    ]);
    expect(t.get(day(0))?.changes).toEqual([]);
    expect(t.get(day(7))?.changes).toEqual([5]);
  });
  it("does not compare a machine across gyms or a different way of writing the weight", () => {
    const machine = { exercise: { name_ja: "press", muscle_groups: [], equipment: "machine" } };
    const t = trainingByDay([
      session(day(0), [set("press", 60, 1, machine)], "a"),
      session(day(7), [set("press", 90, 1, machine)], "b"),
      session(day(14), [set("curl", 20, 1)]),
      session(day(21), [set("curl", 12, 1, { load_mode: "per_hand" })]),
    ]);
    expect(t.get(day(7))?.changes).toEqual([]);
    expect(t.get(day(21))?.changes).toEqual([]);
  });
});

describe("crossFindings", () => {
  it("says nothing until there are enough days", () => {
    const days = Array.from({ length: 6 }, (_, i) =>
      blank(day(i), { carbG: i % 2 ? 300 : 100, weightKg: 70 }),
    );
    const f = finding(days, "carb_weight");
    expect(f.pairs).toBe(5);
    expect(f.enough).toBe(false);
    expect(f.clear).toBe(false);
    expect(f.summary).toContain(`合計 ${MIN_PAIRS} 日`);
  });

  it("carbs and next morning's weight: splits at the person's own median", () => {
    // High-carb days are followed by +0.5 kg, low-carb days by −0.5 kg.
    let w = 70;
    const days = Array.from({ length: 31 }, (_, i) => {
      const high = i % 2 === 0;
      const d = blank(day(i), { carbG: high ? 300 : 100, weightKg: w });
      w += high ? 0.5 : -0.5;
      return d;
    });
    const f = finding(days, "carb_weight");
    expect(f.enough).toBe(true);
    expect(f.clear).toBe(true);
    expect(f.groups).toEqual([
      { label: "少なめ", days: 15, mean: -0.5 },
      { label: "多め", days: 15, mean: 0.5 },
    ]);
    expect(f.summary).toContain("+0.50kg");
    expect(f.summary).toContain("−0.50kg");
  });

  it("does not point at a gap that the daily scatter swallows", () => {
    // Weight swings ±1 kg at random-looking intervals; carbs barely matter.
    const swing = [1, -1, -1, 1, 1, -1, 1, -1, -1, 1];
    let w = 70;
    const days = Array.from({ length: 42 }, (_, i) => {
      const d = blank(day(i), { carbG: i % 2 ? 300 : 100, weightKg: w });
      w += swing[i % swing.length]! + (i % 2 ? 0.02 : 0);
      return d;
    });
    const f = finding(days, "carb_weight");
    expect(f.enough).toBe(true);
    expect(f.clear).toBe(false);
    expect(f.summary).toContain("ばらつき");
  });

  it("salt felt in the morning goes with the change since the morning before", () => {
    const days = Array.from({ length: 30 }, (_, i) =>
      blank(day(i), {
        weightKg: 70 + (i % 2 ? 0.6 : 0),
        saltFelt: i % 2 ? "high" : "low",
      }),
    );
    const f = finding(days, "salt_weight");
    expect(f.groups.map((g) => [g.label, g.mean])).toEqual([
      ["少なめ", -0.6],
      ["普通", null],
      ["多め", 0.6],
    ]);
    expect(f.clear).toBe(true);
  });

  it("a group with too few days is shown but not compared", () => {
    const days = Array.from({ length: 30 }, (_, i) =>
      blank(day(i), {
        weightKg: 70,
        bowel: i < 3 ? "bad" : i % 2 ? "good" : "normal",
      }),
    );
    const f = finding(days, "bowel_weight");
    expect(f.groups.find((g) => g.label === "悪い")!.days).toBeLessThan(MIN_GROUP);
    expect(f.enough).toBe(true);
    expect(f.summary).not.toContain("「悪い」");
  });

  it("last meal time goes with the next morning's sleep", () => {
    const days = Array.from({ length: 30 }, (_, i) =>
      blank(day(i), {
        lastMealMin: i % 2 ? 23 * 60 : 19 * 60,
        // Sleep recorded the morning after: late meal the day before → 2, early → 4.
        sleep: i === 0 ? null : (i - 1) % 2 ? 2 : 4,
      }),
    );
    const f = finding(days, "lastmeal_sleep");
    expect(f.groups.map((g) => [g.label, g.mean])).toEqual([
      ["20 時より前", 4],
      ["20〜22 時", null],
      ["22 時以降", 2],
    ]);
  });

  it("sleep and training uses training days only", () => {
    const days = Array.from({ length: 40 }, (_, i) =>
      blank(day(i), {
        sleep: i % 2 ? 5 : 2,
        trained: i % 4 < 2,
        e1rmChangePct: i % 4 < 2 ? (i % 2 ? 2 : -2) : null,
      }),
    );
    const f = finding(days, "sleep_training");
    expect(f.pairs).toBe(20);
    expect(f.groups.map((g) => g.mean)).toEqual([-2, null, 2]);
  });

  it("training load and next morning's energy separates days off", () => {
    const days = Array.from({ length: 31 }, (_, i) => {
      const kind = i % 3; // 0 off, 1 few sets, 2 many sets
      const before = (i + 2) % 3;
      return blank(day(i), {
        trained: kind !== 0,
        hardSets: kind === 1 ? 10 : kind === 2 ? 30 : 0,
        energy: i === 0 ? null : before === 0 ? 4 : before === 1 ? 3 : 2,
      });
    });
    const f = finding(days, "load_energy");
    expect(f.groups.map((g) => [g.label, g.mean])).toEqual([
      ["オフの日", 4],
      ["セット少なめ", 3],
      ["セット多め", 2],
    ]);
  });
});

describe("goodBadDays", () => {
  it("needs enough of both kinds of day", () => {
    const g = goodBadDays([blank(day(0), { mood: 5, energy: 5 })]);
    expect(g).toMatchObject({ goodDays: 1, badDays: 0, enough: false });
  });

  it("puts the morning's sleep and the day before side by side", () => {
    const days = Array.from({ length: 24 }, (_, i) => {
      const good = i % 2 === 1;
      return blank(day(i), {
        mood: good ? 5 : 1,
        energy: good ? 4 : 2,
        sleep: good ? 4 : 2,
        // The day before a good day (an even day) was a 2,400 kcal training day.
        kcal: i % 2 === 0 ? 2400 : 1800,
        trained: i % 2 === 0,
        lastMealMin: i % 2 === 0 ? 19 * 60 + 30 : 23 * 60,
      });
    });
    const g = goodBadDays(days);
    expect(g.enough).toBe(true);
    const row = (label: string) => g.rows.find((r) => r.label === label)!;
    expect(row("その朝の睡眠")).toMatchObject({ good: 4, bad: 2 });
    expect(row("前日の摂取カロリー")).toMatchObject({ good: 2400, bad: 1800 });
    expect(row("前日の最後の食事")).toMatchObject({ good: 19.5, bad: 23 });
    expect(row("前日にトレーニングした割合")).toMatchObject({ good: 100, bad: 0 });
    expect(row("前日の炭水化物")).toMatchObject({ good: null, bad: null });
  });

  it("leaves a day with no mood or energy out of both", () => {
    expect(goodBadDays([blank(day(0))])).toMatchObject({ goodDays: 0, badDays: 0 });
  });
});
