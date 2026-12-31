import { describe, expect, it } from "vitest";
import {
  checkinPayload,
  eatenAtISO,
  mealItemsValid,
  mealTotals,
  PROPOSAL_TOOLS,
  recordProposals,
  type ProposalSources,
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
