import { describe, expect, it } from "vitest";
import { workoutDuration } from "@/lib/duration";
import { setIntervals } from "@/lib/rest-timer";
import {
  checkinPayload,
  contestPayload,
  eatenAtISO,
  mealItemsValid,
  mealTotals,
  PROPOSAL_TOOLS,
  recordProposals,
  targetRow,
  workoutDraft,
  type ProposalSources,
  type WorkoutProposal,
} from "@/lib/ai/proposals";

const today = "2026-12-31";
const RICE = "11111111-1111-4111-8111-111111111111";
const CHICKEN = "22222222-2222-4222-8222-222222222222";
const OTHERS = "33333333-3333-4333-8333-333333333333";

function setup(over: Partial<ProposalSources> = {}) {
  let n = 0;
  return recordProposals({
    today,
    slots: ["朝", "昼", "夜"],
    newId: () => `id-${++n}`,
    sources: {
      checkins: async () => [
        { date: "2026-12-29", weight_kg: 72.4, sleep: 3 },
        { date: "2026-12-30", weight_kg: null, sleep: 4, bowel: "good" },
      ],
      meals: async () => [{ slot: "夜", eaten_at: null, items: [{}, {}] }],
      foodsByIds: async (ids) =>
        [
          { id: RICE, name: "ごはん", kcal: 156, protein_g: 2.5, fat_g: 0.3, carb_g: 37.1 },
          { id: CHICKEN, name: "鶏むね", kcal: 105, protein_g: 23.3, fat_g: 1.9, carb_g: 0 },
        ].filter((f) => ids.includes(f.id)),
      exercises: async () => [
        { id: "ex-bench", name_ja: "ベンチプレス", name_en: "Bench Press" },
        { id: "ex-incline", name_ja: "インクラインベンチプレス", name_en: null },
        { id: "ex-pullup", name_ja: "懸垂", name_en: "Pull Up" },
      ],
      workoutsOn: async () => 0,
      targets: async () => [
        {
          effective_from: "2026-12-01",
          day_type: "train",
          kcal: 2400,
          protein_g: 160,
          fat_g: 60,
          carb_g: 305,
        },
      ],
      contests: async () => [{ name: "東京オープン", date: "2027-05-16" }],
      dayNote: async () => null,
      exerciseNote: async () => null,
      contestRoutines: async () => [],
      contestList: async () => [],
      ...over,
    },
  });
}

describe("check-in proposals", () => {
  it("proposes only what was said and stores nothing", async () => {
    const p = setup();
    const r = await p.run("propose_checkin", {
      date: today,
      weight_kg: 72.34,
      sleep: 4,
      mood: null,
    });
    expect(r.isError).toBe(false);
    expect(r.content).toContain("まだ保存されていません");
    expect(p.proposals).toEqual([
      {
        id: "id-1",
        kind: "checkin",
        date: today,
        fields: { weight_kg: 72.3, sleep: 4 },
        current: {},
        weight_note: null,
      },
    ]);
  });

  it("shows what the day already has, so a replacement is not a surprise", async () => {
    const p = setup();
    const r = await p.run("propose_checkin", { date: "2026-12-30", sleep: 2, weight_kg: 72 });
    expect(r.content).toContain("書き換わる");
    // Only the items being proposed; the day's bowel record is not touched.
    expect(p.proposals[0]).toMatchObject({
      current: { sleep: 4 },
      fields: { sleep: 2, weight_kg: 72 },
    });
  });

  it("flags a weight far from the last one", async () => {
    const p = setup();
    await p.run("propose_checkin", { date: today, weight_kg: 62.4 });
    expect(p.proposals[0]).toMatchObject({
      weight_note: expect.stringContaining("72.4 kg") as string,
    });
  });

  it("refuses bad values, far dates, empty and repeated proposals", async () => {
    const p = setup();
    expect((await p.run("propose_checkin", { date: today, weight_kg: 720 })).isError).toBe(true);
    expect((await p.run("propose_checkin", { date: today, sleep: 6 })).isError).toBe(true);
    expect((await p.run("propose_checkin", { date: today, sleep: 3.5 })).isError).toBe(true);
    expect((await p.run("propose_checkin", { date: today })).content).toContain("項目がありません");
    expect((await p.run("propose_checkin", { date: "2027-01-01", sleep: 3 })).content).toContain(
      "先の日付",
    );
    expect((await p.run("propose_checkin", { date: "2026-12-24", sleep: 3 })).content).toContain(
      "7 日前まで",
    );
    expect((await p.run("propose_checkin", { date: "2026-12-25", sleep: 3 })).isError).toBe(false);
    expect((await p.run("propose_checkin", { date: "2026-12-25", sleep: 4 })).content).toContain(
      "もう出しています",
    );
    expect((await p.run("propose_checkin", { date: "2026-02-30", sleep: 3 })).isError).toBe(true);
    expect((await p.run("delete_everything", {})).isError).toBe(true);
    expect(p.proposals).toHaveLength(1);
  });

  it("says so when the current records can't be read, and makes no card", async () => {
    const p = setup({ checkins: async () => Promise.reject(new Error("db")) });
    const r = await p.run("propose_checkin", { date: today, sleep: 3 });
    expect(r.isError).toBe(true);
    expect(r.content).toContain("読み込めず");
    expect(p.proposals).toHaveLength(0);
  });
});

