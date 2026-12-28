import type { Macros } from "@/lib/nutrition";

export const SALT_LEVELS = [
  { value: "low", label: "少" },
  { value: "normal", label: "普通" },
  { value: "high", label: "多" },
] as const;
export type SaltLevel = (typeof SALT_LEVELS)[number]["value"];

export type MealFood = Macros & { name: string; sodium_mg: number | null };
/** "HH:MM" in JST. */
export function jstTime(iso: string): string {
  return new Date(Date.parse(iso) + 9 * 3600_000).toISOString().slice(11, 16);
}

/**
 * "HH:MM" from the meal's date at 00:00 JST, so a late snack filed under that day reads
 * e.g. 25:30 instead of looking like the next morning.
 */
export function mealTime(date: string, iso: string): string {
  const min = Math.floor((Date.parse(iso) - Date.parse(`${date}T00:00:00+09:00`)) / 60_000);
  if (min < 0 || min >= 48 * 60) return jstTime(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
}

/** Sodium (mg) to salt equivalent (g), as on Japanese labels. */
export const saltFromSodium = (mg: number) => (mg * 2.54) / 1000;
