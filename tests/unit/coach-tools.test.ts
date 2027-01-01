import { describe, expect, it } from "vitest";
import { linkParts, splitSources, toTurns, withSources } from "@/lib/ai/coach";
import { calendarNote, MAX_RESULT_CHARS, runTool, TOOL_DEFS, TOOLS } from "@/lib/ai/coach-tools";
import { jstTime, mealTime, saltFromSodium } from "@/lib/ai/daily";
import type { ConditionRow, HistoryRow, MealRow } from "@/lib/ai/records";
import { allRows, recordsFor, type Records } from "@/lib/ai/records-db";
import type { Target } from "@/lib/nutrition";
import type { Session, SessionSet } from "@/lib/sessions";

const today = "2026-11-26"; // Thursday

const EX = {
  row: { id: "row", name_ja: "ベントオーバーロウ", groups: ["back", "biceps"] },
  press: { id: "press", name_ja: "ショルダープレス", groups: ["shoulders", "triceps"] },
  side: { id: "side", name_ja: "シーテッド・サイドレイズ", groups: ["shoulders"] },
  own: { id: "own", name_ja: "謎マシン", groups: [] },
};
type Ex = keyof typeof EX;

let n = 0;
const set = (ex: Ex, kg: number | null, reps: number | null, at: string, type = "normal") =>
  ({
    id: `s${n++}`,
    exercise_id: ex,
    set_no: n,
    set_type: type,
    weight_kg: kg,
    reps,
    rir: null,
    is_pr: false,
    done_at: at,
    bodyweight_kg: null,
    exercise: { name_ja: EX[ex].name_ja, muscle_groups: EX[ex].groups },
  }) satisfies SessionSet;
const t = (date: string, hm: string) => `${date}T${hm}:00+09:00`;
const session = (date: string, sets: SessionSet[]): Session => ({
  id: date,
  started_at: t(date, "18:00"),
  ended_at: t(date, "19:00"),
  pump: 3,
  soreness: null,
  joint: null,
  load_feel: null,
  pain_areas: [],
  sets,
});

const sessions = [
  session("2026-11-25", [
    set("press", 40, 8, t("2026-11-25", "18:05"), "warmup"),
    set("press", 60, 8, t("2026-11-25", "18:10")),
    set("press", 60, null, t("2026-11-25", "18:12")),
    set("side", 10, 12, t("2026-11-25", "18:30")),
  ]),
  session("2026-11-23", [
    set("row", 80, 10, t("2026-11-23", "18:05")),
    set("row", 80, 8, t("2026-11-23", "18:08")),
    set("own", 30, 10, t("2026-11-23", "18:20")),
  ]),
  session("2026-11-18", [
    set("press", 57.5, 8, t("2026-11-18", "18:10")),
    set("side", 10, 15, t("2026-11-18", "18:30")),
  ]),
];

const food = (name: string, sodium: number | null = null) => ({
  name,
  kcal: 400,
  protein_g: 25,
  fat_g: 20,
  carb_g: 30,
  sodium_mg: sodium,
});
const meals: MealRow[] = [
  {
    date: "2026-11-25",
    eaten_at: "2026-11-25T16:30:00.000Z",
    slot: "夜",
    title: null,
    items: [{ grams: 100, food: food("鶏むね肉") }],
  },
  {
    date: "2026-11-25",
    eaten_at: t("2026-11-25", "08:00"),
    slot: "朝",
    title: "いつもの朝",
    items: [{ grams: 200, food: food("ごはん", 1000) }],
  },
  // Planned, not eaten.
  {
    date: "2026-11-24",
    eaten_at: null,
    slot: "朝",
    title: null,
    items: [{ grams: 100, food: food("卵") }],
  },
];
const target = (from: string, type: "train" | "off", kcal: number): Target => ({
  effective_from: from,
  day_type: type,
  kcal,
  protein_g: 150,
  fat_g: 50,
  carb_g: 200,
});
const targets = [
  target("2026-10-01", "train", 2600),
  target("2026-11-20", "train", 2400),
  target("2026-12-10", "train", 2200),
  target("2026-10-01", "off", 2100),
];
const checkin = (date: string, extra: Partial<ConditionRow> = {}): ConditionRow => ({
  date,
  weight_kg: null,
  weighed_at: null,
  hunger: null,
  sleep: null,
  mood: null,
  energy: null,
  libido: null,
  bowel: null,
  salt_level: null,
  rhr: null,
  temp_c: null,
  pain_areas: [],
  note: null,
  ...extra,
});

