import { describe, expect, it } from "vitest";
import {
  photoDishes,
  photoItems,
  rankFoods,
  searchTerms,
  startGrams,
  typedGrams,
} from "@/lib/ai/meal-photo";
import type { Food } from "@/lib/nutrition";

const food = (name: string, over: Partial<Food> = {}): Food => ({
  id: name,
  name,
  user_id: null,
  kcal: 100,
  protein_g: 10,
  fat_g: 1,
  carb_g: 10,
  is_cooked: false,
  source: "mext",
  food_group: null,
  unit_name: null,
  unit_grams: null,
  ...over,
});
const dish = (name: string, over = {}) => ({
  name,
  search_terms: [name],
  grams: null,
  count: null,
  ...over,
});

describe("meal photo", () => {
  it("lists nothing when the photo has no food", () => {
    expect(photoDishes({ found: false, dishes: [dish("ごはん")] })).toEqual([]);
  });

  it("drops unnamed and repeated dishes and keeps at most eight", () => {
    const names = ["ごはん", " ", "ごはん", ...Array.from({ length: 10 }, (_, i) => `料理${i}`)];
    const out = photoDishes({ found: true, dishes: names.map((n) => dish(n)) });
    expect(out).toHaveLength(8);
    expect(out.map((d) => d.name).slice(0, 2)).toEqual(["ごはん", "料理0"]);
  });

  it("searches with the model's words first, cleaned of filter characters", () => {
    expect(
      searchTerms(dish("鶏むね肉のソテー", { search_terms: ["鶏むね", "鶏(むね),%"] })),
    ).toEqual(["鶏むね", "鶏 むね"]);
    expect(searchTerms(dish("卵", { search_terms: [] }))).toEqual(["卵"]);
  });

  it("puts the person's own food first, then the closest names", () => {
    const hits = [
      food("にわとり むね 皮なし 焼き"),
      food("鶏むね"),
      food("いつもの鶏むね", { user_id: "me" }),
      food("鶏むね"),
      food("鶏むねハム"),
      food("鶏むね 皮つき 生"),
    ];
    expect(rankFoods(hits, ["鶏むね"]).map((f) => f.name)).toEqual([
      "いつもの鶏むね",
      "鶏むね",
      "鶏むねハム",
      "鶏むね 皮つき 生",
    ]);
  });

  it("never invents a food: a dish with no match has no candidates", () => {
    const [item] = photoItems([dish("謎の料理", { grams: 180.4 })], [[]]);
    expect(item).toEqual({ name: "謎の料理", grams: 180, count: null, candidates: [] });
  });

  it("clamps impossible sizes from the model", () => {
    const [a, b] = photoItems(
      [dish("a", { grams: 99999, count: 0 }), dish("b", { grams: -5, count: 2.4 })],
      [[], []],
    );
    expect([a!.grams, a!.count, b!.grams, b!.count]).toEqual([2000, null, null, 2]);
  });

  it("starts from pieces × the food's unit, then the rough weight, then one unit or 100 g", () => {
    const egg = food("卵", { unit_name: "個", unit_grams: 50 });
    expect(startGrams({ grams: 130, count: 2 }, egg)).toBe(100);
    expect(startGrams({ grams: 130, count: null }, egg)).toBe(130);
    expect(startGrams({ grams: null, count: null }, egg)).toBe(50);
    expect(startGrams({ grams: null, count: 3 }, food("ごはん"))).toBe(100);
  });

  it("does not multiply pieces by a whole serving's weight", () => {
    const gyoza = food("餃子（6個）", { unit_name: "人前", unit_grams: 150 });
    expect(startGrams({ grams: 150, count: 6 }, gyoza)).toBe(150);
    expect(startGrams({ grams: null, count: 6 }, gyoza)).toBe(150);
    // A piece unit that still lands far from the rough weight is counting something else.
    const pack = food("納豆", { unit_name: "個", unit_grams: 45 });
    expect(startGrams({ grams: 45, count: 12 }, pack)).toBe(45);
  });

  it("reads typed grams as a whole number in range", () => {
    expect(typedGrams(" 150.4 ")).toBe(150);
    expect(typedGrams("")).toBeNull();
    expect(typedGrams("0")).toBeNull();
    expect(typedGrams("2001")).toBeNull();
    expect(typedGrams("abc")).toBeNull();
  });
});