describe("meal proposals", () => {
  const items = [
    { food_id: RICE, grams: 150 },
    { food_id: CHICKEN, grams: 200.4 },
  ];

  it("builds a card from foods the person can use, with totals the app worked out", async () => {
    const p = setup();
    const r = await p.run("propose_meal", { date: today, slot: "昼", time: "12:30", items });
    expect(r.isError).toBe(false);
    expect(r.content).toContain('"kcal":462');
    const card = p.proposals[0]!;
    expect(card).toMatchObject({ kind: "meal", slot: "昼", time: "12:30", existing: null });
    if (card.kind !== "meal") throw new Error();
    expect(card.items.map((i) => [i.name, i.grams])).toEqual([
      ["ごはん", 150],
      ["鶏むね", 200],
    ]);
    // Every item has its own fixed id, so saving twice can't add it twice.
    expect(new Set(card.items.map((i) => i.id)).size).toBe(2);
    // kcal is counted from P/F/C (4/9/4), the same way as everywhere else in the app.
    expect(mealTotals(card.items)).toEqual({
      kcal: 462,
      protein_g: 50.4,
      fat_g: 4.3,
      carb_g: 55.7,
    });
  });

  it("says when the slot already has a meal, and leaves the time to the person", async () => {
    const p = setup();
    const r = await p.run("propose_meal", { date: today, slot: "夜", items });
    expect(r.content).toContain("追加されます");
    expect(r.content).toContain("時刻はカードで");
    expect(p.proposals[0]).toMatchObject({ time: null, existing: { eaten: false, items: 2 } });
  });

  it("refuses foods it was not given, unknown slots and bad amounts", async () => {
    const p = setup();
    const bad = async (input: unknown) => (await p.run("propose_meal", input)).isError;
    expect(await bad({ date: today, slot: "昼", items: [{ food_id: OTHERS, grams: 100 }] })).toBe(
      true,
    );
    expect(await bad({ date: today, slot: "おやつ", items })).toBe(true);
    expect(await bad({ date: today, slot: "昼", items: [{ food_id: RICE, grams: 0 }] })).toBe(true);
    expect(await bad({ date: today, slot: "昼", items: [{ food_id: RICE, grams: 5000 }] })).toBe(
      true,
    );
    expect(await bad({ date: today, slot: "昼", items: [{ food_id: "rice", grams: 100 }] })).toBe(
      true,
    );
    expect(await bad({ date: today, slot: "昼", items: [] })).toBe(true);
    expect(await bad({ date: today, slot: "昼", time: "25:00", items })).toBe(true);
    expect(await bad({ date: "2026-12-01", slot: "昼", items })).toBe(true);
    expect(p.proposals).toHaveLength(0);
  });

  it("stops at three cards a question", async () => {
    const p = setup();
    for (const slot of ["朝", "昼", "夜"])
      await p.run("propose_meal", { date: today, slot, items });
    const r = await p.run("propose_checkin", { date: today, sleep: 3 });
    expect(r.content).toContain("3 件まで");
    expect(p.proposals).toHaveLength(3);
  });
});