const inRange = <T extends { date: string }>(list: T[], a: string, b: string) =>
  list.filter((x) => x.date >= a && x.date <= b);
const jst = (s: Session) => s.started_at.slice(0, 10);

const records = {
  exercises: async () =>
    Object.values(EX).map((e) => ({
      id: e.id,
      name_ja: e.name_ja,
      name_en: null,
      muscle_groups: e.groups,
      equipment: null,
    })),
  sessions: async (a: string, b: string) => sessions.filter((s) => jst(s) >= a && jst(s) <= b),
  setHistory: async (ids: string[], to: string): Promise<HistoryRow[]> =>
    sessions
      .filter((s) => jst(s) <= to)
      .flatMap((s) => s.sets.map((x) => ({ ...x, date: jst(s) })))
      .filter((x) => ids.includes(x.exercise_id)),
  trainedDates: async () => new Set(sessions.map(jst)),
  setTargets: async () => [{ key: "delt_mid", min_sets: 8, max_sets: 14 }],
  gyms: async () => [{ id: "g1", name: "本店" }],
  overrides: async () => new Map(),
  meals: async (a: string, b: string) => inRange(meals, a, b),
  checkins: async (a: string, b: string) =>
    inRange(
      [
        checkin("2026-11-24", { weight_kg: 70.2, sleep: 4 }),
        checkin("2026-11-26", { weight_kg: 70, weighed_at: "2026-11-25T22:30:00.000Z", sleep: 2 }),
      ],
      a,
      b,
    ),
  targets: async () => targets,
  exerciseNotes: async () => new Map(),
  profile: async () => null,
  prep: async () => ({
    contest_name: "東京",
    contest_date: "2026-11-04",
    start_date: "2026-07-01",
    start_weight_kg: 78,
    target_weight_kg: 70,
    weekly_rate_pct: 0.6,
    why_text: null,
  }),
  contests: async () => [
    {
      id: "c1",
      name: "東京オープン",
      date: "2026-11-15",
      category: null,
      location: null,
      note: null,
      goal: "予選通過",
      target_weight_kg: 70,
      result: "5 位",
      stage_weight_kg: 70.4,
      reflection: "背中の広がりが課題",
    },
  ],
  healthDays: async () => [
    { date: "2026-11-24", steps: 8000, sleep_min: 420, active_kcal: null },
    { date: "2026-11-26", steps: 10000, sleep_min: null, active_kcal: 500 },
  ],
  seasonPhases: async () => [
    { kind: "recover", start_date: "2026-11-16", end_date: "2026-12-20", note: null },
    { kind: "bulk", start_date: "2026-12-21", end_date: "2027-03-31", note: "週 +0.25%" },
    { kind: "cut", start_date: "2027-04-01", end_date: "2027-06-30", note: null },
    { kind: "unknown", start_date: "2027-07-01", end_date: "2027-07-31", note: null },
  ],
  foodSearch: async (q: string) =>
    q === "ない"
      ? []
      : [
          {
            ...food("にわとり むね 皮なし 焼き"),
            id: "f-long",
            unit_name: null,
            unit_grams: null,
            user_id: null,
          },
          { ...food("卵"), id: "f-egg", unit_name: "個", unit_grams: 50, user_id: null },
          {
            ...food("いつもの鶏むね"),
            id: "f-own",
            unit_name: null,
            unit_grams: null,
            user_id: "me",
          },
        ],
} as unknown as Records;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function call(name: string, input: unknown = {}): Promise<any> {
  const r = await runTool(name, input, { records, today });
  expect(r.isError, r.content).toBe(false);
  return JSON.parse(r.content);
}

