import { z } from "zod";
import type { Food } from "@/lib/nutrition";

/** What the model lists from a meal photo. It names and sizes; it never gives nutrients. */
export const MealPhotoSchema = z.object({
  found: z.boolean().describe("false when the photo shows no food"),
  dishes: z.array(
    z.object({
      name: z.string().describe("common Japanese name of the food or dish"),
      search_terms: z
        .array(z.string())
        .describe("1-2 short Japanese words to look it up, the most common first"),
      grams: z.number().nullable().describe("rough edible weight in g, null if it can't be judged"),
      count: z.number().nullable().describe("pieces, when it is naturally counted, else null"),
    }),
  ),
});

export type MealPhotoReading = z.infer<typeof MealPhotoSchema>;
type Dish = MealPhotoReading["dishes"][number];

export const MAX_DISHES = 8;
export const MAX_TERMS = 2;
export const MAX_CANDIDATES = 4;
const MAX_GRAMS = 2000;

/** One thing seen in the photo, with the registered foods it could be. */
export type PhotoItem = {
  name: string;
  /** The model's rough weight; null when it gave none. */
  grams: number | null;
  count: number | null;
  candidates: Food[];
};

const tidy = (s: string) =>
  s
    .replace(/[%_,().\\*"]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 30);

/** The dishes worth looking up: named, deduplicated, and no more than the screen can hold. */
export function photoDishes(reading: MealPhotoReading): Dish[] {
  if (!reading.found) return [];
  const seen = new Set<string>();
  return reading.dishes
    .map((d) => ({ ...d, name: tidy(d.name) }))
    .filter((d) => d.name && !seen.has(d.name) && !!seen.add(d.name))
    .slice(0, MAX_DISHES);
}

/** Words to search the food list with: the model's terms, then the name itself. */
export function searchTerms(dish: Dish): string[] {
  return [...new Set([...dish.search_terms, dish.name].map(tidy).filter(Boolean))].slice(
    0,
    MAX_TERMS,
  );
}

/**
 * The best few of the foods found, the person's own first: they logged it before, so it is the
 * likeliest match. Then names closest to what was searched.
 */
export function rankFoods(hits: Food[], terms: string[]): Food[] {
  const score = (f: Food) => {
    const at = terms.findIndex((t) => f.name.includes(t));
    return (
      (f.user_id ? 0 : 1000) +
      (terms.includes(f.name) ? 0 : 100) +
      (at === -1 ? 50 : at * 10) +
      Math.min(f.name.length, 40)
    );
  };
  const unique = [...new Map(hits.map((f) => [f.id, f])).values()];
  return unique.sort((a, b) => score(a) - score(b)).slice(0, MAX_CANDIDATES);
}

const whole = (n: number | null, max: number) =>
  n !== null && Number.isFinite(n) && n > 0 ? Math.min(Math.round(n), max) : null;

export function photoItems(dishes: Dish[], hits: Food[][]): PhotoItem[] {
  return dishes.map((d, i) => ({
    name: d.name,
    grams: whole(d.grams, MAX_GRAMS),
    count: whole(d.count, 20),
    candidates: rankFoods(hits[i] ?? [], searchTerms(d)),
  }));
}

/** Units that are one counted piece. A serving (人前, 食, 袋, パック) can hold several pieces. */
const PIECE_UNITS = new Set(["個", "本", "枚", "切れ", "粒", "貫", "尾", "匹", "玉", "片", "つ"]);

/**
 * The amount to start from for a chosen food: pieces × the food's own piece weight when its
 * unit is a single piece (more reliable than a weight read off a photo), else the model's rough
 * weight, else one unit or 100 g. Pieces are not trusted when they land far from the rough
 * weight, which means the two are counting different things. Always a starting point for the
 * person to correct.
 */
export function startGrams(item: Pick<PhotoItem, "grams" | "count">, food: Food): number {
  const unit = food.unit_grams && food.unit_grams > 0 ? food.unit_grams : null;
  if (unit && item.count && PIECE_UNITS.has(food.unit_name ?? "")) {
    const byCount = Math.min(Math.round(unit * item.count), MAX_GRAMS);
    const far = item.grams !== null && (byCount > item.grams * 3 || byCount < item.grams / 3);
    if (!far) return byCount;
  }
  return item.grams ?? (unit ? Math.round(unit) : 100);
}

/** Grams as typed: a whole number from 1 to 2000, or null. */
export function typedGrams(text: string): number | null {
  const n = Number(text.trim());
  return text.trim() && Number.isFinite(n) && n >= 1 && n <= MAX_GRAMS ? Math.round(n) : null;
}