describe("what a card saves", () => {
  it("checks the person's edits the same way as the AI's input", () => {
    expect(checkinPayload({ weight_kg: 72.3, sleep: 4 })).toEqual({ weight_kg: 72.3, sleep: 4 });
    expect(checkinPayload({ weight_kg: 7 })).toBeNull();
    expect(checkinPayload({ sleep: 9 })).toBeNull();
    expect(checkinPayload({})).toBeNull();
    expect(checkinPayload({ bowel: "good", note: "x" } as never)).toEqual({ bowel: "good" });
  });

  it("needs a real time and real amounts for a meal", () => {
    expect(eatenAtISO("2026-12-31", "12:30")).toBe("2026-12-31T03:30:00.000Z");
    expect(eatenAtISO("2026-12-31", "00:10")).toBe("2026-12-30T15:10:00.000Z");
    expect(eatenAtISO("2026-12-31", null)).toBeNull();
    expect(eatenAtISO("2026-12-31", "24:00")).toBeNull();
    expect(mealItemsValid([{ grams: 100 }])).toBe(true);
    expect(mealItemsValid([])).toBe(false);
    expect(mealItemsValid([{ grams: NaN }])).toBe(false);
    expect(mealItemsValid([{ grams: 2001 }])).toBe(false);
  });

  it("has tool definitions the API accepts", () => {
    for (const t of PROPOSAL_TOOLS) {
      expect(t.input_schema.type).toBe("object");
      expect(JSON.stringify(t.input_schema)).not.toContain("$schema");
    }
  });
});