describe("coach lookups", () => {
  it("前回の背中トレの内容をすべて教えて: the latest back workout with every set", async () => {
    const d = await call("get_workouts", { body_part: "back", latest: 1 });
    expect(d.workouts).toHaveLength(1);
    expect(d.workouts[0]).toMatchObject({ date: "2026-11-23", hard_sets: 3, minutes: 60 });
    expect(d.workouts[0].exercises[0]).toMatchObject({
      name: "ベントオーバーロウ",
      sets: ["80kg×10", "80kg×8 (前のセットから3:00)"],
      volume_kg: 1440,
    });
    expect(d.workouts[0].exercises[1].part).toBe("未設定");
  });

  it("shows warm-ups and missing reps without counting them", async () => {
    const d = await call("get_workouts", { from: "2026-11-25", to: "2026-11-25" });
    const press = d.workouts[0].exercises[0];
    expect(press.hard_sets).toBe(1);
    expect(press.sets[0]).toContain("[ウォームアップ]");
    expect(press.sets[2]).toContain("回数未入力");
  });

  it("シーテッドサイドレイズの過去1か月: finds the name written differently and compares", async () => {
    const d = await call("get_exercise_history", {
      exercise: "シーテッドサイドレイズ",
      from: "2026-10-27",
      to: today,
    });
    expect(d.exercises[0].days.map((x: { date: string }) => x.date)).toEqual([
      "2026-11-18",
      "2026-11-25",
    ]);
    expect(d.exercises[0].change_first_to_last).toMatchObject({ top_weight_kg: 0, volume_kg: -30 });
    expect(d.exercises[0].screen).toBe("/analysis/exercise/side");
    expect(d.exercises[0].analysis.best_e1rm_in_period.days_trained_since).toBeTypeOf("number");
    expect(d.exercises[0].analysis.rest_and_reps_kept).toContain("傾向は言えない");
  });

  it("says an exercise wasn't found instead of returning nothing", async () => {
    const d = await call("get_exercise_history", {
      exercise: "懸垂",
      from: "2026-11-01",
      to: today,
    });
    expect(d.result).toContain("見つからない");
    expect(d.exercises_recorded_in_period).toContain("ショルダープレス");
  });

  it("昨日の肩トレで自己ベストを更新した種目は？: judged against earlier records", async () => {
    const d = await call("get_personal_records", {
      from: "2026-11-25",
      to: "2026-11-25",
      body_part: "shoulders",
    });
    const by = Object.fromEntries(d.exercises.map((e: { name: string }) => [e.name, e]));
    expect(by["ショルダープレス"]).toMatchObject({
      status: "自己ベスト更新",
      updated: ["推定1RM", "最高重量", "同じ重量以上での回数"].slice(0, 2),
    });
    expect(by["シーテッド・サイドレイズ"].status).toBe("更新なし");
  });

  it("今週と先週の部位別セット数: totals add up and the week in progress is marked", async () => {
    const d = await call("get_training_summary", {
      from: "2026-11-23",
      to: today,
      compare_from: "2026-11-16",
      compare_to: "2026-11-22",
    });
    expect(d.current).toMatchObject({
      in_progress: true,
      hard_sets_total: 5,
      hard_sets_without_part: 1,
      sets_missing_reps: 1,
    });
    const parts = d.current.parts.reduce(
      (s: number, p: { hard_sets: number }) => s + p.hard_sets,
      0,
    );
    expect(parts + 1).toBe(5);
    expect(d.difference.hard_sets_by_part).toMatchObject({ 背中: 2, 肩: 0 });
    expect(d.current.assist_muscle_sets).toEqual({ 二頭: 2, 三頭: 1 });
    expect(d.current.detail_muscle_sets).toEqual([
      { muscle: "上腕二頭筋", prime_sets: 0, assist_sets: 2, days: 0 },
      { muscle: "上腕三頭筋", prime_sets: 0, assist_sets: 1, days: 0 },
    ]);
    const unset = d.current.sets_without_detail_muscle.reduce(
      (n: number, u: { hard_sets: number }) => n + u.hard_sets,
      0,
    );
    expect(unset).toBe(5);
    expect(d.own_weekly_set_targets).toEqual({ "肩・中部": "8〜14（主動筋のセット）" });
  });

  it("現在の栄養目標: current, past and scheduled stay apart", async () => {
    const d = await call("get_nutrition_targets");
    expect(d.train_day.current).toMatchObject({
      kcal: 2400,
      from: "2026-11-20",
      until: "2026-12-09",
    });
    expect(d.train_day.past.map((x: { kcal: number }) => x.kcal)).toEqual([2600]);
    expect(d.train_day.scheduled.map((x: { kcal: number }) => x.kcal)).toEqual([2200]);
    expect(d.off_day.current.kcal).toBe(2100);
  });

  it("昨日の食事内容と時刻: a late meal stays on its day, planned meals are not eaten ones", async () => {
    const d = await call("get_meals", { from: "2026-11-24", to: "2026-11-25" });
    expect(d.unrecorded_days).toEqual(["2026-11-24"]);
    const day = d.days[0];
    expect(day.meals.map((m: { at: string }) => m.at)).toEqual(["08:00", "25:30"]);
    expect(day.meals[0]).toMatchObject({ name: "いつもの朝", foods: ["ごはん 200g"] });
    expect(day.total.kcal).toBe(1200);
    expect(day.target_that_day.kcal).toBe(2400);
    expect(day.salt_g).toBeCloseTo(5.1);
    expect(day.foods_without_salt_data).toBe(1);
  });

  it("keeps unrecorded values as null, not 0", async () => {
    const d = await call("get_condition", { from: "2026-11-24", to: today });
    expect(d.unrecorded_days).toEqual(["2026-11-25"]);
    expect(d.average).toMatchObject({ weight_avg_kg: 70.1, weight_days: 2, mood_avg: null });
    expect(d.daily[1]).toMatchObject({ weighed_at: "07:30", mood: null });
  });

  it("adds what the phone measured beside the check-ins, without mixing the two", async () => {
    const d = await call("get_condition", { from: "2026-11-24", to: today });
    expect(d.apple_health).toMatchObject({
      days: 2,
      steps_avg: 9000,
      sleep_hours_avg: 7,
      active_kcal_avg: 500,
    });
    expect(d.apple_health.daily[0]).toEqual({
      date: "2026-11-24",
      steps: 8000,
      sleep_hours: 7,
      active_kcal: null,
    });
    expect(d.average.sleep_avg).not.toBe(7);
  });

  it("睡眠とトレーニング: too few days is said, not dressed up as a tendency", async () => {
    const d = await call("get_sleep_and_training", { from: "2026-11-01", to: today });
    expect(d.enough_to_see_a_tendency).toBe(false);
    expect(d.workouts).toBe(3);
  });

  it("reports a finished contest as finished", async () => {
    const d = await call("get_profile_and_goals");
    expect(d.prep.countdown).toBe("終了");
    expect(d.contest_status).toContain("終了");
    expect(d.height_cm).toBeNull();
  });

  it("gives each contest's goal and result, and where today sits in the year plan", async () => {
    const d = await call("get_profile_and_goals");
    expect(d.contests[0]).toMatchObject({
      goal: "予選通過",
      target_weight_kg: 70,
      result: "5 位",
      stage_weight_kg: 70.4,
      reflection: "背中の広がりが課題",
    });
    // 2026-11-26 is in the recovery phase, which ends on 12/20; the build-up starts the day after.
    expect(d.year_plan.now).toMatchObject({ phase: "回復", days_left: 25 });
    expect(d.year_plan.next).toMatchObject({
      phase: "増量",
      starts_in_days: 25,
      note: "週 +0.25%",
    });
    expect(d.year_plan.all.map((p: { phase: string }) => p.phase)).toEqual([
      "回復",
      "増量",
      "減量",
    ]);
  });

  it("builds the overview with every figure from the app", async () => {
    const d = await call("get_overview");
    expect(d.training.hard_sets).toBe(5);
    expect(d.estimates.bmr_kcal).toBeNull();
    expect(d.prep).toBeNull();
  });
});