describe("workout proposals", () => {
  const sets = [
    { weight_kg: 80, reps: 8 },
    { weight_kg: 80, reps: 7, rir: 1 },
  ];

  it("keeps what was said, with the exercise the app knows", async () => {
    const p = setup();
    const r = await p.run("propose_workout", {
      date: today,
      start_time: "07:30",
      exercises: [{ exercise: "ベンチプレス", sets }],
    });
    expect(r.isError).toBe(false);
    expect(r.content).toContain("かかった時間は、カードで本人が入れます");
    const card = p.proposals[0] as WorkoutProposal;
    expect(card).toMatchObject({
      kind: "workout",
      date: today,
      start: "07:30",
      minutes: null,
      same_day: 0,
      bodyweight: null,
    });
    expect(card.exercises).toEqual([
      {
        exercise_id: "ex-bench",
        name: "ベンチプレス",
        sets: [
          {
            id: "id-1",
            set_type: "normal",
            weight_kg: 80,
            reps: 8,
            rir: null,
            bodyweight_kg: null,
          },
          { id: "id-2", set_type: "normal", weight_kg: 80, reps: 7, rir: 1, bodyweight_kg: null },
        ],
      },
    ]);
  });

  it("asks instead of choosing between exercises, and never invents one", async () => {
    const p = setup();
    const many = await p.run("propose_workout", {
      date: today,
      exercises: [{ exercise: "ベンチ", sets }],
    });
    expect(many.isError).toBe(true);
    expect(many.content).toContain("ベンチプレス、インクラインベンチプレス");
    const none = await p.run("propose_workout", {
      date: today,
      exercises: [{ exercise: "ケーブルクロス", sets }],
    });
    expect(none.isError).toBe(true);
    const noWeight = await p.run("propose_workout", {
      date: today,
      exercises: [{ exercise: "ベンチプレス", sets: [{ reps: 8 }] }],
    });
    expect(noWeight.content).toContain("重さが分かりません");
    expect(p.proposals).toEqual([]);
  });

  it("uses the recorded body weight for bodyweight sets, or says it can't", async () => {
    const p = setup();
    await p.run("propose_workout", {
      date: today,
      exercises: [
        {
          exercise: "懸垂",
          sets: [
            { reps: 10, bodyweight: true },
            { reps: 6, bodyweight: true, weight_kg: 10 },
          ],
        },
      ],
    });
    const card = p.proposals[0] as WorkoutProposal;
    expect(card.bodyweight).toEqual({ kg: 72.4, date: "2026-12-29" });
    expect(card.exercises[0]!.sets.map((s) => [s.weight_kg, s.bodyweight_kg])).toEqual([
      [72.4, 72.4],
      [82.4, 72.4],
    ]);

    const q = setup({ checkins: async () => [] });
    const r = await q.run("propose_workout", {
      date: today,
      exercises: [{ exercise: "懸垂", sets: [{ reps: 10, bodyweight: true }] }],
    });
    expect(r.isError).toBe(true);
    expect(q.proposals).toEqual([]);
  });

  it("opens as a finished workout only once the time is known and has passed", async () => {
    const p = setup();
    await p.run("propose_workout", {
      date: today,
      exercises: [{ exercise: "ベンチプレス", sets }],
    });
    const card = p.proposals[0] as WorkoutProposal;
    const now = new Date("2026-12-31T12:00:00+09:00");
    expect(workoutDraft(card, null, 60, now)).toBeNull();
    expect(workoutDraft(card, "07:30", null, now)).toBeNull();
    expect(workoutDraft(card, "11:30", 60, now)).toBeNull();
    expect(workoutDraft(card, "07:30", 240, now)).toBeNull();
    const w = workoutDraft(card, "07:30", 75, now)!;
    expect(w.id).toBe(card.workout_id);
    expect(w.startedAt).toBe("2026-12-30T22:30:00.000Z");
    expect(w.editing).toEqual({ endedAt: "2026-12-30T23:45:00.000Z", savedSetIds: [] });
    // No set has a time of its own, so none of them reads as rest.
    expect(new Set(w.exercises[0]!.sets.map((s) => s.doneAt))).toEqual(
      new Set(["2026-12-30T23:45:00.000Z"]),
    );
    expect(w.exercises[0]!.sets[1]).toMatchObject({ weight: "80", reps: "7", rir: "1", bw: null });
    const doneAts = w.exercises.flatMap((e) => e.sets.map((x) => x.doneAt));
    expect(workoutDuration(w.startedAt, w.editing!.endedAt, doneAts)).toEqual({
      minutes: 75,
      adjusted: false,
    });
    expect(setIntervals(doneAts)).toEqual([null, null]);
  });
});

describe("target proposals", () => {
  it("lets the app work out carbs and shows what is there now", async () => {
    const p = setup();
    const r = await p.run("propose_targets", {
      rows: [
        { day_type: "train", kcal: 2300, protein_g: 160, fat_g: 60 },
        { day_type: "off", kcal: 2000, protein_g: 160, fat_g: 60 },
      ],
      reason: "本人の希望で 100 kcal 下げる",
    });
    expect(r.isError).toBe(false);
    expect(p.proposals).toEqual([
      {
        id: "id-1",
        kind: "targets",
        date: today,
        rows: [
          { day_type: "train", kcal: 2300, protein_g: 160, fat_g: 60, carb_g: 280 },
          { day_type: "off", kcal: 2000, protein_g: 160, fat_g: 60, carb_g: 205 },
        ],
        current: [{ day_type: "train", kcal: 2400, protein_g: 160, fat_g: 60, carb_g: 305 }],
        reason: "本人の希望で 100 kcal 下げる",
      },
    ]);
  });

  it("needs a reason, real numbers and a change", async () => {
    const p = setup();
    const noReason = await p.run("propose_targets", {
      rows: [{ day_type: "train", kcal: 2300, protein_g: 160, fat_g: 60 }],
    });
    const tooLow = await p.run("propose_targets", {
      rows: [{ day_type: "train", kcal: 500, protein_g: 100, fat_g: 20 }],
      reason: "x",
    });
    const over = await p.run("propose_targets", {
      rows: [{ day_type: "train", kcal: 1000, protein_g: 200, fat_g: 100 }],
      reason: "x",
    });
    const same = await p.run("propose_targets", {
      rows: [{ day_type: "train", kcal: 2400, protein_g: 160, fat_g: 60 }],
      reason: "x",
    });
    expect([noReason, tooLow, over, same].map((r) => r.isError)).toEqual([true, true, true, true]);
    expect(p.proposals).toEqual([]);
    expect(targetRow("off", 2000.4, 150.04, 55)).toEqual({
      day_type: "off",
      kcal: 2000,
      protein_g: 150,
      fat_g: 55,
      carb_g: 226.3,
    });
    expect(targetRow("off", 2000, -1, 55)).toBeNull();
  });
});

describe("contest proposals", () => {
  it("proposes a new contest with only what was said", async () => {
    const p = setup();
    const r = await p.run("propose_contest", { name: " 関東選手権 ", date: "2027-08-01" });
    expect(r.isError).toBe(false);
    expect(p.proposals).toEqual([
      {
        id: "id-2",
        kind: "contest",
        contest: {
          id: "id-1",
          name: "関東選手権",
          date: "2027-08-01",
          category: null,
          location: null,
          note: null,
        },
      },
    ]);
  });

  it("does not add the same contest twice or a date that can't be right", async () => {
    const p = setup();
    const dup = await p.run("propose_contest", { name: "東京オープン", date: "2027-05-16" });
    const far = await p.run("propose_contest", { name: "いつか", date: "2040-01-01" });
    const bad = await p.run("propose_contest", { name: "x", date: "2027-02-30" });
    expect([dup, far, bad].map((r) => r.isError)).toEqual([true, true, true]);
    expect(p.proposals).toEqual([]);
    expect(contestPayload({ id: "a", name: "  ", date: "2027-05-16" }, today)).toBeNull();
    expect(
      contestPayload({ id: "a", name: "大会", date: "2027-05-16", location: " 東京 " }, today),
    ).toEqual({
      id: "a",
      name: "大会",
      date: "2027-05-16",
      category: null,
      location: "東京",
      note: null,
    });
  });
});

describe("limits across kinds", () => {
  it("makes one card when the same thing is proposed twice at the same moment", async () => {
    const p = setup();
    const meal = { date: today, slot: "昼", items: [{ food_id: RICE, grams: 150 }] };
    const results = await Promise.all([
      p.run("propose_meal", meal),
      p.run("propose_meal", meal),
      p.run("propose_checkin", { date: today, sleep: 4 }),
      p.run("propose_checkin", { date: today, sleep: 5 }),
      p.run("propose_contest", { name: "A", date: "2027-08-01" }),
      p.run("propose_contest", { name: "B", date: "2027-09-01" }),
    ]);
    expect(results.map((r) => r.isError)).toEqual([false, true, false, true, false, true]);
    expect(p.proposals.map((x) => x.kind)).toEqual(["meal", "checkin", "contest"]);
  });

  it("stops at three cards whatever they are", async () => {
    const p = setup();
    await p.run("propose_checkin", { date: today, sleep: 4 });
    await p.run("propose_contest", { name: "A", date: "2027-08-01" });
    await p.run("propose_targets", {
      rows: [{ day_type: "train", kcal: 2300, protein_g: 160, fat_g: 60 }],
      reason: "x",
    });
    const r = await p.run("propose_workout", {
      date: today,
      exercises: [{ exercise: "懸垂", sets: [{ reps: 5, weight_kg: 0 }] }],
    });
    expect(r.isError).toBe(true);
    expect(p.proposals).toHaveLength(3);
  });
});