describe("coach lookup limits", () => {
  const run = (name: string, input: unknown, r = records) =>
    runTool(name, input, { records: r, today });

  it("explains bad input so the AI can correct it", async () => {
    expect((await run("get_meals", { from: "2026-11-31", to: today })).isError).toBe(true);
    expect((await run("get_meals", { from: today, to: "2026-11-01" })).content).toContain("from");
    expect((await run("get_meals", { from: "2024-01-01", to: today })).content).toContain("93");
    expect((await run("drop_table", {})).isError).toBe(true);
    expect((await run("get_workouts", { body_part: null, latest: 1 })).isError).toBe(false);
  });

  it("tells a failed read apart from no records, and refuses oversized results", async () => {
    const broken = { ...records, targets: async () => Promise.reject(new Error("db")) } as Records;
    const r = await run("get_nutrition_targets", {}, broken);
    expect(r).toMatchObject({ isError: true, source: null });
    expect(r.content).toContain("失敗");
    const huge = {
      ...records,
      fridge: async () => Array.from({ length: 100 }, () => ({ foods: food("あ".repeat(400)) })),
    } as unknown as Records;
    const h = await run("get_saved_items", { kind: "fridge" }, huge);
    expect(h.isError).toBe(true);
    expect(h.content.length).toBeLessThan(MAX_RESULT_CHARS);
  });

  it("記録どうしの関係: too few days is said for every comparison", async () => {
    const r = await run("get_cross_analysis", { from: "2026-10-01", to: today });
    expect(r.isError).toBe(false);
    const d = JSON.parse(r.content) as {
      caution: string;
      screen: string;
      comparisons: { what: string; enough: boolean; summary: string }[];
      good_and_bad_days: { enough: boolean; averages?: unknown };
    };
    expect(d.comparisons.map((c) => c.what)).toContain("炭水化物と翌朝の体重");
    expect(d.comparisons).toHaveLength(7);
    for (const c of d.comparisons) {
      expect(c.enough).toBe(false);
      expect(c.summary).toContain("記録が足りません");
    }
    expect(d.good_and_bad_days.enough).toBe(false);
    expect(d.good_and_bad_days.averages).toBeUndefined();
    expect(d.caution).toContain("原因とは限りません");
    expect(d.screen).toBe("/analysis/cross");
  });

  it("食品を探す: own foods first, units given, nothing invented when not found", async () => {
    const d = await call("search_foods", { query: "鶏むね" });
    expect(d.foods.map((f: { food_id: string }) => f.food_id)).toEqual([
      "f-own",
      "f-egg",
      "f-long",
    ]);
    expect(d.foods[0].registered_by_the_person).toBe(true);
    expect(d.foods[1].one_unit).toBe("1個 = 50 g");
    expect(d.foods[0].per_100g).toHaveProperty("kcal");
    const none = await call("search_foods", { query: "ない" });
    expect(none.foods).toEqual([]);
    expect(none.note).toContain("見つかりません");
  });

  it("has valid, stable definitions", () => {
    expect(new Set(TOOL_DEFS.map((d) => d.name)).size).toBe(TOOLS.length);
    for (const d of TOOL_DEFS) expect(d.input_schema.type).toBe("object");
  });
});

describe("records access", () => {
  /** Stands in for the client and notes the table and filters of every query. */
  function spy() {
    const queries: { table: string; calls: [string, unknown[]][] }[] = [];
    const client = {
      from(table: string) {
        const q = { table, calls: [] as [string, unknown[]][] };
        queries.push(q);
        const chain: unknown = new Proxy(
          {},
          {
            get: (_, key: string) =>
              key === "then"
                ? (ok: (v: unknown) => void) => ok({ data: [], error: null })
                : (...args: unknown[]) => {
                    q.calls.push([key, args]);
                    return chain;
                  },
          },
        );
        return chain;
      },
    };
    return { queries, client: client as unknown as Parameters<typeof recordsFor>[0] };
  }

  it("limits every query to the signed-in person", async () => {
    const { queries, client } = spy();
    const r = recordsFor(client, "me");
    await Promise.all([
      r.exercises(),
      r.sessions(today, today),
      r.setHistory(["x"], today),
      r.trainedDates(today, today),
      r.meals(today, today),
      r.overrides(today, today),
      r.checkins(today, today),
      r.targets(),
      r.profile(),
      r.prep(),
      r.contests(),
      r.seasonPhases(),
      r.contestRoutines(),
      r.healthDays("2026-01-01", "2026-01-31"),
      r.routines(),
      r.mealSets(),
      r.fridge(),
      r.exerciseNotes(["x"]),
      r.pastMessages("a%b"),
      r.reviews(),
      r.foodSearch("鶏(むね),x"),
      r.foodsByIds(["x"]),
      r.memories(),
      r.memorySuggest(),
      r.setTargets(),
      r.gyms(),
    ]);
    expect(queries).toHaveLength(Object.keys(r).length);
    for (const q of queries) {
      const own = q.calls.some(([k, a]) => k === "eq" && a[0] === "user_id" && a[1] === "me");
      const shared = q.calls.some(
        ([k, a]) => k === "or" && a[0] === "user_id.is.null,user_id.eq.me",
      );
      // System exercises and foods are shared; everything else is the person's own.
      expect(own || (["exercises", "foods"].includes(q.table) && shared), q.table).toBe(true);
      expect(q.calls.some(([k]) => ["insert", "update", "upsert", "delete"].includes(k))).toBe(
        false,
      );
    }
    const like = queries.flatMap((q) => q.calls).find(([k]) => k === "ilike")!;
    expect(like[1][1]).toBe("%a\\%b%");
    // A food name can't add conditions of its own to the search.
    const foodFilter = queries
      .find((q) => q.table === "foods")!
      .calls.filter(([k]) => k === "or")
      .map(([, a]) => a[0] as string)
      .find((f) => f.includes("ilike"));
    expect(foodFilter).toBe("name.ilike.%鶏 むね  x%,aliases.ilike.%鶏 むね  x%");
  });

  it("reads past the 1,000-row page limit", async () => {
    const all = Array.from({ length: 2300 }, (_, i) => i);
    const rows = await allRows<number>(async (a, b) => ({
      data: all.slice(a, b + 1),
      error: null,
    }));
    expect(rows).toHaveLength(2300);
    await expect(allRows(async () => ({ data: null, error: new Error("x") }))).rejects.toThrow();
  });
});

describe("dates and times in Japan", () => {
  it("names yesterday and last week from Monday", () => {
    const note = calendarNote(today);
    expect(note).toContain("今日: 2026-11-26（木）");
    expect(note).toContain("先週: 2026-11-16〜2026-11-22");
  });

  it("formats times and salt", () => {
    expect(jstTime("2026-11-24T22:30:00.000Z")).toBe("07:30");
    expect(mealTime("2026-11-25", "2026-11-25T16:30:00.000Z")).toBe("25:30");
    expect(saltFromSodium(1000)).toBeCloseTo(2.54);
  });
});

describe("reply text", () => {
  it("adds what was looked up, and hides it from later turns", () => {
    const saved = withSources("答え\n\n参照した記録：自作", ["食事 11/25"]);
    expect(splitSources(saved)).toEqual({ text: "答え", sources: "食事 11/25" });
    expect(
      toTurns([
        { role: "user", content: "q" },
        { role: "assistant", content: saved },
      ])[1]!.content,
    ).toBe("答え");
    expect(withSources("答え", [])).toBe("答え");
  });

  it("links only to this app's screens", () => {
    expect(
      linkParts("見る [11/25](/report/2026-11-25)。[x](https://evil.example)[y](//evil)"),
    ).toEqual([
      { text: "見る " },
      { text: "11/25", href: "/report/2026-11-25" },
      { text: "。" },
      { text: "x" },
      { text: "y" },
    ]);
    const screen = "/analysis/exercise/0b1c2d3e-0000-4000-8000-123456789abc";
    expect(linkParts(`[推移](${screen})`)).toEqual([{ text: "推移", href: screen }]);
    expect(linkParts("[x](/analysis/exercise/../../login)")).toEqual([{ text: "x" }]);
    expect(linkParts("[関係](/analysis/cross)")).toEqual([
      { text: "関係", href: "/analysis/cross" },
    ]);
  });
});
